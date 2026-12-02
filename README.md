# VaultDesk UIデザイン

パスワード管理ソフト「VaultDesk」（Windows＋スマホ、完全オフライン）の画面デザインモックです。アプリ本体ではありません。データはすべてダミーです。

- `site/index.html` — 画面一覧
- `site/screens/Kinko*.html` — 案2 貸金庫室（採用）ライト22画面
- `site/screens/Kinko*Dark.html` — 案2 ダークテーマ22画面
- `site/screens/*.html`（Kinko以外）— 案1 ミニマル（参考）14画面
- `design/` — デザインキャンバス用の元ファイル（`.dc.html`）と配置情報（`canvas.json`）
- `scripts/` — 元ファイルからサイト用HTMLを作る `build.py`、ライト版からダーク版を作る `darken.py`
- `render.yaml` — Render の静的サイト設定

## 再生成

```bash
python3 scripts/darken.py design
python3 scripts/build.py design site/screens
```

`darken.py` は保管庫・スマホ詳細・設定のダーク版を上書きしません（手で調整済みのため）。

## デザイン（案2）

- 配色：紙 #F1ECE0 / インク #172435 / フェルト緑 #1F5A4A / 真鍮 #C8962E / 警告の朱 #B5412B
- 書体：見出し・数字は游明朝系、本文は Segoe UI・游ゴシック（ローカル書体のみ、外部読み込みなし）
- 特徴：各項目を真鍮の番号札として表示

## ローカルで見る

`site/index.html` をブラウザで開くだけです。ビルドは不要です。
