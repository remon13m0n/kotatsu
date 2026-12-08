use std::io::Read;
use std::sync::Arc;

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter};

use crate::agent::Agent;
use crate::explainer::{self, Zukai};

#[derive(Serialize, Clone)]
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum CharacterStatus {
    Idle,
    Thinking { since: u64 },
    Working { tool: String, input: String },
    Waiting,
    Done { line: String },
    Dead { exit_code: u32 },
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct StatusEvent {
    id: u32,
    status: CharacterStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    session_id: Option<String>,
}

pub struct HookServer {
    port: u16,
    // ブラウザで開いたページからも 127.0.0.1 へは POST できてしまうため、エージェントにだけ渡す合言葉を URL に入れる
    token: String,
}

impl HookServer {
    // hook の形式は CLI ごとに違うので、どの CLI から届いたかを URL に入れて読み分ける
    pub fn url(&self, agent: Agent, id: u32) -> String {
        format!("http://127.0.0.1:{}/hook/{}/{}/{id}", self.port, self.token, agent.name())
    }
}

// session_id は再起動後に resume で開き直すために画面側で覚えさせる。/clear で変わるので毎回送る
pub fn emit_status(app: &AppHandle, id: u32, status: CharacterStatus, session_id: Option<String>) {
    let _ = app.emit("status", StatusEvent { id, status, session_id });
}

// 乱数のためだけにクレートを足さないよう、/dev/urandom を直接読む
fn random_token() -> Result<String, String> {
    let mut bytes = [0u8; 16];
    std::fs::File::open("/dev/urandom")
        .and_then(|mut f| f.read_exact(&mut bytes))
        .map_err(|e| e.to_string())?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

fn parse_hook_url(url: &str, token: &str) -> Option<(Agent, u32)> {
    let rest = url.strip_prefix("/hook/")?.strip_prefix(token)?.strip_prefix('/')?;
    let (agent, id) = rest.split_once('/')?;
    Some((Agent::from_name(agent)?, id.parse().ok()?))
}

pub fn start(app: AppHandle, zukai: Arc<Zukai>) -> Result<HookServer, String> {
    let server = tiny_http::Server::http("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = server.server_addr().to_ip().ok_or("not an IP listener")?.port();
    let token = random_token()?;
    let expected = token.clone();

    std::thread::spawn(move || {
        for mut req in server.incoming_requests() {
            let Some((agent, id)) = parse_hook_url(req.url(), &expected) else {
                // サーバーは 1 本のスレッドなので、合言葉の合わない相手の本文まで読むと、巨大な本文や遅い本文で本物の hook が止まる
                let _ = req.respond(tiny_http::Response::empty(404));
                continue;
            };
            let mut body = String::new();
            let _ = req.as_reader().read_to_string(&mut body);
            // hook の応答を待つ間エージェントは止まるので、解釈より先に返す
            let _ = req.respond(tiny_http::Response::empty(200));

            if let Ok(hook) = serde_json::from_str::<Value>(&body) {
                if let Some(status) = agent.to_status(&hook) {
                    emit_status(&app, id, status, hook["session_id"].as_str().map(str::to_owned));
                }
                explainer::on_hook(&app, &zukai, id, &hook);
            }
        }
    });
    Ok(HookServer { port, token })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn dead_serializes_exit_code_in_camel_case() {
        let status = serde_json::to_value(CharacterStatus::Dead { exit_code: 1 }).unwrap();
        assert_eq!(status, json!({ "kind": "dead", "exitCode": 1 }));
    }

    #[test]
    fn hook_url_with_the_token_gives_the_agent_and_id() {
        assert_eq!(parse_hook_url("/hook/abc/claude/3", "abc"), Some((Agent::Claude, 3)));
    }

    #[test]
    fn hook_url_without_the_token_is_rejected() {
        assert_eq!(parse_hook_url("/hook/claude/3", "abc"), None);
        assert_eq!(parse_hook_url("/hook/xyz/claude/3", "abc"), None);
        assert_eq!(parse_hook_url("/hook/abcd/claude/3", "abc"), None);
    }

    #[test]
    fn hook_url_with_an_unknown_agent_is_rejected() {
        assert_eq!(parse_hook_url("/hook/abc/unknown/3", "abc"), None);
    }
}
