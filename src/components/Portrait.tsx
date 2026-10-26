import type { CharacterStatus } from "../types";

type Kind = CharacterStatus["kind"];

// 立ち絵がまだない状態でも区別できるよう、状態ごとの顔文字を代わりに出す
export const FACES: Record<Kind, string> = {
  idle: "(・ω・)",
  thinking: "(－_－)",
  talking: "(＾▽＾)",
  working: "(•̀ᴗ•́)و",
  waiting: "(・_・?)",
  done: "(＾ω＾)",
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

const IMAGES = import.meta.glob<string>("../../characters/*.png", {
  eager: true,
  query: "?url",
  import: "default",
});

type Props = { status: CharacterStatus; project: string; line?: string };

export function Portrait({ status, project, line }: Props) {
  const file = `mio_${status.kind}.png`;
  const src = IMAGES[`../../characters/${file}`];

  return (
    <figure className="portrait" data-kind={status.kind} aria-label="mio の立ち絵">
      {line && <p className="bubble">{line}</p>}
      {src ? (
        <img className="portrait-image" src={src} alt="" />
      ) : (
        <div className="portrait-image portrait-placeholder">
          <span className="portrait-face">{FACES[status.kind]}</span>
          <span className="portrait-file">[立ち絵 {file}]</span>
        </div>
      )}
      <figcaption className="portrait-caption">
        <span className="portrait-name">mio</span>
        <span>
          {project} · {LABELS[status.kind]}
        </span>
      </figcaption>
    </figure>
  );
}
