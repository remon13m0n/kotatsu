import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ptySpawn } from "../ipc";
import type { Project, Session } from "../types";
import { Terminal, type OpenFile } from "./Terminal";

const MIN_HEIGHT = 80;
// claude 側が潰れて読めなくならないよう、上にこれだけは残す
const CLAUDE_MIN_HEIGHT = 160;

function clampHeight(h: number): number {
  return Math.min(Math.max(h, MIN_HEIGHT), window.innerHeight - CLAUDE_MIN_HEIGHT);
}

type Props = {
  project?: Project;
  shells: Session[];
  activeShell: Record<string, number>;
  titles: Record<number, string>;
  open: boolean;
  focused: boolean;
  onSelect: (key: number) => void;
  onClose: (key: number) => void;
  onAdd: (dir: string) => void;
  onToggle: () => void;
  onTitle: (key: number, title: string) => void;
  onFocus: () => void;
  onOpenFile: OpenFile;
};

export function ShellPanel({
  project,
  shells,
  activeShell,
  titles,
  open,
  focused,
  onSelect,
  onClose,
  onAdd,
  onToggle,
  onTitle,
  onFocus,
  onOpenFile,
}: Props) {
  const mine = shells.filter((s) => s.dir === project?.dir);
  const current = project ? activeShell[project.dir] : undefined;
  const [height, setHeight] = useState(220);
  const drag = useRef<{ y: number; height: number }>(null);

  // pointer capture を取らないと、ドラッグ中にカーソルが xterm に入ったとき文字選択が始まってしまう。
  // 終わりを pointerup で見ると、Cmd+Tab などで capture が外れたときにドラッグ中のまま残り、触れただけで高さが変わる
  function startResize(e: PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, height };
  }

  function resize(e: PointerEvent<HTMLDivElement>) {
    if (drag.current) setHeight(clampHeight(drag.current.height + drag.current.y - e.clientY));
  }

  function resizeByKey(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.key === "ArrowUp" ? 20 : e.key === "ArrowDown" ? -20 : 0;
    if (step === 0) return;
    e.preventDefault();
    setHeight((h) => clampHeight(h + step));
  }

  return (
    <section className="panel" data-open={open} data-empty={mine.length === 0} data-color={project?.color} aria-label="自分のターミナル">
      <div
        className="panel-resize"
        role="separator"
        aria-orientation="horizontal"
        aria-label="パネルの高さを変える"
        aria-valuenow={height}
        tabIndex={0}
        onPointerDown={startResize}
        onPointerMove={resize}
        onLostPointerCapture={() => (drag.current = null)}
        onKeyDown={resizeByKey}
      />
      <div className="panel-bar">
        {project && <span className="panel-project">{project.name}</span>}
        {open ? (
          <>
            {mine.map((s) => (
              <div className="panel-tab-group" data-current={s.key === current} key={s.key}>
                <button
                  type="button"
                  className="panel-tab"
                  aria-current={s.key === current}
                  onClick={() => onSelect(s.key)}
                >
                  {titles[s.key] || `zsh ${s.n}`}
                </button>
                <button
                  type="button"
                  className="panel-tab-close"
                  aria-label={`${titles[s.key] || `zsh ${s.n}`} を閉じる`}
                  title="ターミナルを閉じる"
                  onClick={() => onClose(s.key)}
                >
                  ×
                </button>
              </div>
            ))}
            {project && (
              <button
                type="button"
                className="panel-icon"
                aria-label="ターミナルを追加"
                onClick={() => onAdd(project.dir)}
              >
                +
              </button>
            )}
          </>
        ) : (
          <span className="panel-summary">の自分のターミナル（{mine.length}）</span>
        )}
        <button
          type="button"
          className="panel-icon panel-toggle"
          aria-label={open ? "パネルを閉じる（Ctrl+`）" : "パネルを開く（Ctrl+`）"}
          aria-expanded={open}
          onClick={onToggle}
        >
          {open ? "▾" : "▴"}
        </button>
      </div>
      {/* 閉じても高さを 0 にしない。0 にすると FitAddon が PTY を 1 行に縮め、シェルの画面が崩れる */}
      <div className="panel-body" style={{ height }}>
        {shells.map((s) => (
          <Terminal
            key={s.key}
            dir={s.dir}
            spawn={ptySpawn(s.dir)}
            onTitle={(t) => onTitle(s.key, t)}
            onFocus={onFocus}
            active={open && s.key === activeShell[s.dir] && s.dir === project?.dir}
            focused={focused && s.key === current}
            copyOnSelect
            onOpenFile={onOpenFile}
          />
        ))}
      </div>
    </section>
  );
}
