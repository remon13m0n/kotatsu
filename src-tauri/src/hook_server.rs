use std::io::Read;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter};

use crate::explainer::{self, Zukai};

#[derive(Serialize, Clone)]
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum CharacterStatus {
    Thinking { since: u64 },
    Working { tool: String, input: String },
    Waiting,
    Done { line: String },
    Dead { exit_code: u32 },
}

#[derive(Serialize, Clone)]
struct StatusEvent {
    id: u32,
    status: CharacterStatus,
}

pub struct HookServer {
    port: u16,
    // ブラウザで開いたページからも 127.0.0.1 へは POST できてしまうため、claude にだけ渡す合言葉を URL に入れる
    token: String,
}

pub fn emit_status(app: &AppHandle, id: u32, status: CharacterStatus) {
    let _ = app.emit("status", StatusEvent { id, status });
}

// 乱数のためだけにクレートを足さないよう、/dev/urandom を直接読む
fn random_token() -> Result<String, String> {
    let mut bytes = [0u8; 16];
    std::fs::File::open("/dev/urandom")
        .and_then(|mut f| f.read_exact(&mut bytes))
        .map_err(|e| e.to_string())?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

fn hook_id(url: &str, token: &str) -> Option<u32> {
    url.strip_prefix("/hook/")?.strip_prefix(token)?.strip_prefix('/')?.parse().ok()
}

pub fn start(app: AppHandle, zukai: Arc<Zukai>) -> Result<HookServer, String> {
    let server = tiny_http::Server::http("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = server.server_addr().to_ip().ok_or("not an IP listener")?.port();
    let token = random_token()?;
    let expected = token.clone();

    std::thread::spawn(move || {
        for mut req in server.incoming_requests() {
            let Some(id) = hook_id(req.url(), &expected) else {
                // サーバーは 1 本のスレッドなので、合言葉の合わない相手の本文まで読むと、巨大な本文や遅い本文で本物の hook が止まる
                let _ = req.respond(tiny_http::Response::empty(404));
                continue;
            };
            let mut body = String::new();
            let _ = req.as_reader().read_to_string(&mut body);
            // hook の応答を待つ間 claude は止まるので、解釈より先に返す
            let _ = req.respond(tiny_http::Response::empty(200));

            if let Ok(hook) = serde_json::from_str::<Value>(&body) {
                if let Some(status) = to_status(&hook) {
                    emit_status(&app, id, status);
                }
                explainer::on_hook(&app, &zukai, id, &hook);
            }
        }
    });
    Ok(HookServer { port, token })
}

pub fn settings_json(hook: &HookServer, id: u32) -> String {
    let url = format!("http://127.0.0.1:{}/hook/{}/{id}", hook.port, hook.token);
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

fn to_status(hook: &Value) -> Option<CharacterStatus> {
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
    fn dead_serializes_exit_code_in_camel_case() {
        let status = serde_json::to_value(CharacterStatus::Dead { exit_code: 1 }).unwrap();
        assert_eq!(status, json!({ "kind": "dead", "exitCode": 1 }));
    }

    #[test]
    fn hook_url_with_the_token_gives_the_id() {
        assert_eq!(hook_id("/hook/abc/3", "abc"), Some(3));
    }

    #[test]
    fn hook_url_without_the_token_is_rejected() {
        assert_eq!(hook_id("/hook/3", "abc"), None);
        assert_eq!(hook_id("/hook/xyz/3", "abc"), None);
        assert_eq!(hook_id("/hook/abcd/3", "abc"), None);
    }

    #[test]
    fn unknown_event_is_ignored() {
        assert_eq!(status_of(json!({ "hook_event_name": "SessionStart" })), None);
    }
}
