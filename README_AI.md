# AI 用の資料

AI が書く、開発と公開の手順と、AI が確かめた事実。作者の言いたい事は `README.ja.md`（人間だけが書く）にあり、食い違ったら `README.ja.md` を正とする。個々の設計の決定は `docs/adr/` にある。

## 手順

### 手元で動かす
`npm start` で、ページ一覧がブラウザに開く。

### URL で直接開く
| URL（`packages/` の後ろ） | 開く物 |
|---|---|
| `start/?random` | 8つの画面のどれかを、下の `random` 付きで |
| `gem-editor/?random` | 宝石と見せ方をランダムに |
| `kaleidoscope/?start=retro&random` | その万華鏡を、4つの色調のどれかから |
| `arc-trip/?random` | 旅の最初の10分のどこかから。`kaleidoscope-3d/`・`kaleidoscope-3d-gems/` も同じ |
| `gem-editor/?gem=ruby&show=glow` | その宝石のその見せ方。`show` を省くと、いつもの見せ方 |
| `kaleidoscope/?start=retro` | その万華鏡。`gems`・`retro`・`gemsOil`・`retroOil` |

`gem` と `show` の名前は `packages/gem-editor/shows.js` にある。宝石を指定して開くと、前回の調整は上書きされる。
万華鏡・Arc trip・3次元万華鏡を `random` 付きで開くと、前回の調整を使わず初期値で始まる。前回の調整は、つまみを動かすまで残る。

### CLI で画像に書き出す
宝石か金の延べ棒を、エディタを開かずに連番 PNG へ描く。万華鏡・Arc tripは描けない。描画は Node.js から画面に出ない Chromium を動かして行うので、CLI でも GPU が要る。

初回だけ、描画に使う Chromium を入れる。

```
npm install
npx playwright install chromium
```

エディタの「設定を保存（JSON）」で保存したファイルを、そのまま渡せる。`packages/gem/examples/` に見本がある。

```
node packages/gem-cli/gem-render.mjs packages/gem/examples/ruby-sparkle.json --out out/ruby
node packages/gem-cli/gem-render.mjs packages/gem/examples/ruby-sparkle.json --out out/blue --frame 0 --size 1024 --set color=#3355ff
```

1行目はループの全部のコマを、2行目は色を変えて1コマだけを大きく描く。ほかの option と出力されるファイルは `node packages/gem-cli/gem-render.mjs --help` に出る。

- エディタで自分の背景光の画像を使ったときは、JSON に画像が入らないので、`--env <画像>` でも渡す。
- 実行するたびに、`latest-render-preview/` にある前回の画像は消え、今回の画像に置き換わる。

### Web に公開する
`main` に push すると、`.github/workflows/deploy-pages.yml` が `node tools/build-site.mjs` で `_site/` を作り、Jekyll で README を HTML（`README.html`・`README.ja.html`）にして、GitHub Pages に出す。リポジトリの Settings → Pages の Source には **GitHub Actions** を選んでおく。

公開される物は、手元でも `node tools/build-site.mjs` で `_site/` に作って確かめられる（Jekyll を通す前の形）。

### 一覧のプレビューを作り直す
ページの見た目を変えたら `npm run previews` で全部を、`npm run previews <名前>` で1枚だけを描き直す。自動では作り直されない。

### 8つのページを1本の動画にする
`node tools/grid-video.mjs <出力.mp4>` で、60 秒の正方形の動画を作る。最初の5秒は8つのページを4列×2段で、その後は、宝石エディタのダイヤ、万華鏡、3次元の順に1つずつ大きく見せる。最後は宝石エディタの宝石4つと、金の延べ棒。`ffmpeg` と GPU が要る。素材は `<出力.mp4>.clips/` に残り、順番や秒数（1つ5秒まで）を変えて作り直すときは描き直さない。ページの見た目を変えたら、その素材を消してから作り直す。

