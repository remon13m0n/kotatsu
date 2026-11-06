import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

type Props = {
  html?: string;
  onClose: () => void;
};

export function ExplainerPane({ html, onClose }: Props) {
  // 触るまでは CSS の flex で claude 側と黄金比に分け、ウィンドウの大きさに追従させる
  const [width, setWidth] = useState<number>();
  const drag = useRef<{ x: number; width: number }>(null);
  // iframe の上をカーソルが通ると pointermove が iframe 側に取られて止まるため、ドラッグ中は iframe に触らせない
  const [resizing, setResizing] = useState(false);

  // pointer capture を取らないと、ドラッグ中にカーソルが xterm に入ったとき文字選択が始まってしまう。
  // 終わりを pointerup で見ると、Cmd+Tab などで capture が外れたときにドラッグ中のまま残り、iframe に触れなくなる
  function startResize(e: PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, width: paneWidth(e.currentTarget) };
    setResizing(true);
  }

  // 上限と下限は CSS の min-width と max-width に任せる。ウィンドウを縮めたときも、ブラウザが同じ範囲に収めてくれる
  function resize(e: PointerEvent<HTMLDivElement>) {
    if (drag.current) setWidth(drag.current.width + drag.current.x - e.clientX);
  }

  function endResize() {
    drag.current = null;
    setResizing(false);
  }

  function resizeByKey(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.key === "ArrowLeft" ? 20 : e.key === "ArrowRight" ? -20 : 0;
    if (step === 0) return;
    e.preventDefault();
    // state の幅は CSS の範囲からはみ出していることがあるので、実際に表示されている幅から動かす
    setWidth(paneWidth(e.currentTarget) + step);
  }

  function paneWidth(handle: HTMLElement): number {
    return handle.parentElement?.getBoundingClientRect().width ?? 0;
  }

  return (
    <aside
      className="explainer"
      aria-label="図解"
      style={width === undefined ? undefined : { width, flex: "none" }}
      data-resizing={resizing}
    >
      <div
        className="explainer-resize"
        role="separator"
        aria-orientation="vertical"
        aria-label="図解の幅を変える"
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={startResize}
        onPointerMove={resize}
        onLostPointerCapture={endResize}
        onKeyDown={resizeByKey}
      />
      <header className="explainer-bar">
        <span>図解</span>
        <button type="button" className="explainer-close" aria-label="図解を閉じる" onClick={onClose}>
          ×
        </button>
      </header>
      {html === undefined ? (
        <p className="explainer-empty">この claude の図解はまだありません。/zukai で作れます。</p>
      ) : (
        // 図解は claude が書いた HTML なので、スクリプトも親画面への手出しも許さない
        <iframe className="explainer-frame" title="図解" sandbox="" srcDoc={html} />
      )}
    </aside>
  );
}
