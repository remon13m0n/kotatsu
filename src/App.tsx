import { homeDir, join } from "@tauri-apps/api/path";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { confirm, open } from "@tauri-apps/plugin-dialog";
import { ExplainerPane, type PaneTab } from "./components/ExplainerPane";
import { FilePalette } from "./components/FilePalette";
import { FileTree } from "./components/FileTree";
import { GitPanel, POLL_MS, usePoll } from "./components/GitPanel";
import { Portrait, type PortraitStyle } from "./components/Portrait";
import { ShellPanel } from "./components/ShellPanel";
import { Sidebar, type GroupView, type SidebarTab } from "./components/Sidebar";
import { Terminal } from "./components/Terminal";
import { CHARACTER, GREETINGS, PLAIN_GREETINGS } from "./character";
import { parseStatus, parseWorktrees, worktreeOf, type Worktree } from "./git";
import { imageType } from "./files";
import { gitDiff, gitShow, gitStatus, gitToplevel, gitWorktrees, onExplainerUpdate, readProjectFile, readProjectImage, readImageAt, readText, onStatus, installedAgents, ptySpawnAgent, setAutoZukai, zukaiLastReply, checkUpdate, saveWorkspace } from "./ipc";
import { PLATFORM, shortcutCheatsheet, shortcutLabelsFor, shortcutOf, type Shortcut } from "./shortcuts";
import { moveItem, restoreSessions, type Workspace } from "./workspace";
import {
  AGENTS,
  type Agent,
  type AgentSession,
  type CharacterStatus,
  type ExplainerUpdate,
  type FileView,
  type Project,
  type PtyId,
  type Session,
  type StatusEvent,
} from "./types";
import "./App.css";

const IDLE: CharacterStatus = { kind: "idle" };
const GROUP_COLORS = 4;
const STYLE_KEY = "portraitStyle";
const PERSONA_KEY = "persona";
const AGENT_KEY = "agent";
const SHORTCUT_LABELS = shortcutLabelsFor(PLATFORM);
const CHEATSHEET = shortcutCheatsheet(PLATFORM);

const BUSY: ReadonlySet<CharacterStatus["kind"]> = new Set(["thinking", "talking", "working", "waiting"]);

// resume する会話が消えていると、claude も codex もすぐにエラーで終わる。作業中に落ちたものまで閉じないよう、起動直後だけをそうみなす
const RESUME_FAILS_WITHIN_MS = 30_000;

// 閉じたあとに番号が重ならないよう、残っている中の最大値の次にする
const nextNumber = (list: Session[], dir: string) =>
  Math.max(0, ...list.filter((s) => s.dir === dir).map((s) => s.n)) + 1;

// プロジェクトを閉じたあとも色が重ならないよう、使われていない色から選ぶ
function freeColor(projects: Project[]): number {
  const used = new Set(projects.map((p) => p.color));
  for (let c = 0; c < GROUP_COLORS; c++) if (!used.has(c)) return c;
  return projects.length % GROUP_COLORS;
}

// claude はタイトルの先頭に状態の記号（✳ ◐ ◑）を付け、作業を始めるまでは "Claude Code" のまま送ってくる
// codex には記号を付けないタイトルを出させているので、先頭を削ると "Fix login bug" の "Fix" まで消える
function sessionLabel(session: AgentSession, title: string | undefined): string {
  const text = (session.agent === "claude" ? title?.replace(/^\S+\s+/, "") : title)?.trim();
  return text && text !== "Claude Code" ? text : `${session.agent} ${session.n}`;
}

// 中断や rewind では Stop などの hook が届かず「実行中」のまま残るため、claude がタイトルの記号を
// 入力待ちの ✳ に戻したら待機中とみなす。許可待ちのときの記号は未確認なので対象にしない
const SETTLES: ReadonlySet<CharacterStatus["kind"]> = new Set(["thinking", "talking", "working"]);

function settle(status: CharacterStatus, title: string | undefined): CharacterStatus {
  return SETTLES.has(status.kind) && title?.startsWith("✳") ? IDLE : status;
}

// 設定は覚えておければ便利という程度なので、localStorage が使えないときは既定値で動かす
function loadSetting<T extends string>(key: string, values: readonly T[], fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return values.find((v) => v === value) ?? fallback;
  } catch {
    return fallback;
  }
}

function saveSetting(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 保存できなくても、今回の表示が切り替わっていれば困らない
  }
}

function without<V>(record: Record<number, V>, keys: number[]): Record<number, V> {
  const next = { ...record };
  for (const key of keys) delete next[key];
  return next;
}

