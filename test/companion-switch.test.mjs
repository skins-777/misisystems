import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCompanion, resolveCompanionRoot } from '../src/companion.mjs';
import { resolvePreset, loadProfile } from '../src/profiles.mjs';
import { createLocalVoice } from '../src/local-voice.mjs';

function listen(server) {
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

test('switching Miso to Mochi with blank preset and voice uses qwen-coder', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'miso-switch-'));
  const companion = await createCompanion({ userData: dir, which: async () => '' });
  assert.equal(companion.snapshot().profile, 'miso');
  assert.equal(companion.snapshot().preset, 'pocket-molmo4b');
  const mochi = await companion.apply({ profile: 'mochi', preset: '', voice: '' });
  assert.equal(mochi.profile, 'mochi');
  assert.equal(mochi.preset, 'qwen-coder');
  assert.equal(mochi.brain.model, 'Qwen3-8B');
  const miso = await companion.apply({ profile: 'miso', preset: '', voice: '' });
  assert.equal(miso.profile, 'miso');
  assert.equal(miso.preset, 'pocket-molmo4b');
  assert.equal(miso.brain.model, 'MolmoWeb2-4B');
  companion.stopServers();
});

test('a healthy llama-server still has to be serving the selected model', async () => {
  const seen = [];
  const server = createServer((req, res) => {
    seen.push(req.url);
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"status":"ok"}');
      return;
    }
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'MolmoWeb2-4B' }] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  const port = await listen(server);
  const dir = await mkdtemp(join(tmpdir(), 'miso-model-'));
  try {
    const companion = await createCompanion({
      userData: dir,
      fetchImpl: (url, options) => fetch(String(url).replace('http://127.0.0.1:8080', `http://127.0.0.1:${port}`), options),
      which: async () => '',
    });
    const snap = await companion.apply({ profile: 'mochi', preset: '', voice: '' });
    const health = await companion.health();
    assert.equal(snap.brain.model, 'Qwen3-8B');
    assert.equal(health.ok, false);
    assert.match(health.message || '', /Qwen3-8B|manual|switch|model/i);
    companion.stopServers();
  } finally {
    server.close();
  }
});

test('choosing Qwen3 after Pocket sends speech to the Qwen3 port, not 8000', async () => {
  const miso = await loadProfile('miso');
  const pocket = resolvePreset(miso, 'pocket-molmo4b', 'pocket');
  const qwen = resolvePreset(miso, 'pocket-molmo4b', 'qwen3');
  const text = resolvePreset(miso, 'pocket-molmo4b', 'text');
  assert.equal(pocket.voice.endpoint, 'http://127.0.0.1:8000');
  assert.equal(qwen.voice.backend, 'qwen3');
  assert.equal(qwen.voice.endpoint, 'http://127.0.0.1:8100');
  assert.notEqual(qwen.voice.endpoint, pocket.voice.endpoint);
  assert.equal(text.voice.backend, 'text');
  assert.equal(text.voice.endpoint, '');

  const destinations = [];
  const voice = createLocalVoice({
    backend: qwen.voice.backend,
    endpoint: qwen.voice.endpoint,
    model: qwen.voice.model,
    fetchImpl: async url => {
      destinations.push(String(url));
      return new Response(Buffer.from('RIFF'), { status: 200, headers: { 'Content-Type': 'audio/wav' } });
    },
    which: async () => '',
  });
  const spoken = await voice.speak('Switch voices');
  assert.equal(spoken.fallback, false);
  assert.deepEqual(destinations, ['http://127.0.0.1:8100/v1/audio/speech']);
});

test('an exited llama-server can be started again on the next ask', async () => {
  const root = await mkdtemp(join(tmpdir(), 'miso-llama-root-'));
  const dir = await mkdtemp(join(tmpdir(), 'miso-llama-data-'));
  await mkdir(join(root, 'out', 'llama', 'models'), { recursive: true });
  await writeFile(join(root, 'out', 'llama', 'llama-server'), '');
  await writeFile(join(root, 'out', 'llama', 'models', 'allenai_molmoweb2_4B-Q4_K_M.gguf'), '');
  let spawns = 0;
  const companion = await createCompanion({
    userData: dir,
    root,
    fetchImpl: async () => { throw new Error('offline'); },
    which: async () => '',
    spawnImpl: () => {
      spawns += 1;
      const child = new EventEmitter();
      child.unref = () => {};
      child.kill = () => {
        child.killed = true;
        child.emit('exit', 1);
      };
      queueMicrotask(() => child.emit('exit', 1));
      return child;
    },
  });
  try {
    const first = await companion.converse('what is the weather');
    assert.match(first, /local brain is not running/i);
    assert.equal(spawns, 1);
    const second = await companion.converse('what is the weather');
    assert.match(second, /local brain is not running/i);
    assert.equal(spawns, 2);
  } finally {
    companion.stopServers();
  }
});

