// Compare this checkout with origin/main. Measure main's committed heads
// first, and never run train-seek or train-web: those rewrite the head JSON
// before evaluation and would score a fresh training run instead of main.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fastspeechRegressions, loadGateReference, parseFastspeechGate } from '../bench/fastspeech/gate-metrics.mjs';

const root = process.cwd();
const heads = ['seek-head.json', 'web-head.json', 'navigation-head.json', 'video-head.json', 'target-head.json'];
const marker = '<!-- miso-gate -->';

function run(args, cwd) {
  return spawnSync(process.execPath, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    timeout: 15 * 60 * 1000,
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' }
  });
}

function digest(dir) {
  return heads.map(name => createHash('sha256').update(readFileSync(join(dir, 'src', name))).digest('hex')).join('');
}

function gateLine(stdout) {
  const line = stdout.split('\n').reverse().find(entry => entry.startsWith('GATE '));
  if (!line) return null;
  return JSON.parse(line.slice(5));
}

function parseSeek(stdout) {
  const gate = gateLine(stdout);
  if (gate?.seek) return gate.seek;
  // origin/main prints the same object with console.log before this branch added a GATE line.
  const match = stdout.match(/\{\s*total:\s*(\d+),\s*direct:\s*(\d+),\s*correct:\s*(\d+),\s*wrongActions:\s*(\d+),\s*wrongQuestions:\s*(\d+)\s*\}/);
  if (!match) return null;
  const [, total, direct, correct, wrongActions, wrongQuestions] = match.map(Number);
  return { total, direct, correct, wrongActions, wrongQuestions };
}

