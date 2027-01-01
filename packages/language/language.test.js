import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGES, otherLanguage, readLanguage } from './language.js';

test('the kept language comes before the browser\'s', () => {
  for (const locale of ['ja-JP', 'en-US', 'fr']) for (const kept of ['en', 'ja']) assert.equal(readLanguage(kept, locale), kept);
});

test('with none kept, or one that does not exist, it is the browser\'s: Japanese, or English for any other', () => {
  for (const kept of [null, '', 'fr', 'JA', 'null', '{"language":"ja"}', 'toString']) {
    assert.deepEqual(['ja', 'ja-JP', 'en-US', 'fr', 'jam'].map(locale => readLanguage(kept, locale)), ['ja', 'ja', 'en', 'en', 'en'], String(kept));
  }
});

test('the button goes back and forth between the two', () => {
  assert.deepEqual(Object.keys(LANGUAGES).map(otherLanguage), ['ja', 'en']);
});