test('a llama-server spawn error can be retried on the next ask', async () => {
  const root = await mkdtemp(join(tmpdir(), 'miso-llama-error-root-'));
  const dir = await mkdtemp(join(tmpdir(), 'miso-llama-error-data-'));
  await mkdir(join(root, 'out', 'llama', 'models'), { recursive: true });
  await writeFile(join(root, 'out', 'llama', 'llama-server'), '');
  await writeFile(join(root, 'out', 'llama', 'models', 'allenai_molmoweb2_4B-Q4_K_M.gguf'), '');
  let spawns = 0;
  const companion = await createCompanion({
    userData: dir,
    root,
    fetchImpl: async () => { throw new Error('offline'); },
    which: async () => '',
    spawnImpl: () => {
      spawns += 1;
      const child = new EventEmitter();
      child.unref = () => {};
      child.kill = () => {};
      queueMicrotask(() => child.emit('error', new Error('spawn failed')));
      return child;
    },
  });
  try {
    const first = await companion.converse('what is the weather');
    assert.match(first, /local brain is not running/i);
    assert.equal(spawns, 1);
    const second = await companion.converse('what is the weather');
    assert.match(second, /local brain is not running/i);
    assert.equal(spawns, 2);
  } finally {
    companion.stopServers();
  }
});

test('a thrown llama-server spawn can be retried on the next ask', async () => {
  const root = await mkdtemp(join(tmpdir(), 'miso-llama-throw-root-'));
  const dir = await mkdtemp(join(tmpdir(), 'miso-llama-throw-data-'));
  await mkdir(join(root, 'out', 'llama', 'models'), { recursive: true });
  await writeFile(join(root, 'out', 'llama', 'llama-server'), '');
  await writeFile(join(root, 'out', 'llama', 'models', 'allenai_molmoweb2_4B-Q4_K_M.gguf'), '');
  let spawns = 0;
  const companion = await createCompanion({
    userData: dir,
    root,
    fetchImpl: async () => { throw new Error('offline'); },
    which: async () => '',
    spawnImpl: () => {
      spawns += 1;
      throw new Error('spawn failed');
    },
  });
  try {
    const first = await companion.converse('what is the weather');
    assert.match(first, /local brain is not running/i);
    assert.equal(spawns, 1);
    const second = await companion.converse('what is the weather');
    assert.match(second, /local brain is not running/i);
    assert.equal(spawns, 2);
  } finally {
    companion.stopServers();
  }
});

test('a late exit from the old llama-server cannot clear its replacement', async () => {
  const root = await mkdtemp(join(tmpdir(), 'miso-llama-late-root-'));
  const dir = await mkdtemp(join(tmpdir(), 'miso-llama-late-data-'));
  await mkdir(join(root, 'out', 'llama', 'models'), { recursive: true });
  await writeFile(join(root, 'out', 'llama', 'llama-server'), '');
  await writeFile(join(root, 'out', 'llama', 'models', 'allenai_molmoweb2_4B-Q4_K_M.gguf'), '');
  const children = [];
  const companion = await createCompanion({
    userData: dir,
    root,
    fetchImpl: async () => { throw new Error('offline'); },
    which: async () => '',
    spawnImpl: () => {
      const child = new EventEmitter();
      child.unref = () => {};
      child.kill = () => {
        child.killed = true;
      };
      children.push(child);
      return child;
    },
  });
  try {
    const first = await companion.converse('what is the weather');
    assert.match(first, /local brain is not running/i);
    assert.equal(children.length, 1);
    children[0].exitCode = 1;
    children[0].emit('exit', 1);
    const second = await companion.converse('what is the weather');
    assert.match(second, /local brain is not running/i);
    assert.equal(children.length, 2);
    children[0].emit('exit', 1);
    const third = await companion.converse('what is the weather');
    assert.match(third, /local brain is not running/i);
    assert.equal(children.length, 2);
  } finally {
    companion.stopServers();
  }
});

