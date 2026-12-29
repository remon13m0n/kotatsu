import { useEffect, useState, type ReactNode } from "react";
import { LogicalPosition } from "@tauri-apps/api/dpi";
import { CheckMenuItem, Menu } from "@tauri-apps/api/menu";
import type { Agent, CharacterStatus, Project } from "../types";
import { PLATFORM, shortcutLabelsFor } from "../shortcuts";
import { SessionPortrait, type PortraitStyle } from "./Portrait";
import { usePaneWidth } from "./usePaneWidth";
import { useReorder } from "./useReorder";

export type SessionView = {
  key: number;
  label: string;
  status: CharacterStatus;
  unread: boolean;
  agent: Agent;
};
export type GroupView = Project & { sessions: SessionView[] };
export type SidebarTab = "projects" | "git" | "files";
const SHORTCUT_LABELS = shortcutLabelsFor(PLATFORM);

type Props = {
  groups: GroupView[];
  selected?: number;
  onSelect: (key: number) => void;
  onAdd: (dir: string, agent?: Agent) => void;
  onOpen: () => void;
  onClose: (dir: string) => void;
  onCloseSession: (key: number) => void;
  /** dir が null ならワークスペースを、そうでなければそのワークスペースの中のセッションを並べ替える */
  onReorder: (dir: string | null, from: number, to: number) => void;
  agent: Agent;
  agents: readonly Agent[];
  portraitStyle: PortraitStyle;
  tab: SidebarTab;
  onTab: (tab: SidebarTab) => void;
  changes?: number;
  git: ReactNode;
  files: ReactNode;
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
  onCloseSession,
  onReorder,
  agent,
  agents,
  portraitStyle,
  tab,
  onTab,
  changes,
  git,
  files,
  children,
}: Props) {
  const { width, resizing, handlers } = usePaneWidth("right");
  const reorder = useReorder(onReorder);
  const now = useNow(groups.some((g) => g.sessions.some((s) => s.status.kind === "thinking")));
  const unread = groups.reduce((n, g) => n + g.sessions.filter((s) => s.unread).length, 0);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  // 1 つしか入っていない人には、選べないメニューも全部同じタグも要らない
  const choosable = agents.length > 1;

  const chooseAgent = (dir: string) =>
    Promise.all(agents.map((a) => CheckMenuItem.new({ text: a, checked: a === agent, action: () => onAdd(dir, a) })))
      .then((items) => Menu.new({ items }))
      .then((m) => m.popup())
      .catch((err: unknown) => console.error("メニューを開けませんでした", err));

  const toggle = (dir: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(dir)) next.add(dir);
      return next;
    });

  return (
    <aside className="sidebar" aria-label="サイドバー" style={{ width }} data-resizing={resizing || reorder.dragging}>
      <div className="sidebar-scroll">
        <div role="tablist" aria-label="サイドバーの表示" className="sidebar-tabs">
          <button
            type="button"
            role="tab"
            className="sidebar-tab"
            aria-selected={tab === "projects"}
            aria-label={unread ? `ワークスペース（完了 ${unread} 件）` : "ワークスペース"}
            title={`ワークスペース（${SHORTCUT_LABELS.sidebarProjects}）`}
            onClick={() => onTab("projects")}
          >
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
              <path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" />
              <path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" />
            </svg>
            {!!unread && (
              <span className="tab-count unread" aria-hidden="true">
                {unread}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            className="sidebar-tab"
            aria-selected={tab === "files"}
            aria-label="ファイル"
            title={`ファイル（${SHORTCUT_LABELS.sidebarFiles}）`}
            onClick={() => onTab("files")}
          >
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            </svg>
          </button>
          <button
            type="button"
            role="tab"
            className="sidebar-tab"
            aria-selected={tab === "git"}
            aria-label={changes ? `Git（変更 ${changes} 件）` : "Git"}
            title={`Git（${SHORTCUT_LABELS.sidebarGit}）`}
            onClick={() => onTab("git")}
          >
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="6" cy="6" r="2.5" />
              <circle cx="6" cy="18" r="2.5" />
              <circle cx="18" cy="8" r="2.5" />
              <path d="M6 8.5v7" />
              <path d="M18 10.5c0 4-6 3-11 6" />
            </svg>
            {!!changes && (
              <span className="tab-count" aria-hidden="true">
                {changes}
              </span>
            )}
          </button>
        </div>
        {tab === "git" ? (
          git
        ) : tab === "files" ? (
          files
        ) : (
          <>
            <h2 className="sidebar-heading">WORKSPACES</h2>
            <ul className="groups">
              {groups.map((g, i) => {
                const open = !collapsed.has(g.dir);
                return (
                  <li key={g.dir} className="group" data-color={g.color} data-reorder data-drop={reorder.dropMark(null, i, groups.length)}>
                    <div className="group-header">
                      <button
                        type="button"
                        className="group-toggle"
                        aria-expanded={open}
                        title={g.dir}
                        onClick={() => toggle(g.dir)}
                        {...reorder.handlers(null)}
                      >
                        <span className="group-name">{g.name}</span>
                        <span aria-hidden="true">{open ? "▾" : "▸"}</span>
                      </button>
                      <button
                        type="button"
                        className="group-close"
                        aria-label={`${g.name} を閉じる`}
                        title="ワークスペースを閉じる"
                        onClick={() => onClose(g.dir)}
                      >
                        ×
                      </button>
                    </div>
                    {open && (
                      <>
                        {g.sessions.map((s, j) => (
                          <button
                            key={s.key}
                            type="button"
                            className="session"
                            data-kind={s.status.kind}
                            aria-current={s.key === selected}
                            data-reorder
                            data-drop={reorder.dropMark(g.dir, j, g.sessions.length)}
                            onClick={() => onSelect(s.key)}
                            {...reorder.handlers(g.dir)}
                            // WebView の既定のメニューは調べる・翻訳などしか出ず、閉じる操作を足せないのでネイティブのメニューに差し替える
                            onContextMenu={(e) => {
                              e.preventDefault();
                              const position = new LogicalPosition(e.clientX, e.clientY);
                              Menu.new({ items: [{ text: `${s.agent} を閉じる`, action: () => onCloseSession(s.key) }] })
                                .then((m) => m.popup(position))
                                .catch((err: unknown) => console.error("メニューを開けませんでした", err));
                            }}
                          >
                            <span className="session-face" aria-hidden="true">
                              <SessionPortrait kind={s.status.kind} style={portraitStyle} />
                            </span>
                            <span className="session-body">
                              <span className="session-head">
                                <span className="session-label">{s.label}</span>
                                {choosable && <span className="tag">{s.agent}</span>}
                                {s.unread && <span className="badge" role="img" aria-label="完了" title="完了">✓</span>}
                              </span>
                              <span className="session-status">{statusLabel(s.status, now)}</span>
                            </span>
                          </button>
                        ))}
                        <div className="add-row">
                          <button type="button" className="add-session" onClick={() => onAdd(g.dir)}>
                            + {agent} を追加
                          </button>
                          {choosable && (
                            <button
                              type="button"
                              className="add-choose"
                              aria-label="CLI を選んで追加"
                              title="CLI を選んで追加"
                              onClick={() => chooseAgent(g.dir)}
                            >
                              ▾
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
            <button type="button" className="open-project" onClick={onOpen}>
              + ワークスペースを開く
            </button>
          </>
        )}
        {children}
      </div>
      <div
        className="pane-resize"
        role="separator"
        aria-orientation="vertical"
        aria-label="サイドバーの幅を変える"
        aria-valuenow={width}
        tabIndex={0}
        {...handlers}
      />
    </aside>
  );
}