function parseNavigation(stdout) {
  const gate = gateLine(stdout);
  if (gate?.navigation?.hits != null) return gate.navigation;
  const match = stdout.match(/installed:\s*\{[\s\S]*?hits:\s*(\d+)[\s\S]*?falsePrompts:\s*(\d+)/);
  if (!match) return null;
  return { hits: Number(match[1]), falsePrompts: Number(match[2]) };
}

function parseSpeechRouting(stdout) {
  const gate = gateLine(stdout);
  if (gate?.speechRouting) return gate.speechRouting;
  const match = stdout.match(/\{\s*total:\s*(\d+)\s*,\s*correct:\s*(\d+)\s*\}/);
  if (!match) return null;
  return { total: Number(match[1]), correct: Number(match[2]) };
}

function testFiles(dir) {
  return readdirSync(join(dir, 'test')).filter(name => name.endsWith('.test.mjs')).sort().map(name => join('test', name));
}

function countTests(text) {
  const counts = {};
  for (const line of text.split('\n')) {
    const match = line.match(/^\s*\S*\s*(tests|pass|fail|skipped)\s+(\d+)\s*$/);
    if (match) counts[match[1]] = Number(match[2]);
  }
  if (counts.pass == null || counts.fail == null) return null;
  return { pass: counts.pass, fail: counts.fail, skip: counts.skipped ?? 0 };
}

function measure(dir, { fastspeechMode = 'run' } = {}) {
  const before = digest(dir);
  const seekRun = run(['scripts/evaluate-seek.mjs'], dir);
  const practiceRun = run(['scripts/practice-navigation.mjs'], dir);
  const speechScript = join(dir, 'scripts/evaluate-speech-routing.mjs');
  let speechRun = { status: 0, stdout: '', stderr: '' };
  if (existsSync(speechScript)) speechRun = run(['scripts/evaluate-speech-routing.mjs'], dir);
  let fastRun = { status: 0, stdout: '', stderr: '' };
  const fastBench = join(dir, 'bench', 'fastspeech', 'run.mjs');
  if (fastspeechMode === 'run' && existsSync(fastBench)) {
    fastRun = run(['bench/fastspeech/run.mjs', '--ci'], dir);
  }
  const testRun = run(['--test', ...testFiles(dir)], dir);
  if (digest(dir) !== before) {
    throw new Error(`Classifier heads in ${dir} changed during measurement. The gate does not retrain.`);
  }
  const seek = parseSeek(seekRun.stdout || '');
  const navigation = parseNavigation(practiceRun.stdout || '');
  const speechRouting = existsSync(speechScript)
    ? parseSpeechRouting(speechRun.stdout || '')
    : { total: 0, correct: 0 };
  const tests = countTests(`${testRun.stdout || ''}\n${testRun.stderr || ''}`);
  if (!seek) throw new Error(`Seek evaluation produced no score.\n${seekRun.stderr || seekRun.stdout}`);
  if (!navigation) throw new Error(`Navigation practice produced no score.\n${practiceRun.stderr || practiceRun.stdout}`);
  if (existsSync(speechScript) && !speechRouting) {
    throw new Error(`Speech routing evaluation produced no score.\n${speechRun.stderr || speechRun.stdout}`);
  }
  if (!tests) throw new Error(`Test run produced no summary (exit ${testRun.status}).\n${testRun.stderr || testRun.stdout}`);
  let fastspeech = null;
  if (fastspeechMode === 'snapshot') {
    fastspeech = loadGateReference(dir);
  } else if (fastspeechMode === 'run' && existsSync(fastBench)) {
    fastspeech = parseFastspeechGate(fastRun.stdout || '');
    if (fastRun.status !== 0) {
      throw new Error(`Fastspeech CI benchmark failed (exit ${fastRun.status}).\n${fastRun.stderr || fastRun.stdout}`);
    }
    if (!fastspeech) {
      throw new Error(`Fastspeech CI benchmark produced no score.\n${fastRun.stderr || fastRun.stdout}`);
    }
  }
  return {
    seek,
    navigation,
    speechRouting,
    fastspeech,
    tests,
    seekStatus: seekRun.status,
    practiceStatus: practiceRun.status,
    speechStatus: speechRun.status,
    fastStatus: fastRun.status,
    testStatus: testRun.status
  };
}

function linkDependency(from, to) {
  symlinkSync(from, to, 'dir');
}

function unlinkDependency(path) {
  try {
    if (lstatSync(path).isSymbolicLink()) unlinkSync(path);
  } catch { /* already gone */ }
}

function measureMain() {
  const listed = spawnSync('git', ['rev-parse', '--verify', 'origin/main'], { cwd: root, encoding: 'utf8' });
  if (listed.status !== 0) throw new Error('origin/main is not available. Fetch main before running the gate.');
  const dir = mkdtempSync(join(tmpdir(), 'miso-main-'));
  const added = spawnSync('git', ['worktree', 'add', '--detach', dir, 'origin/main'], { cwd: root, encoding: 'utf8' });
  if (added.status !== 0) throw new Error(added.stderr || 'Could not check out main.');
  try {
    linkDependency(join(root, 'node_modules'), join(dir, 'node_modules'));
    linkDependency(join(root, 'out'), join(dir, 'out'));
    const fastCache = join(root, 'bench', 'fastspeech', '.cache');
    if (existsSync(fastCache)) linkDependency(fastCache, join(dir, 'bench', 'fastspeech', '.cache'));
    return measure(dir, { fastspeechMode: 'snapshot' });
  } finally {
    unlinkDependency(join(dir, 'node_modules'));
    unlinkDependency(join(dir, 'out'));
    unlinkDependency(join(dir, 'bench', 'fastspeech', '.cache'));
    spawnSync('git', ['worktree', 'remove', '--force', dir], { cwd: root });
    rmSync(dir, { recursive: true, force: true });
  }
}

const worse = [];
function compare(name, mainValue, headValue, { higherIsBetter }) {
  const delta = headValue - mainValue;
  if (higherIsBetter ? delta < 0 : delta > 0) worse.push(`${name} moved from ${mainValue} to ${headValue}`);
  const sign = delta > 0 ? `+${delta}` : String(delta);
  return `| ${name} | ${mainValue} | ${headValue} | ${sign} |`;
}

function failedRuns(side) {
  return side.testStatus !== 0 || side.tests.fail > 0 || side.seekStatus !== 0 || side.practiceStatus !== 0
    || (side.speechRouting?.total > 0 && side.speechStatus !== 0)
    || (side.fastspeech && side.fastStatus !== 0);
}

console.log('Measuring origin/main before this checkout, without retraining.');
const main = measureMain();
console.log('Measuring this checkout.');
const head = measure(root, { fastspeechMode: 'run' });

const rows = [
  compare('tests passed', main.tests.pass, head.tests.pass, { higherIsBetter: true }),
  `| tests failed | ${main.tests.fail} | ${head.tests.fail} | ${head.tests.fail - main.tests.fail} |`,
  compare('tests skipped', main.tests.skip, head.tests.skip, { higherIsBetter: false }),
  compare('seek correct', main.seek.correct, head.seek.correct, { higherIsBetter: true }),
  compare('seek wrongActions', main.seek.wrongActions, head.seek.wrongActions, { higherIsBetter: false }),
  compare('seek wrongQuestions', main.seek.wrongQuestions, head.seek.wrongQuestions, { higherIsBetter: false }),
  compare('seek direct', main.seek.direct, head.seek.direct, { higherIsBetter: true }),
  compare('seek total', main.seek.total, head.seek.total, { higherIsBetter: true }),
  compare('navigation hits', main.navigation.hits, head.navigation.hits, { higherIsBetter: true }),
  compare('navigation falsePrompts', main.navigation.falsePrompts, head.navigation.falsePrompts, { higherIsBetter: false }),
  compare('speech routing correct', main.speechRouting.correct, head.speechRouting.correct, { higherIsBetter: true }),
  compare('speech routing total', main.speechRouting.total, head.speechRouting.total, { higherIsBetter: true })
];
if (!main.fastspeech && head.fastspeech) main.fastspeech = loadGateReference(root);
if (main.fastspeech && head.fastspeech) {
  const fmtWer = v => `${(v * 100).toFixed(2)}%`;
  const dRouted = head.fastspeech.routed - main.fastspeech.routed;
  const dWrong = head.fastspeech.wrongRoute - main.fastspeech.wrongRoute;
  const dWer = (head.fastspeech.meanWer - main.fastspeech.meanWer) * 100;
  const dCount = head.fastspeech.count - main.fastspeech.count;
  rows.push(
    `| fastspeech routed | ${main.fastspeech.routed} | ${head.fastspeech.routed} | ${dRouted > 0 ? `+${dRouted}` : String(dRouted)} |`,
    `| fastspeech wrongRoute | ${main.fastspeech.wrongRoute} | ${head.fastspeech.wrongRoute} | ${dWrong > 0 ? `+${dWrong}` : String(dWrong)} |`,
    `| fastspeech mean WER | ${fmtWer(main.fastspeech.meanWer)} | ${fmtWer(head.fastspeech.meanWer)} | ${dWer.toFixed(2)} pp |`,
    `| fastspeech count | ${main.fastspeech.count} | ${head.fastspeech.count} | ${dCount > 0 ? `+${dCount}` : String(dCount)} |`
  );
  worse.push(...fastspeechRegressions(main.fastspeech, head.fastspeech));
}

if (head.tests.fail > 0 || head.testStatus !== 0) worse.push(`head tests failed (${head.tests.fail} reported, exit ${head.testStatus})`);
if (head.seekStatus !== 0) worse.push(`seek evaluation exited ${head.seekStatus}`);
if (head.practiceStatus !== 0) worse.push(`navigation practice exited ${head.practiceStatus}`);
if (head.speechRouting.total > 0 && head.speechStatus !== 0) worse.push(`speech routing evaluation exited ${head.speechStatus}`);
if (head.fastspeech && head.fastStatus !== 0) worse.push(`fastspeech CI benchmark exited ${head.fastStatus}`);

const baseline = !worse.length && failedRuns(main)
  ? '\n\nMain still has failing checks. They are reported as the baseline. This checkout had to pass on its own.'
  : '';
const verdict = worse.length
  ? `Failed:\n\n${worse.map(item => `- ${item}`).join('\n')}`
  : `Passed. Head tests passed, and no score or holdout count got worse.${baseline}`;
const body = `${marker}
### Gate

| Measure | main | head | delta |
| --- | ---: | ---: | ---: |
${rows.join('\n')}

${verdict}
`;

console.log(body);

const eventName = process.env.GITHUB_EVENT_NAME;
if (eventName === 'pull_request') {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  if (!token || !repo || !process.env.GITHUB_EVENT_PATH) {
    throw new Error('A pull request gate needs GITHUB_TOKEN, GITHUB_REPOSITORY, and GITHUB_EVENT_PATH.');
  }
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const issue = event.pull_request?.number;
  if (!issue) throw new Error('This pull_request event has no number.');
  const [owner, name] = repo.split('/');
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'miso-gate',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  const list = await fetch(`https://api.github.com/repos/${owner}/${name}/issues/${issue}/comments?per_page=100`, { headers });
  if (!list.ok) throw new Error(`Could not list pull request comments (${list.status}).`);
  const comments = await list.json();
  const existing = comments.find(comment => comment.body?.includes(marker));
  const url = existing
    ? `https://api.github.com/repos/${owner}/${name}/issues/comments/${existing.id}`
    : `https://api.github.com/repos/${owner}/${name}/issues/${issue}/comments`;
  const posted = await fetch(url, {
    method: existing ? 'PATCH' : 'POST',
    headers,
    body: JSON.stringify({ body })
  });
  if (!posted.ok) throw new Error(`Could not post the gate comment (${posted.status}): ${await posted.text()}`);
  console.log(existing ? `Updated comment ${existing.id}` : `Posted a gate comment on #${issue}`);
}

if (worse.length) process.exit(1);
if (failedRuns(main)) console.log('Main has failing checks. They are the baseline; this checkout still had to pass on its own.');
