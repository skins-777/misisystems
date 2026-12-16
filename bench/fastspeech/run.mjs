#!/usr/bin/env node
/**
 * Score synthetic fast-speech fixtures. Writes bench/fastspeech/generated/results.json.
 * Options: --ci (1.0x tier, Vosk small only), --models id1,id2 (see models.json)
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { assertCiBaseline, loadCiBaseline } from './ci-baseline.mjs';
import { scoreByTier } from './score.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const cache = join(root, '.cache');
const generated = join(root, 'generated');
const catalog = JSON.parse(readFileSync(join(root, 'models.json'), 'utf8'));
const catalogById = Object.fromEntries(catalog.models.map(m => [m.id, m]));

const ci = process.argv.includes('--ci');
const modelArg = process.argv.find((a, i) => process.argv[i - 1] === '--models');
const defaultFull = catalog.models.map(m => m.id).join(',');
const models = new Set(
  (modelArg ?? (ci ? 'vosk' : defaultFull)).split(',').map(s => s.trim()).filter(Boolean)
);

function whisperExe() {
  if (process.platform === 'win32') {
    return join(cache, 'whisper/cpu/Release/whisper-cli.exe');
  }
  return join(cache, 'whisper/cpu/whisper-cli');
}

function pcmToWav(pcm) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16000, 24);
  header.writeUInt32LE(32000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function decodeWhisper(pcmPath, modelFile) {
  const exe = whisperExe();
  if (!existsSync(exe)) throw new Error(`Missing ${exe}; run node bench/fastspeech/install-deps.mjs`);
  const wav = pcmToWav(readFileSync(pcmPath));
  const t0 = performance.now();
  const text = execFileSync(exe, [
    '-m', join(cache, 'whisper', modelFile),
    '-t', '4',
    '-nt', '-np', '-l', 'en', '-bs', '1', '-bo', '1',
    '-f', '-', '-otxt', '-of', '-'
  ], { input: wav, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, stdio: ['pipe', 'pipe', 'ignore'] }).trim();
  const latencyMs = Math.round(performance.now() - t0);
  const line = text ? `speech ${text}` : '';
  return { hypothesis: text, resultLine: line, latencyMs };
}

function decodeVoskBatch(modelSubdir, items) {
  const model = join(cache, modelSubdir);
  const script = join(root, 'decode-vosk.py');
  if (!existsSync(model)) {
    throw new Error(`Missing ${model}; run node bench/fastspeech/install-deps.mjs${modelSubdir.includes('0.22') ? ' --full' : ''}`);
  }
  const py = spawnSync('python3', [script, model, ...items.map(i => i.abs)], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024
  });
  if (py.status !== 0) throw new Error(py.stderr || py.stdout || 'decode-vosk failed');
  return JSON.parse(py.stdout);
}

function decodeSherpaBatch(mode, modelSubdir, items) {
  const model = join(cache, modelSubdir);
  const script = join(root, 'decode-sherpa.py');
  if (!existsSync(model)) {
    throw new Error(`Missing ${model}; run node bench/fastspeech/install-deps.mjs --full`);
  }
  const py = spawnSync('python3', [script, mode, model, ...items.map(i => i.abs)], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024
  });
  if (py.status !== 0) throw new Error(py.stderr || py.stdout || 'decode-sherpa failed');
  return JSON.parse(py.stdout);
}

const manifestPath = join(generated, 'manifest.json');
if (!existsSync(manifestPath)) {
  execFileSync(process.execPath, [join(root, 'generate.mjs')], { stdio: 'inherit' });
}
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
let clips = manifest.clips;
if (ci) clips = clips.filter(c => c.tier === 1);

const byModel = {};
const tiers = [...new Set(clips.map(c => c.tier))].sort((a, b) => a - b);

for (const modelId of models) {
  const spec = catalogById[modelId];
  if (!spec) throw new Error(`Unknown model ${modelId}; see bench/fastspeech/models.json`);
  const utterances = [];
  const paths = clips.map(c => ({ ...c, abs: join(root, c.path) }));

  if (spec.decoder === 'vosk') {
    for (const batch of chunk(paths, ci ? 16 : paths.length)) {
      const decoded = decodeVoskBatch(spec.modelSubdir, batch);
      for (let i = 0; i < batch.length; i++) {
        utterances.push(rowFromDecode(batch[i], decoded[i]));
      }
    }
  } else if (spec.decoder === 'whisper') {
    for (const c of paths) {
      const d = decodeWhisper(c.abs, spec.whisperFile);
      utterances.push(rowFromDecode(c, d));
    }
  } else if (spec.decoder === 'sherpa') {
    for (const batch of chunk(paths, ci ? 16 : paths.length)) {
      const decoded = decodeSherpaBatch(spec.sherpaMode, spec.modelSubdir, batch);
      for (let i = 0; i < batch.length; i++) {
        utterances.push(rowFromDecode(batch[i], decoded[i]));
      }
    }
  } else {
    throw new Error(`No runner for decoder ${spec.decoder}`);
  }

  byModel[modelId] = { label: spec.label, license: spec.license, sizeOnDiskMb: spec.sizeOnDiskMb, tiers: scoreByTier(utterances), utterances };
}

const results = { at: new Date().toISOString(), ci, models: [...models], byModel };
writeFileSync(join(generated, 'results.json'), JSON.stringify(results, null, 2) + '\n');

for (const [name, data] of Object.entries(byModel)) {
  console.log(`\n## ${name} (${data.label})`);
  for (const tier of tiers) {
    const s = data.tiers[String(tier)];
    if (!s) continue;
    console.log(
      `  ${tier}x  WER ${(s.meanWer * 100).toFixed(1)}%  routing ${s.routed}/${s.count}  median ${s.medianLatencyMs} ms`
    );
  }
}

if (ci) {
  const baseline = loadCiBaseline();
  const vosk = byModel[baseline.model];
  const tierScore = vosk?.tiers[String(baseline.tier)];
  if (!tierScore) {
    throw new Error(`CI run missing ${baseline.model} scores for tier ${baseline.tier}×`);
  }
  assertCiBaseline(tierScore, baseline);
  console.log(`GATE ${JSON.stringify({
    fastspeech: {
      model: baseline.model,
      tier: baseline.tier,
      routed: tierScore.routed,
      total: tierScore.count,
      meanWer: Number(tierScore.meanWer.toFixed(4))
    }
  })}`);
}

function rowFromDecode(clip, d) {
  return {
    phraseId: clip.phraseId,
    tier: clip.tier,
    reference: clip.reference,
    hypothesis: d.hypothesis,
    resultLine: d.resultLine,
    latencyMs: d.latencyMs
  };
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}