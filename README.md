<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" alt="Kotatsu のアイコン" width="128">
</p>

# Kotatsu

キャラクターになりきった Claude Code と、複数のワークスペースを並べて話しながら作業するためのデスクトップターミナル。

## 画面構成

<img src="docs/screenshot.png" alt="Kotatsu の画面。左にワークスペースごとの claude の一覧と立ち絵、中央に選んだ claude のターミナル、その下に自分用ターミナル、右に図解のペインが並ぶ" width="100%">

- キャラクターはアプリ全体で shizuku 1 人。1 つのワークスペースで claude や codex のセッションをいくつでも開ける。作業場所は分けないので、編集がぶつかる作業は git worktree などで分ける。
- 左サイドバーの幅は、右端をドラッグするか、右端にフォーカスして ←／→ キーで変えられる。
- 左サイドバーには3つのタブがある。
  - ワークスペース: ワークスペースごとの色付きグループ（折りたためる）。中にセッションが並び、各行は CLI が付けるタイトルと状態を出す。claude と codex の両方が入っているときは、各行に CLI 名の印を付ける。セッションを右クリックすると、メニューから閉じられる。ワークスペースは見出しを、セッションは行をドラッグして並べ替えられる。並び順は次回の起動でも使い、セッションを別のワークスペースへは移せない。下に立ち絵と吹き出しを出す
  - ファイル: ワークスペースのファイルツリー。git が管理するファイルと、.gitignore で除外されていない未追跡のファイルを出す。クリックすると中身を右ペインに出す
  - Git: status、stage 用のチェックボックス、graph、commit。ファイル名をクリックすると HEAD との差分を、graph の行をクリックするとそのコミットの差分を右ペインに出す。差分は行番号を付け、1 行だけ書き換えた行は変わった文字を強調する
