// 行番号の列も含めた表示欄ごとにする。本文だけにすると、行頭へ少しはみ出しただけで行番号の列に入り、選択が先頭まで飛ぶ
const ROOTS = ".code, .diff, .git-error, .git-graph";

// WebKit は user-select: contain に対応しておらず、選択できる場所から始めたドラッグが外の none の部品まで範囲を広げる。
// 広がるたびに、始めた表示欄の端まで縮め直す
export function containSelection() {
  document.addEventListener("selectionchange", () => {
    const sel = document.getSelection();
    if (!sel?.anchorNode || !sel.focusNode || sel.isCollapsed) return;
    const anchor = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode.parentElement;
    const root = anchor?.closest(ROOTS);
    if (!root || root.contains(sel.focusNode)) return;
    const before = root.compareDocumentPosition(sel.focusNode) & Node.DOCUMENT_POSITION_PRECEDING;
    sel.extend(root, before ? 0 : root.childNodes.length);
  });
}

// ドラッグ中に Cmd+Tab などで別のアプリへ移ると mouseup が届かず、xterm はボタンが離れていても選択を伸ばし続ける。
// blur で終わらせると、その後のクリックで mouseup が届かなかったときに止められないため、実際のボタンの状態を見る
export function releaseLostMouse() {
  let pressed = false;
  window.addEventListener("mousedown", () => (pressed = true), true);
  window.addEventListener("mouseup", () => (pressed = false), true);
  window.addEventListener(
    "mousemove",
    (e) => {
      if (!pressed || e.buttons !== 0) return;
      pressed = false;
      document.dispatchEvent(new MouseEvent("mouseup", e));
    },
    true,
  );
}
