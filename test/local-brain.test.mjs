import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { BRAIN_OFFLINE, createLocalBrain } from '../src/local-brain.mjs';
import { createConversation, openQuestionWanted } from '../src/conversation.mjs';

function listen(server) {
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

test('local brain talks to a mock 127.0.0.1 OpenAI-compatible server', async () => {
  const seen = [];
  const server = createServer((req, res) => {
    seen.push(req.url);
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"status":"ok"}');
      return;
    }
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'MolmoWeb2-4B' }] }));
      return;
    }
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const payload = JSON.parse(body);
      assert.equal(payload.messages.at(-1).content, 'What should I cook tonight?');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: 'Try a simple pasta.' } }] }));
    });
  });
  const port = await listen(server);
  try {
    const brain = createLocalBrain({
      endpoint: `http://127.0.0.1:${port}`,
      model: 'MolmoWeb2-4B',
      systemPrompt: 'You are Miso.',
    });
    assert.equal((await brain.health()).ok, true);
    assert.equal(await brain.chat([{ role: 'user', content: 'What should I cook tonight?' }]), 'Try a simple pasta.');
    assert.ok(seen.includes('/health'));
    assert.ok(seen.includes('/v1/chat/completions'));
  } finally {
    server.close();
  }
});

test('local brain stays calm when llama-server is offline', async () => {
  const brain = createLocalBrain({ endpoint: 'http://127.0.0.1:1', timeoutMs: 400 });
  assert.equal((await brain.health()).ok, false);
  await assert.rejects(() => brain.chat([{ role: 'user', content: 'hello' }]), error => {
    assert.equal(error.offline, true);
    assert.equal(error.message, BRAIN_OFFLINE);
    return true;
  });
  const conversation = createConversation({ brain });
  assert.equal(await conversation.answer('hello there'), BRAIN_OFFLINE);
});

test('installed GGUF filenames and the documented fallback count as the selected model', async () => {
  async function healthFor(model, served, aliases = []) {
    const server = createServer((req, res) => {
      if (req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"status":"ok"}');
        return;
      }
      if (req.url === '/v1/models') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: [{ id: served }] }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    const port = await listen(server);
    try {
      const brain = createLocalBrain({
        endpoint: `http://127.0.0.1:${port}`,
        model,
        aliases,
      });
      return await brain.health();
    } finally {
      server.close();
    }
  }

  assert.equal((await healthFor('MolmoWeb2-4B', 'allenai_molmoweb2_4B-Q4_K_M.gguf', [
    'allenai_molmoweb2_4B-Q4_K_M.gguf',
    'Qwen3-VL-4B',
  ])).ok, true);
  assert.equal((await healthFor('MolmoWeb2-4B', 'Qwen3-VL-4B', [
    'allenai_molmoweb2_4B-Q4_K_M.gguf',
    'Qwen3-VL-4B',
  ])).ok, true);
  assert.equal((await healthFor('MolmoWeb2-2B', 'molmoweb2_2B-Q4_K_M.gguf', [
    'molmoweb2_2B-Q4_K_M.gguf',
  ])).ok, true);
  assert.equal((await healthFor('Qwen3-8B', 'Qwen3-8B-Q4_K_M.gguf', [
    'Qwen3-8B-Q4_K_M.gguf',
  ])).ok, true);
  const wrong = await healthFor('MolmoWeb2-4B', 'Qwen3-8B', [
    'allenai_molmoweb2_4B-Q4_K_M.gguf',
    'Qwen3-VL-4B',
  ]);
  assert.equal(wrong.ok, false);
  assert.equal(wrong.mismatch, true);
});

test('local brain refuses a non-local endpoint', () => {
  assert.throws(() => createLocalBrain({ endpoint: 'https://example.com' }), /127\.0\.0\.1 or localhost/);
});

test('open questions and follow-ups route to the local brain', () => {
  for (const phrase of [
    'what is the weather',
    'tell me a joke',
    'how is it going today',
    'Miso what should I cook tonight',
    'why is the sky blue',
  ]) {
    assert.equal(openQuestionWanted(phrase), true, phrase);
  }
  assert.equal(openQuestionWanted('why', { followUpActive: true }), true);
  assert.equal(openQuestionWanted('open chrome'), false);
  assert.equal(openQuestionWanted('scroll down'), false);
  assert.equal(openQuestionWanted('explain this code'), true);
});

test('conversation keeps short local memory across turns', async () => {
  const replies = [];
  const brain = {
    async chat(messages) {
      replies.push(messages.map(turn => turn.content));
      return 'Second answer';
    },
  };
  const conversation = createConversation({ brain, maxTurns: 4 });
  assert.equal(await conversation.answer(' first question '), 'Second answer');
  await conversation.answer('and then?');
  assert.deepEqual(replies[1], ['first question', 'Second answer', 'and then?']);
  assert.equal(conversation.active(), true);
});
