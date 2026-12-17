import { runTestsRequest, testOutputRequest, spokenTestDetail } from './repo-tasks.mjs';

const confirmYes = /^(?:yes|yeah|yep|yes please|go ahead|confirm)$/;
const confirmNo = /^(?:no|cancel|stop|forget it|never mind|nevermind)$/;

export function repoTaskDialogue({ say, runTests, repoName }) {
  let pending;
  let lastRun = null;

  function reset() {
    pending = null;
    lastRun = null;
  }

  function wanted(text) {
    return runTestsRequest(text);
  }

  function offerRunTests() {
    const name = repoName();
    if (!name) {
      say('Choose a trusted Git repository first.');
      return false;
    }
    pending = { kind: 'runTests' };
    say(`Run tests in ${name}? Say yes or no.`);
    return true;
  }

  function respond(text) {
    if (testOutputRequest(text)) {
      if (!lastRun || typeof lastRun === 'string') {
        say('No test output yet. Say run the tests first.');
        return true;
      }
      say(spokenTestDetail(lastRun));
      return true;
    }
    if (pending && confirmNo.test(text)) {
      pending = null;
      say('Cancelled');
      return true;
    }
    if (wanted(text)) {
      pending = null;
      return offerRunTests();
    }
    if (!pending) return false;
    if (!confirmYes.test(text)) return false;
    pending = null;
    void (async () => {
      say('Running tests…');
      const result = await runTests();
      if (typeof result === 'string') {
        lastRun = null;
        say(result);
        return;
      }
      lastRun = result;
      say(result.summary);
    })();
    return true;
  }

  return { wanted, offerRunTests, respond, reset };
}