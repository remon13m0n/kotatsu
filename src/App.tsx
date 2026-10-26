import { useEffect, useState } from "react";
import { Sidebar } from "./components/Sidebar";
import { Terminal } from "./components/Terminal";
import { onStatus, ptySpawnClaude } from "./ipc";
import type { CharacterStatus, PtyId } from "./types";
import "./App.css";

const IDLE: CharacterStatus = { kind: "idle" };

function App() {
  const [claudeId, setClaudeId] = useState<PtyId>();
  const [statuses, setStatuses] = useState<Record<PtyId, CharacterStatus>>({});

  useEffect(() => {
    const unlisten = onStatus(({ id, status }) =>
      setStatuses((prev) => ({ ...prev, [id]: status })),
    );
    return () => {
      unlisten.then((stop) => stop());
    };
  }, []);

  const status = (claudeId !== undefined && statuses[claudeId]) || IDLE;

  return (
    <div className="app">
      <Sidebar status={status} />
      <main className="main">
        <Terminal spawn={ptySpawnClaude} onSpawn={setClaudeId} />
      </main>
    </div>
  );
}

export default App;
