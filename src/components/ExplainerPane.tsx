import { LogicalPosition } from "@tauri-apps/api/dpi";
import { Menu } from "@tauri-apps/api/menu";
import { message } from "@tauri-apps/plugin-dialog";
import { PLATFORM } from "../shortcuts";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type SyntheticEvent } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { imageType } from "../files";
import { readProjectImage } from "../ipc";
import { inlineImages, renderMarkdown } from "../markdown";
import { CodeView } from "./CodeView";
import { DiffView } from "./DiffView";
import type { FileView } from "../types";

export type PaneTab = "zukai" | "file";

type Props = {
  html?: string;
  file?: FileView;
  tab: PaneTab;
  color?: number;
  onTab: (tab: PaneTab) => void;
  onCloseFile: () => void;
  onClose: () => void;
};

export function ExplainerPane({ html, file, tab, color, onTab, onCloseFile, onClose }: Props) {
  // 触るまでは CSS の flex で claude 側と黄金比に分け、ウィンドウの大きさに追従させる
  const [width, setWidth] = useState<number>();
  const drag = useRef<{ x: number; width: number }>(null);
  // iframe の上をカーソルが通ると pointermove が iframe 側に取られて止まるため、ドラッグ中は iframe に触らせない
  const [resizing, setResizing] = useState(false);
  const [preview, setPreview] = useState(true);
  const shown = tab === "file" ? file : undefined;
  const reveal = file?.reveal;
  const revealLabel = PLATFORM === "mac" ? "Finder で表示" : "「ファイル」で表示";
  const markdown = shown !== undefined && isMarkdown(shown);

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
      data-color={color}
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
        <div role="tablist" aria-label="右ペインの表示" className="pane-tabs">
          <button
            type="button"
            role="tab"
            className="pane-tab"
            aria-selected={tab === "zukai"}
            onClick={() => onTab("zukai")}
          >
            図解
          </button>
          {file && (
            <span className="pane-tab pane-file-tab" data-selected={tab === "file"}>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "file"}
                title={reveal ? `${file.title}（右クリックで${revealLabel}）` : file.title}
                onClick={() => onTab("file")}
                onContextMenu={(e) => {
                  if (!reveal) return;
                  e.preventDefault();
                  const position = new LogicalPosition(e.clientX, e.clientY);
                  const action = () => {
                    void reveal().catch((error) =>
                      message(`ファイルの場所を開けませんでした。\n${error}`, { kind: "error" }),
                    );
                  };
                  void Menu.new({ items: [{ text: revealLabel, action }] })
                    .then((menu) => menu.popup(position))
                    .catch((error) => message(`メニューを開けませんでした。\n${error}`, { kind: "error" }));
                }}
              >
                {file.title}
              </button>
              <button type="button" className="pane-tab-close" aria-label={`${file.title} を閉じる`} onClick={onCloseFile}>
                ×
              </button>
            </span>
          )}
        </div>
        {markdown && (
          <button type="button" className="explainer-mode" aria-pressed={preview} onClick={() => setPreview(!preview)}>
            プレビュー
          </button>
        )}
        {shown?.toggle && (
          <button type="button" className="explainer-mode" aria-pressed={shown.diff} onClick={shown.toggle}>
            差分
          </button>
        )}
        <button type="button" className="explainer-close" aria-label="右ペインを閉じる" onClick={onClose}>
          ×
        </button>
      </header>
      {shown ? (
        <FileBody file={shown} preview={markdown && preview} />
      ) : html === undefined ? (
        <p className="explainer-empty">このセッションの図解はまだありません。上の「自動図解」をオンにすると作れます。</p>
      ) : (
        // 図解は claude が書いた HTML なので、スクリプトも親画面への手出しも許さない
        <iframe className="explainer-frame" title="図解" sandbox="" srcDoc={html} />
      )}
    </aside>
  );
}

function isMarkdown(file: FileView): boolean {
  // 主修飾キー+クリックで開いたときは "a.md:12" のように行番号が付いてくる
  return !file.diff && /\.(md|markdown)(:\d+)*$/i.test(file.title);
}

function FileBody({ file, preview }: { file: FileView; preview: boolean }) {
  if (file.error !== undefined) return <pre className="git-error">{file.error}</pre>;
  if (file.text === undefined) return <p className="explainer-empty">読み込み中…</p>;
  if (file.text === "" && !file.diff) return <p className="explainer-empty">空のファイルです。</p>;
  if (preview) return <MarkdownPreview text={file.text} path={file.title} dir={file.imageRoot ?? file.dir} />;
  if (file.diff) return <DiffView text={file.text} />;
  if (imageType(file.title)) return <img className="image-view" src={file.text} alt={file.title} />;
  return <CodeView text={file.text} path={file.title} />;
}

function MarkdownPreview({ text, path, dir }: { text: string; path: string; dir?: string | Promise<string> }) {
  const [html, setHtml] = useState<string>();
  const [height, setHeight] = useState<number>();
  const observer = useRef<ResizeObserver>(null);

  // WebKit では sandbox の iframe の中がスクロールできなかったので、iframe を中身の高さまで伸ばして外側の要素でスクロールする。
  // 高さを外から読むために allow-same-origin を付ける。allow-scripts は付けないので、中のスクリプトやフォーム送信は動かない
  function fit(e: SyntheticEvent<HTMLIFrameElement>) {
    const doc = e.currentTarget.contentDocument;
    if (!doc) return;
    observer.current?.disconnect();
    // ペインの幅を変えたときや画像が読み込まれたときにも、中身の高さが変わる
    observer.current = new ResizeObserver(() => setHeight(doc.documentElement.scrollHeight));
    observer.current.observe(doc.documentElement);
    // 相対リンクを踏むと iframe がアプリ自身のページへ移動してしまう。外部の URL だけブラウザに渡す
    doc.addEventListener("click", (ev) => {
      const a = ev.target instanceof Element ? ev.target.closest("a") : null;
      if (!a) return;
      ev.preventDefault();
      if (/^https?:/.test(a.href)) void openUrl(a.href);
    });
  }

  useEffect(() => {
    let current = true;
    const rendered = renderMarkdown(text);
    if (dir === undefined) setHtml(rendered);
    else void inlineImages(rendered, path, async (p) => readProjectImage(await dir, p)).then((h) => current && setHtml(h));
    return () => {
      current = false;
    };
  }, [text, path, dir]);

  return (
    <div className="markdown">
      <iframe
        className="markdown-frame"
        title="Markdown のプレビュー"
        sandbox="allow-same-origin"
        srcDoc={html}
        style={{ height }}
        onLoad={fit}
      />
    </div>
  );
}
