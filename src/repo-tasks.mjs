import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, join, win32 } from 'node:path';
import { promisify } from 'node:util';
import { requestBody } from './navigation.mjs';

const exec = promisify(execFile);
const testRunTimeoutMs = 10 * 60 * 1000;
const maxOutputChars = 120_000;

const runTestsPhrase =
  /^(?:run (?:the )?tests|run unit tests|run the test suite|run pnpm test|run npm test)$/;

export function runTestsRequest(raw) {
  if (typeof raw !== 'string') return false;
  const text = requestBody(raw).toLowerCase().replace(/[?!.,'"]/g, '').trim();
  return runTestsPhrase.test(text);
}

export function repoDisplayName(folder) {
  if (!folder) return '';
  const trimmed = folder.replace(/[/\\]+$/, '');
  return win32.basename(trimmed) || basename(trimmed);
}

export async function resolveTestCommand(cwd) {
  if (!cwd || !existsSync(cwd)) return null;
  const pkgPath = join(cwd, 'package.json');
  if (!existsSync(pkgPath)) return null;
  let scripts;
  try {
    const pkg = JSON.parse(await readFile(pkgPath, 'utf8'));
    scripts = pkg?.scripts;
  } catch {
    return null;
  }
  if (!scripts?.test) return null;
  if (existsSync(join(cwd, 'pnpm-lock.yaml'))) {
    return { command: 'pnpm', args: ['test'], cwd };
  }
  return { command: 'npm', args: ['test'], cwd };
}

export function summarizeTestOutput(stdout, stderr, code) {
  const out = `${stdout || ''}\n${stderr || ''}`.trim();
  if (code === 0) {
    const pass = out.match(/#\s*pass\s+(\d+)/i) || out.match(/(\d+)\s+passing/i);
    return pass ? `Tests passed. ${pass[0].replace(/\s+/g, ' ')}.` : 'Tests passed.';
  }
  const lines = out.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const fail = lines.find(l => /fail|error|assert|✖|✗/i.test(l)) || lines.at(-1);
  const detail = fail ? fail.slice(0, 140) : 'Check the test output.';
  return `Tests failed. ${detail}`;
}

export async function runTestCommand(spec, run = exec) {
  const { command, args, cwd } = spec;
  try {
    const { stdout, stderr } = await run(command, args, {
      cwd,
      timeout: testRunTimeoutMs,
      maxBuffer: maxOutputChars,
      windowsHide: true,
    });
    return summarizeTestOutput(stdout, stderr, 0);
  } catch (error) {
    const stdout = error.stdout?.toString?.() ?? '';
    const stderr = error.stderr?.toString?.() ?? '';
    const code = typeof error.code === 'number' ? error.code : 1;
    if (/ENOENT/.test(String(error))) {
      return `Could not run ${command}. Install it or run tests from a terminal.`;
    }
    return summarizeTestOutput(stdout, stderr, code);
  }
}

export async function runRepoTests(folder, run = exec) {
  const spec = await resolveTestCommand(folder);
  if (!spec) return 'No test script found in package.json.';
  return runTestCommand(spec, run);
}