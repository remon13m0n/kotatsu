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
  - プロジェクト: プロジェクトごとの色付きグループ（折りたためる）。中に claude が並び、各行は claude が付けるタイトルと状態を出す。claude を右クリックすると、メニューから閉じられる。下に立ち絵と吹き出しを出す
  - Git: status、stage 用のチェックボックス、graph、commit。ファイル名をクリックすると、HEAD との差分を Zed で開く
- 左サイドバーで選んだ claude が中央に出る。下部パネルと Git タブはその claude のプロジェクトに、立ち絵はその claude に切り替わる。
- 下部パネルはプロジェクトごとの自分用ターミナル。Ctrl+` で開閉する。タブ名には zsh のカレントディレクトリと実行中のコマンドが出る。文字を選択するとコピーされる。
- 右側の図解ペインは、上部の「図解」ボタンで開閉する。詳しくは「図解」の節を参照。
- エディタは内蔵しない。ターミナルに出たファイルパスや URL は Cmd+クリックで開く。ファイルは Zed で、URL は既定のブラウザで開く。相対パスはプロジェクトのフォルダから探し、実在するファイルだけをリンクにする。
- サイドバー右上の「キャラ オン／オフ」で、これから開く claude にペルソナを付けるかを選ぶ（選択は次回の起動でも使う）。オフで開いた claude には一覧に「キャラなし」の印を出す。キャラ付けでエージェントの性能が落ちるという研究があるため、大事な作業ではキャラを外せるようにする。ペルソナ自体にも、口調は会話の文だけに使い、技術的な説明や不確かなことは省略しないと書いておく。
- 立ち絵は「立ち絵」と「顔文字」の表示を切り替えられる（選択は次回の起動でも使う）。キャラクター名とあいさつは `src/character.ts` で決める。
- `/exit` などで正常に終えた（終了コード 0 の）claude は、サイドバーから自動で閉じる。異常終了した claude は、エラーを読めるよう残す。
- 画面の見た目は [docs/mock.html](docs/mock.html) を正とする。図解ペインは mock にない。

## ショートカットキー

| キー | 動作 |
|---|---|
| ``Ctrl+` `` | 下部パネルを開閉する |
| Ctrl+; | claude と自分用ターミナルの間でフォーカスを移す。パネルが閉じていれば開く |
| Cmd+1〜9 | フォーカスのある側（claude なら選択中プロジェクトの claude、自分用ターミナルならそのタブ）の N 番目に切り替える |
| Cmd+Ctrl+1〜9 | N 番目のプロジェクトに切り替え、そのプロジェクトで最後に選んでいた claude を出す。claude が 1 つもなければ新しく開く |
| Cmd+N | フォーカスのある側に、選択中プロジェクトのターミナルを新しく開く |
| Cmd+W | フォーカスのあるターミナルを閉じる。claude が作業中（考え中・話し中・実行中・許可待ち）なら確認を出す。claude を 1 つも選んでいなければ、プロジェクトを閉じる |
| Cmd+O | 「+ プロジェクトを開く」と同じ |
| Cmd+Ctrl+G | 左サイドバーのプロジェクトタブと Git タブを切り替える |
| Shift+Enter | claude の入力欄で改行する |
| Option+←／→ | 単語単位でカーソルを動かす |

macOS 既定メニューの「ウインドウを閉じる」が Cmd+W を先に取ってしまうため、メニューからは外している。

## キャラクター

`characters/<name>.md` が、そのキャラクターのペルソナになる。claude はプロジェクトのフォルダで、ログインシェルを通して次のように起動する。mise などがプロジェクトごとに切り替える node のバージョンを、claude にも使わせるため。

```bash
$SHELL -ilc 'exec claude "$@"' claude \
  --append-system-prompt-file characters/<name>.md \
  --settings '<hook 設定の JSON>'
```

「キャラ オフ」で開いたときは `--append-system-prompt-file` を付けない。どちらの場合も環境変数 `KOTATSU=1` を渡す。

立ち絵は `characters/<name>_<state>.png` か `.svg` に置く（例: `shizuku_idle.png`）。ない状態は顔文字の仮枠になる。

