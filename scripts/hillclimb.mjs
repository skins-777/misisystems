// Reuse the gate's measured results. No network, model training or Git writes.
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { fastspeechRegressions } from '../bench/fastspeech/gate-metrics.mjs';

const higher = ['seek.correct', 'seek.direct', 'navigation.hits', 'speechRouting.correct', 'fastspeech.routed'];
const lower = ['seek.wrongActions', 'seek.wrongQuestions', 'navigation.falsePrompts', 'fastspeech.wrongRoute', 'fastspeech.meanWer'];
const sizes = ['seek.total', 'speechRouting.total', 'fastspeech.count'];
const statuses = ['testStatus', 'seekStatus', 'practiceStatus', 'speechStatus', 'fastStatus'];
const objectives = [...higher, ...lower];

function score(run, metric) {
  const [group, key] = metric.split('.');
  return run?.[group]?.[key];
}

function invalid(run) {
  return [...objectives, ...sizes, 'tests.pass', 'tests.fail', 'tests.skip'].filter(metric => {
    const n = score(run, metric);
    if (metric === 'fastspeech.meanWer') return !Number.isFinite(n) || n < 0;
    return !Number.isSafeInteger(n) || n < 0 || (sizes.includes(metric) && n === 0);
  });
}

export function gauntlet(main, head) {
  const missing = [...invalid(main), ...invalid(head)];
  if (missing.length) return ['Invalid or missing measurements: ' + [...new Set(missing)].join(', ')];
  const reasons = statuses.filter(k => head[k] !== 0).map(k => k + ' failed or missing');
  if (head.tests.fail || !head.tests.pass) reasons.push('Head tests failed or none passed');
  for (const key of [...objectives, ...sizes, 'tests.pass', 'tests.skip']) {
    if (key.startsWith('fastspeech.')) continue; // Keep the benchmark's WER tolerance.
    const before = score(main, key), after = score(head, key);
    const minimize = lower.includes(key) || key === 'tests.skip';
    if (minimize ? after > before : after < before) {
      reasons.push(`${key} moved from ${before} to ${after}`);
    }
  }
  return reasons.concat(fastspeechRegressions(main.fastspeech, head.fastspeech));
}

export function hillclimb(metric, trials) {
  if (!objectives.includes(metric) || !trials.length) {
    throw new Error('Choose a metric and at least one report. Metrics: ' + objectives.join(', '));
  }
  const { base, main } = trials[0];
  const sha = /^[0-9a-f]{40}$/;
  if (!sha.test(base) || gauntlet(main, main).length) throw new Error('Need a passing, measured baseline.');
  let best = base, incumbent = main;
  const history = [];
  const seen = new Set([base]);
  for (const { base: ref, main: baseline, head, commit } of trials) {
    if (base !== ref || !isDeepStrictEqual(main, baseline) || !sha.test(commit) || seen.has(commit)) {
      throw new Error('Use distinct candidates against one identical main revision and baseline.');
    }
    seen.add(commit);
    const reasons = gauntlet(incumbent, head);
    if (sizes.some(key => score(main, key) !== score(head, key))) reasons.push('Fixture counts changed');
    const before = score(incumbent, metric), after = score(head, metric);
    const better = higher.includes(metric) ? after > before : after < before;
    const decision = reasons.length ? 'blocked' : better ? 'advance' : 'keep';
    history.push({ commit, before, after, decision, reasons });
    if (decision === 'advance') {
      best = commit;
      incumbent = head;
    }
  }
  return { metric, best, history };
}

export function hillclimbNote(body, report) {
  const match = /^Hillclimb:[ \t]*([^\r\n]*)/im.exec(body || '');
  if (!match) return '';
  const metric = match[1].trim();
  if (!objectives.includes(metric)) return 'Hillclimb: unsupported metric. See IMPROVE.md.';
  if (gauntlet(report.main, report.main).length) return 'Hillclimb: blocked by baseline checks.';
  const [step] = hillclimb(metric, [report]).history;
  const why = step.reasons.length ? ' — ' + step.reasons.join(', ') : '';
  return `Hillclimb · ${metric}: **${step.decision}** (${step.before} → ${step.after})${why}. Advisory only.`;
}

if (import.meta.main) {
  const [metric, ...paths] = process.argv.slice(2);
  const reports = paths.map(path => JSON.parse(readFileSync(path, 'utf8')));
  console.log(JSON.stringify(hillclimb(metric, reports), null, 2));
}
