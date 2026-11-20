// 値が null ならファイル、Map ならフォルダ
export type Tree = Map<string, Tree | null>;

export function buildTree(paths: string[]): Tree {
  const root: Tree = new Map();
  for (const path of paths) {
    const parts = path.split("/");
    const name = parts.pop();
    if (!name) continue;
    let node = root;
    for (const part of parts) {
      let child = node.get(part);
      if (!child) node.set(part, (child = new Map()));
      node = child;
    }
    node.set(name, null);
  }
  return root;
}

export function sortedEntries(tree: Tree): [string, Tree | null][] {
  return [...tree].sort(([a, x], [b, y]) => Number(x === null) - Number(y === null) || a.localeCompare(b));
}
