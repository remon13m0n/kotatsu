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
