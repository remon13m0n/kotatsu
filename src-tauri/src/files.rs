use std::io::Read;
use std::path::{Component, Path, PathBuf};

// "src/a.ts:12:3" のような行・列付きの指定を、ファイルの部分と行・列の部分に分ける
pub fn split_position(spec: &str) -> (&str, &str) {
    let mut end = spec.len();
    for _ in 0..2 {
        match spec[..end].rfind(':') {
            Some(i) if !spec[i + 1..end].is_empty() && spec[i + 1..end].bytes().all(|b| b.is_ascii_digit()) => end = i,
            _ => break,
        }
    }
    (&spec[..end], &spec[end..])
}

// ターミナルに出た文字列は、シェルと同じく ~/ をホームとして読む
pub fn resolve(dir: &str, path: &str) -> PathBuf {
    if let Some(rest) = path.strip_prefix("~/") {
        return Path::new(&std::env::var("HOME").unwrap_or_default()).join(rest);
    }
    Path::new(dir).join(path)
}

// canonicalize はファイルを辿るので autofs を起こしてしまう。ファイルに触れずに .. だけを畳む
fn lexical(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in path.components() {
        match c {
            Component::ParentDir => {
                out.pop();
            }
            Component::CurDir => {}
            c => out.push(c),
        }
    }
    out
}

// ターミナルの文字列をリンクにするかを、実在するファイルかどうかで決める
#[tauri::command]
pub async fn existing_paths(dir: String, specs: Vec<String>) -> Vec<bool> {
    specs
        .iter()
        // /net/ 以下は macOS の autofs が名前のホストへ接続しにいくため、ホバーしただけで外へ通信させない。
        // リンク自体の有無だけを見て、シンボリックリンクの先の /net へも辿らない
        .map(|spec| {
            let path = resolve(&dir, split_position(spec).0);
            !lexical(&path).starts_with("/net") && path.symlink_metadata().is_ok()
        })
        .collect()
}

// 中身を全部 DOM に並べるので、大きなファイルで画面が固まらないよう上限を設ける
const MAX_BYTES: u64 = 1024 * 1024;

// /dev/zero は大きさが 0 と出るのに読み終わらず、FIFO は開いただけで止まるので、普通のファイルだけを読む
fn read_bytes(path: &Path, max: u64) -> Result<Vec<u8>, String> {
    let meta = std::fs::metadata(path).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("普通のファイルではないので表示しません".to_owned());
    }
    let mut bytes = Vec::new();
    // 調べた後に中身が伸びても読みすぎないよう、上限で打ち切る
    std::fs::File::open(path)
        .and_then(|f| f.take(max + 1).read_to_end(&mut bytes))
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > max {
        return Err(format!("{} KB を超えるので表示しません", max / 1024));
    }
    Ok(bytes)
}

fn read_file(path: &Path) -> Result<String, String> {
    String::from_utf8(read_bytes(path, MAX_BYTES)?).map_err(|_| "テキストではないファイルは表示できません".to_owned())
}

// ターミナルから開くとき。~/ も行番号付きの指定もそのまま来る
#[tauri::command]
pub async fn read_text(dir: String, spec: String) -> Result<String, String> {
    read_file(&resolve(&dir, split_position(&spec).0))
}

// ファイルツリーや git から開くとき。名前は文字どおりのパスで、~ という名前のフォルダや a.ts:12 という名前のファイルもある。
// リポジトリに置かれたシンボリックリンクで外のファイルを見せられないよう、実体がプロジェクトの中にあるものだけ読む
fn in_project(dir: &str, path: &str) -> Result<PathBuf, String> {
    let root = Path::new(dir).canonicalize().map_err(|e| e.to_string())?;
    let real = root.join(path).canonicalize().map_err(|e| e.to_string())?;
    if !real.starts_with(&root) {
        return Err("ワークスペースの外を指しているので表示しません".to_owned());
    }
    Ok(real)
}

// Git の一覧がないときは展開した階層だけ読む。末尾の / で空のフォルダも区別する。
fn directory_entries(dir: &str, path: &str) -> Result<String, String> {
    let entries = std::fs::read_dir(in_project(dir, path)?).map_err(|e| e.to_string())?;
    let mut out = String::new();
    for entry in entries {
        let entry = entry.map_err(|e| e.to_string())?;
        let Ok(name) = entry.file_name().into_string() else { continue };
        if name == ".git" {
            continue;
        }
        // リンク先をフォルダとして再帰的に辿らない
        let kind = entry.file_type().map_err(|e| e.to_string())?;
        out.push_str(&name);
        if kind.is_dir() {
            out.push('/');
        }
        out.push('\0');
    }
    Ok(out)
}

#[tauri::command]
pub async fn list_directory(dir: String, path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || directory_entries(&dir, &path))
        .await
        .map_err(|e| e.to_string())?
}

pub fn read_in_project(dir: &str, path: &str) -> Result<String, String> {
    read_file(&in_project(dir, path)?)
}

