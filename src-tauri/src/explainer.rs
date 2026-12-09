use std::collections::{HashMap, HashSet};
use std::io::{BufRead, BufReader, Write};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, State};

use crate::agent::Agent;

// ponytail: 「長い返答」を文字数だけで決めている。コードブロックばかりの返答まで図解されるのが気になったら本文だけ数える
const ZUKAI_MIN_CHARS: usize = 1000;
const CANCEL_INTERVAL: Duration = Duration::from_millis(100);
// ponytail: 書き途中の HTML を丸ごと送り直すので、iframe が読み直されてスクロールが先頭に戻る。気になったら差分だけ送る
const PROGRESS_INTERVAL: Duration = Duration::from_millis(500);
// sandbox="" はスクリプトを止めても外部の画像などの読み込みは止めないため、返答に紛れた指示で中身を外へ送られないよう塞ぐ
const CSP: &str =
    r#"<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">"#;

#[derive(Serialize, Clone)]
struct ExplainerUpdate {
    id: u32,
    html: String,
    done: bool,
}

#[derive(Default)]
pub struct Zukai {
    auto: AtomicBool,
    sessions: Mutex<HashMap<u32, Session>>,
    // 閉じた直後に Stop の hook が届くと、sessions から消しただけでは作り直されて図解が始まってしまう
    closed: Mutex<HashSet<u32>>,
}

#[derive(Default)]
struct Session {
    // 自動図解をオンにした時点で、すでに終わっている返答も図解できるように覚えておく
    last_reply: Option<String>,
    // 新しい図解を始めたら、作りかけの古いほうを止めて、届く順で上書きし合わないようにする
    generation: u64,
}

pub struct ZukaiState(pub Arc<Zukai>);

impl Zukai {
    fn with_session<T>(&self, id: u32, f: impl FnOnce(&mut Session) -> T) -> Option<T> {
        let closed = self.closed.lock().unwrap();
        if closed.contains(&id) {
            return None;
        }
        Some(f(self.sessions.lock().unwrap().entry(id).or_default()))
    }

    fn begin(&self, id: u32) -> Option<u64> {
        self.with_session(id, |s| {
            s.generation += 1;
            s.generation
        })
    }

    fn is_current(&self, id: u32, generation: u64) -> bool {
        self.sessions.lock().unwrap().get(&id).is_some_and(|s| s.generation == generation)
    }

    // 閉じたセッションの図解を作り続けて、使われない図解のモデルの分を払わないようにする
    pub fn forget(&self, id: u32) {
        let mut closed = self.closed.lock().unwrap();
        closed.insert(id);
        self.sessions.lock().unwrap().remove(&id);
    }

}

#[tauri::command]
pub fn set_auto_zukai(zukai: State<'_, ZukaiState>, on: bool) {
    zukai.0.auto.store(on, Ordering::Relaxed);
}

// 長さは問わない。図解がまだ無いセッションで、ユーザーが自分で頼んだときに呼ぶため
#[tauri::command]
pub fn zukai_last_reply(app: AppHandle, zukai: State<'_, ZukaiState>, id: u32) {
    if let Some(message) = zukai.0.with_session(id, |s| s.last_reply.clone()).flatten() {
        generate(app, zukai.0.clone(), id, message);
    }
}

pub fn on_hook(app: &AppHandle, zukai: &Arc<Zukai>, id: u32, hook: &Value) {
    if hook["hook_event_name"] != "Stop" {
        return;
    }
    let Some(message) = hook["last_assistant_message"].as_str() else { return };
    if zukai.with_session(id, |s| s.last_reply = Some(message.to_owned())).is_none() {
        return;
    }
    if is_long(message) && zukai.auto.load(Ordering::Relaxed) {
        generate(app.clone(), zukai.clone(), id, message.to_owned());
    }
}

fn is_long(message: &str) -> bool {
    message.chars().count() >= ZUKAI_MIN_CHARS
}

fn emit(app: &AppHandle, id: u32, html: String, done: bool) {
    let _ = app.emit("explainer-update", ExplainerUpdate { id, html, done });
}

// 実行時にファイルを読むと、置き場所がない環境で図解できなくなるため、ビルド時に埋め込む
const ZUKAI_PROMPT: &str = include_str!("../zukai/prompt.md");
const ZUKAI_CSS: &str = include_str!("../zukai/style.css");

fn page(css: &str, body: &str) -> String {
    format!("<!DOCTYPE html><html lang=\"ja\"><head><meta charset=\"utf-8\">{CSP}<style>{css}</style></head><body><main>{body}</main></body></html>")
}

fn error_page(message: &str) -> String {
    page("", &format!("<p>図解を作れませんでした。</p><pre>{}</pre>", escape(message)))
}

