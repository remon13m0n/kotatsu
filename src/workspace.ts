// テストを Node でそのまま動かすため、値を読む import には拡張子を付ける
import { AGENTS, type Agent, type AgentSession, type Project } from "./types.ts";

export type SavedSession = { dir: string; agent: Agent; persona: boolean; sessionId?: string };
export type Workspace = { projects: Project[]; sessions: SavedSession[] };

const EMPTY: Workspace = { projects: [], sessions: [] };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function toProject(v: unknown): Project | undefined {
  if (!isRecord(v) || typeof v.dir !== "string" || typeof v.name !== "string" || typeof v.color !== "number") return;
  return { dir: v.dir, name: v.name, color: v.color };
}

function toSession(v: unknown): SavedSession | undefined {
  if (!isRecord(v) || typeof v.dir !== "string" || typeof v.persona !== "boolean") return;
  const agent = AGENTS.find((a) => a === v.agent);
  if (!agent) return;
  const session: SavedSession = { dir: v.dir, agent, persona: v.persona };
  if (typeof v.sessionId === "string") session.sessionId = v.sessionId;
  return session;
}

// 版をまたいで形が変わった保存内容でも起動できるよう、読めないものは捨てる
export function parseWorkspace(text: string | null): Workspace {
  if (!text) return EMPTY;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return EMPTY;
  }
  if (!isRecord(data) || !Array.isArray(data.projects) || !Array.isArray(data.sessions)) return EMPTY;
  const projects = data.projects.map(toProject).filter((p) => p !== undefined);
  const dirs = new Set(projects.map((p) => p.dir));
  const sessions = data.sessions.map(toSession).filter((s): s is SavedSession => s !== undefined && dirs.has(s.dir));
  return { projects, sessions };
}

/** to は動かす前の一覧での隙間の位置（0 が先頭の前、list.length が末尾の後ろ） */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const item = next.splice(from, 1);
  next.splice(to > from ? to - 1 : to, 0, ...item);
  return next;
}

export function restoreSessions(saved: SavedSession[]): AgentSession[] {
  const sessions: AgentSession[] = [];
  for (const { dir, agent, persona, sessionId } of saved) {
    const n = sessions.filter((s) => s.dir === dir && s.agent === agent).length + 1;
    sessions.push({ key: sessions.length, dir, n, agent, persona, resume: sessionId });
  }
  return sessions;
}

