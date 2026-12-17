import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const VERSION = 1;

function validProgress(progress) {
  return progress && typeof progress.file === 'string' && typeof progress.line === 'number' &&
    typeof progress.explanation === 'string';
}

export function serializeDesktopSession({ folder, progress }) {
  const payload = { version: VERSION };
  if (folder) payload.folder = folder;
  if (validProgress(progress)) {
    payload.progress = {
      file: progress.file,
      line: progress.line,
      explanation: progress.explanation,
    };
  }
  return JSON.stringify(payload) + '\n';
}

export function parseDesktopSession(raw) {
  const empty = { folder: undefined, progress: null };
  if (!raw?.trim()) return empty;
  try {
    const data = JSON.parse(raw);
    if (data?.version !== VERSION) return empty;
    const folder = typeof data.folder === 'string' ? data.folder : undefined;
    const progress = validProgress(data.progress)
      ? { file: data.progress.file, line: data.progress.line, explanation: data.progress.explanation }
      : null;
    return { folder, progress };
  } catch {
    return empty;
  }
}

export function pickRestoredProgress(steps, progress) {
  if (!validProgress(progress) || !steps?.length) return null;
  const match = steps.find(step => step.file === progress.file && step.line === progress.line &&
    step.explanation === progress.explanation);
  return match ?? null;
}

export async function loadDesktopSession(path) {
  const raw = await readFile(path, 'utf8').catch(() => '');
  return parseDesktopSession(raw);
}

export async function saveDesktopSession(path, state) {
  if (!state.folder && !state.progress) {
    await unlink(path).catch(() => {});
    return;
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, serializeDesktopSession(state), 'utf8');
}