// 画像は DOM に並べず 1 枚の絵として描くので、テキストより大きくてよい
const MAX_IMAGE_BYTES: u64 = 8 * 1024 * 1024;
const IMAGE_EXTENSIONS: [&str; 6] = ["png", "jpg", "jpeg", "gif", "webp", "svg"];

// Markdown に書かれたパスで鍵などを読み込ませないよう、拡張子が画像のものだけ読む。
// 呼び側で base64 にできるよう、JSON の数値配列ではなくバイト列のまま返す
fn read_image(path: &Path) -> Result<Vec<u8>, String> {
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    if !IMAGE_EXTENSIONS.contains(&ext.as_str()) {
        return Err("画像ではないので読みません".to_owned());
    }
    read_bytes(path, MAX_IMAGE_BYTES)
}

pub fn read_image_in_project(dir: &str, path: &str) -> Result<Vec<u8>, String> {
    read_image(&in_project(dir, path)?)
}

// ターミナルのリンクはユーザーが自分で選んで開くので、read_text と同じくワークスペースの外も読む
#[tauri::command]
pub async fn read_image_at(dir: String, spec: String) -> Result<tauri::ipc::Response, String> {
    read_image(&resolve(&dir, split_position(&spec).0)).map(tauri::ipc::Response::new)
}

#[tauri::command]
pub async fn read_project_image(dir: String, path: String) -> Result<tauri::ipc::Response, String> {
    read_image_in_project(&dir, &path).map(tauri::ipc::Response::new)
}

#[tauri::command]
pub async fn read_project_file(dir: String, path: String) -> Result<String, String> {
    read_in_project(&dir, &path)
}

#[cfg(test)]
mod tests {
    use super::{lexical, read_file, read_image, read_image_in_project, read_in_project, split_position};
    use std::path::Path;

    #[test]
    fn lists_one_directory_without_git() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        std::fs::create_dir(root.join("src")).unwrap();
        std::fs::write(root.join("src/a.txt"), "a").unwrap();
        let dir = root.to_str().unwrap();
        assert_eq!(super::directory_entries(dir, "").unwrap(), "src/\0");
        std::fs::create_dir(root.join("src/.git")).unwrap();
        assert_eq!(super::directory_entries(dir, "src").unwrap(), "a.txt\0");
        assert!(super::directory_entries(dir, "..").is_err());
    }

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

    #[test]
    fn folds_parent_dirs_without_touching_files() {
        assert!(lexical(Path::new("/Users/x/../../net/host")).starts_with("/net"));
        assert!(lexical(Path::new("/../net/host")).starts_with("/net"));
    }

    #[test]
    fn refuses_device_files_that_never_end() {
        let result = read_file(Path::new("/dev/zero"));

        assert!(result.is_err());
    }

    #[test]
    fn refuses_symlink_pointing_outside_the_project() {
        let dir = std::env::temp_dir().join(format!("kotatsu-files-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::os::unix::fs::symlink("/etc/hosts", dir.join("notes.md")).unwrap();

        let result = read_in_project(&dir.to_string_lossy(), "notes.md");

        std::fs::remove_dir_all(&dir).unwrap();
        assert!(result.is_err());
    }

    #[test]
    fn reads_tilde_named_folder_inside_the_project_literally() {
        let dir = std::env::temp_dir().join(format!("kotatsu-tilde-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("~")).unwrap();
        std::fs::write(dir.join("~").join("a.txt"), "inside").unwrap();

        let result = read_in_project(&dir.to_string_lossy(), "~/a.txt");

        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(result.unwrap(), "inside");
    }

    #[test]
    fn refuses_non_image_even_inside_the_project() {
        let dir = std::env::temp_dir().join(format!("kotatsu-image-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("id_rsa"), "secret").unwrap();
        std::fs::write(dir.join("a.PNG"), [0x89, b'P', b'N', b'G']).unwrap();

        let secret = read_image_in_project(&dir.to_string_lossy(), "id_rsa");
        let image = read_image_in_project(&dir.to_string_lossy(), "a.PNG");

        std::fs::remove_dir_all(&dir).unwrap();
        assert!(secret.is_err());
        assert_eq!(image.unwrap(), vec![0x89, b'P', b'N', b'G']);
    }

    #[test]
    fn terminal_link_reads_image_outside_any_workspace() {
        let path = std::env::temp_dir().join(format!("kotatsu-outside-{}.png", std::process::id()));
        std::fs::write(&path, [0x89, b'P', b'N', b'G']).unwrap();

        let image = read_image(&path);

        std::fs::remove_file(&path).unwrap();
        assert_eq!(image.unwrap(), vec![0x89, b'P', b'N', b'G']);
    }
}

// ネイティブのメニューから呼ぶとユーザー操作の外になり、WebKit が navigator.clipboard への書き込みを拒むので Rust 側で書く
#[tauri::command]
pub fn copy_text(app: tauri::AppHandle, text: String) -> Result<(), String> {
    use tauri_plugin_clipboard_manager::ClipboardExt;
    app.clipboard().write_text(text).map_err(|e| e.to_string())
}
