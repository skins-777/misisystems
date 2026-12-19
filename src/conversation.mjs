import { mkdir, readFile, writeFile } from 'node:fs/promises';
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
  maxTurns = 8,
} = {}) {
  let turns = [];
  let loaded = false;

  async function load() {
    if (loaded || !memoryPath) {
      loaded = true;
      return turns;
    }
    loaded = true;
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

  async function save() {
    if (!memoryPath) return;
    await mkdir(dirname(memoryPath), { recursive: true });
    await writeFile(memoryPath, JSON.stringify({ turns: turns.slice(-maxTurns * 2) }, null, 2) + '\n', 'utf8');
  }

  function reset() {
    turns = [];
  }

  async function answer(raw, { signal } = {}) {
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (!text) return 'Say that again?';
    await load();
    const history = turns.slice(-maxTurns * 2);
    try {
      const reply = await brain.chat([...history, { role: 'user', content: text }], { signal });
      turns.push({ role: 'user', content: text }, { role: 'assistant', content: reply });
      turns = turns.slice(-maxTurns * 2);
      await save().catch(() => {});
      return reply;
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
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
