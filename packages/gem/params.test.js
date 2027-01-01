import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeParams, DEFAULT_PARAMS, ANIM_AMOUNT, ANIM_FRAMES } from './gem-renderer.js';

test('the defaults of the default motion are the DEFAULT_PARAMS values', () => {
  assert.equal(ANIM_FRAMES[DEFAULT_PARAMS.anim], DEFAULT_PARAMS.frames);
  assert.equal(ANIM_AMOUNT[DEFAULT_PARAMS.anim], DEFAULT_PARAMS.amount);
  assert.deepEqual(Object.keys(ANIM_FRAMES).sort(), Object.keys(ANIM_AMOUNT).sort());
});

test('missing frames and amount take the motion\'s defaults', () => {
  for (const anim of Object.keys(ANIM_FRAMES)) {
    const p = normalizeParams({ anim });
    assert.equal(p.frames, ANIM_FRAMES[anim], anim);
    assert.equal(p.amount, ANIM_AMOUNT[anim], anim);
  }
  assert.equal(normalizeParams({ anim: 'lights' }).frames, 240);
  assert.equal(normalizeParams({}).frames, 120);
});

test('frames and amount written in the params win over the motion\'s defaults', () => {
  const p = normalizeParams({ anim: 'spin', frames: 12, amount: 60 });
  assert.equal(p.frames, 12);
  assert.equal(p.amount, 60);
  assert.equal(normalizeParams({ anim: 'lights', frames: '16' }).frames, 16);
});

test('an unknown motion falls back to DEFAULT_PARAMS', () => {
  const p = normalizeParams({ anim: 'wobble' });
  assert.equal(p.frames, DEFAULT_PARAMS.frames);
  assert.equal(p.amount, DEFAULT_PARAMS.amount);
});
