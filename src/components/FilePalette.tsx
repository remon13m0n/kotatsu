import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { searchFiles } from "../files";
import { gitFiles } from "../ipc";
import { isImeKey } from "../shortcuts";

type Props = {
  dir: string;
  onOpen: (path: string) => void;
  onClose: () => void;
};

export function FilePalette({ dir, onOpen, onClose }: Props) {
  const [paths, setPaths] = useState<string[]>();
  const [error, setError] = useState<string>();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const selectedRef = useRef<HTMLLIElement>(null);
  const found = useMemo(() => searchFiles(paths ?? [], query), [paths, query]);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  useEffect(() => {
    let live = true;
    gitFiles(dir).then(
      (out) => live && setPaths(out.split("\0")),
      (e: unknown) => live && setError(String(e)),
    );
    return () => {
      live = false;
    };
  }, [dir]);

  // scrollIntoView が Promise を返すブラウザでは、戻り値を返すと React が後始末の関数として呼んで落ちる
  useLayoutEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest" });
  }, [index, found]);

  // 先に消すとフォーカスが元のターミナルに戻らないので、ダイアログを閉じてから onClose で消してもらう
  function choose(path: string) {
    dialog.current?.close();
    onOpen(path);
  }

  function handleKey(e: KeyboardEvent<HTMLInputElement>) {
    if (isImeKey(e.nativeEvent)) return;
    const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (by !== 0 && found.length > 0) {
      e.preventDefault();
      setIndex((index + by + found.length) % found.length);
    }
    if (e.key === "Enter" && found[index] !== undefined) {
      e.preventDefault();
      choose(found[index]);
    }
  }

  return (
    <dialog ref={dialog} className="palette" aria-label="ファイル名で開く" onClose={onClose}>
      <input
        role="combobox"
        aria-label="ファイル名"
        aria-expanded={found.length > 0}
        aria-controls="palette-list"
        aria-activedescendant={found.length > 0 ? `palette-${index}` : undefined}
        placeholder="ファイル名（空白で区切ると絞り込み）"
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setIndex(0);
        }}
        onKeyDown={handleKey}
      />
      {error !== undefined ? (
        <pre className="git-error">{error}</pre>
      ) : (
        found.length === 0 && <p className="explainer-empty">{paths ? "一致するファイルはありません。" : "読み込み中…"}</p>
      )}
      <ul id="palette-list" role="listbox" aria-label="ファイル">
        {found.map((path, i) => {
          const slash = path.lastIndexOf("/");
          return (
            <li
              key={path}
              id={`palette-${i}`}
              ref={i === index ? selectedRef : undefined}
              role="option"
              aria-selected={i === index}
              title={path}
              onClick={() => choose(path)}
            >
              {path.slice(slash + 1)} <span className="git-parent">{path.slice(0, Math.max(slash, 0))}</span>
            </li>
          );
        })}
      </ul>
    </dialog>
  );
}
