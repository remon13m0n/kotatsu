import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { setAutoZukai } from "./ipc";
import { containSelection } from "./selection";

// 画面を読み直すと自動図解のボタンはオフに戻るが、Rust 側は前の値のまま残り、見えないところで Haiku を動かし続ける。
// コンポーネントのマウントではなくページの読み込みごとに 1 回揃えればよいので、effect ではなくここで呼ぶ
void setAutoZukai(false);
containSelection();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
