import express, {
  type Request,
  type Response,
  type NextFunction,
} from 'express';
import { randomUUID, randomBytes } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
import {
  actor,
  adminToken,
  init,
  flags,
  local,
  log,
  sql,
  hash,
  transaction,
  encrypt,
  decrypt,
  runtime,
  closeDb,
} from './db';
import {
  forget,
  jobs,
  remember,
  run,
  snapshot,
  stop,
  providers,
  allowed,
} from './jobs';
import { awsReady } from './sources/aws';
import { pdf } from './report';
import { comprefaceUrl } from './sources/faceSearch';
import { checkSharedDatabase } from '../server/sharedDatabase';
import { extractFaceEmbedding } from '../server/faceEngine';

const uuid = (id: unknown) =>
  typeof id === 'string' &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);
const text = (s: unknown, n = 90) =>
  typeof s === 'string' && s.trim().length <= n ? s.trim() : '';
function bad(res: Response, error = 'Проверьте поля и согласие', status = 400) {
  return res.status(status).json({ error });
}
export async function photo(data: unknown) {
  if (
    typeof data !== 'string' ||
    data.length > 16777216 ||
    !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)
  )
    throw Error('format');
  const s = sharp(Buffer.from(data.split(',')[1], 'base64'), {
    limitInputPixels: 24000000,
    failOn: 'warning',
  });
  const m = await s.metadata();
  if (!['jpeg', 'png', 'webp'].includes(m.format) || Number(m.pages) > 1)
    throw Error('format');
  return s
    .rotate()
    .resize(1280, 1280, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer();
}
const limiter = new Map<string, { n: number; until: number }>();
function limit(req: Request, res: Response, next: NextFunction) {
  res.set('Cache-Control', 'no-store');
  const origin = req.get('origin');
  if (
    origin &&
    origin !== 'http://' + req.get('host') &&
    origin !== 'https://' + req.get('host')
  )
    return bad(res, 'Другой сайт', 403);
  const name = (req.ip || '') + (req.method === 'GET' ? ':read' : ':write');
  const now = Date.now();
  let hit = limiter.get(name);
  if (!hit || hit.until < now) {
    hit = { n: 0, until: now + 60000 };
    limiter.set(name, hit);
  }
  if (++hit.n > (req.method === 'GET' ? 480 : 50))
    return bad(res, 'Слишком много запросов. Повторите через минуту.', 429);
  next();
}
const handle =
  (f: (req: Request, res: Response) => Promise<any>) =>
  (req: Request, res: Response) => {
    void f(req, res).catch(() =>
      bad(res, 'Операция недоступна. Проверьте подключение и разрешения.', 503),
    );
  };
