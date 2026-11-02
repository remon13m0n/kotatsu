import { test } from "node:test";
import assert from "node:assert/strict";
import { findLinks } from "./links.ts";

const texts = (line: string) => findLinks(line).map((l) => l.text);

test("行番号と列番号の付いたパスを拾う", () => {
  assert.deepEqual(texts("Edit src/models/delete.ts:58:3 +6 -4"), ["src/models/delete.ts:58:3"]);
});

test("相対パス・絶対パス・ホームからのパスを拾う", () => {
  assert.deepEqual(texts("./a/b.rs ../c.ts /tmp/x.log ~/code/kotatsu"), [
    "./a/b.rs",
    "../c.ts",
    "/tmp/x.log",
    "~/code/kotatsu",
  ]);
});

test("ディレクトリを含まないファイル名も拡張子があれば拾う", () => {
  assert.deepEqual(texts("iam.ts の変更はキミの"), ["iam.ts"]);
});

test("拡張子もスラッシュもない単語は拾わない", () => {
  assert.deepEqual(texts("テスト全部通った done"), []);
});

test("文末の句点や読点はパスに含めない", () => {
  assert.deepEqual(texts("see src/a.ts."), ["src/a.ts"]);
});

test("URL は 1 つのリンクとして拾い、中のパス部分を別のリンクにしない", () => {
  const links = findLinks("PR https://github.com/org/repo/pull/12).");

  assert.deepEqual(links, [{ start: 3, end: 38, text: "https://github.com/org/repo/pull/12", url: true }]);
});

test("日本語に続くパスは日本語を含めずに拾う", () => {
  assert.deepEqual(texts("ファイルsrc/a.tsを直した"), ["src/a.ts"]);
});
