import type { SidebarTab } from "./components/Sidebar";

export type ShortcutPlatform = "mac" | "linux";

export const PLATFORM: ShortcutPlatform = (() => {
  if (typeof navigator === "undefined") return "mac";
  return /mac/i.test(navigator.platform) ? "mac" : "linux";
})();

export type Shortcut =
  | { type: "togglePanel" }
  | { type: "switchArea" }
  | { type: "openProject" }
  | { type: "findFile" }
  | { type: "newTerminal" }
  | { type: "closeTerminal" }
  | { type: "sidebarTab"; tab: SidebarTab }
  | { type: "selectTab"; index: number }
  | { type: "selectProject"; index: number }
  | { type: "cheatsheet" };

export type ShortcutLabels = {
  selectTab: string;
  selectProject: string;
  newTerminal: string;
  closeTerminal: string;
  openProject: string;
  sidebarProjects: string;
  sidebarGit: string;
  sidebarFiles: string;
  cheatsheet: string;
  openLink: string;
  commit: string;
  find: string;
  findNext: string;
  gotoLine: string;
  findFile: string;
  nextChange: string;
};

export function shortcutLabelsFor(platform: ShortcutPlatform): ShortcutLabels {
  const primary = platform === "mac" ? "Cmd" : "Ctrl";
  const app = platform === "mac" ? "Cmd" : "Ctrl+Shift";
  const section = platform === "mac" ? "Cmd+Ctrl" : "Ctrl+Alt";
  return {
    selectTab: `${primary}+1〜9`,
    selectProject: `${section}+1〜9`,
    newTerminal: `${app}+N`,
    closeTerminal: `${app}+W`,
    openProject: `${app}+O`,
    sidebarProjects: `${section}+W`,
    sidebarGit: `${section}+G`,
    sidebarFiles: `${section}+E`,
    cheatsheet: platform === "mac" ? "Cmd+," : "Ctrl+Shift+,",
    openLink: platform === "mac" ? "Cmd+クリック" : "Ctrl+クリック",
    commit: `${primary}+Enter`,
    find: `${primary}+F`,
    findNext: platform === "mac" ? "Cmd+G / Cmd+Shift+G" : "Enter / Shift+Enter",
    gotoLine: "Ctrl+G",
    findFile: `${app}+P`,
    nextChange: platform === "mac" ? "Cmd+Option+↓ / ↑" : "Alt+↓ / ↑",
  };
}

export function shortcutCheatsheet(platform: ShortcutPlatform): [keys: string, action: string][] {
  const labels = shortcutLabelsFor(platform);
  return [
    ["Ctrl+`", "下部パネルを開閉"],
    ["Ctrl+;", "claude と自分用ターミナルを行き来"],
    [labels.selectTab, "フォーカスのある側の N 番目のタブへ"],
    [labels.selectProject, "N 番目のワークスペースへ"],
    [labels.newTerminal, "ターミナルを新しく開く"],
    [labels.closeTerminal, "フォーカスのあるターミナルを閉じる"],
    [labels.openProject, "ワークスペースを開く"],
    [labels.sidebarProjects, "サイドバー: ワークスペース"],
    [labels.sidebarGit, "サイドバー: Git"],
    [labels.sidebarFiles, "サイドバー: ファイル"],
    [labels.cheatsheet, "この一覧を開閉"],
    [labels.commit, "Git のコミット"],
    [labels.openLink, "ファイルパスや URL を開く"],
    [labels.findFile, "ファイル名で開く"],
    [labels.find, "右ペインのファイルや差分を検索"],
    [labels.findNext, "次 / 前の一致へ"],
    [labels.gotoLine, "右ペインのファイルの行へ移動"],
    [labels.nextChange, "差分の次 / 前の変更へ"],
  ];
}

type Keys = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;
type PrimaryModifier = Pick<KeyboardEvent, "ctrlKey" | "metaKey">;

export function isPrimaryModifier(e: PrimaryModifier, platform: ShortcutPlatform = PLATFORM): boolean {
  return platform === "mac" ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}

export function shortcutOf(e: Keys, platform: ShortcutPlatform = "mac"): Shortcut | undefined {
  return platform === "mac" ? macShortcutOf(e) : linuxShortcutOf(e);
}

