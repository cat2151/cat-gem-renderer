# 0002 層の間は params オブジェクト1つで受け渡す

- 状態: 採用
- 決定者: user（モジュールに分ける）／AI（受け渡しを params オブジェクト1つにする形）

## 決定
コア（`packages/gem`）・エディタ（`packages/gem-editor`）・CLI（`packages/gem-cli`）の間で受け渡す宝石の定義は、平らな params オブジェクト1つだけにする。エディタが書き出す JSON は params を `params` キーに包んだ形（ADR 0010）で、読む側は素の params も包んだ形も受け取る。出力サイズと supersample は宝石の定義ではないので params に入れず、`render()` の option で渡す。

## 理由
- user が、モジュールに分けて作り、後で検証しながら作り直していく前提を選んだ。層の間の境界が params 1つなら、どの層を作り直しても他の層は変わらない。
- エディタで調整した結果を、そのまま CLI で連番に書き出せる（JSON をそのまま渡すだけ）。

## 却下案
- 層ごとに別の設定形式を持ち、変換を挟む: 変換が層の数だけ増え、作り直すたびに両側を直すことになる。

## 結果
- params のキーと既定値は `DEFAULT_PARAMS`（`packages/gem/params.js`）が唯一の定義で、`normalizeParams` が欠けた値を補う。例外は `amount` と `frames` で、欠けていれば `anim` ごとの既定（同ファイルの `ANIM_AMOUNT`・`ANIM_FRAMES`）になる（user の決定: 照明・宝石を1周させる動きは既定のコマ数を増やす）。エディタも Motion を変えたとき同じ表で合わせる。
