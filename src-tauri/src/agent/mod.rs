mod claude;
mod codex;

use std::process::Command;

use portable_pty::CommandBuilder;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::hook_server::CharacterStatus;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Agent {
    Claude,
    Codex,
    Opencode,
}

impl Agent {
    const ALL: [Agent; 3] = [Agent::Claude, Agent::Codex, Agent::Opencode];

    // コマンド名と hook の URL の両方に使う
    pub fn name(self) -> &'static str {
        match self {
            Agent::Claude => "claude",
            Agent::Codex => "codex",
            Agent::Opencode => "opencode",
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|a| a.name() == name)
    }

    pub fn configure(
        self,
        cmd: &mut CommandBuilder,
        hook_url: &str,
        persona: Option<&str>,
        resume: Option<&str>,
    ) -> Result<(), String> {
        match self {
            Agent::Claude => claude::configure(cmd, hook_url, persona, resume),
            Agent::Codex => codex::configure(cmd, hook_url, persona, resume),
            Agent::Opencode => Ok(()),
        }
    }

    pub fn to_status(self, hook: &Value) -> Option<CharacterStatus> {
        match self {
            Agent::Claude => claude::to_status(hook),
            Agent::Codex => codex::to_status(hook),
            Agent::Opencode => None,
        }
    }

    // 図解を描かせるコマンド。図解に要らないツールを渡さないなどの制限もここで決める
    pub fn zukai_command(self, system_prompt: &str) -> Option<Command> {
        match self {
            Agent::Claude => Some(claude::zukai_command(system_prompt)),
            Agent::Codex => Some(codex::zukai_command(system_prompt)),
            Agent::Opencode => None,
        }
    }

    // 出力の 1 行ぶんを、ここまでの図解の本文に反映する
    pub fn read_zukai(self, event: &Value, body: &mut String) {
        match self {
            Agent::Claude => claude::read_zukai(event, body),
            Agent::Codex => codex::read_zukai(event, body),
            Agent::Opencode => {}
        }
    }

    // セッションの CLI に関係なく 1 つに決めて、図解の出来を揃える。Haiku のほうが速いので claude を優先する
    pub fn for_zukai() -> Option<Agent> {
        installed_agents().into_iter().find(|agent| matches!(agent, Agent::Claude | Agent::Codex))
    }
}

// 引数としてそのまま CLI に渡すので、- で始まる値などがオプションとして読まれないよう UUID の文字だけを通す
pub fn is_session_id(id: &str) -> bool {
    !id.is_empty() && !id.starts_with('-') && id.chars().all(|c| c.is_ascii_hexdigit() || c == '-')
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

#[cfg(test)]
mod tests {
    use super::is_session_id;

    #[test]
    fn accepts_a_uuid_as_session_id() {
        assert!(is_session_id("0f3c2a9e-7b1d-4c5e-9a8f-1d2e3f4a5b6c"));
    }

    #[test]
    fn rejects_values_that_could_be_read_as_options_or_paths() {
        assert!(!is_session_id(""));
        assert!(!is_session_id("--dangerously-skip-permissions"));
        assert!(!is_session_id("../x"));
        assert!(!is_session_id("abc def"));
    }
}
