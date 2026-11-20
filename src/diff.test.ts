import { test } from "node:test";
import assert from "node:assert/strict";
import { changedRanges, parseDiff } from "./diff.ts";

test("1 文字だけ変えた行は、その 1 文字を変わった部分とする", () => {
  const ranges = changedRanges("左サイドバーには2つのタブがある。", "左サイドバーには3つのタブがある。");

  assert.deepEqual(ranges, [[[8, 9]], [[8, 9]]]);
});

test("絵文字を差し替えたときは、サロゲートペアの途中で区切らない", () => {
  const ranges = changedRanges("a😀b", "a😃b");

  assert.deepEqual(ranges, [[[1, 3]], [[1, 3]]]);
});

test("英単語は単語ごと差し替わった部分とする", () => {
  const ranges = changedRanges("const foo = 1;", "const bar = 1;");

  assert.deepEqual(ranges, [[[6, 9]], [[6, 9]]]);
});

test("表の列幅が変わった行は、空白の増減と中身の変更を別々の部分とする", () => {
  const ranges = changedRanges("| `a` | 同上 |", "| `a`   | 新しい説明 |");

  assert.deepEqual(ranges, [
    [[8, 10]],
    [
      [6, 8],
      [10, 15],
    ],
  ]);
});

test("見出し行を除き、hunk の行に変更前と変更後の行番号を付ける", () => {
  const text = [
    "diff --git a/src/a.ts b/src/a.ts",
    "index 1111111..2222222 100644",
    "--- a/src/a.ts",
    "+++ b/src/a.ts",
    "@@ -10,2 +10,2 @@ function f() {",
    " keep",
    "-old",
    "+new",
    "",
  ].join("\n");

  const [file] = parseDiff(text);

  assert.equal(file.path, "src/a.ts");
  assert.deepEqual(
    file.hunks[0].lines.map(({ kind, old, new: n }) => [kind, old, n]),
    [
      ["ctx", 10, 10],
      ["del", 11, undefined],
      ["add", undefined, 11],
    ],
  );
});

test("消した行と足した行がほとんど別物なら、変わった部分を記録しない", () => {
  const text = ["diff --git a/a b/a", "@@ -1 +1 @@", "-hello world", "+goodbye moon", ""].join("\n");

  const [file] = parseDiff(text);

  assert.equal(file.hunks[0].lines[0].changed, undefined);
});

test("git show の出力は、コミットの説明を捨ててファイルごとに分ける", () => {
  const text = [
    "commit abc",
    "    feat: x",
    "diff --git a/a.ts b/a.ts",
    "@@ -1 +1 @@",
    "-1",
    "+2",
    "diff --git a/b.ts b/b.ts",
    "@@ -0,0 +1 @@",
    "+b",
    "",
  ].join("\n");

  const files = parseDiff(text);

  assert.deepEqual(
    files.map((f) => f.path),
    ["a.ts", "b.ts"],
  );
});
