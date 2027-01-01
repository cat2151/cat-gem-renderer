# 0008 較正: 正解は光路ごとに1波長を追う Mitsuba の GPU 描画、比較は物理の部分だけ

- 状態: 採用
- 決定者: user（較正を Mitsuba 3 の spectral variant と NVIDIA FLIP で行い、宝石の定義は params JSON ひとつ）／user（正解を GPU で描く、正解側に蛍光を足す）／AI（分散の出し方、蛍光の計算のしかた、比べる範囲、幾何と環境の受け渡し）

## 決定
- 分散は、光路1本に波長を1つだけ持たせ、その波長の屈折率（コアと同じ Cauchy の式）で曲げる自前の BSDF で出す。Mitsuba の `cuda_ad_spectral`（NVIDIA GPU）で描く（`packages/reference/dispersion.py`）。
- 蛍光は、params の `fluor` の意味（吸った緑と青の光のうち、赤で戻る割合）を近似せずに計算する。視線の光路の中の点から一様な向きへ光路をもう1本たどって、届く緑と青の光を測り、その赤を線形 sRGB の赤に足す（`packages/reference/fluorescence.py`）。吸収は RGB ごとの係数（`absorption()`）を使う。
- 正解とリアルタイム版は「物理の部分」だけで比べる: リアルタイム版は bloom・star を切り背景を透明にして描き、正解の HDR にはリアルタイム版と同じ tone（`exp`・tone の式・`sat`・sRGB）と head shadow を Python で掛ける。FLIP は両方を黒の上に合成して LDR で取る。
- 幾何と環境は Node がコアの関数（`buildGeometry`・`generateEnvironment`・`frameMatrices`・`camera`・`absorption`）から書き出し（`packages/reference/export-scene.mjs`）、Python はそれを読むだけにする。

## 理由
- 組み込みの `dielectric` は全波長に1つの屈折率しか受け付けない（`int_ior` に spectrum を渡すと load で型エラー）。
- 自前の BSDF なら、全波長が1つの GPU kernel に収まり、屈折率・色を変えた直後でも1例数秒で描ける。
- 蛍光を別の画にして足すと、`fluor` が 0 の例の正解が変わらず、吸収の分光の仮定とも混ざらない。宝石の面で光が曲がるので、光源を直接ねらう近道は使えない。
- bloom・star・背景は画面空間の後処理で、物理の正解が無い。混ぜると誤差の大半が後処理の差になり、光学のどこが違うかが読めない。
- 同じ params から形を作る仕組みを2か所に持つと、片方だけ直したときに較正が別の形を比べることになる。

## 却下案
- 波長を 32 本の帯に分け、帯ごとに組み込みの `dielectric` で描いて足す: 屈折率と帯の範囲が kernel に定数として埋め込まれ、屈折率や画像サイズを変えるたびに 32 個のコンパイルで約1分かかる。帯の幅による色の誤差も残る。
- CPU の `scalar_spectral` で描く: 1例に 30〜60 秒かかる。GPU の画との差は、乱数の seed だけを変えた差と同じ大きさ（ruby-glow で FLIP 0.021）で、CPU に残す精度上の理由が無い。
- CPU の LLVM variant で描く: pip の Mitsuba に LLVM の共有ライブラリが含まれず、初期化に失敗する。
- bloom・star まで含めて比べる: 正解側に同じ後処理を写すことになり、それは較正でなく後処理の写しの検査になる。

## 結果
- NVIDIA GPU の無い環境では較正できない。
- 正解は1例数秒（4096 spp、256 px）で描ける。較正は各例の frame 0 だけを比べる。
- 正解側が扱わないもの（多色性 `color2`・silk・オパールの斑（ADR 0023）、リアルタイム版の `bounces` 打ち切り）を持つ例は、その差も FLIP に混ざる。
- リアルタイム版の蛍光は正解と合わず、ずれの向きも照明と石の向きで変わる（赤の量が正解の 0.31〜2.09 倍。`docs/calibration-ruby-glow.html`）。一律の倍率では直らない。
- 蛍光が合っているかは `fluor` の値が同じときの話で、その値が実物のルビーの強さかは分からない。
- 吸収は `color` を Mitsuba の滑らかな分光にして掛けるので、正解の色は分光の形の選び方に依存する。これは較正の結果でなく正解側の仮定。
- `env: custom`（読み込んだ HDRI）の例は書き出しで error にし、較正しない。
