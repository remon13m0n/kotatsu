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

async fn git_poll(dir: String, args: &'static [&'static str]) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || git(&dir, args))
        .await
        .map_err(|e| e.to_string())?
}

fn repo_path(dir: &str, flag: &str) -> Result<String, String> {
    git(dir, &["rev-parse", flag]).map(|mut path| {
        if path.ends_with('\n') {
            path.pop();
        }
        path
    })
}

// porcelain や numstat が出すパスはリポジトリのルートからの相対なので、
// サブディレクトリを開いていても同じパスで指せるよう pathspec をルート基準・文字どおりにする
fn top(path: &str) -> String {
    format!(":(top,literal){path}")
}

// リポジトリの設定が指す外部 diff や textconv を、差分を見るたびに動かさない。
// filter は止めない。--attr-source で止めると git-lfs の差分が壊れるうえ、ステージやコミットでは filter が要る。
// 開いたフォルダでは claude もシェルも git を動かすので、プロジェクトは信頼して開く前提にしている

// 同期コマンドはメインスレッドで動き、pre-commit hook などが長いと画面が固まるので async にする

#[tauri::command]
pub async fn git_status(dir: String) -> Result<String, String> {
    git_poll(dir, &["status", "--porcelain=v1", "-z", "--branch", "--untracked-files=all"]).await
}

// porcelain のパスはルートからの相対なので、サブディレクトリを開いていても絶対パスにするにはルートが要る
#[tauri::command]
pub async fn git_toplevel(dir: String) -> Result<String, String> {
    repo_path(&dir, "--show-toplevel")
}

// GRAPH は --oneline の短い ID しか持たないので、コピーするときだけ長い ID に引き直す
#[tauri::command]
pub async fn git_full_hash(dir: String, hash: String) -> Result<String, String> {
    git(&dir, &["rev-parse", "--verify", "--end-of-options", &format!("{hash}^{{commit}}")]).map(|s| s.trim().to_owned())
}

#[tauri::command]
pub async fn git_numstat(dir: String) -> Result<String, String> {
    git_poll(dir, &["diff", "HEAD", "--numstat", "-z", "--no-ext-diff", "--no-textconv"]).await
}

// 未追跡のファイルは diff に出ないので、中身を丸ごと追加として見せる。HEAD のないリポジトリも同じ扱いにする
#[tauri::command]
pub async fn git_diff(dir: String, path: String, repo_relative: Option<bool>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || diff(&dir, path, repo_relative.unwrap_or(true)))
        .await
        .map_err(|e| e.to_string())?
}

fn diff(dir: &str, path: String, repo_relative: bool) -> Result<String, String> {
    let root = repo_path(dir, "--show-toplevel")?;
    let path = if repo_relative { path } else { repo_path(dir, "--show-prefix")? + &path };
    match git(&root, &["diff", "HEAD", "--no-ext-diff", "--no-textconv", "--", &top(&path)]) {
        Ok(diff) if !diff.is_empty() => Ok(diff),
        // コミットや checkout で変更がなくなった追跡済みのファイルまで、全行を追加として見せない
        Ok(_) if git(&root, &["ls-files", "--error-unmatch", "--", &top(&path)]).is_ok() => Ok(String::new()),
        _ => {
            let text = crate::files::read_in_project(&root, &path)?;
            let body: String = text.lines().map(|l| format!("+{l}\n")).collect();
            Ok(format!("diff --git a/{path} b/{path}\n--- /dev/null\n+++ b/{path}\n@@ -0,0 +1,{} @@\n{body}", text.lines().count()))
        }
    }
}

// フォルダごとに読みながら .gitignore を効かせるには check-ignore を何度も呼ぶことになるので、git に一覧ごと任せる
#[tauri::command]
pub async fn git_files(dir: String) -> Result<String, String> {
    git_poll(dir, &["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--deduplicate"]).await
}

// 画面から来た文字列を git の引数に渡すので、--output=... のようなオプションに化けないよう 16 進数だけを受け付ける
fn is_commit_hash(rev: &str) -> bool {
    (4..=64).contains(&rev.len()) && rev.bytes().all(|b| b.is_ascii_hexdigit())
}

#[tauri::command]
pub async fn git_show(dir: String, rev: String) -> Result<String, String> {
    if !is_commit_hash(&rev) {
        return Err(format!("コミットの ID ではありません: {rev}"));
    }
    // マージコミットは既定だと 3 方向の差分になって読めないので、1 つ目の親との差分にする
    git(
        &dir,
        &["show", "--format=", "--no-ext-diff", "--no-textconv", "--diff-merges=first-parent", &rev],
    )
}

#[tauri::command]
pub async fn git_log(dir: String) -> Result<String, String> {
    git_poll(
        dir,
        &["log", "--graph", "--oneline", "--decorate=short", "--color=never", "-n", "30"],
    ).await
}

#[tauri::command]
pub async fn git_worktrees(dir: String) -> Result<String, String> {
    git_poll(dir, &["worktree", "list", "--porcelain", "-z"]).await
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

#[cfg(test)]
mod tests {
    use super::{diff, git, git_diff, is_commit_hash};

    #[test]
    fn accepts_only_hex_commit_ids() {
        assert!(is_commit_hash("62fe42b"));
        assert!(!is_commit_hash("--output=/tmp/x"));
        assert!(!is_commit_hash("HEAD"));
    }

    #[test]
    fn diff_from_subdirectory_honors_both_path_origins() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().to_str().unwrap();
        git(root, &["init", "-q"]).unwrap();
        let sub = dir.path().join("sub ");
        std::fs::create_dir(&sub).unwrap();
        std::fs::write(sub.join("item.txt"), "added\n").unwrap();
        let sub = sub.to_str().unwrap();

        let from_status = diff(sub, "sub /item.txt".into(), true).unwrap();
        let from_tree = diff(sub, "item.txt".into(), false).unwrap();
        assert_eq!(from_status, from_tree);
        assert!(from_tree.ends_with("\n+added\n"));
    }

    #[test]
    fn untracked_file_is_shown_as_all_added() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().to_str().unwrap();
        git(root, &["init", "-q", "--template="]).unwrap();
        assert_untracked_diff(root);

        std::fs::write(dir.path().join("tracked.txt"), "original\n").unwrap();
        git(root, &["add", "--", "tracked.txt"]).unwrap();
        git(root, &[
            "-c", "user.name=Kotatsu Test",
            "-c", "user.email=kotatsu@example.invalid",
            "-c", "commit.gpgSign=false",
            "commit", "-qm", "Initial commit",
        ]).unwrap();
        assert_untracked_diff(root);

        let diff = tauri::async_runtime::block_on(git_diff(root.into(), "tracked.txt".into(), None));
        assert_eq!(diff.unwrap(), "");
    }

    fn assert_untracked_diff(root: &str) {
        std::fs::write(std::path::Path::new(root).join("new.txt"), "a\nb\n").unwrap();
        let diff = tauri::async_runtime::block_on(git_diff(root.into(), "new.txt".into(), None));
        assert_eq!(
            diff.unwrap(),
            "diff --git a/new.txt b/new.txt\n--- /dev/null\n+++ b/new.txt\n@@ -0,0 +1,2 @@\n+a\n+b\n"
        );
    }
}
