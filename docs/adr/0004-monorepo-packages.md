# 0004 モノレポ: packages/<module>/ に分ける

- 状態: 採用
- 決定者: user（モノレポにし、モジュールに分ける）／AI（npm workspaces を使わない）

## 決定
- モジュールは `packages/<module>/` に1つずつ置く。モジュールは役割で分け、宝石の定義は params の JSON 1つを全部が読む。
- 宝石側の3つは `packages/gem/`（コア `gem-renderer.js` と params の例 `examples/`）、`packages/gem-editor/`、`packages/gem-cli/`。役割名 `editor`・`cli` は宝石専用なので `gem-` を前に付ける。
- npm workspaces は使わず、root の `package.json` 1つで済ませる。package 同士は相対パスで import する（例: `../gem/gem-renderer.js`）。
- CLI のプレビュー出力 `latest-render-preview/` は repo root に置く。

## 理由
- user が、万華鏡を複数のモジュールに分けて作り、宝石レンダラーも磨き続けるためにモノレポを選んだ。
- どの package も独自の依存や公開を持たず（依存は CLI の playwright だけ）、相対 import で足りる。

## 却下案
- npm workspaces で package ごとに `package.json` を持つ: 中身の無い `package.json` が package の数だけ増え、依存と version を二重に管理することになる。

## 結果
- package ごとに独自の依存や公開が必要になったら、そのとき workspaces に移す。
- root の `package.json` は `files: ["packages"]` で全 package をまとめて公開物に含め、`bin` と `exports` は package の中のファイルを直接指す。
- 万華鏡側（`mirror`・`chamber`・`light`・`kaleidoscope`）と較正（`reference`・`eval`）も、作るときに `packages/` へ役割名で足す。
