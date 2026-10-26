import { useEffect, useState } from "react";
import type { CharacterStatus, Project } from "../types";

export type ProjectView = Project & { status: CharacterStatus; unread: boolean };

type Props = {
  projects: ProjectView[];
  selected?: string;
  onSelect: (dir: string) => void;
  onOpen: () => void;
};

function label(status: CharacterStatus, now: number): string {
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

export function Sidebar({ projects, selected, onSelect, onOpen }: Props) {
  const now = useNow(projects.some((p) => p.status.kind === "thinking"));
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());

  const toggle = (dir: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(dir)) next.add(dir);
      return next;
    });

  return (
    <aside className="sidebar" aria-label="サイドバー">
      <h2 className="sidebar-heading">PROJECTS</h2>
      <ul className="groups">
        {projects.map((p) => {
          const open = !collapsed.has(p.dir);
          return (
            <li key={p.dir} className="group" data-color={p.color}>
              <button
                type="button"
                className="group-header"
                aria-expanded={open}
                title={p.dir}
                onClick={() => toggle(p.dir)}
              >
                <span className="group-name">{p.name}</span>
                <span aria-hidden="true">{open ? "▾" : "▸"}</span>
              </button>
              {open && (
                <button
                  type="button"
                  className="character"
                  data-kind={p.status.kind}
                  aria-current={p.dir === selected}
                  onClick={() => onSelect(p.dir)}
                >
                  <span className="character-head">
                    <span className="character-name">mio</span>
                    {p.unread && <span className="badge">完了</span>}
                  </span>
                  <span className="character-status">{label(p.status, now)}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <button type="button" className="open-project" onClick={onOpen}>
        + プロジェクトを開く
      </button>
    </aside>
  );
}
