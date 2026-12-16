export type PtyId = number;

export type CharacterStatus =
  | { kind: "idle" }
  | { kind: "thinking"; since: number }
  | { kind: "talking" }
  | { kind: "working"; tool: string; input: string }
  | { kind: "waiting" }
  | { kind: "done"; line: string }
  | { kind: "dead"; exitCode: number };

export type StatusEvent = { id: PtyId; status: CharacterStatus; sessionId?: string };

// dir は開いたプロジェクトのフォルダで、Markdown の画像の相対パスもここから解決する。画像のときは text に data: URL が入る
export type FileView = {
  title: string;
  diff: boolean;
  dir: string;
  reveal?: () => Promise<void>;
  imageRoot?: string | Promise<string>;
  text?: string;
  error?: string;
  // 開いている間に読み直す方法。中身が変わらないものは持たない
  reload?: () => Promise<string>;
  // 同じパスの差分と中身を行き来する。行き先のないもの（コミット・画像・修飾キー+クリックで開いたもの）は持たない
  toggle?: () => void;
};

export type ExplainerUpdate = { id: PtyId; html: string; done: boolean };

export type Project = { dir: string; name: string; color: number };

// PtyId は spawn が終わるまで決まらないため、描画用の key は別に持つ
export type Session = { key: number; dir: string; n: number };

export const AGENTS = ["claude", "codex", "opencode"] as const;
export type Agent = (typeof AGENTS)[number];

// resume は前回の起動で使っていた CLI のセッション ID で、開くときに続きから始めるのに使う
export type AgentSession = Session & { agent: Agent; persona: boolean; resume?: string };
