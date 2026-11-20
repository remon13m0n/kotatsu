import { marked } from "marked";

// iframe の中には親画面の CSS 変数が届かないので、App.css の色をそのまま書く。
// スクロールは外側の要素に任せるので、iframe の中ではスクロールさせない。
// sandbox は外部の画像の読み込みを止めないので、開いたことや IP が外へ漏れないよう CSP で塞ぐ（図解と同じ）
const STYLE = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<style>
html { overflow: hidden; }
body { margin: 0; padding: 12px 16px; background: #0E1014; color: #D7DAE0; font: 14px/1.7 -apple-system, "Hiragino Sans", sans-serif; }
a { color: #F5A35C; }
code, pre { font-family: Menlo, monospace; font-size: 12px; }
pre { padding: 8px 12px; overflow: auto; background: #16191F; }
table { border-collapse: collapse; }
th, td { padding: 4px 8px; border: 1px solid #2A2E37; }
img { max-width: 100%; height: auto; }
</style>`;

// shortcut: mermaid の図は描かずコードのまま出す。描くなら mermaid を本体の画面から切り離した sandbox で動かす
export function renderMarkdown(text: string): string {
  return STYLE + marked.parse(text, { async: false });
}
