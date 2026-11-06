# Kotatsu

キャラクターになりきった Claude Code と、複数のプロジェクトを並べて話しながら作業するためのデスクトップターミナル。

## 画面構成

```
┌───────────────────────────────────────────────────┐
│ ● workflow ⎇ feature/…                            │ ← 選択中のプロジェクト
├──────────────────┬────────────────────────────────┤
│ [プロジェクト][Git]│                                │
│                  │                                │
│ ▼ kotatsu        │   選んだ claude                │
│  PTY のテスト 考え中…│   (xterm.js)                   │
│ ▼ workflow       │                                │
│  削除の調査  話し中 │                                │
│ + プロジェクトを開く│                                │
│──────────────────├────────────────────────────────┤
│ 「吹き出し」       │ workflow │ zsh │ dev server │ + │ ← 自分用ターミナル
│   立ち絵          │                    (Ctrl+`)    │
└──────────────────┴────────────────────────────────┘
```

- キャラクターはアプリ全体で shizuku 1 人。1 つのプロジェクトで claude をいくつでも開ける。作業場所は分けないので、編集がぶつかる作業は git worktree などで分ける。
- 左サイドバーには2つのタブがある。
  - プロジェクト: プロジェクトごとの色付きグループ（折りたためる）。中に claude が並び、各行は claude が付けるタイトルと状態を出す。立ち絵、吹き出し
  - Git: status、stage 用のチェックボックス、graph、commit
- 左サイドバーで選んだ claude が右側に出る。下部パネルと Git タブはその claude のプロジェクトに、立ち絵はその claude に切り替わる。
- 下部パネルはプロジェクトごとの自分用ターミナル。Ctrl+` で開閉する。
- エディタは内蔵しない。ターミナルに出たファイルパスをクリックすると Zed で開き、diff の中身も Zed で見る。
- サイドバー右上の「キャラ オン／オフ」で、これから開く claude にペルソナを付けるかを選ぶ（選択は次回の起動でも使う）。オフで開いた claude には一覧に「キャラなし」の印を出す。キャラ付けでエージェントの性能が落ちるという研究があるため、大事な作業ではキャラを外せるようにする。ペルソナ自体にも、口調は会話の文だけに使い、技術的な説明や不確かなことは省略しないと書いておく。
- 立ち絵は「立ち絵」と「顔文字」の表示を切り替えられる。キャラクター名とあいさつは `src/character.ts` で決める。
- 画面の詳細は [docs/mock.html](docs/mock.html) を正とする。

## ショートカットキー

| キー | 動作 |
|---|---|
| ``Ctrl+` `` | 下部パネルを開閉する |
| Ctrl+; | claude と自分用ターミナルの間でフォーカスを移す。パネルが閉じていれば開く |
| Cmd+1〜9 | フォーカスのある側（claude なら選択中プロジェクトの claude、自分用ターミナルならそのタブ）の N 番目に切り替える |
| Cmd+Ctrl+1〜9 | N 番目のプロジェクトに切り替え、そのプロジェクトで最後に選んでいた claude を出す。claude が 1 つもなければ新しく開く |
| Cmd+N | フォーカスのある側に、選択中プロジェクトのターミナルを新しく開く |
| Cmd+W | フォーカスのあるターミナルを閉じる。claude が作業中（考え中・話し中・実行中・許可待ち）なら確認を出す |
| Cmd+O | 「+ プロジェクトを開く」と同じ |
| Cmd+Ctrl+G | 左サイドバーのプロジェクトタブと Git タブを切り替える |

macOS 既定メニューの「ウインドウを閉じる」が Cmd+W を先に取ってしまうため、メニューからは外す。

## キャラクター

`characters/<name>.md` が、そのキャラクターのペルソナになる。起動するときは次のコマンドを使う。

```bash
claude --append-system-prompt-file characters/<name>.md --settings '<hook 設定の JSON>'
```

立ち絵は `characters/<name>_<state>.png` か `.svg` に置く（例: `shizuku_idle.svg`）。ない状態は顔文字の仮枠になる。

| 状態 | きっかけ | 表示 |
|---|---|---|
| idle | 起動直後 | 待機中 |
| thinking | UserPromptSubmit / PostToolUse | 考え中… と経過秒数 |
| talking | 未実装（判定方法が未定。mock の「決めたいこと」） | 話し中 |
| working | PreToolUse | 実行中のツール名と引数 |
| waiting | Notification | 許可待ち（一覧で目立たせる） |
| done | Stop | transcript の末尾の発言を吹き出しに出す。完了バッジは、その claude に切り替えるか、そのターミナルでキーを打つ・クリックする・ホイールでスクロールすると消す。選んでいる claude にも付く |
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

1. アプリは起動時に `127.0.0.1` の空いているポートで HTTP サーバーを立てる（tiny_http）。
2. claude を起動するときに、hook 設定の JSON を組み立てて `--settings` に文字列で渡す。各 hook は `type: "http"` で、URL は `http://127.0.0.1:<port>/hook/<PTY の ID>`。
3. 受け取った Rust 側は、URL の ID で送り元の claude を見分け、`status` イベントでフロントへ通知する。

hook 設定をファイルにしないのは、claude をプロジェクトのディレクトリで起動するため相対パスが解決できないから。`--settings` で注入するので、`~/.claude/settings.json` は書き換えない。

| hook | 状態 | 使う入力 |
|---|---|---|
| UserPromptSubmit / PostToolUse | thinking | なし（受け取った時刻を `since` にする） |
| PreToolUse | working | `tool_name` と、`tool_input` の `command` / `file_path` / `pattern` / `url` / `description` のうち最初にあるもの |
| Notification（`permission_prompt` のみ） | waiting | なし |
| Stop | done | `last_assistant_message` |
| （PTY のプロセス終了） | dead | 終了コード |

## 構成図

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/architecture-dark.png">
  <img src="docs/architecture.png" alt="Kotatsu の構成図。キー入力は xterm.js から PTY を通って Claude Code に届き、Claude Code の hook が tiny_http を通って React の表示に返る" width="100%">
</picture>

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
