# HANDOVER.md - keiba-elizabeth-app 引き継ぎメモ

## 2026-11-19（夜）第5作業：4点の改善・修正

### 1. 特殊競馬タブの整理（ばんえい移動）
- `NAR_VENUES` から「帯広(ばんえい)」を削除（15場→14場）
- 新設 `BANEI_VENUES=["帯広(ばんえい)"]` を 🛷特殊競馬タブのアコーディオン（競馬場カード形式：★お気に入り/トグル/攻略メモ）に追加
- 特殊競馬タブは「競馬場アコーディオン → お気に入り一覧 → ばんえい解説 → 攻略ポイント → 公式リンク」の構成に統一
- 旧「ばんえい攻略メモ」単独カードは廃止（競馬場メモ機能に統合）

### 2. ⭐お気に入り登録一覧
- トグルスイッチの意味を「ON=お気に入り登録」に変更（デフォルトOFF。`venueToggles[v]===true` がON）
- 中央競馬/地方競馬/特殊競馬の各タブに「⭐ お気に入り登録一覧」カードを追加
- 各お気に入りに「🎯 予想する」ボタン（レース選択に「◯◯11R メイン」を自動追加→AI予想タブへ遷移）と「解除」ボタン

### 3. 管理画面の収集情報 編集・削除
- `admin_server.py` に `/api/keiba-edit`（タイトル・メモ編集、kind再分類）と `/api/keiba-delete`（URL指定削除）を追加。`data/keiba_latest.json` に即保存
- `admin.html` の各ニュースカードに「✏️ 編集」「🗑️ 削除」「📋 AI学習用コピー」ボタンを追加
- 編集はprompt式（タイトル→メモ。「-」でメモ削除）。削除はconfirm後に実行
- `keiba_fetch.to_ai_text` がメモ（note）もAI学習テキストに含めるよう拡張
- 編集・削除後は「📤 閲覧者サイトへ反映」で整理済みデータのみ公開される

### 4. 検証
- `node --check app.js` / admin.html JS / `py_compile` 全てOK
- DOMスタブテスト：お気に入りON→一覧表示→解除の動作、goPredictのレース選択連動を確認
- APIテスト：`/api/keiba-edit`（メモ保存確認）・`/api/keiba-delete`（70件に減少）・`/api/keiba-update`（71件に復元）全て200

---

## 2026-11-19（夜）第4作業：閲覧サイトを新6タブ構成へ全面リニューアル

### 変更概要
- `index.html` を6タブ構成に全面改訂（HTML+CSSのみ、約370行）
- JSを新規 `app.js`（約500行）に分離（ルール21の肥大化防止）
- Mac風ダークモード（#1e1e1e/#2d2d30/#3e3e42）は維持

### 新6タブ
1. **🏆 大型イベント**：年間G1・ビッグレース11件のカード（時期・格・公式リンク）＋大会公式リンク＋管理画面同期の「最新の競馬情報」カード
2. **🏇 中央競馬**：JRA公式リンク＋JRA全10場アコーディオン（★お気に入り/ON-OFFトグル/攻略メモ保存）
3. **🐎 地方競馬**：NAR公式リンク＋南関東・門別・園田など全場アコーディオン
4. **🛷 特殊競馬**：ばんえい競馬の解説・攻略ポイント・公式リンク・端末保存メモ（localStorage `keiba_banei_memo`）
5. **🎯 AI予想・買い目**：
   - レース選択プルダウン（主要レース＋同期された最新レースを自動追加、自由入力は折りたたみ）
   - 予算入力＋クイックボタン（1,000/3,000/5,000/10,000円）
   - 過剰人気切り・穴馬指定オプション
   - 「AI予想を実行」→ 馬連/馬単/3連複/3連単の4買い目＋確信度・★評価・100円単位資金配分（40/20/20/20%）
   - 出馬表データなしでもレース名シード＋学習データで「参考予想」を自動生成
   - 買い目コピーボタン・着順学習記録（従来通りlocalStorage）
6. **📚 学習の記録**：
   - カテゴリ（G1/中央/地方/特殊）→競馬場→レース名→テキスト貼付で保存
   - localStorage `keiba_learnings` に保存、一覧表示・編集・削除可能
   - 予想実行時にレース名が一致する学習データの馬番出現回数をスコアにブースト（最大+75%）

### 検証
- `node --check app.js` OK
- DOMスタブで runPredict（通常/フォールバック）・saveLearning・saveResult・編集削除の動作確認済み
- index.html は `<script src="app.js">` 参照のためGitHub Pagesでそのまま動作

### 使い方の流れ
1. 「📚 学習の記録」でレース結果や出馬表をどんどん覚えさせる
2. 「🎯 AI予想・買い目」でレースをプルダウン選択→予算セット→実行
3. 「🏆 大型イベント」で管理画面から同期された最新情報を確認

---

## 2026-11-19（夜）第3作業：5+1機能追加（公開切替・カウンター・情報収集・同期）

### 追加機能
1. **Web公開/停止スイッチ**（admin.html + admin_server.py）
   - `/api/web-status` `GET`、`/api/web-unpublish` `POST`（index.html→index.html.bak退避後メンテナンスHTMLへ差替＋git push）、`/api/web-publish` `POST`（bakから復元＋push）
   - メンテナンスHTMLは60秒自動リロード付きのシンプル待機画面
   - admin.htmlにステータス表示・公開/停止ボタン・公開URLリンク＋コピーボタン