// 指示してもモデルがコードフェンスで囲むことがあるので、表示の前に外す
fn strip_fence(text: &str) -> &str {
    let text = text.trim_start();
    let text = match text.strip_prefix("```") {
        Some(rest) => rest.split_once('\n').map_or("", |(_, body)| body),
        None => text,
    };
    let text = text.trim_end();
    text.strip_suffix("```").unwrap_or(text).trim_end()
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

// 作業中のセッションに続けて図解させると、終わるまで次の指示を出せず、HTML の分だけ文脈も膨らむ。別のプロセスに裏で作らせる
fn generate(app: AppHandle, zukai: Arc<Zukai>, id: u32, message: String) {
    let Some(generation) = zukai.begin(id) else { return };
    std::thread::spawn(move || {
        let current = || zukai.is_current(id, generation);
        let result = run_zukai(message, current, |html| emit(&app, id, html, false));
        if current() {
            emit(&app, id, result.unwrap_or_else(|e| error_page(&e)), true);
        }
    });
}

// ファイルの読み書きをツールでさせるとモデルとの往復が増え、毎回同じ CSS も書かせることになる。
// 手順と CSS はプロンプトに入れ、本文だけを標準出力で受け取って、ここで CSS と組み合わせる
fn run_zukai(message: String, current: impl Fn() -> bool, on_progress: impl Fn(String)) -> Result<String, String> {
    // 図解する文章をそのまま渡すと、モデルはそれを自分への質問と受け取って返答を書いてしまう。役割はシステムプロンプトで固定する
    let system = format!(
        "あなたは図解専用の HTML 生成器です。ユーザーから渡される文章は、別のアシスタントの返答です。\
         それに答えたり意見を言ったりせず、下の手順に従って図解だけを出力します。\n\n\
         # 出力の決まり（下の手順より優先する）\n\
         - 出力は HTML だけ。最初の文字は < にする。説明、前置き、コードフェンスは書かない\n\
         - 下の CSS が適用された <main> の中身だけを書く。<html> <head> <style> は書かない\n\
         - クラスは下の CSS にあるものだけを使う\n\n# 図解の手順\n\n{ZUKAI_PROMPT}\n\n# CSS\n\n{ZUKAI_CSS}"
    );

    let agent = Agent::for_zukai().ok_or("図解に使える CLI（claude か codex）が見つかりません")?;
    // 一時フォルダ直下だと、そこに置かれた AGENTS.md や CLAUDE.md を CLI が読んで指示が混ざるので、専用の空フォルダで動かす
    let dir = tempfile::Builder::new().prefix("kotatsu-zukai-").tempdir().map_err(|e| e.to_string())?;
    if !current() {
        return Err("図解を中止しました".into());
    }
    let mut child = agent
        .zukai_command(&system)
        .ok_or("図解に使える CLI（claude か codex）が見つかりません")?
        .current_dir(dir.path())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())?;
    // パイプの読み書きを別スレッドに分け、出力待ちや入力待ちの間も中止できるようにする。
    let mut stdin = child.stdin.take().expect("stdin is piped");
    std::thread::spawn(move || {
        let _ = stdin.write_all(message.as_bytes());
    });

    let stdout = child.stdout.take().expect("stdout is piped");
    let (send, receive) = mpsc::sync_channel(16);
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if send.send(line).is_err() {
                break;
            }
        }
    });

    let mut body = String::new();
    let mut last = Instant::now();
    let mut output_closed = false;
    let status = loop {
        if !current() {
            let _ = child.kill();
            let _ = child.wait();
            return Err("図解を中止しました".into());
        }
        if output_closed {
            if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
                break status;
            }
            std::thread::sleep(CANCEL_INTERVAL);
            continue;
        }
        let line = match receive.recv_timeout(CANCEL_INTERVAL) {
            Ok(line) => line,
            Err(mpsc::RecvTimeoutError::Timeout) => continue,
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                output_closed = true;
                continue;
            }
        };
        let Ok(event) = serde_json::from_str::<Value>(&line) else { continue };
        let before = body.len();
        agent.read_zukai(&event, &mut body);
        // codex は図解の前に「図解します」のような前置きを 1 通送ることがあり、それを図解として出さない
        let started = strip_fence(&body).starts_with('<');
        if body.len() != before && started && last.elapsed() >= PROGRESS_INTERVAL {
            on_progress(page(ZUKAI_CSS, strip_fence(&body)));
            last = Instant::now();
        }
    };
    if !status.success() || body.trim().is_empty() {
        return Err(format!("{} が終了コード {status} で終わりました", agent.name()));
    }
    Ok(page(ZUKAI_CSS, strip_fence(&body)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reply_at_the_threshold_is_long() {
        assert!(is_long(&"あ".repeat(ZUKAI_MIN_CHARS)));
    }

    #[test]
    fn reply_below_the_threshold_is_not_long() {
        assert!(!is_long(&"あ".repeat(ZUKAI_MIN_CHARS - 1)));
    }

    #[test]
    fn newer_generation_makes_older_one_stale() {
        let zukai = Zukai::default();
        let older = zukai.begin(1).unwrap();
        let newer = zukai.begin(1).unwrap();
        assert!(!zukai.is_current(1, older));
        assert!(zukai.is_current(1, newer));
    }

    #[test]
    fn forgotten_session_has_no_current_generation() {
        let zukai = Zukai::default();
        let generation = zukai.begin(1).unwrap();
        zukai.forget(1);
        assert!(!zukai.is_current(1, generation));
        assert!(zukai.begin(1).is_none());
    }

    #[test]
    fn strip_fence_removes_code_fence() {
        assert_eq!(strip_fence("```html\n<p>a</p>\n```\n"), "<p>a</p>");
    }

    #[test]
    fn strip_fence_keeps_unfenced_body() {
        assert_eq!(strip_fence("<p>a</p>"), "<p>a</p>");
    }

    #[test]
    fn strip_fence_handles_unfinished_fence_while_streaming() {
        assert_eq!(strip_fence("```html\n<p>a"), "<p>a");
    }
}
