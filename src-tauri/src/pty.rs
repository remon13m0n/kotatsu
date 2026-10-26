use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, Ordering};

use portable_pty::{ChildKiller, CommandBuilder, MasterPty, PtySize, native_pty_system};
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, State};

use crate::hook_server::{self, CharacterStatus, HookPort};

struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    killer: Box<dyn ChildKiller + Send + Sync>,
}

#[derive(Default)]
pub struct Ptys {
    next_id: AtomicU32,
    sessions: Mutex<HashMap<u32, Session>>,
}

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize { rows, cols, pixel_width: 0, pixel_height: 0 }
}

fn spawn(
    ptys: &Ptys,
    id: u32,
    mut cmd: CommandBuilder,
    cols: u16,
    rows: u16,
    on_data: Channel,
    on_exit: impl FnOnce(u32) + Send + 'static,
) -> Result<(), String> {
    let pair = native_pty_system()
        .openpty(size(cols, rows))
        .map_err(|e| e.to_string())?;

    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    let mut child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    let killer = child.clone_killer();

    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;

    // JSON にすると 1 バイトが数文字の数値配列になるため、Raw で ArrayBuffer として送る
    // ponytail: フロー制御なし。大量出力でフロントが詰まるなら xterm の write コールバックで背圧をかける
    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    if on_data.send(InvokeResponseBody::Raw(buf[..n].to_vec())).is_err() {
                        break;
                    }
                }
            }
        }
        on_exit(child.wait().map_or(1, |s| s.exit_code()));
    });

    ptys.sessions
        .lock()
        .unwrap()
        .insert(id, Session { master: pair.master, writer, killer });
    Ok(())
}

#[tauri::command]
pub fn pty_spawn(
    ptys: State<'_, Ptys>,
    dir: String,
    cols: u16,
    rows: u16,
    on_data: Channel,
) -> Result<u32, String> {
    let id = ptys.next_id.fetch_add(1, Ordering::Relaxed);
    let mut cmd = CommandBuilder::new_default_prog();
    cmd.cwd(dir);
    spawn(&ptys, id, cmd, cols, rows, on_data, |_| {})?;
    Ok(id)
}

#[tauri::command]
pub fn pty_spawn_claude(
    app: AppHandle,
    ptys: State<'_, Ptys>,
    hook_port: State<'_, HookPort>,
    dir: String,
    character: Option<String>,
    cols: u16,
    rows: u16,
    on_data: Channel,
) -> Result<u32, String> {
    // hook の URL に埋め込むため、起動前に ID を決める
    let id = ptys.next_id.fetch_add(1, Ordering::Relaxed);

    let mut cmd = CommandBuilder::new("claude");
    // -n を付けるとタイトルがその名前に固定され、作業内容の要約で claude を見分けられなくなる
    if let Some(character) = character {
        // ファイルパスの一部になるため、ディレクトリをまたぐ値は受け付けない
        if !character.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
            return Err(format!("invalid character name: {character}"));
        }
        // ponytail: キャラ定義は dev 用にリポジトリの characters/ を直接読む。配布するときはリソース同梱に置き換える
        let characters = Path::new(env!("CARGO_MANIFEST_DIR")).join("../characters");
        cmd.arg("--append-system-prompt-file");
        cmd.arg(characters.join(format!("{character}.md")));
    }
    cmd.arg("--settings");
    cmd.arg(hook_server::settings_json(hook_port.0, id));
    cmd.cwd(dir);

    spawn(&ptys, id, cmd, cols, rows, on_data, move |exit_code| {
        hook_server::emit_status(&app, id, CharacterStatus::Dead { exit_code });
    })?;
    Ok(id)
}

#[tauri::command]
pub fn pty_write(ptys: State<'_, Ptys>, id: u32, data: String) -> Result<(), String> {
    let mut sessions = ptys.sessions.lock().unwrap();
    let s = sessions.get_mut(&id).ok_or("no such pty")?;
    s.writer.write_all(data.as_bytes()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn pty_resize(ptys: State<'_, Ptys>, id: u32, cols: u16, rows: u16) -> Result<(), String> {
    let sessions = ptys.sessions.lock().unwrap();
    let s = sessions.get(&id).ok_or("no such pty")?;
    s.master.resize(size(cols, rows)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn pty_kill(ptys: State<'_, Ptys>, id: u32) {
    if let Some(mut s) = ptys.sessions.lock().unwrap().remove(&id) {
        let _ = s.killer.kill();
    }
}
