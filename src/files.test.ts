import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTree, sortedEntries } from "./files.ts";

test("パスの一覧を、フォルダを入れ子にした木にする", () => {
  const tree = buildTree(["src/a.ts", "src/lib/b.ts", "README.md"]);

  assert.deepEqual(
    tree,
    new Map<string, unknown>([
      ["src", new Map<string, unknown>([["a.ts", null], ["lib", new Map([["b.ts", null]])]])],
      ["README.md", null],
    ]),
  );
});

test("フォルダを先に、それぞれを名前順に並べる", () => {
  const tree = buildTree(["b.md", "z/x.ts", "a.md", "c/y.ts"]);

  assert.deepEqual(
    sortedEntries(tree).map(([name]) => name),
    ["c", "z", "a.md", "b.md"],
  );
});

test("末尾が / の項目は中身を読む前でもフォルダとして表示する", () => {
  const tree = buildTree(["src/", "a.txt", ""]);
  assert.deepEqual(tree.get("src"), new Map());
  assert.equal(tree.get("a.txt"), null);
  assert.equal(tree.size, 2);
});
