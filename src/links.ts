export type LinkCandidate = { start: number; end: number; text: string; url: boolean };

const URL_RE = /https?:\/\/[^\s<>"'`]+/g;
const PATH_RE = /(?:~|\.{1,2})?\/?[\w.@+-]+(?:\/[\w.@+-]+)*(?::\d+){0,2}/g;
// 文末の句読点や閉じ括弧まで URL やパスに含めない
const URL_TRAILING = /[.,;:!?)\]}'"]+$/;
const PATH_TRAILING = /[.,;:]+$/;
const LOOKS_LIKE_FILE = /\.\w+(?::\d+){0,2}$/;

// ここではパスらしいものを広めに拾い、実在するかは呼び出し側で確かめてから絞る
export function findLinks(text: string): LinkCandidate[] {
  const found: LinkCandidate[] = [];
  for (const m of text.matchAll(URL_RE)) {
    const t = m[0].replace(URL_TRAILING, "");
    found.push({ start: m.index, end: m.index + t.length, text: t, url: true });
  }
  for (const m of text.matchAll(PATH_RE)) {
    const t = m[0].replace(PATH_TRAILING, "");
    const start = m.index;
    const end = start + t.length;
    if (!t.includes("/") && !LOOKS_LIKE_FILE.test(t)) continue;
    if (found.some((f) => f.url && start < f.end && end > f.start)) continue;
    found.push({ start, end, text: t, url: false });
  }
  return found;
}
