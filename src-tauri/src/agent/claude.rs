use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

use portable_pty::CommandBuilder;
use serde_json::{Value, json};

use crate::hook_server::CharacterStatus;

// -n を付けるとタイトルがその名前に固定され、作業内容の要約で claude を見分けられなくなる
pub fn configure(cmd: &mut CommandBuilder, hook_url: &str, persona: Option<&str>, resume: Option<&str>) -> Result<(), String> {
    if let Some(id) = resume {
        cmd.arg("--resume");
        cmd.arg(id);
    }
    if let Some(text) = persona {
        cmd.arg("--append-system-prompt");
        cmd.arg(text);
    }
    cmd.arg("--settings");
    cmd.arg(settings_json(hook_url));
    Ok(())
}

fn settings_json(url: &str) -> String {
    let hooks = json!([{ "type": "http", "url": url, "timeout": 5 }]);
    // sandbox を有効にしたプロジェクトでは HTTP hook も sandbox の通信制限を受けて 403 になる。
    // ポートなしの 127.0.0.1 だと sandbox 内のコマンドが手元の全サービスに届くので、hook サーバーのポートだけ許す
    let host_port = url.trim_start_matches("http://").split('/').next().unwrap_or_default();
    json!({
        "sandbox": { "network": { "allowedDomains": [host_port] } },
        "hooks": {
            "UserPromptSubmit": [{ "hooks": hooks }],
            "PreToolUse": [{ "hooks": hooks }],
            "PostToolUse": [{ "hooks": hooks }],
            // idle_prompt（入力待ちのまま放置）まで許可待ち扱いにしないよう絞る
            "Notification": [{ "matcher": "permission_prompt", "hooks": hooks }],
            "Stop": [{ "hooks": hooks }],
        }
    })
    .to_string()
}

pub fn to_status(hook: &Value) -> Option<CharacterStatus> {
    let text = |key: &str| hook[key].as_str().unwrap_or_default().to_string();
    match hook["hook_event_name"].as_str()? {
        "UserPromptSubmit" | "PostToolUse" => Some(CharacterStatus::Thinking { since: now_ms() }),
        "PreToolUse" => Some(CharacterStatus::Working {
            tool: text("tool_name"),
            input: summarize(&hook["tool_input"]),
        }),
        "Notification" => Some(CharacterStatus::Waiting),
        "Stop" => Some(CharacterStatus::Done { line: text("last_assistant_message") }),
        _ => None,
    }
}

fn summarize(tool_input: &Value) -> String {
    ["command", "file_path", "pattern", "url", "description"]
        .iter()
        .find_map(|key| tool_input[*key].as_str())
        .unwrap_or_default()
        .to_string()
}

// 作業用のモデルだと図解に 1 分ほどかかるため、速さを優先する
const ZUKAI_MODEL: &str = "haiku";

// 文章は数千文字になるので、引数ではなく標準入力で渡す。thinking に 10 秒ほどかかるため effort を下げる。
// 図解のたびに、返答の本文が丸ごと入ったセッションの記録が溜まらないようにする。
// ユーザー設定を読むと普段の claude 用の hook やプラグインまで動き、通知が鳴ったり指示が混ざったりする。
// --bare は OAuth のログインを読まないため使えず、設定の読み込み元だけを絞る（一時フォルダにプロジェクト設定はない）。
// ツールは、返答に紛れた指示で一時フォルダのファイルを読まれないよう、プロンプトで頼むだけでなく渡さない
pub fn zukai_command(system_prompt: &str) -> Command {
    let mut cmd = Command::new("claude");
    cmd.env("CLAUDE_CODE_SAFE_MODE", "1")
        .args(["-p", "--model", ZUKAI_MODEL, "--effort", "low", "--no-session-persistence", "--tools", ""])
        .args(["--setting-sources", "project", "--strict-mcp-config", "--system-prompt", system_prompt])
        .args(["--output-format", "stream-json", "--verbose", "--include-partial-messages"]);
    cmd
}

pub fn read_zukai(event: &Value, body: &mut String) {
    let delta = &event["event"]["delta"];
    if event["type"] == "stream_event" && delta["type"] == "text_delta" {
        body.push_str(delta["text"].as_str().unwrap_or_default());
    }
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn status_of(hook: Value) -> Option<Value> {
        to_status(&hook).map(|s| serde_json::to_value(s).unwrap())
    }

    #[test]
    fn pre_tool_use_becomes_working_with_bash_command() {
        let status = status_of(json!({
            "hook_event_name": "PreToolUse",
            "tool_name": "Bash",
            "tool_input": { "command": "yarn test", "description": "run tests" }
        }));
        assert_eq!(status, Some(json!({ "kind": "working", "tool": "Bash", "input": "yarn test" })));
    }

    #[test]
    fn stop_becomes_done_with_last_message() {
        let status = status_of(json!({ "hook_event_name": "Stop", "last_assistant_message": "終わりました" }));
        assert_eq!(status, Some(json!({ "kind": "done", "line": "終わりました" })));
    }

    #[test]
    fn unknown_event_is_ignored() {
        assert_eq!(status_of(json!({ "hook_event_name": "SessionStart" })), None);
    }

    #[test]
    fn read_zukai_appends_streamed_text() {
        let event = json!({
            "type": "stream_event",
            "event": { "type": "content_block_delta", "delta": { "type": "text_delta", "text": "<p>" } }
        });
        let mut body = String::from("<h1>");
        read_zukai(&event, &mut body);
        assert_eq!(body, "<h1><p>");
    }

    #[test]
    fn sandbox_allows_only_the_hook_server_port() {
        let settings: Value = serde_json::from_str(&settings_json("http://127.0.0.1:63994/hook/abc/claude/9")).unwrap();
        assert_eq!(settings["sandbox"]["network"]["allowedDomains"], json!(["127.0.0.1:63994"]));
    }
}
