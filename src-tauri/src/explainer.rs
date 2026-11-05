use std::path::{Path, PathBuf};

fn explainers_dir() -> PathBuf {
    Path::new(&std::env::var("HOME").unwrap_or_default()).join("explainers")
}

// claude が書いたパスをそのまま読むと、../ やシンボリックリンクで ~/explainers の外を読めてしまうため、実体のパスで確かめる
fn within(dir: &Path, path: &Path) -> Option<PathBuf> {
    let real = path.canonicalize().ok()?;
    let is_html = real.extension().is_some_and(|ext| ext == "html");
    (is_html && real.starts_with(dir.canonicalize().ok()?)).then_some(real)
}

pub fn explainer_path(path: &str) -> Option<PathBuf> {
    within(&explainers_dir(), Path::new(path))
}

#[tauri::command]
pub async fn read_explainer(path: String) -> Result<String, String> {
    let real = explainer_path(&path).ok_or_else(|| format!("~/explainers の HTML ではありません: {path}"))?;
    std::fs::read_to_string(real).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(name: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("kotatsu-explainer-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("explainers")).unwrap();
        std::fs::write(root.join("explainers/a.html"), "<p>a</p>").unwrap();
        std::fs::write(root.join("explainers/a.md"), "a").unwrap();
        std::fs::write(root.join("secret.html"), "secret").unwrap();
        root
    }

    #[test]
    fn accepts_html_inside_the_dir() {
        let root = fixture("inside");
        assert!(within(&root.join("explainers"), &root.join("explainers/a.html")).is_some());
    }

    #[test]
    fn rejects_non_html_inside_the_dir() {
        let root = fixture("non-html");
        assert_eq!(within(&root.join("explainers"), &root.join("explainers/a.md")), None);
    }

    #[test]
    fn rejects_escaping_with_parent_dir() {
        let root = fixture("escape");
        assert_eq!(within(&root.join("explainers"), &root.join("explainers/../secret.html")), None);
    }

    #[test]
    fn rejects_missing_file() {
        let root = fixture("missing");
        assert_eq!(within(&root.join("explainers"), &root.join("explainers/none.html")), None);
    }
}
