import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));

/** @typedef {{ model: string, tier: number, total: number, minRouted: number, maxMeanWer: number }} FastspeechCiBaseline */

export function loadCiBaseline(path = join(root, 'ci-baseline.json')) {
  /** @type {FastspeechCiBaseline} */
  const baseline = JSON.parse(readFileSync(path, 'utf8'));
  if (!baseline.model || baseline.tier == null || baseline.total == null
    || baseline.minRouted == null || baseline.maxMeanWer == null) {
    throw new Error('ci-baseline.json is incomplete');
  }
  return baseline;
}

/**
 * @param {{ routed: number, count: number, meanWer: number }} score One speed-tier score from scoreUtterances / scoreByTier.
 * @param {FastspeechCiBaseline} baseline
 */
export function assertCiBaseline(score, baseline) {
  const errors = [];
  if (score.count !== baseline.total) {
    errors.push(`expected ${baseline.total} utterances, got ${score.count}`);
  }
  if (score.routed < baseline.minRouted) {
    errors.push(`routing ${score.routed}/${score.count} below minimum ${baseline.minRouted}/${baseline.total}`);
  }
  if (score.meanWer > baseline.maxMeanWer) {
    errors.push(`WER ${(score.meanWer * 100).toFixed(1)}% above maximum ${(baseline.maxMeanWer * 100).toFixed(1)}%`);
  }
  if (errors.length) {
    const err = new Error(`Fast speech CI baseline failed for ${baseline.model} at ${baseline.tier}×:\n- ${errors.join('\n- ')}`);
    err.metrics = { routed: score.routed, count: score.count, meanWer: score.meanWer };
    throw err;
  }
}