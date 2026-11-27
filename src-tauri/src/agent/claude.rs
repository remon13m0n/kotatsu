use std::path::Path;

use portable_pty::CommandBuilder;
use serde_json::{Value, json};

use super::now_ms;
use crate::hook_server::CharacterStatus;

// -n を付けるとタイトルがその名前に固定され、作業内容の要約で claude を見分けられなくなる
pub fn configure(cmd: &mut CommandBuilder, hook_url: &str, persona: Option<&Path>) {
    if let Some(file) = persona {
        cmd.arg("--append-system-prompt-file");
        cmd.arg(file);
    }
    cmd.arg("--settings");
    cmd.arg(settings_json(hook_url));
    // ユーザーの ~/.claude に置かずに、kotatsu で開いた claude にだけ図解の skill を渡す
    // ponytail: dev 用にリポジトリの kotatsu-plugin/ を直接読む。配布するときはリソース同梱に置き換える
    cmd.arg("--plugin-dir");
    cmd.arg(Path::new(env!("CARGO_MANIFEST_DIR")).join("../kotatsu-plugin"));
}

fn settings_json(url: &str) -> String {
    let hooks = json!([{ "type": "http", "url": url, "timeout": 5 }]);
    json!({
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
}
