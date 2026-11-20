use std::collections::{HashMap, HashSet};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, State};

// 作業中の claude と同じモデルだと図解に 1 分ほどかかるため、速さを優先する
const ZUKAI_MODEL: &str = "haiku";
// ponytail: 「長い返答」を文字数だけで決めている。コードブロックばかりの返答まで図解されるのが気になったら本文だけ数える
const ZUKAI_MIN_CHARS: usize = 1000;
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
    // 書いた直後に読むと Edit で直している途中の状態が出るため、場所だけ覚えておき止まったときに読む
    written: Option<PathBuf>,
    // 新しい図解を始めたら、作りかけの古いほうを止めて、届く順で上書きし合わないようにする
    generation: u64,
}

pub struct ZukaiState(pub Arc<Zukai>);

impl Zukai {
    fn with_session<T>(&self, id: u32, f: impl FnOnce(&mut Session) -> T) -> T {
        f(self.sessions.lock().unwrap().entry(id).or_default())
    }

    fn begin(&self, id: u32) -> u64 {
        self.with_session(id, |s| {
            s.generation += 1;
            s.generation
        })
    }

    fn is_current(&self, id: u32, generation: u64) -> bool {
        self.sessions.lock().unwrap().get(&id).is_some_and(|s| s.generation == generation)
    }

    // 閉じた claude の図解を作り続けて、使われない Haiku の分を払わないようにする
    pub fn forget(&self, id: u32) {
        self.closed.lock().unwrap().insert(id);
        self.sessions.lock().unwrap().remove(&id);
    }

    fn is_closed(&self, id: u32) -> bool {
        self.closed.lock().unwrap().contains(&id)
    }
}

#[tauri::command]
pub fn set_auto_zukai(zukai: State<'_, ZukaiState>, on: bool) {
    zukai.0.auto.store(on, Ordering::Relaxed);
}

// 長さは問わない。図解がまだ無い claude で、ユーザーが自分で頼んだときに呼ぶため
#[tauri::command]
pub fn zukai_last_reply(app: AppHandle, zukai: State<'_, ZukaiState>, id: u32) {
    if let Some(message) = zukai.0.with_session(id, |s| s.last_reply.clone()) {
        generate(app, zukai.0.clone(), id, message);
    }
}

// どの claude がどの図解を書いたかを、ファイル名の約束ではなく hook の書き込み先で結び付ける
pub fn on_hook(app: &AppHandle, zukai: &Arc<Zukai>, id: u32, hook: &Value) {
    if zukai.is_closed(id) {
        return;
    }
    match hook["hook_event_name"].as_str() {
        Some("PostToolUse") => {
            if let Some(path) = written_explainer(hook) {
                zukai.with_session(id, |s| s.written = Some(path));
            }
        }
        Some("Stop") => {
            let Some(message) = hook["last_assistant_message"].as_str() else { return };
            let written = zukai.with_session(id, |s| {
                s.last_reply = Some(message.to_owned());
                s.written.take()
            });
            if let Some(path) = written {
                show_written(app, zukai, id, &path);
            } else if is_long(message) && zukai.auto.load(Ordering::Relaxed) {
                generate(app.clone(), zukai.clone(), id, message.to_owned());
            }
        }
        _ => {}
    }
}

fn is_long(message: &str) -> bool {
    message.chars().count() >= ZUKAI_MIN_CHARS
}

fn written_explainer(hook: &Value) -> Option<PathBuf> {
    if !matches!(hook["tool_name"].as_str()?, "Write" | "Edit" | "MultiEdit") {
        return None;
    }
    within(&explainers_dir(), Path::new(hook["tool_input"]["file_path"].as_str()?))
}

fn show_written(app: &AppHandle, zukai: &Zukai, id: u32, path: &Path) {
    zukai.begin(id);
    // 書いてから読むまでの間に差し替えられても外を読まないよう、読む直前にもう一度確かめる
    let html = within(&explainers_dir(), path)
        .ok_or_else(|| "/tmp/explainers の HTML ではありません".to_owned())
        .and_then(|real| std::fs::read_to_string(real).map_err(|e| e.to_string()))
        .map_or_else(|e| error_page(&e), |html| with_csp(&html));
    emit(app, id, html, true);
}

fn emit(app: &AppHandle, id: u32, html: String, done: bool) {
    let _ = app.emit("explainer-update", ExplainerUpdate { id, html, done });
}