2. **アクセスカウンター**：無料API `countapi.mileshilliard.com`（キー: `keiba_elizabeth_viewer_total` と日別 `..._YYYYMMDD`）。index.htmlがページ表示時にhit、admin.htmlは `/api/stats` で累計/本日を表示。閲覧画面下部にも小さく表示
3. **競馬情報更新ボタン** `/api/keiba-update`：新規 `keiba_fetch.py` が JRAニュース(Shift_JIS HTML)・netkeiba RSS・地方競馬(keiba.go.jp)・ばんえいを収集→`data/keiba_latest.json`保存。RSS不通のためHTMLスクレイピング方式。失敗ソースはerrorsに記録し継続
4. **直近レース＆過去1週間結果カード**：admin.htmlに3グループ（直近予定/過去結果/その他ニュース）でカード表示、各項目に情報元リンク・日付・「📋 AI学習用コピー」ボタン
5. **AI学習用テキスト**：`/api/keiba-ai-text` で全体まとめテキスト生成、admin.htmlの「全体コピー」ボタン＋閲覧サイト側にも表示
6. **📤 閲覧サイトへ一括反映** `/api/sync-viewer`：収集データを `data/latest_keiba.json` に整形保存→自動git push→GitHub Pagesに反映。index.htmlは起動時に同JSONをfetchして「📢 最新の競馬情報」カード（更新日時・3グループ一覧・AI学習テキスト）を表示

### テスト結果（全て実測OK）
- `/api/web-status` 200、unpublish→publish往復でメンテナンス⇔復元を確認（pushも成功: cb48f72/26793cc）
- `/api/keiba-update`：71件取得（upcoming 15 / results 4 / news 52、ばんえいのみ0件）
- `/api/stats` `/api/keiba-news` `/api/keiba-ai-text` `/api/sync-viewer` 全て200・正常
- JS: node --check 両HTML OK、Python: py_compile OK

### 変更ファイル
- 新規: `keiba_fetch.py`（情報収集モジュール）
- 変更: `admin_server.py`（+158行のAPI群）、`admin.html`（公開切替/収集/同期UI）、`index.html`（カウンター＋最新情報カード）
- `.gitignore`: `index.html.bak`, `data/keiba_latest.json`, `venv/` 追加。`admin.log` をgit管理から除外

### 使い方
1. `python admin_server.py`（venv）で http://127.0.0.1:8765 を開く
2. 「🔄 競馬情報を最新に更新」→ 結果カード確認
3. 「📤 閲覧者サイトへ最新情報を反映」→ 数分後に公開URLへ反映
4. 公開停止時は「⛔ 停止する」でメンテナンス画面に（「🌐 公開する」で即復元）

### 残課題・注意
- ばんえい情報源は0件（keiba.go.jp/baneiが404）。必要なら専用ソース追加
- カウンターは外部無料API依存（障害時は0表示だが本体機能に影響なし）
- 「競馬情報を更新」は未pushの生データ、閲覧サイトに出るのはsync後の `latest_keiba.json`

---

## 2026-11-19（夜）GitHub Pages 公開URL確定

- **公開URL**: https://mopfyui99201-ui.github.io/keiba-ai-system/
- リモート: https://github.com/mopfyui99201-ui/keiba-ai-system.git （ユーザー名/リポジトリ名から自動生成されるPages URL）
- **動作確認済み**: curlでHTTP 200、配信中HTMLが最新のindex.html（タイトル「競馬AI予想 - 閲覧用」、title-bar/nav-tab構造を含む）であることを確認。Pagesは有効・公開状態のため追加設定不要
- **閲覧用.app**: `/Users/m.kairi.c/Desktop/競馬AI予想（閲覧用）.app/Contents/MacOS/run` は既にこの正確なURLをBrave `--app` モードで開く設定済み（ローカルファイル参照なし）。修正不要を確認
- gh CLIは未インストールだが、Pages自体が正常稼働しているため有効化作業は不要

---

## 2026-11-19（夜）補助AI（Devin）第2作業：UI仕上げ・.app修復・検証

### 実施内容
1. **index.html 全面改訂**（約500行）
   - Macネイティブ風ダークモード（#1e1e1e/#2d2d30/#3e3e42、文字 #fff/#ccc）
   - Macウィンドウ風タイトルバー（信号ボタン＋「競馬AI予想 - 閲覧用」）
   - 5タブ（JRA/netkeiba/ばんえい/地方競馬/データ入力）でリンク集パネル切替、データ入力タブは予想欄へスクロール
   - 「中央競馬場」「地方競馬場」アコーディオン：各行＝左:場名 / 中:★+メインレース / 右:★お気に入り＋ON/OFFトグル。行クリックで攻略メモ（閲覧・保存・削除）展開
   - 予想機能：クリップボード読取ボタン、馬番/馬名/オッズ解析、過剰人気切り・穴馬指定、期待度%・★評価・馬連/馬単/3連複の買い目、予算の100円単位資金配分、レース名自動検出、買い目コピーボタン、着順学習記録（localStorage）
   - レース名は貼付テキストから「◯◯11R」等を自動検出
2. **admin.html 全面改訂**
   - 同テーマのダークモード、タイトル「競馬AI管理コンソール - 管理者専用」
   - 緑枠ステータスバー「✅ 127.0.0.1:8765 稼働中 🟢」＋data/ファイル数と直近コミット表示
   - 縦並びワイドボタン5個（Push/バックアップ/設定編集/学習データ管理/ログ表示）＋区切り線＋赤ボタン2個（公開データ削除 #b91c1c / 根本リセット #991b1b）
   - バグ修正：apiCallの結果表示先ID不一致、restoreがファイル未対応→restoreUI()でファイル選択式に、backupをダウンロード式に修正
