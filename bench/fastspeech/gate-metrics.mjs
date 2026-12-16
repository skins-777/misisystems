import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadCiBaseline } from './ci-baseline.mjs';
import { fileURLToPath } from 'node:url';

/**
 * CI fastspeech scores for the improvement-loop gate (Vosk small, 1.0× tier only).
 */

const packageRoot = dirname(fileURLToPath(import.meta.url));
const defaultSnapshot = join(packageRoot, 'ci-gate-snapshot.json');

/** @typedef {{ count: number, routed: number, wrongRoute: number, meanWer: number }} FastspeechGate */

/**
 * @param {FastspeechGate | { total: number, routed: number, meanWer: number, count?: number, wrongRoute?: number }} raw
 * @returns {FastspeechGate | null}
 */
export function normalizeFastspeechGate(raw) {
  const count = raw.count ?? raw.total;
  if (!count) return null;
  const routed = raw.routed;
  const wrongRoute = raw.wrongRoute ?? count - routed;
  const meanWer = typeof raw.meanWer === 'number' ? raw.meanWer : 0;
  return { count, routed, wrongRoute, meanWer };
}

/**
 * @param {string} [dir] Repository or worktree root containing bench/fastspeech/
 * @returns {FastspeechGate}
 */
export function loadGateSnapshot(dir) {
  const path = dir ? join(dir, 'bench', 'fastspeech', 'ci-gate-snapshot.json') : defaultSnapshot;
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  const score = normalizeFastspeechGate({
    count: raw.count,
    total: raw.count,
    routed: raw.routed,
    meanWer: raw.meanWer
  });
  if (!score) throw new Error(`${path} is incomplete`);
  return score;
}

/**
 * Reference scores for gate "main" column: snapshot when present, else ci-baseline floors.
 * @param {string} dir Repository or worktree root
 * @returns {FastspeechGate | null}
 */
export function loadGateReference(dir) {
  const snap = join(dir, 'bench', 'fastspeech', 'ci-gate-snapshot.json');
  if (existsSync(snap)) return loadGateSnapshot(dir);
  const baseline = join(dir, 'bench', 'fastspeech', 'ci-baseline.json');
  if (!existsSync(baseline)) return null;
  const floor = loadCiBaseline(baseline);
  return normalizeFastspeechGate({
    count: floor.total,
    routed: floor.minRouted,
    meanWer: floor.maxMeanWer
  });
}

/**
 * @param {Record<string, { tiers: Record<string, { count: number, routed: number, wrongRoute: number, meanWer: number }> }>} byModel
 * @param {string} [modelId]
 * @returns {FastspeechGate | null}
 */
export function ciVoskTier1Score(byModel, modelId = 'vosk') {
  const tier = byModel[modelId]?.tiers?.['1'];
  if (!tier || tier.count === 0) return null;
  return {
    count: tier.count,
    routed: tier.routed,
    wrongRoute: tier.wrongRoute,
    meanWer: tier.meanWer
  };
}

/**
 * @param {FastspeechGate} score
 */
export function fastspeechGateLine(score) {
  const rounded = {
    ...score,
    meanWer: Math.round(score.meanWer * 10_000) / 10_000
  };
  return `GATE ${JSON.stringify({ fastspeech: rounded })}`;
}

/**
 * @param {string} stdout
 * @returns {FastspeechGate | null}
 */
export function parseFastspeechLegacy(stdout) {
  const match = stdout.match(/^\s*1x\s+WER\s+([\d.]+)%\s+routing\s+(\d+)\/(\d+)/m);
  if (!match) return null;
  const meanWer = Math.round(Number(match[1]) * 100) / 10_000;
  const routed = Number(match[2]);
  const count = Number(match[3]);
  if (!count) return null;
  return { count, routed, wrongRoute: count - routed, meanWer };
}

/**
 * @param {string} stdout
 * @returns {FastspeechGate | null}
 */
export function parseFastspeechGate(stdout) {
  const line = stdout.split('\n').reverse().find(entry => entry.startsWith('GATE '));
  if (line) {
    try {
      const payload = JSON.parse(line.slice(5));
      const f = payload.fastspeech;
      if (f) return normalizeFastspeechGate(f);
    } catch { /* fall through */ }
  }
  return parseFastspeechLegacy(stdout);
}

/**
 * @param {FastspeechGate | null} main
 * @param {FastspeechGate | null} head
 * @returns {string[]}
 */
export function fastspeechRegressions(main, head) {
  const worse = [];
  if (!head) {
    worse.push('fastspeech CI produced no score on head');
    return worse;
  }
  if (!main) return worse;
  if (head.count < main.count) worse.push(`fastspeech count moved from ${main.count} to ${head.count}`);
  if (head.routed < main.routed) worse.push(`fastspeech routed moved from ${main.routed} to ${head.routed}`);
  if (head.wrongRoute > main.wrongRoute) {
    worse.push(`fastspeech wrongRoute moved from ${main.wrongRoute} to ${head.wrongRoute}`);
  }
  if (head.meanWer > main.meanWer + 1e-6) {
    const fmt = v => `${(v * 100).toFixed(2)}%`;
    worse.push(`fastspeech mean WER moved from ${fmt(main.meanWer)} to ${fmt(head.meanWer)}`);
  }
  return worse;
}