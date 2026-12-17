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

/** npm scripts Mochi may run after voice confirmation (not install, start, deploy, or arbitrary names). */
export const confirmablePackageScripts = new Set(['build', 'lint', 'check', 'typecheck']);

const runPackageScriptLabels = {
  build: 'build',
  lint: 'lint',
  linter: 'lint',
  check: 'check',
  typecheck: 'typecheck',
  'type-check': 'typecheck',
  'type check': 'typecheck',
};

const testOutputPhrase =
  /^(?:read(?: the)? test output|what did the tests say|what were the test results|summarize(?: the)? test results?)$/;

const testOutputMorePhrase =
  /^(?:read more test output|read the rest of the test output|continue test output|more test output|next part of the test log)$/;

export const testOutputChunkSize = 400;

export function runTestsRequest(raw) {
  if (typeof raw !== 'string') return false;
  const text = requestBody(raw).toLowerCase().replace(/[?!.,'"]/g, '').trim();
  return runTestsPhrase.test(text);
}

export function runPackageScriptRequest(raw) {
  if (typeof raw !== 'string') return null;
  if (runTestsPhrase.test(requestBody(raw).toLowerCase().replace(/[?!.,'"]/g, '').trim())) return null;
  const text = requestBody(raw).toLowerCase().replace(/[?!.,'"]/g, '').trim();
  const match = text.match(/^run (?:the )?(.+)$/);
  if (!match) return null;
  const script = runPackageScriptLabels[match[1].trim()];
  if (!script || !confirmablePackageScripts.has(script)) return null;
  return script;
}

export function testOutputRequest(raw) {
  if (typeof raw !== 'string') return false;
  const text = requestBody(raw).toLowerCase().replace(/[?!.,'"]/g, '').trim();
  return testOutputPhrase.test(text);
}

export function testOutputMoreRequest(raw) {
  if (typeof raw !== 'string') return false;
  const text = requestBody(raw).toLowerCase().replace(/[?!.,'"]/g, '').trim();
  return testOutputMorePhrase.test(text);
}

export function testLogPlain(stdout, stderr) {
  return `${stdout || ''}\n${stderr || ''}`.split(/\r?\n/).map(l => l.trim()).filter(Boolean).join(' ');
}

function chunkPlainLog(plain, offset) {
  if (offset >= plain.length) {
    return { speech: 'End of test output.', nextOffset: offset, atEnd: true };
  }
  let end = Math.min(offset + testOutputChunkSize, plain.length);
  if (end < plain.length) {
    const space = plain.lastIndexOf(' ', end);
    if (space > offset + 80) end = space;
  }
  const next = end + (plain[end] === ' ' ? 1 : 0);
  const speech = plain.slice(offset, end) + (end < plain.length ? '…' : '');
  return { speech, nextOffset: next, atEnd: next >= plain.length };
}

export function speakTestOutputPage(run, offset = 0) {
  const plain = testLogPlain(run.stdout, run.stderr);
  if (!plain) {
    return { speech: run.summary || 'No test output.', nextOffset: 0, atEnd: true };
  }
  if (offset === 0 && plain.length <= testOutputChunkSize) {
    return { speech: spokenTestDetail(run), nextOffset: plain.length, atEnd: true };
  }
  if (offset === 0) {
    const chunk = chunkPlainLog(plain, 0);
    const prefix = run.summary ? `${run.summary} ` : '';
    return { speech: `${prefix}${chunk.speech}`, nextOffset: chunk.nextOffset, atEnd: chunk.atEnd };
  }
  return chunkPlainLog(plain, offset);
}

export function repoDisplayName(folder) {
  if (!folder) return '';
  const trimmed = folder.replace(/[/\\]+$/, '');
  return win32.basename(trimmed) || basename(trimmed);
}

async function readPackageScripts(cwd) {
  if (!cwd || !existsSync(cwd)) return null;
  const pkgPath = join(cwd, 'package.json');
  if (!existsSync(pkgPath)) return null;
  try {
    const pkg = JSON.parse(await readFile(pkgPath, 'utf8'));
    return pkg?.scripts ?? null;
  } catch {
    return null;
  }
}

export async function resolvePackageScript(cwd, script) {
  const scripts = await readPackageScripts(cwd);
  if (!scripts?.[script]) return null;
  const args = ['run', script];
  if (existsSync(join(cwd, 'pnpm-lock.yaml'))) {
    return { command: 'pnpm', args, cwd };
  }
  return { command: 'npm', args, cwd };
}

export async function resolveTestCommand(cwd) {
  const scripts = await readPackageScripts(cwd);
  if (!scripts?.test) return null;
  if (existsSync(join(cwd, 'pnpm-lock.yaml'))) {
    return { command: 'pnpm', args: ['test'], cwd };
  }
  return { command: 'npm', args: ['test'], cwd };
}

function commandOutcomeLabel(spec) {
  if (spec.args[0] === 'test') return 'Tests';
  if (spec.args[0] === 'run' && spec.args[1]) {
    const name = spec.args[1];
    return name.charAt(0).toUpperCase() + name.slice(1);
  }
  return 'Command';
}

export function summarizeTestOutput(stdout, stderr, code, label = 'Tests') {
  const out = `${stdout || ''}\n${stderr || ''}`.trim();
  if (code === 0) {
    const pass = out.match(/#\s*pass\s+(\d+)/i) || out.match(/(\d+)\s+passing/i);
    if (pass) return `${label} passed. ${pass[0].replace(/\s+/g, ' ')}.`;
    return label === 'Tests' ? 'Tests passed.' : `${label} finished.`;
  }
  const lines = out.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const fail = lines.find(l => /fail|error|assert|✖|✗/i.test(l)) || lines.at(-1);
  const detail = fail ? fail.slice(0, 140) : 'Check the output.';
  return `${label} failed. ${detail}`;
}

export function spokenTestDetail({ stdout = '', stderr = '', code }, label = 'Tests') {
  const summary = summarizeTestOutput(stdout, stderr, code, label);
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
  const label = commandOutcomeLabel(spec);
  try {
    const { stdout, stderr } = await run(command, args, {
      cwd,
      timeout: testRunTimeoutMs,
      maxBuffer: maxOutputChars,
      windowsHide: true,
    });
    const out = stdout?.toString?.() ?? '';
    const err = stderr?.toString?.() ?? '';
    return { summary: summarizeTestOutput(out, err, 0, label), stdout: out, stderr: err, code: 0 };
  } catch (error) {
    const stdout = error.stdout?.toString?.() ?? '';
    const stderr = error.stderr?.toString?.() ?? '';
    const code = typeof error.code === 'number' ? error.code : 1;
    if (/ENOENT/.test(String(error))) {
      return `Could not run ${command}. Install it or run the script from a terminal.`;
    }
    return { summary: summarizeTestOutput(stdout, stderr, code, label), stdout, stderr, code };
  }
}

export async function runRepoTests(folder, run = exec) {
  const spec = await resolveTestCommand(folder);
  if (!spec) return 'No test script found in package.json.';
  return runTestCommand(spec, run);
}

export async function runRepoPackageScript(folder, script, run = exec) {
  const spec = await resolvePackageScript(folder, script);
  if (!spec) return `No ${script} script found in package.json.`;
  return runTestCommand(spec, run);
}