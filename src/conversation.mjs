import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { declinedOpenQuestion } from './code-question.mjs';
import { requestBody } from './navigation.mjs';
import { BRAIN_OFFLINE } from './local-brain.mjs';

const questionLead =
  /^(?:what|whats|why|how|who|when|where|which|tell me|can you (?:tell|explain|describe)|could you (?:tell|explain)|do you|are you|is there|explain|please explain)\b/;

const followUp =
  /^(?:why|and then|then what|tell me more|go on|continue|what about|really|ok but|okay but|and why|how so)\b/;

export function normalizeQuestion(raw) {
  if (typeof raw !== 'string') return '';
  return requestBody(raw).toLowerCase().replace(/[?!.,'"]/g, '').trim();
}

export function openQuestionWanted(raw, { followUpActive = false } = {}) {
  const text = normalizeQuestion(raw);
  if (!text) return false;
  if (declinedOpenQuestion(raw)) return true;
  if (followUpActive && followUp.test(text)) return true;
  return questionLead.test(text);
}

export function createConversation({
  brain,
  memoryPath,
  persist = false,
  maxTurns = 8,
  unlinkFile = unlink,
  writeFileImpl = writeFile,
} = {}) {
  let turns = [];
  let loaded = false;
  let epoch = 0;
  let diskQueue = Promise.resolve();

  function enqueueDisk(task) {
    const run = diskQueue.then(task, task);
    diskQueue = run.then(() => {}, () => {});
    return run;
  }

  async function load() {
    if (loaded) return turns;
    loaded = true;
    if (!persist || !memoryPath) return turns;
    try {
      const data = JSON.parse(await readFile(memoryPath, 'utf8'));
      if (Array.isArray(data?.turns)) {
        turns = data.turns
          .filter(turn => turn && (turn.role === 'user' || turn.role === 'assistant') && typeof turn.content === 'string')
          .slice(-maxTurns * 2);
      }
    } catch {
      turns = [];
    }
    return turns;
  }

  async function save(mine) {
    return enqueueDisk(async () => {
      if (!persist || !memoryPath || mine !== epoch) return;
      await mkdir(dirname(memoryPath), { recursive: true });
      if (mine !== epoch) return;
      await writeFileImpl(memoryPath, JSON.stringify({ turns: turns.slice(-maxTurns * 2) }, null, 2) + '\n', 'utf8');
      if (mine !== epoch) await clearDisk();
    });
  }

  async function clearDisk() {
    if (!memoryPath) return;
    try {
      await unlinkFile(memoryPath);
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        const failed = new Error('Could not clear saved conversation history.');
        failed.cause = error;
        failed.code = error?.code;
        throw failed;
      }
    }
  }

  async function reset({ disk = false } = {}) {
    epoch += 1;
    turns = [];
    loaded = true;
    if (disk) await enqueueDisk(() => clearDisk());
  }

  async function answer(raw, { signal } = {}) {
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (!text) return 'Say that again?';
    const mine = epoch;
    await load();
    const history = turns.slice(-maxTurns * 2);
    try {
      const reply = await brain.chat([...history, { role: 'user', content: text }], { signal });
      if (mine !== epoch || signal?.aborted) {
        const error = new Error('cancelled');
        error.name = 'AbortError';
        throw error;
      }
      turns.push({ role: 'user', content: text }, { role: 'assistant', content: reply });
      turns = turns.slice(-maxTurns * 2);
      await save(mine).catch(() => {});
      if (mine !== epoch) {
        turns = [];
        const error = new Error('cancelled');
        error.name = 'AbortError';
        throw error;
      }
      return reply;
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      if (mine !== epoch) {
        const cancelled = new Error('cancelled');
        cancelled.name = 'AbortError';
        throw cancelled;
      }
      if (error?.offline) return BRAIN_OFFLINE;
      return error?.message || BRAIN_OFFLINE;
    }
  }

  return {
    load,
    reset,
    answer,
    active: () => turns.length > 0,
    turns: () => turns.slice(),
  };
}