Bluesky に載せるための物で、大きさは上限（300 MB・10 分）の近くになる。Bluesky は短辺 720 px・30 fps 以下・約 3 Mbps に変換して見せる（2027-01-01 に、公開されている動画で確かめた）。その再圧縮を手元で真似ると、画質は動画の長さやファイルの大きさではほとんど変わらず、多くのページで、8つを並べるより1つずつ大きく映す方が良かった。

### テスト
- `npm run check` と `npm run test:quick`: コードを変えるたびに
- `npm test`: 描いた画も確かめる。GPU が要り、時間がかかる

## 目的
AI が過去のメモから要約した物。

- 光る宝石の画を作れる無料のツールを探したが、宝石専用の定番は見つからず、見つけた物は美しさが足りなかった。
- 求める美しさは、分光（ファイア）・全反射・環境光・ハイライト・光条・にじみを細かく制御できるかで決まる。
- 仮想の万華鏡に仮想の宝石を入れたらどうなるかを、正面から論じた物は、調べた範囲では見つからなかった。
- 基準点は、物理的に正しい宝石。そこから、屈折率・分散・鏡の反射率などの誇張のつまみで、現実以上に寄せる。実物との違いは、減らさずに表示する（ADR 0010）。
- 用途は、宝石と万華鏡を作って鑑賞すること。
- 宝石は、レイトレースで光の振る舞いから描く。テクスチャを貼って重ねるだけで済ませない。
- 最後に本物らしいかを決めるのは、人間の目と、本物の宝石の動画。

## 参考サイトとの違い
AI が 2027-01-01 に、公開されていた範囲で調べた。「無い」は、その範囲で見当たらなかったという意味。

