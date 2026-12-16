import test from 'node:test';
import assert from 'node:assert/strict';
import { repeatRequest } from '../src/voice-actions.mjs';

test('repeat phrases are recognized after politeness and wake-word stripping', () => {
  for (const phrase of [
    'do that again',
    'do it again',
    'that again',
    'repeat that',
    'repeat it',
    'same thing again',
    'once more',
    'one more time',
    'Mochi please do that again',
    'could you repeat that'
  ]) {
    assert.equal(repeatRequest(phrase), true, phrase);
  }
  for (const phrase of [
    'open youtube again',
    'play that again',
    'repeat after me',
    'scroll down',
    'explain this code',
    'never mind'
  ]) {
    assert.equal(repeatRequest(phrase), false, phrase);
  }
});