import { ptySpawn } from "../ipc";
import type { Project, Session } from "../types";
import { Terminal } from "./Terminal";

type Props = {
  project?: Project;
  shells: Session[];
  activeShell: Record<string, number>;
  titles: Record<number, string>;
  open: boolean;
  focused: boolean;
  onSelect: (key: number) => void;
  onAdd: (dir: string) => void;
  onToggle: () => void;
  onTitle: (key: number, title: string) => void;
  onFocus: () => void;
};

export function ShellPanel({
  project,
  shells,
  activeShell,
  titles,
  open,
  focused,
  onSelect,
  onAdd,
  onToggle,
  onTitle,
  onFocus,
}: Props) {
  const mine = shells.filter((s) => s.dir === project?.dir);
  const current = project ? activeShell[project.dir] : undefined;

  return (
    <section className="panel" data-open={open} data-empty={mine.length === 0} data-color={project?.color} aria-label="自分のターミナル">
      <div className="panel-bar">
        {project && <span className="panel-project">{project.name}</span>}
        {open ? (
          <>
            {mine.map((s) => (
              <button
                key={s.key}
                type="button"
                className="panel-tab"
                aria-current={s.key === current}
                onClick={() => onSelect(s.key)}
              >
                {titles[s.key] || `zsh ${s.n}`}
              </button>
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
      <div className="panel-body">
        {shells.map((s) => (
          <Terminal
            key={s.key}
            spawn={ptySpawn(s.dir)}
            onTitle={(t) => onTitle(s.key, t)}
            onFocus={onFocus}
            active={open && s.key === activeShell[s.dir] && s.dir === project?.dir}
            focused={focused && s.key === current}
            copyOnSelect
          />
        ))}
      </div>
    </section>
  );
}