- 左サイドバーで選んだセッションが中央に出る。下部パネルと Git タブはそのセッションのワークスペースに、立ち絵はそのセッションに切り替わる。
- 下部パネルはワークスペースごとの自分用ターミナル。Ctrl+` で開閉する。タブ名には zsh のカレントディレクトリと実行中のコマンドが出る。文字を選択するとコピーされる。
- 右側のペインは上部の「右ペイン」ボタンで開閉する。中は「図解」と「開いたファイル・差分」のタブに分かれ、ファイルのタブは最後に開いた 1 つだけを出す。ペインを閉じても開いたファイルは覚えていて、開き直すと同じタブに戻る。図解は「図解」の節を参照。
- エディタは内蔵しない。ファイルは右ペインで読むだけにし、変更は claude に任せる。ターミナルに出たファイルパスや URL は macOS では Cmd+クリック、Linux では Ctrl+クリックで開く。ファイルは右ペインに、URL は既定のブラウザで開く。相対パスはワークスペースのフォルダから探し、実在するファイルだけをリンクにする。1MB を超えるファイルとテキストでないファイルは表示しない。
- 立ち絵の下にある「キャラ オン／オフ」で、これから開くセッションにペルソナを付けるかを選ぶ（既定はオフ。選択は次回の起動でも使う）。立ち絵の下には、キャラ付きのセッションならキャラ名、キャラなしなら CLI 名を出す。キャラ付けでエージェントの性能が落ちるという研究があるため、大事な作業ではキャラを外せるようにする。ペルソナ自体にも、口調は会話の文だけに使い、技術的な説明や不確かなことは省略しないと書いておく。
- 立ち絵は「立ち絵」と「顔文字」の表示を切り替えられる（選択は次回の起動でも使う）。キャラクター名とあいさつは `src/character.ts` で決める。
- `/exit` などで正常に終えた（終了コード 0 の）セッションは、サイドバーから自動で閉じる。異常終了したセッションは、エラーを読めるよう残す。
- 画面の見た目は [docs/mock.html](docs/mock.html) を正とする。図解ペインは mock にない。

## ショートカットキー

| macOS | Linux | 動作 |
|---|---|---|
| ``Ctrl+` `` | ``Ctrl+` `` | 下部パネルを開閉する |
| Ctrl+; | Ctrl+; | claude と自分用ターミナルの間でフォーカスを移す。パネルが閉じていれば開く |
| Cmd+1〜9 | Ctrl+1〜9 | フォーカスのある側の N 番目のタブに切り替える |
| Cmd+Ctrl+1〜9 | Ctrl+Alt+1〜9 | N 番目のワークスペースに切り替える |
| Cmd+N | Ctrl+Shift+N | フォーカスのある側にターミナルを新しく開く |
| Cmd+W | Ctrl+Shift+W | フォーカスのあるターミナルを確認して閉じる。選択中のターミナルがなければワークスペースを閉じる |
| Cmd+O | Ctrl+Shift+O | ワークスペースを開く |
| Cmd+Ctrl+W | Ctrl+Alt+W | 左サイドバーをワークスペースタブにする |
| Cmd+Ctrl+G | Ctrl+Alt+G | 左サイドバーを Git タブにする。Git タブで押すとワークスペースタブに戻る |
| Cmd+Ctrl+E | Ctrl+Alt+E | 左サイドバーをファイルタブにする。ファイルタブで押すとワークスペースタブに戻る |
| Cmd+, | Ctrl+Shift+, | ショートカットキーの一覧を開閉する（Esc でも閉じる） |
| Cmd+Enter | Ctrl+Enter | Git のコミット |
| Cmd+クリック | Ctrl+クリック | ターミナル内のファイルパスや URL を開く。`a.ts:42` のように行番号が付いていれば、その行を出す |
| Cmd+P | Ctrl+Shift+P | ファイル名で探して右ペインに開く。空白で区切ると、すべての語を含むパスに絞る。↑／↓ で選び Enter で開く |
| Cmd+F | Ctrl+F | 右ペインのファイルや差分を検索する（Esc で閉じる） |
| Cmd+G／Cmd+Shift+G | Enter／Shift+Enter | 次／前の一致へ移る。macOS でも検索欄では Enter／Shift+Enter が使える |
| Ctrl+G | Ctrl+G | 右ペインのファイルの行へ移動する（差分では使えない） |
| Cmd+Option+↓／↑ | Alt+↓／↑ | 右ペインの差分で、次／前の変更へ移動する |
| Shift+Enter | Shift+Enter | claude の入力欄で改行する |
| Option+←／→ | Alt+←／→ | 単語単位でカーソルを動かす |

Linux では Ctrl+N と Ctrl+W をシェル操作に使えるよう、アプリの新規・終了操作には Ctrl+Shift を使う。同じ理由で、Ctrl+F、Ctrl+G、Alt+↓／↑ はターミナルにフォーカスがある間は効かない。macOS 既定メニューの「ウインドウを閉じる」が Cmd+W を先に取ってしまうため、メニューからは外している。

## キャラクター

`characters/<name>.md` が、そのキャラクターのペルソナになる。CLI はワークスペースのフォルダで、ログインシェルを通して次のように起動する。mise などがワークスペースごとに切り替える node のバージョンを、CLI にも使わせるため。

```bash
$SHELL -ilc 'exec "$0" "$@"' claude \
  --append-system-prompt-file characters/<name>.md \
  --settings '<hook 設定の JSON>'
