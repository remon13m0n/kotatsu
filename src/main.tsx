import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { loadWorkspace, setAutoZukai } from "./ipc";
import { containSelection, releaseLostMouse } from "./selection";
import { parseWorkspace } from "./workspace";

// 画面を読み直すと自動図解のボタンはオフに戻るが、Rust 側は前の値のまま残り、見えないところで Haiku を動かし続ける。
// コンポーネントのマウントではなくページの読み込みごとに 1 回揃えればよいので、effect ではなくここで呼ぶ
void setAutoZukai(false);
containSelection();
releaseLostMouse();

// 前回のワークスペースを state の初期値にするため、読み終えてから描く。読めなくても空の画面で起動する
void loadWorkspace()
  .catch((err: unknown) => {
    console.error("前回のワークスペースを読めませんでした", err);
    return null;
  })
  .then((text) =>
    ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
      <React.StrictMode>
        <App saved={parseWorkspace(text)} />
      </React.StrictMode>,
    ),
  );
