import { Channel, invoke } from "@tauri-apps/api/core";

export type PtyId = number;

export function ptySpawn(
  cols: number,
  rows: number,
  onData: (data: Uint8Array) => void,
): Promise<PtyId> {
  const channel = new Channel<ArrayBuffer>();
  channel.onmessage = (buf) => onData(new Uint8Array(buf));
  return invoke<PtyId>("pty_spawn", { cols, rows, onData: channel });
}

export const ptyWrite = (id: PtyId, data: string) =>
  invoke<void>("pty_write", { id, data });

export const ptyResize = (id: PtyId, cols: number, rows: number) =>
  invoke<void>("pty_resize", { id, cols, rows });

export const ptyKill = (id: PtyId) => invoke<void>("pty_kill", { id });
