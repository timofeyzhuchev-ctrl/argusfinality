import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import {
  randomUUID,
  randomBytes,
  createHash,
  timingSafeEqual,
  createCipheriv,
  createDecipheriv,
} from 'node:crypto';
import type { Request } from 'express';

export const runtime =
  process.env.NODE_ENV === 'test' ? '.runtime-test' : '.runtime';
mkdirSync(runtime, { recursive: true, mode: 0o700 });
export const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export function equal(a: string, b: string) {
  return Boolean(
    a && b && timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b))),
  );
}
function localKey(file: string) {
  try {
    return readFileSync(runtime + '/' + file, 'utf8').trim();
  } catch (e: any) {
    if (e.code !== 'ENOENT') throw e;
    const key = randomBytes(32).toString('hex');
    writeFileSync(runtime + '/' + file, key, { flag: 'wx', mode: 0o600 });
    return key;
  }
}
const key = Buffer.from(
  hash(process.env.ARGUS_PHOTO_KEY || localKey('photo.key')),
  'hex',
);
export const adminToken = process.env.ADMIN_API_TOKEN || localKey('admin.key');
export function encrypt(data: Buffer) {
  const iv = randomBytes(12),
    c = createCipheriv('aes-256-gcm', key, iv);
  const out = Buffer.concat([c.update(data), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), out]).toString('base64');
}
export function decrypt(s: string) {
  const buf = Buffer.from(s, 'base64'),
    d = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]);
}
const url = process.env.ARGUS_DATABASE_URL;
export const local = url ? undefined : new PGlite(runtime + '/pg');
const pool = url
  ? new pg.Pool({
      connectionString: url,
      max: 5,
      connectionTimeoutMillis: 10000,
      statement_timeout: 8000,
    })
  : undefined;
pool?.on('error', () => console.error('PostgreSQL connection failed'));
export async function sql(statement: string, args: any[] = []): Promise<any[]> {
  return (
    local
      ? await local.query(statement, args)
      : await pool!.query(statement, args)
  ).rows;
}
export async function transaction(fn: (q: typeof sql) => Promise<void>) {
  if (local) {
    await local.transaction(async (tx) =>
      fn(async (s, p = []) => (await tx.query(s, p)).rows),
    );
    return;
  }
  const c = await pool!.connect();
  try {
    await c.query('BEGIN');
    await fn(async (s, p = []) => (await c.query(s, p)).rows);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
export const flags: Record<string, boolean> = {
  database: true,
  external: false,
  checks: true,
  background: true,
  ui: true,
};
export async function migrate(mode = 'up') {
  if (!['up', 'down', 'resume'].includes(mode)) throw Error('migration');
  if (
    mode === 'up' &&
    (await sql("SELECT 1 FROM pg_namespace WHERE nspname='argus_lab_paused'"))
      .length
  )
    throw Error('Use resume');
  const s = readFileSync('migrations/' + mode + '.sql', 'utf8');
  if (local) await local.exec('BEGIN;' + s + 'COMMIT;');
  else {
    const c = await pool!.connect();
    try {
      await c.query('BEGIN');
      await c.query(s);
      await c.query('COMMIT');
    } catch (error) {
      await c.query('ROLLBACK');
      throw error;
    } finally {
      c.release();
    }
  }
}
export async function init() {
  await migrate();
  if (
    !local &&
    process.env.RENDER_SERVICE_ID &&
    process.env.ARGUS_LAB !== '1'
  ) {
    await transaction(async (q) => {
      const first = await q(
        "INSERT INTO argus_lab.settings VALUES('public_sources_v1','true') ON CONFLICT DO NOTHING RETURNING id",
      );
      if (first.length) {
        await q(
          "INSERT INTO argus_lab.settings VALUES('flags',$1) ON CONFLICT DO NOTHING",
          [JSON.stringify({ ...flags, external: true })],
        );
        await q(
          "UPDATE argus_lab.data_sources SET enabled=true WHERE id IN ('commons','wikidata')",
        );
      }
    });
  }
  await sql(
    "UPDATE argus_lab.background_tasks SET status='Прервано перезапуском' WHERE status IN ('Ожидание','Обработка','Проверка','Анализ фотографии','Подключение')",
  );
  const saved = (
    await sql("SELECT value FROM argus_lab.settings WHERE id='flags'")
  )[0]?.value;
  for (const id of Object.keys(flags)) {
    const env = process.env['ARGUS_' + id.toUpperCase()];
    flags[id] = env === undefined ? (saved?.[id] ?? flags[id]) : env === '1';
  }
}
export const closeDb = () => (local ? local.close() : pool!.end());
export async function actor(req: Request) {
  const token = req.get('authorization')?.replace(/^Bearer /i, '') || '';
  if (token.length < 32) return null;
  if (equal(token, adminToken)) return { role: 'admin', id: 'root' };
  return (
    await sql(
      'SELECT role,id FROM argus_lab.users WHERE active AND token_hash=$1',
      [hash(token)],
    )
  )[0];
}
export const log = (who: string, event: string) =>
  sql('INSERT INTO argus_lab.system_logs VALUES($1,$2,$3,now())', [
    randomUUID(),
    who,
    event,
  ]);
