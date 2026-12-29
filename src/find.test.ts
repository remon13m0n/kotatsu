import { test } from "node:test";
import assert from "node:assert/strict";
import { findMatches, lineOf, parseLine } from "./find.ts";

test("大文字と小文字を区別せず、すべての一致の位置を返すこと", () => {
  assert.deepEqual(findMatches("Foo foo", "foo"), [[0, 3], [4, 7]]);
});

test("正規表現の記号を文字どおりに探すこと", () => {
  assert.deepEqual(findMatches("axb a.b f(x)[0]", "a.b"), [[4, 7]]);
  assert.deepEqual(findMatches("axb a.b f(x)[0]", "(x)[0]"), [[9, 15]]);
});

test("小文字にすると長さが変わる文字の後ろでも、位置がずれないこと", () => {
  assert.deepEqual(findMatches("İİ foo", "foo"), [[3, 6]]);
});

test("空の検索語では何も見つからないこと", () => {
  assert.deepEqual(findMatches("foo", ""), []);
});

test("上限の件数で打ち切ること", () => {
  assert.equal(findMatches("aaaa", "a", 3).length, 3);
});

test("行番号は全角の数字でも読め、数字以外は無視すること", () => {
  assert.equal(parseLine("42"), 42);
  assert.equal(parseLine("４２"), 42);
  assert.equal(parseLine("abc"), undefined);
  assert.equal(parseLine(""), undefined);
});

test("パスに付いた行番号を読み、列番号は無視すること", () => {
  assert.equal(lineOf("src/a.ts:12"), 12);
  assert.equal(lineOf("src/a.ts:12:3"), 12);
  assert.equal(lineOf("src/a.ts"), undefined);
});
