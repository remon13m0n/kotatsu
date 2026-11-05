use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter};

// 作業中の claude と同じモデルだと図解に 1 分ほどかかるため、速さを優先する
const ZUKAI_MODEL: &str = "haiku";
// ponytail: 書き途中の HTML を丸ごと送り直すので、iframe が読み直されてスクロールが先頭に戻る。気になったら差分だけ送る
const PROGRESS_INTERVAL: Duration = Duration::from_millis(500);

#[derive(Serialize, Clone)]
struct ExplainerUpdate {
    id: u32,
    html: String,
    done: bool,
}

fn explainers_dir() -> PathBuf {
    Path::new(&std::env::var("HOME").unwrap_or_default()).join("explainers")
}

// claude が書いたパスをそのまま読むと、../ やシンボリックリンクで ~/explainers の外を読めてしまうため、実体のパスで確かめる
fn within(dir: &Path, path: &Path) -> Option<PathBuf> {
    let real = path.canonicalize().ok()?;
    let is_html = real.extension().is_some_and(|ext| ext == "html");
    (is_html && real.starts_with(dir.canonicalize().ok()?)).then_some(real)
}

pub fn explainer_path(path: &str) -> Option<PathBuf> {
    within(&explainers_dir(), Path::new(path))
}

#[tauri::command]
pub async fn read_explainer(path: String) -> Result<String, String> {
    let real = explainer_path(&path).ok_or_else(|| format!("~/explainers の HTML ではありません: {path}"))?;
    std::fs::read_to_string(real).map_err(|e| e.to_string())
}

fn zukai_dir() -> PathBuf {
    Path::new(&std::env::var("HOME").unwrap_or_default()).join(".claude/skills/zukai")
}

fn page(css: &str, body: &str) -> String {
    format!("<!DOCTYPE html><html lang=\"ja\"><head><meta charset=\"utf-8\"><style>{css}</style></head><body><main>{body}</main></body></html>")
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
pub fn generate(app: AppHandle, id: u32, message: String) {
    std::thread::spawn(move || {
        let emit = |html: String, done: bool| {
            let _ = app.emit("explainer-update", ExplainerUpdate { id, html, done });
        };
        match run_zukai(&message, |html| emit(html, false)) {
            Ok(html) => emit(html, true),
            Err(e) => emit(page("", &format!("<p>図解を作れませんでした。</p><pre>{}</pre>", escape(&e))), true),
        }
    });
}

// ファイルの読み書きをツールでさせるとモデルとの往復が増え、毎回同じ CSS も書かせることになる。
// 手順と CSS はプロンプトに入れ、本文だけを標準出力で受け取って、ここで CSS と組み合わせる
fn run_zukai(message: &str, mut on_progress: impl FnMut(String)) -> Result<String, String> {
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
         - クラスは下の CSS にあるものだけを使う\n\
         - ツールは使わない\n\n# 図解の手順\n\n{skill}\n\n# CSS\n\n{css}"
    );

    // 文章は数千文字になるので、引数ではなく標準入力で渡す。thinking に 10 秒ほどかかるため effort を下げる。
    // 図解のたびに、返答の本文が丸ごと入ったセッションの記録が溜まらないようにする。
    // ユーザー設定を読むと普段の claude 用の hook やプラグインまで動き、通知が鳴ったり指示が混ざったりする。
    // --bare は OAuth のログインを読まないため使えず、設定の読み込み元だけを絞る（一時フォルダにプロジェクト設定はない）
    let mut child = Command::new("claude")
        .args(["-p", "--model", ZUKAI_MODEL, "--effort", "low", "--no-session-persistence"])
        .args(["--setting-sources", "project", "--system-prompt", &system])
        .args(["--output-format", "stream-json", "--verbose", "--include-partial-messages"])
        .current_dir(std::env::temp_dir())
        .env("KOTATSU", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())?;
    child.stdin.take().ok_or("no stdin")?.write_all(message.as_bytes()).map_err(|e| e.to_string())?;

    let mut body = String::new();
    let mut last = Instant::now();
    for line in BufReader::new(child.stdout.take().ok_or("no stdout")?).lines() {
        let Ok(event) = serde_json::from_str::<Value>(&line.map_err(|e| e.to_string())?) else { continue };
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
    fn rejects_missing_file() {
        let root = fixture("missing");
        assert_eq!(within(&root.join("explainers"), &root.join("explainers/none.html")), None);
    }
}