async function seedInstall(root) {
  const binary = join(root, 'out', 'llama', 'llama-server');
  const model = join(root, 'out', 'llama', 'models', 'allenai_molmoweb2_4B-Q4_K_M.gguf');
  const binaryBytes = Buffer.from('sentinel-llama-server');
  const modelBytes = Buffer.from('sentinel-gguf-weights');
  await mkdir(join(root, 'out', 'llama', 'models'), { recursive: true });
  await writeFile(binary, binaryBytes);
  await writeFile(model, modelBytes);
  return { binary, model, binaryBytes, modelBytes };
}

async function assertUnchanged(install) {
  const { readFile } = await import('node:fs/promises');
  assert.deepEqual(await readFile(install.binary), install.binaryBytes);
  assert.deepEqual(await readFile(install.model), install.modelBytes);
}

test('omitted root resolves against the app directory, not the working directory', async () => {
  const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const launchDir = await mkdtemp(join(tmpdir(), 'miso-launch-'));
  const previous = process.cwd();
  try {
    process.chdir(launchDir);
    assert.equal(resolveCompanionRoot(), appRoot);
    assert.equal(resolveCompanionRoot(''), appRoot);
    assert.notEqual(resolveCompanionRoot(), resolve(launchDir));
  } finally {
    process.chdir(previous);
  }
});

test('default startup resolves the llama binary and GGUF from an isolated app fixture', async () => {
  const appRoot = await mkdtemp(join(tmpdir(), 'miso-app-fixture-'));
  const launchDir = await mkdtemp(join(tmpdir(), 'miso-launch-'));
  const dir = await mkdtemp(join(tmpdir(), 'miso-default-root-'));
  const previous = process.cwd();
  const spawned = [];
  let companion;
  try {
    const install = await seedInstall(appRoot);
    process.chdir(launchDir);
    companion = await createCompanion({
      userData: dir,
      appRoot,
      fetchImpl: async () => { throw new Error('offline'); },
      which: async () => '',
      spawnImpl: (command, args) => {
        spawned.push({ command, model: args[args.indexOf('-m') + 1] });
        const child = new EventEmitter();
        child.unref = () => {};
        child.kill = () => {};
        return child;
      },
    });
    await companion.converse('what is the weather');
    assert.equal(spawned.length, 1);
    assert.equal(resolve(spawned[0].command), install.binary);
    assert.equal(resolve(spawned[0].model), install.model);
    assert.equal(resolve(spawned[0].command).startsWith(appRoot), true);
    assert.equal(resolve(spawned[0].model).startsWith(appRoot), true);
    await assertUnchanged(install);
  } finally {
    companion?.stopServers();
    process.chdir(previous);
  }
});

test('an explicit companion root still overrides the app directory', async () => {
  const root = await mkdtemp(join(tmpdir(), 'miso-explicit-root-'));
  const appRoot = await mkdtemp(join(tmpdir(), 'miso-other-app-'));
  const dir = await mkdtemp(join(tmpdir(), 'miso-explicit-data-'));
  const launchDir = await mkdtemp(join(tmpdir(), 'miso-explicit-launch-'));
  const previous = process.cwd();
  const spawned = [];
  let companion;
  try {
    const install = await seedInstall(root);
    await seedInstall(appRoot);
    process.chdir(launchDir);
    companion = await createCompanion({
      userData: dir,
      root,
      appRoot,
      fetchImpl: async () => { throw new Error('offline'); },
      which: async () => '',
      spawnImpl: (command, args) => {
        spawned.push({ command, model: args[args.indexOf('-m') + 1] });
        const child = new EventEmitter();
        child.unref = () => {};
        child.kill = () => {};
        return child;
      },
    });
    await companion.converse('what is the weather');
    assert.equal(spawned.length, 1);
    assert.equal(resolve(spawned[0].command), install.binary);
    assert.equal(resolve(spawned[0].model), install.model);
    await assertUnchanged(install);
  } finally {
    companion?.stopServers();
    process.chdir(previous);
  }
});

