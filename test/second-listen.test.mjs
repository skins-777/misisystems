import assert from 'node:assert/strict';
import { secondDecoder } from '../src/second-listen.mjs';

assert.equal(secondDecoder({ MISO_WHISPER: '0' }), null, 'MISO_WHISPER=0 disables second pass');

assert.equal(
  secondDecoder(
    { MISO_WHISPER: '1', MISO_PARAKEET_SECOND: '1' },
    { parakeetReady: false, whisperReady: true }
  ),
  'whisper',
  'parakeet opt-in without weights falls back to whisper'
);

assert.equal(
  secondDecoder({
    MISO_WHISPER: '1',
    MISO_PARAKEET_SECOND: '1',
    MISO_PARAKEET_MODEL: '1'
  }),
  'parakeet',
  'opt-in uses parakeet when model files are present'
);

assert.equal(
  secondDecoder(
    { MISO_WHISPER: '1', MISO_PARAKEET_MODEL: '1' },
    { parakeetReady: true, whisperReady: true }
  ),
  'whisper',
  'parakeet weights alone do not enable parakeet without opt-in'
);

assert.equal(
  secondDecoder(
    { MISO_WHISPER: '1', MISO_PARAKEET_SECOND: '1', MISO_PARAKEET_MODEL: '1' },
    { parakeetReady: true, whisperReady: false }
  ),
  'parakeet',
  'parakeet can serve second pass without whisper installed'
);

console.log('second-listen decoder selection ok');