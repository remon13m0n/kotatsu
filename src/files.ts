// 値が null ならファイル、Map ならフォルダ
export type Tree = Map<string, Tree | null>;

export function buildTree(paths: string[]): Tree {
  const root: Tree = new Map();
  for (const path of paths) {
    const parts = path.split("/");
    const name = parts.pop();
    if (!path) continue;
    let node = root;
    for (const part of parts) {
      let child = node.get(part);
      if (!child) node.set(part, (child = new Map()));
      node = child;
    }
    if (name) node.set(name, null);
  }
  return root;
}

export function sortedEntries(tree: Tree): [string, Tree | null][] {
  return [...tree].sort(([a, x], [b, y]) => Number(x === null) - Number(y === null) || a.localeCompare(b));
}

// 読める種類は Rust 側の IMAGE_EXTENSIONS と揃える
const IMAGE_TYPES = new Map([
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["gif", "image/gif"],
  ["webp", "image/webp"],
  ["svg", "image/svg+xml"],
]);

export function imageType(path: string): string | undefined {
  return IMAGE_TYPES.get(/\.([^./]+)$/.exec(path)?.[1].toLowerCase() ?? "");
}

// 空白で区切った語をすべて含むパスを、ファイル名の先頭・ファイル名・フォルダ名の順に近いものから返す
export function searchFiles(paths: string[], query: string, limit = 50): string[] {
  const words = query.normalize("NFC").toLowerCase().split(/\s+/).filter(Boolean);
  const hits: { path: string; rank: number }[] = [];
  for (const path of paths) {
    // 中に別の git リポジトリがあるフォルダは、末尾が / の項目として来る
    if (path === "" || path.endsWith("/")) continue;
    const text = path.normalize("NFC").toLowerCase();
    if (!words.every((w) => text.includes(w))) continue;
    const name = text.slice(text.lastIndexOf("/") + 1);
    const inName = words.every((w) => name.includes(w));
    hits.push({ path, rank: !inName ? 2 : words.length > 0 && name.startsWith(words[0]) ? 0 : 1 });
  }
  if (words.length > 0) hits.sort((a, b) => a.rank - b.rank || a.path.length - b.path.length);
  return hits.slice(0, limit).map((h) => h.path);
}
