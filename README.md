# Kotatsu

キャラクターになりきった Claude Code と、複数のプロジェクトを並べて話しながら作業するためのデスクトップターミナル。

## 画面構成

```
┌───────────────────────────────────────────────────┐
│ ● workflow ⎇ feature/…                            │ ← 選択中のプロジェクト
├──────────────────┬────────────────────────────────┤
│ [プロジェクト][Git]│                                │
│                  │                                │
│ ▼ kotatsu        │   選択中プロジェクトの mio の    │
│    mio  考え中…  │   claude (xterm.js)            │
│ ▼ workflow       │                                │
│    mio  話し中   │                                │
│ + プロジェクトを開く│                                │
│──────────────────├────────────────────────────────┤
│ 「吹き出し」       │ workflow │ zsh │ dev server │ + │ ← 自分用ターミナル
│   立ち絵          │                    (Ctrl+`)    │
└──────────────────┴────────────────────────────────┘
```

- キャラクターはアプリ全体で mio 1 人。開いたプロジェクトごとに mio の claude が 1 つずつ動く。
- 左サイドバーには2つのタブがある。
  - プロジェクト: プロジェクトごとの色付きグループ（折りたためる）、各プロジェクトの mio の状態、立ち絵、吹き出し
  - Git: status、stage 用のチェックボックス、graph、commit
- 左サイドバーで選んだプロジェクトに合わせて、右側の claude、下部パネル、Git タブ、立ち絵が切り替わる。
- 下部パネルはプロジェクトごとの自分用ターミナル。Ctrl+` で開閉する。
- エディタは内蔵しない。ターミナルに出たファイルパスをクリックすると Zed で開き、diff の中身も Zed で見る。
- 画面の詳細は [docs/mock.html](docs/mock.html) を正とする。

## キャラクター

`characters/<name>.md` が、そのキャラクターのペルソナになる。起動するときは次のコマンドを使う。

```bash
claude -n <name> --append-system-prompt-file characters/<name>.md --settings src-tauri/hooks.json
```

立ち絵は `characters/<name>_<state>.png` に置く（例: `mio_idle.png`）。

| 状態 | きっかけ | 表示 |
|---|---|---|
| idle | 起動直後 | 待機中 |
| thinking | UserPromptSubmit / PostToolUse | 考え中… と経過秒数 |
| talking | thinking 中に PTY 出力がある | 話し中 |
| working | PreToolUse | 実行中のツール名と引数 |
| waiting | Notification | 許可待ち（一覧で目立たせる） |
| done | Stop | transcript の末尾の発言を吹き出しに出す。完了バッジはそのプロジェクトを選んだら消す |
| dead | プロセス終了 | 停止と終了コードを表示するだけ |

```ts
export type CharacterStatus =
  | { kind: "idle" }
  | { kind: "thinking"; since: number }
  | { kind: "talking" }
  | { kind: "working"; tool: string; input: string }
  | { kind: "waiting" }
  | { kind: "done"; line: string }
  | { kind: "dead"; exitCode: number };
```

## 状態の受け取り方

1. アプリは `localhost:<port>/hook` で HTTP サーバーを立てる（tiny_http）。
2. 各 claude は、どのプロジェクトのものかを示す環境変数 `KOTATSU_PROJECT` と `KOTATSU_PORT` を付けて起動する。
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
3. 複数プロジェクトとその切り替え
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
- 画面モック: [docs/mock.html](docs/mock.html)。見た目の判断はこれを正とし、決まっていない点は末尾の「決めたいこと」に集める。

### 未解決

- `open -a Kotatsu --args <dir>` で起動する場合、アプリがすでに起動していると引数が渡らない。
