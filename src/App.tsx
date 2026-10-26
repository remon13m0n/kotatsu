import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Sidebar, type ProjectView } from "./components/Sidebar";
import { Terminal } from "./components/Terminal";
import { onStatus, ptySpawnClaude } from "./ipc";
import type { CharacterStatus, Project, PtyId } from "./types";
import "./App.css";

const IDLE: CharacterStatus = { kind: "idle" };
const GROUP_COLORS = 4;

function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selected, setSelected] = useState<string>();
  const [claudeIds, setClaudeIds] = useState<Record<string, PtyId>>({});
  const [statuses, setStatuses] = useState<Record<PtyId, CharacterStatus>>({});
  // 選択中に見た状態を覚えておき、それと違う done が来たら未読にする
  const [seen, setSeen] = useState<Record<PtyId, CharacterStatus>>({});

  useEffect(() => {
    const unlisten = onStatus(({ id, status }) =>
      setStatuses((prev) => ({ ...prev, [id]: status })),
    );
    return () => {
      unlisten.then((stop) => stop());
    };
  }, []);

  const selectedId = selected === undefined ? undefined : claudeIds[selected];
  const selectedStatus = selectedId === undefined ? undefined : statuses[selectedId];
  useEffect(() => {
    if (selectedId !== undefined && selectedStatus) {
      setSeen((prev) => ({ ...prev, [selectedId]: selectedStatus }));
    }
  }, [selectedId, selectedStatus]);

  async function openProject() {
    const dir = await open({ directory: true });
    if (!dir) return;
    if (!projects.some((p) => p.dir === dir)) {
      const name = dir.split("/").filter(Boolean).pop() ?? dir;
      setProjects((prev) => [...prev, { dir, name, color: prev.length % GROUP_COLORS }]);
    }
    setSelected(dir);
  }

  const views: ProjectView[] = projects.map((p) => {
    const id = claudeIds[p.dir];
    const status = (id !== undefined && statuses[id]) || IDLE;
    const unread = p.dir !== selected && status.kind === "done" && seen[id] !== status;
    return { ...p, status, unread };
  });

  return (
    <div className="app">
      <Sidebar projects={views} selected={selected} onSelect={setSelected} onOpen={openProject} />
      <main className="main">
        {projects.length === 0 && <p className="empty">「+ プロジェクトを開く」でフォルダを選ぶと、mio が来ます。</p>}
        {projects.map((p) => (
          <Terminal
            key={p.dir}
            spawn={ptySpawnClaude(p.dir)}
            onSpawn={(id) => setClaudeIds((prev) => ({ ...prev, [p.dir]: id }))}
            active={p.dir === selected}
          />
        ))}
      </main>
    </div>
  );
}

export default App;
