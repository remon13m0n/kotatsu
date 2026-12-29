# Changelog

## [0.5.0](https://github.com/remon13m0n/kotatsu/compare/v0.4.0...v0.5.0) (2026-12-29)


### Features

* **diff:** 差分の次と前の変更へ移動するキーを追加 ([bd5c9e5](https://github.com/remon13m0n/kotatsu/commit/bd5c9e536f77f7234e1a152fb13c6329d2ad7b61))
* **files:** ファイル名で検索して開くパレットを追加 ([eb5fe5c](https://github.com/remon13m0n/kotatsu/commit/eb5fe5cbc356ba3db694aa316834af3f2cc4b1a5))
* **pane:** 右ペインに検索と行移動を追加 ([3fac1de](https://github.com/remon13m0n/kotatsu/commit/3fac1debc14759718ac5c4f5d56b914ff0013de3))
* **sidebar:** ワークスペースとセッションをドラッグで並べ替えられるようにする ([ccb8ec2](https://github.com/remon13m0n/kotatsu/commit/ccb8ec2149989a60e9b1bc567890d982061917d5))
* **sidebar:** 左サイドバーの幅をドラッグと矢印キーで変えられるようにする ([b50e20c](https://github.com/remon13m0n/kotatsu/commit/b50e20ca110c27b3777166027c05e47f24a14d09))


### Bug Fixes

* scrollIntoView の戻り値で画面が落ちるのを防ぐ ([0430255](https://github.com/remon13m0n/kotatsu/commit/0430255e4110a9403e43a9587dec4b32c3bd8f01))
* **sidebar:** 並べ替えのドラッグ状態が残る不具合を修正 ([fa0631e](https://github.com/remon13m0n/kotatsu/commit/fa0631e8aaf6c41272305ce3bbff78765980fd49))
* ボタンを離してもターミナルの選択が続く不具合を修正 ([b7c5c28](https://github.com/remon13m0n/kotatsu/commit/b7c5c28da010e36f332e96661bba888e7b74e381))

## [0.4.0](https://github.com/remon13m0n/kotatsu/compare/v0.3.0...v0.4.0) (2026-12-19)


### Features

* **files:** Git 管理外のファイル一覧と右ペインから保存場所を開くメニューを追加 ([39a0ad6](https://github.com/remon13m0n/kotatsu/commit/39a0ad6856dde0efe8099f890d89e669f292cb55))


### Bug Fixes

* **portrait:** 作業中の顔文字の擬音を「カリカリ」から「カタカタ」に変更 ([faa160a](https://github.com/remon13m0n/kotatsu/commit/faa160aed48f419e16b0915176c5369fcac24f59))
* **terminal:** IME確定後の古い入力再送を抑える ([ca738fc](https://github.com/remon13m0n/kotatsu/commit/ca738fc19acf31bf3750ff9d220d11b0c24e8384))
* **terminal:** Linux で OSC 52 によるクリップボードへのコピーに対応 ([3ead99e](https://github.com/remon13m0n/kotatsu/commit/3ead99e5c92416135a22d9279573e2c9f1fb86e6))
* **terminal:** macOS でも OSC 52 によるクリップボードへのコピーに対応 ([c1571cb](https://github.com/remon13m0n/kotatsu/commit/c1571cbacb1cc4a221cffcfa27836a413c89992e))
* **terminal:** 下部パネルで選択した文字を Rust 経由で自動コピーする ([6910afc](https://github.com/remon13m0n/kotatsu/commit/6910afcb992fb9ac038a449dbc34ffe1925ad132))

## [0.3.0](https://github.com/remon13m0n/kotatsu/compare/v0.2.0...v0.3.0) (2026-12-11)


### Features

* OpenCodeのセッションを起動できるようにする ([135186a](https://github.com/remon13m0n/kotatsu/commit/135186a77c736c1b4a6a1daab58f29a724df6779))
* シズクの立ち絵をコマ送りで表示する ([04d26f2](https://github.com/remon13m0n/kotatsu/commit/04d26f2853f182597b84ac7ed94465167647d08b))


### Bug Fixes

* Codexの作業中に許可待ちを表示しない ([f1b441e](https://github.com/remon13m0n/kotatsu/commit/f1b441edafee98c0674db6d00c964057490bcdc0))
* ターミナルの閉じるボタンと右クリックメニュー位置を修正 ([cbba8e5](https://github.com/remon13m0n/kotatsu/commit/cbba8e589ed5d3a1fdd5402b010e507bda71299d))

## 0.2.0 (2026-12-09)


### Features

* **agent:** codex を kotatsu で開けるようにし、claude と同じく状態と図解を出す ([b45052a](https://github.com/remon13m0n/kotatsu/commit/b45052aa2aba29bd2272be71f713d5351be1a84b))
* **character:** shizuku のペルソナと立ち絵を追加し、口調を会話の文に限定する ([b73a057](https://github.com/remon13m0n/kotatsu/commit/b73a057f45a1815b2acc14260f832bdb128a968b))
* **character:** shizuku の立ち絵をパーカー姿の新しい絵に差し替える ([2e355b8](https://github.com/remon13m0n/kotatsu/commit/2e355b80fae3f2a1244d15f10ebb2f4d532aafa5))
* **character:** 立ち絵の右に吹き出しを並べ、顔文字と高さを揃える ([22c6c5d](https://github.com/remon13m0n/kotatsu/commit/22c6c5d2bfae7df2ff9e7ef0867613b685bddef1))
* **claude:** /exit で正常に終えた claude をサイドバーから自動で閉じる ([d2f3c85](https://github.com/remon13m0n/kotatsu/commit/d2f3c850a7ac01f1e1077e0b3ae382b906e850ee))
* **claude:** /voice の音声入力のためにマイクの使用許可を求める ([351bd3d](https://github.com/remon13m0n/kotatsu/commit/351bd3df409195d65c6db847938f5b9d664c9c9c))
* **explainer:** claude が書いた図解を、claude ごとに右のペインで表示する ([75d2a95](https://github.com/remon13m0n/kotatsu/commit/75d2a95fd00b93ef1f4b6259c25a8348452f1bc0))
* **explainer:** 自動図解を起動のたびにオフから始め、オンにしたら直前の返答も図解する ([ccb57a5](https://github.com/remon13m0n/kotatsu/commit/ccb57a587a9f65c64369d1edaa5388c58429fcc3))
* **explainer:** 長い返答のあと、裏の Haiku に図解させて書けた分から表示する ([b314e14](https://github.com/remon13m0n/kotatsu/commit/b314e14ab7a405d6a52d950687ff7ac34b76f056))
* **git:** サイドバーに Git タブを追加し、変更のステージとコミットをできるようにする ([3bf0e15](https://github.com/remon13m0n/kotatsu/commit/3bf0e15e165ba94b094536fbdc72dfe2d223ad70))
* **panel:** プロジェクトごとの自分用ターミナルを下部パネルに置き、Ctrl+` で開閉する ([b81efb5](https://github.com/remon13m0n/kotatsu/commit/b81efb5d1864b8a9a316a00b2d5214a91bb19faa))
* **panel:** 境目のドラッグで自分用ターミナルの高さを変えられるようにする ([e2b8b3c](https://github.com/remon13m0n/kotatsu/commit/e2b8b3c0d9fe9b2c317d28143a7579a3138cce69))
* **panel:** 自分用ターミナルで選択した範囲をクリップボードにコピーする ([e6fe8f6](https://github.com/remon13m0n/kotatsu/commit/e6fe8f6fbbb324e30da6f21c88ea5b2fa4408674))
* **panel:** 自分用ターミナルはパネルを初めて開いたときに起動する ([377cf67](https://github.com/remon13m0n/kotatsu/commit/377cf67ce02a93d004ca166a7ed2a951bccba5b5))
* **portrait:** キャラを既定でオフにし、キャラの有無を立ち絵の下の名前で見分けられるようにする ([d38cad1](https://github.com/remon13m0n/kotatsu/commit/d38cad188d69ef4b7fe7b9dee1424a2a1a151944))
* **portrait:** 考え中と作業中の顔文字をコマ送りで動かす ([8c16f36](https://github.com/remon13m0n/kotatsu/commit/8c16f361c92eed92d091c5bb25ef8c8ed34527f3))
* **portrait:** 選んだ claude の立ち絵と吹き出しをサイドバーに表示する ([6f0b450](https://github.com/remon13m0n/kotatsu/commit/6f0b4501874fc42691f1a590a5347b82b140e038))
* **project:** フォルダを選んでプロジェクトを開き、左パネルで切り替える ([e838ad9](https://github.com/remon13m0n/kotatsu/commit/e838ad91e31ab3c3eb35ba6a7cbe6f0e2117bd52))
* **pty:** zsh でカレントディレクトリと実行中のコマンドをタブのタイトルに出す ([e16f0eb](https://github.com/remon13m0n/kotatsu/commit/e16f0eb6209425c53e1a9150d597c5a992d772b8))
* **security:** アプリ全体に CSP を掛け、画面でスクリプトが動いてもターミナルまで届かないようにする ([e021292](https://github.com/remon13m0n/kotatsu/commit/e0212921c687bc98340bc5fa7199b4f82294ee64))
* **session:** 1つのプロジェクトで claude を複数開き、タイトルで見分ける ([1117c5d](https://github.com/remon13m0n/kotatsu/commit/1117c5d5cc646af203b2f0ba9f010d200439ff8a))
* **session:** 更新などで再起動しても作業を続けられるよう、開いていたワークスペースと claude・codex のセッションを resume で開き直す ([54f3377](https://github.com/remon13m0n/kotatsu/commit/54f3377fd71cea67f13390acec412dfa13acd488))
* **shortcut:** Cmd+W で閉じるときは毎回、何を閉じるかを名前入りで確かめる ([059115c](https://github.com/remon13m0n/kotatsu/commit/059115cabeb340fc11ccc538c87a1db6befda9e0))
* **shortcuts:** claude を選んでいないときの閉じる操作で、プロジェクトを閉じる ([a3517eb](https://github.com/remon13m0n/kotatsu/commit/a3517ebcb60828931d60b69005e3b93055454adc))
* **shortcuts:** Cmd+, でショートカットキーの一覧を出せるようにする ([05209f3](https://github.com/remon13m0n/kotatsu/commit/05209f35481cae9a30aa6badcde56d515530add8))
* **shortcuts:** Linux 向けのキー割り当てを追加する ([ec503ae](https://github.com/remon13m0n/kotatsu/commit/ec503ae4dad2456419ddd2841f3ff675e61221a4))
* **shortcut:** ターミナルとプロジェクトをキーボードで切り替え・開閉できるようにする ([aeeb0b3](https://github.com/remon13m0n/kotatsu/commit/aeeb0b3cd9cc5fdde3c0e29e40e75ce216faabfc))
* **shortcut:** プロジェクトタブを左手だけで開けるよう Cmd+Ctrl+P を Cmd+Ctrl+W にする ([493798b](https://github.com/remon13m0n/kotatsu/commit/493798b3f4ca4d4d3a4ed637fc2c034b58f53cc3))
* **sidebar:** claude を右クリックのメニューから閉じられるようにする ([6e5c848](https://github.com/remon13m0n/kotatsu/commit/6e5c84802e70aeb319614fa79af32ce683e9f9f3))
* **sidebar:** Git とファイルのタブで worktree を切り替え、別ブランチの作業を claude を移さずに見られるようにする ([f06e12f](https://github.com/remon13m0n/kotatsu/commit/f06e12fa5b62c369d77d0de232a0c4f3a27165c5))
* **sidebar:** ファイルツリーと git の変更ファイルを右クリックして、パスをコピーできるようにする ([d8afa8f](https://github.com/remon13m0n/kotatsu/commit/d8afa8f3cd013af0e13a496f14192aa7f7b7c0ce))
* **sidebar:** プロジェクトをワークスペースと呼び変え、タブのアイコンと並びを整える ([eb622e2](https://github.com/remon13m0n/kotatsu/commit/eb622e233167f4f9d2000e99c12ca9194fed493c))
* **sidebar:** 入っている CLI を調べ、▾ から選んで開けるようにする ([929b2d9](https://github.com/remon13m0n/kotatsu/commit/929b2d90260bf4f2c70a6ff3f88e4aa9824bee84))
* **sidebar:** 完了して未読の claude の数をワークスペースのタブに出し、別のタブを見ていても気づけるようにする ([df9ff98](https://github.com/remon13m0n/kotatsu/commit/df9ff981b7f38f35b8eec1cee00751de18f95d7e))
* **sidebar:** 完了バッジを、選択中でもターミナルを触るまで残す ([a6feab4](https://github.com/remon13m0n/kotatsu/commit/a6feab466d293586e3afa35011dc2440633d7474))
* **sidebar:** 完了バッジを文字からチェックマークに変える ([cdbee28](https://github.com/remon13m0n/kotatsu/commit/cdbee282fad51493884e0ed1177b0a050e07e62e))
* **status:** claude の hook を受け取ってサイドバーに mio の状態を表示する ([f71bc51](https://github.com/remon13m0n/kotatsu/commit/f71bc51a29866fcf368db097d6290732ad332233))
* **terminal:** PTY と xterm.js でターミナルを1枚表示する ([287668f](https://github.com/remon13m0n/kotatsu/commit/287668f6c9fcf3325735cd260cabaef5b76e1825))
* **terminal:** URL とファイルパスを Cmd+クリックでブラウザや Zed で開く ([d15fff0](https://github.com/remon13m0n/kotatsu/commit/d15fff0834c33e3dd47e936f932edb297d77da4f))
* **updater:** リポジトリからビルドし直さなくても新しい版を入れられるよう、起動時と 24 時間おきに更新を確認し、メニューやショートカット一覧からも確認できるようにする ([00f67ff](https://github.com/remon13m0n/kotatsu/commit/00f67ffcb4c668543190f1c01f379e8ddb5307ff))
* **viewer:** diff の行内強調を単語ごとに比べ、変わった所を複数か所示す ([7972d7e](https://github.com/remon13m0n/kotatsu/commit/7972d7e18efcd1f0d8b4fff264851dcefc129b7d))
* **viewer:** Markdown のプレビューでプロジェクト内の画像を表示する ([a6442fc](https://github.com/remon13m0n/kotatsu/commit/a6442fc0a6e610e2dfb786c2c026e25a32c3fcff))
* **viewer:** ファイル・差分・Markdown を右ペインで読めるようにし、Zed 連携をやめる ([5e45da5](https://github.com/remon13m0n/kotatsu/commit/5e45da54620ddaa5b38d7aee2bb8ffd452c38a38))
* **viewer:** 右ペインで diff と同じファイルの中身を切り替えられるようにする ([b32e5c8](https://github.com/remon13m0n/kotatsu/commit/b32e5c83247f1d9469f59638969618824aa50b1b))
* **viewer:** 右ペインで開いたファイルと diff を 3 秒ごとに読み直し、書き換えに追従する ([1506321](https://github.com/remon13m0n/kotatsu/commit/1506321b6e746e0f5a9b40624bd907e6e90bff18))
* **viewer:** 画像ファイルを右ペインで表示できるようにする ([b677cd4](https://github.com/remon13m0n/kotatsu/commit/b677cd49c1abcb367043dc8123b3c45ff75ab3d8))
* **zukai:** claude が入っていなくても図解できるよう、codex でも描けるようにする ([0658742](https://github.com/remon13m0n/kotatsu/commit/065874216d170307e33daddecd19bc77c70826dd))
* **zukai:** 図解の skill を kotatsu に同梱し、~/.claude に置かなくても図解できるようにする ([464d98e](https://github.com/remon13m0n/kotatsu/commit/464d98e8d74a577b7e9a860a03879339dfcd07a4))
* キャラのオン／オフ、立ち絵と顔文字の切り替え、プロジェクトを閉じる操作を追加する ([f6afcf7](https://github.com/remon13m0n/kotatsu/commit/f6afcf71c3ac73a01e05b99384fd115706e2d09c))


### Bug Fixes

* **agent:** sandbox を有効にしたプロジェクトでは hook が 403 になり状態が届かないので、hook サーバーのポートだけ通信を許す ([d521858](https://github.com/remon13m0n/kotatsu/commit/d521858ad6eaebb042dd323e3bfa0d8bc1178b01))
* **app:** Finder から起動しても claude や brew のコマンドが見つかるようにする ([bf7227b](https://github.com/remon13m0n/kotatsu/commit/bf7227b098ce94c2a85e020ffdaa0f0197fdf36a))
* **app:** ホットリロード後に新しいターミナルの key が既存と重ならないようにする ([4c4dcd4](https://github.com/remon13m0n/kotatsu/commit/4c4dcd467d4242666d519dfc8595b829671e26e0))
* **app:** 閉じた claude の状態や図解を残し続けず、長く使ってもメモリが増えないようにする ([2bedd0d](https://github.com/remon13m0n/kotatsu/commit/2bedd0db4ce6abf4e1857d89a8d984169cf8bd6a))
* **build:** kotatsu の中から install-app を実行してもアプリが入れ替わるようにする ([0d3a6b4](https://github.com/remon13m0n/kotatsu/commit/0d3a6b490aac8727ec74daf80d89053d126f113d))
* **character:** 長い単語が入っても吹き出しがサイドバーからはみ出さないようにする ([0b51dff](https://github.com/remon13m0n/kotatsu/commit/0b51dff037d09e28897f5e874ef343d796811f30))
* **claude:** プロジェクトで指定した node のバージョンで claude を動かす ([af15636](https://github.com/remon13m0n/kotatsu/commit/af15636d323a56fab2fe4e0a073159db99538045))
* **codex:** 作業を中断すると顔が作業中のまま残るので、Interrupt の hook で待機中に戻す ([c625809](https://github.com/remon13m0n/kotatsu/commit/c6258097dce7d57275868704882cfef6261bd396))
* **deps:** url・cookie・rustix に脆弱性の報告があるので、修正済みの版に上げる ([e7c4b2a](https://github.com/remon13m0n/kotatsu/commit/e7c4b2a06c3298f1f301d7a4043d39ea4e04e3ad))
* **explainer:** ドラッグ中に Cmd+Tab しても、図解に触れなくならないようにする ([649432f](https://github.com/remon13m0n/kotatsu/commit/649432f87294ea56831350e10b3aaeab5f188e0f))
* **explainer:** 古い図解や閉じた claude の図解を止め、裏の Haiku からツールと外部への読み込みを取り上げる ([fa28321](https://github.com/remon13m0n/kotatsu/commit/fa283210d27e761db62a42dbda37fa50b5bd3d50))
* **explainer:** 図解に紛れた画像やリンクから、中身を外へ送られないようにする ([c752f12](https://github.com/remon13m0n/kotatsu/commit/c752f1212e25328ab78b34a4492a050a738d8881))
* **explainer:** 図解の HTML を再起動で消える /tmp/explainers に置き、ホームに残さない ([52c7885](https://github.com/remon13m0n/kotatsu/commit/52c78856a67243315266e6396c05853d0dfbf2f0))
* **explainer:** 閉じた直後に届いた hook で、閉じた claude の図解を作り始めないようにする ([c06b8e1](https://github.com/remon13m0n/kotatsu/commit/c06b8e1e3a6a565fa1feee24e64e8a3f8747ebf7))
* **git:** リポジトリを開いただけで、.git/config の fsmonitor のコマンドが実行されないようにする ([133fd5d](https://github.com/remon13m0n/kotatsu/commit/133fd5d7477be6500fd6409b0e6b2da38750f8ae))
* **git:** 変更がなくなった追跡済みファイルの diff を全行の追加として返さない ([ef7caa1](https://github.com/remon13m0n/kotatsu/commit/ef7caa100c4a003ded6b4f304dfd2367d5ba3861))
* **hook:** ブラウザで開いたページなどから、claude の hook を装って状態を書き換えられないようにする ([0f5751d](https://github.com/remon13m0n/kotatsu/commit/0f5751de7ab7bba64bd95b49562eda95d2ef27b6))
* **menu:** Linux ではアプリのメニューがウインドウ内のメニューバーとして出てしまうので、macOS だけで組み込む ([123e5d0](https://github.com/remon13m0n/kotatsu/commit/123e5d04c88d5e9fb9f68b319d9123c737dd7115))
* **panel:** ドラッグ中に Cmd+Tab しても、パネルの高さがなぞるだけで変わらないようにする ([26524ec](https://github.com/remon13m0n/kotatsu/commit/26524ecb7f8977d31fd61b22d72d1dc6635fe9a5))
* **persona:** 配布版はビルドしたマシンのパスからキャラの設定文を読めずペルソナ付きで起動できないので、アプリに同梱し、データフォルダの同名ファイルで上書きできるようにする ([f6ebad6](https://github.com/remon13m0n/kotatsu/commit/f6ebad68d60b63e88186315c37ab941b603645f0))
* **pty:** SHELL がないと zsh を決め打ちで使い、zsh のない Linux で起動できないので、OS のユーザー情報のシェルを使う ([16af435](https://github.com/remon13m0n/kotatsu/commit/16af43538dc716ce1af1337495bd7e000eacfedf))
* **pty:** コマンドが入力を読まない間に長い文を貼っても、アプリが固まらないようにする ([4c90d64](https://github.com/remon13m0n/kotatsu/commit/4c90d64014696786854c763a55a47303a8ffee44))
* **session:** resume する会話が消えているとタブが起動のたびにエラーになるので、起動直後に失敗したタブは閉じてまとめて知らせる ([8e6169c](https://github.com/remon13m0n/kotatsu/commit/8e6169cdea9b870851e17f86c22a6704d071e3ef))
* **sidebar:** codex を足すと claude の分まで数えて「codex 3」になるので、番号を CLI ごとに数える ([d6fadf9](https://github.com/remon13m0n/kotatsu/commit/d6fadf9509f91684a8e13f9bfc1a19c2d583500a))
* **sidebar:** pbcopy は macOS にしかなくほかの OS でパスをコピーできないので、Tauri のクリップボードプラグインで書く ([7658fce](https://github.com/remon13m0n/kotatsu/commit/7658fcede4458af7992e69606e98d7972b30d7be))
* **sidebar:** 右クリックのメニューを開けなかったとき、未処理のエラーにしない ([7c8fc6b](https://github.com/remon13m0n/kotatsu/commit/7c8fc6bff8fb28116b2960c391d7f2cb18c320d1))
* **status:** 中断や rewind のあと claude が実行中のまま残らないようにする ([8c13698](https://github.com/remon13m0n/kotatsu/commit/8c136989f176117c0bd21a4659b162a5da263d28))
* **terminal:** claude やシェルを起動できなかったとき、理由をターミナルに出す ([cde64bf](https://github.com/remon13m0n/kotatsu/commit/cde64bf9a57db877e0cc58be9313cbf1e0bba156))
* **terminal:** Finder から起動したとき claude でコピーした日本語が化けないようにする ([20216b0](https://github.com/remon13m0n/kotatsu/commit/20216b014144a08fba7c4a0a62ee23b6389fa4db))
* **terminal:** Option+←→ で ";3C" が入力されず単語単位で移動できるようにする ([fdf118c](https://github.com/remon13m0n/kotatsu/commit/fdf118cc2bcd1524938c7d43945b53ffaae3ee7f))
* **terminal:** Shift+Enter で claude の入力を送信せずに改行できるようにする ([080de69](https://github.com/remon13m0n/kotatsu/commit/080de694fe7e1345cec348967de916b9235b5c72))
* **terminal:** ターミナルの /net/ のパスにカーソルを乗せただけで、外のホストへ接続しないようにする ([1030e97](https://github.com/remon13m0n/kotatsu/commit/1030e9776c191c5012f13234bb9db53d9c0e01df))
* **ui:** codex のセッションでも「claude」と出ていた文言を、セッションや CLI 名に直す ([23126c1](https://github.com/remon13m0n/kotatsu/commit/23126c19415181157f7a925ea10fe1dedc6978b2))
* **ui:** タブや見出しまでドラッグで選択できてしまうので、本文以外は選択できないようにする ([833d5c8](https://github.com/remon13m0n/kotatsu/commit/833d5c8ea0b91300e6c1235c6dc0b5ad24847453))
* **ui:** 日本語が英数字の 2 文字分にならず字の間が空いたり列がずれたりするので、日本語入りの等幅フォントを同梱する ([d798feb](https://github.com/remon13m0n/kotatsu/commit/d798febf537f403978685b6c7c1e12a6a8d73204))
* **viewer:** claude が /tmp に保存した画像などワークスペースの外の画像をターミナルのリンクから開けないので、テキストと同じく外も読む ([9615818](https://github.com/remon13m0n/kotatsu/commit/9615818147f8d4ab3d8d6d1bd66d892069f6df97))
* **viewer:** ファイル表示で Cmd+A を押したときに、サイドバーやターミナルまで選ばれないようにする ([80fa75b](https://github.com/remon13m0n/kotatsu/commit/80fa75bce5608693ca16e9b9b7e6691674f8aa13))
* **viewer:** 別のワークスペースに切り替えても前のファイルや diff を出したままにしない ([3bb4bb6](https://github.com/remon13m0n/kotatsu/commit/3bb4bb685f184dcd04b7cc97942ba442c7414cf5))
* **zed:** Zed でファイルや差分を開くたびに、終わったプロセスが残らないようにする ([d04b168](https://github.com/remon13m0n/kotatsu/commit/d04b1689382c7d1fb61a8746681d6b885eb8c9d1))
* **zed:** プロジェクト外のファイルを開くたびに Zed のウインドウが増えないようにする ([e484c2d](https://github.com/remon13m0n/kotatsu/commit/e484c2df1870ffb19c33238126dd36c1fb56b6a4))
* 一時ファイルと図解の終了処理を安全にし Git 表示を修正 ([148eb80](https://github.com/remon13m0n/kotatsu/commit/148eb80a277310ba2e42179958a1acabae639256))


### Miscellaneous Chores

* set initial release to 0.2.0 ([e3939dc](https://github.com/remon13m0n/kotatsu/commit/e3939dc084c1e515c2d19b5c1c8b4dde622a0d83))
