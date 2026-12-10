import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTelegramBot } from '../src/server/telegramBot.ts';

test('/match shows only the closest match in each private chat and protects admin links', { timeout: 5000 }, async t => {
  const calls = [];
  const reports = new Map([99, 424242, 101].map(id => [id, Promise.withResolvers()]));
  const animationRemoved = Promise.withResolvers();
  let removedAnimations = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(String(url), /^https:\/\/api\.telegram\.org\//, 'Face-only mode must not contact a visual provider');
    const method = String(url).split('/').at(-1);
    if (method === 'test.jpg') return new Response(Uint8Array.of(255, 216, 255));
    if (method === 'sendAnimation') {
      const asset = options.body.get('animation');
      assert.equal(asset.type, 'video/mp4');
      assert.equal(asset.name, 'argus-processing.mp4');
      const header = new Uint8Array(await asset.slice(4, 8).arrayBuffer());
      assert.equal(Buffer.from(header).toString('ascii'), 'ftyp');
      return Response.json({ ok: true, result: { message_id: 99, animation: { file_id: 'test-asset' } } });
    }
    const body = JSON.parse(options.body);
    calls.push({ method, body });
    if (method === 'deleteMessage' && ++removedAnimations === reports.size) animationRemoved.resolve();
    if (method === 'getFile') return Response.json({ ok: true, result: { file_path: 'test.jpg' } });
    if (method === 'editMessageText' && body.text.includes('СВЕРКА С БАЗОЙ')) reports.get(body.chat_id).resolve(body);
    return Response.json({ ok: true, result: { message_id: 1 } });
  });
  const comparisons = [];
  const candidates = [
    { id: 'bbbbbbbb-0000-0000-0000-000000000000', fullName: '<Заявка один>', birthDate: '2000-01-01' },
    { id: 'aaaaaaaa-0000-0000-0000-000000000000', fullName: 'Заявка два', birthDate: '2001-02-03' },
  ];
  const compareFace = async (bytes, options) => {
    comparisons.push(options.reportUnapprovedPhoto);
    assert.deepEqual([...bytes], [255, 216, 255]);
    return { status: 'ambiguous', reason: 'similar_faces', candidates };
  };
  const bot = createTelegramBot('test-token', { adminChatId: '424242', siteUrl: 'https://example.test', compareFace });
  const chat = id => ({ type: 'private', id });
  bot.enqueue({ message: { chat: chat(99), text: '/match' } });
  bot.enqueue({ message: { chat: chat(424242), text: '/match' } });
  bot.enqueue({ message: { chat: { type: 'group', id: -50 }, photo: [{ file_id: 'ignored' }] } });
  bot.enqueue({ message: { chat: chat(99), photo: [{ file_id: 'test-photo' }] } });
  bot.enqueue({ message: { chat: chat(424242), photo: [{ file_id: 'test-photo' }] } });
  const [user, admin] = await Promise.all([99, 424242].map(id => reports.get(id).promise));
  for (const result of [user, admin]) {
    assert.match(result.text, /Показана самая похожая/);
    assert.match(result.text, /&lt;Заявка один&gt;(?: · #bbbbbbbb)?\nДата рождения: 2000-01-01/);
    assert.doesNotMatch(result.text, /Заявка два|2001-02-03|Визуальный анализ снимка недоступен/);
  }
  assert.doesNotMatch(user.text, /#bbbbbbbb/);
  assert.equal(user.reply_markup, undefined);
  assert.deepEqual(admin.reply_markup.inline_keyboard.map(([button]) => button.url),
    [`https://example.test/?record=${candidates[0].id}#admin`]);
  const botWithoutAdmin = createTelegramBot('test-token', { compareFace });
  botWithoutAdmin.enqueue({ message: { chat: chat(101), photo: [{ file_id: 'test-photo' }] } });
  const automatic = await reports.get(101).promise;
  assert.match(automatic.text, /&lt;Заявка один&gt;\nДата рождения: 2000-01-01/);
  assert.match(automatic.text, /Визуальный анализ снимка недоступен/);
  await animationRemoved.promise;
  assert.deepEqual(comparisons.sort(), [false, false, true]);
  for (const chatId of [99, 424242]) {
    assert.ok(calls.some(({ body }) => body.chat_id === chatId && body.text?.includes('Отправьте фото для сверки')));
  }
});
