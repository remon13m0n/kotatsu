import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { CHARACTER } from "./character";
import type { ExplainerEvent, ExplainerUpdate, PtyId, StatusEvent } from "./types";

export type PtySpawner = (
  cols: number,
  rows: number,
  onData: (data: Uint8Array) => void,
) => Promise<PtyId>;

function spawner(
  command: "pty_spawn" | "pty_spawn_claude",
  args: Record<string, string | null> = {},
): PtySpawner {
  return (cols, rows, onData) => {
    const channel = new Channel<ArrayBuffer>();
    channel.onmessage = (buf) => onData(new Uint8Array(buf));
    return invoke<PtyId>(command, { ...args, cols, rows, onData: channel });
  };
}

export const ptySpawn = (dir: string) => spawner("pty_spawn", { dir });
export const ptySpawnClaude = (dir: string, persona: boolean) =>
  spawner("pty_spawn_claude", { dir, character: persona ? CHARACTER : null });

export const ptyWrite = (id: PtyId, data: string) =>
  invoke<void>("pty_write", { id, data });

export const ptyResize = (id: PtyId, cols: number, rows: number) =>
  invoke<void>("pty_resize", { id, cols, rows });

export const ptyKill = (id: PtyId) => invoke<void>("pty_kill", { id });

export const onStatus = (handler: (event: StatusEvent) => void) =>
  listen<StatusEvent>("status", (e) => handler(e.payload));

export const onExplainer = (handler: (event: ExplainerEvent) => void) =>
  listen<ExplainerEvent>("explainer", (e) => handler(e.payload));

export const onExplainerUpdate = (handler: (event: ExplainerUpdate) => void) =>
  listen<ExplainerUpdate>("explainer-update", (e) => handler(e.payload));

export const readExplainer = (path: string) => invoke<string>("read_explainer", { path });
export const setAutoZukai = (on: boolean) => invoke<void>("set_auto_zukai", { on });
export const zukaiLastReply = (id: PtyId) => invoke<void>("zukai_last_reply", { id });

export const gitStatus = (dir: string) => invoke<string>("git_status", { dir });
export const gitNumstat = (dir: string) => invoke<string>("git_numstat", { dir });
export const gitLog = (dir: string) => invoke<string>("git_log", { dir });
export const gitStage = (dir: string, paths: string[], staged: boolean) =>
  invoke<void>("git_stage", { dir, paths, staged });
export const gitCommit = (dir: string, message: string) => invoke<void>("git_commit", { dir, message });

export const existingPaths = (dir: string, specs: string[]) => invoke<boolean[]>("existing_paths", { dir, specs });
export const openInZed = (dir: string, spec: string) => invoke<void>("open_in_zed", { dir, spec });
export const zedDiff = (dir: string, path: string) => invoke<void>("zed_diff", { dir, path });
