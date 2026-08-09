# AIセミナー 資料一式

社内向けAIセミナーの配布資料です。すべて日本語・16:9スライド（一部A4ドキュメント）。

## 資料一覧

| フォルダ | 資料 | 形式 | 配布 | 編集 |
|---|---|---|---|---|
| `deepseek/` | DeepSeek活用講座 | スライド22ページ | PDF | PPTX |
| `ai-glossary/` | AI用語まるわかり辞典（40語） | スライド22ページ | PDF | PPTX |
| `ai-glossary-doc/` | AI用語ハンドブック（123語） | A4 45ページ | PDF | MD / TXT |
| `ai-skills/` | 「AIを使える人」と「成果を出せる人」の違い | スライド26ページ | PDF | PPTX |
| `prompt-design/` | プロンプト設計の教科書 | スライド26ページ | PDF | PPTX |
| `prompt-book/` | プロンプト集（24本） | スライド28ページ | PDF | PPTX / TXT |

各フォルダの `README.md` に、内容・構成・ビルド方法を書いています。

## 形式について

- **PDF** … 配布・投影用。レイアウトが崩れません。
- **PPTX** … 編集用。文字も図形もすべてネイティブなので、PowerPointで文言・配置・順序を変えられます。
  PDFの見た目をそのまま写したものではなく、**同じ内容を編集しやすい形に組み直したもの**です。
  日程やURLのプレースホルダーを埋める、章を差し替える、といった用途を想定しています。
- **HTML** … 各フォルダの `slides.html` が本来の原本です。デザインごと作り替えるならここを編集します。

## ビルド

```bash
# PDF（各フォルダ）
NODE_PATH=/opt/node22/lib/node_modules node <フォルダ>/build.js

# PPTX（全資料共通）
node tools/html2pptx.js <フォルダ>/slides.html "<フォルダ>/<資料名>.pptx" "<資料名>"
python3 tools/check-overflow.py "<フォルダ>/<資料名>.pptx"
```

必要なもの：Node（playwright, pptxgenjs, cheerio）、poppler-utils（`pdftotext` / `pdfinfo` / `pdftoppm`）、
日本語フォント（Noto Sans CJK JP）。

## tools/

| ファイル | 役割 |
|---|---|
| `tools/html2pptx.js` | スライドHTML → 編集可能なPPTX。配色はCSSの `:root` から読み取ります |
| `tools/check-overflow.py` | 生成したPPTXで、テキストが枠から溢れていないかを検査します |

`check-overflow.py` は、この環境で LibreOffice がPPTXを読み込めず画像での目視確認ができないため、
枠の寸法と文字数から必要な高さを見積もる形にしています。全角1文字 ≒ フォントサイズ(pt) の幅、
行送り1.4倍という概算なので、厳密な検証ではなく「明らかな溢れの検出」用です。

## 注意

- AIは用語の意味も相場も動きの速い分野です。料金・モデル名・規制の記述は、
  セミナー実施前に最新の状況をご確認ください。
- 各資料の最終ページにある日程・申込URLはプレースホルダーです。
- 登場する製品名・サービス名は、各社の商標または登録商標です。
