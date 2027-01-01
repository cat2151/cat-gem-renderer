# 0005 コアは ES module。エディタは HTTP 経由で開く

- 状態: 採用
- 決定者: AI

## 決定
コア `packages/gem/gem-renderer.js` は ES module として書き、エディタと CLI の harness は `<script type="module">` で import する。そのためエディタは HTTP サーバー経由で開く。`file://` で開かれたときは、module でない小さな script が `#err` に開き方の案内を出す。

## 理由
- モジュール同士が import し合う構成（ADR 0004）では、入口を ES module 1つにすれば済む。
- ブラウザは `file://` のページから ES module を読まないので、何も出さないと宝石も理由も表示されない画面になる。案内を出せば、開き方の誤りだと分かる。

## 却下案
- 通常スクリプト（グローバル変数）版と `.mjs` 版の二重の入口を持ち、`file://` でも動かす: 入口が2つになり、保守が二重になる。

## 結果
- エディタをダブルクリックで開いても宝石は出ず、案内だけが出る。repo root で `npm start` を実行すると、サーバーが起動してページ一覧（`packages/start/`）が開く。`npx serve .` など他のサーバーでもよい。
- CLI は repo root を node の http で配り、headless Chromium で `packages/gem-cli/harness.html` を開いて描く。
