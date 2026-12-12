import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { env } from '../src/config/env.js';
import { extractReceipt, interpretCommand } from '../src/services/ai/geminiProvider.js';
import { normaliseReceipt } from '../src/services/ai/index.js';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  env.geminiApiKey = '';
});

function mockGemini(reply, status = 200) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(reply), { status });
  };
  return calls;
}
const answer = (text, finishReason = 'STOP') => ({ candidates: [{ content: { parts: [{ text }] }, finishReason }] });

test('gemini: sends the key in a header, not the URL, and parses the JSON reply', async () => {
  env.geminiApiKey = 'test-key';
  const calls = mockGemini(answer('{"intent":"UNKNOWN"}'));
  const out = await interpretCommand('hello', { groups: [], members: [] });
  assert.equal(out.intent, 'UNKNOWN');
  assert.equal(calls[0].init.headers['x-goog-api-key'], 'test-key');
  assert.ok(!calls[0].url.includes('test-key'));
  assert.equal(calls[0].body.generationConfig.responseMimeType, 'application/json');
});

test('gemini: the receipt image goes as inline data', async () => {
  env.geminiApiKey = 'test-key';
  const calls = mockGemini(answer('{"isReceipt":true,"items":[]}'));
  await extractReceipt(Buffer.from('abc'), 'image/png');
  const part = calls[0].body.contents[0].parts[0].inlineData;
  assert.equal(part.mimeType, 'image/png');
  assert.equal(part.data, Buffer.from('abc').toString('base64'));
});

test('gemini: API errors, blocked prompts and truncated replies are errors, never guesses', async () => {
  env.geminiApiKey = 'test-key';
  mockGemini({ error: { message: 'quota' } }, 429);
  await assert.rejects(interpretCommand('x', { groups: [], members: [] }), /429/);
  mockGemini({ promptFeedback: { blockReason: 'SAFETY' } });
  await assert.rejects(interpretCommand('x', { groups: [], members: [] }), /SAFETY/);
  mockGemini(answer('{"intent":', 'MAX_TOKENS'));
  await assert.rejects(interpretCommand('x', { groups: [], members: [] }), /cut off/);
  mockGemini(answer('not json'));
  await assert.rejects(interpretCommand('x', { groups: [], members: [] }));
});

test('a receipt reply with no items array does not crash normalisation', () => {
  const r = normaliseReceipt({ isReceipt: true, merchant: 'X' });
  assert.deepEqual(r.items, []);
  assert.ok(r.warnings.some((w) => w.includes('No items')));
});
