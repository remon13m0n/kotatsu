import { Menu } from "@tauri-apps/api/menu";
import { useEffect, useState, type FormEvent, type MouseEvent } from "react";
import { isPartlyStaged, isStaged, parseNumstat, statusLetter, type FileChange } from "../git";
import { copyText, gitCommit, gitLog, gitNumstat, gitFullHash, gitStage, gitToplevel } from "../ipc";
import type { Project } from "../types";
import { isPrimaryModifier, PLATFORM } from "../shortcuts";

export const POLL_MS = 3000;
// git log --graph --oneline の行は、枝の記号のあとにコミットの ID が来る
const COMMIT_LINE = /^([*|\\/ _.-]*)([0-9a-f]{7,40}) /;

export type Polled = { dir: string; out?: string; error?: string };

// claude や自分用ターミナルが裏で git を触っても追従できるよう、ファイル監視の代わりに一定間隔で読み直す
// ponytail: 3 秒ごとのポーリング。大きなリポジトリで重くなったら notify クレートでの監視に替える
export function usePoll(
  dir: string | undefined,
  load: (dir: string) => Promise<string>,
  tick: number,
): Polled | undefined {
  const [result, setResult] = useState<Polled>();
  useEffect(() => {
    if (!dir) return;
    let live = true;
    const run = () =>
      load(dir).then(
        (out) => live && setResult({ dir, out }),
        (e: unknown) => live && setResult({ dir, error: String(e) }),
      );
    run();
    const timer = setInterval(run, POLL_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [dir, load, tick]);
  // プロジェクトを切り替えた直後に、前のプロジェクトの結果を出さない
  return result?.dir === dir ? result : undefined;
}

// WebView の既定のメニューにはパスのコピーがないので、ネイティブのメニューに差し替える
export function showCopyMenu(e: MouseEvent, items: { text: string; value: () => Promise<string> | string }[]) {
  e.preventDefault();
  Menu.new({
    items: items.map(({ text, value }) => ({
      text,
      action: () => {
        Promise.resolve(value())
          .then(copyText)
          .catch((err: unknown) => console.error("コピーできませんでした", err));
      },
    })),
  })
    .then((m) => m.popup())
    .catch((err: unknown) => console.error("メニューを開けませんでした", err));
}

function splitPath(path: string): { name: string; parent: string } {
  const i = path.lastIndexOf("/");
  return i < 0 ? { name: path, parent: "" } : { name: path.slice(i + 1), parent: path.slice(0, i) };
}

type Props = {
  project: Project;
  files?: FileChange[];
  error?: string;
  tick: number;
  onChange: () => void;
  onOpenDiff: (path: string) => void;
  onOpenCommit: (hash: string, title: string) => void;
};

export function GitPanel({ project, files, error, tick, onChange, onOpenDiff, onOpenCommit }: Props) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string>();
  const log = usePoll(project.dir, gitLog, tick);
  // HEAD のないリポジトリでは失敗するが、行数を出さないだけで困らない
  const numstat = usePoll(project.dir, gitNumstat, tick);
  const counts = numstat?.out === undefined ? undefined : parseNumstat(numstat.out);

  const staged = files?.filter(isStaged).length ?? 0;
  const canCommit = !busy && staged > 0 && message.trim() !== "";

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setActionError(undefined);
    try {
      await action();
    } catch (e) {
      setActionError(String(e));
    } finally {
      setBusy(false);
      onChange();
    }
  }

  // 一部だけステージされたファイルは、チェックでまず全体をステージする（VS Code と同じ）
  const toggle = (f: FileChange) =>
    act(() => gitStage(project.dir, [f.path], !isStaged(f) || isPartlyStaged(f)));

  function commit(e: FormEvent) {
    e.preventDefault();
    if (!canCommit) return;
    act(async () => {
      await gitCommit(project.dir, message.trim());
      setMessage("");
    });
  }

  if (error) {
    return (
      <div className="git">
        <h2 className="sidebar-heading">{project.name} · GIT</h2>
        <p className="git-note">git の状態を読めませんでした。git リポジトリではないかもしれません。</p>
        <pre className="git-error">{error}</pre>
      </div>
    );
  }

  return (
    <div className="git">
      <h2 className="sidebar-heading">
        {project.name} · CHANGES · {files?.length ?? "…"}
      </h2>
      {files?.length === 0 && <p className="git-note">変更はありません。</p>}
      <ul className="git-files">
        {files?.map((f) => {
          const { name, parent } = splitPath(f.path);
          const count = counts?.get(f.path);
          return (
            <li key={f.path} className="git-file">
              <input
                type="checkbox"
                aria-label={`${f.path} をステージ`}
                checked={isStaged(f) && !isPartlyStaged(f)}
                ref={(el) => {
                  if (el) el.indeterminate = isPartlyStaged(f);
                }}
                disabled={busy}
                onChange={() => toggle(f)}
              />
              <span className="git-letter" data-letter={statusLetter(f)}>
                {statusLetter(f)}
              </span>
              <button
                type="button"
                className="git-path"
                title={`${f.path}（差分を見る）`}
                onClick={() => onOpenDiff(f.path)}
                onContextMenu={(e) =>
                  showCopyMenu(e, [
                    { text: "パスをコピー", value: () => gitToplevel(project.dir).then((root) => `${root}/${f.path}`) },
                    { text: "相対パスをコピー", value: () => f.path },
                  ])
                }
              >
                {name} <span className="git-parent">{parent}</span>
              </button>
              {!!count?.added && <span className="git-added">+{count.added}</span>}
              {!!count?.removed && <span className="git-removed">-{count.removed}</span>}
            </li>
          );
        })}
      </ul>
      <form className="git-commit" onSubmit={commit}>
        <label htmlFor="commit-message" className="git-label">
          コミットメッセージ
        </label>
        <textarea
          id="commit-message"
          rows={2}
          placeholder="fix: …"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && isPrimaryModifier(e, PLATFORM)) commit(e);
          }}
        />
        <button type="submit" disabled={!canCommit}>
          コミット（{staged} 件）
        </button>
        {actionError && <pre className="git-error">{actionError}</pre>}
      </form>
      <h2 className="sidebar-heading git-graph-heading">GRAPH</h2>
      <div className="git-graph">
        {(log?.out ?? log?.error ?? "").split("\n").map((line, i) => {
          const m = COMMIT_LINE.exec(line);
          return m ? (
            <button
              key={i}
              type="button"
              className="git-graph-line"
              title="このコミットの差分を見る"
              onClick={() => onOpenCommit(m[2], line.slice(m[1].length))}
              onContextMenu={(e) => showCopyMenu(e, [{ text: "コミット ID をコピー", value: () => gitFullHash(project.dir, m[2]) }])}
            >
              {line}
            </button>
          ) : (
            <div key={i}>{line || " "}</div>
          );
        })}
      </div>
    </div>
  );
}
