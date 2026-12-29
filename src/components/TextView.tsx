import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { findMatches, lineOf, MAX_MATCHES, parseLine } from "../find";
import { findKeyOf, isImeKey, PLATFORM } from "../shortcuts";
import { CodeView } from "./CodeView";
import { DiffView } from "./DiffView";

type Bar = { mode: "find" | "goto" };

// 色付けの span が一致の途中で切れることがあるので、文字列で探してからテキストノードの位置に直す
function rangesIn(root: Element, query: string, limit: number): Range[] {
  const nodes: { node: Node; start: number }[] = [];
  let text = "";
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    nodes.push({ node, start: text.length });
    text += node.nodeValue ?? "";
  }
  let i = 0;
  return findMatches(text, query, limit).map(([start, end]) => {
    const range = document.createRange();
    while (i + 1 < nodes.length && nodes[i + 1].start <= start) i++;
    range.setStart(nodes[i].node, start - nodes[i].start);
    while (i + 1 < nodes.length && nodes[i + 1].start < end) i++;
    range.setEnd(nodes[i].node, end - nodes[i].start);
    return range;
  });
}

function findRanges(view: Element, query: string): Range[] {
  const ranges: Range[] = [];
  for (const root of view.querySelectorAll(".code-body, .diff-text")) {
    if (ranges.length >= MAX_MATCHES) break;
    ranges.push(...rangesIn(root, query, MAX_MATCHES - ranges.length));
  }
  return ranges;
}

const CHANGED = '.diff-line:not([data-kind="ctx"])';

// 続けて変わった行を 1 つの変更とみなし、その先頭の行を集める
function changeStarts(diff: Element): Element[] {
  return [...diff.querySelectorAll(CHANGED)].filter((el) => !el.previousElementSibling?.matches(CHANGED));
}

function scrollToRange(view: Element, range: Range) {
  const scroller = view.querySelector(".code, .diff");
  if (!scroller) return;
  const at = range.getBoundingClientRect();
  const box = scroller.getBoundingClientRect();
  // 上端の 40px は、差分のファイル名の見出しに隠れることがある
  if (at.top < box.top + 40 || at.bottom > box.bottom) scroller.scrollTop += at.top - box.top - box.height / 2;
  const right = at.right - box.left + scroller.scrollLeft;
  scroller.scrollLeft = right > scroller.clientWidth ? right - scroller.clientWidth / 2 : 0;
}

