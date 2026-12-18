import { test } from "node:test";
import assert from "node:assert/strict";
import xterm from "@xterm/xterm";
import { decodeClipboardWrite } from "./osc52.ts";

test("分割された Codex の OSC 52 を xterm で受け取り、日本語を復元する", async () => {
  const term = new xterm.Terminal();
  const copied: (string | null)[] = [];
  term.parser.registerOscHandler(52, (data) => {
    copied.push(decodeClipboardWrite(data));
    return true;
  });
  const text = "マウスで範囲選択\n🍋";
  const payload = Buffer.from(text).toString("base64");
  term.write("\x1b]52;c;" + payload.slice(0, 5));
  await new Promise<void>((resolve) => term.write(payload.slice(5) + "\x07", resolve));
  term.dispose();
  assert.deepEqual(copied, [text]);
});

test("読み出し、別の選択先、空のデータ、不正な Base64 や UTF-8 を無視する", () => {
  assert.equal(decodeClipboardWrite(";YQ=="), "a");
  for (const data of ["c;?", "p;YQ==", "YQ==", "c;", "c;!", "c;/w=="]) {
    assert.equal(decodeClipboardWrite(data), null);
  }
});
