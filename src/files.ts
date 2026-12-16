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