test('a pending Miso health check cannot start Molmo after switching to Mochi', async () => {
  const root = await mkdtemp(join(tmpdir(), 'miso-stale-start-'));
  const dir = await mkdtemp(join(tmpdir(), 'miso-stale-data-'));
  await mkdir(join(root, 'out', 'llama', 'models'), { recursive: true });
  await writeFile(join(root, 'out', 'llama', 'llama-server'), 'sentinel-llama-server');
  await writeFile(join(root, 'out', 'llama', 'models', 'allenai_molmoweb2_4B-Q4_K_M.gguf'), 'sentinel-molmo');
  await writeFile(join(root, 'out', 'llama', 'models', 'Qwen3-8B-Q4_K_M.gguf'), 'sentinel-qwen');
  let release;
  let entered;
  const held = new Promise(resolve => { release = resolve; });
  const waiting = new Promise(resolve => { entered = resolve; });
  let delayHealth = false;
  const spawned = [];
  const companion = await createCompanion({
    userData: dir,
    root,
    fetchImpl: async () => {
      if (delayHealth) {
        delayHealth = false;
        entered();
        await held;
      }
      throw new Error('offline');
    },
    which: async () => '',
    spawnImpl: (command, args) => {
      spawned.push(args[args.indexOf('-m') + 1]);
      const child = new EventEmitter();
      child.unref = () => {};
      child.kill = () => {};
      return child;
    },
  });
  try {
    delayHealth = true;
    const asking = companion.converse('what is the weather').catch(() => {});
    await waiting;
    const snap = await companion.apply({ profile: 'mochi', preset: '', voice: '' });
    assert.equal(snap.profile, 'mochi');
    release();
    await asking;
    assert.equal(spawned.some(model => String(model).includes('allenai_molmoweb2_4B')), false);
  } finally {
    companion.stopServers();
  }
});

test('a pending health check cannot start llama-server after shutdown', async () => {
  const root = await mkdtemp(join(tmpdir(), 'miso-stop-pending-'));
  const dir = await mkdtemp(join(tmpdir(), 'miso-stop-pending-data-'));
  await mkdir(join(root, 'out', 'llama', 'models'), { recursive: true });
  await writeFile(join(root, 'out', 'llama', 'llama-server'), 'sentinel-llama-server');
  await writeFile(join(root, 'out', 'llama', 'models', 'allenai_molmoweb2_4B-Q4_K_M.gguf'), 'sentinel-molmo');
  let release;
  let entered;
  const held = new Promise(resolve => { release = resolve; });
  const waiting = new Promise(resolve => { entered = resolve; });
  let delayHealth = false;
  const spawned = [];
  const companion = await createCompanion({
    userData: dir,
    root,
    fetchImpl: async () => {
      if (delayHealth) {
        delayHealth = false;
        entered();
        await held;
      }
      throw new Error('offline');
    },
    which: async () => '',
    spawnImpl: (command, args) => {
      spawned.push(args[args.indexOf('-m') + 1]);
      const child = new EventEmitter();
      child.unref = () => {};
      child.kill = () => {
        child.killed = true;
      };
      return child;
    },
  });
  try {
    delayHealth = true;
    const asking = companion.converse('what is the weather').catch(() => {});
    await waiting;
    companion.stopServers();
    release();
    await asking;
    assert.equal(spawned.length, 0);
  } finally {
    companion.stopServers();
  }
});

test('shutdown stops a running llama-server once and stays safe if repeated', async () => {
  const root = await mkdtemp(join(tmpdir(), 'miso-stop-running-'));
  const dir = await mkdtemp(join(tmpdir(), 'miso-stop-running-data-'));
  await mkdir(join(root, 'out', 'llama', 'models'), { recursive: true });
  await writeFile(join(root, 'out', 'llama', 'llama-server'), 'sentinel-llama-server');
  await writeFile(join(root, 'out', 'llama', 'models', 'allenai_molmoweb2_4B-Q4_K_M.gguf'), 'sentinel-molmo');
  const children = [];
  const companion = await createCompanion({
    userData: dir,
    root,
    fetchImpl: async () => { throw new Error('offline'); },
    which: async () => '',
    spawnImpl: () => {
      const child = new EventEmitter();
      child.kills = 0;
      child.unref = () => {};
      child.kill = () => {
        child.kills += 1;
        child.killed = true;
      };
      children.push(child);
      return child;
    },
  });
  try {
    await companion.converse('what is the weather');
    assert.equal(children.length, 1);
    companion.stopServers();
    companion.stopServers();
    assert.equal(children[0].kills, 1);
  } finally {
    companion.stopServers();
  }
});

test('preset changes and missing voices keep the matching local destination', async () => {
  const miso = await loadProfile('miso');
  const haru = resolvePreset(miso, 'haru-molmo2b');
  assert.equal(haru.voice.backend, 'haru');
  assert.equal(haru.voice.endpoint, 'http://127.0.0.1:8090');
  const missing = createLocalVoice({
    backend: 'qwen3',
    endpoint: 'http://127.0.0.1:8100',
    fetchImpl: async () => { throw new Error('offline'); },
    which: async () => '',
  });
  const result = await missing.speak('No engine');
  assert.equal(result.fallback, true);
});
