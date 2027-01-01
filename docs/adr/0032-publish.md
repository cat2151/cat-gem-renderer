# 0032 README は人間だけが書き、作品は GitHub Pages で見せる

- 状態: 採用
- 決定者: user（README は user が書く。AI の編集を禁じ、AI の文書は `README_AI.md` に分ける。Pages で公開する）／AI（公開する物の選び方）

## 決定
- `README.ja.md` は user だけが書く。`README.md` は `README.ja.md` からの自動翻訳で作る。AI はどちらも編集しない。
- AI が書く手順と、AI が確かめた事実（参考サイトとの違いなど）は `README_AI.md` に置く。コードを読めば分かる事実は、これまでどおり使う場所に置く（コア API は JSDoc、CLI は `--help`、設計は `docs/adr/`）。
- GitHub Pages には `tools/build-site.mjs` が選んだ物だけを出す。

## 理由
- README は作品を人に伝える文章で、何をどう伝えるかは作者が決める。
- ページはビルドの要らない静的なファイルなので、写すだけで Web でも動く。手元でだけ使う道具とテストは、見る人に要らない。

## 却下案
- README を置かない: 公開したとき、何の作品かが伝わらない。
- repo を丸ごと Pages に出す: 較正の道具やテストまで配ることになる。

## 結果
- 作品の説明を変えたいとき、AI は案を user に伝えるだけにする。
- ページが新しい種類のファイルや、手元でだけ使う package を読むようになったら、`tools/build-site.mjs` の選び方も直す。
