import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
process.env.NODE_ENV = 'test';
process.env.ARGUS_LAB = '1';
process.env.ARGUS_ALLOW_PAID = '0';
process.env.ADMIN_API_TOKEN = randomUUID();
delete process.env.ARGUS_DATABASE_URL;
const { attach } = await import('../src/lab/router.ts');
const { sql, adminToken, local, closeDb, migrate, decrypt } =
  await import('../src/lab/db.ts');
const { providers, remember, jobs } = await import('../src/lab/jobs.ts');
const { awsReady } = await import('../src/lab/sources/aws.ts');
const app = express();
await attach(app);
const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const base = 'http://127.0.0.1:' + server.address().port + '/api/lab/';
const req = async (p, data, token = adminToken, method) =>
  fetch(base + p, {
    method: method || (data ? 'POST' : 'GET'),
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + token,
    },
    body: data ? JSON.stringify(data) : undefined,
  });
async function ok(p, d, t, m) {
  const r = await req(p, d, t, m);
  assert.equal(r.status, 200, p);
  return r.json();
}
const raw = await sharp({
  create: { width: 400, height: 300, channels: 3, background: '#497886' },
})
  .png()
  .toBuffer();
const image = 'data:image/png;base64,' + raw.toString('base64');
const id = remember(
  image,
  { ageEstimation: {}, detectedObjects: [{ category: 'other' }] },
  20,
);
async function until(id) {
  for (let i = 0; i < 130; i++) {
    const j = await ok('verify/' + id);
    if (j.done) return j;
    await wait(30);
  }
  throw Error('timeout');
}
test('isolated PostgreSQL + independent checks', async (t) => {
  try {
    await t.test('reject unauthorized admin and paid operations', async () => {
      assert.equal((await req('overview', null, 'bad')).status, 401);
      assert.equal(awsReady(), false);
    });
    const { token } = await ok('users', { label: 'Test operator' });
    await t.test('role restrictions', async () => {
      assert.equal((await req('overview', null, token)).status, 403);
      assert.equal((await ok('me', null, token)).role, 'operator');
    });
    await t.test('no storage without permission', async () => {
      assert.equal(
        (await req('profiles', { first_name: 'A', last_name: 'B' })).status,
        400,
      );
    });
    const item = {
      first_name: 'Test',
      last_name: randomUUID(),
      confirmed: true,
      store: true,
      reference: 'test',
      history: true,
    };
    const { id: profile } = await ok('profiles', item);
    await t.test('profiles CRUD, search, update, filter', async () => {
      await ok('profiles', { ...item, id: profile, first_name: 'Changed' });
      assert.equal(
        (await ok('profiles?sort=name&state=confirmed&q=' + item.last_name))[0]
          .first_name,
        'Changed',
      );
    });
    await t.test(
      'real image validation and authenticated encryption',
      async () => {
        assert.equal(
          (
            await req('photos', {
              profile,
              image: 'data:image/png;base64,YQ==',
              permitted: true,
            })
          ).status,
          400,
        );
        const p = await ok('photos', { profile, image, permitted: true });
        const [saved] = await sql(
          'SELECT content FROM argus_lab.photos WHERE id=$1',
          [p.id],
        );
        assert(!saved.content.includes(image.slice(30, 75)));
        assert.equal(decrypt(saved.content)[0], 255);
        assert(
          (await ok('photo/' + p.id)).image.startsWith('data:image/jpeg;'),
        );
        await ok('photos', { profile, image, permitted: true });
      },
    );
    await t.test('one analysis ID binds to one image', async () => {
      assert.equal(
        (await req('verify/' + id + '/start', { image: 'other' })).status,
        400,
      );
    });
    const body = {
      profile,
      image,
      store: true,
      compare: true,
      lookup: true,
      qid: 'Q42',
    };
    await t.test(
      '7 independent sources, history, consent, report',
      async () => {
        await ok('verify/' + id + '/start', body);
        const j = await until(id);
        assert.equal(j.rows.length, 7);
        assert.equal(
          j.rows.find((x) => x.source === 'library').status,
          'Требуется согласие',
        );
        assert.equal(j.rows[0].status, 'Проверка завершена');
        assert.equal((await req('verify/' + id, null, token)).status, 403);
        console.log('Database ms:', j.rows[0].ms, 'Background ms:', j.ms);
        const file = await req('report/' + id);
        assert.equal(
          Buffer.from(await file.arrayBuffer())
            .subarray(0, 4)
            .toString(),
          '%PDF',
        );
      },
    );
    await ok('flags', { external: true });
    await ok('sources/wikidata', {
      enabled: true,
      priority: 5,
      timeout_ms: 1000,
    });
    providers.wikidata = async () => {
      throw Error('offline');
    };
    await t.test('network failure and retry', async () => {
      await ok('verify/' + id + '/start', { ...body, retry: ['wikidata'] });
      const j = await until(id);
      assert.equal(
        j.rows.find((x) => x.source === 'wikidata').status,
        'Ошибка подключения',
      );
      assert.equal(j.rows[0].status, 'Проверка завершена');
    });
    providers.wikidata = async () => new Promise(() => {});
    await t.test('source timeout', async () => {
      await ok('verify/' + id + '/start', body);
      assert(
        (await until(id)).rows.some(
          (x) => x.text === 'Превышено время ожидания',
        ),
      );
    });
    await t.test('cancel, retained primary, forget', async () => {
      await ok('verify/' + id + '/start', body);
      await wait(60);
      assert((await ok('verify/' + id + '/cancel', {})).done);
      assert.equal(jobs.get(id).primary.id, id);
      await ok('verify/' + id + '/forget', {});
      assert.equal((await req('verify/' + id)).status, 404);
    });
    await t.test('guest lookup isolates the registry and sends no pixels to metadata sources',async()=>{
      const saved={...providers};
      try {
        await ok('sources/commons',{enabled:true,priority:7,timeout_ms:2000});
        let hits=0;
        providers.wikidata=async c=>{
          assert.equal(c.image.length,0);
          hits++;
          return {text:'test',details:{Портрет:'https://commons.wikimedia.org/wiki/File:Example.jpg'}};
        };
        providers.commons=async c=>{
          assert.equal(c.image.length,0);
          assert.equal(c.file,'https://commons.wikimedia.org/wiki/File:Example.jpg');
          return {text:'metadata'};
        };
        const i=remember(image,{detectedObjects:[]},9);
        await ok('verify/'+i+'/start',{image,qid:'Q42',profile,store:true},'');
        const guest=await until(i);
        assert.deepEqual(guest.rows.map(r=>r.source).sort(),['commons','portrait','wikidata']);
        assert.equal(hits,1);
        assert.equal(guest.rows.find(r=>r.source==='commons').status,'Проверка завершена');
        assert.equal((await sql('SELECT id FROM argus_lab.analysis_history WHERE id=$1',[i])).length,0);
        assert.equal((await req('report/'+i,null,'')).status,200);
        providers.portrait=async c=>({text:c.image.equals(raw)?'full frame':'wrong image'});
        const normal=remember(image,{detectedObjects:[]},1);
        await ok('verify/'+normal+'/start',{image},'');
        const result=await until(normal);
        assert.equal(result.rows.length,1);
        assert.equal(result.rows[0].text,'full frame');
      } finally {Object.assign(providers,saved);}
    });
    await t.test(
      'disabled DB and aborted network do not affect summary',
      async () => {
        await ok('flags', { database: false, external: false });
        const i = remember(image, { detectedObjects: [] }, 22);
        await ok('verify/' + i + '/start', { image }, '');
        const guest=await until(i);
        assert.deepEqual(guest.rows.map(r=>r.source),['portrait']);
        assert.equal(guest.rows[0].done,true);
        await ok('flags', { database: true });
      },
    );
    await t.test(
      'profile deletion cascades to photos, history, verification and detections',
      async () => {
        await ok('profiles/' + profile, null, adminToken, 'DELETE');
        assert.equal(
          (
            await sql('SELECT id FROM argus_lab.photos WHERE profile=$1', [
              profile,
            ])
          ).length,
          0,
        );
        assert.equal(
          (
            await sql('SELECT * FROM argus_lab.detections WHERE analysis=$1', [
              id,
            ])
          ).length,
          0,
        );
      },
    );
    await t.test('reversible migration', async () => {
      await migrate('down');
      await migrate('resume');
      assert.equal((await ok('me', null, token)).role, 'operator');
    });
    await t.test('database backup', async () => {
      assert((await ok('backup', {})).id);
    });
    await t.test('durable after restart', async () => {
      await closeDb();
      const { PGlite } = await import('@electric-sql/pglite');
      const db = new PGlite('.runtime-test/pg');
      try {
        assert(
          (await db.query('SELECT id FROM argus_lab.users')).rows.length > 0,
        );
      } finally {
        await db.close();
      }
    });
  } finally {
    server.close();
    if (!local.closed) await closeDb();
  }
});
