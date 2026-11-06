use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, State};

use crate::explainer;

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

#[derive(Serialize, Clone)]
struct ExplainerEvent {
    id: u32,
    path: String,
}

pub struct HookPort(pub u16);

#[derive(Default)]
pub struct Zukai {
    auto: AtomicBool,
    // 自動図解をオンにした時点で、すでに終わっている返答も図解できるように覚えておく
    // ponytail: 閉じた claude の分も残る。返答 1 件ずつなので、気になったら pty_kill で消す
    last_replies: Mutex<HashMap<u32, String>>,
}

pub struct ZukaiState(pub Arc<Zukai>);

// ponytail: 「長い返答」を文字数だけで決めている。コードブロックばかりの返答まで図解されるのが気になったら本文だけ数える
const ZUKAI_MIN_CHARS: usize = 1000;

#[tauri::command]
pub fn set_auto_zukai(zukai: State<'_, ZukaiState>, on: bool) {
    zukai.0.auto.store(on, Ordering::Relaxed);
}

// 長さは問わない。図解がまだ無い claude で、ユーザーが自分で頼んだときに呼ぶため
#[tauri::command]
pub fn zukai_last_reply(app: AppHandle, zukai: State<'_, ZukaiState>, id: u32) {
    let message = zukai.0.last_replies.lock().unwrap().get(&id).cloned();
    if let Some(message) = message {
        explainer::generate(app, id, message);
    }
}

pub fn emit_status(app: &AppHandle, id: u32, status: CharacterStatus) {
    let _ = app.emit("status", StatusEvent { id, status });
}

pub fn start(app: AppHandle, zukai: Arc<Zukai>) -> Result<u16, String> {
    let server = tiny_http::Server::http("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = server.server_addr().to_ip().ok_or("not an IP listener")?.port();

    std::thread::spawn(move || {
        for mut req in server.incoming_requests() {
            let id = req.url().strip_prefix("/hook/").and_then(|s| s.parse::<u32>().ok());
            let mut body = String::new();
            let _ = req.as_reader().read_to_string(&mut body);
            // hook の応答を待つ間 claude は止まるので、解釈より先に返す
            let _ = req.respond(tiny_http::Response::empty(200));

            if let (Some(id), Ok(hook)) = (id, serde_json::from_str::<Value>(&body)) {
                if let Some(status) = to_status(&hook) {
                    emit_status(&app, id, status);
                }
                if let Some(path) = written_explainer(&hook) {
                    let _ = app.emit("explainer", ExplainerEvent { id, path });
                }
                if let Some(message) = hook["last_assistant_message"].as_str().filter(|_| hook["hook_event_name"] == "Stop") {
                    zukai.last_replies.lock().unwrap().insert(id, message.to_owned());
                }
                if let Some(message) = long_reply(&hook).filter(|_| zukai.auto.load(Ordering::Relaxed)) {
                    explainer::generate(app.clone(), id, message.to_owned());
                }
            }
        }
    });
    Ok(port)
}

pub fn settings_json(port: u16, id: u32) -> String {
    let hooks = json!([{ "type": "http", "url": format!("http://127.0.0.1:{port}/hook/{id}"), "timeout": 5 }]);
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

fn long_reply(hook: &Value) -> Option<&str> {
    if hook["hook_event_name"] != "Stop" {
        return None;
    }
    let message = hook["last_assistant_message"].as_str()?;
    (message.chars().count() >= ZUKAI_MIN_CHARS).then_some(message)
}

// どの claude がどの図解を書いたかを、ファイル名の約束ではなく hook の書き込み先で結び付ける
fn written_explainer(hook: &Value) -> Option<String> {
    if hook["hook_event_name"] != "PostToolUse" || !matches!(hook["tool_name"].as_str()?, "Write" | "Edit") {
        return None;
    }
    let path = explainer::explainer_path(hook["tool_input"]["file_path"].as_str()?)?;
    Some(path.to_string_lossy().into_owned())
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

    fn stop_with(len: usize) -> Value {
        json!({ "hook_event_name": "Stop", "last_assistant_message": "あ".repeat(len) })
    }

    #[test]
    fn reply_at_the_threshold_is_long() {
        assert!(long_reply(&stop_with(ZUKAI_MIN_CHARS)).is_some());
    }

    #[test]
    fn reply_below_the_threshold_is_not_long() {
        assert_eq!(long_reply(&stop_with(ZUKAI_MIN_CHARS - 1)), None);
    }

    #[test]
    fn unknown_event_is_ignored() {
        assert_eq!(status_of(json!({ "hook_event_name": "SessionStart" })), None);
    }
}