| 状態 | きっかけ | 表示 |
|---|---|---|
| idle | 起動直後 | 待機中 |
| thinking | UserPromptSubmit / PostToolUse | 考え中… と経過秒数 |
| talking | 未実装（判定方法が未定。mock の「決めたいこと」） | 話し中 |
| working | PreToolUse | 実行中のツール名と引数 |
| waiting | Notification | 許可待ち（一覧で目立たせる） |
| done | Stop | 最後の返答の最初の段落を吹き出しに出し、一覧に完了の印（✓）を付ける。印は、その claude を選ぶか、そのターミナルでキーを打つ・クリックする・ホイールでスクロールすると消える。選んでいる claude にも付く |
| dead | プロセス終了 | 停止と終了コードを表示する。終了コード 0 なら claude を閉じる |

中断や rewind では Stop が届かないことがある。そのため、考え中・実行中のまま claude のタイトルが入力待ちの記号（✳）に戻ったら、待機中として扱う。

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

1. アプリは起動時に `127.0.0.1` の空いているポートで HTTP サーバーを立てる（tiny_http）。同時に、起動ごとに変わる合言葉（128 ビットの乱数）を作る。
2. claude を起動するときに、hook 設定の JSON を組み立てて `--settings` に文字列で渡す。各 hook は `type: "http"` で、URL は `http://127.0.0.1:<port>/hook/<合言葉>/<PTY の ID>`。
3. 受け取った Rust 側は、合言葉が合わないリクエストを本文を読まずに 404 で返す。合えば URL の ID で送り元の claude を見分け、`status` イベントでフロントへ通知する。

hook 設定をファイルにしないのは、claude をプロジェクトのディレクトリで起動するため相対パスが解決できないから。`--settings` で注入するので、`~/.claude/settings.json` は書き換えない。

| hook | 状態 | 使う入力 |
|---|---|---|
| UserPromptSubmit / PostToolUse | thinking | なし（受け取った時刻を `since` にする） |
| PreToolUse | working | `tool_name` と、`tool_input` の `command` / `file_path` / `pattern` / `url` / `description` のうち最初にあるもの |
| Notification（`permission_prompt` のみ） | waiting | なし |
| Stop | done | `last_assistant_message` |
| （PTY のプロセス終了） | dead | 終了コード |

## 図解

claude の長い返答を、図解した HTML にして右のペインに出す。図解は claude ごとに持ち、選んでいる claude の図解を表示する。図解の作り方は2つある。

- claude に `/zukai` で頼む。`/zukai` skill は `KOTATSU` 環境変数があるとブラウザを開かず、`~/explainers/` に HTML を書くだけにする。kotatsu は PostToolUse の hook で書き込み先を覚え、Stop の hook で読み込んで表示する
- 上部の「自動図解」をオンにする。1000 文字以上の返答が終わるたびに、裏で Haiku（`claude -p --model haiku`）に図解させ、書けた分から表示する。オンにした時点で、選んでいる claude に図解がなければ、直前の返答も図解する。Haiku の利用分が増えるので、起動するたびにオフから始める

自動図解は `~/.claude/skills/zukai/` の `SKILL.md`（手順）と `style.css`（見た目）を読んでプロンプトを組み立てる。どちらもないと図解は作れない。

選んでいる claude の図解が届き始めると、図解ペインが閉じていても開く。書いている途中で閉じたときは、続きが届いても開き直さない。ペインの幅は、左端をドラッグするか、左端にフォーカスして ←／→ キーで変えられる。

## セキュリティ

claude の返答や図解には、リポジトリや Web ページから紛れ込んだ指示が混ざりうる。kotatsu は次のように扱う。

- hook サーバーは、合言葉の付いた URL からのリクエストだけを受け付ける。ブラウザで開いたページからも `127.0.0.1` へは POST できるため
- 図解は `sandbox=""` の iframe に出し、スクリプトを動かさない。HTML の doctype の直後に CSP を入れ、画像は `data:` 以外を読み込ませない
- WebView の中で移動できるのはアプリ自身のページと図解（srcdoc）だけにする。図解の中のリンクをクリックしても、外部の URL へは移動しない
- 裏で図解を作る Haiku には、ツールも MCP サーバーも渡さず、利用者の設定ファイルも読ませない
- git は `-c core.fsmonitor=false` を付けて呼ぶ。開いたリポジトリの `.git/config` に書かれた fsmonitor のコマンドを、状態の読み取りのたびに実行しないため
- ターミナルに出た `/net/` 以下のパスは、実在するかを確かめない。macOS の autofs がそのホストへ接続しにいくため

