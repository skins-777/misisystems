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

const useSamplePhrase =
  /^(?:use|switch to|show)(?: the)? sample(?: (?:repo|repository|project|diff))?$/;

const currentRepositoryPhrase =
  /^(?:(?:which|what) (?:git )?repo(?:sitory)?(?: am i (?:on|using)| is (?:this|active|selected))?|(?:which|what) repository am i using|what(?:'?s| is) (?:the )?(?:current |active )?(?:git )?repo(?:sitory)?)$/;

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

const packageScriptOutputPhrases = {
  build: /^(?:read(?: the)? build output|what did the build say|what were the build results|summarize(?: the)? build results?)$/,
  lint: /^(?:read(?: the)? lint output|what did the (?:lint|linter) say|what were the lint results|summarize(?: the)? lint results?)$/,
  check: /^(?:read(?: the)? check output|what did the check say|what were the check results|summarize(?: the)? check results?)$/,
  typecheck: /^(?:read(?: the)? typecheck output|what did typecheck say|what were the typecheck results|summarize(?: the)? typecheck results?)$/,
};

const packageScriptOutputMorePhrases = {
  build: /^(?:read more build output|read the rest of the build output|continue build output|more build output|next part of the build log)$/,
  lint: /^(?:read more lint output|read the rest of the lint output|continue lint output|more lint output|next part of the lint log)$/,
  check: /^(?:read more check output|read the rest of the check output|continue check output|more check output|next part of the check log)$/,
  typecheck: /^(?:read more typecheck output|read the rest of the typecheck output|continue typecheck output|more typecheck output|next part of the typecheck log)$/,
};

export const commandOutputRunPrompt = {
  test: 'run the tests',
  build: 'run build',
  lint: 'run lint',
  check: 'run check',
  typecheck: 'run typecheck',
};

export const testOutputChunkSize = 400;

function normalizeRepoVoice(raw) {
  return requestBody(raw).toLowerCase().replace(/[?!.,'"]/g, '').trim();
}

export function useSampleRequest(raw) {
  if (typeof raw !== 'string') return false;
  return useSamplePhrase.test(normalizeRepoVoice(raw));
}

export function currentRepositoryRequest(raw) {
  if (typeof raw !== 'string') return false;
  return currentRepositoryPhrase.test(normalizeRepoVoice(raw));
}

export function spokenRepositoryStatus(folder) {
  if (folder) return `Trusted repository ${repoDisplayName(folder)}.`;
  return 'Using the sample checkout.ts diff.';
}

export function repositoryPickFeedback(data) {
  if (!data?.name) return 'Choose a trusted Git folder with a readable diff.';
  if (data.files?.length) {
    const count = data.files.length;
    const files = count === 1 ? '1 changed file' : `${count} changed files`;
    return `Watching ${data.name} with ${files}.`;
  }
  return `Watching ${data.name}. Save a tracked change, then ask me to explain this code.`;
}

export function runTestsRequest(raw) {
  if (typeof raw !== 'string') return false;
  const text = normalizeRepoVoice(raw);
  return runTestsPhrase.test(text);
}

export function runPackageScriptRequest(raw) {
  if (typeof raw !== 'string') return null;
  if (runTestsPhrase.test(normalizeRepoVoice(raw))) return null;
  const text = normalizeRepoVoice(raw);
  const match = text.match(/^run (?:the )?(.+)$/);
  if (!match) return null;
  const script = runPackageScriptLabels[match[1].trim()];
  if (!script || !confirmablePackageScripts.has(script)) return null;
  return script;
}

function readOutputTailMatches(tail, kind) {
  if (tail === 'read output' || tail === 'read the output') return true;
  if (kind === 'test') return testOutputPhrase.test(tail);
  return packageScriptOutputPhrases[kind]?.test(tail) ?? false;
}

/** Run a whitelisted repo command, then read its stored output after one yes confirmation. */
export function runThenReadOutputRequest(raw) {
  if (typeof raw !== 'string') return null;
  const text = normalizeRepoVoice(raw);
  const parts = text.split(/\s+(?:and\s+then|then|and)\s+/);
  if (parts.length !== 2) return null;
  const [head, tail] = parts;
  if (runTestsPhrase.test(head)) {
    if (!readOutputTailMatches(tail, 'test')) return null;
    return { kind: 'runTests', thenReadOutput: true };
  }
  const script = runPackageScriptRequest(head);
  if (!script || !readOutputTailMatches(tail, script)) return null;
  return { kind: 'runPackageScript', script, thenReadOutput: true };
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

function normalizeCommandOutput(raw) {
  return requestBody(raw).toLowerCase().replace(/[?!.,'"]/g, '').trim();
}

export function packageScriptOutputRequest(raw, script) {
  const pattern = packageScriptOutputPhrases[script];
  if (typeof raw !== 'string' || !pattern) return false;
  return pattern.test(normalizeCommandOutput(raw));
}

export function packageScriptOutputMoreRequest(raw, script) {
  const pattern = packageScriptOutputMorePhrases[script];
  if (typeof raw !== 'string' || !pattern) return false;
  return pattern.test(normalizeCommandOutput(raw));
}

export function commandOutputTarget(raw) {
  if (testOutputRequest(raw)) return 'test';
  for (const script of confirmablePackageScripts) {
    if (packageScriptOutputRequest(raw, script)) return script;
  }
  return null;
}

export function commandOutputMoreTarget(raw) {
  if (testOutputMoreRequest(raw)) return 'test';
  for (const script of confirmablePackageScripts) {
    if (packageScriptOutputMoreRequest(raw, script)) return script;
  }
  return null;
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

function commandOutputLabel(kind) {
  if (!kind || kind === 'test') return 'Tests';
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

export function speakTestOutputPage(run, offset = 0, kind = 'test') {
  const label = commandOutputLabel(kind);
  const plain = testLogPlain(run.stdout, run.stderr);
  if (!plain) {
    return { speech: run.summary || `No ${label.toLowerCase()} output.`, nextOffset: 0, atEnd: true };
  }
  if (offset === 0 && plain.length <= testOutputChunkSize) {
    return { speech: spokenTestDetail(run, label), nextOffset: plain.length, atEnd: true };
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