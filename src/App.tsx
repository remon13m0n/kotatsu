import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Portrait } from "./components/Portrait";
import { ShellPanel } from "./components/ShellPanel";
import { Sidebar, type GroupView } from "./components/Sidebar";
import { isPanelToggle, Terminal } from "./components/Terminal";
import { onStatus, ptySpawnClaude } from "./ipc";
import type { CharacterStatus, Project, PtyId, Session } from "./types";
import "./App.css";

const IDLE: CharacterStatus = { kind: "idle" };
const GROUP_COLORS = 4;

let nextKey = 0;

// claude はタイトルの先頭に状態の記号（✳ ◐ ◑）を付け、作業を始めるまでは "Claude Code" のまま送ってくる
function sessionLabel(session: Session, title: string | undefined): string {
  const text = title?.replace(/^\S+\s+/, "").trim();
  return text && text !== "Claude Code" ? text : `claude ${session.n}`;
}

function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [selected, setSelected] = useState<number>();
  const [claudeIds, setClaudeIds] = useState<Record<number, PtyId>>({});
  const [titles, setTitles] = useState<Record<number, string>>({});
  const [statuses, setStatuses] = useState<Record<PtyId, CharacterStatus>>({});
  const [lastLines, setLastLines] = useState<Record<PtyId, string>>({});
  // 選択中に見た状態を覚えておき、それと違う done が来たら未読にする
  const [seen, setSeen] = useState<Record<PtyId, CharacterStatus>>({});

  const [shells, setShells] = useState<Session[]>([]);
  const [activeShell, setActiveShell] = useState<Record<string, number>>({});
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelFocused, setPanelFocused] = useState(false);

  useEffect(() => {
    const unlisten = onStatus(({ id, status }) => {
      setStatuses((prev) => ({ ...prev, [id]: status }));
      if (status.kind === "done") setLastLines((prev) => ({ ...prev, [id]: status.line }));
    });
    return () => {
      unlisten.then((stop) => stop());
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isPanelToggle(e)) return;
      e.preventDefault();
      togglePanel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const selectedSession = sessions.find((s) => s.key === selected);
  const selectedProject = projects.find((p) => p.dir === selectedSession?.dir);
  const selectedId = selected === undefined ? undefined : claudeIds[selected];
  const selectedStatus = selectedId === undefined ? undefined : statuses[selectedId];
  useEffect(() => {
    if (selectedId !== undefined && selectedStatus) {
      setSeen((prev) => ({ ...prev, [selectedId]: selectedStatus }));
    }
  }, [selectedId, selectedStatus]);

  function togglePanel() {
    setPanelOpen(!panelOpen);
    setPanelFocused(!panelOpen);
  }

  function selectSession(key: number) {
    setSelected(key);
    setPanelFocused(false);
  }

  function addSession(dir: string) {
    const key = nextKey++;
    const n = sessions.filter((s) => s.dir === dir).length + 1;
    setSessions((prev) => [...prev, { key, dir, n }]);
    selectSession(key);
  }

  function addShell(dir: string) {
    const key = nextKey++;
    const n = shells.filter((s) => s.dir === dir).length + 1;
    setShells((prev) => [...prev, { key, dir, n }]);
    setActiveShell((prev) => ({ ...prev, [dir]: key }));
  }

  function selectShell(key: number) {
    const shell = shells.find((s) => s.key === key);
    if (!shell) return;
    setActiveShell((prev) => ({ ...prev, [shell.dir]: key }));
    setPanelFocused(true);
  }

  async function openProject() {
    const dir = await open({ directory: true });
    if (!dir) return;
    const existing = sessions.find((s) => s.dir === dir);
    if (existing) {
      selectSession(existing.key);
      return;
    }
    const name = dir.split("/").filter(Boolean).pop() ?? dir;
    setProjects((prev) => [...prev, { dir, name, color: prev.length % GROUP_COLORS }]);
    addSession(dir);
    addShell(dir);
  }

  const groups: GroupView[] = projects.map((p) => ({
    ...p,
    sessions: sessions
      .filter((s) => s.dir === p.dir)
      .map((s) => {
        const id = claudeIds[s.key];
        const status = (id !== undefined && statuses[id]) || IDLE;
        const unread = s.key !== selected && status.kind === "done" && seen[id] !== status;
        return { key: s.key, label: sessionLabel(s, titles[s.key]), status, unread };
      }),
  }));

  return (
    <div className="app">
      <Sidebar
        groups={groups}
        selected={selected}
        onSelect={selectSession}
        onAdd={addSession}
        onOpen={openProject}
      >
        {selectedProject && (
          <Portrait
            status={selectedStatus ?? IDLE}
            project={selectedProject.name}
            line={selectedId === undefined ? undefined : lastLines[selectedId]}
          />
        )}
      </Sidebar>
      <main className="main">
        <div className="claude-area">
          {projects.length === 0 && (
            <p className="empty">「+ プロジェクトを開く」でフォルダを選ぶと、mio が来ます。</p>
          )}
          {sessions.map((s) => (
            <Terminal
              key={s.key}
              spawn={ptySpawnClaude(s.dir)}
              onSpawn={(id) => setClaudeIds((prev) => ({ ...prev, [s.key]: id }))}
              onTitle={(t) => setTitles((prev) => ({ ...prev, [s.key]: t }))}
              active={s.key === selected}
              focused={s.key === selected && !panelFocused}
            />
          ))}
        </div>
        {projects.length > 0 && (
          <ShellPanel
            project={selectedProject}
            shells={shells}
            activeShell={activeShell}
            titles={titles}
            open={panelOpen}
            focused={panelFocused}
            onSelect={selectShell}
            onAdd={addShell}
            onToggle={togglePanel}
            onTitle={(key, t) => setTitles((prev) => ({ ...prev, [key]: t }))}
          />
        )}
      </main>
    </div>
  );
}

export default App;
