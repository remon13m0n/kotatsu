import { useEffect, useState, type ReactNode } from "react";
import type { CharacterStatus, Project } from "../types";
import { FACES } from "./Portrait";

export type SessionView = {
  key: number;
  label: string;
  status: CharacterStatus;
  unread: boolean;
  persona: boolean;
};
export type GroupView = Project & { sessions: SessionView[] };

type Props = {
  groups: GroupView[];
  selected?: number;
  onSelect: (key: number) => void;
  onAdd: (dir: string) => void;
  onOpen: () => void;
  onClose: (dir: string) => void;
  persona: boolean;
  onTogglePersona: () => void;
  children?: ReactNode;
};

function statusLabel(status: CharacterStatus, now: number): string {
  switch (status.kind) {
    case "idle":
      return "待機中";
    case "thinking":
      return `考え中… ${Math.max(0, Math.floor((now - status.since) / 1000))}s`;
    case "talking":
      return "話し中";
    case "working":
      return `${status.tool} ${status.input}`;
    case "waiting":
      return "許可待ち";
    case "done":
      return status.line;
    case "dead":
      return `停止 (exit ${status.exitCode})`;
  }
}

function useNow(enabled: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [enabled]);
  return now;
}

export function Sidebar({
  groups,
  selected,
  onSelect,
  onAdd,
  onOpen,
  onClose,
  persona,
  onTogglePersona,
  children,
}: Props) {
  const now = useNow(groups.some((g) => g.sessions.some((s) => s.status.kind === "thinking")));
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());

  const toggle = (dir: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(dir)) next.add(dir);
      return next;
    });

  return (
    <aside className="sidebar" aria-label="サイドバー">
      <div className="sidebar-top">
        <h2 className="sidebar-heading">PROJECTS</h2>
        <button
          type="button"
          className="persona-toggle"
          aria-pressed={persona}
          title="これから開く claude にキャラクターを付けるか"
          onClick={onTogglePersona}
        >
          キャラ {persona ? "オン" : "オフ"}
        </button>
      </div>
      <ul className="groups">
        {groups.map((g) => {
          const open = !collapsed.has(g.dir);
          return (
            <li key={g.dir} className="group" data-color={g.color}>
              <div className="group-header">
                <button
                  type="button"
                  className="group-toggle"
                  aria-expanded={open}
                  title={g.dir}
                  onClick={() => toggle(g.dir)}
                >
                  <span className="group-name">{g.name}</span>
                  <span aria-hidden="true">{open ? "▾" : "▸"}</span>
                </button>
                <button
                  type="button"
                  className="group-close"
                  aria-label={`${g.name} を閉じる`}
                  title="プロジェクトを閉じる"
                  onClick={() => onClose(g.dir)}
                >
                  ×
                </button>
              </div>
              {open && (
                <>
                  {g.sessions.map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      className="session"
                      data-kind={s.status.kind}
                      aria-current={s.key === selected}
                      onClick={() => onSelect(s.key)}
                    >
                      <span className="session-face" aria-hidden="true">
                        {FACES[s.status.kind]}
                      </span>
                      <span className="session-body">
                        <span className="session-head">
                          <span className="session-label">{s.label}</span>
                          {!s.persona && <span className="tag">キャラなし</span>}
                          {s.unread && <span className="badge" role="img" aria-label="完了" title="完了">✓</span>}
                        </span>
                        <span className="session-status">{statusLabel(s.status, now)}</span>
                      </span>
                    </button>
                  ))}
                  <button type="button" className="add-session" onClick={() => onAdd(g.dir)}>
                    + claude を追加
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <button type="button" className="open-project" onClick={onOpen}>
        + プロジェクトを開く
      </button>
      {children}
    </aside>
  );
}
