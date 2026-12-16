#!/usr/bin/env node
/**
 * Download pinned weights into bench/fastspeech/.cache/ (never committed).
 * Default: Vosk small + whisper.cpp CPU + tiny.en + base.en (CI baseline).
 * --full: also Vosk 0.22, whisper small/turbo q5, sherpa-onnx Parakeet/Moonshine/Zipformer archives.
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
const full = process.argv.includes('--full');
const sherpaBase =
  'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models';
const voskModelZip = '30F26242C4EB449F948E42CB302DD7A686CB29A3423A8367F99FF41780942498'.toLowerCase();

async function untarBz2(archive, destDir) {
  await mkdir(destDir, { recursive: true });
  execFileSync('tar', ['-xjf', archive, '-C', destDir]);
}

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

if (full) {
  assets.push(
    {
      url: 'https://alphacephei.com/vosk/models/vosk-model-en-us-0.22-lgraph.zip',
      file: 'vosk-model-en-us-0.22-lgraph.zip',
      hash: 'd9838b4aaa82a75c4a17f5aca300eaca129aaab2a7cbf951bafbb500eb9c4334',
      after: async () => unzip(join(cache, 'vosk-model-en-us-0.22-lgraph.zip'), join(cache, 'vosk'))
    },
    {
      url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.en.bin',
      file: 'whisper/ggml-small.en.bin',
      hash: 'c6138d6d58ecc8322097e0f987c32f1be8bb0a18532a3f88f734d1bbf9c41e5d'
    },
    {
      url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin',
      file: 'whisper/ggml-large-v3-turbo-q5_0.bin',
      hash: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2'
    },
    {
      url: `${sherpaBase}/sherpa-onnx-nemo-parakeet_tdt_ctc_110m-en-36000-int8.tar.bz2`,
      file: 'sherpa-parakeet-110m-int8.tar.bz2',
      hash: '17f945007b52ccd8b7200ffc7c5652e9e8e961dfdf479cefcabd06cf5703630b',
      after: async () => untarBz2(join(cache, 'sherpa-parakeet-110m-int8.tar.bz2'), cache)
    },
    {
      url: `${sherpaBase}/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2`,
      file: 'sherpa-parakeet-tdt-06b-v2-int8.tar.bz2',
      hash: '6fc4426b54aa549a0019b8a75b8dea59164e71790a37ac56a045ad57f915f714',
      after: async () => untarBz2(join(cache, 'sherpa-parakeet-tdt-06b-v2-int8.tar.bz2'), cache)
    },
    {
      url: `${sherpaBase}/sherpa-onnx-moonshine-tiny-en-quantized-2026-02-27.tar.bz2`,
      file: 'sherpa-moonshine-tiny-en-quantized.tar.bz2',
      hash: '9ec31b342d8fa3240c3b81b8f82e1cf7e3ac467c93ca5a999b741d5887164f8d',
      after: async () => untarBz2(join(cache, 'sherpa-moonshine-tiny-en-quantized.tar.bz2'), cache)
    },
    {
      url: `${sherpaBase}/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17.tar.bz2`,
      file: 'sherpa-zipformer-stream-20m.tar.bz2',
      hash: '9c559283e8498d3fe95913c79ca1cb454bb26281ac2b102b41306c7d752765d9',
      after: async () => untarBz2(join(cache, 'sherpa-zipformer-stream-20m.tar.bz2'), cache)
    }
  );
}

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
  if (full) {
    try {
      await execFileAsync('python3', ['-c', 'import sherpa_onnx']);
      console.log('python3-sherpa-onnx present');
    } catch {
      console.log('Installing sherpa-onnx + onnxruntime via pip --user…');
      execFileSync('pip3', ['install', '--user', '-q', 'sherpa-onnx', 'onnxruntime', 'numpy'], {
        stdio: 'inherit'
      });
    }
  }
}

console.log('fastspeech deps ready in', cache, full ? '(full ASR matrix)' : '(CI baseline)');