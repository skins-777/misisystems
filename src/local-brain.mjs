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
  aliases = [],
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

  function normalizeModelName(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/\.gguf$/,'')
      .replace(/[^a-z0-9]+/g, '');
  }

  function modelMatches(served) {
    const wanted = [model, ...aliases].map(normalizeModelName).filter(Boolean);
    return served.some(name => {
      const value = normalizeModelName(name);
      return wanted.some(alias => value === alias || value.includes(alias) || alias.includes(value));
    });
  }

  async function servedModels() {
    try {
      const res = await request('/v1/models', { method: 'GET' });
      if (!res.ok) return [];
      const data = await res.json();
      const rows = data?.data || data?.models || [];
      return rows.map(item => item.id || item.name || item.model).filter(Boolean);
    } catch {
      return [];
    }
  }

  async function health() {
    try {
      const res = await request('/health', { method: 'GET' });
      let ok = res.ok;
      if (!ok) {
        const models = await request('/v1/models', { method: 'GET' });
        ok = models.ok;
      }
      if (!ok) return { ok: false };
      const served = await servedModels();
      if (served.length && !modelMatches(served)) {
        return {
          ok: false,
          mismatch: true,
          served,
          message: `The local brain is running, but it is serving ${served[0]} instead of ${model}. Restart llama-server with the selected model.`,
        };
      }
      return { ok: true, served };
    } catch {
      return { ok: false };
    }
  }

  async function ensureRunning() {
    const first = await health();
    if (first.ok) return first;
    if (first.mismatch) return first;
    if (!autoStart || typeof startServer !== 'function') return { ok: false, offline: true };
    if (!starting) {
      starting = Promise.resolve()
        .then(() => startServer())
        .catch(() => null)
        .finally(() => { starting = null; });
    }
    const started = await starting;
    if (!started) return { ok: false, offline: true };
    for (let i = 0; i < 20; i++) {
      const next = await health();
      if (next.ok || next.mismatch) return next;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    return { ok: false, offline: true };
  }

  async function chat(messages, { signal } = {}) {
    const ready = await ensureRunning();
    if (!ready.ok) {
      const error = new Error(ready.mismatch ? ready.message : BRAIN_OFFLINE);
      error.offline = !ready.mismatch;
      error.mismatch = !!ready.mismatch;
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
