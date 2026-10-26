import { useEffect, useRef } from "react";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { ptyKill, ptyResize, ptyWrite, type PtySpawner } from "../ipc";
import type { PtyId } from "../types";

// JIS 配列では ` が Shift+@ なので、code ではなく key でも判定する
export const isPanelToggle = (e: KeyboardEvent) =>
  e.ctrlKey && (e.code === "Backquote" || e.key === "`");

type Props = {
  spawn: PtySpawner;
  onSpawn?: (id: PtyId) => void;
  onTitle?: (title: string) => void;
  active: boolean;
  focused: boolean;
};

export function Terminal({ spawn, onSpawn, onTitle, active, focused }: Props) {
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
    // xterm は Ctrl+` を NUL として送り、イベントも止めてしまうため、パネルの開閉キーだけはアプリに渡す
    term.attachCustomKeyEventHandler((e) => !isPanelToggle(e));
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
    // コールバック内で同期的に fit するとサイズ変更が同じフレームで連鎖し、"ResizeObserver loop" エラーになる
    const observer = new ResizeObserver(() => requestAnimationFrame(() => fit.fit()));
    observer.observe(el);

    return () => {
      observer.disconnect();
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
