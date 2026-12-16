#!/usr/bin/env node
/**
 * Download pinned Vosk small + whisper.cpp CPU binaries/models into bench/fastspeech/.cache/
 * Same Vosk model hash as scripts/install-vosk.ps1. Nothing in .cache/ is committed.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const execFileAsync = promisify(execFile);
const root = dirname(fileURLToPath(import.meta.url));
const cache = join(root, '.cache');

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

async function download(url, dest, expectHash) {
  const existing = await readFile(dest).catch(() => null);
  if (existing && sha256(existing) === expectHash) {
    console.log(`${dest} ok`);
    return;
  }
  const res = await fetch(url, { headers: { 'User-Agent': 'miso-systems-fastspeech' } });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const hash = sha256(bytes);
  if (hash !== expectHash) throw new Error(`hash mismatch for ${dest}: got ${hash}`);
  await writeFile(dest, bytes);
  console.log(`wrote ${dest} (${bytes.length} bytes)`);
}

async function unzip(zipPath, destDir) {
  await mkdir(destDir, { recursive: true });
  execFileSync('unzip', ['-o', '-q', zipPath, '-d', destDir]);
}

const isWin = process.platform === 'win32';
const voskModelZip = '30F26242C4EB449F948E42CB302DD7A686CB29A3423A8367F99FF41780942498'.toLowerCase();

const assets = [
  {
    url: 'https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip',
    file: 'vosk-model-small-en-us-0.15.zip',
    hash: voskModelZip,
    after: async () => unzip(join(cache, 'vosk-model-small-en-us-0.15.zip'), join(cache, 'vosk'))
  },
  {
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.en.bin',
    file: 'whisper/ggml-tiny.en.bin',
    hash: '921e4cf8686fdd993dcd081a5da5b6c365bfde1162e72b08d75ac75289920b1f'
  },
  {
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin',
    file: 'whisper/ggml-base.en.bin',
    hash: 'a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002'
  }
];

if (isWin) {
  assets.unshift({
    url: 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip',
    file: 'whisper/whisper-bin-x64.zip',
    hash: 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b',
    after: async () => unzip(join(cache, 'whisper/whisper-bin-x64.zip'), join(cache, 'whisper/cpu'))
  });
} else {
  assets.unshift({
    url: 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-ubuntu-x64.tar.gz',
    file: 'whisper/whisper-bin-ubuntu-x64.tar.gz',
    hash: 'a6199027fe5b4239c84171d2bca4c0ff44ec86a515494d5a39b237b212d429bd',
    after: async () => {
      const dest = join(cache, 'whisper/cpu');
      await mkdir(dest, { recursive: true });
      execFileSync('tar', ['-xzf', join(cache, 'whisper/whisper-bin-ubuntu-x64.tar.gz'), '-C', dest, '--strip-components=1']);
    }
  });
}

await mkdir(cache, { recursive: true });
for (const asset of assets) {
  const dest = join(cache, asset.file);
  await mkdir(dirname(dest), { recursive: true });
  await download(asset.url, dest, asset.hash);
  if (asset.after) await asset.after();
}

// Python vosk for Linux/macOS decode (Windows CI can use MisoVoice separately).
if (!isWin) {
  try {
    await execFileAsync('python3', ['-c', 'import vosk']);
    console.log('python3-vosk present');
  } catch {
    console.log('Installing vosk via pip --user…');
    execFileSync('pip3', ['install', '--user', '-q', 'vosk'], { stdio: 'inherit' });
  }
}

console.log('fastspeech deps ready in', cache);