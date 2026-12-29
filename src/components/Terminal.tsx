import { useEffect, useEffectEvent, useRef } from "react";
import { Terminal as XTerm, type IBufferLine } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { openUrl } from "@tauri-apps/plugin-opener";
import { copyText, existingPaths, ptyKill, ptyResize, ptyWrite, type PtySpawner } from "../ipc";
import { decodeClipboardWrite } from "../osc52";
import { findLinks } from "../links";
import { findKeyOf, isPrimaryModifier, PLATFORM, shortcutOf } from "../shortcuts";
import type { PtyId } from "../types";

// App.css の @font-face で同梱しているフォント
const FONT = '"Firge Console", monospace';

// 日本語などの全角文字は 2 マス使うため、文字列の位置とマスの位置がずれる。文字ごとにマスの位置を覚えておく
function cellText(line: IBufferLine): { text: string; cols: number[] } {
  let text = "";
  const cols: number[] = [];
  for (let x = 0; x < line.length; x++) {
    const cell = line.getCell(x);
    if (!cell || cell.getWidth() === 0) continue;
    const chars = cell.getChars() || " ";
    for (let k = 0; k < chars.length; k++) cols.push(x);
    text += chars;
  }
  return { text, cols };
}

// 普通のクリックで開くと単語選択やコピーのたびに開いてしまうので、OS の主修飾キー+クリックにする
// ponytail: 相対パスはプロジェクトのフォルダから解決する。シェルで cd した先のパスは開けないので、困ったら OSC 7 で cwd を受け取る
function openLink(dir: string, target: string, url: boolean, openFile: OpenFile) {
  if (!url) return openFile(dir, target);
  // claude は OSC 8 でファイルを file:// のリンクとして出すことがある
  if (target.startsWith("file://")) return openFile(dir, decodeURIComponent(new URL(target).pathname));
  void openUrl(target);
}

export type OpenFile = (dir: string, spec: string) => void;

type Props = {
  dir: string;
  spawn: PtySpawner;
  onSpawn?: (id: PtyId) => void;
  onTitle?: (title: string) => void;
  onFocus?: () => void;
  onTouch?: (id: PtyId) => void;
  active: boolean;
  focused: boolean;
  copyOnSelect?: boolean;
  onOpenFile: OpenFile;
};

