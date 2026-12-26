use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::Path;
use std::sync::Mutex;
use tauri::State;

type StorageResult<T> = Result<T, String>;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Slot {
    id: String,
    name: String,
    turn: i64,
    revision: i64,
    updated_at: String,
    digest: String,
    world_id: String,
}

impl Slot {
    fn read(row: &rusqlite::Row<'_>) -> rusqlite::Result<Self> {
        Ok(Self {
            id: row.get(0)?,
            name: row.get(1)?,
            turn: row.get(2)?,
            revision: row.get(3)?,
            updated_at: row.get(4)?,
            digest: row.get(5)?,
            world_id: row.get(6)?,
        })
    }
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Frame {
    revision: i64,
    turn: i64,
    digest: String,
    payload: Value,
}

pub enum SaveStore {
    Ready(Mutex<Connection>),
    Unavailable,
}

impl SaveStore {
    pub fn open(path: &Path) -> rusqlite::Result<Self> {
        let db = Connection::open(path)?;
        db.busy_timeout(std::time::Duration::from_secs(5))?;
        db.execute_batch(
            "PRAGMA foreign_keys=ON;
             PRAGMA journal_mode=WAL;
             CREATE TABLE IF NOT EXISTS saves (
               id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, turn INTEGER NOT NULL, revision INTEGER NOT NULL,
               updated_at TEXT NOT NULL, digest TEXT NOT NULL, world_id TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS frames (
               save_id TEXT NOT NULL REFERENCES saves(id), revision INTEGER NOT NULL, turn INTEGER NOT NULL,
               digest TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (save_id,revision)
             ) WITHOUT ROWID;
             CREATE INDEX IF NOT EXISTS frames_by_turn ON frames(save_id,turn,revision);"
        )?;
        Ok(Self::Ready(Mutex::new(db)))
    }

    fn connection(&self) -> StorageResult<std::sync::MutexGuard<'_, Connection>> {
        match self {
            Self::Ready(db) => db.lock().map_err(|_| "저장소를 사용할 수 없습니다.".into()),
            Self::Unavailable => Err("게임 저장소를 열 수 없습니다. 저장 폴더 권한과 디스크 공간을 확인한 뒤 앱을 다시 열어 주세요.".into()),
        }
    }

