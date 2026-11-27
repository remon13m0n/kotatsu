mod claude;

use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use portable_pty::CommandBuilder;
use serde_json::Value;

use crate::hook_server::CharacterStatus;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Agent {
    Claude,
}

impl Agent {
    // コマンド名と hook の URL の両方に使う
    pub fn name(self) -> &'static str {
        match self {
            Agent::Claude => "claude",
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        match name {
            "claude" => Some(Agent::Claude),
            _ => None,
        }
    }

    pub fn configure(self, cmd: &mut CommandBuilder, hook_url: &str, persona: Option<&Path>) {
        match self {
            Agent::Claude => claude::configure(cmd, hook_url, persona),
        }
    }

    pub fn to_status(self, hook: &Value) -> Option<CharacterStatus> {
        match self {
            Agent::Claude => claude::to_status(hook),
        }
    }
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}