function App({ saved }: { saved: Workspace }) {
  // モジュール変数にすると、開発中のホットリロードでモジュールだけ読み直されて 0 に戻り、
  // 残っている state の key と重なる。state と一緒に保持される ref に置く
  // 前回開いていたワークスペースとセッションは起動時に一度だけ読み、state の初期値にする
  const [initial] = useState(() => ({ projects: saved.projects, sessions: restoreSessions(saved.sessions) }));
  const nextKey = useRef(initial.sessions.length);
  const [projects, setProjects] = useState<Project[]>(initial.projects);
  // セッションを全部閉じてもプロジェクトに留まれるよう、選択中のセッションとは別に持つ
  const [chosenDir, setCurrentDir] = useState<string>();
  const [sessions, setSessions] = useState<AgentSession[]>(initial.sessions);
  const [chosenKey, setSelected] = useState<number>();
  const [ptyIds, setPtyIds] = useState<Record<number, PtyId>>({});
  const [titles, setTitles] = useState<Record<number, string>>({});
  const [sessionIds, setSessionIds] = useState<Record<number, string>>({});
  const [statuses, setStatuses] = useState<Record<PtyId, CharacterStatus>>({});
  const [lastLines, setLastLines] = useState<Record<PtyId, string>>({});
  // 選んだだけで既読にすると、別のアプリを見ている間に選択中のセッションが終わっても気づけないため、ターミナルを触るまで残す
  const [unread, setUnread] = useState<Record<PtyId, boolean>>({});

  const [shells, setShells] = useState<Session[]>([]);
  const [activeShell, setActiveShell] = useState<Record<string, number>>({});
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelFocused, setPanelFocused] = useState(false);
  const [lastSession, setLastSession] = useState<Record<string, number>>({});
  const [portraitStyle, setPortraitStyle] = useState<PortraitStyle>(() =>
    loadSetting(STYLE_KEY, ["illust", "kaomoji"], "illust"),
  );
  // 性能が気になる作業ではキャラを外せるよう、新しく開くセッションにペルソナを付けるかを選べる
  const [persona, setPersona] = useState(() => loadSetting(PERSONA_KEY, ["on", "off"], "off") === "on");
  const [savedAgent, setSavedAgent] = useState<Agent>(() => loadSetting(AGENT_KEY, AGENTS, "claude"));
  const [installed, setInstalled] = useState<Agent[]>([]);
  // 前回使った CLI を消した人が、開けないものを既定にしたままにならないようにする
  const agent = installed.length > 0 && !installed.includes(savedAgent) ? installed[0] : savedAgent;
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("projects");
  // ステージやコミットのあと、次のポーリングを待たずに読み直すためのきっかけ
  const [gitTick, setGitTick] = useState(0);
  const [explainerOpen, setExplainerOpen] = useState(false);
  // 右ペインのファイルのタブに出すファイルや差分。別のプロジェクトのものを出さないよう、プロジェクトのフォルダごとに覚える。
  // ペインを閉じても覚えておく
  const [fileViews, setFileViews] = useState<Record<string, FileView>>({});
  // worktree はファイルと Git タブだけで切り替える。claude やシェルは起動したフォルダから動かせないので、セッションごと切り替えると表示と作業場所がずれる
  const [viewDirs, setViewDirs] = useState<Record<string, string>>({});
  const [paneTab, setPaneTab] = useState<PaneTab>("zukai");
  // 長い返答のたびに Haiku の利用分が増えるので、起動するたびに切った状態から始める
  const [autoZukai, setAutoZukaiState] = useState(false);
  // 開いている間に worktree が切り替わっても一覧と開く先がずれないよう、開いた時点のフォルダを持つ
  const [paletteDir, setPaletteDir] = useState<string>();
  const cheatsheet = useRef<HTMLDialogElement>(null);
  const [explainers, setExplainers] = useState<Record<PtyId, string>>({});
  // 書いている途中で閉じたペインを、続きが届くたびに開き直さないよう、開くのは書き始めの 1 回だけにする
  const streaming = useRef(new Set<PtyId>());
  // 閉じたあとに届く停止の通知や図解で、消した記録が作り直されないよう、開いているセッションの分だけ受け付ける
  const liveIds = useRef(new Set<PtyId>());
  const spawnedAt = useRef(new Map<number, number>());
  // 前の会話が見つからず閉じたセッションの名前。起動時に全部消えていても、知らせは 1 つにまとめる
  const [lost, setLost] = useState<string[]>([]);

  // 閉じたものを指したままにならないよう、選択は描画のたびに今の一覧から決める。
  // 閉じる側で次の選択を計算すると、確認ダイアログを待つ間に一覧が変わったとき古い一覧で決めてしまう
  const currentDir = projects.some((p) => p.dir === chosenDir) ? chosenDir : projects[0]?.dir;
  const mine = sessions.filter((s) => s.dir === currentDir);
  const selected = (
    mine.find((s) => s.key === chosenKey) ??
    mine.find((s) => currentDir !== undefined && s.key === lastSession[currentDir]) ??
    mine[0]
  )?.key;
  const currentProject = projects.find((p) => p.dir === currentDir);
  const worktreeState = usePoll(currentDir, gitWorktrees, gitTick);
  const worktrees = worktreeState?.out === undefined ? undefined : parseWorktrees(worktreeState.out);
  const chosenView = currentDir === undefined ? undefined : viewDirs[currentDir];
  const home = currentDir === undefined || worktrees === undefined ? undefined : worktreeOf(worktrees, currentDir);
  // 一覧の読み込み前は選択を保ち、選んでいた worktree が消えたら開いたフォルダに戻す
  const viewDir =
    chosenView !== undefined && (worktrees === undefined || worktrees.some((w) => w.path === chosenView && w !== home))
      ? chosenView
      : currentDir;
  const viewProject =
    currentProject && viewDir !== undefined && viewDir !== currentDir
      ? { ...currentProject, dir: viewDir, name: viewDir.slice(viewDir.lastIndexOf("/") + 1) }
      : currentProject;
  const fileView = viewDir === undefined ? undefined : fileViews[viewDir];
  const selectedId = selected === undefined ? undefined : ptyIds[selected];
  const rawStatus = selectedId === undefined ? undefined : statuses[selectedId];
  const selectedStatus = rawStatus && settle(rawStatus, selected === undefined ? undefined : titles[selected]);
  const gitState = usePoll(viewDir, gitStatus, gitTick);
  const repo = gitState?.out === undefined ? undefined : parseStatus(gitState.out);
  const changes = repo?.files;

  const handleStatus = useEffectEvent(({ id, status, sessionId }: StatusEvent) => {
    if (!liveIds.current.has(id)) return;
    if (status.kind === "dead" && status.exitCode !== 0) {
      const failed = sessions.find((s) => ptyIds[s.key] === id);
      const startedAt = failed && spawnedAt.current.get(failed.key);
      if (
        failed?.resume !== undefined &&
        sessionIds[failed.key] === undefined &&
        startedAt !== undefined &&
        Date.now() - startedAt < RESUME_FAILS_WITHIN_MS
      ) {
        removeSessions([failed]);
        setLost((prev) => [...prev, sessionName(failed)]);
        return;
      }
    }
    if (sessionId !== undefined) {
      const owner = sessions.find((s) => ptyIds[s.key] === id);
      if (owner && sessionIds[owner.key] !== sessionId) setSessionIds((prev) => ({ ...prev, [owner.key]: sessionId }));
    }
    setStatuses((prev) => ({ ...prev, [id]: status }));
    if (status.kind === "done") {
      setLastLines((prev) => ({ ...prev, [id]: status.line }));
      setUnread((prev) => ({ ...prev, [id]: true }));
    }
    // 異常終了はエラーを読めるよう残し、/exit などで正常に終えたものだけ閉じる
    if (status.kind === "dead" && status.exitCode === 0) {
      const exited = sessions.find((s) => ptyIds[s.key] === id);
      if (exited) removeSessions([exited]);
    }
  });

  // 自動図解は claude の完了より後に裏で書かれていくので、届いた分から表示する
  const handleExplainer = useEffectEvent(({ id, html, done }: ExplainerUpdate) => {
    if (!liveIds.current.has(id)) return;
    setExplainers((prev) => ({ ...prev, [id]: html }));
    // 閉じていたときだけ図解のタブにする。開いてファイルを読んでいる途中なら、勝手に切り替えない
    if (!streaming.current.has(id) && id === selectedId && !explainerOpen) {
      setPaneTab("zukai");
      setExplainerOpen(true);
    }
    if (done) streaming.current.delete(id);
    else streaming.current.add(id);
  });

  function setFileView(dir: string, update: (v: FileView | undefined) => FileView | undefined) {
    setFileViews((prev) => {
      const next = update(prev[dir]);
      if (next === prev[dir]) return prev;
      const { [dir]: _, ...rest } = prev;
      return next ? { ...rest, [dir]: next } : rest;
    });
  }

  // live は中身が変わりうるものだけ。コミットは変わらず、画像は読み直すと重いので一度読むだけにする
  function showFile(
    title: string,
    diff: boolean,
    load: () => Promise<string>,
    dir: string,
    live = true,
    options: Pick<FileView, "toggle" | "imageRoot" | "reveal"> = {},
  ) {
    const view: FileView = { title, diff, dir, reload: live ? load : undefined, ...options };
    setFileView(dir, () => view);
    setPaneTab("file");
    setExplainerOpen(true);
    // 読み込み中に別のファイルを開いたとき、遅れて届いた前の中身で上書きしない
    const settle = (patch: Partial<FileView>) => setFileView(dir, (v) => (v === view ? { ...view, ...patch } : v));
    load().then(
      (text) => settle({ text }),
      (e: unknown) => settle({ error: String(e) }),
    );
  }
  const openDiff = (dir: string, path: string, repoRelative = true) =>
    showFile(path, true, () => gitDiff(dir, path, repoRelative), dir, true, {
      toggle: () => openProjectFile(dir, path, repoRelative),
      reveal: async () => revealItemInDir(await join(repoRelative ? await gitToplevel(dir) : dir, path)),
    });
  const openProjectFile = (dir: string, path: string, repoRelative = false) => {
    const root = repoRelative ? gitToplevel(dir) : dir;
    const reveal = async () => revealItemInDir(await join(await root, path));
    if (imageType(path)) {
      showFile(path, false, async () => readProjectImage(await root, path), dir, false, { reveal });
    } else {
      showFile(path, false, async () => readProjectFile(await root, path), dir, true,
        { toggle: () => openDiff(dir, path, repoRelative), imageRoot: root, reveal });
    }
  };
  const openFile = (dir: string, spec: string) => {
    // claude やシェルのリンクは本体のフォルダ基準なので、worktree を見ていたら本体に戻さないと開いても表示されない
    setViewDirs(({ [dir]: _, ...rest }) => rest);
    const reveal = async () => {
      const path = spec.replace(/(:[0-9]+){1,2}$/, "");
      if (path.startsWith("/")) return revealItemInDir(path);
      if (path.startsWith("~/")) return revealItemInDir(await join(await homeDir(), path.slice(2)));
      return revealItemInDir(await join(dir, path));
    };
    if (imageType(spec)) showFile(spec, false, () => readImageAt(dir, spec), dir, false, { reveal });
    else showFile(spec, false, () => readText(dir, spec), dir, true, { reveal });
  };

  // claude が書き換えたファイルや diff を開き直さずに追えるよう、右ペインで見ている間だけ読み直す
  const reload = explainerOpen && paneTab === "file" ? fileView?.reload : undefined;
  const reloadDir = fileView?.dir;
  useEffect(() => {
    if (!reload || reloadDir === undefined) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    // 中身が同じなら state を変えず、diff の解析や Markdown の描き直しを起こさない
    const update = (patch: Partial<FileView>) =>
      setFileView(reloadDir, (v) =>
        v?.reload === reload && (v.text !== patch.text || v.error !== patch.error) ? { ...v, ...patch } : v,
      );
    // setInterval だと遅い読み込みが重なり、古い結果が新しい結果を上書きするので、読み終えてから次を予約する
    const run = () =>
      reload()
        .then(
          (text) => live && update({ text, error: undefined }),
          // 書き換えの途中で一瞬読めないことがあり、そのたびにエラー表示へ切り替わるとスクロール位置が先頭に戻る。
          // 一度読めていれば前の中身を出したままにする
          (e: unknown) =>
            live && setFileView(reloadDir, (v) => (v?.reload === reload && v.text === undefined ? { ...v, error: String(e) } : v)),
        )
        .finally(() => {
          if (live) timer = setTimeout(run, POLL_MS);
        });
    // タブに戻った直後やコミットの直後に、古い中身を出したままにしない
    run();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [reload, reloadDir, gitTick]);

  const handleKey = useEffectEvent((e: KeyboardEvent) => {
    const shortcut = shortcutOf(e, PLATFORM);
    if (!shortcut) return;
    e.preventDefault();
    run(shortcut);
  });

  // 更新の再起動などで閉じても続きから開けるよう、開いているものが変わるたびに書いておく
  useEffect(() => {
    const workspace: Workspace = {
      projects,
      sessions: sessions.map(({ key, dir, agent, persona, resume }) => ({
        dir,
        agent,
        persona,
        sessionId: sessionIds[key] ?? resume,
      })),
    };
    saveWorkspace(JSON.stringify(workspace)).catch((err: unknown) => console.error("ワークスペースを保存できませんでした", err));
  }, [projects, sessions, sessionIds]);

  useEffect(() => {
    installedAgents()
      .then(setInstalled)
      .catch((err: unknown) => console.error("CLI を探せませんでした", err));
  }, []);

  useEffect(() => {
    const stopStatus = onStatus((e) => handleStatus(e));
    const stopExplainer = onExplainerUpdate((e) => handleExplainer(e));
    const onKey = (e: KeyboardEvent) => handleKey(e);
    window.addEventListener("keydown", onKey);
    return () => {
      void stopStatus.then((stop) => stop());
      void stopExplainer.then((stop) => stop());
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  function run(shortcut: Shortcut) {
    switch (shortcut.type) {
      case "togglePanel":
        return togglePanel();
      case "switchArea":
        return switchArea();
      case "openProject":
        return openProject();
      case "findFile":
        return setPaletteDir(viewDir);
      case "newTerminal":
        if (!currentDir) return;
        return panelFocused ? addShell(currentDir) : addSession(currentDir);
      case "closeTerminal": {
        // サイドバー切り替えの修飾キーを押し損ねても消えないよう、キーで閉じるときは作業中でなくても確かめる
        const target = closeTarget();
        if (!target) return;
        return void confirm(target.message, { title: "閉じる", kind: "warning" }).then((ok) => ok && target.close());
      }
      case "selectTab": {
        if (!currentDir) return;
        const list = (panelFocused ? shells : sessions).filter((s) => s.dir === currentDir);
        const target = list[shortcut.index];
        if (!target) return;
        return panelFocused ? selectShell(target.key) : selectSession(target.key);
      }
      case "sidebarTab":
        return setSidebarTab(sidebarTab === shortcut.tab ? "projects" : shortcut.tab);
      case "selectProject": {
        const project = projects[shortcut.index];
        return project ? focusProject(project.dir) : undefined;
      }
      case "cheatsheet": {
        const dialog = cheatsheet.current;
        return dialog?.open ? dialog.close() : dialog?.showModal();
      }
    }
  }

  function focusProject(dir: string) {
    const inDir = sessions.filter((s) => s.dir === dir);
    const last = inDir.find((s) => s.key === lastSession[dir]) ?? inDir[0];
    if (last) selectSession(last.key, dir);
    else addSession(dir);
  }

  function switchArea() {
    if (panelFocused) {
      setPanelFocused(false);
      return;
    }
    if (!currentDir) return;
    if (!shells.some((s) => s.dir === currentDir)) addShell(currentDir);
    setPanelOpen(true);
    setPanelFocused(true);
  }

  function togglePanel() {
    if (!panelOpen && currentDir && !shells.some((s) => s.dir === currentDir)) addShell(currentDir);
    setPanelOpen(!panelOpen);
    setPanelFocused(!panelOpen);
  }

  // 選択中に done が届いても消えないよう、既読にするのは選んだときだけにする
  function selectSession(key: number, dir = sessions.find((s) => s.key === key)?.dir) {
    setSelected(key);
    setPanelFocused(false);
    const id = ptyIds[key];
    if (id !== undefined) setUnread((prev) => ({ ...prev, [id]: false }));
    if (dir === undefined) return;
    setCurrentDir(dir);
    setLastSession((prev) => ({ ...prev, [dir]: key }));
  }

  function addSession(dir: string, chosen: Agent = agent) {
    const key = nextKey.current++;
    const n = nextNumber(sessions.filter((s) => s.agent === chosen), dir);
    setSessions((prev) => [...prev, { key, dir, n, agent: chosen, persona: persona && chosen !== "opencode" }]);
    selectSession(key, dir);
    setSavedAgent(chosen);
    saveSetting(AGENT_KEY, chosen);
  }

  function addShell(dir: string) {
    const key = nextKey.current++;
    const n = nextNumber(shells, dir);
    setShells((prev) => [...prev, { key, dir, n }]);
    setActiveShell((prev) => ({ ...prev, [dir]: key }));
  }

  const projectName = (dir: string) => projects.find((p) => p.dir === dir)?.name ?? dir;
  const sessionName = (s: AgentSession) => `${projectName(s.dir)} の ${s.agent}「${sessionLabel(s, titles[s.key])}」`;

  function isBusy(targets: Session[]): boolean {
    return targets.some((s) => {
      const id = ptyIds[s.key];
      const status = id === undefined ? undefined : statuses[id];
      return status !== undefined && BUSY.has(status.kind);
    });
  }

  function closeTarget(): { message: string; close: () => void } | undefined {
    if (currentDir === undefined) return;
    const warn = (targets: Session[]) => (isBusy(targets) ? "作業中のセッションがあり、閉じると作業が止まります。" : "");
    if (panelFocused) {
      const shell = shells.find((s) => s.key === activeShell[currentDir]);
      if (!shell) return;
      const name = titles[shell.key] || `zsh ${shell.n}`;
      return { message: `${projectName(currentDir)} のターミナル「${name}」を閉じますか？`, close: () => closeShell(shell.key) };
    }
    const session = sessions.find((s) => s.key === selected);
    if (session) {
      return { message: `${warn([session])}${sessionName(session)}を閉じますか？`, close: () => removeSessions([session]) };
    }
    return {
      message: `${warn(mine)}ワークスペース「${projectName(currentDir)}」を閉じますか？`,
      close: () => removeProject(currentDir),
    };
  }

  // 作業中のセッションを閉じると作業が止まるので、そのときだけ確認する
  async function confirmBusy(targets: Session[], what: string): Promise<boolean> {
    if (!isBusy(targets)) return true;
    return confirm(`作業中のセッションがあります。閉じると作業が止まります。${what}を閉じますか？`, {
      title: `${what}を閉じる`,
      kind: "warning",
    });
  }

  // 閉じたセッションの状態や図解の HTML を残し続けると、長く使うほどメモリが増える
  function forget(closed: Session[]) {
    const keys = closed.map((s) => s.key);
    const ids = keys.map((key) => ptyIds[key]).filter((id) => id !== undefined);
    setPtyIds((prev) => without(prev, keys));
    setTitles((prev) => without(prev, keys));
    setSessionIds((prev) => without(prev, keys));
    setStatuses((prev) => without(prev, ids));
    setLastLines((prev) => without(prev, ids));
    setUnread((prev) => without(prev, ids));
    setExplainers((prev) => without(prev, ids));
    for (const key of keys) spawnedAt.current.delete(key);
    for (const id of ids) {
      streaming.current.delete(id);
      liveIds.current.delete(id);
    }
  }

  // 確認ダイアログを待つ間に別のセッションが閉じられていても、それを戻してしまわないよう最新の一覧から外す
  function removeSessions(closed: Session[]) {
    const keys = new Set(closed.map((s) => s.key));
    setSessions((prev) => prev.filter((s) => !keys.has(s.key)));
    forget(closed);
  }

  async function closeSession(key: number) {
    const session = sessions.find((s) => s.key === key);
    if (!session || !(await confirmBusy([session], sessionName(session)))) return;
    removeSessions([session]);
  }

  function closeShell(key: number) {
    const shell = shells.find((s) => s.key === key);
    if (!shell) return;
    const rest = shells.filter((s) => s.key !== key);
    const next = rest.find((s) => s.dir === shell.dir);
    // 確認を待つ間に開いたシェルを消さないよう、最新の一覧から外す
    setShells((prev) => prev.filter((s) => s.key !== key));
    setTitles((prev) => without(prev, [key]));
    setActiveShell((prev) => {
      const { [shell.dir]: _, ...others } = prev;
      return next ? { ...others, [shell.dir]: next.key } : others;
    });
    if (!next) setPanelFocused(false);
  }

  async function closeProject(dir: string) {
    if (!(await confirmBusy(sessions.filter((s) => s.dir === dir), `ワークスペース「${projectName(dir)}」`))) return;
    removeProject(dir);
  }

  function removeProject(dir: string) {
    setProjects((prev) => prev.filter((p) => p.dir !== dir));
    setFileView(dir, () => undefined);
    removeSessions(sessions.filter((s) => s.dir === dir));
    setTitles((prev) => without(prev, shells.filter((s) => s.dir === dir).map((s) => s.key)));
    setShells((prev) => prev.filter((s) => s.dir !== dir));
    setActiveShell(({ [dir]: _, ...others }) => others);
    setViewDirs(({ [dir]: _, ...others }) => others);
  }

  function reorder(dir: string | null, from: number, to: number) {
    // 一度も選んでいないと先頭を選択中とみなすので、並べ替えで表示が切り替わらないよう今の選択を固定する
    setCurrentDir(currentDir);
    setSelected(selected);
    if (dir === null) return setProjects((prev) => moveItem(prev, from, to));
    setSessions((prev) => [
      ...prev.filter((s) => s.dir !== dir),
      ...moveItem(prev.filter((s) => s.dir === dir), from, to),
    ]);
  }

  function selectShell(key: number) {
    const shell = shells.find((s) => s.key === key);
    if (!shell) return;
    setActiveShell((prev) => ({ ...prev, [shell.dir]: key }));
    setPanelFocused(true);
  }

  async function openProject() {
    const dir = await open({ directory: true });
    if (!dir) return;
    if (projects.some((p) => p.dir === dir)) {
      focusProject(dir);
      return;
    }
    const name = dir.split("/").filter(Boolean).pop() ?? dir;
    setProjects((prev) => [...prev, { dir, name, color: freeColor(prev) }]);
    addSession(dir);
  }

  function toggleStyle() {
    const next = portraitStyle === "illust" ? "kaomoji" : "illust";
    setPortraitStyle(next);
    saveSetting(STYLE_KEY, next);
  }

  function toggleAutoZukai() {
    setAutoZukaiState(!autoZukai);
    void setAutoZukai(!autoZukai);
    // オンにしても次の長い返答までは何も出ないので、選んでいるセッションに図解が無ければ直前の返答から作る
    if (autoZukai || selectedId === undefined) return;
    if (explainers[selectedId] === undefined) void zukaiLastReply(selectedId);
  }

  function togglePersona() {
    setPersona(!persona);
    saveSetting(PERSONA_KEY, persona ? "off" : "on");
  }

  const groups: GroupView[] = projects.map((p) => ({
    ...p,
    sessions: sessions
      .filter((s) => s.dir === p.dir)
      .map((s) => {
        const id = ptyIds[s.key];
        const status = settle((id !== undefined && statuses[id]) || IDLE, titles[s.key]);
        const isUnread = status.kind === "done" && id !== undefined && unread[id] === true;
        return { key: s.key, label: sessionLabel(s, titles[s.key]), status, unread: isUnread, agent: s.agent };
      }),
  }));

  // セッションを選んでいないときは、これから開くセッションに付くかどうかで出し分ける
  const selectedSession = mine.find((s) => s.key === selected);
  const portraitPersona = selectedSession?.persona ?? persona;
  const greetings = portraitPersona ? GREETINGS : PLAIN_GREETINGS;
  const greeting = projects.length === 0 ? greetings.first : greetings.idle;

  // 開いたフォルダがどの worktree か分からないと、どれを選んでも表示がずれるので出さない
  // 同じブランチは 2 つの worktree に出せないので、名前が重なりうる detached だけフォルダ名を添える
  const worktreeLabel = (w: Worktree) => w.branch ?? `(detached) · ${w.path.slice(w.path.lastIndexOf("/") + 1)}`;
  const viewing = viewDir === currentDir ? home : worktrees?.find((w) => w.path === viewDir);
  const picker = currentProject && home && viewing && worktrees && worktrees.length > 1 && (
    // select は幅が中身の最長に揃い、外に置いた印を押しても開かないので、見た目は自前で描き、透明な select を全体に重ねる
    <label className="worktree-picker" title={viewDir}>
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="6" cy="6" r="2.5" />
        <circle cx="6" cy="18" r="2.5" />
        <circle cx="18" cy="8" r="2.5" />
        <path d="M6 8.5v7" />
        <path d="M18 10.5c0 4-6 3-11 6" />
      </svg>
      <span className="worktree-name">{worktreeLabel(viewing)}</span>
      <span aria-hidden="true">▾</span>
      <select
        aria-label="表示する worktree"
        value={viewDir}
        onChange={(e) => {
          const dir = e.target.value;
          setViewDirs(({ [currentProject.dir]: _, ...rest }) => (dir === currentProject.dir ? rest : { ...rest, [currentProject.dir]: dir }));
        }}
      >
        {worktrees.map((w) => (
          // 開いたフォルダの worktree は、git が返すルートではなく開いたフォルダのまま見せる
          <option key={w.path} value={w === home ? currentProject.dir : w.path}>
            {worktreeLabel(w)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="app">
      {currentProject && (
        <header className="topbar" data-color={currentProject.color}>
          <span className="topbar-dot" aria-hidden="true" />
          <span className="topbar-name">{currentProject.name}</span>
          {repo?.branch && <span>⎇ {repo.branch}</span>}
          <button
            type="button"
            className="topbar-toggle topbar-auto-zukai"
            aria-pressed={autoZukai}
            title="長い返答のあと、裏で図解させる（claude があれば Haiku、なければ codex が描く）"
            onClick={toggleAutoZukai}
          >
            自動図解
          </button>
          <button
            type="button"
            className="topbar-toggle"
            aria-pressed={explainerOpen}
            title="図解や開いたファイルを出す右側のペイン"
            onClick={() => setExplainerOpen(!explainerOpen)}
          >
            右ペイン
          </button>
        </header>
      )}
      <div className="app-body">
        <Sidebar
          groups={groups}
          selected={selected}
          onSelect={selectSession}
          onAdd={addSession}
          onOpen={openProject}
          onClose={closeProject}
          onCloseSession={closeSession}
          onReorder={reorder}
          agent={agent}
          agents={installed}
          portraitStyle={portraitStyle}
          tab={sidebarTab}
          onTab={setSidebarTab}
          changes={changes?.length}
          git={
            viewProject ? (
              <>
                {picker}
                <GitPanel
                  key={viewProject.dir}
                  project={viewProject}
                  files={changes}
                  error={gitState?.error}
                  tick={gitTick}
                  onChange={() => setGitTick((t) => t + 1)}
                  onOpenDiff={(path) => openDiff(viewProject.dir, path)}
                  onOpenCommit={(hash, title) => showFile(title, true, () => gitShow(viewProject.dir, hash), viewProject.dir, false)}
                />
              </>
            ) : (
              <p className="git-note">ワークスペースを開くと、ここに git の変更が出ます。</p>
            )
          }
          files={
            viewProject ? (
              <>
                {picker}
                <FileTree
                  key={viewProject.dir}
                  project={viewProject}
                  tick={gitTick}
                  onOpen={(path) => openProjectFile(viewProject.dir, path)}
                />
              </>
            ) : (
              <p className="git-note">ワークスペースを開くと、ここにファイルが出ます。</p>
            )
          }
        >
          <Portrait
            status={selectedStatus ?? IDLE}
            persona={portraitPersona}
            nextPersona={persona}
            onTogglePersona={togglePersona}
            agent={selectedSession?.agent ?? agent}
            line={(selectedId !== undefined && lastLines[selectedId]) || greeting}
            style={portraitStyle}
            onToggleStyle={toggleStyle}
          />
        </Sidebar>
        <main className="main">
          {lost.length > 0 && (
            <p className="notice">
              前の会話が見つからなかったので閉じました: {lost.join("、")}
              <button type="button" aria-label="お知らせを閉じる" onClick={() => setLost([])}>
                ×
              </button>
            </p>
          )}
          <div className="agent-area">
            {projects.length === 0 && (
              <p className="empty">「+ ワークスペースを開く」（{SHORTCUT_LABELS.openProject}）でフォルダを選ぶと、{persona ? CHARACTER : agent} が手伝います。</p>
            )}
            {currentProject && selected === undefined && (
              <p className="empty">
                {currentProject.name} のセッションはすべて閉じています。「+ {agent} を追加」（{SHORTCUT_LABELS.newTerminal}）で開けます。
              </p>
            )}
            {/* 並び順のまま描くと、並べ替えで xterm の DOM が差し直されてスクロール位置やフォーカスを失いうるので、開いた順に固定する */}
            {[...sessions].sort((a, b) => a.key - b.key).map((s) => (
              <Terminal
                key={s.key}
                dir={s.dir}
                spawn={ptySpawnAgent(s.dir, s.agent, s.persona, s.resume)}
                onSpawn={(id) => {
                  liveIds.current.add(id);
                  spawnedAt.current.set(s.key, Date.now());
                  setPtyIds((prev) => ({ ...prev, [s.key]: id }));
                }}
                onTitle={(t) => setTitles((prev) => ({ ...prev, [s.key]: t }))}
                onFocus={() => setPanelFocused(false)}
                onTouch={(id) => setUnread((prev) => ({ ...prev, [id]: false }))}
                active={s.key === selected}
                focused={s.key === selected && !panelFocused}
                onOpenFile={openFile}
              />
            ))}
          </div>
          {projects.length > 0 && (
            <ShellPanel
              project={currentProject}
              shells={shells}
              activeShell={activeShell}
              titles={titles}
              open={panelOpen}
              focused={panelFocused}
              onSelect={selectShell}
              onClose={closeShell}
              onAdd={addShell}
              onToggle={togglePanel}
              onTitle={(key, t) => setTitles((prev) => ({ ...prev, [key]: t }))}
              onFocus={() => setPanelFocused(true)}
              onOpenFile={openFile}
            />
          )}
        </main>
        {explainerOpen && (
          <ExplainerPane
            html={selectedId === undefined ? undefined : explainers[selectedId]}
            file={
              // 変更のないファイルから差分へ切り替えても何も出ないので、変更があるときだけ切り替えを出す
              fileView && !fileView.diff && !changes?.some((c) => c.path === fileView.title)
                ? { ...fileView, toggle: undefined }
                : fileView
            }
            tab={fileView ? paneTab : "zukai"}
            color={currentProject?.color}
            onTab={setPaneTab}
            onCloseFile={() => {
              if (viewDir !== undefined) setFileView(viewDir, () => undefined);
              setPaneTab("zukai");
            }}
            // ファイルは覚えたまま閉じ、開き直したら同じタブで続きを読めるようにする
            onClose={() => setExplainerOpen(false)}
          />
        )}
      </div>
      {paletteDir !== undefined && (
        <FilePalette
          dir={paletteDir}
          onOpen={(path) => openProjectFile(paletteDir, path)}
          onClose={() => setPaletteDir(undefined)}
        />
      )}
      <dialog ref={cheatsheet} className="cheatsheet">
        <table>
          <tbody>
            {CHEATSHEET.map(([keys, action]) => (
              <tr key={keys}>
                <td><kbd>{keys}</kbd></td>
                <td>{action}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" onClick={() => checkUpdate()}>アップデートを確認</button>
      </dialog>
    </div>
  );
}

export default App;
