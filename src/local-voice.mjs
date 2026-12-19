import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { localOrigin } from './local-url.mjs';
import { VOICE_BACKENDS } from './profiles.mjs';

export const TEXT_ONLY =
  'Spoken voice is not installed yet. Showing the reply as text.';

async function readAudio(res) {
  const type = res.headers.get('content-type') || 'audio/wav';
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!bytes.length) throw new Error('empty audio');
  return { bytes, mime: type.includes('audio') ? type.split(';')[0] : 'audio/wav' };
}

async function postLocal(fetchImpl, url, options, signal) {
  localOrigin(url);
  const res = await fetchImpl(url, { ...options, signal, redirect: 'error' });
  if (!res.ok) throw new Error('tts http ' + res.status);
  return readAudio(res);
}

async function runCli(spawnImpl, command, args, output, signal) {
  await new Promise((resolve, reject) => {
    const child = spawnImpl(command, args, { windowsHide: true, stdio: 'ignore' });
    const stop = () => {
      child.kill();
      reject(Object.assign(new Error('cancelled'), { name: 'AbortError' }));
    };
    if (signal) {
      if (signal.aborted) return stop();
      signal.addEventListener('abort', stop, { once: true });
    }
    child.on('error', reject);
    child.on('close', code => {
      signal?.removeEventListener('abort', stop);
      if (signal?.aborted) return;
      if (code === 0) resolve();
      else reject(new Error(command + ' exited ' + code));
    });
  });
  return { bytes: new Uint8Array(await readFile(output)), mime: 'audio/wav' };
}

async function withTempWav(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'miso-tts-'));
  const output = join(dir, 'speech.wav');
  try {
    return await fn(output);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

function cliName(backend, configured) {
  if (configured) return configured;
  return {
    pocket: 'pocket-tts',
    kokoro: 'kokoro',
    qwen3: 'qwen3-tts',
    haru: 'speech',
  }[backend] || '';
}

export function createLocalVoice({
  backend = 'pocket',
  endpoint = '',
  cli = '',
  model = '',
  fetchImpl = fetch,
  spawnImpl = spawn,
  which = defaultWhich,
} = {}) {
  const name = VOICE_BACKENDS.includes(backend) ? backend : 'pocket';
  if (endpoint) localOrigin(endpoint);
  let current = null;

  function cancel() {
    current?.abort();
    current = null;
  }

  async function speak(text, { signal } = {}) {
    const phrase = String(text || '').trim();
    if (!phrase) return { fallback: true, reason: TEXT_ONLY, text: '' };
    if (name === 'text') return { fallback: true, reason: '', text: phrase };
    cancel();
    const abort = new AbortController();
    current = abort;
    const combined = signal ? AbortSignal.any([signal, abort.signal]) : abort.signal;
    try {
      const audio = await synthesize(phrase, combined);
      if (combined.aborted) {
        const error = new Error('cancelled');
        error.name = 'AbortError';
        throw error;
      }
      return { ...audio, fallback: false, text: phrase, backend: name };
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      return { fallback: true, reason: TEXT_ONLY, text: phrase, backend: name };
    } finally {
      if (current === abort) current = null;
    }
  }

  async function synthesize(phrase, signal) {
    if (name === 'pocket') return pocket(phrase, signal);
    if (name === 'kokoro') return kokoro(phrase, signal);
    if (name === 'qwen3') return qwen3(phrase, signal);
    if (name === 'haru') return haru(phrase, signal);
    throw new Error('unknown backend');
  }

  async function pocket(phrase, signal) {
    const origin = endpoint ? localOrigin(endpoint) : 'http://127.0.0.1:8000';
    try {
      return await postLocal(fetchImpl, origin + '/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: phrase }),
      }, signal);
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
    }
    try {
      const form = new FormData();
      form.set('text', phrase);
      return await postLocal(fetchImpl, origin + '/tts', { method: 'POST', body: form }, signal);
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
    }
    const command = await which(cliName('pocket', cli));
    if (!command) throw new Error('pocket missing');
    return withTempWav(output => runCli(spawnImpl, command, [
      'generate', '--text', phrase, '--output-path', output, '--quiet',
    ], output, signal));
  }

  async function kokoro(phrase, signal) {
    if (endpoint) {
      try {
        return await postLocal(fetchImpl, localOrigin(endpoint) + '/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: phrase }),
        }, signal);
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
      }
    }
    const command = await which(cliName('kokoro', cli)) || await which('ksay');
    if (!command) throw new Error('kokoro missing');
    return withTempWav(output => {
      const args = command.endsWith('ksay') || command.endsWith('ksay.exe')
        ? [phrase, '-o', output]
        : ['speak', phrase, '-o', output];
      return runCli(spawnImpl, command, args, output, signal);
    });
  }

  async function qwen3(phrase, signal) {
    const origin = endpoint ? localOrigin(endpoint) : 'http://127.0.0.1:8100';
    try {
      return await postLocal(fetchImpl, origin + '/v1/audio/speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: model || 'qwen3-tts',
          input: phrase,
          voice: 'ryan',
          response_format: 'wav',
        }),
      }, signal);
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
    }
    const command = await which(cliName('qwen3', cli));
    if (!command) throw new Error('qwen3 missing');
    return withTempWav(output => runCli(spawnImpl, command, [
      '--text', phrase, '--output', output,
    ], output, signal));
  }

  async function haru(phrase, signal) {
    if (endpoint) {
      try {
        return await postLocal(fetchImpl, localOrigin(endpoint) + '/v1/audio/speech', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: model || 'haru-4b', input: phrase }),
        }, signal);
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
      }
    }
    const command = await which(cliName('haru', cli));
    if (!command) throw new Error('haru missing');
    return withTempWav(output => runCli(spawnImpl, command, [
      'tts', model || 'haru-4b', phrase, '-o', output,
    ], output, signal));
  }

  return { backend: name, speak, cancel };
}

async function defaultWhich(command) {
  if (!command) return '';
  const paths = (process.env.PATH || '').split(process.platform === 'win32' ? ';' : ':');
  const names = process.platform === 'win32' ? [command, command + '.exe'] : [command];
  const { access } = await import('node:fs/promises');
  for (const dir of paths) {
    for (const name of names) {
      const full = join(dir, name);
      try {
        await access(full);
        return full;
      } catch {}
    }
  }
  return '';
}
