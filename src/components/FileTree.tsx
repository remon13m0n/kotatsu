import { useCallback, useMemo, useState } from "react";
import { buildTree, sortedEntries, type Tree } from "../files";
import { gitFiles, listDirectory } from "../ipc";
import type { Project } from "../types";
import { showCopyMenu, usePoll } from "./GitPanel";

type Props = {
  project: Project;
  tick: number;
  onOpen: (path: string) => void;
};

export function FileTree({ project, tick, onOpen }: Props) {
  const list = usePoll(project.dir, gitFiles, tick);
  // 一覧は 3 秒ごとに読み直すが、中身が同じなら木を作り直さない
  const tree = useMemo(() => buildTree(list?.out?.split("\0").filter(Boolean) ?? []), [list?.out]);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());

  const toggle = (path: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(path)) next.add(path);
      return next;
    });

  return (
    <div className="git">
      <h2 className="sidebar-heading">{project.name} · FILES</h2>
      <ul className="tree" role="tree" aria-label="ファイル">
        <Branch dir={project.dir} tree={list?.error !== undefined ? undefined : tree} prefix="" depth={0} open={open} onToggle={toggle} onOpen={onOpen} />
      </ul>
    </div>
  );
}

type BranchProps = {
  dir: string;
  tree?: Tree;
  prefix: string;
  depth: number;
  open: ReadonlySet<string>;
  onToggle: (path: string) => void;
  onOpen: (path: string) => void;
};

// 閉じたフォルダの中は描画しないので、ファイルが多いリポジトリでも開いた分しか DOM にならない
function Branch(props: BranchProps) {
  if (!props.tree) return <Directory {...props} />;
  return <Entries {...props} tree={props.tree} />;
}

function Directory(props: BranchProps) {
  const { prefix, dir } = props;
  const load = useCallback((root: string) => listDirectory(root, prefix), [prefix]);
  const list = usePoll(dir, load, 0);
  const tree = useMemo(() => buildTree(list?.out?.split("\0") ?? []), [list?.out]);
  if (list?.error) return <li className="git-error">{list.error}</li>;
  if (list?.out === "") return <li className="git-note">空のフォルダです。</li>;
  return <Entries {...props} tree={tree} lazy />;
}

function Entries({ dir, tree, prefix, depth, open, onToggle, onOpen, lazy }: BranchProps & { tree: Tree; lazy?: boolean }) {
  return sortedEntries(tree).map(([name, child]) => {
    const path = prefix + name;
    const expanded = child !== null && open.has(path);
    return (
      <li key={name} role="treeitem" aria-expanded={child === null ? undefined : expanded}>
        <button
          type="button"
          className="tree-item"
          style={{ paddingLeft: 8 + depth * 12 }}
          title={path}
          onClick={() => (child === null ? onOpen(path) : onToggle(path))}
          onContextMenu={(e) =>
            showCopyMenu(e, [
              { text: "パスをコピー", value: () => `${dir}/${path}` },
              { text: "相対パスをコピー", value: () => path },
            ])
          }
        >
          <span className="tree-arrow" aria-hidden="true">
            {child === null ? "" : expanded ? "▾" : "▸"}
          </span>
          {name}
        </button>
        {expanded && (
          <ul role="group">
            <Branch dir={dir} tree={lazy ? undefined : child} prefix={`${path}/`} depth={depth + 1} open={open} onToggle={onToggle} onOpen={onOpen} />
          </ul>
        )}
      </li>
    );
  });
}
