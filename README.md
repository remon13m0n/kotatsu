# Kotatsu

キャラクターになりきった複数の Claude Code と、並んで話しながら作業するためのデスクトップターミナル。

## 画面構成

```
┌──────────────┬────────────────────────────────┐
│ [キャラ][Git] │ mio — claude │ kuro — claude    │ ← キャラのタブ
│              ├────────────────────────────────┤
│ TERMINALS    │                                │
│  mio  待機中  │   選択中キャラの claude         │
│  kuro 作業中  │   (xterm.js)                   │
│ + 呼ぶ        │                                │
│──────────────│                                │
│ 「吹き出し」   ├────────────────────────────────┤
│   立ち絵      │ zsh │ dev server │ +   (Ctrl+`) │ ← 自分用ターミナル
└──────────────┴────────────────────────────────┘
```

- 左サイドバーには2つのタブがある。
  - キャラクター: 一覧、状態、立ち絵、吹き出し
  - Git: status、stage 用のチェックボックス、graph、commit
- 右側には、選択中のキャラクターの claude を表示する。
- 下部パネルは自分用のターミナル。Ctrl+` で開閉する。
- エディタは内蔵しない。ターミナルに出たファイルパスをクリックすると Zed で開き、diff の中身も Zed で見る。

## キャラクター

`characters/<name>.md` が、そのキャラクターのペルソナになる。起動するときは次のコマンドを使う。

```bash
claude -n <name> --append-system-prompt-file characters/<name>.md --settings src-tauri/hooks.json
```

立ち絵は `characters/<name>_<state>.png` に置く（例: `mio_idle.png`）。

| 状態 | きっかけ | 表示 |
|---|---|---|
| idle | 起動直後 | 待機中 |
| thinking | UserPromptSubmit / PostToolUse | 考え中… |
| talking | thinking 中に PTY 出力がある | 話し中 |
| working | PreToolUse | 実行中のツール名 |
| waiting | Notification | 許可待ち |
| done | Stop | transcript の末尾の発言を吹き出しに出す |
| dead | プロセス終了 | 終了コードと、`claude --resume` で再起動するボタン |

```ts
export type CharacterStatus =
  | { kind: "idle" }
  | { kind: "thinking" }
  | { kind: "talking" }
  | { kind: "working"; tool: string }
  | { kind: "waiting" }
  | { kind: "done"; line: string }
  | { kind: "dead"; exitCode: number };
```

## 状態の受け取り方

1. アプリは `localhost:<port>/hook` で HTTP サーバーを立てる（tiny_http）。
2. 各 claude は、環境変数 `KOTATSU_CHAR` と `KOTATSU_PORT` を付けて起動する。
3. `hooks.json` の各 hook は、`curl localhost:$KOTATSU_PORT/hook` で hook の JSON を送る。
4. 受け取った Rust 側は、状態を更新してフロントへ通知する。

`--settings` で hook を注入するため、`~/.claude/settings.json` は書き換えない。

## 技術スタック

- Tauri v2（Rust）と React + TypeScript（Vite）
- ターミナル表示: `@xterm/xterm`, `@xterm/addon-fit`
- PTY: `portable-pty`。出力は `tauri::ipc::Channel` でフロントへ流し、単発の操作は `invoke` で呼ぶ。
- Rust は mise で管理する。パッケージ管理は pnpm。

## 開発

```bash
pnpm install
pnpm tauri dev
```

---

## 開発メモ（一時的。実装が追いついたらこのセクションごと削除してよい）

### 予定しているファイル構成

```
src/
  main.tsx, App.tsx
  types.ts          CharacterStatus など
  ipc.ts            invoke / Channel の薄いラッパー
  components/
    Terminal.tsx    xterm.js
    Sidebar.tsx
    Portrait.tsx    立ち絵 + 吹き出し
    GitPanel.tsx
src-tauri/
  src/
    main.rs         テンプレートのまま触らない
    lib.rs          コマンド登録
    pty.rs          PTY の起動・入出力・リサイズ
    hook_server.rs  hook を受ける HTTP サーバー
    git.rs          status / stage / commit
  hooks.json
```

### 実装の順番

1. PTY 1つと xterm.js でターミナルを1枚表示する。WebKit 上での xterm.js の描画を早めに確認する（小さいリスクとして残っている）。
2. hook の受信とサイドバーの状態表示
3. 複数キャラクターとタブの切り替え
4. 立ち絵と吹き出し
5. 自分用ターミナルパネル
6. Git タブ

### メモリが膨らまないための注意

- 膨らむ原因の多くはフロント側にある（scrollback、React state、画像）。
- scrollback は 1セル約12バイトなので、5000行程度で上限を設ける。
- フロー制御: xterm の `write` コールバックと `pty.pause()/resume()` を組み合わせる。
- useEffect の購読は必ず解除する。
- transcript は末尾だけを読む。ログやイベントはリングバッファに入れる。
- Rust のメモリ安全性は、データが際限なく溜まることまでは防がない。
- claude 本体（Bun 製）は1プロセスあたり 300〜600MB 使う。これはアプリ側では制御できない。

### 決めたことと理由

- Electron ではなく Tauri にした。起動速度とメモリで有利で、node-pty の electron-rebuild も不要になる。Rust の学習も兼ねている。
- ブラウザ版や tmux 版ではなく、Zed 風のデスクトップアプリにした。
- Git の機能は入れる。普段の作業をこのアプリで完結させる前提だから。diff の中身は Zed で見る。
- 名前は kotatsu。同名の漫画リーダーがあるが、ターミナルアプリとはかぶらない。
- 配布はまだ考えない。将来は Homebrew cask で配る想定。
- 画面モック: https://claude.ai/artifact/3pTHXb5vrAmj1Mo6sJqSPg

### 未解決

- `open -a Kotatsu --args <dir>` で起動する場合、アプリがすでに起動していると引数が渡らない。
