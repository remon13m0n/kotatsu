export type DiffLine = {
  kind: "add" | "del" | "ctx";
  text: string;
  old?: number;
  new?: number;
  // 対になる行と比べて変わった部分（text の中の [開始, 終了) の並び）
  changed?: [number, number][];
};
export type Hunk = { header: string; lines: DiffLine[] };
export type DiffFile = { path: string; note?: string; hunks: Hunk[] };

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/;

// git diff / git show の出力を、ファイルと hunk ごとに分ける。コミットの説明など最初の diff --git より前は捨てる
export function parseDiff(text: string): DiffFile[] {
  const files: DiffFile[] = [];
  let file: DiffFile | undefined;
  let hunk: Hunk | undefined;
  let oldNo = 0;
  let newNo = 0;
  for (const line of text.split("\n")) {
    if (line.startsWith("diff --git ")) {
      file = { path: line.replace(/^diff --git a\/.* b\//, ""), hunks: [] };
      files.push(file);
      hunk = undefined;
      continue;
    }
    if (!file) continue;
    const head = HUNK.exec(line);
    if (head) {
      hunk = { header: head[3].trim(), lines: [] };
      file.hunks.push(hunk);
      oldNo = Number(head[1]);
      newNo = Number(head[2]);
      continue;
    }
    if (!hunk) {
      if (line.startsWith("+++ ") && line !== "+++ /dev/null") file.path = line.slice(4).replace(/^b\//, "");
      if (line.startsWith("Binary files ")) file.note = "バイナリファイルなので差分を表示しません";
      continue;
    }
    const sign = line[0];
    const body = line.slice(1);
    if (sign === "+") hunk.lines.push({ kind: "add", text: body, new: newNo++ });
    else if (sign === "-") hunk.lines.push({ kind: "del", text: body, old: oldNo++ });
    else if (sign === " ") hunk.lines.push({ kind: "ctx", text: body, old: oldNo++, new: newNo++ });
    // "\ No newline at end of file" や末尾の空行は表示しない
  }
  for (const f of files) for (const h of f.hunks) markChanges(h.lines);
  return files;
}

// 続けて消した行と足した行を上から順に組にし、組ごとに変わった部分を記録する
function markChanges(lines: DiffLine[]) {
  let i = 0;
  while (i < lines.length) {
    const dels: DiffLine[] = [];
    while (lines[i]?.kind === "del") dels.push(lines[i++]);
    const adds: DiffLine[] = [];
    while (lines[i]?.kind === "add") adds.push(lines[i++]);
    for (let k = 0; k < Math.min(dels.length, adds.length); k++) {
      const ranges = changedRanges(dels[k].text, adds[k].text);
      if (ranges) [dels[k].changed, adds[k].changed] = ranges;
    }
    if (dels.length === 0 && adds.length === 0) i++;
  }
}

// 日本語は空白で区切られないので、ラテン文字と数字の並び以外は 1 文字ずつ比べる。空白もまとめると、列幅が変わっただけの空白が丸ごと変更扱いになる。u フラグでサロゲートペアは 1 文字になる
const TOKEN = /[\p{Script=Latin}\p{Nd}_]+|./gsu;
// 比較は トークン数 × トークン数 の計算量なので、極端に長い行は諦める
const MAX_CELLS = 1_000_000;

type Range = [number, number];

// トークン単位の最長共通部分列 (LCS) に入らなかった所を、変わった部分とする。
// 空白以外に共通する所がなければ別物の行とみなし、強調しない
export function changedRanges(a: string, b: string): [Range[], Range[]] | undefined {
  const ta = a.match(TOKEN) ?? [];
  const tb = b.match(TOKEN) ?? [];
  if (ta.length * tb.length > MAX_CELLS) return undefined;
  // dp[i][j] = ta[i..] と tb[j..] の LCS の長さ
  const dp = Array.from({ length: ta.length + 1 }, () => new Uint32Array(tb.length + 1));
  for (let i = ta.length - 1; i >= 0; i--)
    for (let j = tb.length - 1; j >= 0; j--)
      dp[i][j] = ta[i] === tb[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);

  const ra: Range[] = [];
  const rb: Range[] = [];
  const push = (rs: Range[], from: number, len: number) => {
    const last = rs[rs.length - 1];
    if (last && last[1] === from) last[1] += len;
    else rs.push([from, from + len]);
  };
  let i = 0;
  let j = 0;
  let pa = 0;
  let pb = 0;
  let sharesText = false;
  while (i < ta.length || j < tb.length) {
    if (i < ta.length && j < tb.length && ta[i] === tb[j]) {
      if (ta[i].trim()) sharesText = true;
      pa += ta[i++].length;
      pb += tb[j++].length;
    } else if (j < tb.length && (i === ta.length || dp[i][j + 1] >= dp[i + 1][j])) {
      push(rb, pb, tb[j].length);
      pb += tb[j++].length;
    } else {
      push(ra, pa, ta[i].length);
      pa += ta[i++].length;
    }
  }
  return sharesText ? [ra, rb] : undefined;
}
