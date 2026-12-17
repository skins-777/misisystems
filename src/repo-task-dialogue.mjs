import {
  runTestsRequest, runPackageScriptRequest, runThenReadOutputRequest,
  commandOutputTarget, commandOutputMoreTarget,
  commandOutputRunPrompt, speakTestOutputPage,
} from './repo-tasks.mjs';

const confirmYes = /^(?:yes|yeah|yep|yes please|go ahead|confirm)$/;
const confirmNo = /^(?:no|cancel|stop|forget it|never mind|nevermind)$/;

export function repoTaskDialogue({ say, runTests, runPackageScript, repoName }) {
  let pending;
  let lastRun = null;
  let lastRunKind = null;
  let testReadOffset = 0;

  function reset() {
    pending = null;
    lastRun = null;
    lastRunKind = null;
    testReadOffset = 0;
  }

  function missingOutputMessage(kind) {
    const prompt = commandOutputRunPrompt[kind] ?? 'run the command';
    const label = kind === 'test' ? 'test' : kind;
    return `No ${label} output yet. Say ${prompt} first.`;
  }

  function speakStoredOutput(kind, fromOffset) {
    if (!lastRun || typeof lastRun === 'string' || lastRunKind !== kind) {
      say(missingOutputMessage(kind));
      return true;
    }
    const page = speakTestOutputPage(lastRun, fromOffset, kind);
    testReadOffset = page.nextOffset;
    say(page.speech);
    return true;
  }

  function wanted(text) {
    return runTestsRequest(text) || !!runPackageScriptRequest(text) || !!runThenReadOutputRequest(text);
  }

  function offerRun(kind, script, intro = '', thenReadOutput = false) {
    const name = repoName();
    if (!name) {
      say('Choose a trusted Git repository first.');
      return false;
    }
    pending = { kind, script, thenReadOutput: !!thenReadOutput };
    const label = kind === 'runTests' ? 'tests' : script;
    const lead = intro ? `${intro.trim()} ` : '';
    say(`${lead}Run ${label} in ${name}? Say yes or no.`);
    return true;
  }

  function queueRunTests(intro) {
    return offerRun('runTests', undefined, intro);
  }

  function offerRunTests() {
    return offerRun('runTests');
  }

  function respond(text) {
    const moreKind = commandOutputMoreTarget(text);
    if (moreKind) {
      return speakStoredOutput(moreKind, testReadOffset);
    }
    const readKind = commandOutputTarget(text);
    if (readKind) {
      testReadOffset = 0;
      return speakStoredOutput(readKind, 0);
    }
    if (pending && confirmNo.test(text)) {
      pending = null;
      say('Cancelled');
      return true;
    }
    const chain = runThenReadOutputRequest(text);
    if (chain) {
      pending = null;
      if (chain.kind === 'runTests') return offerRun('runTests', undefined, '', true);
      if (chain.kind === 'runPackageScript' && runPackageScript) {
        return offerRun('runPackageScript', chain.script, '', true);
      }
      return false;
    }
    const script = runPackageScriptRequest(text);
    if (script && runPackageScript) {
      pending = null;
      return offerRun('runPackageScript', script);
    }
    if (runTestsRequest(text)) {
      pending = null;
      return offerRunTests();
    }
    if (!pending) return false;
    if (!confirmYes.test(text)) return false;
    const job = pending;
    pending = null;
    void (async () => {
      if (job.kind === 'runTests') {
        say('Running tests…');
        const result = await runTests();
        finishRun(result, 'test', job.thenReadOutput);
        return;
      }
      if (job.kind === 'runPackageScript' && runPackageScript) {
        say(`Running ${job.script}…`);
        const result = await runPackageScript(job.script);
        finishRun(result, job.script, job.thenReadOutput);
      }
    })();
    return true;
  }

  function finishRun(result, kind, thenReadOutput = false) {
    if (typeof result === 'string') {
      lastRun = null;
      lastRunKind = null;
      say(result);
      return;
    }
    lastRun = result;
    lastRunKind = kind;
    testReadOffset = 0;
    say(result.summary);
    if (thenReadOutput) speakStoredOutput(kind === 'test' ? 'test' : kind, 0);
  }

  return { wanted, offerRunTests, queueRunTests, respond, reset };
}