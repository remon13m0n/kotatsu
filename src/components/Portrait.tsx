import { CHARACTER } from "../character";
import type { CharacterStatus } from "../types";

type Kind = CharacterStatus["kind"];

// 立ち絵がまだない状態でも区別できるよう、状態ごとの顔文字を代わりに出す
export const FACES: Record<Kind, string> = {
  idle: "(-ω-)",
  thinking: "(｡-_-｡)",
  talking: "(´-ω-`)",
  working: "(¬_¬)",
  waiting: "(・_・)?",
  done: "(-_-)b",
  dead: "(×_×)",
};

const LABELS: Record<Kind, string> = {
  idle: "待機中",
  thinking: "考え中",
  talking: "話し中",
  working: "作業中",
  waiting: "許可待ち",
  done: "完了",
  dead: "停止",
};

const IMAGES = import.meta.glob<string>("../../characters/*.{png,svg}", {
  eager: true,
  query: "?url",
  import: "default",
});

// 職場などで立ち絵を出したくないときのために、顔文字だけの表示も選べる
export type PortraitStyle = "illust" | "kaomoji";

// 返答の全文はターミナルで読めるので、吹き出しには最初の段落だけを Markdown の記号を外して出す
function bubbleText(line: string): string {
  const first = line.trim().split(/\n\s*\n/)[0];
  return first.replace(/\*\*|__|`/g, "").replace(/\s+/g, " ");
}

type Props = {
  status: CharacterStatus;
  project?: string;
  line?: string;
  style: PortraitStyle;
  onToggleStyle: () => void;
};

export function Portrait({ status, project, line, style, onToggleStyle }: Props) {
  const base = `../../characters/${CHARACTER}_${status.kind}`;
  const file = `${CHARACTER}_${status.kind}.png`;
  const src = style === "illust" ? (IMAGES[`${base}.png`] ?? IMAGES[`${base}.svg`]) : undefined;

  return (
    <figure className="portrait" data-kind={status.kind} aria-label={`${CHARACTER} の立ち絵`}>
      {src ? (
        <img className="portrait-image" src={src} alt="" />
      ) : (
        <div className="portrait-image portrait-placeholder" data-style={style}>
          <span className="portrait-face">{FACES[status.kind]}</span>
          {style === "illust" && <span className="portrait-file">[立ち絵 {file}]</span>}
        </div>
      )}
      {line && (
        <p className="bubble">
          <span className="bubble-text">{bubbleText(line)}</span>
        </p>
      )}
      <figcaption className="portrait-caption">
        <span className="portrait-name">{CHARACTER}</span>
        <span>
          {project && `${project} · `}
          {LABELS[status.kind]}
        </span>
        <button type="button" className="portrait-style" onClick={onToggleStyle}>
          {style === "illust" ? "顔文字にする" : "立ち絵にする"}
        </button>
      </figcaption>
    </figure>
  );
}
