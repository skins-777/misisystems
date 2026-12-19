import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

function fakeClassList() {
  const values = new Set();
  return {
    toggle(name, on) {
      if (on) values.add(name);
      else values.delete(name);
    },
    contains(name) { return values.has(name); },
  };
}

function fakeLabel(text = 'Mochi') {
  const children = [];
  return {
    textContent: text,
    title: '',
    classList: fakeClassList(),
    append(node) { children.push(node); this.dots = node; },
    closest() { return { classList: fakeClassList() }; },
    children,
  };
}

function installDockDom(label) {
  globalThis.document = {
    querySelector(selector) {
      if (selector === 'button span') return label;
      return null;
    },
    createElement() { return { textContent: '' }; },
  };
}

test('cold startup and Miso to Mochi to Miso keep the dock wake hint in sync', async () => {
  const label = fakeLabel('Mochi');
  installDockDom(label);
  let handler;
  globalThis.window = {
    miso: {
      onVoice(callback) { handler = callback; },
      speakDone() {},
      recorded() {},
    },
  };
  const { voice } = await import('../src/ui/voice.mjs');
  voice({ listen() {}, hop() {}, spin() {} });

  await handler({ command: 'profile', id: { displayName: 'Miso', wakeWord: 'Hey Miso' } });
  await handler({ command: 'standby' });
  assert.match(label.textContent, /^Miso/);
  assert.equal(label.title, 'Listening locally for “Hey Miso”');

  await handler({ command: 'wake' });
  await handler({ command: 'idle' });
  assert.match(label.textContent, /^Miso/);
  assert.equal(label.title, 'Listening locally for “Hey Miso”');

  await handler({ command: 'profile', id: { displayName: 'Mochi', wakeWord: 'Hey Mochi' } });
  await handler({ command: 'idle' });
  assert.match(label.textContent, /^Mochi/);
  assert.equal(label.title, 'Listening locally for “Hey Mochi”');

  await handler({ command: 'profile', id: { displayName: 'Miso', wakeWord: 'Hey Miso' } });
  await handler({ command: 'idle' });
  assert.match(label.textContent, /^Miso/);
  assert.equal(label.title, 'Listening locally for “Hey Miso”');

  const commands = await readFile(new URL('../native/Commands.cs', import.meta.url), 'utf8');
  assert.match(commands, /hey miso/);
  assert.equal(label.title.includes('Hey Miso'), true);
  assert.equal(label.title.includes('Hey Mochi'), false);
});

function settingsDom() {
  const nodes = new Map();
  function node(extra = {}) {
    return {
      value: '',
      textContent: '',
      checked: false,
      disabled: false,
      hidden: false,
      onclick: null,
      onchange: null,
      onsubmit: null,
      replaceChildren() {},
      querySelector() { return extra.child || node(); },
      ...extra,
    };
  }
  const wake = node({
    value: 'off',
    child: node({ disabled: true }),
    querySelector(selector) {
      if (selector === '[value="on"]') return this.child;
      return node();
    },
  });
  nodes.set('#key', node());
  nodes.set('#wake', wake);
  nodes.set('#profile', node({ value: 'miso' }));
  nodes.set('#preset', node());
  nodes.set('#voice', node({ value: 'pocket' }));
  nodes.set('#memory', node());
  nodes.set('#forget', node());
  nodes.set('#done', node());
  nodes.set('#local', node());
  nodes.set('#hint', node({ textContent: 'Choose React only to try Mochi without an API key.' }));
  nodes.set('h1', node({ textContent: 'Ask Mochi' }));
  nodes.set('label[for="wake"]', node({ textContent: '“Hey Mochi”' }));
  nodes.set('[role=status]', node());
  nodes.set('form', node());
  const buttons = [node(), node()];
  globalThis.document = {
    querySelector(selector) { return nodes.get(selector) || node(); },
    querySelectorAll() { return buttons; },
    createElement() { return node(); },
  };
  globalThis.window = {
    close() {},
    addEventListener() {},
  };
  return nodes;
}

async function loadSettings(order) {
  const nodes = settingsDom();
  let companionStatus;
  let keyStatus;
  const companionReady = new Promise(resolve => { companionStatus = resolve; });
  const keyReady = new Promise(resolve => { keyStatus = resolve; });
  globalThis.window.miso = {
    companion: async () => {
      await companionReady;
      return {
        profile: 'miso',
        displayName: 'Miso',
        wakeWord: 'Hey Miso',
        preset: 'pocket-molmo4b',
        voice: 'pocket',
        persistMemory: false,
        profiles: [{ id: 'miso', displayName: 'Miso', wakeWord: 'Hey Miso' }],
        presets: [{ id: 'pocket-molmo4b', label: 'Pocket' }],
      };
    },
    key: async () => {
      await keyReady;
      return { configured: false, mode: 'natural' };
    },
  };
  await import('../src/ui/ask.mjs?order=' + order + '&t=' + Date.now());
  if (order === 'companion-first') {
    companionStatus();
    await new Promise(resolve => setTimeout(resolve, 0));
    keyStatus();
  } else {
    keyStatus();
    await new Promise(resolve => setTimeout(resolve, 0));
    companionStatus();
  }
  await new Promise(resolve => setTimeout(resolve, 20));
  return nodes.get('#hint').textContent;
}

test('settings hint follows the confirmed profile whichever status arrives first', async () => {
  const companionFirst = await loadSettings('companion-first');
  assert.match(companionFirst, /Miso/);
  assert.doesNotMatch(companionFirst, /Mochi/);
  const keyFirst = await loadSettings('key-first');
  assert.match(keyFirst, /Miso/);
  assert.doesNotMatch(keyFirst, /Mochi/);
});