```

CLI ごとに付ける引数は下の「hook」の表のとおり。「キャラ オフ」で開いたときは、キャラの引数を付けない。

立ち絵は `characters/<name>_<state>.png` か `.svg` に置く（例: `shizuku_idle.png`）。ない状態は顔文字の仮枠になる。

考え中（`thinking`）と作業中（`working`）は、元の画像を1枚目として、末尾に `_2`、`_3` と連番を付けた画像を追加すると、400ミリ秒ごとに順番に切り替わる。たとえば `shizuku_thinking.png`、`shizuku_thinking_2.png`、`shizuku_thinking_3.png` で3コマになる。4枚目以降も連番で追加できる。各コマはキャンバスの大きさとキャラの位置をそろえる。視差効果を減らす設定では1枚目を表示する。

| 状態 | きっかけ | 表示 |
|---|---|---|
| idle | 起動直後 | 待機中 |
| thinking | UserPromptSubmit / PostToolUse | 考え中… と経過秒数 |
| talking | 未実装（判定方法が未定。mock の「決めたいこと」） | 話し中 |
| working | PreToolUse | 実行中のツール名と引数 |
| waiting | Notification | 許可待ち（一覧で目立たせる） |
| done | Stop | 最後の返答の最初の段落を吹き出しに出し、一覧に完了の印（✓）を付ける。印は、そのセッションを選ぶか、そのターミナルでキーを打つ・クリックする・ホイールでスクロールすると消える。選んでいるセッションにも付く |
| dead | プロセス終了 | 停止と終了コードを表示する。終了コード 0 ならセッションを閉じる |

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
2. CLI を起動するときに hook を渡す。URL は `http://127.0.0.1:<port>/hook/<合言葉>/<CLI 名>/<PTY の ID>`。渡し方は CLI ごとに違う（下の表）。
3. 受け取った Rust 側は、合言葉が合わないリクエストを本文を読まずに 404 で返す。合えば URL の CLI 名で読み方を選び、ID で送り元のセッションを見分けて、`status` イベントでフロントへ通知する。

| CLI | hook の渡し方 | キャラの渡し方 |
|---|---|---|
| claude | hook 設定の JSON を `--settings` に文字列で渡す。各 hook は `type: "http"` | `--append-system-prompt-file` |
| codex | `-c hooks.<イベント>=...` で、標準入力を curl で URL へ送る command hook を渡す。URL は環境変数 `KOTATSU_HOOK_URL` で渡す | `-c developer_instructions=...` |

codex は承認した hook をコマンド文字列のハッシュで覚え、未承認の hook は動かさない。kotatsu はコマンド文字列を固定にしているので、初めて codex を開いたときに codex の `/hooks` で一度承認すれば、以降のセッションでも状態が届く。承認しないうちは、顔は待機中のまま変わらない。

hook 設定をファイルにしないのは、CLI をワークスペースのディレクトリで起動するため相対パスが解決できないから。起動時の引数で渡すので、`~/.claude/settings.json` も `~/.codex/config.toml` の hook 設定も書き換えない。

| hook | 状態 | 使う入力 |
|---|---|---|
| UserPromptSubmit / PostToolUse | thinking | なし（受け取った時刻を `since` にする） |
| PreToolUse | working | `tool_name` と、`tool_input` の `command` / `file_path` / `pattern` / `url` / `description` のうち最初にあるもの |
| Notification（`permission_prompt` のみ。codex は PermissionRequest） | waiting | なし |
| Stop | done | `last_assistant_message` |
| Interrupt（codex のみ） | idle | なし |
| （PTY のプロセス終了） | dead | 終了コード |

## 図解

長い返答を、図解した HTML にして右のペインに出す。図解はセッションごとに持ち、選んでいるセッションの図解を表示する。

上部の「自動図解」をオンにすると、1000 文字以上の返答が終わるたびに、裏で別のプロセスに図解させる。どのセッションの図解も同じモデルで描いて出来を揃えるため、claude が入っていれば Haiku（`claude -p --model haiku`）が描き、書けた分から表示する。claude がなければ codex（`codex exec`、gpt-6-luna）が描き、書き終えてからまとめて表示する。オンにした時点で、選んでいるセッションに図解がなければ、直前の返答も図解する。モデルの利用分が増えるので、起動するたびにオフから始める。

図解の手順（`src-tauri/zukai/prompt.md`）と見た目（`src-tauri/zukai/style.css`）はビルド時にアプリへ埋め込む。

選んでいるセッションの図解が届き始めると、右ペインが閉じていれば図解のタブで開く。ファイルを読んでいる途中なら、タブは切り替えない。書いている途中で閉じたときは、続きが届いても開き直さない。ペインの幅は、左端をドラッグするか、左端にフォーカスして ←／→ キーで変えられる。

## セキュリティ

開いたワークスペースは信頼する前提にしている。そのフォルダでは claude もシェルも任意のコマンドを動かし、git もリポジトリの設定（filter や hook）に従って動くため。`.git` ごと配られたものなど、信頼できないリポジトリは kotatsu で開かない。

claude の返答や図解には、リポジトリや Web ページから紛れ込んだ指示が混ざりうる。kotatsu は次のように扱う。

