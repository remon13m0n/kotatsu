use std::path::Path;
use std::process::Command;

use portable_pty::CommandBuilder;
use serde_json::Value;

use super::claude;
use crate::hook_server::CharacterStatus;

const EVENTS: [&str; 6] = ["UserPromptSubmit", "PreToolUse", "PostToolUse", "PermissionRequest", "Stop", "Interrupt"];

// codex は承認した hook をコマンド文字列のハッシュで覚えるので、URL を埋め込むとセッションごとに承認し直しになる。
// 文字列は固定にし、セッションごとに変わる URL は環境変数で渡す
const HOOK_COMMAND: &str = r#"curl -s -m 5 --data-binary @- "$KOTATSU_HOOK_URL" >/dev/null"#;

pub fn configure(cmd: &mut CommandBuilder, hook_url: &str, persona: Option<&Path>, resume: Option<&str>) -> Result<(), String> {
    cmd.env("KOTATSU_HOOK_URL", hook_url);
    // resume はサブコマンドなので、-c の設定より前に置く。ID は位置引数なので最後に足す
    if resume.is_some() {
        cmd.arg("resume");
    }
    // 既定のタイトルは「動作中の記号 | スレッド名 | フォルダ名」で、自動で付く要約が入らない。
    // kotatsu はタイトルをセッション名に使うので、要約だけを出させる
    cmd.arg("-c");
    cmd.arg(r#"tui.terminal_title=["thread-title"]"#);
    for event in EVENTS {
        cmd.arg("-c");
        cmd.arg(hook_override(event));
    }
    if let Some(file) = persona {
        let text = std::fs::read_to_string(file).map_err(|e| format!("{}: {e}", file.display()))?;
        cmd.arg("-c");
        // model_instructions_file は codex 本来の指示を丸ごと置き換えるので、こちらを使う。ユーザーが config.toml に書いた developer_instructions はこの値で上書きされる
        cmd.arg(format!("developer_instructions={}", toml_string(&text)));
    }
    if let Some(id) = resume {
        cmd.arg(id);
    }
    Ok(())
}

fn hook_override(event: &str) -> String {
    format!(r#"hooks.{event}=[{{hooks=[{{type="command",command={},timeout=5}}]}}]"#, toml_string(HOOK_COMMAND))
}

// JSON の文字列のエスケープは TOML の基本文字列としてもそのまま読める
fn toml_string(text: &str) -> String {
    serde_json::to_string(text).expect("a string always serializes")
}

// 速くて安いモデル。claude の Haiku に当たる
const ZUKAI_MODEL: &str = "gpt-6-luna";

// 図解に要らないツールを止める。apply_patch だけは設定で外せないので、読み取り専用の sandbox で書き込みを止める。
// ユーザー設定を読むと MCP や hook まで動くので読まない。kotatsu の hook も動かないよう hooks を止める
pub fn zukai_command(system_prompt: &str) -> Command {
    let mut cmd = Command::new("codex");
    cmd.args(["exec", "--json", "--ephemeral", "--skip-git-repo-check", "--ignore-user-config", "--ignore-rules"])
        .args(["-s", "read-only", "-m", ZUKAI_MODEL, "-c", r#"model_reasoning_effort="low""#])
        .args(["-c", r#"web_search="disabled""#]);
    for feature in [
        "shell_tool", "view_image", "apps", "plugins", "multi_agent", "image_generation", "browser_use",
        "computer_use", "hooks", "goals", "sleep_tool", "tool_suggest", "skill_search",
    ] {
        cmd.args(["--disable", feature]);
    }
    cmd.arg("-c").arg(format!("developer_instructions={}", toml_string(system_prompt)));
    cmd.arg("-");
    cmd
}

// --json は文字単位で流さず、書き終えた発言ごとに 1 行で届く。前置きの発言が先に来ることがあるので、最後の発言を本文にする
pub fn read_zukai(event: &Value, body: &mut String) {
    let item = &event["item"];
    if event["type"] == "item.completed"
        && item["type"] == "agent_message"
        && let Some(text) = item["text"].as_str()
    {
        text.clone_into(body);
    }
}

// codex は Claude 互換の形で hook を送ってくる。許可待ちだけ Notification ではなく PermissionRequest で届く
pub fn to_status(hook: &Value) -> Option<CharacterStatus> {
    match hook["hook_event_name"].as_str()? {
        "PermissionRequest" => Some(CharacterStatus::Waiting),
        // 中断すると Stop が来ないので、これを受けないと作業中のまま残る
        "Interrupt" => Some(CharacterStatus::Idle),
        _ => claude::to_status(hook),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn status_of(hook: Value) -> Option<Value> {
        to_status(&hook).map(|s| serde_json::to_value(s).unwrap())
    }

    #[test]
    fn permission_request_becomes_waiting() {
        assert_eq!(status_of(json!({ "hook_event_name": "PermissionRequest" })), Some(json!({ "kind": "waiting" })));
    }

    #[test]
    fn interrupt_becomes_idle() {
        assert_eq!(status_of(json!({ "hook_event_name": "Interrupt" })), Some(json!({ "kind": "idle" })));
    }

    #[test]
    fn stop_becomes_done_with_last_message() {
        let status = status_of(json!({ "hook_event_name": "Stop", "last_assistant_message": "終わりました" }));
        assert_eq!(status, Some(json!({ "kind": "done", "line": "終わりました" })));
    }

    #[test]
    fn hook_override_is_the_same_for_every_session() {
        assert_eq!(
            hook_override("Stop"),
            r#"hooks.Stop=[{hooks=[{type="command",command="curl -s -m 5 --data-binary @- \"$KOTATSU_HOOK_URL\" >/dev/null",timeout=5}]}]"#
        );
    }

    #[test]
    fn toml_string_escapes_quotes_and_newlines() {
        assert_eq!(toml_string("a\"b\nc"), r#""a\"b\nc""#);
    }

    #[test]
    fn read_zukai_keeps_only_the_last_message() {
        let message = |text: &str| json!({ "type": "item.completed", "item": { "type": "agent_message", "text": text } });
        let mut body = String::new();
        read_zukai(&message("図解します"), &mut body);
        read_zukai(&message("<h1>図</h1>"), &mut body);
        assert_eq!(body, "<h1>図</h1>");
    }
}
