mod claude;
mod codex;

use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use portable_pty::CommandBuilder;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::hook_server::CharacterStatus;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Agent {
    Claude,
    Codex,
}

impl Agent {
    const ALL: [Agent; 2] = [Agent::Claude, Agent::Codex];

    // コマンド名と hook の URL の両方に使う
    pub fn name(self) -> &'static str {
        match self {
            Agent::Claude => "claude",
            Agent::Codex => "codex",
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|a| a.name() == name)
    }

    pub fn configure(self, cmd: &mut CommandBuilder, hook_url: &str, persona: Option<&Path>) -> Result<(), String> {
        match self {
            Agent::Claude => claude::configure(cmd, hook_url, persona),
            Agent::Codex => codex::configure(cmd, hook_url, persona),
        }
    }

    pub fn to_status(self, hook: &Value) -> Option<CharacterStatus> {
        match self {
            Agent::Claude => claude::to_status(hook),
            Agent::Codex => codex::to_status(hook),
        }
    }
}

// PATH は起動時にログインシェルのものを取り込んであるので、シェルを通さずに探せる
#[tauri::command]
pub fn installed_agents() -> Vec<Agent> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    Agent::ALL
        .into_iter()
        .filter(|a| std::env::split_paths(&path).any(|dir| dir.join(a.name()).is_file()))
        .collect()
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}
