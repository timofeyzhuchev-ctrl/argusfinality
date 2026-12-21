import { randomUUID } from 'node:crypto';
import { sql, transaction, flags, hash } from './db';
import { database } from './sources/database';
import { library } from './sources/library';
import { archive } from './sources/archive';
import { aws } from './sources/aws';
import { celebrity } from './sources/celebrity';
import { wikidata } from './sources/wikidata';
import { commons } from './sources/commons';
import { type Source, skip, noConsent, offline } from './sources/types';
export const providers: Record<string, Source> = {
  database,
  archive,
  library,
  aws,
  celebrity,
  wikidata,
  commons,
};
const internal = ['database', 'archive', 'library'];
const cloud = ['aws', 'celebrity'];
export type Job = {
  id: string;
  digest: string;
  expires: number;
  primary: any;
  rows: any[];
  controller: AbortController;
  start: number;
  end?: number;
  profile?: string;
  owner?: string;
};
export const jobs = new Map<string, Job>();
export function forget(id: string) {
  jobs.get(id)?.controller.abort();
  jobs.delete(id);
}
setInterval(() => {
  for (const [id, j] of jobs) if (j.expires < Date.now()) forget(id);
}, 30000).unref();
export function remember(image: string, r: any, ms: number) {
  const id = randomUUID();
  const primary = {
    id,
    ms,
    age: r.personDetected === false ? null : r.ageEstimation?.ageRangeString,
    faces: r.detectedObjects?.filter((x: any) => x.category === 'face').length,
    smoking:
      r.personDetected === false
        ? 'unknown'
        : r.isSmokingOrVaping
          ? 'yes'
          : 'no',
    device: r.deviceLabelRu,
    objects: r.detectedObjects || [],
  };
  if (jobs.size >= 100) forget(jobs.keys().next().value!);
  jobs.set(id, {
    id,
    digest: hash(image),
    primary,
    rows: [],
    start: 0,
    expires: Date.now() + 900000,
    controller: new AbortController(),
  });
  return id;
}
export async function allowed(id: string, scope: string) {
  return !!(
    await sql(
      "SELECT 1 FROM argus_lab.consents c JOIN argus_lab.profiles p ON c.profile=p.id WHERE c.profile=$1 AND c.scope=$2 AND (p.confirmed OR c.scope='store')",
      [id, scope],
    )
  ).length;
}
export function snapshot(j: Job) {
  return {
    id: j.id,
    rows: j.rows,
    done: !!j.end,
    ms: j.start ? (j.end || Date.now()) - j.start : 0,
  };
}
export function stop(j: Job) {
  j.controller.abort();
  j.end ??= Date.now();
  for (const row of j.rows)
    if (!row.done)
      Object.assign(row, {
        done: true,
        status: 'Проверка пропущена',
        text: 'Остановлено',
        ms: Date.now() - j.start,
      });
}
const fallback = () =>
  Object.keys(providers).map((id) => ({
    id,
    enabled: internal.includes(id),
    timeout_ms: 15000,
  }));
