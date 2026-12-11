import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTelegramBot } from '../src/server/telegramBot.ts';
import { labels, normalizeButton } from '../src/server/telegramPresentation.ts';

for (const photoSucceeds of [true, false]) {
  test(`/start ${photoSucceeds ? 'sends the winter banner and keyboard' : 'falls back to the text menu'}`, { timeout: 5000 }, async t => {
    const calls = [];
    const delivered = Promise.withResolvers();
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      const method = String(url).split('/').at(-1);
      calls.push({ method, payload: options.body });
      if (method === 'sendPhoto' && !photoSucceeds) return Response.json({ ok: false }, { status: 400 });
      delivered.resolve();
      return Response.json({ ok: true, result: {} });
    });

    createTelegramBot('test-token').enqueue({ message: { chat: { id: 123, type: 'private' }, text: '/start' } });
    await delivered.promise;
    assert.deepEqual(calls.map(call => call.method), photoSucceeds ? ['sendPhoto'] : ['sendPhoto', 'sendMessage']);
    const banner = calls[0].payload.get('photo');
    assert.equal(banner.type, 'image/png');
    assert.ok(banner.size > 0);
    const result = calls.at(-1).payload;
    const caption = photoSucceeds ? result.get('caption') : JSON.parse(result).text;
    const markup = photoSucceeds ? JSON.parse(result.get('reply_markup')) : JSON.parse(result).reply_markup;
    assert.match(caption, /2027.*Санта и эльфы/);
    assert.ok(markup.keyboard.flat().some(button => button.text === labels.match));
    assert.equal(normalizeButton(labels.match), '/match');
  });
}
