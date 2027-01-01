# 0018 万華鏡は、宝石コアに自分の WebGL の context と描く先を渡して描かせる

- 状態: 採用
- 決定者: AI の提案を user が採用（コアに共有の口を足して万華鏡を載せ替える、にじみの無い画では描画を省く、逆算の式をコアに置く、コアをファイルに分けて入口の名前を残す）／AI（照明の画像の持ち方、`dispose()` の範囲、描画の経路を1本にする形）

## 決定
- コアは `createSharedCore(gl)` で、使う側の context の中に、大きさの違う renderer をいくつでも作れるようにする。描く先（framebuffer と1辺の画素数）は使う側が渡し、コアは描くたびに読む。
- shader の program は1組を全部の renderer で使う。`setEnvironment()` で渡した線形光の画像の upload は、画像のデータごとに1つを使い回し、使う側が `forgetEnvironment()` を呼ぶまで残す。
- 共有の renderer の `dispose()` は、その renderer だけの物を消し、context・program・画像の upload は残す。
- canvas を1つ持つ `createRenderer(canvas)` も、中では同じ口を通す。
- `bloomI` と `starI` がどちらも 0 なら、コアはにじみの描画をしない。そのための option は作らない。
- コアの圧縮を逆算する式（`UNCURVE`）は、順方向の式と同じ `packages/gem/shaders.js` に置く。
- ほかの package は、入口の `packages/gem/gem-renderer.js` からだけ import する。

## 理由
- 万華鏡は、石の画を同じ context の texture として使う。コアが canvas にしか描けないと、使う側が偽の context を渡してコアの描画命令を横取りすることになり、コアの手順を直したとき、エラーも出ずに万華鏡の画だけが変わる。
- 石の形・光・大きさの組ごとに renderer が要るので、program と照明の画像を1つずつ持つと、作る時間も GPU の memory も石の種類の数だけ増える。
- 描画の経路が1本なら、宝石の画の比較が、万華鏡の使う経路も確かめる。

## 却下案
- 使う側が、描く先の大きさなどからにじみの描画を見分けて捨てる: コアが縮小した描画をほかの目的で使うと、それも捨てる。
- 石ごとの画を、コアの canvas から万華鏡の context へ写す: 石の数だけ転送が要る。
- コアから 8bit に丸めない線形光を受け取る: 逆算は要らなくなるが、万華鏡の画が変わる。

## 結果
- コアが描いた後は、context の program・framebuffer・viewport・texture などの設定が変わっている。使う側は、自分の描画の前に設定し直す。
- 使わなくなった照明の画像は、使う側が `forgetEnvironment()` を呼ばないと GPU の memory に残る。