- hook サーバーは、合言葉の付いた URL からのリクエストだけを受け付ける。ブラウザで開いたページからも `127.0.0.1` へは POST できるため
- 図解は `sandbox=""` の iframe に出し、スクリプトを動かさない。HTML に CSP を入れ、画像は `data:` 以外を読み込ませない
- Markdown のプレビューは `sandbox="allow-same-origin"` の iframe に出す。高さを外から測るために same-origin を許すが、`allow-scripts` は付けないので、中のスクリプトもフォーム送信も動かない。図解と同じ CSP を入れ、外部の画像を読み込ませない。他人のリポジトリの Markdown にも、画面を覆う偽の表示やフォームが書けるため
- アプリ全体にも CSP を掛ける（`tauri.conf.json`）。本体の画面でスクリプトが動くとターミナルにコマンドを打ち込めるので、iframe の守りに穴があったときの保険にする。xterm が `<style>` を差し込むので `style-src` は `'unsafe-inline'` を許し、Tauri が nonce を足すとそれが無視されるため `dangerousDisableAssetCspModification` で `style-src` を書き換えさせない。CSP は本番ビルドにしか効かない（`pnpm tauri dev` は dev サーバーの画面を直に開くため）
- WebView の中で移動できるのはアプリ自身のページと図解（srcdoc）だけにする。図解の中のリンクをクリックしても、外部の URL へは移動しない
- 裏で図解を作るモデルには、ツールも MCP サーバーも渡さず、利用者の設定ファイルも読ませない。codex はファイルを書き換えるツール（apply_patch）だけ設定で外せないので、読み取り専用の sandbox で書き込みを止める
- git は `-c core.fsmonitor=false` を付けて呼ぶ。開いたリポジトリの `.git/config` に書かれた fsmonitor のコマンドを、状態の読み取りのたびに実行しないため
- ターミナルに出た `/net/` 以下のパスは、実在するかを確かめない。macOS の autofs がそのホストへ接続しにいくため。`..` を畳んでから判定し、シンボリックリンクの先も辿らない
- 差分は `--no-ext-diff --no-textconv` で取り、リポジトリの設定が指す外部の diff を動かさない。filter は止めない（git-lfs の差分やステージが壊れるため）
- ファイルを表示するのは普通のファイルだけで、1MB で読むのを打ち切る。`/dev/zero` や FIFO で固まらないため。ファイルツリーから開くときは、実体がワークスペースの中にあるものだけを読む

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
  diff.ts              git diff の出力を行番号付きの行に分け、変わった文字を探す
  files.ts             ファイルの一覧から木を組み立てる
  links.ts             ターミナルの行からパスと URL を探す
  markdown.ts          Markdown を HTML にする
  shortcuts.ts         キー入力とショートカットの対応
  components/
    Terminal.tsx       xterm.js と PTY
    Sidebar.tsx        ワークスペースとセッションの一覧
    Portrait.tsx       立ち絵と吹き出し
    GitPanel.tsx       Git タブ
    FileTree.tsx       ファイルタブ
    CodeView.tsx       行番号と色付きのファイル表示
    DiffView.tsx       差分の表示
    ShellPanel.tsx     自分用ターミナルのパネル
    ExplainerPane.tsx  右ペイン（図解・ファイル・差分・Markdown プレビュー）
src-tauri/src/
  main.rs              テンプレートのまま触らない
  lib.rs               コマンドとメニューの登録、起動時の PATH の取り込み
  pty.rs               PTY の起動・入出力・リサイズ
  agent/               CLI ごとの起動引数と hook の読み方（mod.rs が振り分け、claude.rs など CLI ごとに 1 ファイル）
  hook_server.rs       hook を受ける HTTP サーバー
  explainer.rs         図解の表示と自動図解（描かせるコマンドは agent/ の CLI ごとのファイル）
  git.rs               status / diff / show / ファイル一覧 / stage / commit
  files.rs             ファイルの読み込みと、ターミナルのパスが実在するかの判定
