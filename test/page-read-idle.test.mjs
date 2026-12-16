import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('listening idle keeps page read progress like other partial voice context', () => {
  const body = readFileSync(new URL('../src/ask.mjs', import.meta.url), 'utf8');
  const sleep = body.match(/function sleep\(idle=false\)\{[\s\S]*?\n  \}/)?.[0] ?? '';
  assert.ok(sleep.includes('reader.reset()'), 'full sleep must still clear page progress');
  assert.match(
    sleep,
    /if\s*\(\s*!idle\s*\)\s*reader\.reset\(\)/,
    'listening idle must not reset page read cursor'
  );
});