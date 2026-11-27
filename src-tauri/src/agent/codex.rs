use std::path::Path;

use portable_pty::CommandBuilder;
use serde_json::Value;

use super::claude;
use crate::hook_server::CharacterStatus;

const EVENTS: [&str; 6] = ["UserPromptSubmit", "PreToolUse", "PostToolUse", "PermissionRequest", "Stop", "Interrupt"];

// codex は承認した hook をコマンド文字列のハッシュで覚えるので、URL を埋め込むとセッションごとに承認し直しになる。
// 文字列は固定にし、セッションごとに変わる URL は環境変数で渡す
const HOOK_COMMAND: &str = r#"curl -s -m 5 --data-binary @- "$KOTATSU_HOOK_URL" >/dev/null"#;

pub fn configure(cmd: &mut CommandBuilder, hook_url: &str, persona: Option<&Path>) -> Result<(), String> {
    cmd.env("KOTATSU_HOOK_URL", hook_url);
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
    Ok(())
}

fn hook_override(event: &str) -> String {
    format!(r#"hooks.{event}=[{{hooks=[{{type="command",command={},timeout=5}}]}}]"#, toml_string(HOOK_COMMAND))
}

// JSON の文字列のエスケープは TOML の基本文字列としてもそのまま読める
fn toml_string(text: &str) -> String {
    serde_json::to_string(text).expect("a string always serializes")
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
}