## 構成図

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/architecture-dark.png">
  <img src="docs/architecture.png" alt="Kotatsu の構成図。キー入力は xterm.js から PTY を通って Claude Code に届き、Claude Code の hook が tiny_http を通って React の表示に返る" width="100%">
</picture>

## ファイル構成

```
src/
  main.tsx, App.tsx    起動とアプリ全体の状態
  types.ts             CharacterStatus など
  ipc.ts               invoke / Channel / イベントの薄いラッパー
  character.ts         キャラクター名とあいさつ
  git.ts               git status / numstat の出力の解析
  links.ts             ターミナルの行からパスと URL を探す
  shortcuts.ts         キー入力とショートカットの対応
  components/
    Terminal.tsx       xterm.js と PTY
    Sidebar.tsx        プロジェクトと claude の一覧
    Portrait.tsx       立ち絵と吹き出し
    GitPanel.tsx       Git タブ
    ShellPanel.tsx     自分用ターミナルのパネル
    ExplainerPane.tsx  図解ペイン
src-tauri/src/
  main.rs              テンプレートのまま触らない
  lib.rs               コマンドとメニューの登録、起動時の PATH の取り込み
  pty.rs               PTY の起動・入出力・リサイズ
  hook_server.rs       hook を受ける HTTP サーバー
  explainer.rs         図解の表示と、Haiku による自動図解
  git.rs               status / stage / commit
  zed.rs               Zed でファイルや差分を開く
characters/            ペルソナと立ち絵
```

## 技術スタック

- Tauri v2（Rust）と React 19 + TypeScript（Vite）
- ターミナル表示: `@xterm/xterm`, `@xterm/addon-fit`
- PTY: `portable-pty`。出力は `tauri::ipc::Channel` でフロントへ流し、単発の操作は `invoke` で呼ぶ。書き込みは PTY ごとの専用スレッドに任せ、子プロセスが入力を読まない間もメインスレッドを止めない
- Rust は mise で管理する。パッケージ管理は pnpm。

## 開発

必要なもの:

- macOS
- Claude Code（ログインシェルで `claude` が使えること）
- Zed（ファイルや差分を開くときだけ）
- `~/.claude/skills/zukai/`（図解を使うときだけ）

```bash
pnpm install
pnpm tauri dev                     # 開発版を起動する
pnpm test                          # フロントのテスト
(cd src-tauri && cargo test)       # Rust のテスト
pnpm install-app                   # リリース版をビルドして /Applications に入れる
```

## 既知の制限

- キャラクター定義は、ビルドしたマシン上のリポジトリの `characters/` を直接読む。ほかのマシンに配ると読めない。
- claude の起動に sh 系の書き方（`"$@"`）を使っているため、ログインシェルが fish だと claude を起動できない。
- 自分用ターミナルで `cd` した先の相対パスは、Cmd+クリックで開けない。相対パスはプロジェクトのフォルダから探すため。
- PTY の出力にフロー制御がない。大量の出力が続くと、フロント側の描画が追いつかないことがある。
- `open -a Kotatsu --args <dir>` で起動する場合、アプリがすでに起動していると引数が渡らない。
- claude 本体は 1 プロセスあたり 300〜600MB 使う。これはアプリ側では制御できない。

## 設計の判断

- Electron ではなく Tauri にした。起動速度とメモリで有利で、node-pty の electron-rebuild も不要になる。Rust の学習も兼ねている。
- ブラウザ版や tmux 版ではなく、Zed 風のデスクトップアプリにした。
- Git の機能は入れる。普段の作業をこのアプリで完結させる前提だから。diff の中身は Zed で見る。
- git は git2 クレートではなく CLI を呼ぶ。libgit2 のビルドが重く、利用者の `.gitconfig` や hook の扱いも本物の git とずれるため。
- 名前は kotatsu。同名の漫画リーダーがあるが、ターミナルアプリとはかぶらない。
- 配布はまだ考えない。将来は Homebrew cask で配る想定。