async function config() {
  if (!flags.database) return fallback();
  return sql('SELECT * FROM argus_lab.data_sources ORDER BY priority,id').catch(
    () => fallback(),
  );
}
export async function run(j: Job, input: any, owner?: string) {
  const now = Date.now(),
    ctl = new AbortController();
  j.controller.abort();
  j.controller = ctl;
  j.start = now;
  j.end = undefined;
  j.owner = owner;
  const profile =
    owner &&
    input.store === true &&
    typeof input.profile === 'string' &&
    /^[a-f0-9-]{36}$/.test(input.profile)
      ? input.profile
      : undefined;
  if (j.profile && j.profile !== profile) throw Error('profile');
  j.profile = profile;
  const sources = await config();
  if (ctl.signal.aborted) return;
  const ids = Array.isArray(input.retry) ? input.retry : undefined;
  const rows = sources.map(
    (s) =>
      (ids && !ids.includes(s.id) && j.rows.find((r) => r.source === s.id)) || {
        id: randomUUID(),
        source: s.id,
        status: 'Ожидание',
        done: false,
      },
  );
  j.rows = rows;
  let stored = false;
  if (flags.database && profile) {
    try {
      if (await allowed(profile, 'history')) {
        await transaction(async (q) => {
          const a = await q(
            'INSERT INTO argus_lab.analysis_history(id,profile,result) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id',
            [j.id, profile, JSON.stringify(j.primary)],
          );
          if (a.length)
            for (const d of j.primary.objects)
              await q('INSERT INTO argus_lab.detections VALUES($1,$2)', [
                j.id,
                JSON.stringify(d),
              ]);
        });
        stored = true;
      }
    } catch {
      stored = false;
    }
  }
  if (ctl.signal.aborted) return;
  const image = Buffer.from(String(input.image).split(',')[1] || '', 'base64');
  async function execute(s: any, row: any, signal: AbortSignal) {
    const id = s.id;
    if (!s.enabled || (!flags.external && !internal.includes(id)))
      return offline();
    if (internal.includes(id) || id === 'aws') {
      if (!flags.database) return offline();
      if (!owner)
        return skip('Войдите для проверки профиля', 'Требуется авторизация');
      if (!profile || !input.store) return noConsent();
      if (!stored)
        return skip(
          'Проверьте разрешение на сохранение истории и подключение к базе',
          'Источник недоступен',
        );
      if (id === 'library' && !flags.checks)
        return skip('Проверка фото не выбрана');
    }
    if (cloud.includes(id) && !flags.checks) return noConsent();
    if (id === 'aws' && !(await allowed(profile!, 'comparison')))
      return noConsent();
    if (id === 'celebrity' && !owner)
      return skip('Доступно оператору', 'Требуется авторизация');
    if (id === 'wikidata' && !input.qid)
      return skip('Нет подтверждённого идентификатора');
    if (id === 'commons' && !input.file) return skip('Нет ссылки на файл');
    row.status =
      id === 'library'
        ? 'Анализ фотографии'
        : internal.includes(id)
          ? 'Проверка'
          : 'Подключение';
    if (flags.database)
      await sql(
        'UPDATE argus_lab.data_sources SET requests=requests+1 WHERE id=$1',
        [id],
      ).catch(() => {});
    signal.throwIfAborted();
    return providers[id]({
      signal,
      primary: j.primary,
      image,
      profile,
      qid: input.qid,
      file: input.file,
      demo: id === 'celebrity' && !!owner,
      allowed: (scope) =>
        profile ? allowed(profile, scope) : Promise.resolve(false),
    });
  }
  await Promise.all(
    sources.map(async (s, i) => {
      const r = rows[i];
      if (r.done) return;
      const start = Date.now();
      const signal = AbortSignal.any([
        ctl.signal,
        AbortSignal.timeout(s.timeout_ms),
      ]);
      if (stored)
        await sql(
          "INSERT INTO argus_lab.background_tasks(id,analysis,source,status) VALUES($1,$2,$3,'Обработка')",
          [r.id, j.id, s.id],
        ).catch(() => {});
      try {
        signal.throwIfAborted();
        const v = await Promise.race([
          execute(s, r, signal),
          new Promise<never>((_, reject) =>
            signal.addEventListener('abort', () => reject(Error('timeout')), {
              once: true,
            }),
          ),
        ]);
        if (!signal.aborted)
          Object.assign(r, { status: 'Проверка завершена' }, v);
      } catch (e: any) {
        Object.assign(
          r,
          ctl.signal.aborted
            ? skip('Остановлено')
            : skip(
                e?.message === 'limit'
                  ? 'Достигнут лимит AWS'
                  : signal.aborted
                    ? 'Превышено время ожидания'
                    : 'Нет ответа источника',
                'Ошибка подключения',
              ),
        );
      }
      Object.assign(r, { done: true, ms: Date.now() - start });
      if (flags.database && r.status === 'Ошибка подключения')
        void sql(
          'UPDATE argus_lab.data_sources SET last_error=$2 WHERE id=$1',
          [s.id, r.text],
        ).catch(() => {});
      if (stored)
        await transaction(async (q) => {
          await q(
            'UPDATE argus_lab.background_tasks SET status=$2,elapsed=$3 WHERE id=$1',
            [r.id, r.status, r.ms],
          );
          await q(
            'INSERT INTO argus_lab.verifications(task,details) VALUES($1,$2)',
            [r.id, JSON.stringify(r)],
          );
        }).catch(() => {});
    }),
  );
  if (j.controller === ctl) j.end ??= Date.now();
}
