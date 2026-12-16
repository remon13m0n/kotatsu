import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { CHARACTER } from "./character";
import { imageType } from "./files";
import type { Agent, ExplainerUpdate, PtyId, StatusEvent } from "./types";

export type PtySpawner = (
  cols: number,
  rows: number,
  onData: (data: Uint8Array) => void,
) => Promise<PtyId>;

function spawner(
  command: "pty_spawn" | "pty_spawn_agent",
  args: Record<string, string | null> = {},
): PtySpawner {
  return (cols, rows, onData) => {
    const channel = new Channel<ArrayBuffer>();
    channel.onmessage = (buf) => onData(new Uint8Array(buf));
    return invoke<PtyId>(command, { ...args, cols, rows, onData: channel });
  };
}

export const ptySpawn = (dir: string) => spawner("pty_spawn", { dir });
export const ptySpawnAgent = (dir: string, agent: Agent, persona: boolean, resume?: string) =>
  spawner("pty_spawn_agent", { dir, agent, character: persona ? CHARACTER : null, resume: resume ?? null });

export const installedAgents = () => invoke<Agent[]>("installed_agents");

export const checkUpdate = () => invoke<void>("check_update");

export const loadWorkspace = () => invoke<string | null>("load_workspace");
export const saveWorkspace = (json: string) => invoke<void>("save_workspace", { json });

export const ptyWrite = (id: PtyId, data: string) =>
  invoke<void>("pty_write", { id, data });

export const ptyResize = (id: PtyId, cols: number, rows: number) =>
  invoke<void>("pty_resize", { id, cols, rows });

export const ptyKill = (id: PtyId) => invoke<void>("pty_kill", { id });

export const onStatus = (handler: (event: StatusEvent) => void) =>
  listen<StatusEvent>("status", (e) => handler(e.payload));

export const onExplainerUpdate = (handler: (event: ExplainerUpdate) => void) =>
  listen<ExplainerUpdate>("explainer-update", (e) => handler(e.payload));

export const setAutoZukai = (on: boolean) => invoke<void>("set_auto_zukai", { on });
export const zukaiLastReply = (id: PtyId) => invoke<void>("zukai_last_reply", { id });

export const gitStatus = (dir: string) => invoke<string>("git_status", { dir });
export const gitNumstat = (dir: string) => invoke<string>("git_numstat", { dir });
export const listDirectory = (dir: string, path: string) => invoke<string>("list_directory", { dir, path });
export const gitFiles = (dir: string) => invoke<string>("git_files", { dir });
export const gitShow = (dir: string, rev: string) => invoke<string>("git_show", { dir, rev });
export const gitLog = (dir: string) => invoke<string>("git_log", { dir });
export const gitToplevel = (dir: string) => invoke<string>("git_toplevel", { dir });
export const gitFullHash = (dir: string, hash: string) => invoke<string>("git_full_hash", { dir, hash });
export const gitWorktrees = (dir: string) => invoke<string>("git_worktrees", { dir });
export const gitStage = (dir: string, paths: string[], staged: boolean) =>
  invoke<void>("git_stage", { dir, paths, staged });
export const gitCommit = (dir: string, message: string) => invoke<void>("git_commit", { dir, message });

export const existingPaths = (dir: string, specs: string[]) => invoke<boolean[]>("existing_paths", { dir, specs });
export const readText = (dir: string, spec: string) => invoke<string>("read_text", { dir, spec });
export const readProjectFile = (dir: string, path: string) => invoke<string>("read_project_file", { dir, path });
// 画面の CSP は画像を data: でしか通さないので、読んだバイト列を data: URL にする
const toDataUrl = (path: string) => (buf: ArrayBuffer) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([buf], { type: imageType(path) }));
  });
export const readProjectImage = (dir: string, path: string) =>
  invoke<ArrayBuffer>("read_project_image", { dir, path }).then(toDataUrl(path));
export const readImageAt = (dir: string, spec: string) =>
  invoke<ArrayBuffer>("read_image_at", { dir, spec }).then(toDataUrl(spec));
export const gitDiff = (dir: string, path: string, repoRelative: boolean) =>
  invoke<string>("git_diff", { dir, path, repoRelative });
export const copyText = (text: string) => invoke<void>("copy_text", { text });
