// shortcut: 一致が多すぎると色付けで画面が止まるので 5000 件で打ち切る。足りなくなったら見えている範囲だけ色付けする
export const MAX_MATCHES = 5000;

// 小文字に揃えてから探すと、İ のように長さの変わる文字で位置がずれるため、正規表現の i フラグに任せる
export function findMatches(text: string, query: string, limit = MAX_MATCHES): [start: number, end: number][] {
  const found: [number, number][] = [];
  if (query === "") return found;
  const pattern = new RegExp(query.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&"), "giu");
  for (const m of text.matchAll(pattern)) {
    if (found.length >= limit) break;
    found.push([m.index, m.index + m[0].length]);
  }
  return found;
}

// 日本語入力のまま打った全角の数字も受け付ける
export function parseLine(input: string): number | undefined {
  const digits = input.normalize("NFKC").trim();
  return /^\d+$/.test(digits) ? Number(digits) : undefined;
}

// "a.ts:12" や "a.ts:12:3" の行番号
export function lineOf(spec: string): number | undefined {
  const m = /:(\d+)(?::\d+)?$/.exec(spec);
  return m ? Number(m[1]) : undefined;
}
