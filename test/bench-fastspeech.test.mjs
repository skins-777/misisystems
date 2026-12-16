import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertCiBaseline, loadCiBaseline } from '../bench/fastspeech/ci-baseline.mjs';
import { normalizeWords, wordErrorRate } from '../bench/fastspeech/wer.mjs';
import { scoreUtterances } from '../bench/fastspeech/score.mjs';

describe('fastspeech WER', () => {
  it('normalizes case and punctuation', () => {
    assert.deepEqual(normalizeWords('Open a NEW tab!!!'), ['open', 'a', 'new', 'tab']);
  });
  it('scores substitutions', () => {
    assert.equal(wordErrorRate('skip forward thirty seconds', 'skip forward thirteen seconds'), 0.25);
  });
});

describe('fastspeech CI baseline', () => {
  const baseline = loadCiBaseline();

  it('rejects routing or WER regressions on the pinned 1.0× Vosk floor', () => {
    assert.throws(
      () => assertCiBaseline({ routed: baseline.minRouted - 1, count: baseline.total, meanWer: 0.1 }, baseline),
      /below minimum/
    );
    assert.throws(
      () => assertCiBaseline({ routed: baseline.minRouted, count: baseline.total, meanWer: baseline.maxMeanWer + 0.01 }, baseline),
      /above maximum/
    );
    assert.doesNotThrow(() =>
      assertCiBaseline({ routed: baseline.minRouted, count: baseline.total, meanWer: baseline.maxMeanWer }, baseline)
    );
  });
});

describe('fastspeech routing score', () => {
  it('counts routeSpeechResult matches', () => {
    const s = scoreUtterances([
      {
        phraseId: 8,
        tier: 1,
        reference: 'open a new tab',
        hypothesis: 'open a new tab',
        resultLine: 'speech open a new tab',
        latencyMs: 100
      }
    ]);
    assert.equal(s.routed, 1);
    assert.equal(s.meanWer, 0);
  });
});