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

const testOutputPhrase =
  /^(?:read(?: the)? test output|what did the tests say|what were the test results|summarize(?: the)? test results?)$/;

export function runTestsRequest(raw) {
  if (typeof raw !== 'string') return false;
  const text = requestBody(raw).toLowerCase().replace(/[?!.,'"]/g, '').trim();
  return runTestsPhrase.test(text);
}

export function testOutputRequest(raw) {
  if (typeof raw !== 'string') return false;
  const text = requestBody(raw).toLowerCase().replace(/[?!.,'"]/g, '').trim();
  return testOutputPhrase.test(text);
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

export function spokenTestDetail({ stdout = '', stderr = '', code }) {
  const summary = summarizeTestOutput(stdout, stderr, code);
  if (code === 0 && !/\bfail\b|not ok\b/i.test(`${stdout}\n${stderr}`)) return summary;
  const lines = `${stdout}\n${stderr}`.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const hits = lines.filter(l => /fail|not ok|assert|✖|✗|error/i.test(l));
  const detail = (hits.length ? hits : lines.slice(-5)).join(' ').replace(/\s+/g, ' ').trim();
  if (!detail || detail === summary) return summary;
  const merged = `${summary} ${detail}`;
  return merged.length > 420 ? `${merged.slice(0, 417)}…` : merged;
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
    const out = stdout?.toString?.() ?? '';
    const err = stderr?.toString?.() ?? '';
    return { summary: summarizeTestOutput(out, err, 0), stdout: out, stderr: err, code: 0 };
  } catch (error) {
    const stdout = error.stdout?.toString?.() ?? '';
    const stderr = error.stderr?.toString?.() ?? '';
    const code = typeof error.code === 'number' ? error.code : 1;
    if (/ENOENT/.test(String(error))) {
      return `Could not run ${command}. Install it or run tests from a terminal.`;
    }
    return { summary: summarizeTestOutput(stdout, stderr, code), stdout, stderr, code };
  }
}

export async function runRepoTests(folder, run = exec) {
  const spec = await resolveTestCommand(folder);
  if (!spec) return 'No test script found in package.json.';
  return runTestCommand(spec, run);
}