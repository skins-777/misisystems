import {
  runTestsRequest, runPackageScriptRequest, testOutputRequest, testOutputMoreRequest, speakTestOutputPage,
} from './repo-tasks.mjs';

const confirmYes = /^(?:yes|yeah|yep|yes please|go ahead|confirm)$/;
const confirmNo = /^(?:no|cancel|stop|forget it|never mind|nevermind)$/;

export function repoTaskDialogue({ say, runTests, runPackageScript, repoName }) {
  let pending;
  let lastRun = null;
  let testReadOffset = 0;

  function reset() {
    pending = null;
    lastRun = null;
    testReadOffset = 0;
  }

  function speakTestOutput(fromOffset) {
    if (!lastRun || typeof lastRun === 'string') {
      say('No test output yet. Say run the tests first.');
      return true;
    }
    const page = speakTestOutputPage(lastRun, fromOffset);
    testReadOffset = page.nextOffset;
    say(page.speech);
    return true;
  }

  function wanted(text) {
    return runTestsRequest(text) || !!runPackageScriptRequest(text);
  }

  function offerRun(kind, script) {
    const name = repoName();
    if (!name) {
      say('Choose a trusted Git repository first.');
      return false;
    }
    pending = { kind, script };
    const label = kind === 'runTests' ? 'tests' : script;
    say(`Run ${label} in ${name}? Say yes or no.`);
    return true;
  }

  function offerRunTests() {
    return offerRun('runTests');
  }

  function respond(text) {
    if (testOutputMoreRequest(text)) {
      if (!lastRun || typeof lastRun === 'string') {
        say('No test output yet. Say run the tests first.');
        return true;
      }
      return speakTestOutput(testReadOffset);
    }
    if (testOutputRequest(text)) {
      testReadOffset = 0;
      return speakTestOutput(0);
    }
    if (pending && confirmNo.test(text)) {
      pending = null;
      say('Cancelled');
      return true;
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
        finishRun(result);
        return;
      }
      if (job.kind === 'runPackageScript' && runPackageScript) {
        say(`Running ${job.script}…`);
        const result = await runPackageScript(job.script);
        finishRun(result);
      }
    })();
    return true;
  }

  function finishRun(result) {
    if (typeof result === 'string') {
      lastRun = null;
      say(result);
      return;
    }
    lastRun = result;
    testReadOffset = 0;
    say(result.summary);
  }

  return { wanted, offerRunTests, respond, reset };
}