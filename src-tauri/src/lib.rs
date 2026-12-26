mod ai;
mod db;
mod error;
mod import;
mod library;
mod pptx;
mod secrets;
mod voice;

use tauri::Manager;


fn data_root(app: &tauri::App) -> Result<std::path::PathBuf, Box<dyn std::error::Error>> {
    // SWM_DATA_DIR lets tests and portable installs use their own folder.
    match std::env::var_os("SWM_DATA_DIR") {
        Some(d) => Ok(d.into()),
        None => Ok(app.path().app_data_dir()?),
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let store = db::Store::open(&data_root(app)?).map_err(|e| e.to_string())?;
            import::sweep(&store).map_err(|e| e.to_string())?;
            app.manage(store);
            app.manage(secrets::Secrets::default());
            app.manage(import::Converter::default());
            app.manage(ai::Running::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            library::get_library,
            library::create_item,
            library::rename_item,
            library::move_item,
            library::delete_item,
            library::update_course,
            library::set_chapter_complete,
            library::open_document,
            library::save_position,
            library::mark_seen,
            library::set_bookmark,
            library::save_note,
            library::add_annotation,
            library::delete_annotation,
            library::get_slide_text,
            library::save_slide_text,
            library::search_library,
            library::start_session,
            library::touch_session,
            library::get_chat,
            library::add_chat,
            library::clear_chat,
            library::save_quiz_result,
            library::get_settings,
            library::save_settings,
            library::data_location,
            library::export_data,
            library::delete_all_materials,
            import::inspect_paths,
            import::converter_available,
            import::import_file,
            import::finish_import,
            import::document_size,
            import::read_document,
            import::read_cover,
            secrets::set_key,
            secrets::key_status,
            secrets::delete_key,
            ai::ai_stream,
            ai::ai_cancel,
            ai::ai_models,
            voice::voice_list,
            voice::voice_speak,
        ])
        .run(tauri::generate_context!())
        .expect("could not start Study With Me");
}