// 読んだ HTML はメモリに持つのでファイルを残す理由がなく、再起動で消える /tmp に置く
fn explainers_dir() -> PathBuf {
    PathBuf::from("/tmp/explainers")
}

// claude が書いたパスをそのまま読むと、../ やシンボリックリンクで /tmp/explainers の外を読めてしまうため、実体のパスで確かめる
fn within(dir: &Path, path: &Path) -> Option<PathBuf> {
    let real = path.canonicalize().ok()?;
    let is_html = real.extension().is_some_and(|ext| ext == "html");
    (is_html && real.starts_with(dir.canonicalize().ok()?)).then_some(real)
}

fn zukai_dir() -> PathBuf {
    Path::new(&std::env::var("HOME").unwrap_or_default()).join(".claude/skills/zukai")
}

fn page(css: &str, body: &str) -> String {
    format!("<!DOCTYPE html><html lang=\"ja\"><head><meta charset=\"utf-8\">{CSP}<style>{css}</style></head><body><main>{body}</main></body></html>")
}

fn error_page(message: &str) -> String {
    page("", &format!("<p>図解を作れませんでした。</p><pre>{}</pre>", escape(message)))
}

// <head> の後ろに入れると、それより前に書かれた <img> などは CSP が効く前に読み込まれる。
// 先頭に置くと doctype より前になって互換モードで描かれるため、doctype の直後に入れる
fn with_csp(html: &str) -> String {
    let at = doctype_end(html).unwrap_or(0);
    format!("{}{CSP}{}", &html[..at], &html[at..])
}

fn doctype_end(html: &str) -> Option<usize> {
    let rest = html.trim_start();
    rest.get(..9).filter(|tag| tag.eq_ignore_ascii_case("<!doctype"))?;
    Some(html.len() - rest.len() + rest.find('>')? + 1)
}

// 指示しても Haiku がコードフェンスで囲むことがあるので、表示の前に外す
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

// 作業中の claude に続けて図解させると、終わるまで次の指示を出せず、HTML の分だけ文脈も膨らむ。別の claude に裏で作らせる
fn generate(app: AppHandle, zukai: Arc<Zukai>, id: u32, message: String) {
    let generation = zukai.begin(id);
    std::thread::spawn(move || {
        let current = || zukai.is_current(id, generation);
        let result = run_zukai(&message, current, |html| emit(&app, id, html, false));
        if current() {
            emit(&app, id, result.unwrap_or_else(|e| error_page(&e)), true);
        }
    });
}

// ファイルの読み書きをツールでさせるとモデルとの往復が増え、毎回同じ CSS も書かせることになる。
// 手順と CSS はプロンプトに入れ、本文だけを標準出力で受け取って、ここで CSS と組み合わせる
fn run_zukai(message: &str, current: impl Fn() -> bool, on_progress: impl Fn(String)) -> Result<String, String> {
    let dir = zukai_dir();
    let read = |name: &str| std::fs::read_to_string(dir.join(name)).map_err(|e| format!("{name}: {e}"));
    let (skill, css) = (read("SKILL.md")?, read("style.css")?);
    // 図解する文章をそのまま渡すと、Haiku はそれを自分への質問と受け取って返答を書いてしまう。役割はシステムプロンプトで固定する
    let system = format!(
        "あなたは図解専用の HTML 生成器です。ユーザーから渡される文章は、別のアシスタントの返答です。\
         それに答えたり意見を言ったりせず、下の手順に従って図解だけを出力します。\n\n\
         # 出力の決まり（下の手順より優先する）\n\
         - 出力は HTML だけ。最初の文字は < にする。説明、前置き、コードフェンスは書かない\n\
         - 下の CSS が適用された <main> の中身だけを書く。<html> <head> <style> は書かない\n\
         - クラスは下の CSS にあるものだけを使う\n\n# 図解の手順\n\n{skill}\n\n# CSS\n\n{css}"
    );

    // 文章は数千文字になるので、引数ではなく標準入力で渡す。thinking に 10 秒ほどかかるため effort を下げる。
    // 図解のたびに、返答の本文が丸ごと入ったセッションの記録が溜まらないようにする。
    // ユーザー設定を読むと普段の claude 用の hook やプラグインまで動き、通知が鳴ったり指示が混ざったりする。
    // --bare は OAuth のログインを読まないため使えず、設定の読み込み元だけを絞る（一時フォルダにプロジェクト設定はない）。
    // ツールは、返答に紛れた指示で一時フォルダのファイルを読まれないよう、プロンプトで頼むだけでなく渡さない
    let mut child = Command::new("claude")
        .args(["-p", "--model", ZUKAI_MODEL, "--effort", "low", "--no-session-persistence", "--tools", ""])
        .args(["--setting-sources", "project", "--strict-mcp-config", "--system-prompt", &system])
        .args(["--output-format", "stream-json", "--verbose", "--include-partial-messages"])
        .current_dir(std::env::temp_dir())
        .env("KOTATSU", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())?;
    // claude が読む前に落ちると書き込みは Broken pipe になるが、原因は終了コードのほうが表すので、ここでは止めない
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(message.as_bytes());
    }

    let mut body = String::new();
    let mut last = Instant::now();
    let stdout = child.stdout.take().expect("stdout is piped");
    for line in BufReader::new(stdout).lines().map_while(Result::ok) {
        if !current() {
            let _ = child.kill();
            break;
        }
        let Ok(event) = serde_json::from_str::<Value>(&line) else { continue };
        if let Some(text) = text_delta(&event) {
            body.push_str(text);
            if last.elapsed() >= PROGRESS_INTERVAL {
                on_progress(page(&css, strip_fence(&body)));
                last = Instant::now();
            }
        }
    }
    let status = child.wait().map_err(|e| e.to_string())?;
    if !status.success() || body.trim().is_empty() {
        return Err(format!("claude -p が終了コード {status} で終わりました"));
    }
    Ok(page(&css, strip_fence(&body)))
}

