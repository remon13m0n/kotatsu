// OSC 52 の通常のクリップボードへの書き込みだけを受け付ける。読み出し要求には応答しない。
export function decodeClipboardWrite(data: string): string | null {
  const separator = data.indexOf(";");
  if (separator !== 0 && !data.startsWith("c;")) return null;
  const payload = data.slice(separator + 1);
  if (!payload || payload === "?") return null;
  try {
    const bytes = Uint8Array.from(atob(payload), (char) => char.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes) || null;
  } catch {
    return null;
  }
}
