import { useEffect, useState } from "react";
import { CHARACTER } from "../character";
import type { Agent, CharacterStatus } from "../types";

type Kind = CharacterStatus["kind"];

// 立ち絵がまだない状態でも区別できるよう、状態ごとの顔文字を代わりに出す
const FACES: Record<Kind, string> = {
  idle: "(-ω-)",
  thinking: "(｡-_-｡)",
  talking: "(´-ω-`)",
  working: "(¬_¬)",
  waiting: "(・_・)?",
  done: "(-_-)b",
  dead: "(×_×)",
};

// サイドバーの一覧は 44px 四方の枠に 10px で出すので、どのコマも 8 文字程度に収める
// 中央寄せで顔が左右にずれないよう、末尾を空白で埋めて文字数を揃える
const FRAMES: Partial<Record<Kind, readonly string[]>> = {
  thinking: ["(｡-_-｡)  ", "(｡-_-｡). ", "(｡-_-｡).."],
  working: ["φ(¬_¬)  ", "φ(¬_¬)ｶ ", "φ(¬_¬)ｶﾘ"],
};
const FRAME_MS = 400;

function useFace(kind: Kind): string {
  const frames = FRAMES[kind];
  const [tick, setTick] = useState(0);
  useEffect(() => {
    // 位置が動かず文字が差し替わるだけで酔いの原因にならないので、視差効果を減らす設定でも止めない
    if (!frames) return;
    const id = setInterval(() => setTick((n) => n + 1), FRAME_MS);
    return () => clearInterval(id);
  }, [frames]);
  return frames ? frames[tick % frames.length] : FACES[kind];
}

// 一覧の行ごとに useFace を呼ぶにはフックの置き場所になるコンポーネントが要る
export function Face({ kind }: { kind: Kind }) {
  return <>{useFace(kind)}</>;
}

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
  persona: boolean;
  agent: Agent;
  line?: string;
  style: PortraitStyle;
  onToggleStyle: () => void;
};

export function Portrait({ status, persona, agent, line, style, onToggleStyle }: Props) {
  const name = persona ? CHARACTER : agent;
  const base = `../../characters/${CHARACTER}_${status.kind}`;
  const file = `${CHARACTER}_${status.kind}.png`;
  const face = useFace(status.kind);
  const src = style === "illust" ? (IMAGES[`${base}.png`] ?? IMAGES[`${base}.svg`]) : undefined;

  return (
    <figure className="portrait" data-kind={status.kind} aria-label={`${name} の立ち絵`}>
      {src ? (
        <img className="portrait-image" src={src} alt="" />
      ) : (
        <div className="portrait-image portrait-placeholder" data-style={style}>
          <span className="portrait-face">{face}</span>
          {style === "illust" && <span className="portrait-file">[立ち絵 {file}]</span>}
        </div>
      )}
      {line && (
        <p className="bubble">
          <span className="bubble-text">{bubbleText(line)}</span>
        </p>
      )}
      <figcaption className="portrait-caption">
        <span className="portrait-name" data-persona={persona}>
          {name}
        </span>
        <span>{LABELS[status.kind]}</span>
        <button type="button" className="portrait-style" onClick={onToggleStyle}>
          {style === "illust" ? "顔文字にする" : "立ち絵にする"}
        </button>
      </figcaption>
    </figure>
  );
}
