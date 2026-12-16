#!/usr/bin/env node
/**
 * Score synthetic fast-speech fixtures. Writes bench/fastspeech/generated/results.json.
 * Options: --ci (1.0x tier, Vosk only), --models vosk,whisper-tiny,whisper-base
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { scoreByTier } from './score.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const cache = join(root, '.cache');
const generated = join(root, 'generated');
const ci = process.argv.includes('--ci');
const modelArg = process.argv.find((a, i) => process.argv[i - 1] === '--models');
const models = new Set(
  (modelArg ?? (ci ? 'vosk' : 'vosk,whisper-tiny,whisper-base')).split(',').map(s => s.trim()).filter(Boolean)
);

function whisperExe() {
  if (process.platform === 'win32') {
    return join(cache, 'whisper/cpu/Release/whisper-cli.exe');
  }
  return join(cache, 'whisper/cpu/whisper-cli');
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

function decodeVoskBatch(items) {
  const model = join(cache, 'vosk/vosk-model-small-en-us-0.15');
  const script = join(root, 'decode-vosk.py');
  if (!existsSync(model)) throw new Error('Missing Vosk model; run node bench/fastspeech/install-deps.mjs');
  const py = spawnSync('python3', [script, model, ...items.map(i => i.abs)], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (py.status !== 0) throw new Error(py.stderr || py.stdout || 'decode-vosk failed');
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

for (const modelName of models) {
  const utterances = [];
  if (modelName === 'vosk') {
    const paths = clips.map(c => ({ ...c, abs: join(root, c.path) }));
    for (const batch of chunk(paths, ci ? 16 : paths.length)) {
      const decoded = decodeVoskBatch(batch);
      for (let i = 0; i < batch.length; i++) {
        const c = batch[i];
        const d = decoded[i];
        utterances.push({
          phraseId: c.phraseId,
          tier: c.tier,
          reference: c.reference,
          hypothesis: d.hypothesis,
          resultLine: d.resultLine,
          latencyMs: d.latencyMs
        });
      }
    }
  } else if (modelName === 'whisper-tiny' || modelName === 'whisper-base') {
    const modelFile = modelName === 'whisper-tiny' ? 'ggml-tiny.en.bin' : 'ggml-base.en.bin';
    for (const c of clips) {
      const abs = join(root, c.path);
      const d = decodeWhisper(abs, modelFile);
      utterances.push({
        phraseId: c.phraseId,
        tier: c.tier,
        reference: c.reference,
        hypothesis: d.hypothesis,
        resultLine: d.resultLine,
        latencyMs: d.latencyMs
      });
    }
  } else {
    throw new Error(`Unknown model ${modelName}`);
  }
  byModel[modelName] = { tiers: scoreByTier(utterances), utterances };
}

const results = { at: new Date().toISOString(), ci, models: [...models], byModel };
writeFileSync(join(generated, 'results.json'), JSON.stringify(results, null, 2) + '\n');

for (const [name, data] of Object.entries(byModel)) {
  console.log(`\n## ${name}`);
  for (const tier of tiers) {
    const s = data.tiers[String(tier)];
    if (!s) continue;
    console.log(
      `  ${tier}x  WER ${(s.meanWer * 100).toFixed(1)}%  routing ${s.routed}/${s.count}  median ${s.medianLatencyMs} ms`
    );
  }
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}