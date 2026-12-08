use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::Mutex;
use std::sync::mpsc::{self, Sender};
use std::sync::atomic::{AtomicU32, Ordering};

use portable_pty::{ChildKiller, CommandBuilder, MasterPty, PtySize, native_pty_system};
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, State};

use crate::explainer::ZukaiState;
use crate::agent::{self, Agent};
use crate::hook_server::{self, CharacterStatus, HookServer};

struct Session {
    master: Box<dyn MasterPty + Send>,
    input: Sender<String>,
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
    // Finder から起動したアプリには LANG が渡らない。ロケールが UTF-8 でないと pbcopy が __CF_USER_TEXT_ENCODING の
    // Shift_JIS で読み、claude のコピーした日本語が化ける。表示言語は変えたくないので LANG ではなく LC_CTYPE だけ補う
    if std::env::var_os("LC_ALL").is_none() && std::env::var_os("LC_CTYPE").is_none() {
        cmd.env("LC_CTYPE", "UTF-8");
    }
    let mut child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    let killer = child.clone_killer();

    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let mut writer = pair.master.take_writer().map_err(|e| e.to_string())?;

    // 子が入力を読まないと PTY への書き込みは止まる。pty_write はメインスレッドで動くので、そこで書くと画面ごと固まる
    let (input, queued) = mpsc::channel::<String>();
    std::thread::spawn(move || {
        for data in queued {
            if writer.write_all(data.as_bytes()).is_err() {
                break;
            }
        }
    });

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
        .insert(id, Session { master: pair.master, input, killer });
    Ok(())
}

