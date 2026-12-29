import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { releaseLostMouse } from "./selection.ts";

// Node には DOM がないため、イベントの受け渡しに要る分だけ用意する
class FakeMouseEvent extends Event {
  readonly buttons: number;
  constructor(type: string, init: { buttons: number }) {
    super(type);
    this.buttons = init.buttons;
  }
}

function setup(t: TestContext) {
  const window = new EventTarget();
  const document = new EventTarget();
  const globals = { window, document, MouseEvent: FakeMouseEvent };
  Object.assign(globalThis, globals);
  t.after(() => {
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  let released = 0;
  document.addEventListener("mouseup", () => (released += 1));
  releaseLostMouse();
  return {
    send: (type: string, buttons: number) => window.dispatchEvent(new FakeMouseEvent(type, { buttons })),
    released: () => released,
  };
}

test("mouseup が届かないままボタンを離してカーソルを動かしたとき、mouseup を一度だけ補うこと", (t) => {
  const mouse = setup(t);
  mouse.send("mousedown", 1);

  mouse.send("mousemove", 0);
  mouse.send("mousemove", 0);

  assert.equal(mouse.released(), 1);
});

test("ボタンを押したままカーソルを動かしたとき、mouseup を補わないこと", (t) => {
  const mouse = setup(t);
  mouse.send("mousedown", 1);

  mouse.send("mousemove", 1);

  assert.equal(mouse.released(), 0);
});

test("mouseup が届いたあとにカーソルを動かしたとき、mouseup を補わないこと", (t) => {
  const mouse = setup(t);
  mouse.send("mousedown", 1);
  mouse.send("mouseup", 0);

  mouse.send("mousemove", 0);

  assert.equal(mouse.released(), 0);
});
