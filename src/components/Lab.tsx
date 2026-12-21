import React, { useEffect, useRef, useState } from 'react';
import {
  Database,
  History,
  Images,
  ScanFace,
  Star,
  Globe,
  Image,
  ShieldCheck,
  X,
  RefreshCw,
  FileDown,
  CheckCircle2,
} from 'lucide-react';
import './Lab.css';
export const names: Record<string, string> = {
  portrait: 'OpenCV · анализ лица',
  compreface: 'CompreFace',
  collection: 'AWS · поиск в коллекции',
  database: 'ARGUS Database',
  archive: 'ARGUS Archive',
  library: 'Photo Library',
  aws: 'AWS Rekognition',
  celebrity: 'AWS Celebrities',
  wikidata: 'Wikidata',
  commons: 'Wikimedia Commons',
};
const icons: Record<string, any> = {
  portrait: ScanFace,
  compreface: ScanFace,
  collection: Database,
  database: Database,
  archive: History,
  library: Images,
  aws: ScanFace,
  celebrity: Star,
  wikidata: Globe,
  commons: Image,
};
const labels: Record<string, string> = {
  database: 'Новая база',
  external: 'Внешние API',
  checks: 'Проверки фотографий',
  background: 'Фоновые задачи',
  ui: 'Новый интерфейс',
};
function InfoRows({ value }: { value: any }) {
  if (value == null) return null;
  if (typeof value !== 'object') {
    const text = String(value);
    if (/^https:\/\//.test(text))
      return (
        <a
          href={text}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          {text}
        </a>
      );
    return <span>{text}</span>;
  }
  if (Array.isArray(value))
    return (
      <ol>
        {value.map((item, index) => (
          <li key={index}>
            <InfoRows value={item} />
          </li>
        ))}
      </ol>
    );
  return (
    <dl>
      {Object.entries(value).map(([field, item]) => (
        <div key={field}>
          <dt>{field}</dt>
          <dd>
            <InfoRows value={item} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
export async function api(
  path: string,
  token = '',
  data?: any,
  method?: string,
) {
  const res = await fetch('/api/lab/' + path, {
    method: method || (data ? 'POST' : 'GET'),
    headers: {
      ...(token ? { authorization: 'Bearer ' + token } : {}),
      ...(data ? { 'Content-Type': 'application/json' } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
    cache: 'no-store',
  });
  if (res.ok && path.startsWith('report/')) return res.blob();
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Error(json.error || 'Нет ответа сервера');
  return json;
}
export function Verification({
  lab,
  image,
  token,
  options,
  repeat,
  reset,
  clear,
  elapsed,
}: any) {
  const [job, setJob] = useState<any>(),
    [error, err] = useState(''),
    [busy, setBusy] = useState(false);
  const serial = useRef(0),
    timer = useRef(0);
  async function poll(
    action = '',
    retry?: string[],
    version = ++serial.current,
  ) {
    window.clearTimeout(timer.current);
    setBusy(true);
    err('');
    try {
      const j = await api(
        'verify/' + lab.id + action,
        token,
        action
          ? {
              ...options,
              image: action === '/start' ? image : undefined,
              retry,
            }
          : undefined,
      );
      if (version !== serial.current) return;
      setJob(j);
      if (!j.done)
        timer.current = window.setTimeout(
          () => poll('', undefined, version),
          550,
        );
      else setBusy(false);
    } catch (e: any) {
      if (version === serial.current) {
        err(e.message);
        setBusy(false);
      }
    }
  }
  useEffect(() => {
    let b = 0;
    const a = requestAnimationFrame(() => {
      b = requestAnimationFrame(() => void poll('/start'));
    });
    return () => {
      cancelAnimationFrame(a);
      cancelAnimationFrame(b);
      serial.current++;
      clearTimeout(timer.current);
      void api('verify/' + lab.id + '/forget', token, {}).catch(() => {});
    };
  }, [lab.id]);
  const rows: any[] = job?.rows || [],
    done = rows.filter((v) => v.done).length,
    good = rows.filter((v) => v.status === 'Проверка завершена').length;
  const failed = rows.filter((v) =>
    ['Источник недоступен', 'Ошибка подключения'].includes(v.status),
  );
  async function pdf() {
    try {
      const b = await api('report/' + lab.id, token);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = 'ARGUS-' + lab.id + '.pdf';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch (e: any) {
      err(e.message);
    }
  }
  return (
    <section className="lab pane verification" data-testid="verification">
      <div className="line">
        <h2>Дополнительная проверка</h2>
        <span>
          {rows.length
            ? done + ' из ' + rows.length
            : job?.done
              ? 'Нет проверок'
              : 'Запуск…'}
        </span>
      </div>
      {rows.length > 0 && <progress max={rows.length} value={done} />}
      {job?.done && !rows.length && (
        <p>Нет доступных источников для этого снимка.</p>
      )}
      {rows.map((v) => {
        const Icon = icons[v.source] || Database;
        return (
          <details key={v.source} open={v.done && !token}>
            <summary>
              <Icon size={16} />
              <b>{names[v.source]}</b>
              <span data-ok={v.status === 'Проверка завершена'}>
                {v.status}
              </span>
            </summary>
            <p>
              {v.text} {v.done && ' · ' + v.ms + ' мс'}
            </p>
            {v.details && <InfoRows value={v.details} />}
            <button disabled={busy} onClick={() => poll('/start', [v.source])}>
              <RefreshCw size={14} />
              Повторить
            </button>
          </details>
        );
      })}
      {job?.done && (
        <div aria-live="polite">
          <h3>Итоговый отчёт</h3>
          <p>
            Завершено {good} · Пропущено {done - good - failed.length} · Ошибок{' '}
            {failed.length}
          </p>
          <p>
            До первого результата {elapsed} мс · Сервер {lab.ms} мс ·
            Дополнительно {job.ms} мс · Сумма этапов {elapsed + job.ms} мс
          </p>
          <p>
            Вывод по одному кадру не доказывает нарушение. Возраст
            приблизительный.
          </p>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        {busy && (
          <button onClick={() => poll('/cancel')}>Остановить проверку</button>
        )}
        {error && <button onClick={() => poll()}>Обновить статус</button>}
        {job?.done && (
          <button className="accent" onClick={pdf}>
            <FileDown size={16} />
            Скачать PDF
          </button>
        )}
        {failed.length > 0 && (
          <button
            disabled={busy}
            onClick={() =>
              poll(
                '/start',
                failed.map((v) => v.source),
              )
            }
          >
            Повторить ошибки
          </button>
        )}
        {options.profile && (
          <button disabled={busy} onClick={() => poll('/start', ['library'])}>
            Проверить фото профиля
          </button>
        )}
        <button onClick={repeat}>Повторить анализ</button>
        <button onClick={clear}>Очистить результаты</button>
        <button onClick={reset}>Удалить фото</button>
      </div>
    </section>
  );
}
const tabs: Record<string, string> = {
  stats: 'Главная',
  profiles: 'Профили',
  photos: 'Фотографии',
  analysis_history: 'История',
  users: 'Пользователи',
  data_sources: 'Источники и API',
  background_tasks: 'Задачи',
  verifications: 'Результаты',
  system_logs: 'Журнал',
  backups: 'Резервные копии',
  flags: 'Управление версиями',
};
const readImage = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
export function LabAdmin({
  token,
  setToken,
  options,
  setOptions,
  close,
  legacy,
  load,
}: any) {
  const ref = useRef<HTMLDialogElement>(null);
  const [key, setKey] = useState(''),
    [role, setRole] = useState(''),
    [tab, tabTo] = useState('stats'),
    [data, set] = useState<any>({}),
    [items, list] = useState<any[]>([]),
    [error, err] = useState(''),
    [message, say] = useState(''),
    [draft, edit] = useState<any>({}),
    [page, pg] = useState(0),
    [filter, search] = useState({ q: '', sort: 'date', state: '' }),
    [pic, view] = useState(''),
    [selected, pick] = useState(''),
    [history, choose] = useState<string[]>([]);
  const query = new URLSearchParams({
    ...filter,
    page: String(page),
  }).toString();
  const request = (p: string, b?: any, m?: string) => api(p, token, b, m);
  async function safe(f: () => Promise<any>) {
    err('');
    say('');
    try {
      await f();
    } catch (e: any) {
      err(e.message || 'Ошибка подключения');
    }
  }
  async function refresh() {
    if (role === 'admin') {
      const d = await request('overview');
      set(d);
      if (!d.flags.database) {
        list([]);
        return;
      }
    }
    list(await request('profiles?' + query));
  }
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  useEffect(() => {
    if (token)
      void safe(async () => {
        const u = await api('me', token);
        setRole(u.role);
        tabTo(u.role === 'operator' ? 'profiles' : 'stats');
      });
  }, [token]);
  useEffect(() => {
    if (role) void safe(refresh);
  }, [role, page, tab]);
  function mutate(p: string, b?: any, m?: string) {
    return safe(async () => {
      const result = await request(p, b, m);
      say(result.message || result.token || 'Сохранено');
      await refresh();
    });
  }
  function remove(table: string, id: string) {
    if (confirm('Удалить запись и её зависимые данные?'))
      void mutate(table + '/' + id, undefined, 'DELETE');
  }
  const attach = (id: string) => {
    setOptions({ ...options, profile: id, store: true });
    close();
  };
  return (
    <dialog ref={ref} className="lab console" onCancel={close}>
      <div className="line">
        <h2>
          <ShieldCheck size={23} /> Управление базой
        </h2>
        <button aria-label="Закрыть" onClick={close}>
          <X size={18} />
        </button>
      </div>
      <div className="actions">
        <button onClick={legacy}>Заявки и прежняя база</button>
        {role && (
          <>
            <button onClick={() => safe(refresh)}>Обновить</button>
            <button
              onClick={() => {
                setToken('');
                setOptions({});
                close();
              }}
            >
              Выйти
            </button>
          </>
        )}
      </div>
      {!role ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void safe(async () => {
              await api('me', key);
              setToken(key);
              setKey('');
            });
          }}
        >
          <h3>Вход в тестовую базу</h3>
          <p>
            Используйте личный ключ оператора или администратора. Ключ остаётся
            в памяти вкладки.
          </p>
          <input
            required
            type="password"
            placeholder="Ключ доступа"
            autoComplete="off"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <button className="accent">Войти</button>
        </form>
      ) : (
        <>
          <nav>
            {Object.entries(tabs)
              .filter(([id]) => role === 'admin' || id === 'profiles')
              .map(([id, label]) => (
                <button
                  key={id}
                  aria-pressed={tab === id}
                  onClick={() => {
                    tabTo(id);
                    view('');
                    say('');
                  }}
                >
                  {label}
                </button>
              ))}
          </nav>
          {tab === 'stats' && (
            <>
              <h3>Статистика</h3>
              <div className="stats">
                {['Профилей', 'Фото', 'Анализов', 'Задач'].map((s, i) => (
                  <div key={s}>
                    {s}
                    <strong>
                      {data.stats?.[
                        ['profiles', 'photos', 'runs', 'tasks'][i]
                      ] ?? '—'}
                    </strong>
                  </div>
                ))}
              </div>
              <p>
                {data.embedded
                  ? 'PostgreSQL · локальная база PGlite'
                  : 'PostgreSQL · сервер'}{' '}
                · Штатный анализ ARGUS
              </p>
              <p>
                Настройки нейросети сохранены. Для сравнения выберите профиль с
                разрешением владельца.
              </p>
            </>
          )}
          {tab === 'flags' && (
            <>
              <h3>Возможности тестовой версии</h3>
              {Object.entries(labels).map(([id, name]) => (
                <label key={id}>
                  <input
                    type="checkbox"
                    checked={!!data.flags?.[id]}
                    onChange={(e) =>
                      mutate('flags', { [id]: e.target.checked })
                    }
                  />
                  {name}
                </label>
              ))}
              <p>
                Обновите страницу для применения интерфейса. Для возврата к
                настройкам откройте /#lab.
              </p>
              <button
                onClick={() =>
                  mutate(
                    'flags',
                    Object.fromEntries(
                      Object.keys(labels).map((k) => [k, false]),
                    ),
                  )
                }
              >
                Отключить новые функции
              </button>
            </>
          )}
          {tab === 'profiles' && (
            <>
              <form
                className="actions"
                onSubmit={(e) => {
                  e.preventDefault();
                  pg(0);
                  void safe(async () =>
                    list(
                      await request('profiles?' + new URLSearchParams(filter)),
                    ),
                  );
                }}
              >
                <input
                  placeholder="Имя или фамилия"
                  value={filter.q}
                  onChange={(e) => search({ ...filter, q: e.target.value })}
                />
                <select
                  onChange={(e) => search({ ...filter, state: e.target.value })}
                >
                  <option value="">Все</option>
                  <option value="confirmed">Подтверждённые</option>
                  <option value="pending">Ожидают</option>
                </select>
                <select
                  onChange={(e) => search({ ...filter, sort: e.target.value })}
                >
                  <option value="date">По дате</option>
                  <option value="name">По фамилии</option>
                </select>
                <button>Найти</button>
              </form>
              {items.map((p) => (
                <article key={p.id}>
                  <b>
                    {p.first_name} {p.last_name}
                  </b>{' '}
                  · {p.confirmed ? 'Подтверждён' : 'Ожидает'}
                  <p>
                    {new Date(p.created_at).toLocaleString('ru-RU')} ·{' '}
                    {p.scopes.join(', ')}
                  </p>
                  <div className="actions">
                    <button
                      disabled={!p.confirmed || !p.scopes.includes('history')}
                      onClick={() => attach(p.id)}
                    >
                      Выбрать для проверки
                    </button>
                    {role === 'admin' && (
                      <>
                        <button
                          onClick={() =>
                            edit({
                              ...p,
                              ...Object.fromEntries(
                                p.scopes.map((k: string) => [k, true]),
                              ),
                            })
                          }
                        >
                          Изменить
                        </button>
                        <button
                          onClick={() => {
                            pick(p.id);
                            tabTo('photos');
                          }}
                        >
                          Фото
                        </button>
                        <button onClick={() => remove('profiles', p.id)}>
                          Удалить
                        </button>
                      </>
                    )}
                  </div>
                </article>
              ))}
              {!items.length && <p>Профилей по этому запросу нет.</p>}
              <div className="actions">
                <button disabled={page === 0} onClick={() => pg(page - 1)}>
                  Назад
                </button>
                Страница {page + 1}
                <button
                  disabled={Number(items[0]?.total || 0) <= (page + 1) * 10}
                  onClick={() => pg(page + 1)}
                >
                  Далее
                </button>
              </div>
              {role === 'admin' && (
                <form
                  key={draft.id || 'new'}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const b = Object.fromEntries(new FormData(e.currentTarget));
                    void safe(async () => {
                      await request('profiles', {
                        ...b,
                        id: draft.id,
                        ...Object.fromEntries(
                          [
                            'store',
                            'history',
                            'comparison',
                            'confirmed',
                            'aws',
                          ].map((k) => [k, b[k] === 'on']),
                        ),
                      });
                      edit({});
                      say('Профиль сохранён');
                      await refresh();
                    });
                  }}
                >
                  <h3>{draft.id ? 'Изменить профиль' : 'Добавить профиль'}</h3>
                  <div className="actions">
                    <input
                      required
                      name="first_name"
                      placeholder="Имя"
                      defaultValue={draft.first_name}
                    />
                    <input
                      required
                      name="last_name"
                      placeholder="Фамилия"
                      defaultValue={draft.last_name}
                    />
                    <input
                      required
                      name="reference"
                      placeholder="Номер письменного согласия"
                    />
                  </div>
                  {Object.entries({
                    store: 'Разрешено хранение данных и фотографий',
                    history: 'Разрешено сохранять историю',
                    comparison: 'Есть письменное согласие на сверку фото',
                    aws: 'Разрешена передача в AWS',
                    confirmed: 'Запись проверена администратором',
                  }).map(([k, v]) => (
                    <label key={k}>
                      <input
                        type="checkbox"
                        name={k}
                        required={k === 'store'}
                        defaultChecked={!!draft[k]}
                      />
                      {v}
                    </label>
                  ))}
                  <button className="accent">Сохранить профиль</button>
                  {draft.id && (
                    <button type="button" onClick={() => edit({})}>
                      Отмена
                    </button>
                  )}
                </form>
              )}
            </>
          )}
          {tab === 'photos' && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget,
                    files = new FormData(form).getAll('photos') as File[];
                  void safe(async () => {
                    for (const f of files)
                      await request('photos', {
                        profile: selected,
                        image: await readImage(f),
                        permitted: true,
                      });
                    form.reset();
                    await refresh();
                    say('Фото добавлены');
                  });
                }}
              >
                <select
                  required
                  value={selected}
                  onChange={(e) => pick(e.target.value)}
                >
                  <option value="">Выберите профиль</option>
                  {items.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.last_name} {p.first_name}
                    </option>
                  ))}
                </select>
                <input
                  name="photos"
                  type="file"
                  multiple
                  required
                  accept="image/jpeg,image/png,image/webp"
                />
                <label>
                  <input required type="checkbox" />
                  Владелец разрешил хранение этих снимков
                </label>
                <button>Добавить фото</button>
              </form>
              {pic && (
                <div>
                  <img
                    src={pic}
                    alt="Разрешённое фото"
                    style={{ maxHeight: 240 }}
                  />
                  <button onClick={() => load(pic)}>Открыть для анализа</button>
                </div>
              )}
              {data.photos
                ?.filter((p: any) => !selected || p.profile === selected)
                .map((p: any) => (
                  <article key={p.id}>
                    {p.created_at}{' '}
                    <button
                      onClick={() =>
                        safe(async () =>
                          view((await request('photo/' + p.id)).image),
                        )
                      }
                    >
                      Посмотреть
                    </button>
                    <button
                      onClick={() => {
                        view('');
                        remove('photos', p.id);
                      }}
                    >
                      Удалить
                    </button>
                  </article>
                ))}
            </>
          )}
          {tab === 'users' && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void mutate('users', {
                    label: new FormData(e.currentTarget).get('name'),
                  });
                }}
              >
                <input required name="name" placeholder="Имя оператора" />
                <button>Выдать ключ оператору</button>
              </form>
              {data.users?.map((u: any) => (
                <article key={u.id}>
                  {u.label} · {u.role}{' '}
                  <button onClick={() => remove('users', u.id)}>
                    Отозвать доступ
                  </button>
                </article>
              ))}
            </>
          )}
          {tab === 'analysis_history' && (
            <>
              <h3>Сравнение двух анализов</h3>
              <div className="stats">
                {data.analysis_history
                  ?.filter((h: any) => history.includes(h.id))
                  .map((h: any) => (
                    <article key={h.id}>
                      {h.created_at}
                      <p>
                        {h.result.age} · {h.result.device} · {h.result.smoking}
                      </p>
                    </article>
                  ))}
              </div>
              {data.analysis_history?.map((h: any) => (
                <article key={h.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={history.includes(h.id)}
                      onChange={(e) =>
                        choose(
                          e.target.checked
                            ? [...history.slice(-1), h.id]
                            : history.filter((id) => id !== h.id),
                        )
                      }
                    />
                    {h.created_at} · {h.result.age} · {h.result.device}
                  </label>
                  <p>Профиль {h.profile}</p>
                  <button onClick={() => remove('analysis_history', h.id)}>
                    Удалить
                  </button>
                </article>
              ))}
            </>
          )}
          {tab === 'data_sources' && (
            <>
              <p>
                Ключи задаются на сервере. AWS ·{' '}
                {data.paid
                  ? 'платный доступ разрешён'
                  : 'платный доступ закрыт'}{' '}
                · {data.stats?.aws || 0} из {data.cap} вызовов.
              </p>
              {data.data_sources?.map((s: any) => (
                <form
                  key={s.id + s.checked_at}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void mutate('sources/' + s.id, {
                      enabled: f.has('enabled'),
                      priority: Number(f.get('priority')),
                      timeout_ms: Number(f.get('timeout')),
                    });
                  }}
                >
                  <label>
                    <input
                      type="checkbox"
                      name="enabled"
                      defaultChecked={s.enabled}
                    />
                    {names[s.id]} · Запусков {s.requests}
                  </label>
                  <div className="actions">
                    <label>
                      Приоритет
                      <input
                        name="priority"
                        type="number"
                        defaultValue={s.priority}
                        min="1"
                        max="100"
                      />
                    </label>
                    <label>
                      Тайм-аут, мс
                      <input
                        name="timeout"
                        type="number"
                        defaultValue={s.timeout_ms}
                        min="1000"
                        max="90000"
                      />
                    </label>
                    <button>Сохранить</button>
                    <button
                      type="button"
                      onClick={() => mutate('probe/' + s.id, {})}
                    >
                      Проверить
                    </button>
                  </div>
                  <p>{s.last_error}</p>
                </form>
              ))}
            </>
          )}
          {tab === 'backups' && (
            <>
              <p>
                Копия локального PostgreSQL сохраняется на сервере. Для полного
                восстановления нужны также ключи из папки .runtime.
              </p>
              <button onClick={() => mutate('backup', {})}>
                Создать копию базы
              </button>
            </>
          )}
          {[
            'system_logs',
            'background_tasks',
            'verifications',
            'backups',
          ].includes(tab) && (
            <>
              <h3>{tabs[tab]} · последние 50</h3>
              {data[tab]?.map((row: any, i: number) => (
                <pre key={i}>{JSON.stringify(row, null, 2)}</pre>
              ))}
            </>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <p className="notice">{message}</p>}
    </dialog>
  );
}