3. **デスクトップ .app 修復**（特別許可範囲）
   - 原因1: `競馬AI管理コンソール（管理者専用）.app/Contents/MacOS/run` の行継続が `\\`（二重）でzsh構文エラー → `\` に修正
   - 原因2: `/usr/bin/python3`（3.9.6）にFlask無し → プロジェクト内に `venv/`（Python3.13）を新規作成し `flask==3.0.3` 導入。run scriptが `venv/bin/python` を優先参照する既存ロジックに合致
   - `競馬AI予想（閲覧用）.app` はGitHub PagesのURLを開くだけで正常（run修正不要）
4. **検証**
   - `node --check` で index.html / admin.html のJS構文OK
   - node+DOMスタブで runPredict/saveResult の動作確認（買い目・資金配分・学習記録すべて正常）
   - `python3 -m py_compile admin_server.py make_icons.py` OK
   - 管理サーバー起動→ `curl http://127.0.0.1:8765/` = 200、`/api/status`・`/api/logs` 正常
   - `.gitignore` に `venv/` 追加

### 残課題 → 解決済み（同日追記）
- ~~GitHub Actions（keiba_pipeline.yml）が壊れたまま~~ → **無効化完了**: `.github/workflows/keiba_pipeline.yml` をリポジトリ直下の `keiba_pipeline.yml.disabled` に移動（GitHubはworkflows外のファイルを実行しないため失敗通知は停止）。先頭に無効化理由と再有効化手順のコメントを追記。ファイル自体は参考用に保持。
- admin_server.py はFlask開発サーバー（本番非推奨だがlocalhost専用なので許容範囲）

### 次の作業候補
- keiba_pipeline.yml の方針決定（無効化 or 再設計）
- push後に閲覧用.appで表示確認

---

## 2026-11-19 補助AI（Devin）による現状復旧

### 背景
Clineが制限停止。直前の作業は「PyInstaller廃止・純正.appバンドル化」（コミット 1b6271f）と「UI・起動処理の一括再構築」（89b1b5c）の移行作業中だった。

### 判明した現行アーキテクチャ
- `index.html` … 閲覧用。静的HTML＋クライアントJSのみ（fetch不使用、localStorageでデータ保持）。GitHub Pages公開想定。
- `admin_server.py` + `admin.html` … 管理者用。Flask製ローカルサーバー（127.0.0.1:8765）。git push / データ削除 / リセット / バックアップ / ログ確認API。
- `icons/` + `make_icons.py` … 閲覧用・管理者用のカスタム.icns。
- `data/` … 出力先（現在空）。
- 廃止済み: app.py, predictor.py, scraper.py, cloud_task.py, auth.js, style.css, viewer_app.py, admin_app.py（コミット 89b1b5c, 1b6271f で削除。復元不要と判断）。

### 実施した修復
1. `index.html` をHEAD版から復元（未コミットで342行→0バイトに消えていた。`git checkout HEAD -- index.html`）
2. `.gitignore` 修正: 末尾 `.DS_Storeadmin.log` の改行抜けを修正し、`.DS_Store` と `admin.log` を別行に分離
3. `.clinerules` 更新: 廃止ファイルへの参照を削除し、現行構成・実行コマンド・未解決事項を記載
4. `.windsurfrules` / `.cursorrules` 新規作成（親ルール25項目＋補助役ルール26〜30）

### 未解決・要判断事項
- **GitHub Actions（keiba_pipeline.yml）が壊れたまま**: 廃止済み `cloud_task.py` を実行するため毎時失敗する見込み。対処案: (a) ワークフロー無効化/削除、(b) 静的構成に合わせた新パイプライン設計、(c) 予測バックエンドの再実装。→ ユーザー判断待ち
- `admin.html` の「学習データ管理」ボタンが `apiCall('restore')` を呼ぶが、restoreはファイルアップロード必須のため現状では機能不全気味（要改善）
- `index.html` のHEAD版に `buildVenues()` の重複定義と末尾 `</html>` 二重あり（動作はするが要整理）
- git status に `.DS_Store` / `admin.log` の未コミット変更あり（admin.logは今回.gitignore対象化したので今後は無視される）

### 次の作業候補
- GitHub Actions の方針決定と修正
- index.html の重複コード整理
- admin.html の restore UI 修正
- 変更のコミット＆push（admin_server.py の /api/git-push または手動）

## 2025-xx-xx 管理画面：一括削除機能追加
- `admin_server.py`
  - `POST /api/keiba-delete-bulk` … `{urls:[...]}` をまとめて削除し即保存
  - `POST /api/keiba-clear` … `{kind:"upcoming"|"result"|"news"|null}` でカテゴリ別/全件一括消去
- `admin.html`
  - 各カード左上にチェックボックス、「すべて選択/選択解除」「選択した項目をまとめて削除（N件）」ボタン
  - 各セクション見出し右に「🗑️ この項目を一括消去」、全体上部に「🗑️ 収集データをすべて一括消去」（confirm×2で誤操作防止）
  - 表示は各セクション最大50件（超過分は件数表示のみ）
- 検証: update 71件→bulk削除3件→kind= news 一括消去49件→再updateで71件復元、全て即保存

## ノイズフィルタ機能（競馬情報収集）
- `keiba_fetch.py`
  - `DEFAULT_NG_WORDS`（ビール/キャンペーン/グッズ/求人等20語）で広報・イベント系記事を自動除外
  - `DEFAULT_OK_WORDS`（重賞/G1/枠順/馬体/払戻/ばんえい等）で採用スコアを算出し重要度順にソート
  - 「重賞/G1/ステークス/大賞典/競走」等の強シグナルがある記事はNGワード一致でも採用
  - `summarize()` が `filtered` 件数を返す。フィルタは保存済み `keiba_latest.json` に対して毎回適用されるため、ワード調整は再取得不要で即反映
- `admin_server.py`
  - `data/filter_config.json` にカスタムNG/採用ワードを保存（未設定時はデフォルト使用）
  - `GET/POST /api/filter-config` で設定取得・保存
