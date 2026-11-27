import { test } from "node:test";
import assert from "node:assert/strict";
import { shortcutOf } from "./shortcuts.ts";

const key = (key: string, mods: Partial<Record<"ctrlKey" | "metaKey" | "altKey" | "shiftKey", boolean>> = {}, code = "") => ({
  key,
  code,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

test("Ctrl+` はパネルの開閉になる", () => {
  assert.deepEqual(shortcutOf(key("`", { ctrlKey: true }, "Backquote")), { type: "togglePanel" });
});

test("JIS 配列の Ctrl+Shift+@（key が `）もパネルの開閉になる", () => {
  assert.deepEqual(shortcutOf(key("`", { ctrlKey: true, shiftKey: true }, "BracketLeft")), {
    type: "togglePanel",
  });
});

test("Ctrl+; は claude と自分用ターミナルの切り替えになる", () => {
  assert.deepEqual(shortcutOf(key(";", { ctrlKey: true }, "Semicolon")), { type: "switchArea" });
});

test("Cmd+3 は 3 番目のタブ（index 2）を選ぶ", () => {
  assert.deepEqual(shortcutOf(key("3", { metaKey: true })), { type: "selectTab", index: 2 });
});

test("Cmd+Ctrl+2 は 2 番目のワークスペース（index 1）を選ぶ", () => {
  assert.deepEqual(shortcutOf(key("2", { metaKey: true, ctrlKey: true }, "Digit2")), {
    type: "selectProject",
    index: 1,
  });
});

test("Cmd+O / Cmd+N / Cmd+W はそれぞれの操作になる", () => {
  assert.deepEqual(shortcutOf(key("o", { metaKey: true })), { type: "openProject" });
  assert.deepEqual(shortcutOf(key("n", { metaKey: true })), { type: "newTerminal" });
  assert.deepEqual(shortcutOf(key("w", { metaKey: true })), { type: "closeTerminal" });
});

test("Cmd+, はショートカット一覧の開閉になる", () => {
  assert.deepEqual(shortcutOf(key(",", { metaKey: true })), { type: "cheatsheet" });
});

test("Cmd+Ctrl+W / G / E はサイドバーのワークスペース・Git・ファイルのタブを指す", () => {
  const mods = { metaKey: true, ctrlKey: true };
  assert.deepEqual(shortcutOf(key("w", mods, "KeyW")), { type: "sidebarTab", tab: "projects" });
  assert.deepEqual(shortcutOf(key("g", mods, "KeyG")), { type: "sidebarTab", tab: "git" });
  assert.deepEqual(shortcutOf(key("e", mods, "KeyE")), { type: "sidebarTab", tab: "files" });
});

test("Cmd+C や Cmd+Shift+W はアプリのショートカットにしない", () => {
  assert.equal(shortcutOf(key("c", { metaKey: true })), undefined);
  assert.equal(shortcutOf(key("w", { metaKey: true, shiftKey: true })), undefined);
});

test("修飾キーなしの入力は素通しする", () => {
  assert.equal(shortcutOf(key("w")), undefined);
});
