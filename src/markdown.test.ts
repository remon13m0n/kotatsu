import { test } from "node:test";
import assert from "node:assert/strict";
import { imagePath } from "./markdown.ts";

test("Markdown ファイルのあるフォルダから相対パスを辿る", () => {
  assert.equal(imagePath("docs/guide.md", "img/a.png"), "docs/img/a.png");
  assert.equal(imagePath("README.md", "docs/a.png"), "docs/a.png");
});

test("行番号付きで開いた Markdown でも、行番号はパスに含めない", () => {
  assert.equal(imagePath("docs/guide.md:12", "a.png"), "docs/a.png");
});

test("URL エンコードされた名前は元のファイル名に戻し、クエリは捨てる", () => {
  assert.equal(imagePath("a.md", "my%20image.png?v=2"), "my image.png");
});

test("外部の URL・data: URL・絶対パスは埋め込まない", () => {
  assert.equal(imagePath("a.md", "https://example.com/a.png"), undefined);
  assert.equal(imagePath("a.md", "data:image/png;base64,AAAA"), undefined);
  assert.equal(imagePath("a.md", "/etc/a.png"), undefined);
});
