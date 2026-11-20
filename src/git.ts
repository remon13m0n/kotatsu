export type FileChange = {
  path: string;
  // porcelain の XY。X がステージ側、Y が作業ツリー側で、未追跡は "??"
  index: string;
  worktree: string;
};

export type GitStatus = { branch?: string; files: FileChange[] };

// "## main...origin/main [ahead 1]"、"## No commits yet on main"、"## HEAD (no branch)" のいずれか
function parseBranch(header: string): string | undefined {
  const text = header.slice(3);
  const unborn = /^No commits yet on (.+)$/.exec(text);
  if (unborn) return unborn[1];
  if (text.startsWith("HEAD (no branch)")) return undefined;
  return text.split("...")[0].split(" ")[0];
}

export function parseStatus(out: string): GitStatus {
  const fields = out.split("\0");
  const status: GitStatus = { files: [] };
  for (let i = 0; i < fields.length; i++) {
    const entry = fields[i];
    if (entry.startsWith("## ")) {
      status.branch = parseBranch(entry);
      continue;
    }
    if (entry.length < 4) continue;
    const index = entry[0];
    const worktree = entry[1];
    status.files.push({ path: entry.slice(3), index, worktree });
    // -z ではリネームとコピーの元パスが次のフィールドに続くので読み飛ばす
    if (index === "R" || index === "C") i++;
  }
  return status;
}

export type LineCount = { added: number; removed: number };

export function parseNumstat(out: string): Map<string, LineCount> {
  const fields = out.split("\0");
  const counts = new Map<string, LineCount>();
  for (let i = 0; i < fields.length; i++) {
    const [added, removed, path] = fields[i].split("\t");
    if (removed === undefined) continue;
    // リネームはパスの欄が空になり、元パスと新パスが続くフィールドに入る
    const target = path === "" ? fields[(i += 2)] : path;
    // バイナリファイルは行数が "-" になるので数えない
    if (added === "-") continue;
    counts.set(target, { added: Number(added), removed: Number(removed) });
  }
  return counts;
}

export type Worktree = { path: string; branch?: string };

// bare は作業ファイルがなく、prunable はフォルダが消えていて開けないので外す
export function parseWorktrees(out: string): Worktree[] {
  const list: Worktree[] = [];
  for (const block of out.split("\0\0")) {
    const lines = block.split("\0");
    const path = lines.find((l) => l.startsWith("worktree "))?.slice("worktree ".length);
    if (!path || lines.some((l) => l === "bare" || l === "prunable" || l.startsWith("prunable "))) continue;
    const branch = lines.find((l) => l.startsWith("branch refs/heads/"))?.slice("branch refs/heads/".length);
    list.push({ path, branch });
  }
  return list;
}

// 一覧の先頭は本体だが、worktree 自体や bare 構成の中を開くと開いたフォルダとは限らないので、フォルダを含むものを探す。
// .claude/worktrees のように worktree が本体の中にあることもあるので、いちばん深いものを選ぶ
export function worktreeOf(worktrees: Worktree[], dir: string): Worktree | undefined {
  return worktrees
    .filter((w) => dir === w.path || dir.startsWith(`${w.path}/`))
    .reduce<Worktree | undefined>((a, w) => (a && a.path.length >= w.path.length ? a : w), undefined);
}

export const isStaged = (f: FileChange) => f.index !== " " && f.index !== "?";

// 一部の変更だけステージされている状態。チェックボックスを中間表示にする
export const isPartlyStaged = (f: FileChange) => isStaged(f) && f.worktree !== " ";

export function statusLetter(f: FileChange): string {
  if (f.index === "?") return "U";
  return f.index !== " " ? f.index : f.worktree;
}
