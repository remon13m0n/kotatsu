use std::process::Command;

// git2 クレートは libgit2 のビルドが重く、利用者の .gitconfig や hook の扱いも本物の git とずれるので CLI を呼ぶ
pub fn git(dir: &str, args: &[&str]) -> Result<String, String> {
    let out = Command::new("git")
        .current_dir(dir)
        // 開いただけで動く状態取得のたびに、リポジトリの .git/config が指す fsmonitor のコマンドまで実行させない
        .args(["-c", "core.fsmonitor=false"])
        .args(args)
        // 認証を求められても入力する端末がなく、プロセスが止まったままになるため
        .env("GIT_TERMINAL_PROMPT", "0")
        .output()
        .map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_owned())
    }
}

// porcelain や numstat が出すパスはリポジトリのルートからの相対なので、
// サブディレクトリを開いていても同じパスで指せるよう pathspec をルート基準・文字どおりにする
fn top(path: &str) -> String {
    format!(":(top,literal){path}")
}

// 同期コマンドはメインスレッドで動き、pre-commit hook などが長いと画面が固まるので async にする

#[tauri::command]
pub async fn git_status(dir: String) -> Result<String, String> {
    git(&dir, &["status", "--porcelain=v1", "-z", "--branch", "--untracked-files=all"])
}

#[tauri::command]
pub async fn git_numstat(dir: String) -> Result<String, String> {
    git(&dir, &["diff", "HEAD", "--numstat", "-z"])
}

#[tauri::command]
pub async fn git_log(dir: String) -> Result<String, String> {
    git(
        &dir,
        &["log", "--graph", "--oneline", "--decorate=short", "--color=never", "-n", "30"],
    )
}

#[tauri::command]
pub async fn git_stage(dir: String, paths: Vec<String>, staged: bool) -> Result<(), String> {
    let mut args: Vec<String> = if staged {
        vec!["add".into(), "--".into()]
    } else {
        // restore --staged は HEAD のない新しいリポジトリで失敗するので reset を使う
        vec!["reset".into(), "-q".into(), "--".into()]
    };
    args.extend(paths.iter().map(|p| top(p)));
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    git(&dir, &args).map(|_| ())
}

#[tauri::command]
pub async fn git_commit(dir: String, message: String) -> Result<(), String> {
    git(&dir, &["commit", "-m", &message]).map(|_| ())
}