    fn write(&self, slot: Slot, frames: Vec<Frame>, expected: Option<i64>) -> StorageResult<()> {
        if slot.name.trim().is_empty()
            || slot.name.encode_utf16().count() > 180
            || slot.id.is_empty()
            || slot.world_id.is_empty()
        {
            return Err("저장 정보가 잘못되었습니다.".into());
        }
        let database_error = |_| "게임을 디스크에 저장하지 못했습니다.".to_string();
        let mut db = self.connection()?;
        let tx = db
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(database_error)?;
        let existing: Option<(i64, i64, String)> = tx
            .query_row(
                "SELECT revision,turn,world_id FROM saves WHERE id=?1",
                [&slot.id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()
            .map_err(database_error)?;
        if existing.as_ref().map(|(revision, _, _)| *revision) != expected {
            return Err(
                "다른 창에서 진행 상황이 변경되었습니다. 게임을 다시 불러와 주세요.".into(),
            );
        }
        if existing
            .as_ref()
            .is_some_and(|(_, _, world)| world != &slot.world_id)
        {
            return Err("다른 세계의 진행 상황을 덮어쓸 수 없습니다.".into());
        }
        let first_revision = expected.map_or(0, |revision| revision.saturating_add(1));
        let mut last_turn = existing.map(|(_, turn, _)| turn);
        for (offset, frame) in frames.iter().enumerate() {
            let valid_turn = frame.turn >= 0
                && last_turn
                    .is_none_or(|turn| frame.turn >= turn && frame.turn <= turn.saturating_add(1));
            if frame.revision != first_revision.saturating_add(offset as i64)
                || !valid_turn
                || frame.digest.len() != 64
                || (frame.revision % 32 == 0 && frame.payload["type"] != "full")
            {
                return Err("저장 이력의 순서가 잘못되었습니다.".into());
            }
            last_turn = Some(frame.turn);
        }
        if frames.last().is_none_or(|f| {
            f.revision != slot.revision || f.turn != slot.turn || f.digest != slot.digest
        }) {
            return Err("최종 게임 상태가 이력과 일치하지 않습니다.".into());
        }
        tx.execute(
          "INSERT INTO saves(id,name,turn,revision,updated_at,digest,world_id) VALUES (?1,?2,?3,?4,?5,?6,?7)
           ON CONFLICT(id) DO UPDATE SET name=excluded.name,turn=excluded.turn,revision=excluded.revision,
           updated_at=excluded.updated_at,digest=excluded.digest",
          params![slot.id,slot.name,slot.turn,slot.revision,slot.updated_at,slot.digest,slot.world_id]
        ).map_err(database_error)?;
        {
            let mut insert = tx.prepare("INSERT INTO frames(save_id,revision,turn,digest,payload) VALUES (?1,?2,?3,?4,?5)").map_err(database_error)?;
            for frame in frames {
                insert
                    .execute(params![
                        slot.id,
                        frame.revision,
                        frame.turn,
                        frame.digest,
                        frame.payload.to_string()
                    ])
                    .map_err(database_error)?;
            }
        }
        tx.commit().map_err(database_error)
    }
}

#[tauri::command]
pub async fn save_write(
    store: State<'_, SaveStore>,
    slot: Slot,
    frames: Vec<Frame>,
    expected_revision: Option<i64>,
) -> StorageResult<()> {
    store.write(slot, frames, expected_revision)
}

#[tauri::command]
pub async fn save_list(store: State<'_, SaveStore>) -> StorageResult<Vec<Slot>> {
    let db = store.connection()?;
    let mut stmt = db.prepare("SELECT id,name,turn,revision,updated_at,digest,world_id FROM saves ORDER BY updated_at DESC,id")
        .map_err(|_| "저장 목록을 열지 못했습니다.")?;
    let result = stmt
        .query_map([], Slot::read)
        .and_then(|rows| rows.collect());
    result.map_err(|_| "저장 목록을 읽지 못했습니다.".into())
}

#[tauri::command]
pub async fn save_slot(store: State<'_, SaveStore>, id: String) -> StorageResult<Slot> {
    store
        .connection()?
        .query_row(
            "SELECT id,name,turn,revision,updated_at,digest,world_id FROM saves WHERE id=?1",
            [id],
            Slot::read,
        )
        .map_err(|_| "저장된 게임을 찾을 수 없습니다.".into())
}

#[tauri::command]
pub async fn save_revision(
    store: State<'_, SaveStore>,
    id: String,
    turn: i64,
) -> StorageResult<i64> {
    store.connection()?.query_row("SELECT revision FROM frames WHERE save_id=?1 AND turn=?2 ORDER BY revision DESC LIMIT 1",
        params![id,turn], |row| row.get(0)).map_err(|_| "선택한 턴의 이력이 없습니다.".into())
}

#[tauri::command]
pub async fn save_history(store: State<'_, SaveStore>, id: String) -> StorageResult<Vec<i64>> {
    let db = store.connection()?;
    let mut stmt = db
        .prepare("SELECT DISTINCT turn FROM frames WHERE save_id=?1 ORDER BY turn")
        .map_err(|_| "턴 목록을 열지 못했습니다.")?;
    let result = stmt
        .query_map([id], |row| row.get(0))
        .and_then(|rows| rows.collect());
    result.map_err(|_| "턴 목록을 읽지 못했습니다.".into())
}

#[tauri::command]
pub async fn save_frames(
    store: State<'_, SaveStore>,
    id: String,
    start: i64,
    end: i64,
) -> StorageResult<Vec<Frame>> {
    let db = store.connection()?;
    let mut stmt = db.prepare("SELECT revision,turn,digest,payload FROM frames WHERE save_id=?1 AND revision BETWEEN ?2 AND ?3 ORDER BY revision")
        .map_err(|_| "저장 이력을 열지 못했습니다.")?;
    let result = stmt
        .query_map(params![id, start, end], |row| {
            let json: String = row.get(3)?;
            let payload = serde_json::from_str(&json).map_err(|e| {
                rusqlite::Error::FromSqlConversionFailure(
                    3,
                    rusqlite::types::Type::Text,
                    Box::new(e),
                )
            })?;
            Ok(Frame {
                revision: row.get(0)?,
                turn: row.get(1)?,
                digest: row.get(2)?,
                payload,
            })
        })
        .and_then(|rows| rows.collect());
    result.map_err(|_| "저장 이력을 읽지 못했습니다.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn webview_commands_write_and_read_the_same_immutable_revision() {
        use serde_json::json;
        use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets};
        let app = mock_builder()
            .manage(SaveStore::open(Path::new(":memory:")).unwrap())
            .invoke_handler(tauri::generate_handler![
                save_write,
                save_slot,
                save_frames,
                save_revision,
                save_history,
                save_list
            ])
            .build(mock_context(noop_assets()))
            .unwrap();
        let webview = tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
            .build()
            .unwrap();
        let slot = json!({"id":"world-save","name":"공작소","turn":7,"revision":0,"updatedAt":"2026-12-01T00:00:00Z","worldId":"company-1","digest":"f".repeat(64)});
        let frame = json!({"revision":0,"turn":7,"digest":"f".repeat(64),"payload":{"type":"full","state":{"company":"공작소","confidence":0.10282478107882756}}});
        let cases = [
            (
                "save_write",
                json!({"slot":slot,"frames":[frame],"expectedRevision":null}),
                Value::Null,
            ),
            ("save_slot", json!({"id":"world-save"}), slot.clone()),
            ("save_list", json!({}), json!([slot])),
            (
                "save_frames",
                json!({"id":"world-save","start":0,"end":0}),
                json!([frame]),
            ),
            (
                "save_revision",
                json!({"id":"world-save","turn":7}),
                json!(0),
            ),
            ("save_history", json!({"id":"world-save"}), json!([7])),
        ];
        for (command, body, expected) in cases {
            let request = tauri::webview::InvokeRequest {
                cmd: command.into(),
                callback: tauri::ipc::CallbackFn(0),
                error: tauri::ipc::CallbackFn(1),
                url: "tauri://localhost".parse().unwrap(),
                body: tauri::ipc::InvokeBody::Json(body),
                headers: Default::default(),
                invoke_key: tauri::test::INVOKE_KEY.to_string(),
            };
            assert_eq!(
                get_ipc_response(&webview, request)
                    .unwrap()
                    .deserialize::<Value>()
                    .unwrap(),
                expected,
                "{command}"
            );
        }
    }

    #[test]
    fn two_connections_commit_only_one_successor() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("worlds.sqlite3");
        let opening = SaveStore::open(&path).unwrap();
        let other = SaveStore::open(&path).unwrap();
        let slot = Slot {
            id: "shared".into(),
            name: "본점".into(),
            turn: 0,
            revision: 0,
            updated_at: "2026-12-01".into(),
            digest: "a".repeat(64),
            world_id: "company".into(),
        };
        let frame = Frame {
            turn: 0,
            revision: 0,
            digest: slot.digest.clone(),
            payload: serde_json::json!({"type":"full","state":{"turn":0}}),
        };
        opening.write(slot.clone(), vec![frame], None).unwrap();
        let barrier = std::sync::Barrier::new(2);
        let results = std::thread::scope(|scope| {
            [&opening, &other]
                .map(|store| {
                    let slot = slot.clone();
                    let barrier = &barrier;
                    scope.spawn(move || {
                        let mut next = slot;
                        next.turn = 1;
                        next.revision = 1;
                        let frame = Frame {
                            turn: 1,
                            revision: 1,
                            digest: next.digest.clone(),
                            payload: serde_json::json!({"type":"full","state":{"turn":1}}),
                        };
                        barrier.wait();
                        store.write(next, vec![frame], Some(0))
                    })
                })
                .map(|writer| writer.join().unwrap())
        });
        assert_eq!(results.iter().filter(|result| result.is_ok()).count(), 1);
        assert!(results.iter().any(|result| result
            .as_ref()
            .is_err_and(|message| message.contains("다른 창"))));
        let db = opening.connection().unwrap();
        let committed: (i64, i64) = db.query_row(
            "SELECT revision, (SELECT COUNT(*) FROM frames WHERE save_id = saves.id) FROM saves WHERE id = ?1",
            [&slot.id], |row| Ok((row.get(0)?, row.get(1)?)),
        ).unwrap();
        assert_eq!(committed, (1, 2));
    }

