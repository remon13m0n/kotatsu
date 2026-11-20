export type DiffLine = {
  kind: "add" | "del" | "ctx";
  text: string;
  old?: number;
  new?: number;
  // 対になる行と比べて変わった部分（text の中の [開始, 終了)）
  changed?: [number, number];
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
      const [a, b] = changedRange(dels[k].text, adds[k].text);
      // 行のほとんどが変わっているなら、一部だけ強調するとかえって読みにくい
      if (a[1] - a[0] <= dels[k].text.length / 2 && b[1] - b[0] <= adds[k].text.length / 2) {
        dels[k].changed = a;
        adds[k].changed = b;
      }
    }
    if (dels.length === 0 && adds.length === 0) i++;
  }
}

// 先頭と末尾の一致を除いた残りを、変わった部分とする。サロゲートペアの途中では切らない
export function changedRange(a: string, b: string): [[number, number], [number, number]] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  if (start > 0 && isHigh(a.charCodeAt(start - 1))) start--;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  if (end > 0 && isLow(a.charCodeAt(a.length - end))) end--;
  return [
    [start, a.length - end],
    [start, b.length - end],
  ];
}

const isHigh = (c: number) => c >= 0xd800 && c <= 0xdbff;
const isLow = (c: number) => c >= 0xdc00 && c <= 0xdfff;
