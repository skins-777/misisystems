// Download the pinned MiniLM the Windows installer uses.
// Hashes match scripts/install-minilm.ps1. The model stays in out/ and is not committed.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', 'out', 'minilm');
const base = 'https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/751bff37182d3f1213fa05d7196b954e230abad9';
const files = [
  ['vocab.txt', 'vocab.txt', '07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3'],
  ['onnx/model_quantized.onnx', 'model.onnx', 'afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1']
];

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

await mkdir(root, { recursive: true });
for (const [remote, name, expect] of files) {
  const dest = join(root, name);
  const existing = await readFile(dest).catch(() => null);
  if (existing && sha256(existing) === expect) {
    console.log(`${name} already matches`);
    continue;
  }
  const response = await fetch(`${base}/${remote}`, { headers: { 'User-Agent': 'miso-systems' } });
  if (!response.ok) throw new Error(`Could not download ${name} (${response.status})`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const actual = sha256(bytes);
  if (actual !== expect) throw new Error(`Hash mismatch for ${name}: ${actual}`);
  await writeFile(dest, bytes);
  console.log(`installed ${name} (${bytes.length} bytes)`);
}