// zsh は既定ではタイトルを送らないため、ZDOTDIR を差し替えて利用者の設定を読んだあとにフックを足す。
// 利用者の設定を書き換えずに済み、ZDOTDIR は最後に読む設定ファイルで元に戻す。
// /etc/zshrc が HISTFILE を差し替え後の ZDOTDIR から決めてしまい、履歴や履歴ベースの補完が空になるので、
// 履歴を読み込む前（.zshrc の直後）に利用者の場所へ戻す
const ZSH_RC: [&str; 4] = [".zshenv", ".zprofile", ".zshrc", ".zlogin"];
const ZSH_TITLE_HOOKS: &str = r#"
[[ $HISTFILE == $KOTATSU_ZDOTDIR/* ]] && HISTFILE=$KOTATSU_USER_ZDOTDIR/.zsh_history
autoload -Uz add-zsh-hook
_kotatsu_precmd() { print -Pn '\e]0;%1~\a' }
_kotatsu_preexec() { print -Pn '\e]0;%1~ — '; print -rn -- "${1//[[:cntrl:]]/ }"; print -n '\a' }
add-zsh-hook precmd _kotatsu_precmd
add-zsh-hook preexec _kotatsu_preexec
[[ -o login ]] || ZDOTDIR=$KOTATSU_USER_ZDOTDIR
"#;

fn install_zsh_title(cmd: &mut CommandBuilder) -> Result<(), String> {
    let dir = std::env::temp_dir().join("kotatsu-zsh");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    for name in ZSH_RC {
        let mut rc = format!(
            "ZDOTDIR=$KOTATSU_USER_ZDOTDIR\n\
             [[ -f $ZDOTDIR/{name} ]] && source $ZDOTDIR/{name}\n\
             KOTATSU_USER_ZDOTDIR=$ZDOTDIR\n"
        );
        match name {
            ".zshrc" => {
                rc.push_str("ZDOTDIR=$KOTATSU_ZDOTDIR\n");
                rc.push_str(ZSH_TITLE_HOOKS);
            }
            ".zlogin" => {}
            _ => rc.push_str("ZDOTDIR=$KOTATSU_ZDOTDIR\n"),
        }
        std::fs::write(dir.join(name), rc).map_err(|e| e.to_string())?;
    }
    let user = std::env::var("ZDOTDIR")
        .or_else(|_| std::env::var("HOME"))
        .map_err(|e| e.to_string())?;
    cmd.env("KOTATSU_USER_ZDOTDIR", user);
    cmd.env("KOTATSU_ZDOTDIR", &dir);
    cmd.env("ZDOTDIR", &dir);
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
    if cmd.get_shell().ends_with("/zsh") {
        install_zsh_title(&mut cmd)?;
    }
    spawn(&ptys, id, cmd, cols, rows, on_data, |_| {})?;
    Ok(id)
}

// SHELL がない・実行できないときは OS のユーザー情報のシェル、それもだめなら /bin/sh になる。
// zsh 決め打ちにすると zsh のない Linux で起動できない。Windows では cmd.exe が返り、-ilc が通らない
// shortcut: Unix 前提。Windows に対応するときにここと呼び出し側の -ilc を分岐する
pub fn user_shell() -> String {
    CommandBuilder::new_default_prog().get_shell()
}

#[tauri::command]
pub fn pty_spawn_agent(
    app: AppHandle,
    ptys: State<'_, Ptys>,
    hook: State<'_, HookServer>,
    agent: Agent,
    dir: String,
    character: Option<String>,
    resume: Option<String>,
    cols: u16,
    rows: u16,
    on_data: Channel,
) -> Result<u32, String> {
    if let Some(id) = resume.as_deref().filter(|id| !agent::is_session_id(id)) {
        return Err(format!("invalid session id: {id}"));
    }
    // hook の URL に埋め込むため、起動前に ID を決める
    let id = ptys.next_id.fetch_add(1, Ordering::Relaxed);

    // claude を直接起動すると、PATH がアプリ起動時に / で取り込んだものに固まり、mise などがプロジェクトごとに切り替える
    // node のバージョンが効かない。プロジェクトのフォルダで対話ログインシェルを通し、.zshrc に PATH を決めさせる
    // ponytail: "$@" は sh 系の書き方なので fish では動かない。fish の人が使うなら $argv に分岐する
    let mut cmd = CommandBuilder::new(user_shell());
    // コマンド名を -c の文字列に埋め込むと、シェルの記号として解釈されうるので $0 で渡す
    cmd.args(["-ilc", "exec \"$0\" \"$@\"", agent.name()]);
    let persona = match character {
        Some(character) => {
            // ファイルパスの一部になるため、ディレクトリをまたぐ値は受け付けない
            if !character.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
                return Err(format!("invalid character name: {character}"));
            }
            // ponytail: キャラ定義は dev 用にリポジトリの characters/ を直接読む。配布するときはリソース同梱に置き換える
            Some(Path::new(env!("CARGO_MANIFEST_DIR")).join(format!("../characters/{character}.md")))
        }
        None => None,
    };
    agent.configure(&mut cmd, &hook.url(agent, id), persona.as_deref(), resume.as_deref())?;
    cmd.cwd(dir);

    spawn(&ptys, id, cmd, cols, rows, on_data, move |exit_code| {
        hook_server::emit_status(&app, id, CharacterStatus::Dead { exit_code }, None);
    })?;
    Ok(id)
}

#[tauri::command]
pub fn pty_write(ptys: State<'_, Ptys>, id: u32, data: String) -> Result<(), String> {
    let sessions = ptys.sessions.lock().unwrap();
    let s = sessions.get(&id).ok_or("no such pty")?;
    s.input.send(data).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn pty_resize(ptys: State<'_, Ptys>, id: u32, cols: u16, rows: u16) -> Result<(), String> {
    let sessions = ptys.sessions.lock().unwrap();
    let s = sessions.get(&id).ok_or("no such pty")?;
    s.master.resize(size(cols, rows)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn pty_kill(ptys: State<'_, Ptys>, zukai: State<'_, ZukaiState>, id: u32) {
    if let Some(mut s) = ptys.sessions.lock().unwrap().remove(&id) {
        let _ = s.killer.kill();
    }
    zukai.0.forget(id);
}
