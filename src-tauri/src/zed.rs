use std::path::{Path, PathBuf};
use std::process::Command;

use crate::git::git;

// Finder から起動したアプリの PATH には Homebrew などが入らないため、置き場所を順に探す
fn zed_cli() -> Result<PathBuf, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let candidates = [
        "/Applications/Zed.app/Contents/MacOS/cli".to_owned(),
        format!("{home}/Applications/Zed.app/Contents/MacOS/cli"),
        "/opt/homebrew/bin/zed".to_owned(),
        "/usr/local/bin/zed".to_owned(),
    ];
    candidates
        .into_iter()
        .map(PathBuf::from)
        .find(|p| p.exists())
        .ok_or_else(|| "Zed が見つかりません".to_owned())
}

// "src/a.ts:12:3" のような行・列付きの指定を、ファイルの部分と行・列の部分に分ける
fn split_position(spec: &str) -> (&str, &str) {
    let mut end = spec.len();
    for _ in 0..2 {
        match spec[..end].rfind(':') {
            Some(i) if !spec[i + 1..end].is_empty() && spec[i + 1..end].bytes().all(|b| b.is_ascii_digit()) => end = i,
            _ => break,
        }
    }
    (&spec[..end], &spec[end..])
}

fn resolve(dir: &str, path: &str) -> PathBuf {
    if let Some(rest) = path.strip_prefix("~/") {
        return Path::new(&std::env::var("HOME").unwrap_or_default()).join(rest);
    }
    Path::new(dir).join(path)
}

// ターミナルの文字列をリンクにするかを、実在するファイルかどうかで決める
#[tauri::command]
pub async fn existing_paths(dir: String, specs: Vec<String>) -> Vec<bool> {
    specs
        .iter()
        // /net/ 以下は macOS の autofs が名前のホストへ接続しにいくため、ホバーしただけで外へ通信させない
        .map(|spec| {
            let path = resolve(&dir, split_position(spec).0);
            !path.starts_with("/net") && path.exists()
        })
        .collect()
}

// Zed は隠しフォルダや gitignore されたフォルダをプロジェクトの中と見なさず、ウインドウを探す手がかりにならない
fn visible_subdir(dir: &str) -> Option<PathBuf> {
    std::fs::read_dir(dir).ok()?.flatten().map(|e| e.path()).find(|p| {
        p.is_dir()
            && !p.file_name().is_some_and(|n| n.to_string_lossy().starts_with('.'))
            && git(dir, &["check-ignore", "-q", &p.to_string_lossy()]).is_err()
    })
}

// フォルダとファイルを一度に渡さないのは、Zed が両方を含むウインドウを探し、なければ新しく作るため。
// プロジェクト外のファイルや gitignore された中のファイルは、どのウインドウにも含まれず、開くたびにウインドウが増える。
// そこで先にプロジェクトのウインドウを前に出して終わるのを待ち、--existing でファイルだけを手前のウインドウに開かせる。
// --add は手前ではなくウインドウ一覧の最後に足すうえ、ファイルをプロジェクトのフォルダとして加えてしまう
#[tauri::command]
pub async fn open_in_zed(dir: String, spec: String) -> Result<(), String> {
    let (path, position) = split_position(&spec);
    let target = format!("{}{position}", resolve(&dir, path).display());
    let zed = zed_cli()?;
    // フォルダだけを渡すと、cli_default_open_behavior が new_window のとき開いているウインドウを探さず新しく作り、
    // --existing を付けると、開いていないときに手前のウインドウのサイドバーへ入る。
    // 中のフォルダも渡せば「開いていればそのウインドウ、なければ新しいウインドウ」になり、タブも増えない
    let mut first = Command::new(&zed);
    match visible_subdir(&dir) {
        Some(sub) => first.arg(&dir).arg(sub),
        None => first.arg("--existing").arg(&dir),
    };
    first.status().map_err(|e| e.to_string())?;
    Command::new(&zed)
        .arg("--existing")
        .arg(target)
        .status()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

// 作業ツリーの変更を HEAD と比べて開く。Zed は 2 つのファイルの比較しかできないので、HEAD 側を一時ファイルに書き出す
#[tauri::command]
pub async fn zed_diff(dir: String, path: String) -> Result<(), String> {
    let root = git(&dir, &["rev-parse", "--show-toplevel"])?.trim().to_owned();
    // 新規ファイルや HEAD のないリポジトリでは比べる元がないので空として扱う
    let old = git(&root, &["show", &format!("HEAD:{path}")]).unwrap_or_default();
    let name = Path::new(&path)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    // 拡張子を残すと Zed が構文ハイライトできる。同名ファイルがぶつからないよう時刻で分ける
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or_default();
    let tmp = std::env::temp_dir().join("kotatsu-diff").join(stamp.to_string());
    std::fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    let old_file = tmp.join(format!("HEAD-{name}"));
    std::fs::write(&old_file, old).map_err(|e| e.to_string())?;
    let mut new_file = Path::new(&root).join(&path);
    if !new_file.exists() {
        new_file = tmp.join(&name);
        std::fs::write(&new_file, "").map_err(|e| e.to_string())?;
    }
    Command::new(zed_cli()?)
        .arg(&dir)
        .arg("--diff")
        .arg(old_file)
        .arg(new_file)
        .status()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::split_position;

    #[test]
    fn splits_line_and_column() {
        assert_eq!(split_position("src/a.ts:12:3"), ("src/a.ts", ":12:3"));
        assert_eq!(split_position("src/a.ts:12"), ("src/a.ts", ":12"));
    }

    #[test]
    fn keeps_spec_without_position() {
        assert_eq!(split_position("src/a.ts"), ("src/a.ts", ""));
        assert_eq!(split_position("a:b"), ("a:b", ""));
    }
}
