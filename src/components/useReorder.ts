import { useEffect, useRef, useState, type DragEvent, type MouseEvent, type PointerEvent } from "react";

const DRAG_STARTS_AT_PX = 5;

type Drop = { list: string | null; from: number; to: number };

/**
 * data-reorder を付けた兄弟どうしを、ドラッグで並べ替える。
 * list はどの一覧かの名前で、from は動かす要素の位置、to は差し込む隙間の位置（0 が先頭の前）
 */
// HTML の draggable は、Tauri がファイルのドロップを受け取る設定のままだと drop が届かない環境がある。
// その設定を切ると、落としたファイルに WebView が画面ごと移動してしまうので、pointer イベントで作る
export function useReorder(onMove: (list: string | null, from: number, to: number) => void) {
  const startY = useRef<number>(null);
  const moved = useRef(false);
  const [drop, setDrop] = useState<Drop>();

  function end() {
    startY.current = null;
    setDrop(undefined);
    // 離した場所によっては click が届かず、止める印を残すと次の Enter での操作まで無視してしまう
    setTimeout(() => (moved.current = false));
  }

  // つかんでいる行が消えると lostpointercapture は行ではなく document に届くので、行の onLostPointerCapture では拾えない
  useEffect(() => {
    document.addEventListener("lostpointercapture", end);
    return () => document.removeEventListener("lostpointercapture", end);
  }, []);

  const handlers = (list: string | null) => ({
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      startY.current = e.clientY;
      moved.current = false;
    },
    // 行の立ち絵をつかむとブラウザ標準の画像ドラッグが始まり、pointercancel で並べ替えが途切れる
    onDragStart(e: DragEvent<HTMLElement>) {
      e.preventDefault();
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      if (startY.current === null) return;
      // ネイティブのメニューが開くと、ボタンを離したことが届かない
      if (e.buttons === 0) return end();
      if (!moved.current && Math.abs(e.clientY - startY.current) < DRAG_STARTS_AT_PX) return;
      moved.current = true;
      const { from, to } = locate(e.currentTarget, e.clientY);
      setDrop({ list, from, to });
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      if (startY.current === null || !moved.current) return;
      const { from, to } = locate(e.currentTarget, e.clientY);
      if (!staysPut(from, to)) onMove(list, from, to);
    },
    // ドラッグの終わりにも click が届くので、並べ替えただけで選択や折りたたみが起きないよう止める
    onClickCapture(e: MouseEvent<HTMLElement>) {
      if (moved.current) e.stopPropagation();
    },
  });

  function dropMark(list: string | null, index: number, count: number): "self" | "before" | "after" | undefined {
    if (!drop || drop.list !== list) return undefined;
    if (index === drop.from) return "self";
    if (staysPut(drop.from, drop.to)) return undefined;
    if (index === drop.to) return "before";
    return drop.to === count && index === count - 1 ? "after" : undefined;
  }

  return { dragging: drop !== undefined, dropMark, handlers };
}

const staysPut = (from: number, to: number) => to === from || to === from + 1;

// ドラッグ中にセッションが増減しても位置がずれないよう、毎回いまの DOM から数える
function locate(handle: HTMLElement, y: number): { from: number; to: number } {
  const item = handle.closest("[data-reorder]");
  const items = Array.from(item?.parentElement?.children ?? []).filter((el) => el.hasAttribute("data-reorder"));
  const to = items.filter((el) => {
    const { top, height } = el.getBoundingClientRect();
    return top + height / 2 < y;
  }).length;
  return { from: items.findIndex((el) => el === item), to };
}
