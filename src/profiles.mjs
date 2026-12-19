import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { localOrigin } from './local-url.mjs';

export const DEFAULT_PROFILE = 'miso';
export const VOICE_BACKENDS = ['pocket', 'kokoro', 'qwen3', 'haru', 'text'];
export const VOICE_DEFAULTS = {
  pocket: { endpoint: 'http://127.0.0.1:8000', model: '', device: 'cpu' },
  kokoro: { endpoint: '', model: '', device: 'cpu' },
  qwen3: { endpoint: 'http://127.0.0.1:8100', model: 'qwen3-tts', device: 'cpu' },
  haru: { endpoint: 'http://127.0.0.1:8090', model: 'haru-4b', device: 'gpu' },
  text: { endpoint: '', model: '', device: 'cpu' },
};

const PROFILE_DIR = join(import.meta.dirname, '..', 'profiles');

function asObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(label + ' must be a JSON object.');
  }
  return value;
}

function cleanId(value, label) {
  const id = String(value || '').trim().toLowerCase();
  if (!/^[a-z][a-z0-9-]{0,31}$/.test(id)) throw new Error(label + ' is not a valid id.');
  return id;
}

function normalizeBrain(brain, label) {
  const next = asObject(brain, label);
  return {
    endpoint: localOrigin(next.endpoint, 'http://127.0.0.1:8080'),
    model: String(next.model || 'local-model'),
    fallbackModel: next.fallbackModel ? String(next.fallbackModel) : '',
    fallbackNote: next.fallbackNote ? String(next.fallbackNote) : '',
    device: next.device === 'cpu' ? 'cpu' : 'gpu',
    ngl: Number.isFinite(next.ngl) ? next.ngl : next.device === 'cpu' ? 0 : 99,
    gguf: next.gguf ? String(next.gguf) : '',
    hf: next.hf ? String(next.hf) : '',
    autoStart: next.autoStart !== false,
  };
}

function normalizeVoice(voice, label) {
  const next = asObject(voice, label);
  const backend = VOICE_BACKENDS.includes(next.backend) ? next.backend : 'pocket';
  const endpoint = next.endpoint ? localOrigin(next.endpoint) : '';
  return {
    backend,
    endpoint,
    device: next.device === 'gpu' ? 'gpu' : 'cpu',
    model: next.model ? String(next.model) : '',
    cli: next.cli ? String(next.cli) : '',
  };
}

export function normalizeProfile(raw, file = 'profile') {
  const data = asObject(raw, file);
  const id = cleanId(data.id, file + ' id');
  const presets = asObject(data.presets, file + ' presets');
  const names = Object.keys(presets);
  if (!names.length) throw new Error(file + ' needs at least one preset.');
  const defaultPreset = names.includes(data.defaultPreset) ? data.defaultPreset : names[0];
  const normalized = {};
  for (const name of names) {
    const preset = asObject(presets[name], file + ' preset ' + name);
    normalized[name] = {
      id: name,
      label: String(preset.label || name),
      brain: normalizeBrain(preset.brain, file + ' preset ' + name + ' brain'),
      voice: normalizeVoice(preset.voice, file + ' preset ' + name + ' voice'),
    };
  }
  const voices = Array.isArray(data.voices)
    ? data.voices.filter(name => VOICE_BACKENDS.includes(name))
    : VOICE_BACKENDS.slice();
  return {
    id,
    displayName: String(data.displayName || id),
    wakeWord: String(data.wakeWord || ('Hey ' + (data.displayName || id))),
    wakeName: cleanId(data.wakeName || id, file + ' wake name'),
    dataDir: cleanId(data.dataDir || id, file + ' data dir'),
    defaultPreset,
    systemPrompt: String(data.systemPrompt || ''),
    voices: voices.length ? voices : VOICE_BACKENDS.slice(),
    presets: normalized,
  };
}

export async function listProfiles(dir = PROFILE_DIR) {
  const names = (await readdir(dir)).filter(name => name.endsWith('.json')).sort();
  const profiles = [];
  for (const name of names) {
    const raw = JSON.parse(await readFile(join(dir, name), 'utf8'));
    profiles.push(normalizeProfile(raw, name));
  }
  return profiles;
}

export async function loadProfile(id = DEFAULT_PROFILE, dir = PROFILE_DIR) {
  const wanted = cleanId(id || DEFAULT_PROFILE, 'profile');
  const profiles = await listProfiles(dir);
  const found = profiles.find(profile => profile.id === wanted);
  if (!found) throw new Error('Unknown profile: ' + wanted);
  return found;
}

export function resolvePreset(profile, presetId, voiceBackend) {
  const preset = profile.presets[presetId] || profile.presets[profile.defaultPreset];
  const backend = VOICE_BACKENDS.includes(voiceBackend) ? voiceBackend : preset.voice.backend;
  const voice = backend === preset.voice.backend
    ? { ...preset.voice, backend }
    : {
      backend,
      endpoint: VOICE_DEFAULTS[backend].endpoint,
      model: VOICE_DEFAULTS[backend].model,
      device: VOICE_DEFAULTS[backend].device,
      cli: '',
    };
  if (voice.endpoint) voice.endpoint = localOrigin(voice.endpoint);
  return { ...preset, voice };
}

export function profileDataDir(userData, profile) {
  return join(userData, profile.dataDir);
}

export async function loadCompanionConfig(path) {
  const empty = { profile: DEFAULT_PROFILE, preset: '', voice: '', persistMemory: {} };
  try {
    const data = JSON.parse(await readFile(path, 'utf8'));
    const persistMemory = data.persistMemory && typeof data.persistMemory === 'object' && !Array.isArray(data.persistMemory)
      ? Object.fromEntries(Object.entries(data.persistMemory).map(([id, value]) => [id, value === true]))
      : {};
    return {
      profile: typeof data.profile === 'string' ? data.profile : DEFAULT_PROFILE,
      preset: typeof data.preset === 'string' ? data.preset : '',
      voice: typeof data.voice === 'string' ? data.voice : '',
      persistMemory,
    };
  } catch {
    return empty;
  }
}

export function profilePersistMemory(saved, profileId) {
  return saved?.persistMemory?.[profileId] === true;
}

export async function saveCompanionConfig(path, config) {
  await mkdir(dirname(path), { recursive: true });
  const payload = {
    profile: config.profile || DEFAULT_PROFILE,
    preset: config.preset || '',
    voice: config.voice || '',
    persistMemory: config.persistMemory && typeof config.persistMemory === 'object' && !Array.isArray(config.persistMemory)
      ? config.persistMemory
      : {},
  };
  await writeFile(path, JSON.stringify(payload, null, 2) + '\n', 'utf8');
}

export async function resolveCompanion(userData, dir = PROFILE_DIR) {
  const configPath = join(userData, 'companion.json');
  const saved = await loadCompanionConfig(configPath);
  let profile;
  try {
    profile = await loadProfile(saved.profile, dir);
  } catch {
    profile = await loadProfile(DEFAULT_PROFILE, dir);
  }
  const preset = resolvePreset(profile, saved.preset, saved.voice);
  return {
    configPath,
    profiles: await listProfiles(dir),
    profile,
    preset,
    dataDir: profileDataDir(userData, profile),
    saved: {
      profile: profile.id,
      preset: preset.id,
      voice: preset.voice.backend,
      persistMemory: saved.persistMemory,
    },
    persistMemory: profilePersistMemory(saved, profile.id),
  };
}
