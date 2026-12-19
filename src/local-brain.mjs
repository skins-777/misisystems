import { spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { localOrigin } from './local-url.mjs';

export const BRAIN_OFFLINE =
  'The local brain is not running. Start llama-server on this PC with scripts/start-llama.ps1, then ask again.';

export function brainOfflineMessage(detail = '') {
  return detail ? BRAIN_OFFLINE + ' ' + detail : BRAIN_OFFLINE;
}

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export function llamaServerCandidates(root = join(import.meta.dirname, '..')) {
  return [
    join(root, 'out', 'llama', 'llama-server.exe'),
    join(root, 'out', 'llama', 'llama-server'),
    'llama-server.exe',
    'llama-server',
  ];
}

export async function findLlamaServer(root) {
  for (const candidate of llamaServerCandidates(root)) {
    if (candidate.includes('\\') || candidate.includes('/')) {
      if (await exists(candidate)) return candidate;
    }
  }
  return '';
}

export function createLocalBrain({
  endpoint = 'http://127.0.0.1:8080',
  model = 'local-model',
  systemPrompt = '',
  fetchImpl = fetch,
  autoStart = false,
  startServer,
  timeoutMs = 20000,
} = {}) {
  const origin = localOrigin(endpoint);
  let starting = null;

  async function request(path, options = {}) {
    const url = origin + path;
    localOrigin(url);
    const signal = options.signal;
    const timer = timeoutMs ? AbortSignal.timeout(timeoutMs) : null;
    const combined = signal && timer ? AbortSignal.any([signal, timer]) : signal || timer;
    return fetchImpl(url, { ...options, signal: combined, redirect: 'error' });
  }

  async function health() {
    try {
      const res = await request('/health', { method: 'GET' });
      if (res.ok) return { ok: true };
      const models = await request('/v1/models', { method: 'GET' });
      return { ok: models.ok };
    } catch {
      return { ok: false };
    }
  }

  async function ensureRunning() {
    const first = await health();
    if (first.ok) return first;
    if (!autoStart || typeof startServer !== 'function') return { ok: false, offline: true };
    if (!starting) {
      starting = Promise.resolve()
        .then(() => startServer())
        .catch(() => null)
        .finally(() => { starting = null; });
    }
    await starting;
    for (let i = 0; i < 20; i++) {
      const next = await health();
      if (next.ok) return next;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    return { ok: false, offline: true };
  }

  async function chat(messages, { signal } = {}) {
    const ready = await ensureRunning();
    if (!ready.ok) {
      const error = new Error(BRAIN_OFFLINE);
      error.offline = true;
      throw error;
    }
    const body = {
      model,
      temperature: 0.6,
      max_tokens: 220,
      messages: [
        ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
        ...messages,
      ],
    };
    let res;
    try {
      res = await request('/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      });
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      const offline = new Error(BRAIN_OFFLINE);
      offline.offline = true;
      throw offline;
    }
    if (!res.ok) {
      const failed = new Error('The local brain could not answer (' + res.status + '). Try again.');
      failed.status = res.status;
      throw failed;
    }
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || !text.trim()) {
      throw new Error('The local brain returned an empty answer. Try asking again.');
    }
    return text.trim();
  }

  return { origin, health, ensureRunning, chat };
}

export function spawnLlamaServer({
  binary,
  modelPath,
  host = '127.0.0.1',
  port = 8080,
  ngl = 99,
  spawnImpl = spawn,
} = {}) {
  if (!binary || !modelPath) return null;
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error('llama-server must bind to 127.0.0.1.');
  }
  const child = spawnImpl(binary, [
    '-m', modelPath,
    '--host', host,
    '--port', String(port),
    '-ngl', String(ngl),
    '--no-webui',
  ], { windowsHide: true, stdio: 'ignore' });
  child.unref?.();
  return child;
}
