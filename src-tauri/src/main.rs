#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ai;
mod backups;
mod saves;
use tauri::Manager;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let store = app
                .path()
                .app_data_dir()
                .map_err(std::io::Error::other)
                .and_then(|data| {
                    let mut directory = std::fs::DirBuilder::new();
                    directory.recursive(true);
                    #[cfg(unix)]
                    {
                        use std::os::unix::fs::DirBuilderExt;
                        directory.mode(0o700);
                    }
                    directory.create(&data)?;
                    saves::SaveStore::open(&data.join("worlds.sqlite3"))
                        .map_err(std::io::Error::other)
                })
                .unwrap_or_else(|error| {
                    eprintln!("게임 저장소를 열 수 없습니다: {error}");
                    saves::SaveStore::Unavailable
                });
            app.manage(store);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            backups::export_backup,
            backups::import_backup,
            saves::save_list,
            saves::save_slot,
            saves::save_write,
            saves::save_history,
            saves::save_revision,
            saves::save_frames,
            ai::set_provider_key,
            ai::has_provider_key,
            ai::request_completion,
        ])
        .run(tauri::generate_context!())
        .expect("STRATA를 시작하지 못했습니다.");
}
