import { join } from 'node:path';
import { createConversation } from './conversation.mjs';
import { createLocalBrain, findLlamaServer, spawnLlamaServer } from './local-brain.mjs';
import { createLocalVoice } from './local-voice.mjs';
import { resolveCompanion, saveCompanionConfig } from './profiles.mjs';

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

  async function rebuild() {
    const { profile, preset, dataDir } = state;
    brain = createLocalBrain({
      endpoint: preset.brain.endpoint,
      model: preset.brain.model,
      systemPrompt: profile.systemPrompt,
      fetchImpl,
      autoStart: preset.brain.autoStart,
      startServer: async () => {
        if (llamaChild) return llamaChild;
        const binary = await findLlamaServer(root);
        const modelPath = preset.brain.gguf ? join(root || '', 'out', 'llama', 'models', preset.brain.gguf) : '';
        if (!binary || !modelPath) return null;
        llamaChild = spawnLlamaServer({
          binary,
          modelPath,
          ngl: preset.brain.ngl,
          ...(spawnImpl ? { spawnImpl } : {}),
        });
        return llamaChild;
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
    });
    await conversation.load();
  }

  await rebuild();

  async function apply(next = {}) {
    const saved = {
      profile: next.profile || state.saved.profile,
      preset: next.preset || state.saved.preset,
      voice: next.voice || state.saved.voice,
    };
    await saveCompanionConfig(state.configPath, saved);
    state = await resolveCompanion(userData);
    voice?.cancel();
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
      voices: state.profile.voices,
      presets: Object.values(state.profile.presets).map(preset => ({ id: preset.id, label: preset.label })),
      profiles: state.profiles.map(profile => ({
        id: profile.id,
        displayName: profile.displayName,
        wakeWord: profile.wakeWord,
      })),
      brain: state.preset.brain,
    };
  }

  return {
    snapshot,
    apply,
    health: () => brain.health(),
    converse: (text, options) => conversation.answer(text, options),
    followUpActive: () => conversation.active(),
    resetConversation: () => conversation.reset(),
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