### 見た目の目標にした作品
| 作品 | 目標 | できること | 足りなかった物 | 確かめた物 |
|---|---|---|---|---|
| [Diamond WebGL](https://piellardj.github.io/diamond-webgl/) | 基準 | 宝石をリアルタイムにレイトレース。金と銀の指輪もある | GPL-3.0 で、公開されているのは圧縮済みの JS だけ。屈折率は3つだけ使って虹色を出す。画像の書き出し・任意の背景光・濁った石が無い | README・画面の項目・圧縮済みの JS |
| [gam0022 の記事](https://qiita.com/gam0022/items/9875480d33e03fe2113c) | 最低限これより上 | 宝石のレイトレースを日本語で解説。コードは MIT | 宝石の反射は全反射だけ。たくさん並べるのは負荷のため断念している | 記事・リポジトリのライセンス |
| [gemrenderer](https://github.com/rubjo/gemrenderer/) | 最低限これより上 | 宝石のレイトレース。MIT | 虹色は赤・緑・青の3色分だけ。濁った石や、虹色の斑の石が無い | README・コードの語句検索 |
| [webgi-jewelry](https://github.com/ektogamat/webgi-jewelry) | できればこれより上 | 指輪を見せる Web ページのひな形 | CC BY-NC-ND で、営利利用も改変版の配布もできない。描画は外部の SDK の中にあり、コードを参照できない | README・ライセンス・ファイルの一覧 |

宝石の万華鏡と金の延べ棒は、4つのどれにも見当たらなかった。Diamond WebGL のコードは、実装の参考にしない（ADR 0001）。

### 金の延べ棒のサンプル
| 作品 | できること | 足りなかった物 | 確かめた物 |
|---|---|---|---|
| [atelier-intelligence](https://github.com/onepuya/atelier-intelligence) | 延べ棒を three.js で描く（`src/gl/ingot.js`）。刻印だけをつや消しにし、細長い灯りで縁を光らせる。MIT | 金の色は決め打ちの1色。面は均一に磨いた物で、傷やうねりが無い | `src/gl/ingot.js` |
| [pbrt-v4](https://github.com/mmp/pbrt-v4) | 金を測った光学定数を持つ、オフラインの描画ソフト。Apache-2.0 | ブラウザで動く物ではなく、延べ棒の作例でもない | コードの語句検索 |

### このプロジェクトが解決した課題
| 課題 | 解決 | 根拠 |
|---|---|---|
| 見た目の基準にした作品は、ライセンスが厳しく、読める形のソースも無い | ゼロから書き、読める MIT のコードにした | ADR 0001 |
| MIT の作品には、万華鏡が無い | レイトレースで描いた宝石を入れた万華鏡を、ドライとオイルワンドの2方式で作った。3次元の万華鏡もある | ADR 0019・0031 |
| 虹色が、決まった3色分だけ | 1回の描画で使う波長は3つ（既定）だが、画素ごと・描画の回ごとにずらし、410〜690 nm を重ねる | `packages/gem/shaders.js` の `waveOffset` |
| 濁った石や、虹色の斑の石が無い | 翡翠・琥珀・オパール（白と黒）を、濁りと斑の仕組みから描く | ADR 0023 |
| ブラウザで動く金の延べ棒は、色が決め打ちで、面が均一 | 金を測った光学定数から映り込みを計算し、面の粒・ひっかき傷・不規則さまで描く | ADR 0033 |

### 言えないこと
| 言えないこと | 理由 |
|---|---|
| MIT の宝石のレイトレースは、ほかに無い | gemrenderer と gam0022 のコードが MIT |
| MIT の金の延べ棒のコードは、ほかに無い | atelier-intelligence が MIT |
| 参考サイトには金属の表現が無い | Diamond WebGL と webgi-jewelry に指輪がある |
| 仮想の宝石の万華鏡は、世界で初めて | 調べたのは上の作品と、過去のメモの範囲だけ |

## 美しさの仮説
メモから移した物で、ここでは出典を確かめていない。事実として引用しない。

- ダイヤならガラスより美しい、とは限らない。万華鏡は奥からの光で見るが、ブリリアントカットは上からの光を上に返す形なので、後ろから照らすと期待ほど輝かず、縁が暗く見えることもある。無色のダイヤは、色もほとんど足さない。
- 現実の万華鏡の美しさは、屈折率が約1.5しかない・鏡が光を失う・配置が偶然で決まる、という制約の揺らぎから生まれる。
- 仮想の美しさは、制約を外すことで生まれる。誇張しすぎると、飽きたり、作り物くさく見えたりする。
- 光る点のまわりににじみを描くと、画面の最大の明るさより明るく感じられる（グレア錯視）。
- 暗い部分を残すほうが、輝きが強く見える。
- 目は光の点滅に敏感で、少し動いているほうが美しく見える。
- 人は、回転や鏡映の対称と、中くらいの複雑さを好む。
- ゆっくりした変化は、次の形を予測する楽しみを生む。

## 実在する、宝石と万華鏡の作品
内容はメモから移した物で、ページは AI が未確認。

- [宝石が入った万華鏡（Makuake）](https://www.makuake.com/project/littletripjewel/): 傷や内包物があってジュエリーにならない宝石を使う
- [Kaleyedoscope（Fiat Lux）](https://fiatluxsf.com/products/kaleyedoscope): 内側を鏡面のホワイトゴールドにした筒で、白・青・黒のダイヤを煌めかせる
- [Randell Morgan の宝石万華鏡（Wescover）](https://wescover.com/p/gemstone-kaleidoscope-by-randell-morgan--PHJ6zBVZ1d): ダイヤ原石・オパール・トルマリン・ガーネットなどを三角形の鏡で映す
- [Colors of Maine（GIA の展示）](https://www.gia.edu/jp/gia-museum-exhibit-colors-of-maine): トルマリンとクォーツを18金に組んだ作品。宝石は外装に使っている
- [ダイヤモンドの砂時計（@DIME）](https://dime.jp/genre/1193254/): 万華鏡ではないが、約500粒のダイヤが落ちる砂時計を鏡張りのケースに入れて見せる
- [双晶カルサイト（GIA Gems & Gemology, Winter 1984）](https://www.gia.edu/gems-gemology/winter-1984-calcite-hurlbut): 宝石そのものが、万華鏡のような多重の像を生む
