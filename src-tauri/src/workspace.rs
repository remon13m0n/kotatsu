use std::io::ErrorKind;
use std::path::PathBuf;

use tauri::{AppHandle, Manager};

// localStorage は macOS の WebView が後でまとめて書くため、更新で再起動した直前の変更が消えうる。ファイルに置く。
// 開発版と配布版を同時に開くと、同じセッションを両方が resume してしまうので保存先を分ける
const FILE: &str = if cfg!(debug_assertions) { "workspace-dev.json" } else { "workspace.json" };

fn path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join(FILE))
}

#[tauri::command]
pub fn load_workspace(app: AppHandle) -> Result<Option<String>, String> {
    match std::fs::read_to_string(path(&app)?) {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub fn save_workspace(app: AppHandle, json: String) -> Result<(), String> {
    let path = path(&app)?;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    // 書いている途中で落ちても前の内容が残るよう、別名で書いてから置き換える
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, json).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())
}
