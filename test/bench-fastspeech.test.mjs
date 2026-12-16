import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertCiBaseline, loadCiBaseline } from '../bench/fastspeech/ci-baseline.mjs';
import {
  ciVoskTier1Score,
  fastspeechGateLine,
  fastspeechRegressions,
  loadGateSnapshot,
  normalizeFastspeechGate,
  parseFastspeechGate
} from '../bench/fastspeech/gate-metrics.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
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

describe('fastspeech gate metrics', () => {
  const repo = join(dirname(fileURLToPath(import.meta.url)), '..');

  it('loads the committed gate snapshot for main', () => {
    const snap = loadGateSnapshot(repo);
    assert.equal(snap.count, 16);
    assert.equal(snap.routed, 7);
    assert.equal(snap.wrongRoute, 9);
  });
  it('parses legacy human bench output from older main', () => {
    const legacy = '\n## vosk (Vosk small)\n  1x  WER 20.8%  routing 7/16  median 742 ms\n';
    assert.deepEqual(parseFastspeechGate(legacy), {
      count: 16,
      routed: 7,
      wrongRoute: 9,
      meanWer: 0.208
    });
  });
  it('normalizes GATE fastspeech objects that use total instead of count', () => {
    assert.deepEqual(normalizeFastspeechGate({ total: 16, routed: 7, meanWer: 0.21 }), {
      count: 16,
      routed: 7,
      wrongRoute: 9,
      meanWer: 0.21
    });
  });
  it('builds a GATE line for Vosk tier 1.0×', () => {
    const score = ciVoskTier1Score({
      vosk: { tiers: { '1': { count: 16, routed: 8, wrongRoute: 8, meanWer: 0.208 } } }
    });
    assert.deepEqual(score, { count: 16, routed: 8, wrongRoute: 8, meanWer: 0.208 });
    const line = fastspeechGateLine(score);
    assert.deepEqual(parseFastspeechGate(`noise\n${line}\n`), score);
  });
  it('flags routing and WER regressions against main', () => {
    const main = { count: 16, routed: 8, wrongRoute: 8, meanWer: 0.208 };
    assert.deepEqual(fastspeechRegressions(main, { ...main, routed: 7 }), [
      'fastspeech routed moved from 8 to 7'
    ]);
    assert.deepEqual(fastspeechRegressions(main, { ...main, wrongRoute: 9 }), [
      'fastspeech wrongRoute moved from 8 to 9'
    ]);
    assert.match(
      fastspeechRegressions(main, { ...main, meanWer: 0.22 })[0],
      /fastspeech mean WER moved/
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