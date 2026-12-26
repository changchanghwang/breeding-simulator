use std::io::Write;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
pub async fn export_backup(
    app: AppHandle,
    json: String,
    file_name: String,
) -> Result<bool, String> {
    // The renderer supplies a display name. Only the user can select the destination.
    let suggested = std::path::Path::new(&file_name)
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("STRATA.json");
    let chosen = app
        .dialog()
        .file()
        .set_title("게임 백업 내보내기")
        .set_file_name(suggested)
        .add_filter("STRATA 백업", &["json"])
        .blocking_save_file();
    let Some(file) = chosen else { return Ok(false) };
    let path = file
        .into_path()
        .map_err(|_| "선택한 경로를 열 수 없습니다.")?;
    let parent = path.parent().ok_or("선택한 폴더를 열 수 없습니다.")?;
    let mut temp =
        tempfile::NamedTempFile::new_in(parent).map_err(|_| "백업을 작성할 수 없습니다.")?;
    temp.write_all(json.as_bytes())
        .and_then(|_| temp.as_file().sync_all())
        .map_err(|_| "백업 파일을 디스크에 기록하지 못했습니다.")?;
    temp.persist(path)
        .map_err(|_| "백업 파일을 저장하지 못했습니다.")?;
    Ok(true)
}

#[tauri::command]
pub async fn import_backup(app: AppHandle) -> Result<Option<String>, String> {
    let chosen = app
        .dialog()
        .file()
        .set_title("게임 백업 가져오기")
        .add_filter("STRATA 백업", &["json"])
        .blocking_pick_file();
    let Some(file) = chosen else { return Ok(None) };
    let path = file
        .into_path()
        .map_err(|_| "선택한 경로를 열 수 없습니다.")?;
    std::fs::read_to_string(path)
        .map(Some)
        .map_err(|_| "백업 파일을 읽지 못했습니다.".into())
}