export function Terminal({ dir, spawn, onSpawn, onTitle, onFocus, onTouch, active, focused, copyOnSelect, onOpenFile }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const termRef = useRef<XTerm>(null);

  // props を依存に入れると、親が再描画するたびに PTY を作り直してしまう。effect の外から最新の props を読む
  const start = useEffectEvent((cols: number, rows: number, onData: (data: Uint8Array) => void) =>
    spawn(cols, rows, onData),
  );
  const open = useEffectEvent((target: string, url: boolean) => openLink(dir, target, url, onOpenFile));
  const existing = useEffectEvent((specs: string[]) => existingPaths(dir, specs));
  const spawned = useEffectEvent((id: PtyId) => onSpawn?.(id));
  const titled = useEffectEvent((t: string) => onTitle?.(t));
  const focusedIn = useEffectEvent(() => onFocus?.());
  const touched = useEffectEvent((id: PtyId) => onTouch?.(id));
  const shouldCopy = useEffectEvent(() => copyOnSelect === true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const term = new XTerm({
      scrollback: 5000,
      fontFamily: FONT,
      fontSize: 13,
      theme: { background: getComputedStyle(el).getPropertyValue("--bg") },
      // 既定では確認を出して window.open するが、Tauri の WebView では外部ブラウザもファイルも開けない
      linkHandler: {
        allowNonHttpProtocols: true,
        activate: (e, uri) => {
          if (isPrimaryModifier(e, PLATFORM)) open(uri, true);
        },
      },
    });
    const writeClipboard = (text: string | null) => {
      if (text) void copyText(text).catch((error) => console.error("コピーに失敗しました", error));
    };
    // Codex 自身の選択は xterm の選択とは別で、コピー指示が PTY 経由で届く。
    const clipboard = term.parser.registerOscHandler(52, (data) => {
      if (document.hasFocus() && el.contains(document.activeElement)) {
        writeClipboard(decodeClipboardWrite(data));
      }
      return true;
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    // xterm は Ctrl+` を NUL として送るなど、キーを自分で処理してイベントも止めてしまうため、アプリのショートカットは素通しさせる
    term.attachCustomKeyEventHandler((e) => {
      // xterm は Shift+Enter を Enter と同じ \r で送るため、claude が改行として扱う ESC+CR に置き換える
      if (e.key === "Enter" && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing) {
        if (e.type === "keydown") term.input("\x1b\r");
        return false;
      }
      // xterm は Option+←→ を ESC[1;3D / ESC[1;3C で送るが、zsh の既定のキーマップには割り当てがなく ";3C" が入力されてしまう。
      // zsh 側に bindkey を足すより、Terminal.app と同じ Meta+b / Meta+f に置き換えるほうが claude の入力欄でも単語移動になる
      if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        if (e.type === "keydown") term.input(e.key === "ArrowLeft" ? "\x1bb" : "\x1bf");
        return false;
      }
      // xterm は Cmd+Option+↓ をエスケープシーケンスとして送る。Cmd の付かないキーは中のプログラムに譲る
      if (e.metaKey && findKeyOf(e, PLATFORM)) return false;
      return !shortcutOf(e, PLATFORM);
    });
    term.open(el);
    fit.fit();
    termRef.current = term;
    // TODO: xterm.js の IME 入力再送が修正されたら、この回避処理を削除する。
    // https://github.com/xtermjs/xterm.js/issues/6078
    // 大文字やスペースが隠し textarea に残ることがあるため、変換中と読み上げ中を避けて掃除する。
    const textarea = term.textarea;
    let composing = false;
    let clearTextareaTimer: number | undefined;
    const clearTextarea = () => {
      if (!textarea || composing || term.options.screenReaderMode) return;
      if (clearTextareaTimer !== undefined) window.clearTimeout(clearTextareaTimer);
      clearTextareaTimer = window.setTimeout(() => {
        clearTextareaTimer = undefined;
        if (!composing && !term.options.screenReaderMode) textarea.value = "";
      }, 0);
    };
    const handleCompositionStart = () => {
      composing = true;
      if (clearTextareaTimer !== undefined) {
        window.clearTimeout(clearTextareaTimer);
        clearTextareaTimer = undefined;
      }
    };
    const handleCompositionEnd = () => {
      composing = false;
      clearTextarea();
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      // keyCode 229 は IME が処理中の印なので、変換確定の Enter 以外では掃除しない。
      if (!event.isComposing && (event.keyCode !== 229 || event.key === "Enter")) clearTextarea();
    };
    textarea?.addEventListener("compositionstart", handleCompositionStart);
    textarea?.addEventListener("compositionend", handleCompositionEnd);
    textarea?.addEventListener("keyup", handleKeyUp);
    // xterm は open の時点でマス目の幅を測るので、同梱フォントの読み込みが間に合わないと予備のフォントの幅で固まり、日本語の字の間が空く。
    // 読み込みが落ち着いてから測り直させる。同じ値の代入は無視されるので、いったん別の値を挟む
    let disposed = false;
    void document.fonts.load(`13px ${FONT}`).then(() => document.fonts.ready).then(() =>
      requestAnimationFrame(() => {
        if (disposed) return;
        term.options.fontFamily = "monospace";
        term.options.fontFamily = FONT;
        fit.fit();
      }),
    );

    // spawn は非同期なので、解除が先に走っても PTY を取り残さないよう Promise ごと持つ
    // 起動に失敗したら理由をターミナルに出し、以降の入力やリサイズは送らない。
    // 失敗のまま then をつなぐと、キー入力のたびに未処理の reject が出るため、決して解決しない Promise に差し替える
    const idPromise = start(term.cols, term.rows, (data) => term.write(data)).catch((e: unknown) => {
      term.write(`\r\n起動できませんでした: ${String(e)}\r\n`);
      return new Promise<PtyId>(() => {});
    });
    void idPromise.then((id) => spawned(id));

    const input = term.onData((data) => {
      idPromise.then((id) => ptyWrite(id, data));
    });
    const resize = term.onResize(({ cols, rows }) => {
      idPromise.then((id) => ptyResize(id, cols, rows));
    });
    const title = term.onTitleChange((t) => titled(t));
    const links = term.registerLinkProvider({
      provideLinks(y, callback) {
        const line = term.buffer.active.getLine(y - 1);
        if (!line) return callback(undefined);
        const { text, cols } = cellText(line);
        const found = findLinks(text);
        const paths = found.filter((f) => !f.url);
        const check = paths.length ? existing(paths.map((p) => p.text)) : Promise.resolve([]);
        check.then(
          (exists) =>
            callback(
              found
                .filter((f) => f.url || exists[paths.indexOf(f)])
                .map((f) => ({
                  range: { start: { x: cols[f.start] + 1, y }, end: { x: cols[f.end - 1] + 1, y } },
                  text: f.text,
                  activate: (e: MouseEvent) => {
                    if (isPrimaryModifier(e, PLATFORM)) open(f.text, f.url);
                  },
                })),
            ),
          () => callback(undefined),
        );
      },
    });
    // クリックでフォーカスが移ったときも、ショートカットの対象をこのターミナルにする
    const handleFocus = () => focusedIn();
    el.addEventListener("focusin", handleFocus);
    // 端末の外でドラッグを終えた場合も、選択を始めた端末だけがコピーする。
    const handleMouseUp = (event: MouseEvent) => {
      if (event.button === 0 && shouldCopy()) writeClipboard(term.getSelection());
    };
    const handleMouseDown = (event: MouseEvent) => {
      if (event.button === 0 && shouldCopy()) {
        document.addEventListener("mouseup", handleMouseUp, { capture: true, once: true });
      }
    };
    el.addEventListener("mousedown", handleMouseDown, true);
    // focusin は主修飾キー+数字で切り替えただけでも来る。term.onScroll は出力で画面が送られたときも来る。
    // onData は xterm が問い合わせに自動で返す応答でも来る。どれも人が触った合図にならないので、DOM の操作だけを拾う。
    // xterm がキーやホイールのイベントを止めるため、キャプチャで先に受け取る
    const handleTouch = () => {
      void idPromise.then((id) => touched(id));
    };
    const touchEvents = ["keydown", "mousedown", "wheel"] as const;
    for (const type of touchEvents) el.addEventListener(type, handleTouch, { capture: true, passive: true });
    // コールバック内で同期的に fit するとサイズ変更が同じフレームで連鎖し、"ResizeObserver loop" エラーになる
    const observer = new ResizeObserver(() => requestAnimationFrame(() => fit.fit()));
    observer.observe(el);

    return () => {
      disposed = true;
      if (clearTextareaTimer !== undefined) window.clearTimeout(clearTextareaTimer);
      textarea?.removeEventListener("compositionstart", handleCompositionStart);
      textarea?.removeEventListener("compositionend", handleCompositionEnd);
      textarea?.removeEventListener("keyup", handleKeyUp);
      observer.disconnect();
      el.removeEventListener("focusin", handleFocus);
      el.removeEventListener("mousedown", handleMouseDown, true);
      document.removeEventListener("mouseup", handleMouseUp, true);
      for (const type of touchEvents) el.removeEventListener(type, handleTouch, { capture: true });
      input.dispose();
      resize.dispose();
      title.dispose();
      links.dispose();
      clipboard.dispose();
      term.dispose();
      termRef.current = null;
      idPromise.then(ptyKill);
    };
  }, []);

  useEffect(() => {
    if (focused) termRef.current?.focus();
  }, [focused]);

  // display: none だと幅と高さが 0 になり、FitAddon が PTY を 1 行に縮めて claude の画面が崩れるため visibility で隠す
  return <div ref={ref} className="terminal" data-active={active} />;
}
