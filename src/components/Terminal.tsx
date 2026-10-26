import { useEffect, useRef } from "react";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { ptyKill, ptyResize, ptySpawn, ptyWrite } from "../ipc";

export function Terminal() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const term = new XTerm({
      scrollback: 5000,
      fontFamily: "Menlo, monospace",
      fontSize: 13,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(el);
    fit.fit();

    // spawn は非同期なので、解除が先に走っても PTY を取り残さないよう Promise ごと持つ
    const idPromise = ptySpawn(term.cols, term.rows, (data) => term.write(data));

    const input = term.onData((data) => {
      idPromise.then((id) => ptyWrite(id, data));
    });
    const resize = term.onResize(({ cols, rows }) => {
      idPromise.then((id) => ptyResize(id, cols, rows));
    });
    // コールバック内で同期的に fit するとサイズ変更が同じフレームで連鎖し、"ResizeObserver loop" エラーになる
    const observer = new ResizeObserver(() => requestAnimationFrame(() => fit.fit()));
    observer.observe(el);

    return () => {
      observer.disconnect();
      input.dispose();
      resize.dispose();
      term.dispose();
      idPromise.then(ptyKill);
    };
  }, []);

  return <div ref={ref} className="terminal" />;
}
