// Standalone integration test. No calls to the project's AI or external services.
import express from 'express';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { PRESET_CASES } from '../src/data/presetCases.ts';
const { chromium } = createRequire(import.meta.url)('playwright');
process.env.NODE_ENV = 'test';
process.env.ARGUS_ALLOW_PAID = '0';
process.env.ADMIN_API_TOKEN = randomUUID();
delete process.env.ARGUS_DATABASE_URL;
const { attach } = await import('../src/lab/router.ts');
const { providers } = await import('../src/lab/jobs.ts');
const { sql, flags, closeDb } = await import('../src/lab/db.ts');
const app = express();
await attach(app);
flags.ui = flags.background = flags.checks = flags.database = true;
flags.external = false;
app.use(express.json({ limit: '16mb' }));
app.get('/slow-test-only', async (req, res) => {
  const timer = setTimeout(() => res.json({ text: 'Test service' }), 30000);
  res.on('close', () => clearTimeout(timer));
});
let primaryAt = 0,
  secondaryAt = 0,
  ended = 0;
app.post('/api/analyze', (req, res) => {
  primaryAt = Date.now();
  res.json(PRESET_CASES[0].mockResult);
});
app.use(express.static('dist'));
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const home = 'http://127.0.0.1:' + server.address().port + '/';
const chrome = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});
try {
  const p = await chrome.newPage({ viewport: { width: 1366, height: 900 } });
  p.setDefaultTimeout(5000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 160));
  });
  await p.route('**/*', (r) =>
    r.request().url().startsWith(home)
      ? r.continue()
      : r.fulfill({ contentType: 'text/css', body: '' }),
  );
  const click = (name) =>
    p.getByRole('button', { name, exact: true }).first().click();
  await p.goto(home);
  await p.waitForSelector('.argus-brand img');
  await p.waitForTimeout(300);
  await click('Управление базой');
  await p
    .locator('input[placeholder="Ключ доступа"]')
    .fill(process.env.ADMIN_API_TOKEN);
  await click('Войти');
  await p.waitForSelector('.stats');
  await click('Профили');
  await p.locator('input[placeholder="Имя"]').fill('Тест');
  await p.locator('input[placeholder="Фамилия"]').fill('Профиль');
  await p
    .locator('input[placeholder="Номер письменного согласия"]')
    .fill('test-data');
  for (const k of ['store', 'history', 'comparison', 'confirmed'])
    await p.locator('input[name="' + k + '"]').check();
  await click('Сохранить профиль');
  await p.waitForSelector('.console article');
  await click('Выбрать для проверки');
  await sql(
    "UPDATE argus_lab.data_sources SET timeout_ms=45000,enabled=true WHERE id='library'",
  );
  providers.library = async (c) => {
    secondaryAt = Date.now();
    const response = await fetch(home + 'slow-test-only', { signal: c.signal });
    ended = Date.now();
    return response.json();
  };
  const file = 'public/assets/aistudio/image_c3bd38b9.png';
  const upload = async () => {
    await p.locator('input[accept="image/*"]').first().setInputFiles(file);
    await p.waitForSelector('.lab.pane');
  };
  await p.evaluate(() => {
    let first = false;
    const f = window.fetch;
    window.fetch = function (url, ...args) {
      if (String(url).includes('/start')) {
        const t = document.querySelector('.verification');
        window.reportBeforeStart =
          !!t &&
          !!t.parentElement.innerText.includes('Возраст лица') &&
          !!t.parentElement.innerText.includes('Признаки курения');
      }
      return f.call(this, url, ...args);
    };
  });
  await upload();
  await p.waitForSelector('.verification');
  const displayed = Date.now();
  await p.waitForFunction(() => window.reportBeforeStart);
  await p.waitForTimeout(900);
  console.log(
    'Primary visible ms after test response',
    displayed - primaryAt,
    'secondary requested ms',
    secondaryAt - primaryAt,
  );
  assert(secondaryAt > primaryAt);
  assert(displayed - primaryAt < 2000);
  assert(!ended);
  await p.locator('.verification details').first().locator('summary').click();
  assert(await p.locator('.verification details[open]').count());
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator('.verification').scrollIntoViewIfNeeded();
  console.log(
    'mobile width',
    await p.evaluate(() => document.body.scrollWidth),
  );
  await p.screenshot({ path: '../test-verification.png' });
  await p
    .getByText('Итоговый отчёт', { exact: true })
    .waitFor({ timeout: 36000 });
  assert(ended - secondaryAt >= 29950);
  assert(
    await p.getByText('Возраст лица', { exact: true }).first().isVisible(),
  );
  const download = p.waitForEvent('download');
  await click('Скачать PDF');
  assert((await download).suggestedFilename().endsWith('.pdf'));
  console.log(
    'Delay elapsed',
    ended - secondaryAt,
    'ms. UI available and report downloaded',
  );
  await click('Повторить анализ');
  await p.waitForSelector('.verification');
  await p.waitForTimeout(900);
  await click('Остановить проверку');
  await p.waitForSelector('.verification h3');
  assert(
    await p.getByText('Возраст лица', { exact: true }).first().isVisible(),
  );
  await click('Повторить анализ');
  await p.waitForSelector('.verification');
  await p.waitForTimeout(800);
  const pasted = p.waitForRequest((r) => r.url().endsWith('/api/analyze'));
  const started = p.waitForRequest((r) => r.url().endsWith('/start'));
  await p.evaluate(async () => {
    const dt = new DataTransfer();
    const blob = await new Promise((r) =>
      document.createElement('canvas').toBlob(r),
    );
    dt.items.add(new File([blob], 'test.png', { type: 'image/png' }));
    document.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }),
    );
  });
  await pasted;
  await started;
  assert.equal(await p.getByText('Начать анализ').count(), 0);
  await p.locator('.verification h3').waitFor();
  await click('Удалить фото');
  await p.getByRole('link', { name: 'Презентация проекта' }).click();
  await p.frameLocator('dialog iframe').locator('#s1.active').waitFor();
  assert.deepEqual(errors, []);
  console.log(
    'PASS cancellation, replacement, primary stays visible, presentation',
  );
} finally {
  await chrome.close();
  server.close();
  await closeDb();
}
