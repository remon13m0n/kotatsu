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

// リポジトリの設定が指す外部 diff や textconv を、差分を見るたびに動かさない。
// filter は止めない。--attr-source で止めると git-lfs の差分が壊れるうえ、ステージやコミットでは filter が要る。
// 開いたフォルダでは claude もシェルも git を動かすので、プロジェクトは信頼して開く前提にしている

// 同期コマンドはメインスレッドで動き、pre-commit hook などが長いと画面が固まるので async にする

#[tauri::command]
pub async fn git_status(dir: String) -> Result<String, String> {
    git(&dir, &["status", "--porcelain=v1", "-z", "--branch", "--untracked-files=all"])
}

// porcelain のパスはルートからの相対なので、サブディレクトリを開いていても絶対パスにするにはルートが要る
#[tauri::command]
pub async fn git_toplevel(dir: String) -> Result<String, String> {
    git(&dir, &["rev-parse", "--show-toplevel"]).map(|s| s.trim().to_owned())
}

// GRAPH は --oneline の短い ID しか持たないので、コピーするときだけ長い ID に引き直す
#[tauri::command]
pub async fn git_full_hash(dir: String, hash: String) -> Result<String, String> {
    git(&dir, &["rev-parse", "--verify", "--end-of-options", &format!("{hash}^{{commit}}")]).map(|s| s.trim().to_owned())
}

#[tauri::command]
pub async fn git_numstat(dir: String) -> Result<String, String> {
    git(&dir, &["diff", "HEAD", "--numstat", "-z", "--no-ext-diff", "--no-textconv"])
}

// 未追跡のファイルは diff に出ないので、中身を丸ごと追加として見せる。HEAD のないリポジトリも同じ扱いにする
#[tauri::command]
pub async fn git_diff(dir: String, path: String) -> Result<String, String> {
    match git(&dir, &["diff", "HEAD", "--no-ext-diff", "--no-textconv", "--", &top(&path)]) {
        Ok(diff) if !diff.is_empty() => Ok(diff),
        // コミットや checkout で変更がなくなった追跡済みのファイルまで、全行を追加として見せない
        Ok(_) if git(&dir, &["ls-files", "--error-unmatch", "--", &top(&path)]).is_ok() => Ok(String::new()),
        _ => {
            let root = git(&dir, &["rev-parse", "--show-toplevel"])?.trim().to_owned();
            let text = crate::files::read_in_project(&root, &path)?;
            let body: String = text.lines().map(|l| format!("+{l}\n")).collect();
            Ok(format!("diff --git a/{path} b/{path}\n--- /dev/null\n+++ b/{path}\n@@ -0,0 +1,{} @@\n{body}", text.lines().count()))
        }
    }
}

// フォルダごとに読みながら .gitignore を効かせるには check-ignore を何度も呼ぶことになるので、git に一覧ごと任せる
#[tauri::command]
pub async fn git_files(dir: String) -> Result<String, String> {
    git(&dir, &["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--deduplicate"])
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
    git(
        &dir,
        &["log", "--graph", "--oneline", "--decorate=short", "--color=never", "-n", "30"],
    )
}

#[tauri::command]
pub async fn git_worktrees(dir: String) -> Result<String, String> {
    git(&dir, &["worktree", "list", "--porcelain", "-z"])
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
    use super::{git, git_diff, is_commit_hash};

    #[test]
    fn accepts_only_hex_commit_ids() {
        assert!(is_commit_hash("62fe42b"));
        assert!(!is_commit_hash("--output=/tmp/x"));
        assert!(!is_commit_hash("HEAD"));
    }

    #[test]
    fn untracked_file_is_shown_as_all_added() {
        let dir = std::env::temp_dir().join(format!("kotatsu-git-diff-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let d = dir.to_string_lossy().into_owned();
        git(&d, &["init", "-q"]).unwrap();
        std::fs::write(dir.join("new.txt"), "a\nb\n").unwrap();

        let diff = tauri::async_runtime::block_on(git_diff(d, "new.txt".into()));

        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(
            diff.unwrap(),
            "diff --git a/new.txt b/new.txt\n--- /dev/null\n+++ b/new.txt\n@@ -0,0 +1,2 @@\n+a\n+b\n"
        );
    }
}
