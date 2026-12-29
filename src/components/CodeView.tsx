import { useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { common, createLowlight } from "lowlight";
import type { RootContent } from "hast";
import { isPrimaryModifier, PLATFORM } from "../shortcuts";

const lowlight = createLowlight(common);
// 色付けは同期で走るので、大きなファイルで画面が止まらないよう上限を設ける
const MAX_CHARS = 200_000;

function languageOf(path: string): string | undefined {
  const name = (path.replace(/(:\d+)+$/, "").split("/").pop() ?? "").toLowerCase();
  // 拡張子がない Makefile や Dockerfile は、名前そのものを言語名として試す
  const lang = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1) : name;
  return lowlight.registered(lang) ? lang : undefined;
}

// HTML の文字列ではなく React の要素にして、ファイルの中身を HTML として画面に入れる経路を作らない
function render(nodes: RootContent[]): ReactNode[] {
  return nodes.map((node, i) => {
    if (node.type === "text") return node.value;
    if (node.type !== "element") return null;
    const { className } = node.properties;
    return (
      <span key={i} className={Array.isArray(className) ? className.join(" ") : undefined}>
        {render(node.children)}
      </span>
    );
  });
}

export function CodeView({ text, path, target }: { text: string; path: string; target?: { line: number } }) {
  const lang = languageOf(path);
  const body = useMemo(
    () => (lang && text.length <= MAX_CHARS ? render(lowlight.highlight(lang, text).children) : text),
    [text, lang],
  );
  const count = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
  const line = target && Math.min(Math.max(target.line, 1), count);
  const lineRef = useRef<HTMLDivElement>(null);
  // scrollIntoView が Promise を返すブラウザでは、戻り値を返すと React が後始末の関数として呼んで落ちる
  useLayoutEffect(() => {
    lineRef.current?.scrollIntoView({ block: "center" });
  }, [target]);

  return (
    <div className="code">
      {/* 色付けの span は行をまたぐことがあるので、行ごとに分けず、行番号を同じ行の高さで横に並べる */}
      <pre className="code-gutter" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => i + 1).join("\n")}
      </pre>
      {line !== undefined && <div ref={lineRef} className="code-line" style={{ "--target-line": line } as CSSProperties} />}
      {/* WebView の主修飾キー+A はページ全体を選ぶので、選択範囲を本文に絞る */}
      <pre
        className="code-body"
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key !== "a" || !isPrimaryModifier(e, PLATFORM) || e.altKey || e.shiftKey) return;
          e.preventDefault();
          getSelection()?.selectAllChildren(e.currentTarget);
        }}
      >
        {body}
      </pre>
    </div>
  );
}
