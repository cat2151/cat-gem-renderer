## ドキュメント
- AI は `README.ja.md` と `README.md` を編集しない。理由: `README.ja.md` は人間だけが書き、`README.md` はそこから自動翻訳で作られる
- AI が書く手順と、AI が確かめた事実は `README_AI.md` に置く

## 設計
- 考慮の対象を Windows のネイティブ GPU にする（Linux runner・GPU の無い環境は考慮しない）

## 変えたとき
- コードを変えたら、完了の前に `npm run check` と `npm run test:quick` を通す
- 宝石を足したとき・宝石の描き方や万華鏡の照明を変えたときは、`node tools/gem-in-kaleidoscope.mjs <宝石の id> <出力.png>`（約3秒）の画を開き、その宝石に見えるか確かめる。宝石エディタとは照明が違うので、エディタの画では代わりにならない
- 台の上の見せ方を足したとき・石のカットや場所を変えたときは、`node tools/least-white.mjs <石>.<見せ方>`（1つ約1分）で、白とびがいちばん小さい置き方を探し、その値を書く（ADR 0038）