export function TextView({ text, path, diff }: { text: string; path: string; diff: boolean }) {
  const [bar, setBar] = useState<Bar>();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [count, setCount] = useState(0);
  // 同じ行へもう一度跳べるよう、数値ではなくオブジェクトで持つ
  const [target, setTarget] = useState(() => {
    const line = diff ? undefined : lineOf(path);
    return line === undefined ? undefined : { line };
  });
  const viewRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastChange = useRef<Element>(null);
  const returnTo = useRef<Element>(null);
  // claude の書き換えで中身が変わったときは探し直すだけにし、読んでいる位置を動かさない
  const shouldScroll = useRef(false);
  const current = Math.min(index, count - 1);

  // 検索欄に 1 文字打つたびに、大きな差分を描き直さない
  const view = useMemo(
    () => (diff ? <DiffView text={text} /> : <CodeView text={text} path={path} target={target} />),
    [text, path, diff, target],
  );

  useLayoutEffect(() => {
    if (bar?.mode !== "find" || !viewRef.current) return;
    const ranges = findRanges(viewRef.current, query);
    setCount(ranges.length);
    const now = ranges[Math.min(index, ranges.length - 1)];
    if (now && shouldScroll.current) scrollToRange(viewRef.current, now);
    shouldScroll.current = false;
    // 古い WebKitGTK にはなく、そのときは色を付けずに移動だけする
    if (!("highlights" in CSS)) return;
    CSS.highlights.set("find", new Highlight(...ranges));
    if (now) {
      const highlight = new Highlight(now);
      highlight.priority = 1;
      CSS.highlights.set("find-current", highlight);
    }
    return () => {
      CSS.highlights.delete("find");
      CSS.highlights.delete("find-current");
    };
  }, [bar, query, index, text]);

  useLayoutEffect(() => {
    if (!bar) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [bar]);

  function open(mode: Bar["mode"]) {
    if (!bar) returnTo.current = document.activeElement;
    shouldScroll.current = true;
    setBar({ mode });
  }

  function close() {
    setBar(undefined);
    if (returnTo.current instanceof HTMLElement) returnTo.current.focus({ preventScroll: true });
  }

  function step(by: 1 | -1) {
    if (bar?.mode !== "find") return open("find");
    if (count === 0) return;
    shouldScroll.current = true;
    setIndex((current + by + count) % count);
  }

  function stepChange(by: 1 | -1) {
    const scroller = viewRef.current?.querySelector(".diff");
    if (!scroller) return;
    const starts = changeStarts(scroller);
    if (starts.length === 0) return;
    const box = scroller.getBoundingClientRect();
    const isVisible = (el: Element) => {
      const at = el.getBoundingClientRect();
      return at.bottom > box.top && at.top < box.bottom;
    };
    const last = starts.findIndex((el) => el === lastChange.current);
    let next: number;
    if (last >= 0 && isVisible(starts[last])) next = last + by;
    else {
      // 自分でスクロールしたあとは、前に跳んだ場所ではなく今見えている位置から探す
      const above = starts.filter((el) => el.getBoundingClientRect().top < box.top).length;
      next = by === 1 ? above : above - 1;
    }
    const start = starts[(next + starts.length) % starts.length];
    lastChange.current = start;
    start.scrollIntoView({ block: "center" });
    // 全体が画面に収まる差分ではスクロールしないので、どこへ移ったかを光らせて示す
    for (let el: Element | null = start; el?.matches(CHANGED); el = el.nextElementSibling)
      el.animate([{ boxShadow: "inset 0 0 0 100px rgb(242 204 96 / 0.35)" }, { boxShadow: "inset 0 0 0 100px transparent" }], 1000);
  }

  const handleKey = useEffectEvent((e: KeyboardEvent) => {
    const key = findKeyOf(e, PLATFORM);
    if (!key || (key === "goto" && diff)) return;
    if ((key === "nextChange" || key === "prevChange") && !diff) return;
    // Cmd の付かないキーはターミナルの中のプログラムも使う
    if (!e.metaKey && e.target instanceof Element && e.target.closest(".terminal")) return;
    e.preventDefault();
    if (key === "next") step(1);
    else if (key === "prev") step(-1);
    else if (key === "nextChange") stepChange(1);
    else if (key === "prevChange") stepChange(-1);
    else open(key);
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => handleKey(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function handleInputKey(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (isImeKey(e.nativeEvent)) return;
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (bar?.mode === "find") return step(e.shiftKey ? -1 : 1);
    const line = parseLine(e.currentTarget.value);
    if (line === undefined) return;
    setTarget({ line });
    close();
  }

  return (
    <div className="text-view" ref={viewRef}>
      {bar && (
        <div className="find-bar" role="search">
          {bar.mode === "find" ? (
            <>
              <input
                key="find"
                ref={inputRef}
                aria-label="ファイル内を検索"
                placeholder="検索"
                value={query}
                onChange={(e) => {
                  shouldScroll.current = true;
                  setQuery(e.target.value);
                  setIndex(0);
                }}
                onKeyDown={handleInputKey}
              />
              <span className="find-count" role="status">
                {query && (count === 0 ? "一致なし" : `${current + 1} / ${count}${count === MAX_MATCHES ? "+" : ""}`)}
              </span>
              <button type="button" aria-label="前の一致へ" disabled={count === 0} onClick={() => step(-1)}>
                ↑
              </button>
              <button type="button" aria-label="次の一致へ" disabled={count === 0} onClick={() => step(1)}>
                ↓
              </button>
            </>
          ) : (
            <input
              key="goto"
              ref={inputRef}
              aria-label="移動先の行番号"
              placeholder="行番号を入れて Enter"
              inputMode="numeric"
              onKeyDown={handleInputKey}
            />
          )}
          <button type="button" aria-label="検索欄を閉じる" onClick={close}>
            ×
          </button>
        </div>
      )}
      {view}
    </div>
  );
}