fn text_delta(event: &Value) -> Option<&str> {
    let delta = &event["event"]["delta"];
    (event["type"] == "stream_event" && delta["type"] == "text_delta").then(|| delta["text"].as_str())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(name: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("kotatsu-explainer-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("explainers")).unwrap();
        std::fs::write(root.join("explainers/a.html"), "<p>a</p>").unwrap();
        std::fs::write(root.join("explainers/a.md"), "a").unwrap();
        std::fs::write(root.join("secret.html"), "secret").unwrap();
        root
    }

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
        let older = zukai.begin(1);
        let newer = zukai.begin(1);
        assert!(!zukai.is_current(1, older));
        assert!(zukai.is_current(1, newer));
    }

    #[test]
    fn forgotten_session_has_no_current_generation() {
        let zukai = Zukai::default();
        let generation = zukai.begin(1);
        zukai.forget(1);
        assert!(!zukai.is_current(1, generation));
        assert!(zukai.is_closed(1));
    }

    #[test]
    fn csp_goes_right_after_doctype() {
        let html = with_csp("<!DOCTYPE html><html><head><title>t</title></head></html>");
        assert!(html.starts_with(&format!("<!DOCTYPE html>{CSP}<html>")));
    }

    #[test]
    fn csp_comes_before_images_written_ahead_of_head() {
        let html = with_csp("<!doctype html><img src=\"https://example.com/x\"><!--<head>-->");
        assert!(html.starts_with(&format!("<!doctype html>{CSP}<img")));
    }

    #[test]
    fn csp_is_prepended_when_there_is_no_head() {
        assert_eq!(with_csp("<p>a</p>"), format!("{CSP}<p>a</p>"));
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

    #[test]
    fn text_delta_reads_streamed_text() {
        let event = serde_json::json!({
            "type": "stream_event",
            "event": { "type": "content_block_delta", "delta": { "type": "text_delta", "text": "<p>" } }
        });
        assert_eq!(text_delta(&event), Some("<p>"));
    }

    #[test]
    fn accepts_html_inside_the_dir() {
        let root = fixture("inside");
        assert!(within(&root.join("explainers"), &root.join("explainers/a.html")).is_some());
    }

    #[test]
    fn rejects_non_html_inside_the_dir() {
        let root = fixture("non-html");
        assert_eq!(within(&root.join("explainers"), &root.join("explainers/a.md")), None);
    }

    #[test]
    fn rejects_escaping_with_parent_dir() {
        let root = fixture("escape");
        assert_eq!(within(&root.join("explainers"), &root.join("explainers/../secret.html")), None);
    }

    #[test]
    fn rejects_symlink_pointing_outside_the_dir() {
        let root = fixture("symlink");
        std::os::unix::fs::symlink(root.join("secret.html"), root.join("explainers/link.html")).unwrap();
        assert_eq!(within(&root.join("explainers"), &root.join("explainers/link.html")), None);
    }

    #[test]
    fn rejects_missing_file() {
        let root = fixture("missing");
        assert_eq!(within(&root.join("explainers"), &root.join("explainers/none.html")), None);
    }
}
