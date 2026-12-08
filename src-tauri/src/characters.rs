use std::io::ErrorKind;
use std::path::Path;

// 配布版はリポジトリの外で動くので、標準のキャラはビルド時にアプリへ埋め込む
const BUILT_IN: [(&str, &str); 1] = [("shizuku", include_str!("../../characters/shizuku.md"))];

// データフォルダの characters/<name>.md があれば、同梱の設定文より優先する
pub fn persona(data_dir: &Path, name: &str) -> Result<String, String> {
    // ファイルパスの一部になるため、ディレクトリをまたぐ値は受け付けない
    if name.is_empty() || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Err(format!("invalid character name: {name}"));
    }
    let file = data_dir.join("characters").join(format!("{name}.md"));
    match std::fs::read_to_string(&file) {
        Ok(text) => Ok(text),
        Err(e) if e.kind() == ErrorKind::NotFound => BUILT_IN
            .iter()
            .find(|(n, _)| *n == name)
            .map(|(_, text)| (*text).to_string())
            .ok_or_else(|| format!("unknown character: {name}")),
        Err(e) => Err(format!("{}: {e}", file.display())),
    }
}

#[cfg(test)]
mod tests {
    use super::persona;

    fn data_dir(name: &str) -> std::path::PathBuf {
        std::env::temp_dir().join(format!("kotatsu-characters-{name}-{}", std::process::id()))
    }

    #[test]
    fn uses_the_built_in_text_when_no_file_is_placed() {
        let text = persona(&data_dir("none"), "shizuku").unwrap();

        assert!(text.starts_with("あなたは「シズク」"));
    }

    #[test]
    fn a_file_in_the_data_folder_overrides_the_built_in_text() {
        let dir = data_dir("override");
        std::fs::create_dir_all(dir.join("characters")).unwrap();
        std::fs::write(dir.join("characters/shizuku.md"), "あなたは別のシズク").unwrap();

        let text = persona(&dir, "shizuku");

        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(text.unwrap(), "あなたは別のシズク");
    }

    #[test]
    fn rejects_unknown_names_and_names_that_leave_the_folder() {
        assert!(persona(&data_dir("none"), "nobody").is_err());
        assert!(persona(&data_dir("none"), "../shizuku").is_err());
        assert!(persona(&data_dir("none"), "").is_err());
    }
}
