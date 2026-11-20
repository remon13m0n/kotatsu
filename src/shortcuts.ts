import type { SidebarTab } from "./components/Sidebar";

export type Shortcut =
  | { type: "togglePanel" }
  | { type: "switchArea" }
  | { type: "openProject" }
  | { type: "newTerminal" }
  | { type: "closeTerminal" }
  | { type: "sidebarTab"; tab: SidebarTab }
  | { type: "selectTab"; index: number }
  | { type: "selectProject"; index: number };

type Keys = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

export function shortcutOf(e: Keys): Shortcut | undefined {
  if (e.ctrlKey && !e.metaKey && !e.altKey) {
    // JIS 配列では ` が Shift+@ なので、code だけでなく key でも判定する
    if (e.code === "Backquote" || e.key === "`") return { type: "togglePanel" };
    if (!e.shiftKey && e.key === ";") return { type: "switchArea" };
    return undefined;
  }
  if (!e.metaKey || e.altKey || e.shiftKey) return undefined;
  if (e.ctrlKey) {
    // G は Zed の Git パネル、E は VS Code と Zed のファイルツリー（Cmd+Shift+E）に合わせて手の覚えを揃える。
    // プロジェクトは左手だけで押せるよう E の隣の W にする。Q・F・D は macOS のロック・フルスクリーン・辞書に取られている
    if (e.code === "KeyW") return { type: "sidebarTab", tab: "projects" };
    if (e.code === "KeyG") return { type: "sidebarTab", tab: "git" };
    if (e.code === "KeyE") return { type: "sidebarTab", tab: "files" };
    // Cmd+Shift+3〜5 は macOS のスクリーンショットに取られるため、プロジェクトの切り替えは Cmd+Ctrl にする
    const digit = /^Digit([1-9])$/.exec(e.code);
    return digit ? { type: "selectProject", index: Number(digit[1]) - 1 } : undefined;
  }
  switch (e.key) {
    case "o":
      return { type: "openProject" };
    case "n":
      return { type: "newTerminal" };
    case "w":
      return { type: "closeTerminal" };
  }
  if (/^[1-9]$/.test(e.key)) return { type: "selectTab", index: Number(e.key) - 1 };
  return undefined;
}
