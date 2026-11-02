import { useEffect, useRef } from "react";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { ptyKill, ptyResize, ptyWrite, type PtySpawner } from "../ipc";
import { shortcutOf } from "../shortcuts";
import type { PtyId } from "../types";

type Props = {
  spawn: PtySpawner;
  onSpawn?: (id: PtyId) => void;
  onTitle?: (title: string) => void;
  onFocus?: () => void;
  onTouch?: (id: PtyId) => void;
  active: boolean;
  focused: boolean;
  copyOnSelect?: boolean;
};

export function Terminal({ spawn, onSpawn, onTitle, onFocus, onTouch, active, focused, copyOnSelect }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const termRef = useRef<XTerm>(null);

  // props を依存に入れると、親が再描画するたびに PTY を作り直してしまうため、マウント時の値だけを使う
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const term = new XTerm({
      scrollback: 5000,
      fontFamily: "Menlo, monospace",
      fontSize: 13,
      theme: { background: getComputedStyle(el).getPropertyValue("--bg") },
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
      return !shortcutOf(e);
    });
    term.open(el);
    fit.fit();
    termRef.current = term;

    // spawn は非同期なので、解除が先に走っても PTY を取り残さないよう Promise ごと持つ
    const idPromise = spawn(term.cols, term.rows, (data) => term.write(data));
    idPromise.then(onSpawn);

    const input = term.onData((data) => {
      idPromise.then((id) => ptyWrite(id, data));
    });
    const resize = term.onResize(({ cols, rows }) => {
      idPromise.then((id) => ptyResize(id, cols, rows));
    });
    const title = term.onTitleChange((t) => onTitle?.(t));
    // クリックでフォーカスが移ったときも、ショートカットの対象をこのターミナルにする
    const handleFocus = () => onFocus?.();
    el.addEventListener("focusin", handleFocus);
    // onSelectionChange はドラッグ中の mousemove でも発火し、WebKit はユーザー操作の外からのクリップボード書き込みを拒むため mouseup で拾う
    const handleMouseUp = () => {
      if (copyOnSelect && term.hasSelection()) navigator.clipboard.writeText(term.getSelection());
    };
    el.addEventListener("mouseup", handleMouseUp);
    // focusin は Cmd+数字で切り替えただけでも来る。term.onScroll は出力で画面が送られたときも来る。
    // onData は xterm が問い合わせに自動で返す応答でも来る。どれも人が触った合図にならないので、DOM の操作だけを拾う。
    // xterm がキーやホイールのイベントを止めるため、キャプチャで先に受け取る
    const handleTouch = () => {
      if (onTouch) idPromise.then(onTouch);
    };
    const touchEvents = ["keydown", "mousedown", "wheel"] as const;
    for (const type of touchEvents) el.addEventListener(type, handleTouch, { capture: true, passive: true });
    // コールバック内で同期的に fit するとサイズ変更が同じフレームで連鎖し、"ResizeObserver loop" エラーになる
    const observer = new ResizeObserver(() => requestAnimationFrame(() => fit.fit()));
    observer.observe(el);

    return () => {
      observer.disconnect();
      el.removeEventListener("focusin", handleFocus);
      el.removeEventListener("mouseup", handleMouseUp);
      for (const type of touchEvents) el.removeEventListener(type, handleTouch, { capture: true });
      input.dispose();
      resize.dispose();
      title.dispose();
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
