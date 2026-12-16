import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { routeSpeechResult } from '../../src/speech-routing.mjs';
import { mean, median, wordErrorRate } from './wer.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(join(root, 'phrases.json'), 'utf8'));

/** @typedef {{ phraseId: number, tier: number, reference: string, hypothesis: string, resultLine: string, latencyMs: number }} UtteranceScore */

/**
 * Score decoded utterances against the speech-score routing table.
 * @param {UtteranceScore[]} rows
 * @param {{ expectedRoutes?: string[] }} [opts]
 */
export function scoreUtterances(rows, opts = {}) {
  const expected = opts.expectedRoutes ?? fixture.expectedRoutes;
  if (rows.some(r => r.phraseId < 0 || r.phraseId >= expected.length)) {
    throw new Error('phraseId out of range for expectedRoutes');
  }
  const wer = [];
  let routed = 0;
  let wrongRoute = 0;
  const latencies = [];
  const misses = [];
  for (const row of rows) {
    wer.push(wordErrorRate(row.reference, row.hypothesis));
    latencies.push(row.latencyMs);
    const want = expected[row.phraseId];
    const got = routeSpeechResult(row.resultLine);
    if (got === want) routed++;
    else {
      wrongRoute++;
      misses.push({ phraseId: row.phraseId, tier: row.tier, want, got, resultLine: row.resultLine, hypothesis: row.hypothesis });
    }
  }
  return {
    count: rows.length,
    meanWer: mean(wer),
    routed,
    wrongRoute,
    routingAccuracy: rows.length ? routed / rows.length : 0,
    medianLatencyMs: median(latencies),
    misses: misses.slice(0, 12)
  };
}

/**
 * Aggregate per speed tier.
 * @param {UtteranceScore[]} rows
 */
export function scoreByTier(rows) {
  const tiers = [...new Set(rows.map(r => r.tier))].sort((a, b) => a - b);
  const out = {};
  for (const tier of tiers) {
    out[String(tier)] = scoreUtterances(rows.filter(r => r.tier === tier));
  }
  return out;
}

export { fixture };