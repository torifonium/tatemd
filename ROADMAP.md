# TATEmd Roadmap

MVP-1（縦書きプレビュー・基本 PDF 出力）のスコープ外の項目をまとめたロードマップ。
各項目は `good first issue` 相当の粒度で記載する。

---

## 実装済み（MVP-1 完了）

### Markdown Tier 2/3（リンク・画像・コード・テーブル）

- **Tier 2 リンク** `[text](url)` → `<a href="...">` を有効化。`validateLink` により `javascript:` / `vbscript:` / 非画像 `data:` スキームを無害化（FR-007）。
- **Tier 2 画像** `![alt](src)` → `<img>` を有効化。同じく `validateLink` で危険スキームを排除。
- **Tier 3 インラインコード** `` `code` `` → `<code>` を有効化。
- **Tier 3 コードブロック** ` ``` ` フェンス → `<pre><code>` を有効化。
- **Tier 3 テーブル** `| 列 | 列 |` → `<table>` を有効化。
- **縦書き破綻回避**: `pre` / `table` は `.tategaki` 内で `writing-mode: horizontal-tb` の横組み島として描画（本文の縦書きは維持）。
- **strikethrough は無効のまま**（Tier 定義外）。

### 縦中横（`text-combine-upright`）

- 半角の英数字 1〜2 文字を `core` が `<span class="tcy">` で囲み、`vertical.css` の `text-combine-upright: all` で 1 マスに収める（`12月` の `12`、`第3章` の `3`、`OK`）。
- 3 文字以上（`2026`・`CSS`）と、半角の続き（`3.14`・`10:30`・`25°C`）、英文の中の語は、ばらけて読めなくなるため横倒しのまま。
- `text-combine-upright: digits` は Chrome でも Safari でも使えないため、`all` だけを使う。

---

## 組版・表示機能

### ルビ記法 `｜漢字《かんじ》`

- `｜漢字《かんじ》` → `<ruby>漢字<rt>かんじ</rt></ruby>` への変換
- `core/ruby.ts` にパーサのシグネチャ（`parseRuby`）の設計余地はすでに確保済み
- 実装は Markdown 変換パイプラインへの組み込みと CSS 側のルビサイズ調整を含む

### 縦中横の残り

- `!?`・`!!` のような半角の記号の組を 1 マスに収める
- 番号つきリストの番号（ブラウザが付ける `::marker`）は、まだ横倒しのまま
- 記法をまたぐ続き（`**H**yper` の `H`）は、前後の文字を見ずに 1 マスに収めてしまう

### JS 組版補正（ルビ位置・約物アキ）

- CSS だけでは制御できない微細な組版調整（行末約物のアキ詰め、ぶら下げ組みなど）
- パフォーマンスへの影響を考慮し、オプション化を検討

### ページ送り・見開き表示

- エディタとは独立した「読書モード」として、見開き 2 ページ表示を提供する
- スクロールではなくページ単位でめくるインタラクション

### テーマ切替（明朝／ゴシック・紙色）

- フォントファミリーと背景色（白・クリーム・黒など）の切替 UI
- LocalStorage にテーマ選択を保存

### EPUB エクスポート

- `core/renderToTypesettingHtml` の出力を使い、縦書き EPUB3 を生成する
- `epub` 系ライブラリ（`epub-gen` 等）か手実装を評価

---

## 配布チャネル

### ③ スタンドアロン zip 配布（オフライン動作）

- `vite build` の `dist/` をそのまま zip 化し、`index.html` をダブルクリックするだけで動く配布形態
- 外部 CDN・絶対パス参照を持たないビルド設定（`base: './'`）の検証
- GitHub Releases へのアップロードを CI に組み込む

### ④ npm パッケージ（`core` 単体配布）

- `src/core/` の変換ロジック（`renderToTypesettingHtml` + ルビパーサ）を npm に公開
- `package.json` の `exports` 整理・型定義（`.d.ts`）出力・core 専用ビルド設定
- パッケージ名候補: `@torifonium/tatemd-core`（未確定）
- DOM / window / localStorage 非依存の制約はすでに MVP-1 の NFR で担保済み

### ⑤ CDN 配信（unpkg / jsdelivr）

- ④ の npm publish により自動的に配信される（追加作業は最小）
- README に `<script type="module">` を使ったブラウザ直読みの例を追記

### ⑥ VSCode 拡張（Webview 縦書きプレビュー）

- Markdown ドキュメントを `core.renderToTypesettingHtml` で変換し、Webview に `vertical.css` / `print.css` 付きで描画する
- 永続化は `workspace.getConfiguration` / `globalState` に切り替える（`adapter/storage.ts` の IF は MVP-1 で薄く抽象化済み）
- `package.json` の `contributes`・アクティベーションイベント・Webview ブリッジの実装が主な作業

---

## 3 ティア化・CLI

### CLI（Puppeteer）による忠実 PDF 出力

- `tools/emaki-pdf.mjs` プロトタイプを `core`（`renderToTypesettingHtml`）と縦書き CSS と結線し、`markdown → 忠実 PDF` ツールとして完成させる
- **絵巻（長尺一枚）**: ヘッドレス Chrome で行長を実測 → `page.pdf({ width, height })` で確実に 1 枚に収める
- **ページ分割（A5 / B6）**: `page.pdf({ format: 'A5' })` 相当
- `puppeteer` は `devDependencies` / `optionalDependencies` とし、Web 本体のバンドルには含めない
- 詳細設計は `specs/` または `tools/README.md` にまとめる

---

## その他

- **MCP 対応**: `core` の DOM 非依存性はすでに確保済み。MCP ツールとして `renderToTypesettingHtml` を公開する実装
- **E2E テスト自動化**: MVP-1 では手動チェックリストで代替。Playwright を使ったプレビュー描画・PDF 出力の自動検証
- **レスポンシブ対応**: スマホの幅での 1 ペイン表示（`書く` / `縦書き` のボタン切替）は実装済み。残りはスワイプ切替
- **Tier 3 Markdown 記法の縦書き最適化**: コードブロック・表は横組み島として実装済み。より精緻な組版（コードの折り返し・表の幅制御）は追加対応候補