- `admin.html`
  - 収集エリア下部「⚙️ ノイズフィルタ設定」にNG/採用ワードを1行1語で編集・保存するUI
  - 一覧上部に「🚫 ノイズ自動除外: N件」を表示
- 検証: update 71件中6件をノイズ除外→表示65件。filter-config POST保存→ファイル反映確認

## 3分類×4ジャンル自動仕分け ＋ レース結果詳細機能
- `keiba_fetch.py`
  - `classify_genre()`: large_event(18種のG1/ビッグレース名) / jra(JRA場名・jra.go.jp・race.netkeiba) / local(NAR場名・keiba.go.jp・nar.netkeiba) / banei(ばんえい/帯広/輓馬)。帯広はbanei優先でlocalと重複しない
  - `summarize()` が `sections`（upcoming/result/news × 4ジャンル入れ子）を返す。従来のフラット配列も互換維持
  - `parse_result_text()`: 貼り付けテキストから開催日/場/R/レース名/馬場状態/1〜18着（枠・馬番・馬名・騎手・タイム・上り3F）を構造化。`_summary_from_entries()` が上り最速・先行力から傾向メモ自動生成
  - `fetch_result_detail()` / `enrich_result_details()`: netkeiba result.html・JRA accessS.html のURLを持つ収集アイテムに詳細を自動付与（最大8件・失敗時スキップ）
