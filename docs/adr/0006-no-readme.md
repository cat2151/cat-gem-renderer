# 0006 README を置かない

- 状態: 置き換え済み（0032）
- 決定者: user（README を破棄する）／AI（README_AI も作らない）

## 決定
README.md も README_AI も置かない。README に書いていた事実は、それを使う場所に置く。

| 内容 | 置き場所 |
|---|---|
| コア API | `packages/gem/gem-renderer.js` の冒頭コメントと、そこから export する各関数の JSDoc |
| params | `DEFAULT_PARAMS` の注記 |
| CLI の使い方 | `gem-render --help` |
| エディタの開き方 | `file://` で開いたときの `#err` の案内（ADR 0005） |
| 設計の決定 | `docs/adr/` |

## 理由
- user が README の破棄を決めた。
- README はコードと別の場所に同じ事実を持つので、コードを変えるたびにずれる。使う場所に置けば、変える人がその場で直せる。

## 却下案
- README_AI（AI 向けの要約）を置く: README と同じく、コードの写しがずれる元になる。

## 結果
- GitHub のリポジトリのトップには説明が出ない。入口の説明は `--help` と各ファイルの冒頭が受け持つ。
