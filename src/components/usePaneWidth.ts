import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

/** edge はペインのどちらの端をつまむか。width は一度も動かしていない間は undefined で、CSS の既定の幅に任せる */
export function usePaneWidth(edge: "left" | "right") {
  const [width, setWidth] = useState<number>();
  const drag = useRef<{ x: number; width: number }>(null);
  // iframe の上をカーソルが通ると pointermove が iframe 側に取られて止まるため、ドラッグ中は iframe に触らせない
  const [resizing, setResizing] = useState(false);
  const sign = edge === "right" ? 1 : -1;

  // pointer capture を取らないと、ドラッグ中にカーソルが xterm に入ったとき文字選択が始まってしまう。
  // 終わりを pointerup で見ると、Cmd+Tab などで capture が外れたときにドラッグ中のまま残り、iframe に触れなくなる
  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, width: paneWidth(e.currentTarget) };
    setResizing(true);
  }

  // 上限と下限は CSS に任せる。ウィンドウを縮めたときも、ブラウザが同じ範囲に収めてくれる
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (drag.current) setWidth(drag.current.width + sign * (e.clientX - drag.current.x));
  }

  function onLostPointerCapture() {
    drag.current = null;
    setResizing(false);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.key === "ArrowRight" ? 20 : e.key === "ArrowLeft" ? -20 : 0;
    if (step === 0) return;
    e.preventDefault();
    // state の幅は CSS の範囲からはみ出していることがあるので、実際に表示されている幅から動かす
    setWidth(paneWidth(e.currentTarget) + sign * step);
  }

  return { width, resizing, handlers: { onPointerDown, onPointerMove, onLostPointerCapture, onKeyDown } };
}

function paneWidth(handle: HTMLElement): number {
  return handle.parentElement?.getBoundingClientRect().width ?? 0;
}