    #[test]
    fn transactions_preserve_revisions_across_restart() {
        let path = std::env::temp_dir().join(format!(
            "strata-save-{}-{}.sqlite",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let store = SaveStore::open(&path).unwrap();
        let mut slot = Slot {
            id: "a".into(),
            name: "한".repeat(180),
            turn: 0,
            revision: 0,
            updated_at: "2026-01-01".into(),
            digest: "a".repeat(64),
            world_id: "world".into(),
        };
        let mut frame = Frame {
            revision: 0,
            turn: 0,
            digest: slot.digest.clone(),
            payload: serde_json::json!({"type":"full","state":{"turn":0}}),
        };
        store
            .write(slot.clone(), vec![frame.clone()], None)
            .unwrap();
        assert!(store
            .write(slot.clone(), vec![frame.clone()], None)
            .is_err());
        slot.revision = 1;
        slot.turn = 1;
        frame.revision = 1;
        frame.turn = 1;
        store
            .write(slot.clone(), vec![frame.clone()], Some(0))
            .unwrap();
        frame.revision = 2;
        frame.turn = 4;
        slot.revision = 2;
        slot.turn = 4;
        assert!(store
            .write(slot.clone(), vec![frame.clone()], Some(1))
            .is_err());
        store
            .connection()
            .unwrap()
            .execute_batch(
                "CREATE TEMP TRIGGER failed_frame BEFORE INSERT ON frames WHEN NEW.revision = 3
             BEGIN SELECT RAISE(ABORT, 'simulated storage failure'); END;",
            )
            .unwrap();
        frame.turn = 2;
        let mut last = frame.clone();
        last.revision = 3;
        last.turn = 3;
        slot.revision = 3;
        slot.turn = 3;
        assert!(store.write(slot, vec![frame, last], Some(1)).is_err());
        drop(store);
        let reopened = SaveStore::open(&path).unwrap();
        assert_eq!(
            reopened
                .connection()
                .unwrap()
                .query_row("SELECT count(*) FROM frames", [], |row| row
                    .get::<_, i64>(0))
                .unwrap(),
            2
        );
        assert_eq!(
            reopened
                .connection()
                .unwrap()
                .query_row("SELECT revision FROM saves", [], |row| row.get::<_, i64>(0))
                .unwrap(),
            1
        );
        drop(reopened);
        std::fs::remove_file(path).unwrap();
    }
}