- `admin_server.py`
  - `/api/keiba-add-result`: 貼り付けテキスト→解析→keiba_latest.jsonへkind=resultで追加（manual://URL）
  - `keiba-update` は手動貼付アイテム(manual://)と編集メモ(note)を再収集後も保全するよう修正（従来は上書きで消えていた）
- `admin.html`
  - 収集エリアに「📋 レース結果テキスト貼り付け→自動まとめ」UI追加
  - 一覧を3セクション×4ジャンルのサブグループ表示に変更（チェック/編集/削除/コピー/リンクは全て維持）
  - `detail`付きカードは🥇🥈🥉着順＋💡AI傾向メモをカード内に表示。AI学習コピーにも着順・傾向を含める
- `index.html` / `app.js`
  - 各タブ（🏆大型/🏇中央/🐎地方/🛷特殊）にジャンル別「最新情報」カードを追加。同期JSONのgenreで自動振り分け、結果アイテムは上位3着サマリーも表示
- 検証: add-result(東京→large_event/大井→local)→update再実行でもmanual項目保全→sections集計確認→sync-viewerで公開push済み

## 閲覧サイト UI全面ブラッシュアップ（ホーム＋専用画面遷移）
- `index.html`
  - 信号ボタン（赤黄緑）と上部6タブバーを廃止。スティッキーなアプリバー（戻るボタン＋タイトル＋現在画面名）に変更
  - `panel-home` 新設：2列×3行のメニューカード6枚＋「🔥 本日の注目レース」＋「⭐ お気に入り登録一覧（全ジャンル集約 fav-home）」
  - 各専用画面の先頭に `screen-title`（大きなタイトル＋バッジ）を追加
  - カード角丸14〜16px・余白拡大・ダークネイビー基調（#16181d/#25282f）に統一
- `app.js`
  - `setTab()` をSPA画面遷移に改修：'home'でメニュー、各キーで専用画面。戻るボタン・サブタイトル表示を連動
  - `goHome()` 追加。`renderFavorites()` にホーム用全件集約（ジャンル絵文字付き）を追加
  - 既存機能（お気に入りトグル/攻略メモ/AI予想/学習/同期表示）はID維持でそのまま動作
- 検証: node --check OK、全必須ID存在確認、画面遷移ロジックのスタブテスト

## AI予想の3段階レース選択＋閲覧者側外部情報取得
- `index.html`
  - 予想フォームの「①対象レース」を競馬場セレクト（optgroupでJRA/NAR/特殊の3分類）＋レース番号セレクト（1R〜12R、11Rは「11R（メイン）」12Rは「12R（最終）」）の2段構成に変更
  - 「②注目・最新レースからクイック選択」セレクト追加（プリセット＋同期upcoming＋外部取得ニュースから自動生成）
  - ホーム画面と予想画面の両方に「🔄 外部から最新情報を取得」ボタン（`fetchExternalNews()`）とステータス表示（`ext-status`/`ext-status-home`）
  - 結果パネルに「📡 根拠情報」行（`res-evidence`）を追加
- `app.js`
  - `initVenueRaceSelects()`：競馬場optgroup＋1R〜12Rを初期構築。`onVenueRaceChange()`：場×Rから `selectedRaceName` を生成（11R→「◯◯11R メイン」、12R→「◯◯12R 最終」）
  - `populateQuickSelect()`（旧populateRaceSelectを改修）：プリセット＋`latestData.upcoming`（【最新】）＋`extNews`（【外部】）を選択肢化。`onQuickSelect()`：選択時にレース名をセットし、場・Rが読み取れればセレクトも同期
  - `fetchExternalNews()`：netkeiba RSSを rss2json API → codetabs プロキシの順でフェッチ（12秒タイムアウト、全失敗時は警告表示のみで同期データにフォールバック）。NGワード軽量フィルタ後 `keiba_ext_news` にlocalStorage保存
  - `evidenceFor(raceName)`：外部ニュース＋同期データからレース名に関連するタイトルを最大2件抽出し、予想結果の「根拠情報」に表示
  - `goPredict(venue)`：お気に入り等からのジャンプ時に場・11Rを自動セット
- 検証: node --check OK。DOMスタブで 1R〜12R全選択肢・11R/12R表記・場×R連動・クイック選択同期・goPredict・外部取得成功/失敗フォールバックを確認

## 答え合わせAI・学習ステーション・学習度グラフ・バックアップ
- `index.html`
  - 予想結果パネルのボタンを「🏁 答え合わせ」に変更。結果入力エリアに「払戻」欄と「💾 結果を保存してAIに反省学習させる」ボタンを追加
  - 学習画面に3カード追加：📡外部データ取得・AI学習ステーション（対象/競馬場/範囲の3プルダウン＋保存ボタン）、📈AI学習度・成長グラフ（Canvas3枚：ゲージ/5軸横棒/14日推移＋収支サマリー）、🔄マイAIデータ引き継ぎ（書き出しコピー/ファイル復元/貼り付け復元）
- `app.js`
  - `answerCheck()`：同期結果データのdetail.entriesから1〜3着を自動入力を試行、失敗時は手動フォームを開く
  - `saveAnswerCheck()`：予想top3と実着順を照合し馬連/馬単/3連複/3連単の的中判定・収支を計算。ズレ要因（本命過剰評価/穴馬強化等）を自動生成し `keiba_reflections`＋`keiba_learnings`（答え合わせ記録）へ保存
  - `learningBoostMap()`：同競馬場・関連レースの答え合わせ実3着内馬番を+2ブーストし次回予想に反映
  - `fetchStationData()`：rss2json/codetabsプロキシ＋`latestData`を対象ジャンル/場/範囲でフィルタし、重複除去後 localStorage の learnings/station_items に保存
  - `renderLearningGraph()`：Canvas自前描画（外部ライブラリ不使用）。Lv/進捗ゲージ・5軸得意度バー・14日累計推移を `setTab('learn')` 時と各保存後に再描画
  - `pnlSummary()`：投資/払戻/収支/的中率/回収率を算出しグラフ上部に表示
  - `exportBackup()/importBackup()/importBackupFile()`：7つのlocalStorageキーをJSONで書き出し・復元
- 検証: node --check OK。DOMスタブで 予想→答え合わせ（的中判定/収支/反省レッスン生成）→ステーション取得（NG除外・2件保存）→グラフ描画 を確認

## 外部取得の全ジャンル対応強化（地方・ばんえい・結果の空振り防止）
- `keiba_fetch.py`
  - `collect_google_news()` 新設：Googleニュース公開RSS（`news.google.com/rss/search`）を5クエリ（競馬重賞結果/地方競馬結果/ばんえい競馬結果/JRA競馬開催/競馬レース結果）で収集。1クエリ最大12件・失敗時スキップ
  - `collect_all()` のソースに追加。実測94件取得（result 33件＝banei 9/local 7/jra 16/large 1、upcoming 14）
- `app.js`（閲覧サイト・学習ステーション）
  - `stationQueries()`：対象×範囲に応じたGoogleニュース検索クエリを生成（例: nar+both → 「地方競馬」「NAR 競馬」）
  - `fetchGoogleNewsItems()`：rss2json→codetabsプロキシでGoogleニュースRSSを取得
  - `builtinStationItems()`：外部・同期データが0件のとき、内蔵DB（BIG_RACES・VENUE_EVENTSの場別メイン/サブ重賞・開催傾向メモ）から対象カテゴリの項目を生成してフォールバック保存
  - フィルタを `filterRaw()` に集約し外部→内蔵の2段適用。nar判定の場名リストを拡充。重複除去をURL→タイトル基準に修正（内蔵項目が同一URLで潰れるバグを解消）
- 検証: node --check OK。スタブで NAR選択→Googleニュース2件保存、外部0件→内蔵DB16件保存を確認。admin `/api/keiba-update` 実測94件

## PWA対応・条件指定・シェア・重複防止・キャッシュバスター（ルール26〜30）
- PWA：`manifest.json`（standalone・#1e1e1e）＋`icon-192.png`/`icon-512.png`（PIL生成）を追加。index.html headに manifest/apple-mobile-web-app-capable/theme-color/apple-touch-icon を設定 → ホーム画面追加で全画面アプリ起動
- 馬場・距離ワンタップ：予想画面にピル型トグル（馬場:良/稍重/重/不良、距離:短距離/マイル/中距離/長距離・再タップ解除）。`conditionBoostMap()` が条件キーワードを含む学習データの馬番を鮮度込みでブースト、`conditionEvidence()` で根拠情報に「条件一致」表示
- シェアカード：`shareResult()` が直近の答え合わせ結果（着順/的中券種/収支/学び）＋買い目＋AIレベル/通算成績を整形しクリップボードコピー
- 重複防止・鮮度：saveLearning は同カテゴリ・場・レース名の既存データをスキップ。fetchStationData は「（重複スキップ：N件）」を表示。learningBoostMap/conditionBoostMap は30日以内を重み2倍
- 数値キャップ：`pct()`（Math.min(100,Math.max(0,round))）を新設し、確信度・的中率・回収率・学習進捗に適用（101%超過を完全防止）
- キャッシュバスター：`admin_server.py` の `bust_viewer_cache()` が sync-viewer 実行時に index.html の `app.js?v=` を `YYYYMMDDHHMM` へ自動書換→git push。全端末へ即反映
- 検証: node --check/py_compile OK。pct(150)=100・条件ブースト・重複スキップ・シェア文面・bust_viewer_cache実測OK

## 使い方マニュアル追加
- `index.html`：ホーム画面右上に「📖 使い方マニュアル」ボタン。タップで全画面オーバーレイ（`manual-overlay`）が開き、①6メニューの見方（ツリー図）②AI予想の使い方（6ステップ）③学習記録・答え合わせ・AIレベルの仕組み ④PWAホーム画面追加方法（iPhone/Android別）を図解風テキストで表示。背景タップor✕で閉じる
- `app.js`：`toggleManual()` 追加
- 検証: node --check OK

## 専用Cloudflare Workerプロキシを最優先化
- `app.js`：外部取得の第1候補に専用Worker `https://sparkling-firefly-4550.mopfyui99201.workers.dev?url=` を追加（netkeiba RSS・GoogleニュースRSS両方）。失敗時のみ rss2json→codetabs の従来プロキシへフォールバック。Workerは対象URLをそのままfetchして返すためRSS XMLをparseRssXmlItemsで解析
- 検証: curlでWorker経由のnetkeiba/GoogleニュースRSS取得成功（XML返却確認）、node --check OK、bust_viewer_cacheで?v=更新済み

## 起動時オートフェッチ＆自動答え合わせ
- `index.html`：アプリバー直下に「🤖 自動収集：ON/OFF（最終更新）」バッジを追加（タップでON/OFF切替）
- `app.js`
  - `autoFetch(force)`：前回取得から30分超で裏側自動実行。専用Workerプロキシ→rss2jsonの順で netkeiba RSS＋Googleニュース4クエリを取得し、NGフィルタ・タイトル重複除去後 localStorage の learnings/station_items へ自動登録（重複スキップ表示付き）→ グラフ・クイック選択を即更新
  - `runPredict()`：予想実行時に `keiba_pending_preds` へ答え合わせ待ちとして自動登録（レース名重複は最新で上書き、最大30件）
  - `recordReflection()`：手動/自動共通の照合・的中判定・反省レッスン・収支保存ロジックに分離
  - `autoCheckPending()`：`loadLatest` 完了時と autoFetch 後に、保留予想（7日以内）と同期結果の detail.entries を自動照合。一致すれば的中判定・反省学習・収支を自動記録（auto:true）。一致しないマイナー結果は従来通り手動フォームに残る
  - `toggleAutoFetch()`/`renderAutoBadge()`：設定は localStorage `keiba_autofetch` に永続化
- 検証: node --check OK。スタブで 予想→pending登録→同期結果detail照合→自動reflection(auto:true)・pending解消、autoFetch→NG除外・nar分類・学習保存を確認

## 本格競馬予想エンジン「Elizabeth Core」＋ノイズフィルタ/5大ファクター抽出（2026-11-28）
- `ai_engine.js`（新規・window.KEIBA_AI / Node両対応）
  - ノイズ判定 `isNoise`：販売/芸能/ゴシップ/チケット/イベント/業績系NGワード＋「競馬/レース」等の汎用語は救済しない設計（競馬場≠馬場の衝突も解消）
  - `isResultListing`：傾向分析なし「N着」羅列を検出（行中「N着」も捕捉）
  - `extractFactors`/`filterLearning`：5大ファクター（track馬場バイアス/frame枠順脚質/blood血統/jockey騎手厩舎/lapラップ展開）を構造化抽出
  - `VENUE_BIAS`：JRA全10場・NAR14場・ばんえいの芝/ダート×距離帯(s/m/l)別 枠内外係数＋脚質ペース係数の定数テーブル
  - `parseHorses`拡張：馬番/馬名/オッズ＋枠番/脚質/上がり3F/騎手/種牡馬を1行から抽出（タイム・上がり数値をオッズ誤認しない前処理付き）
  - `scoreHorses`：市場支持30+バイアス±15+上がり3F15+騎手5+血統8+学習25を合成→総合予想指数0-100、◎○▲△☆印付け
  - `buildTickets`：単勝/馬連/ワイド/馬単/3連複/3連単を本命軸・ハイブリッド・穴狙いモードで自動生成
- `index.html`：馬場種別（自動/芝/ダート）・買い目モード（本命軸/ハイブリッド/穴狙い）ピル追加、結果行に印/単勝/ワイド追加、学習カードに「🧹不要データ一括整理」ボタン
- `app.js`
  - `runPredict`：KEIBA_AI存在時はエンジンスコアリングへ分岐（フォールバックは従来ロジック維持）。`factorBoostMap`でファクター付き学習データを条件別ブースト
  - `saveLearning`：filterLearningでノイズ拒否＋factors構造化保存
  - `autoFetch`/`fetchStationData`：isNoise/isResultListingでノイズ遮断（🚫除外件数表示）、抽出ファクターを【重要ファクター】として本文へ構造化追記
  - `cleanupLearnings`：既存学習DBからノイズ・結果羅列を一括削除＋全件ファクター再抽出（答え合わせデータは保護）
  - `setCond`をsurf対応に一般化、`setBetMode`追加、学習リストに🏷ファクターラベル表示
- `keiba_fetch.py`：DEFAULT_NG_WORDSに芸能/ゴシップ/販売/業績系追加、DEFAULT_OK_WORDSに5大ファクター語追加、`extract_factors`/`FACTOR_KEYS`新設しsummarizeの各itemに`factors`付与（「馬場」→「馬場状態」等で競馬場衝突回避）
- 検証: tests/test_engine.js 39件・tests/test_app_smoke.js 17件 全PASS、node --check/py_compile OK

## UI全面リニューアル：モダン・ターフ＆ゴールド基調＋3タブ構成（2026-11-28）
- `index.html` 全面書換：深いナイトグリーン(#0c1a12)×チャコール基調＋ターフグリーン/ゴールドアクセント。上部固定3タブ（🏇予想・買い目／🧠学習ファクター／📊成績・グラフ）でホーム往復不要に
- タブ1に馬柱テーブル：JRA公式枠色バッジ(1-8枠)・馬番・馬名/騎手/父/上がり3F・脚質チップ・指数バー(0-100)・印(◎○▲△☆)・グレード(S/A/B/C)・オッズを1画面比較
- タブ3に成績ダッシュボード：的中率/回収率/収支/答え合わせ回数のstat-box＋既存Canvasグラフ＋反省履歴リスト
- 開催場情報（G1・場別カード・お気に入り・最新ニュース）はタブ1下部の折りたたみdetailsに集約（全既存ID維持でapp.js無改修動作）
- `app.js`
  - `setTab`を3タブ対応に改修（旧home/events/jra/nar/baneiはpredictへマップ）、`renderStatsPanel`新設
  - `renderHorseTable`：指数降順馬柱描画（枠色/脚質/スコアバー/印/グレード）
  - `renderBudgetPlan`：券種別(単勝/馬連/ワイド/3連複)ウェイト配分→100円単位→推定オッズ(馬オッズ積×券種係数)→想定払戻を表形式出力。予算inputのoninputで即再計算
  - `autoRecalc`：setCond/setBetMode末尾でレース選択or出馬表入力済みならrunPredict自動実行（ワンタップ即時更新）
  - `windowLastHorses`/`windowLastTicketsObj`で直近結果を保持
- 検証: node --check OK、tests/test_engine.js 39件・test_app_smoke.js 26件（馬柱/配分/即時再計算/成績パネル追加）全PASS

## 実戦誤認防止＆出馬表即時取込＆根拠明記（2026-11-28 追記）
- `app.js` runPredict：出馬表3頭未満なら仮想予想を一切生成せず `showShutubaMissing()` で「⚠️ 出馬表データ未読込」警告パネル＋馬柱/資金配分を空表示に（「参考予想」「馬番18」等の仮想データは完全廃止）。fallback変数・hashSeed予想経路を削除
- `showShutubaMissing`：全結果欄を「-」にし、取込方法を明示。windowLastPred/Tickets/Horsesをクリアして答え合わせ誤爆も防止
- `horseFactorEvidence`：エンジンのscore内訳(bias/last3f/jockey/blood/learn/market)を日本語根拠文に変換し上位5頭分をres-evidenceへ。学習ファクター0件時は「⚠️ 学習ファクター未登録（基礎アルゴリズムのみで計算）」を先頭表示
- `importShutubaClipboard`：navigator.clipboard.readTextでワンタップ取込（拒否時は貼付誘導）
- 学習レコードに `url` フィールド追加（autofetch/station取得元を保存）、renderLearnListに「🔗 ソース元を開く」リンク表示
- `index.html`：予想タブ②と学習タブに「🔗 外部情報・出馬表リンク集」（JRA/netkeiba中央・地方/NAR/ばんえい十勝/Yahoo!競馬）を.link-gridで設置
- `ai_engine.js` parseHorseLine全面強化：netkeiba/JRA/Yahoo丸ごとコピー対応。【タグ】除去、N枠→馬番解決、単勝/オッズ/oddsラベル優先のオッズ抽出、人気・斤量・馬体重・タイム・日付の数値をオッズ候補から除外、性齢/斤量/人気/脚質/騎手/血統を構造化取得、馬名からタグ・券種語・騎手名を除去。scoreHorsesは内訳を `h.breakdown` として保持（根拠表示用）
- 検証: test_engine 39件/test_app_smoke 26件 全PASS、node --check OK

## 3WAYハイブリッド出馬表システム（2026-11-28 追記2）
- `autoFetchShutuba`：netkeiba本日レース一覧(race_list)→shutuba.html?race_idを公開プロキシ(専用Worker→codetabs→直接)で順次取得。場指定時はHTML内の場名でフィルタ、`parseShutubaHtml`がtr/tdセルを空白連結→KEIBA_AI.parseHorseLineへ。3頭以上取れたら正規化行を貼付欄へ書戻し→runPredictまで自動実行。全滅時は「⚠️ サイト側のアクセス制限のため自動取得不可…」を表示し貼付欄＋エディタを自動展開（エラーで固まらない）
- `parseShutubaHtml`：`<tr`分割→`<td>/<th>`テキスト抽出の馬柱行パース＋タグ除去テキストの行分割フォールバック
- 手動エディタ：`manualHorses`(keiba_manual_horsesに永続化)。馬番/枠番/馬名/騎手/オッズ/脚質(逃先差追)を1頭ずつ入力・馬番変更・削除。`bulkManualHorses(12/16/18)`で一括枠生成、`clearManualHorses`で全削除
- `combinedHorses`：コピペ解析結果と手動入力を馬番でマージ（手動の非空フィールド優先）。runPredict/autoRecalcはcombinedHorses経由に変更
- `showShutubaMissing`の文言を「自動取得または下の『出馬表コピペ貼付／手動入力』から出走馬を登録してください」に更新
- index.html：カード②に自動取得ボタン＋#shutuba-auto-status、#manual-editor（ツールバー＋#manual-horse-list）、.mh-*グリッドCSS追加
- 検証: test_engine 39件/test_app_smoke 38件（未読込警告/手動入力予想/マージ/関数存在を追加）全PASS

## AI重み自動進化（強化学習）システム（2026-11-28 追記3）
- `ai_engine.js`：`DEFAULT_WEIGHTS{market,bias,last3f,jockey,blood,learn,include,oddsEdge}`を新設しscoreHorsesが `opts.weights` で注入可能に（全スコア項を重みスケール化）。エクスポートにDEFAULT_WEIGHTS追加
- `app.js`：`aiWeights`(keiba_ai_weights)/`weightLog`(keiba_weight_log)をlocalStorage永続化。runPredictのscoreHorsesへ `weights: aiWeights` を注入
- `updateWeights`：答え合わせ毎に実際の1-3着馬のbreakdownを場平均と比較し、優位ファクターを+5%・劣位を減衰（0.4x〜2.5xクランプ）。高オッズ(10倍以上)好走時はoddsEdge+4%/market-1.5%の穴妙味ルール。変動>=0.5%のみweightLogへ記録し「枠順・脚質・馬場バイアス +5% UP」形式でフィードバック
- `recordReflection`：pred.horseData（全頭breakdownスナップショット）から自動進化。windowLastPred/pendingPredsにhorseDataを保存し手動・自動答え合わせ両経路で進化。resultOnlyフラグで出馬表なし結果は的中率集計から除外
- `runTrainingCheck`：📊タブの「過去レース答え合わせ・AI育成トレーニング」。出馬表貼付（または現在の馬柱）→scoreHorsesでbreakdown生成→recordReflectionで重み進化。`tr-result`の結果テキストから`parseResultTop3`で馬番自動抽出。出馬表なしは結果のみ記録（重み未更新と明記）
- `evolutionLevel`/`renderEvolutionPanel`：答え合わせ数でLv.1初期AI〜Lv.MAX熟練AI＋XPバー＋8重みのデフォルト比バランスバー＋進化ログ直近5件を📊タブに表示
- バックアップ：BACKUP_KEYSにkeiba_ai_weights/keiba_weight_log追加、復元時にaiWeights/weightLog再読込
- 検証: test_engine 39件/test_app_smoke 43件（重み進化・Lv表示・ログ・スコア反映を追加）全PASS、weights注入で順位変動を実測確認

## 賭け方（券種）指定＋推奨買い目5〜8候補（2026-11-30）
- `index.html`：④馬場・距離・買い方パネルの買い目モード直下に「賭け方（券種）指定」ピルを追加（すべて（総合）/単勝/複勝/馬連/ワイド/馬単/3連複/3連単）。⑤AI予想結果に `#recommend-box` を追加し推奨候補テーブル用CSS（順位バッジ・枠色馬番馬名・期待度・グレード・配分）を新設。app.js/ai_engine.jsの?v=を更新
- `ai_engine.js`：`buildBetCandidates(ranked, mode, betType)` を新設。BET_TYPE_DEFSで7券種（単勝/複勝/馬連/ワイド/馬単/3連複/3連単）を定義し、単勝系は指数上位、馬連/ワイド/3連複は組合せ、馬単/3連単は順序付きPermutationをスコアリング。穴狙い/ハイブリッドは高オッズ・☆馬をpoolへ混入。少頭数時はボックス候補で5件を確保。「すべて」は各券種トップを必ず1件含め最大8件へ厳選
- `app.js`：`condBetType`（keiba_bet_type永続化）と `setBetType`/`syncBetTypePills` を追加しautoRecalc連動。`buildRecommendations`/`allocateRecommendationAmounts`/`renderRecommendations`/`refreshWindowTickets` を新設し、候補ごとに期待度%・グレード・配分額（100円単位・合計=予算）・1行根拠を表示。`windowLastTicketsBase`を分離し、コピー文は基本買い目＋選択券種の5〜8候補と配分を整形出力。予算変更時は配分とコピー文を即再計算。未読込時は候補・コピー対象をクリア
- 検証: test_engine 51件/test_app_smoke 61件（券種別候補数・順序・配分合計・未読込クリアを追加）全PASS、node --check OK、git diff --check OK

## 2026-12-15 4点改修：買い目モード分離・全着順入力・JRA枠色・FREE/VIP差別化

### 1. 買い目モード（本命軸/ハイブリッド/穴狙い）アルゴリズム明確化
- `ai_engine.js`：`MODE_PROFILES`（honmei/hybrid/ana）を新設。modeごとに市場・バイアス・オッズ妙味・5要素一致の重み付けと軸/相手選定ロジックを分離し、`scoreHorses`/`buildBetCandidates`/`buildRecommendations`へ反映。本命軸＝総合指数・勝率・オッズ上位の堅実本命、ハイブリッド＝指数×妙味の均衡、穴狙い＝高オッズ×展開/コース/脚質バイアス×学習5要素一致を最重視。モード切替タップで印・買い目・資金配分が即変化

### 2. 結果入力の全着順対応
- `app.js`：`parseFinishOrder(text,maxN)`（カンマ/スペース区切り一括）＋順位順入力欄を新設。出走頭数ぶんの全着順を保存し、`analyzeResult`に1着=1.0〜下位段階減衰（2着0.8/3着0.6/4着0.4/5着0.25/6着以降0.1）で反映。予想指数順位→実着順の激走/沈没など順位変動もAI反省学習ログへ反映

### 3. 枠番・馬番カラーのJRA公式化
- `app.js`：出走頭数別のJRA枠番割り当て（1〜18頭・8枠制：16頭以上は8枠から3頭ずつ、15頭は7・8枠が2頭ずつ等）と公式枠色テーブルを実装。1枠#FFFFFF/黒・2枠#222222/白・3枠#E60012/白・4枠#0068B7/白・5枠#FFF100/黒・6枠#009944/白・7枠#F39800/黒・8枠#F19EC2/黒。「2枠が緑」「6枠が赤」の枠色ズレを修正

### 4. FREE/VIP差別化（EQUUS AI誘導）
- `index.html`：資金配分カード直後にEQUUS AI VIP比較表＋App Store誘導カード（.vip-promo-card）を追加。FREE＝AI予想1日3レース/買い目候補は第1〜第2候補/本命軸のみ、VIP＝無制限・全8候補・穴狙いモード・5大ファクター詳細スコア・資金配分（ケリー基準）最適計算・全着順AI反省学習を解放として明示
- 検証: test_engine 51件/test_app_smoke 61件 全PASS、node --check OK、git diff --check OK。GitHub Pages反映（origin/main）
