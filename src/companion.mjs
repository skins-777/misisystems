import { join } from 'node:path';
import { createConversation } from './conversation.mjs';
import { createLocalBrain, findLlamaServer, spawnLlamaServer } from './local-brain.mjs';
import { createLocalVoice } from './local-voice.mjs';
import { profilePersistMemory, resolveCompanion, saveCompanionConfig } from './profiles.mjs';

export async function createCompanion({
  userData,
  fetchImpl = fetch,
  spawnImpl,
  which,
  root,
} = {}) {
  let state = await resolveCompanion(userData);
  let brain;
  let voice;
  let conversation;
  let llamaChild = null;
  let switchMessage = '';

  function childAlive(child) {
    return Boolean(child) && child.exitCode == null && child.killed !== true;
  }

  function rememberLlamaChild(child) {
    llamaChild = child;
    if (!child) return null;
    const clear = () => {
      if (llamaChild === child) llamaChild = null;
    };
    child.once?.('exit', clear);
    child.once?.('error', clear);
    if (!childAlive(child)) clear();
    return llamaChild;
  }

  async function rebuild() {
    const { profile, preset, dataDir, saved } = state;
    brain = createLocalBrain({
      endpoint: preset.brain.endpoint,
      model: preset.brain.model,
      aliases: [preset.brain.gguf, preset.brain.fallbackModel, preset.brain.hf].filter(Boolean),
      systemPrompt: profile.systemPrompt,
      fetchImpl,
      autoStart: preset.brain.autoStart,
      startServer: async () => {
        if (childAlive(llamaChild)) return llamaChild;
        llamaChild = null;
        const binary = await findLlamaServer(root);
        const modelPath = preset.brain.gguf ? join(root || '', 'out', 'llama', 'models', preset.brain.gguf) : '';
        if (!binary || !modelPath) return null;
        return rememberLlamaChild(spawnLlamaServer({
          binary,
          modelPath,
          ngl: preset.brain.ngl,
          ...(spawnImpl ? { spawnImpl } : {}),
        }));
      },
    });
    voice = createLocalVoice({
      backend: preset.voice.backend,
      endpoint: preset.voice.endpoint,
      cli: preset.voice.cli,
      model: preset.voice.model,
      fetchImpl,
      spawnImpl,
      which,
    });
    conversation = createConversation({
      brain,
      memoryPath: join(dataDir, 'memory.json'),
      persist: state.persistMemory === true,
    });
    await conversation.load();
    await reconcileBrain();
  }

  async function reconcileBrain() {
    switchMessage = '';
    const health = await brain.health();
    if (health.ok || !health.mismatch) return health;
    if (llamaChild) {
      llamaChild.kill?.();
      llamaChild = null;
      await brain.ensureRunning();
      const next = await brain.health();
      if (!next.ok && next.mismatch) {
        switchMessage = next.message;
      }
      return next;
    }
    switchMessage = health.message ||
      `llama-server is running, but it is not serving ${state.preset.brain.model}. Restart it with the selected model.`;
    return { ...health, message: switchMessage };
  }

  await rebuild();

  async function apply(next = {}) {
    const profile = typeof next.profile === 'string' && next.profile ? next.profile : state.saved.profile;
    const profileChanged = profile !== state.saved.profile;
    const preset = profileChanged
      ? (typeof next.preset === 'string' ? next.preset : '')
      : (Object.hasOwn(next, 'preset') ? String(next.preset || '') : state.saved.preset);
    const presetChanged = profileChanged || (Object.hasOwn(next, 'preset') && String(next.preset || '') !== state.saved.preset);
    const nextVoice = presetChanged
      ? (typeof next.voice === 'string' ? next.voice : '')
      : (Object.hasOwn(next, 'voice') ? String(next.voice || '') : state.saved.voice);
    const persistMemory = { ...(state.saved.persistMemory || {}) };
    if (Object.hasOwn(next, 'persistMemory')) persistMemory[state.saved.profile] = next.persistMemory === true;
    await saveCompanionConfig(state.configPath, { profile, preset, voice: nextVoice, persistMemory });
    if (profileChanged || presetChanged) {
      if (llamaChild) {
        llamaChild.kill?.();
        llamaChild = null;
      }
    }
    state = await resolveCompanion(userData);
    voice?.cancel();
    await conversation?.reset?.({ disk: false });
    // Keep opted-in history on disk. Only an explicit clear deletes it.
    await rebuild();
    return snapshot();
  }

  function snapshot() {
    return {
      profile: state.profile.id,
      displayName: state.profile.displayName,
      wakeWord: state.profile.wakeWord,
      wakeName: state.profile.wakeName,
      preset: state.preset.id,
      presetLabel: state.preset.label,
      voice: state.preset.voice.backend,
      persistMemory: state.persistMemory === true,
      voices: state.profile.voices,
      presets: Object.values(state.profile.presets).map(preset => ({ id: preset.id, label: preset.label })),
      profiles: state.profiles.map(profile => ({
        id: profile.id,
        displayName: profile.displayName,
        wakeWord: profile.wakeWord,
      })),
      brain: state.preset.brain,
      switchMessage,
    };
  }

  return {
    snapshot,
    apply,
    health: async () => {
      const health = await brain.health();
      if (health.mismatch && switchMessage) return { ...health, message: switchMessage };
      return health;
    },
    converse: (text, options) => conversation.answer(text, options),
    followUpActive: () => conversation.active(),
    resetConversation: (options) => conversation.reset(options ?? { disk: true }),
    speak: (text, options) => voice.speak(text, options),
    cancelSpeech: () => voice.cancel(),
    wakeName: () => state.profile.wakeName,
    stopServers: () => {
      voice?.cancel();
      llamaChild?.kill?.();
      llamaChild = null;
    },
  };
}
