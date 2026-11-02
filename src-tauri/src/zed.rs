use std::path::{Path, PathBuf};
use std::process::Command;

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
        .map(|spec| resolve(&dir, split_position(spec).0).exists())
        .collect()
}

// プロジェクトのフォルダも一緒に渡し、既存のウインドウがあればそこで開かせる
#[tauri::command]
pub async fn open_in_zed(dir: String, spec: String) -> Result<(), String> {
    let (path, position) = split_position(&spec);
    let target = format!("{}{position}", resolve(&dir, path).display());
    Command::new(zed_cli()?)
        .arg(&dir)
        .arg(target)
        .spawn()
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
