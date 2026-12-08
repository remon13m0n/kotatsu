use std::time::Duration;

use tauri::AppHandle;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_updater::{Update, UpdaterExt};

// 起動しっぱなしで使われるアプリなので、起動時だけでなく一定間隔でも確認する
const INTERVAL: Duration = Duration::from_secs(24 * 60 * 60);

// ダイアログの blocking_show はメインスレッドで呼ぶと固まるので、どれも専用のスレッドから呼ぶ
pub fn watch(app: AppHandle) {
    // pnpm tauri dev で配布版への更新を勧められても、入れると開発中のビルドが上書きされる
    if cfg!(debug_assertions) {
        return;
    }
    std::thread::spawn(move || {
        let mut declined = None;
        loop {
            match latest(&app) {
                Ok(Some(update)) if declined.as_ref() != Some(&update.version) => {
                    declined = Some(update.version.clone());
                    offer(&app, update);
                }
                Ok(_) => {}
                // 自動の確認はオフラインでも毎回失敗するので、ダイアログでは知らせない
                Err(e) => eprintln!("update check failed: {e}"),
            }
            std::thread::sleep(INTERVAL);
        }
    });
}

#[tauri::command]
pub fn check_update(app: AppHandle) {
    std::thread::spawn(move || {
        if cfg!(debug_assertions) {
            return notify(&app, "開発中のビルドは更新しません".into());
        }
        match latest(&app) {
            Ok(Some(update)) => offer(&app, update),
            Ok(None) => notify(&app, format!("最新の版です（{}）", app.package_info().version)),
            Err(e) => notify(&app, format!("アップデートを確認できませんでした: {e}")),
        }
    });
}

fn latest(app: &AppHandle) -> tauri_plugin_updater::Result<Option<Update>> {
    tauri::async_runtime::block_on(async { app.updater()?.check().await })
}

fn offer(app: &AppHandle, update: Update) {
    // 勝手に再起動すると、ターミナルで動いているシェルやエージェントが止まるので必ず聞く
    let accepted = app
        .dialog()
        .message(format!(
            "kotatsu {} が出ています（今は {}）。\n更新すると再起動し、開いているターミナルは終了します。",
            update.version, update.current_version
        ))
        .title("アップデート")
        .buttons(MessageDialogButtons::OkCancelCustom("更新して再起動".into(), "あとで".into()))
        .blocking_show();
    if !accepted {
        return;
    }
    match tauri::async_runtime::block_on(update.download_and_install(|_, _| {}, || {})) {
        Ok(()) => app.restart(),
        Err(e) => notify(app, format!("アップデートを入れられませんでした: {e}")),
    }
}

fn notify(app: &AppHandle, message: String) {
    app.dialog().message(message).title("アップデート").blocking_show();
}