// WebKit は変換を確定する Enter で isComposing が false になるので、keyCode も見る
export function isImeKey(e: Pick<KeyboardEvent, "isComposing" | "keyCode">): boolean {
  return e.isComposing || e.keyCode === 229;
}

export type FindKey = "find" | "next" | "prev" | "goto" | "nextChange" | "prevChange";

// shortcutOf に混ぜると、ターミナルがこのキーを中のプログラムへ渡さなくなる
export function findKeyOf(e: Keys, platform: ShortcutPlatform): FindKey | undefined {
  if (e.altKey) {
    if (e.shiftKey || e.ctrlKey || e.metaKey !== (platform === "mac")) return undefined;
    return e.key === "ArrowDown" ? "nextChange" : e.key === "ArrowUp" ? "prevChange" : undefined;
  }
  const key = e.key.toLowerCase();
  if (key === "g" && e.ctrlKey && !e.metaKey && !e.shiftKey) return "goto";
  if (!isPrimaryModifier(e, platform)) return undefined;
  if (key === "f" && !e.shiftKey) return "find";
  if (key === "g" && platform === "mac") return e.shiftKey ? "prev" : "next";
  return undefined;
}

function macShortcutOf(e: Keys): Shortcut | undefined {
  if (e.ctrlKey && !e.metaKey && !e.altKey) {
    // JIS 配列では ` が Shift+@ なので、code だけでなく key でも判定する
    if (e.code === "Backquote" || e.key === "`") return { type: "togglePanel" };
    if (!e.shiftKey && e.key === ";") return { type: "switchArea" };
    return undefined;
  }
  if (!e.metaKey || e.altKey || e.shiftKey) return undefined;
  if (e.ctrlKey) {
    // G は Zed の Git パネル、E は VS Code と Zed のファイルツリーに合わせる
    if (e.code === "KeyW") return { type: "sidebarTab", tab: "projects" };
    if (e.code === "KeyG") return { type: "sidebarTab", tab: "git" };
    if (e.code === "KeyE") return { type: "sidebarTab", tab: "files" };
    // Cmd+Shift+3〜5 は macOS のスクリーンショットに取られるため Cmd+Ctrl にする
    const digit = /^Digit([1-9])$/.exec(e.code);
    return digit ? { type: "selectProject", index: Number(digit[1]) - 1 } : undefined;
  }
  switch (e.key) {
    case "o":
      return { type: "openProject" };
    case "p":
      return { type: "findFile" };
    case "n":
      return { type: "newTerminal" };
    case "w":
      return { type: "closeTerminal" };
    case ",":
      return { type: "cheatsheet" };
  }
  if (/^[1-9]$/.test(e.key)) return { type: "selectTab", index: Number(e.key) - 1 };
  return undefined;
}

function linuxShortcutOf(e: Keys): Shortcut | undefined {
  if (!e.ctrlKey || e.metaKey) return undefined;

  // 既存の Linux/端末向け操作はそのまま Ctrl を使う。JIS 配列では ` が Shift+@ になる。
  if (!e.altKey && (e.code === "Backquote" || e.key === "`")) return { type: "togglePanel" };
  if (!e.altKey && !e.shiftKey && e.key === ";") return { type: "switchArea" };

  // Ctrl+Alt はワークスペースの切り替えとサイドバーに使う。
  // Ctrl+Alt+F1〜F12 の仮想端末切り替えとは重ならない。
  if (e.altKey && !e.shiftKey) {
    const digit = /^Digit([1-9])$/.exec(e.code);
    if (digit) return { type: "selectProject", index: Number(digit[1]) - 1 };
    if (e.code === "KeyW") return { type: "sidebarTab", tab: "projects" };
    if (e.code === "KeyG") return { type: "sidebarTab", tab: "git" };
    if (e.code === "KeyE") return { type: "sidebarTab", tab: "files" };
    return undefined;
  }

  if (e.altKey) return undefined;
  if (e.shiftKey) {
    if (e.code === "KeyN") return { type: "newTerminal" };
    if (e.code === "KeyW") return { type: "closeTerminal" };
    if (e.code === "KeyO") return { type: "openProject" };
    if (e.code === "KeyP") return { type: "findFile" };
    if (e.code === "Comma") return { type: "cheatsheet" };
    return undefined;
  }

  if (/^Digit([1-9])$/.test(e.code)) return { type: "selectTab", index: Number(e.code.slice(-1)) - 1 };
  return undefined;
}
