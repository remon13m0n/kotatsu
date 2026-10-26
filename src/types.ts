export type PtyId = number;

export type CharacterStatus =
  | { kind: "idle" }
  | { kind: "thinking"; since: number }
  | { kind: "talking" }
  | { kind: "working"; tool: string; input: string }
  | { kind: "waiting" }
  | { kind: "done"; line: string }
  | { kind: "dead"; exitCode: number };

export type StatusEvent = { id: PtyId; status: CharacterStatus };

export type Project = { dir: string; name: string; color: number };
