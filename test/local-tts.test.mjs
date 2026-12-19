import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createLocalVoice, TEXT_ONLY } from '../src/local-voice.mjs';

function listen(server) {
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

const wav = Buffer.from('RIFF$\x00\x00\x00WAVEfmt ', 'binary');

test('Pocket TTS uses the local HTTP server and returns wav bytes', async () => {
  const server = createServer((req, res) => {
    assert.equal(req.url, '/generate');
    res.writeHead(200, { 'Content-Type': 'audio/wav' });
    res.end(wav);
  });
  const port = await listen(server);
  try {
    const voice = createLocalVoice({ backend: 'pocket', endpoint: `http://127.0.0.1:${port}` });
    const result = await voice.speak('Hello from Miso');
    assert.equal(result.fallback, false);
    assert.equal(result.backend, 'pocket');
    assert.ok(result.bytes.length > 0);
  } finally {
    server.close();
  }
});

test('missing local TTS falls back to text without throwing', async () => {
  const voice = createLocalVoice({
    backend: 'pocket',
    endpoint: 'http://127.0.0.1:1',
    which: async () => '',
  });
  const result = await voice.speak('Still here');
  assert.equal(result.fallback, true);
  assert.equal(result.reason, TEXT_ONLY);
  assert.equal(result.text, 'Still here');
});

test('voice backends dispatch to Kokoro, Qwen3-TTS and Haru hooks', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push([String(url), options?.method || 'GET']);
    return new Response(wav, { status: 200, headers: { 'Content-Type': 'audio/wav' } });
  };
  for (const backend of ['kokoro', 'qwen3', 'haru']) {
    const voice = createLocalVoice({
      backend,
      endpoint: 'http://127.0.0.1:9',
      fetchImpl,
      which: async () => '',
    });
    const result = await voice.speak('Dispatch check');
    assert.equal(result.fallback, false, backend);
    assert.equal(result.backend, backend);
  }
  assert.ok(calls.some(([url]) => url.endsWith('/tts')));
  assert.ok(calls.some(([url]) => url.endsWith('/v1/audio/speech')));
});

test('text backend never calls a speech server', async () => {
  let called = false;
  const voice = createLocalVoice({
    backend: 'text',
    fetchImpl: async () => {
      called = true;
      return new Response('nope');
    },
  });
  const result = await voice.speak('Caption only');
  assert.equal(result.fallback, true);
  assert.equal(called, false);
});

test('cancelling speech aborts the in-flight local request', async () => {
  let aborted = false;
  const voice = createLocalVoice({
    backend: 'qwen3',
    endpoint: 'http://127.0.0.1:8100',
    fetchImpl: (_url, options) => new Promise((_, reject) => {
      options.signal.addEventListener('abort', () => {
        aborted = true;
        reject(Object.assign(new Error('cancelled'), { name: 'AbortError' }));
      });
    }),
  });
  const pending = voice.speak('A long sentence');
  await new Promise(resolve => setTimeout(resolve, 20));
  voice.cancel();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(aborted, true);
});

test('TTS adapters refuse remote speech hosts', () => {
  assert.throws(() => createLocalVoice({ backend: 'pocket', endpoint: 'https://tts.example' }), /127\.0\.0\.1 or localhost/);
});
