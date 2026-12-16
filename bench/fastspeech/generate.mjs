#!/usr/bin/env node
/** Build local PCM fixtures under bench/fastspeech/generated/. Nothing here is committed. */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = dirname(fileURLToPath(import.meta.url));
const repo = join(root, '../..');
const fixture = JSON.parse(readFileSync(join(root, 'phrases.json'), 'utf8'));
const outRoot = join(root, 'generated');
const { timing, speedTiers, phrases } = fixture;

function requireTool(name) {
  const p = spawnSync('which', [name], { encoding: 'utf8' });
  if (p.status !== 0) throw new Error(`Need ${name} on PATH (apt install ${name === 'espeak-ng' ? 'espeak-ng' : name})`);
}

function espeakClause(text, wpm) {
  const dir = mkdtempSync(join(tmpdir(), 'fastspeech-'));
  const wav = join(dir, 'clause.wav');
  try {
    execFileSync('espeak-ng', ['-v', 'en-us', '-s', String(wpm), '-w', wav, text], { stdio: 'pipe' });
    return execFileSync('sox', [wav, '-r', String(timing.sampleRate), '-c', '1', '-e', 'signed-integer', '-b', '16', '-t', 'raw', '-'],
      { maxBuffer: 8 * 1024 * 1024 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function trimTrailingSilence(pcm, threshold = 150) {
  let end = pcm.length;
  while (end > 2 && Math.abs(pcm.readInt16LE(end - 2)) < threshold) end -= 2;
  return pcm.subarray(0, end);
}

function silence(bytes) {
  return Buffer.alloc(bytes, 0);
}

function buildPhrasePcm(entry, wpm) {
  const parts = [silence(timing.leadBytes)];
  for (const clause of entry.clauses) {
    const raw = trimTrailingSilence(espeakClause(clause, wpm));
    parts.push(raw, silence(timing.clausePauseBytes));
  }
  parts.push(silence(timing.tailBytes));
  return Buffer.concat(parts);
}

function tempo(pcm, factor) {
  if (factor === 1) return pcm;
  return execFileSync('sox', ['-t', 'raw', '-r', String(timing.sampleRate), '-e', 'signed-integer', '-b', '16', '-c', '1', '-',
    '-t', 'raw', '-r', String(timing.sampleRate), '-e', 'signed-integer', '-b', '16', '-c', '1', '-', 'tempo', '-s', String(factor)],
    { input: pcm, maxBuffer: 16 * 1024 * 1024 });
}

requireTool('espeak-ng');
requireTool('sox');

mkdirSync(outRoot, { recursive: true });
const manifest = { generatedAt: new Date().toISOString(), clips: [] };

for (const tier of speedTiers) {
  const tierDir = join(outRoot, `speed-${tier}x`);
  mkdirSync(tierDir, { recursive: true });
  const wpm = Math.round(timing.baseWordsPerMinute * tier);
  for (const entry of phrases) {
    const base = buildPhrasePcm(entry, timing.baseWordsPerMinute);
    const pcm = tempo(base, tier);
    const rel = `generated/speed-${tier}x/phrase-${entry.id}.pcm`;
    const abs = join(root, rel);
    writeFileSync(abs, pcm);
    const sha256 = createHash('sha256').update(pcm).digest('hex');
    manifest.clips.push({
      path: rel,
      phraseId: entry.id,
      tier,
      espeakWpm: wpm,
      tempoFactor: tier,
      reference: entry.reference,
      sha256,
      bytes: pcm.length
    });
  }
}

writeFileSync(join(outRoot, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`Generated ${manifest.clips.length} clips under ${outRoot}`);