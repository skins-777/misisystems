import { runTestsRequest } from './repo-tasks.mjs';

const confirmYes = /^(?:yes|yeah|yep|yes please|go ahead|confirm)$/;
const confirmNo = /^(?:no|cancel|stop|forget it|never mind|nevermind)$/;

export function repoTaskDialogue({ say, runTests, repoName }) {
  let pending;

  function reset() {
    pending = null;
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
    if (pending && confirmNo.test(text)) {
      reset();
      say('Cancelled');
      return true;
    }
    if (wanted(text)) {
      reset();
      return offerRunTests();
    }
    if (!pending) return false;
    if (!confirmYes.test(text)) return false;
    reset();
    void (async () => {
      say('Running tests…');
      const message = await runTests();
      say(message);
    })();
    return true;
  }

  return { wanted, offerRunTests, respond, reset };
}