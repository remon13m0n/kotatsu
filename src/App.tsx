import { useEffect, useRef, useState } from "react";
import { confirm, open } from "@tauri-apps/plugin-dialog";
import { ExplainerPane } from "./components/ExplainerPane";
import { GitPanel, usePoll } from "./components/GitPanel";
import { Portrait, type PortraitStyle } from "./components/Portrait";
import { ShellPanel } from "./components/ShellPanel";
import { Sidebar, type GroupView, type SidebarTab } from "./components/Sidebar";
import { Terminal } from "./components/Terminal";
import { CHARACTER, GREETINGS } from "./character";
import { parseStatus } from "./git";
import { gitStatus, onExplainerUpdate, onStatus, ptySpawnClaude, setAutoZukai, zukaiLastReply } from "./ipc";
import { shortcutOf, type Shortcut } from "./shortcuts";
import type { CharacterStatus, ClaudeSession, Project, PtyId, Session } from "./types";
import "./App.css";

const IDLE: CharacterStatus = { kind: "idle" };
const GROUP_COLORS = 4;
const STYLE_KEY = "portraitStyle";
const PERSONA_KEY = "persona";

const BUSY: ReadonlySet<CharacterStatus["kind"]> = new Set(["thinking", "talking", "working", "waiting"]);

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
function sessionLabel(session: Session, title: string | undefined): string {
  const text = title?.replace(/^\S+\s+/, "").trim();
  return text && text !== "Claude Code" ? text : `claude ${session.n}`;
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

function App() {
  // モジュール変数にすると、開発中のホットリロードでモジュールだけ読み直されて 0 に戻り、
  // 残っている state の key と重なる。state と一緒に保持される ref に置く
  const nextKey = useRef(0);
  const [projects, setProjects] = useState<Project[]>([]);
  // claude を全部閉じてもプロジェクトに留まれるよう、選択中の claude とは別に持つ
  const [currentDir, setCurrentDir] = useState<string>();
  const [sessions, setSessions] = useState<ClaudeSession[]>([]);
  const [selected, setSelected] = useState<number>();
  const [claudeIds, setClaudeIds] = useState<Record<number, PtyId>>({});
  const [titles, setTitles] = useState<Record<number, string>>({});
  const [statuses, setStatuses] = useState<Record<PtyId, CharacterStatus>>({});
  const [lastLines, setLastLines] = useState<Record<PtyId, string>>({});
  // 選んだだけで既読にすると、別のアプリを見ている間に選択中の claude が終わっても気づけないため、ターミナルを触るまで残す
  const [unread, setUnread] = useState<Record<PtyId, boolean>>({});

  const [shells, setShells] = useState<Session[]>([]);
  const [activeShell, setActiveShell] = useState<Record<string, number>>({});
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelFocused, setPanelFocused] = useState(false);
  const [lastSession, setLastSession] = useState<Record<string, number>>({});
  const [portraitStyle, setPortraitStyle] = useState<PortraitStyle>(() =>
    loadSetting(STYLE_KEY, ["illust", "kaomoji"], "illust"),
  );
  // 性能が気になる作業ではキャラを外せるよう、新しく開く claude にペルソナを付けるかを選べる
  const [persona, setPersona] = useState(() => loadSetting(PERSONA_KEY, ["on", "off"], "on") === "on");
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("projects");
  // ステージやコミットのあと、次のポーリングを待たずに読み直すためのきっかけ
  const [gitTick, setGitTick] = useState(0);
  const gitState = usePoll(currentDir, gitStatus, gitTick);
  const repo = gitState?.out === undefined ? undefined : parseStatus(gitState.out);
  const changes = repo?.files;
  const [explainerOpen, setExplainerOpen] = useState(false);
  // 長い返答のたびに Haiku の利用分が増えるので、起動するたびに切った状態から始める
  const [autoZukai, setAutoZukaiState] = useState(false);
  const [explainers, setExplainers] = useState<Record<PtyId, string>>({});
  // イベントの購読は最初の 1 回だけなので、その中から最新の選択を見るために ref に置く
  const selectedIdRef = useRef<PtyId>(undefined);
  // 書いている途中で閉じたペインを、続きが届くたびに開き直さないよう、開くのは書き始めの 1 回だけにする
  const streaming = useRef(new Set<PtyId>());
  // 閉じたあとに届く停止の通知や図解で、消した記録が作り直されないよう、開いている claude の分だけ受け付ける
  const liveIds = useRef(new Set<PtyId>());

  useEffect(() => {
    const unlisten = onStatus(({ id, status }) => {
      if (!liveIds.current.has(id)) return;
      setStatuses((prev) => ({ ...prev, [id]: status }));
      if (status.kind === "done") {
        setLastLines((prev) => ({ ...prev, [id]: status.line }));
        setUnread((prev) => ({ ...prev, [id]: true }));
      }
    });
    return () => {
      unlisten.then((stop) => stop());
    };
  }, []);

  useEffect(() => {
    void setAutoZukai(autoZukai);
  }, [autoZukai]);

  useEffect(() => {
    // 自動図解は claude の完了より後に裏で書かれていくので、届いた分から表示する
    const unlisten = onExplainerUpdate(({ id, html, done }) => {
      if (!liveIds.current.has(id)) return;
      setExplainers((prev) => ({ ...prev, [id]: html }));
      if (!streaming.current.has(id) && id === selectedIdRef.current) setExplainerOpen(true);
      if (done) streaming.current.delete(id);
      else streaming.current.add(id);
    });
    return () => {
      unlisten.then((stop) => stop());
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const shortcut = shortcutOf(e);
      if (!shortcut) return;
      e.preventDefault();
      run(shortcut);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const selectedSession = sessions.find((s) => s.key === selected);
  const currentProject = projects.find((p) => p.dir === currentDir);
  useEffect(() => {
    if (!selectedSession) return;
    setCurrentDir(selectedSession.dir);
    setLastSession((prev) => ({ ...prev, [selectedSession.dir]: selectedSession.key }));
  }, [selectedSession]);

  // 異常終了はエラーを読めるよう残し、/exit などで正常に終えたものだけ閉じる
  useEffect(() => {
    const exited = sessions.find((s) => {
      const id = claudeIds[s.key];
      const status = id === undefined ? undefined : statuses[id];
      return status?.kind === "dead" && status.exitCode === 0;
    });
    if (exited) void closeSession(exited.key);
  }, [statuses]);

  const selectedId = selected === undefined ? undefined : claudeIds[selected];
  selectedIdRef.current = selectedId;
  const rawStatus = selectedId === undefined ? undefined : statuses[selectedId];
  const selectedStatus = rawStatus && settle(rawStatus, selected === undefined ? undefined : titles[selected]);
  // 選択中に done が届いても消えないよう、選んだ claude が変わったときだけ既読にする
  useEffect(() => {
    if (selectedId !== undefined) setUnread((prev) => ({ ...prev, [selectedId]: false }));
  }, [selectedId]);

  function run(shortcut: Shortcut) {
    switch (shortcut.type) {
      case "togglePanel":
        return togglePanel();
      case "switchArea":
        return switchArea();
      case "openProject":
        return openProject();
      case "newTerminal":
        if (!currentDir) return;
        return panelFocused ? addShell(currentDir) : addSession(currentDir);
      case "closeTerminal":
        if (panelFocused) {
          const key = currentDir === undefined ? undefined : activeShell[currentDir];
          return key === undefined ? undefined : closeShell(key);
        }
        if (selected !== undefined) return closeSession(selected);
        return currentDir === undefined ? undefined : closeProject(currentDir);
      case "selectTab": {
        if (!currentDir) return;
        const list = (panelFocused ? shells : sessions).filter((s) => s.dir === currentDir);
        const target = list[shortcut.index];
        if (!target) return;
        return panelFocused ? selectShell(target.key) : selectSession(target.key);
      }
      case "toggleSidebarTab":
        return setSidebarTab(sidebarTab === "git" ? "projects" : "git");
      case "selectProject": {
        const project = projects[shortcut.index];
        return project ? focusProject(project.dir) : undefined;
      }
    }
  }

  function focusProject(dir: string) {
    const mine = sessions.filter((s) => s.dir === dir);
    const last = mine.find((s) => s.key === lastSession[dir]) ?? mine[0];
    setCurrentDir(dir);
    if (last) selectSession(last.key);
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

  function selectSession(key: number) {
    setSelected(key);
    setPanelFocused(false);
  }

  function addSession(dir: string) {
    const key = nextKey.current++;
    const n = nextNumber(sessions, dir);
    setSessions((prev) => [...prev, { key, dir, n, persona }]);
    setCurrentDir(dir);
    selectSession(key);
  }

  function addShell(dir: string) {
    const key = nextKey.current++;
    const n = nextNumber(shells, dir);
    setShells((prev) => [...prev, { key, dir, n }]);
    setActiveShell((prev) => ({ ...prev, [dir]: key }));
  }

  // 作業中の claude を閉じると作業が止まるので、そのときだけ確認する
  async function confirmBusy(targets: Session[], what: string): Promise<boolean> {
    const busy = targets.some((s) => {
      const id = claudeIds[s.key];
      const status = id === undefined ? undefined : statuses[id];
      return status !== undefined && BUSY.has(status.kind);
    });
    if (!busy) return true;
    return confirm(`作業中の claude があります。閉じると作業が止まります。${what}を閉じますか？`, {
      title: `${what}を閉じる`,
      kind: "warning",
    });
  }

  // 閉じた claude の状態や図解の HTML を残し続けると、長く使うほどメモリが増える
  function forget(closed: Session[]) {
    const keys = closed.map((s) => s.key);
    const ids = keys.map((key) => claudeIds[key]).filter((id) => id !== undefined);
    setClaudeIds((prev) => without(prev, keys));
    setTitles((prev) => without(prev, keys));
    setStatuses((prev) => without(prev, ids));
    setLastLines((prev) => without(prev, ids));
    setUnread((prev) => without(prev, ids));
    setExplainers((prev) => without(prev, ids));
    for (const id of ids) {
      streaming.current.delete(id);
      liveIds.current.delete(id);
    }
  }

  async function closeSession(key: number) {
    const session = sessions.find((s) => s.key === key);
    if (!session || !(await confirmBusy([session], "claude "))) return;
    const rest = sessions.filter((s) => s.key !== key);
    setSessions(rest);
    forget([session]);
    // 右クリックでは選択中でない claude も閉じられるので、そのときは選択を動かさない
    setSelected((prev) => (prev === key ? rest.find((s) => s.dir === session.dir)?.key : prev));
  }

  function closeShell(key: number) {
    const shell = shells.find((s) => s.key === key);
    if (!shell) return;
    const rest = shells.filter((s) => s.key !== key);
    const next = rest.find((s) => s.dir === shell.dir);
    setShells(rest);
    setTitles((prev) => without(prev, [key]));
    setActiveShell((prev) => {
      const { [shell.dir]: _, ...others } = prev;
      return next ? { ...others, [shell.dir]: next.key } : others;
    });
    if (!next) setPanelFocused(false);
  }

  async function closeProject(dir: string) {
    if (!(await confirmBusy(sessions.filter((s) => s.dir === dir), "プロジェクト"))) return;
    const restProjects = projects.filter((p) => p.dir !== dir);
    const restSessions = sessions.filter((s) => s.dir !== dir);
    setProjects(restProjects);
    setSessions(restSessions);
    forget(sessions.filter((s) => s.dir === dir));
    setTitles((prev) => without(prev, shells.filter((s) => s.dir === dir).map((s) => s.key)));
    setShells((prev) => prev.filter((s) => s.dir !== dir));
    setActiveShell(({ [dir]: _, ...others }) => others);
    if (currentDir !== dir) return;
    const nextDir = restProjects[0]?.dir;
    const mine = restSessions.filter((s) => s.dir === nextDir);
    setCurrentDir(nextDir);
    setSelected((mine.find((s) => nextDir && s.key === lastSession[nextDir]) ?? mine[0])?.key);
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
    // オンにしても次の長い返答までは何も出ないので、選んでいる claude に図解が無ければ直前の返答から作る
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
        const id = claudeIds[s.key];
        const status = settle((id !== undefined && statuses[id]) || IDLE, titles[s.key]);
        const isUnread = status.kind === "done" && id !== undefined && unread[id] === true;
        return { key: s.key, label: sessionLabel(s, titles[s.key]), status, unread: isUnread, persona: s.persona };
      }),
  }));

  const greeting = projects.length === 0 ? GREETINGS.first : GREETINGS.idle;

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
            title="長い返答のあと、裏で Haiku に図解させる"
            onClick={toggleAutoZukai}
          >
            自動図解
          </button>
          <button
            type="button"
            className="topbar-toggle"
            aria-pressed={explainerOpen}
            onClick={() => setExplainerOpen(!explainerOpen)}
          >
            図解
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
          persona={persona}
          onTogglePersona={togglePersona}
          tab={sidebarTab}
          onTab={setSidebarTab}
          changes={changes?.length}
          git={
            currentProject ? (
              <GitPanel
                project={currentProject}
                files={changes}
                error={gitState?.error}
                tick={gitTick}
                onChange={() => setGitTick((t) => t + 1)}
              />
            ) : (
              <p className="git-note">プロジェクトを開くと、ここに git の変更が出ます。</p>
            )
          }
        >
          <Portrait
            status={selectedStatus ?? IDLE}
            project={currentProject?.name}
            line={(selectedId !== undefined && lastLines[selectedId]) || greeting}
            style={portraitStyle}
            onToggleStyle={toggleStyle}
          />
        </Sidebar>
        <main className="main">
          <div className="claude-area">
            {projects.length === 0 && (
              <p className="empty">「+ プロジェクトを開く」（Cmd+O）でフォルダを選ぶと、{CHARACTER} が手伝います。</p>
            )}
            {currentProject && selected === undefined && (
              <p className="empty">
                {currentProject.name} の claude はすべて閉じています。「+ claude を追加」（Cmd+N）で開けます。
              </p>
            )}
            {sessions.map((s) => (
              <Terminal
                key={s.key}
                dir={s.dir}
                spawn={ptySpawnClaude(s.dir, s.persona)}
                onSpawn={(id) => {
                  liveIds.current.add(id);
                  setClaudeIds((prev) => ({ ...prev, [s.key]: id }));
                }}
                onTitle={(t) => setTitles((prev) => ({ ...prev, [s.key]: t }))}
                onFocus={() => setPanelFocused(false)}
                onTouch={(id) => setUnread((prev) => ({ ...prev, [id]: false }))}
                active={s.key === selected}
                focused={s.key === selected && !panelFocused}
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
              onAdd={addShell}
              onToggle={togglePanel}
              onTitle={(key, t) => setTitles((prev) => ({ ...prev, [key]: t }))}
              onFocus={() => setPanelFocused(true)}
            />
          )}
        </main>
        {explainerOpen && (
          <ExplainerPane
            html={selectedId === undefined ? undefined : explainers[selectedId]}
            onClose={() => setExplainerOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

export default App;