src-tauri/zukai/       自動図解でモデルに渡す手順と CSS
characters/            ペルソナと立ち絵
```

## 技術スタック

- Tauri v2（Rust）と React 19 + TypeScript（Vite）
- ターミナル表示: `@xterm/xterm`, `@xterm/addon-fit`
- 色付け: `lowlight`（highlight.js）。HTML の文字列ではなく React の要素として描く
- Markdown: `marked`。プレビューはスクリプトを許さない sandbox の iframe に描く
- PTY: `portable-pty`。出力は `tauri::ipc::Channel` でフロントへ流し、単発の操作は `invoke` で呼ぶ。書き込みは PTY ごとの専用スレッドに任せ、子プロセスが入力を読まない間もメインスレッドを止めない
- Rust は mise で管理する。パッケージ管理は pnpm。

## 開発

必要なもの:

- macOS
- Claude Code（ログインシェルで `claude` が使えること）
- codex を使うときだけ Codex CLI（`codex`）。PATH に見つかると、サイドバーの「+ 追加」の ▾ から選べる
- OpenCode を使うときは [OpenCode CLI](https://opencode.ai/docs/)（`opencode`）。ログインシェルの PATH に入れて Kotatsu を起動し、プロジェクトの「+ 追加」の ▾ から `opencode` を選ぶ。OpenCode だけが見つかった場合は「+ opencode を追加」で起動できる

```bash
pnpm install
pnpm tauri dev                     # 開発版を起動する
pnpm test                          # フロントのテスト
(cd src-tauri && cargo test)       # Rust のテスト
pnpm install-app:mac               # macOS: リリース版をビルドして /Applications に入れる
pnpm build-app:linux               # Linux: .deb と AppImage を src-tauri/target/release/bundle/ に作る
```

## 既知の制限

- OpenCode は端末から操作する。会話の再開は OpenCode の履歴を使う。Kotatsu のキャラクター設定、応答状態表示、自動図解には非対応。
- キャラクター定義は、ビルドしたマシン上のリポジトリの `characters/` を直接読む。ほかのマシンに配ると読めない。
- CLI の起動に sh 系の書き方（`"$@"`）を使っているため、ログインシェルが fish だと CLI を起動できない。
- 自分用ターミナルで `cd` した先の相対パスは、macOS の Cmd+クリックや Linux の Ctrl+クリックで開けない。相対パスはワークスペースのフォルダから探すため。
- ファイル名の検索は、git リポジトリのワークスペースでだけ使える。
- 右ペインの検索と行移動は、Markdown のプレビューと図解では使えない。Markdown は「プレビュー」をオフにすると使える。
- PTY の出力にフロー制御がない。大量の出力が続くと、フロント側の描画が追いつかないことがある。
- `open -a Kotatsu --args <dir>` で起動する場合、アプリがすでに起動していると引数が渡らない。
- claude 本体は 1 プロセスあたり 300〜600MB 使う。これはアプリ側では制御できない。
- codex には hook の URL（合言葉入り）を環境変数で渡すため、codex が実行するコマンドからも読める。悪意のあるスクリプトが読むと、状態の表示を偽ったり、長い偽の返答で図解を作らせたりできる。合言葉は全セッション共通なので、ほかのセッションの分も偽れる。図解はスクリプトの動かない枠で表示するので、アプリやファイルには届かない。
- キャラ付きで codex を開くと、`~/.codex/config.toml` に自分で書いた `developer_instructions` はペルソナで上書きされる。

## 設計の判断

- Electron ではなく Tauri にした。起動速度とメモリで有利で、node-pty の electron-rebuild も不要になる。Rust の学習も兼ねている。
- ブラウザ版や tmux 版ではなく、Zed 風のデスクトップアプリにした。
- Git の機能は入れる。普段の作業をこのアプリで完結させる前提だから。diff やファイルの中身は右ペインで読むだけにし、編集は claude に任せる。
- git は git2 クレートではなく CLI を呼ぶ。libgit2 のビルドが重く、利用者の `.gitconfig` や hook の扱いも本物の git とずれるため。
- 名前は kotatsu。同名の漫画リーダーがあるが、ターミナルアプリとはかぶらない。
- 配布はまだ考えない。将来は Homebrew cask で配る想定。
