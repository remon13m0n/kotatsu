mod agent;
mod characters;
mod explainer;
mod files;
mod git;
mod hook_server;
mod pty;
mod updater;
mod workspace;

use std::sync::Arc;

#[cfg(target_os = "macos")]
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::Manager;

#[cfg(target_os = "macos")]
const CHECK_UPDATE: &str = "check_update";

// 既定メニューの「ウインドウを閉じる」が Cmd+W を先に奪うため、それだけ抜いたメニューを使う。
// 編集メニューを残すのは、xterm へのコピー＆ペーストがこのメニュー経由で届くから
// Linux と Windows ではウインドウの中にメニューバーとして出てしまい、コピー＆ペーストもメニューを通らないので macOS だけにする
#[cfg(target_os = "macos")]
fn menu(app: &tauri::AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    Menu::with_items(
        app,
        &[
            &Submenu::with_items(
                app,
                "kotatsu",
                true,
                &[
                    &PredefinedMenuItem::about(app, None, None)?,
                    &MenuItem::with_id(app, CHECK_UPDATE, "アップデートを確認…", true, None::<&str>)?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::hide(app, None)?,
                    &PredefinedMenuItem::hide_others(app, None)?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::quit(app, None)?,
                ],
            )?,
            &Submenu::with_items(
                app,
                "Edit",
                true,
                &[
                    &PredefinedMenuItem::undo(app, None)?,
                    &PredefinedMenuItem::redo(app, None)?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::cut(app, None)?,
                    &PredefinedMenuItem::copy(app, None)?,
                    &PredefinedMenuItem::paste(app, None)?,
                    &PredefinedMenuItem::select_all(app, None)?,
                ],
            )?,
            &Submenu::with_items(
                app,
                "Window",
                true,
                &[
                    &PredefinedMenuItem::minimize(app, None)?,
                    &PredefinedMenuItem::maximize(app, None)?,
                    &PredefinedMenuItem::fullscreen(app, None)?,
                ],
            )?,
        ],
    )
}

// Finder から起動したアプリの PATH は /usr/bin:/bin:/usr/sbin:/sbin だけで、claude も、claude が叩く node や brew のコマンドも見つからない。
// 呼び出し側ごとに場所を探すのではなく、ログインシェルの PATH を起動時に一度だけ取り込む。
// -i も付けるのは、PATH を .zshrc で通している人が多いため。.zshrc の出力が混ざってもいいよう印で挟んで取り出す
fn inherit_login_path() {
    let Ok(out) = std::process::Command::new(pty::user_shell())
        .args(["-ilc", "printf '__KOTATSU_PATH__%s__KOTATSU_PATH__' \"$PATH\""])
        .stdin(std::process::Stdio::null())
        .output()
    else {
        return;
    };
    let out = String::from_utf8_lossy(&out.stdout);
    if let Some(path) = out.split("__KOTATSU_PATH__").nth(1).filter(|p| !p.is_empty()) {
        // SAFETY: Tauri がスレッドを立てる前、main スレッドだけが動いている時点で呼んでいる
        unsafe { std::env::set_var("PATH", path) };
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    inherit_login_path();
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.menu(menu).on_menu_event(|app, event| {
        if event.id() == CHECK_UPDATE {
            updater::check_update(app.clone());
        }
    });
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        // 図解の iframe は sandbox でもリンクのクリックで自身を外部 URL へ移動でき、CSP では止められない。
        // 外部の URL は opener で既定のブラウザに渡すので、WebView 内の移動はアプリ自身と srcdoc だけに絞る
        .plugin(
            tauri::plugin::Builder::<tauri::Wry>::new("navigation-guard")
                // dev でもポートまで見ないと、localhost で動く別のサービスへ移動できてしまう
                .on_navigation(|_, url| {
                    url.scheme() == "tauri"
                        || url.scheme() == "about"
                        || (cfg!(dev) && url.host_str() == Some("localhost") && url.port() == Some(1420))
                })
                .build(),
        )
        .manage(pty::Ptys::default())
        .setup(|app| {
            let zukai = Arc::new(explainer::Zukai::default());
            app.manage(hook_server::start(app.handle().clone(), zukai.clone())?);
            app.manage(explainer::ZukaiState(zukai));
            updater::watch(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            pty::pty_spawn,
            pty::pty_spawn_agent,
            agent::installed_agents,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
            git::git_status,
            git::git_log,
            git::git_numstat,
            git::git_stage,
            git::git_commit,
            git::git_diff,
            git::git_files,
            git::git_show,
            git::git_worktrees,
            git::git_toplevel,
            git::git_full_hash,
            files::existing_paths,
            files::read_text,
            files::list_directory,
            files::read_project_file,
            files::read_project_image,
            files::read_image_at,
            files::copy_text,
            explainer::set_auto_zukai,
            explainer::zukai_last_reply,
            updater::check_update,
            workspace::load_workspace,
            workspace::save_workspace,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
