import assert from 'node:assert/strict';
import { test } from 'node:test';
import { processArgusImage } from '../src/server/geminiService.ts';
import { analyzeImageWithArgus } from '../src/services/argusApi.ts';

test('an aborted upstream request stops model retries', async t => {
  const keys = ['GEMINI_API_KEY', 'OXION_API_KEY', 'OXION_KEY', 'APINEX_API_KEY', 'APINEX_KEY',
    'ANYMODEL_API_KEY', 'ANYMODEL_KEY', 'OPENROUTER_API_KEY', 'OPENROUTER_KEY',
    'GROQ_API_KEY', 'GROQ_KEY', 'OPENAI_API_KEY', 'AI_API_KEY', 'API_KEY', 'AI_BASE_URL'];
  const saved = new Map(keys.map(key => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  process.env.OPENAI_API_KEY = 'test-key';
  t.after(() => {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const controller = new AbortController();
  t.mock.method(AbortSignal, 'timeout', milliseconds => {
    assert.equal(milliseconds, 60_000);
    return controller.signal;
  });
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    requests++;
    assert.equal(options.signal, controller.signal);
    controller.abort(new DOMException('Timed out', 'TimeoutError'));
    throw controller.signal.reason;
  });
  await assert.rejects(processArgusImage('test-image', 'image/png', 'standard', undefined,
    { requireRealAnalysis: true }), { name: 'TimeoutError' });
  assert.equal(requests, 1);
});

test('the browser reports an expired analysis request clearly', async t => {
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.ok(options.signal instanceof AbortSignal);
    throw new DOMException('Timed out', 'TimeoutError');
  });
  await assert.rejects(analyzeImageWithArgus('data:image/png;base64,test'),
    /Время ожидания анализа истекло/);
});
