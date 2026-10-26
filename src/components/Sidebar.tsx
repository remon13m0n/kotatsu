import { useEffect, useState } from "react";
import type { CharacterStatus } from "../types";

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

export function Sidebar({ status }: { status: CharacterStatus }) {
  const now = useNow(status.kind === "thinking");

  return (
    <aside className="sidebar" aria-label="サイドバー">
      <h2 className="sidebar-heading">PROJECTS</h2>
      <div className="character" data-kind={status.kind}>
        <span className="character-name">mio</span>
        <span className="character-status">{label(status, now)}</span>
      </div>
    </aside>
  );
}