export async function attach(app: express.Express) {
  if (!process.env.ADMIN_API_TOKEN) process.env.ADMIN_API_TOKEN = adminToken;
  let connected = false;
  const checks: Record<string, string> = {};
  function probe(name: string, check: () => Promise<unknown>) {
    checks[name] = 'checking';
    void check().then(
      () => {
        checks[name] = 'ok';
      },
      (e) => {
        checks[name] = 'unavailable';
        console.warn(
          'ARGUS check failed',
          name,
          /^wiki \d{3}$/.test(e?.message) ? e.message : 'unavailable',
        );
      },
    );
  }
  let closed = false,
    attempts = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  async function connect() {
    try {
      await init();
      connected = true;
      console.info('ARGUS verification database ready');
      if (
        !local &&
        process.env.RENDER_SERVICE_ID &&
        process.env.ARGUS_LAB !== '1'
      ) {
        probe('registry', checkSharedDatabase);
        const enabled = await sql(
          'SELECT id FROM argus_lab.data_sources WHERE enabled',
        );
        if (
          flags.checks &&
          process.env.ARGUS_FACE_MATCH_ENABLED === 'true' &&
          enabled.some((s) => s.id === 'portrait')
        )
          probe('portrait', async () => {
            const buffer = await sharp({
              create: {
                width: 160,
                height: 160,
                channels: 3,
                background: '#345678',
              },
            })
              .jpeg()
              .toBuffer();
            if ((await extractFaceEmbedding(buffer)).status !== 'no_face')
              throw Error('OpenCV');
          });
        if (flags.external)
          for (const name of ['commons', 'wikidata']) {
            if (enabled.some((s) => s.id === name))
              probe(name, async () => {
                const result = await providers[name]({
                  image: Buffer.alloc(0),
                  primary: null,
                  allowed: async () => false,
                  qid: 'Q42',
                  file: 'https://commons.wikimedia.org/wiki/File:Example.jpg',
                  signal: AbortSignal.timeout(15000),
                });
                if (!result.details || result.status) throw Error(name);
              });
          }
      }
    } catch (e: any) {
      const code = /^[A-Z0-9_]{4,32}$/.test(e?.code)
        ? e.code
        : /timeout/i.test(e?.message)
          ? 'TIMEOUT'
          : 'UNAVAILABLE';
      console.error('ARGUS verification database offline:', code);
      if (!closed && !local) {
        retry = setTimeout(connect, Math.min(300000, 5000 * 2 ** attempts++));
        retry.unref();
      }
    }
  }
  if (local) await connect();
  else void connect();
  writeFileSync(runtime + '/server.pid', String(process.pid));
  const r = express.Router();
  app.use(['/api/lab', '/api/analyze'], limit);
  app.post('/api/analyze', express.json({ limit: '17mb' }), handleImage);
  function handleImage(req: Request, res: Response, next: NextFunction) {
    const image = req.body?.image;
    if (!flags.checks) return next();
    void photo(image).then(
      () => next(),
      () => bad(res, 'Нужен корректный файл JPG, PNG или WebP до 12 МБ'),
    );
  }
  app.use('/api/lab', express.json({ limit: '17mb' }), r);
  r.get('/config', (_req, res) => {
    res.json({
      flags,
      connected,
      embedded: !!local,
      paid: awsReady(),
      automatic: true,
      startup: checks,
    });
  });
  r.post(
    '/verify/:id/:action',
    handle(async (req, res) => {
      const id = String(req.params.id),
        j = jobs.get(id);
      if (!j)
        return bad(res, 'Проверка истекла. Запустите анализ заново.', 404);
      const user = req.get('authorization') ? await actor(req) : null;
      if (j.owner && j.owner !== user?.id)
        return bad(res, 'Нужен исходный оператор', 403);
      if (req.params.action === 'forget') {
        forget(id);
        return res.json({ ok: true });
      }
      if (req.params.action === 'cancel') {
        stop(j);
        return res.json(snapshot(j));
      }
      if (req.params.action === 'start') {
        if (!flags.background || !flags.ui)
          return bad(res, 'Фоновые проверки отключены');
        if (j.start && !j.end) return bad(res, 'Проверка уже запущена', 409);
        if (j.profile && req.body.profile !== j.profile)
          return bad(res, 'Для другого профиля нужен новый анализ');
        if (hash(String(req.body.image)) !== j.digest)
          return bad(res, 'Снимок изменён');
        void run(j, req.body, user?.id).catch(() => stop(j));
      }
      return res.json(snapshot(j));
    }),
  );
  r.get(
    '/report/:id',
    handle(async (req, res) => {
      const j = jobs.get(String(req.params.id));
      if (!j?.end) return bad(res, 'Нет готового отчёта', 404);
      if (j.owner && j.owner !== (await actor(req))?.id)
        return bad(res, 'Требуется авторизация', 403);
      pdf(res, j);
    }),
  );
  r.get(
    '/verify/:id',
    handle(async (req, res) => {
      const j = jobs.get(String(req.params.id));
      if (!j) return bad(res, 'Проверка истекла', 404);
      if (j.owner && j.owner !== (await actor(req))?.id)
        return bad(res, 'Требуется авторизация', 403);
      return res.json(snapshot(j));
    }),
  );
  r.use((req, res, next) => {
    void actor(req)
      .then((u) => {
        if (!u)
          return bad(
            res,
            'Для входа нужен ключ оператора или администратора',
            401,
          );
        if (
          u.role !== 'admin' &&
          !(req.method === 'GET' && ['/me', '/profiles'].includes(req.path))
        )
          return bad(res, 'Только администратор', 403);
        res.locals.user = u;
        if (
          !flags.database &&
          !['/me', '/flags', '/overview'].includes(req.path)
        )
          return bad(res, 'База отключена', 503);
        if (req.method !== 'GET')
          res.once('finish', () => {
            void log(
              u.id,
              req.method + ' ' + req.path.split('/')[1] + ' ' + res.statusCode,
            ).catch(() => {});
          });
        next();
      })
      .catch(() => bad(res, 'База недоступна', 503));
  });
  r.get('/me', (req, res) => {
    res.json(res.locals.user);
  });
  r.post(
    '/flags',
    handle(async (req, res) => {
      const next = { ...flags };
      for (const k of Object.keys(flags))
        if (typeof req.body[k] === 'boolean') next[k] = req.body[k];
      await sql(
        "INSERT INTO argus_lab.settings VALUES('flags',$1) ON CONFLICT(id) DO UPDATE SET value=excluded.value",
        [JSON.stringify(next)],
      );
      Object.assign(flags, next);
      for (const j of jobs.values()) if (!j.end && j.start) stop(j);
      res.json(flags);
    }),
  );
  r.get(
    '/profiles',
    handle(async (req, res) => {
      const offset =
        Math.min(100000, Math.max(0, Number(req.query.page) || 0)) * 10;
      const by =
        req.query.sort === 'name'
          ? 'last_name,first_name,id'
          : 'created_at DESC,id';
      const filter =
        req.query.state === 'confirmed' || res.locals.user.role !== 'admin'
          ? ' AND confirmed'
          : req.query.state === 'pending'
            ? ' AND NOT confirmed'
            : '';
      const rows = await sql(
        "SELECT *,count(*) OVER() AS total,ARRAY(SELECT scope FROM argus_lab.consents WHERE profile=p.id) AS scopes FROM argus_lab.profiles p WHERE concat_ws(' ', first_name,last_name) ILIKE $1" +
          filter +
          ' ORDER BY ' +
          by +
          ' LIMIT 10 OFFSET $2',
        ['%' + text(req.query.q) + '%', offset],
      );
      res.json(rows);
    }),
  );
  r.post(
    '/profiles',
    handle(async (req, res) => {
      const b = req.body,
        id = b.id || randomUUID(),
        first = text(b.first_name),
        last = text(b.last_name),
        ref = text(b.reference, 150);
      if (!uuid(id) || !first || !last || !ref || b.store !== true)
        return bad(res);
      await transaction(async (q) => {
        await q(
          'INSERT INTO argus_lab.profiles(id,first_name,last_name,confirmed) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET first_name=$2,last_name=$3,confirmed=$4,updated_at=now()',
          [id, first, last, b.confirmed === true],
        );
        await q('DELETE FROM argus_lab.consents WHERE profile=$1', [id]);
        for (const scope of ['store', 'history', 'comparison', 'aws'])
          if (b[scope] === true)
            await q(
              'INSERT INTO argus_lab.consents(id,profile,scope,reference) VALUES($1,$2,$3,$4)',
              [randomUUID(), id, scope, ref],
            );
      });
      for (const j of jobs.values()) if (j.profile === id) forget(j.id);
      res.json({ id });
    }),
  );
  r.post(
    '/photos',
    handle(async (req, res) => {
      const id = randomUUID(),
        profile = req.body.profile;
      if (
        !uuid(profile) ||
        !(await allowed(profile, 'store')) ||
        req.body.permitted !== true
      )
        return bad(res);
      const b = await photo(req.body.image).catch(() => null);
      if (!b) return bad(res, 'Нужен JPEG, PNG или WebP');
      await sql(
        'INSERT INTO argus_lab.photos(id,profile,content) VALUES ($1,$2,$3)',
        [id, profile, encrypt(b)],
      );
      res.json({ id });
    }),
  );
  r.get(
    '/photo/:id',
    handle(async (req, res) => {
      const [p] = await sql(
        'SELECT content FROM argus_lab.photos WHERE id=$1',
        [req.params.id],
      );
      if (!p) return bad(res, 'Фото не найдено', 404);
      res.json({
        image:
          'data:image/jpeg;base64,' + decrypt(p.content).toString('base64'),
      });
    }),
  );
  r.post(
    '/users',
    handle(async (req, res) => {
      const token = randomBytes(32).toString('hex'),
        name = text(req.body.label);
      if (!name) return bad(res);
      await sql(
        "INSERT INTO argus_lab.users(id,label,role,token_hash) VALUES($1,$2,'operator',$3)",
        [randomUUID(), name, hash(token)],
      );
      res.json({ token });
    }),
  );
  r.delete(
    '/:table/:id',
    handle(async (req, res) => {
      const name = String(req.params.table),
        id = String(req.params.id);
      if (
        !['profiles', 'photos', 'analysis_history', 'users'].includes(name) ||
        !uuid(id)
      )
        return bad(res);
      await sql('DELETE FROM argus_lab.' + name + ' WHERE id=$1', [id]);
      for (const j of jobs.values())
        if (j.profile === id || j.id === id || j.owner === id) forget(j.id);
      res.json({ ok: true });
    }),
  );
  r.post(
    '/sources/:name',
    handle(async (req, res) => {
      const name = String(req.params.name),
        { enabled, priority, timeout_ms } = req.body;
      if (
        !Object.hasOwn(providers, name) ||
        typeof enabled !== 'boolean' ||
        !Number.isInteger(priority) ||
        priority < 1 ||
        priority > 100 ||
        !Number.isInteger(timeout_ms) ||
        timeout_ms < 1000 ||
        timeout_ms > 90000
      )
        return bad(res);
      await sql(
        'UPDATE argus_lab.data_sources SET enabled=$2, priority=$3,timeout_ms=$4 WHERE id=$1',
        [name, enabled, priority, timeout_ms],
      );
      res.json({ ok: true });
    }),
  );
  r.post(
    '/probe/:name',
    handle(async (req, res) => {
      const name = String(req.params.name);
      if (!Object.hasOwn(providers, name)) return bad(res);
      let message = '';
      if (name === 'compreface')
        message = comprefaceUrl()
          ? 'Указаны сервер и ключ. Фото не отправлялось.'
          : 'Укажите COMPREFACE_URL и COMPREFACE_API_KEY';
      else if (name === 'portrait')
        message =
          checks.portrait === 'ok'
            ? 'OpenCV готов'
            : 'Проверьте установку OpenCV и моделей';
      else if (['aws', 'celebrity', 'collection'].includes(name))
        message = awsReady()
          ? 'Ключи указаны. Платная проверка не выполнялась.'
          : 'Нет ключей или разрешения на расходы';
      else if (['commons', 'wikidata'].includes(name)) {
        if (!flags.external) return bad(res, 'Внешние API отключены');
        const response = await providers[name]({
          image: Buffer.alloc(0),
          primary: null,
          allowed: async () => false,
          qid: 'Q42',
          file: 'https://commons.wikimedia.org/wiki/File:Example.jpg',
          signal: AbortSignal.timeout(9000),
        });
        message = response.text;
      } else {
        await sql('SELECT 1');
        message = 'База отвечает';
      }
      await sql(
        'UPDATE argus_lab.data_sources SET checked_at=now() WHERE id=$1',
        [name],
      );
      res.json({ message });
    }),
  );
  r.get(
    '/overview',
    handle(async (req, res) => {
      const result: any = {
        flags,
        embedded: !!local,
        paid: awsReady(),
        cap: Number(process.env.ARGUS_AWS_LIMIT) || 0,
      };
      if (flags.database) {
        const tables: Record<string, string> = {
          users: 'id,label,role,active,created_at',
          photos: 'id,profile,created_at',
          analysis_history: '*',
          system_logs: '*',
          background_tasks: '*',
          backups: '*',
          verifications: '*',
        };
        for (const [table, cols] of Object.entries(tables))
          result[table] = await sql(
            'SELECT ' +
              cols +
              ' FROM argus_lab.' +
              table +
              ' ORDER BY created_at DESC LIMIT 50',
          );
        result.data_sources = await sql(
          'SELECT * FROM argus_lab.data_sources ORDER BY priority',
        );
        result.stats = (
          await sql(
            "SELECT (SELECT count(*) FROM argus_lab.profiles) AS profiles,(SELECT count(*) FROM argus_lab.photos) AS photos,(SELECT count(*) FROM argus_lab.analysis_history) AS runs,(SELECT count(*) FROM argus_lab.background_tasks) AS tasks,(SELECT value FROM argus_lab.settings WHERE id='aws_calls') AS aws",
          )
        )[0];
      }
      res.json(result);
    }),
  );
  r.post(
    '/backup',
    handle(async (req, res) => {
      if (!local) return bad(res, 'Используйте pg_dump для внешней БД');
      const blob = await local.dumpDataDir('gzip');
      const id = randomUUID();
      mkdirSync(runtime + '/snapshots', { recursive: true });
      writeFileSync(
        runtime + '/snapshots/' + id + '.tgz',
        Buffer.from(await blob.arrayBuffer()),
        { flag: 'wx', mode: 0o600 },
      );
      await sql('INSERT INTO argus_lab.backups(id,size) VALUES($1,$2)', [
        id,
        blob.size,
      ]);
      res.json({ id });
    }),
  );
  app.post('/api/analyze', (req, res, next) => {
    const started = Date.now(),
      json = res.json.bind(res);
    res.json = (value: any) => {
      if (
        flags.ui &&
        res.statusCode === 200 &&
        value?.ageEstimation &&
        typeof req.body.image === 'string'
      ) {
        const ms = Date.now() - started;
        return json({
          ...value,
          lab: { id: remember(req.body.image, value, ms), ms },
        });
      }
      return json(value);
    };
    next();
  });
  return () => {
    closed = true;
    clearTimeout(retry);
    return closeDb();
  };
}
