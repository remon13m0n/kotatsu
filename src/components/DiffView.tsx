import { Fragment, useMemo, type CSSProperties } from "react";
import { parseDiff, type DiffLine } from "../diff";

const SIGN = { add: "+", del: "-", ctx: " " } as const;

function Text({ line }: { line: DiffLine }) {
  if (!line.changed) return line.text || " ";
  const parts = [];
  let pos = 0;
  for (const [start, end] of line.changed) {
    parts.push(line.text.slice(pos, start), <mark key={start}>{line.text.slice(start, end)}</mark>);
    pos = end;
  }
  parts.push(line.text.slice(pos));
  return parts;
}

export function DiffView({ text }: { text: string }) {
  const files = useMemo(() => parseDiff(text), [text]);
  if (files.length === 0) return <p className="explainer-empty">差分はありません。</p>;
  const lastNo = Math.max(
    1,
    ...files.flatMap((f) => f.hunks.flatMap((h) => h.lines.map((l) => Math.max(l.old ?? 0, l.new ?? 0)))),
  );

  return (
    <div className="diff" style={{ "--no-width": `${String(lastNo).length + 1}ch` } as CSSProperties}>
      {files.map((f) => (
        <section key={f.path}>
          {files.length > 1 && <h3 className="diff-file">{f.path}</h3>}
          {f.note && <p className="explainer-empty">{f.note}</p>}
          {f.hunks.map((h, i) => (
            <Fragment key={i}>
              <div className="diff-hunk">{h.header || "⋯"}</div>
              {h.lines.map((l, j) => (
                <div key={j} className="diff-line" data-kind={l.kind}>
                  <span className="diff-no">{l.old}</span>
                  <span className="diff-no">{l.new}</span>
                  <span className="diff-sign">{SIGN[l.kind]}</span>
                  <span className="diff-text">
                    <Text line={l} />
                  </span>
                </div>
              ))}
            </Fragment>
          ))}
        </section>
      ))}
    </div>
  );
}
