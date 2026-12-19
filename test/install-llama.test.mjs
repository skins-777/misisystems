import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const script = join(root, 'test', 'install-llama.ps1');

function findPwsh() {
  for (const command of ['pwsh', 'pwsh.exe']) {
    const result = spawnSync(command, ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()'], {
      encoding: 'utf8',
    });
    if (result.status === 0) return command;
  }
  return '';
}

test('llama installer reruns with a prior install and optional model download', () => {
  const pwsh = findPwsh();
  assert.ok(pwsh, 'PowerShell 7 is required for the offline llama installer regression');
  const result = spawnSync(pwsh, ['-NoProfile', '-File', script], {
    cwd: root,
    encoding: 'utf8',
    env: process.env,
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /install-llama rerun regression passed/);
});
