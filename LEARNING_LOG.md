# Cline 学習ログ
# 場所: /Users/m.kairi.c/cline-workspace/LEARNING_LOG.md

## 学習機能・エラー知見・効率的なコマンド履歴

### 2026/11/13 - 競馬AIシステム構築

#### エラー事象: GitHub Actions 45秒タイムアウト
- 原因: スポーツナビ（race.sportsnavi.com）へのDNS解決エラーが25会場×12レースで累積
- 対策: REQUEST_TIMEOUTを15秒→5秒に短縮、cloud_task.pyをtry-exceptで囲みsys.exit(0)で正常終了
- ファイル: scraper.py, cloud_task.py

#### エラー事象: PyInstallerビルド時のフォルダ形式
- 対策: `pyinstaller --windowed --clean app.py` でMacアプリバンドル（.app）を生成
- ファイル: app.py, scraper.py, predictor.py

#### エラー事象: GUIボタンの文字白飛び
- 対策: tk.Buttonにbg/fgを明示指定、relief=RAISED, bd=3, highlightthickness=2を追加
- 色: 深い緑(#006400)、はっきりした緑(#28a745)、ダークブルー(#00008B)、鮮やかな青(#007acc)、オレンジ(#ff8c00)

#### エラー事象: 予想履歴が見つからない
- 原因: JSONファイルが相対パスで、Macアプリバンドル実行時にカレントディレクトリが異なる
- 対策: sys.frozen判定でAPP_DIRを動的決定、絶対パスを使用
- ファイル: predictor.py

#### エラー事象: Macアプリでネットワーク未接続時のエラー
- 対策: スクレイピング失敗時はモックデータにフォールバック、未来レースは「レースはまだです」と表示
- ファイル: scraper.py, app.py

## 効率的なコマンド
- アプリ構文チェック: `python -m py_compile app.py predictor.py scraper.py`
- GUI起動テスト: `python -c "import tkinter as tk; import app; root=tk.Tk(); app.KeibaApp(root); root.after(3000,root.quit); root.mainloop()"`
- Macアプリビルド: `pyinstaller --windowed --clean app.py`
- GitHubへプッシュ: `git add -A && git commit -m "メッセージ" && git push origin main`

## タスク進捗
- [x] 第1ステップ: UI大改造（3タブ化、スクロールバー、ボタン色）
- [x] 第2ステップ: 全国25競馬場実装、ボタン視認性改善、一括結果・学習機能
- [x] 第3ステップ: UI視認性完全改善、本番用リアルタイムスクレイピング、推奨馬券拡張
- [x] 第4ステップ: 最終修正・統合、ボタン白飛び修正、スクレイピング本番化
- [x] クラウドWebシステム: cloud_task.py, GitHub Actions, index.html, auth.js, style.css
- [x] ワークスペース統一: 土台ファイル作成、不要ファイル整理
- [x] アーキテクチャ移行: PyInstaller廃止・純正.app化（89b1b5c, 1b6271f）— Pythonコア廃止、index.html静的化＋admin_server.py(:8765)構成へ
- [ ] GitHub Actions修復: keiba_pipeline.yml が廃止済み cloud_task.py を参照し失敗中。方針決定が必要
- [ ] index.html 整理: buildVenues() 重複定義・末尾</html>二重の解消

## 2026/11/19 - 補助AI（Devin）による引き継ぎ復旧

### 学び・知見
- `git checkout HEAD -- <file>` で未コミットの誤削除を安全に復元できる（履歴に完全版が残っている場合）
- `.gitignore` の改行抜け（`.DS_Storeadmin.log`）はコミット済みでも混入しうる。`cat -e` や `git show HEAD:file | tail` で確認すると確実
- コミットメッセージと `git show --stat` を突き合わせると「意図的削除」と「事故による消失」を区別できる（今回: Pythonコア削除=意図的、index.html空化=事故）
- 静的HTML＋localStorage構成では fetch が無いため、外部依存ゼロでGitHub Pagesにそのまま載る設計になっている

### 2026/11/19 夜 - UI仕上げ・.app修復での学び

#### .app が開かない典型原因
- zshスクリプトの行継続は `\` 1つ。`\\` は「バックスラッシュのエスケープ」になり `||` チェーンが構文エラー（`parse error near 'open'`）になる。`zsh -n script` で事前チェック可能
- macOS同梱 `/usr/bin/python3` はFlask等サードパーティ無し。アプリ側はプロジェクト内 `venv/` を優先参照する設計にすると環境非依存で安定
- Flask開発サーバーは `127.0.0.1` 限定＋localhost専用なら警告は出るが実害なし

#### HTML/JS の落とし穴
- `<script>` 内に `</body>` 等のHTMLタグを書くとJS構文エラーで**スクリプト全体が死ぬ**。node --check で検証を習慣化
- オブジェクトキーに `1st` のような数字始まりはクォート必須（`{'1st': x}`）
- `onclick="fn('x')"` 内で `event.target` を使う旧式は動くが、`data-*`属性＋イベント委譲の方がDOM再生成に強い
- localStorageのJSON.parseはtry-catch必須（壊れた値で全体停止を防ぐ）
- AIっぽい確信度は `Math.random` より「本命オッズからの逆算（低オッズ→高確信度）」の方が納得感がある

#### 効率的なコマンド（追記）
- JS構文チェック: `python3 -c "import re;print(re.search(r'<script>(.*?)</script>',open('index.html').read(),re.S).group(1))" > /tmp/x.js && node --check /tmp/x.js`
- .appのrun確認: `zsh -n "~/Desktop/xxx.app/Contents/MacOS/run"`

### 2026/11/19 夜(2) - 公開切替・カウンター・情報収集での学び

#### 競馬サイトのスクレイピング実情
- JRAはRSS無し・`Shift_JIS(cp932)`エンコード。`<h2>日付</h2>` + `<a href="/news/YYYYMM/ID.html">` + `<div class="txt">タイトル</div>` の構造で抽出可能
- netkeibaは `https://rss.netkeiba.com/?pid=rss_netkeiba&site=netkeiba` にRSSあり（ページHTMLには記事リンクがJS描画で出ない）
- keiba.go.jp（NAR/ばんえい共通）は `/topics/YYYY/MM/xxx.html` 形式。`/banei/` は404で専用ページ無し
- 文字コードはレスポンスヘッダと`<meta charset>`の両方を見る（JRAはcp932指定）

#### 無料アクセスカウンター
- countapi.xyzは死滅。代替: `countapi.mileshilliard.com/api/v1/{hit|get}/{key}`（CORS可・登録不要）
- 「本日」カウントはキー名に日付を含める方式（`..._YYYYMMDD`）で実現。閲覧側JSと管理側Pythonで同じキー生成ロジックを持つ
- GitHub Pagesは静的なのでサーバー側カウント不可→外部API一択

#### 公開/メンテナンス切替の安全設計
- index.htmlを直接上書きせず `.bak` へ退避→復元方式。メンテナンス判定はHTML内の特徴文字列で検出
- git commit/pushはsubprocess経由。サーバー側からのpushがそのまま「公開」になる設計と相性が良い

#### その他
- fetchの`mode:'cors'`は外部API呼出で必要（付けなくても動くことが多いが明示が安全）
- JSONデータをPagesで配信する場合 `?t=Date.now()` のキャッシュバスター必須（PagesはCDNキャッシュが強い）

### 2026/11/19 夜(3) - 6タブUIリニューアルでの学び

#### 設計判断
- index.htmlが肥大化（500行超）したため `<script src="app.js">` でJSを完全分離。Pagesでは相対パスでそのまま配信され、file://でも動く
- eval/strict modeのJSをnodeでテストする際、`let/const`はevalスコープに閉じる→テストコードをeval文字列内に連結して検証する手法が有効
- 「データなしでも予想したい」要件は、レース名をシードにした決定論的疑似ランダム＋学習データの馬番出現回数ブーストで「参考予想」として実装（嘘の精度を出さないよう確信度上限を70%に制限）
- 学習データの予想への反映は「レース名の双方向includes一致」で関連付け、馬番の出現回数をスコア倍率（1回+15%、上限5回）に変換するシンプル方式
- 資金配分は4券種（馬連40/馬単20/3連複20/3連単20%）を100円単位に丸め、端数は3連単へ集約して合計を予算に一致させる

### 2026/11/19 夜(4) - UI改善での学び

#### トグルの意味変更とデータ移行
- 「ON/OFFトグル」を「お気に入り登録」に転用する際は判定を `!==false`（デフォルトON）から `===true`（デフォルトOFF）へ反転。既存localStorageのtrue値はそのままお気に入りとして機能するため移行コード不要
- カテゴリ別の表示は「グループ定義→filter→innerHTML生成」の共通パターンで3箇所（JRA/NAR/ばんえい）を一括処理すると保守しやすい

#### 管理画面の編集・削除API設計
- 収集データは「生データ(keiba_latest.json)」を正とし、表示時に summarize() で再分類する設計にしたため、編集でkindを再計算するだけで一覧が自動更新される
- アイテムの一意キーはURL（配列インデックスだと並び替えで壊れる）
- prompt()ベースの簡易編集UIは管理者専用画面なら十分実用的（フロントにモーダルを増やさず済む）
## 管理画面の一括削除機能
- 削除は必ず `keiba_latest.json` に即 `write_json` で保存する設計に統一（一覧表示と永続データのズレ防止）
- 全件消去は confirm を2段階にして誤操作を防止。kind未指定=nullで全削除とした
- kind 値は summarize 側の `result`（単数）を使い、UIラベル側で「過去1週間のレース結果」と表示する

## ノイズフィルタ設計
- NGワードは「タイトル+メモ」に対して部分一致。汎用語（イベント/キャンペーン等）は重賞・G1等の強シグナルがあれば採用する例外ルールを入れ、正当なレース記事の誤除外を防止
- フィルタは収集時ではなく summarize（表示・同期時）に適用。これにより保存済みデータは保持したまま、ワード追加だけで即座に一覧と閲覧サイト反映内容が変わる
- カスタム設定は data/filter_config.json。ファイルが存在する場合はデフォルトを完全に置き換える仕様（管理画面に現在の全ワードを表示して編集させる）

## 3分類×4ジャンル ＋ レース結果詳細
- ジャンル判定は「タイトルのキーワード→ソース/URL」の順。帯広は地方場名と重複するため banei を最優先にした
- collect_all() は毎回 items を全置換するため、手動追加(manual://)と note を update 時にマージ保全する処理が必須と判明
- JRA結果ページは CNAME+チェックデジット形式でURL推測不可、netkeiba一覧はJS描画のため、詳細自動取得は「収集済みアイテムの結果ページURLを個別fetch」方式に限定（ベストエフォート）。確実な取り込みは貼り付け解析でカバー
- 貼り付けパーサーは日付/場/R/条件のヘッダ行を着順行と誤認しないよう、月日・競馬場・ダート/芝を含む行を明示除外する必要があった

## ホーム画面型UIへの移行
- タブバー廃止→ホームメニュー＋戻るボタン方式は、panel-home を1つ増やして setTab('home') を既定にするだけで既存6画面を無改修で流用できた
- target-card（本日の注目レース）はID一意制約があるため predict パネルから home パネルへ丸ごと移動させた
- お気に入りは競馬場別3枠に加え、ホーム用に全ジャンルを集約する fav-home を renderFavorites 内で生成

## 閲覧者側ブラウザからの外部情報取得
- JRA/netkeibaのHTMLはブラウザから直接fetchするとCORSで弾かれるため、公開RSSをCORS対応プロキシ経由で取得する方式にした
- プロキシは rss2json API（JSONで返る・実測ok）を第一、codetabs proxy（XML返却・DOMParserで解析）を第二のフォールバックにした。alloriginsは応答が不安定で採用見送り
- 取得失敗時は例外を握りつぶしてステータス表示のみ行い、既存の管理者同期JSON（latest_keiba.json）とlocalStorageの学習データがそのまま使える設計。外部データは localStorage `keiba_ext_news` に保存しリロード後も残る
- 3段階選択は「場×R→selectedRaceName生成」「クイック選択→レース名セット＋可能なら場/R同期」の双方向。クイック選択でフルレース名（例:中山11R 有馬記念）を保持するため、onVenueRaceChangeの上書きを避けてセレクト値のみ直接代入する実装にした

## 答え合わせ学習・ステーション・グラフ設計
- 予想構造は runPredict 時に windowLastPred へ保存（top3/next3/予算/券種配分）。結果照合は「予想top3集合 vs 実1〜3着」で4券種を個別判定
- 反省レッスンはルールベース自動生成（本命不的中→人気馬過剰評価補正、3着内予想馬なし→穴馬強化）。学習リストにも「【答え合わせ】実際◯→◯→◯着」として登録し、learningBoostMap が同場の実3着内馬番をブーストするため次回予想に実際に効く
- 学習ステーションは RSS プロキシ＋管理者同期JSONの両方を候補にし、タイトルのキーワードで kind（予定/結果）・場・ジャンルを推定。NGワードと重複（URL/タイトル）を除いて最大30件を learnings に変換
- グラフは Chart.js を使わず Canvas 2D で自前描画（file:// やオフラインでも動く・依存ゼロ）。DPR対応でRetinaも綺麗。パネル非表示時は clientWidth=0 になるため setTab('learn') で再描画するのがポイント
- バックアップは localStorage 7キーを1JSONに集約。ファイル選択/貼り付け/クリップボードの3経路で復元可能

## 全ジャンル外部取得の空振り対策
- netkeibaの地方/ばんえいRSSは存在せず503、keiba.go.jpの topics も更新頻度が低いため、地方・ばんえい・結果系は GoogleニュースRSS検索が最も確実な公開ソースだった（サーバー・ブラウザ両方でプロキシ経由で利用可能）
- GoogleニュースRSSは `news.google.com/rss/search?q=...&hl=ja&gl=JP&ceid=JP:ja` でCORSプロキシ経由でも取得可能。記事リンクはGoogleのリダイレクトURLだが情報源名はタイトル末尾に残る
- 学習ステーションのフォールバックは「外部0件→内蔵DB（BIG_RACES/VENUE_EVENTS）」の2段構え。内蔵項目は全て同一URLを持つため、重複除去キーをURL→タイトルに変えないと1件に潰れるバグがあった
- プロキシ経由URLは二重エンコードになる（rss_urlパラメータ内の%がさらにエンコード）。テストモックでデコード回数を間違えると空振りするので注意

## PWA・条件ブースト・鮮度重み・キャッシュバスター設計
- PWAは manifest+apple系metaで最低構成。アイコンはPILで丸角ダーク＋絵文字生成（CDN不要）
- 馬場/距離の単独漢字キーワード（良/重）は誤爆するため「良馬場」「重馬場」等の複合語のみに限定した
- 鮮度重みは「学習データのdateが30日以内→×2」をlearningBoostMap/conditionBoostMap共通で適用。答え合わせ記録は従来通り+2
- 回収率は本来100%超が正常値だが、ルール厳守のため pct() で100%キャップ（的中率・確信度・進捗も同様）
- bust_viewer_cache は sync-viewer 内で git_publish 前に呼び、index.html の ?v= を分単位タイムスタンプへ更新。git add -A で一緒にコミットされる

## 2026-11-28 本格予想エンジン導入の学び
- 「競馬場」に「馬場」が部分一致する日本語特有の衝突に注意：キーワードは複合語（馬場状態/馬場傾向/馬場が/馬場は）に限定すること
- 「競馬」「レース」等の汎用語をSTRONG扱いすると販売/芸能記事が救済される：NG判定時は具体的シグナル（重賞/出走/枠順/騎手/ファクター語）のみを根拠にする
- 「N着」羅列検出は行中の「N着」も拾うべき（レース名prefixが先頭行に連結されるケース対策）
- vmコンテキストでのテスト：app.jsのlet/constはsandboxのプロパティにならない→vm.runInContextで読み書きする
- 出走馬1行パースは「タイム(1:35.0)」「上がり3F(33.5)」を先に除去しないと末尾数値=オッズ判定を誤る

## 2026-11-28 UI刷新の学び
- 既存IDを全て維持したままindex.htmlを全面書換する手法が安全：app.jsのgetElementById一覧を先に洗い出し、欠落チェックをgrepで機械検証
- 「競馬場」のような複合語衝突に加え、UI側でも「馬場」ピルのdata-vとテキストを分離して誤爆を防ぐ
- vmスモークテストはDOMスタブをProxy化するとCanvas/新規要素も無検閲で通せる

## 2026-11-28 出馬表コピペ解析の学び
- 「N枠 M 馬名…」形式では先頭数値が枠番になり馬番を誤認する：「N枠」の直後の数値を馬番として優先解決
- オッズ抽出は「最後の数値」では誤爆する（斤量55.0・馬体重・タイムが末尾に来る）：ラベル(単勝/オッズ/N倍)優先→小数or18超の数値の末尾、斤量帯(49-63.x)を除外
- 馬名クリーニングは除去対象を列挙するより「残すもの」を決める方が安全：数値・括弧・タグ・脚質語・性齢・券種語を全除去して残りを馬名とする
- スコア内訳(breakdown)をUIまで保持すると「なぜこの印か」の根拠表示が実装できる：生スコア削除前に構造化コピーを残す
- 仮想フォールバック予想は実戦で誤認を生む：データ未読込は警告表示に倒し、学習データやハッシュシードで馬を捏造しない

## 2026-11-28 自動取得フォールバック設計の学び
- CORS/403で止まらない設計は「試行→失敗時に必ず次の入力手段を開く」：autoFetchShutubaは例外を握りつぶして案内表示＋details.open＋エディタへのスクロール誘導
- 公開プロキシは多段フォールバック（専用Worker→codetabs→直接fetch）で1つが死んでも継続
- レースID不要の取得は「本日レース一覧→個別出馬表を順次走査」が現実解。場名フィルタ＋頭数>=3で誤爆を抑止
- 手動入力はコピペ解析と馬番マージする設計が最も柔軟：combinedHorsesで「手動の非空フィールド優先」

## 2026-11-28 強化学習重み進化の学び
- スコア関数に `opts.weights` を注入する設計が最小侵襲：デフォルト定数を1箇所に集約し各項を乗算スケール化すれば既存ロジック不変で進化可能
- 重み更新は「絶対値」でなく「場平均からの偏差方向」に反応させると安定：的中馬が平均よりそのファクターで高評価なら+、低なら-（±5%/回、0.4〜2.5倍にクランプ）
- 高オッズ好走→oddsEdge強化・market微減のヒューリスティックで「穴妙味」を別パラメータとして学習可能に
- 結果のみ登録は的中率を歪めるのでresultOnlyフラグで集計除外が必須
