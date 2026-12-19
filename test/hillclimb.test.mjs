import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gauntlet, hillclimb, hillclimbNote } from '../scripts/hillclimb.mjs';

function result() {
  return {
    tests: { pass: 100, skip: 1, fail: 0 },
    seek: { total: 75, correct: 70, direct: 68, wrongActions: 0, wrongQuestions: 1 },
    navigation: { hits: 32, falsePrompts: 0 },
    speechRouting: { total: 18, correct: 18 },
    fastspeech: { routed: 7, wrongRoute: 9, meanWer: .22, count: 16 },
    testStatus: 0, seekStatus: 0, practiceStatus: 0, speechStatus: 0, fastStatus: 0
  };
}

function trial(id, correct) {
  const head = result();
  head.seek.correct = correct;
  return { base: 'a'.repeat(40), commit: id.repeat(40), main: result(), head };
}

test('Gauntlet rejects a broken check, missing evidence or any regression', () => {
  assert.deepEqual(gauntlet(result(), result()), []);
  for (const change of [
    r => { r.testStatus = 1; }, r => { r.practiceStatus = null; },
    r => { r.tests.skip++; }, r => { r.tests.fail++; }, r => { r.tests.pass--; },
    r => { r.seek.wrongActions++; }, r => { r.seek.total--; },
    r => { r.navigation.falsePrompts++; }, r => { r.speechRouting.correct--; },
    r => { delete r.fastspeech; }, r => { r.fastspeech.meanWer = NaN; },
    r => { r.fastspeech.meanWer += .01; }, r => { r.fastspeech.count--; }
  ]) {
    const head = result();
    change(head);
    assert.ok(gauntlet(result(), head).length);
  }
});

test('Hillclimb keeps the best eligible commit, never advances on ties or failed checks', () => {
  const first = trial('b', 72), broken = trial('c', 75), tie = trial('d', 72);
  broken.head.speechStatus = 1;
  tie.head.tests.pass += 10;
  const run = hillclimb('seek.correct', [first, broken, tie, trial('e', 73)]);
  assert.equal(run.best, 'e'.repeat(40));
  assert.deepEqual(run.history.map(r => r.decision), ['advance', 'blocked', 'keep', 'advance']);
});

test('Hillclimb minimizes error and protects gains on other measures', () => {
  const first = trial('b', 72), next = trial('c', 71);
  first.head.fastspeech.meanWer = .20;
  next.head.fastspeech.meanWer = .19;
  const run = hillclimb('fastspeech.meanWer', [first, next]);
  assert.equal(run.best, first.commit);
  assert.match(run.history[1].reasons.join(), /seek.correct/);
});

test('Hillclimb rejects mismatched baselines, test-count objectives and expanded score sets', () => {
  const first = trial('b', 70), next = trial('c', 73);
  assert.equal(hillclimb('seek.correct', [first]).best, first.base);
  assert.throws(() => hillclimb('tests.pass', [first]));
  next.head.seek.total++;
  assert.equal(hillclimb('seek.correct', [next]).best, next.base);
  next.base = 'e'.repeat(40);
  assert.throws(() => hillclimb('seek.correct', [first, next]));
  next.base = first.base;
  next.main.tests.fail++;
  assert.throws(() => hillclimb('seek.correct', [next]));
});

test('PR feedback uses only the declared objective and never claims merge approval', () => {
  const run = trial('b', 71);
  assert.equal(hillclimbNote('ordinary feature', run), '');
  assert.match(hillclimbNote('Goal\r\nHillclimb: seek.correct\r\n', run), /advance.*70.*71/);
  assert.match(hillclimbNote('Hillclimb: navigation.hits', run), /keep/);
  assert.match(hillclimbNote('Hillclimb: tests.pass', run), /unsupported/);
  run.head.tests.fail++;
  assert.match(hillclimbNote('Hillclimb: seek.correct', run), /blocked/);
});
