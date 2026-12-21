import { read } from './wiki';
import { skip, type Source } from './types';
export const commons: Source = async (c) => {
  let file = '';
  try {
    const u = new URL(c.file || '');
    if (
      u.origin === 'https://commons.wikimedia.org' &&
      u.pathname.startsWith('/wiki/')
    )
      file = decodeURIComponent(u.pathname.slice(6));
  } catch {}
  if (!/^File:[^|?#]{1,220}$/i.test(file))
    return skip('Нужна ссылка на страницу File: в Wikimedia Commons');
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.search = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    titles: file,
    prop: 'imageinfo',
    iiprop: 'url|timestamp|extmetadata',
    iiurlwidth:'960',
  }).toString();
  const data = (await read(url, c.signal)).query?.pages?.[0]?.imageinfo?.[0];
  if (!data) return skip('Файл не найден', 'Недостаточно данных');
  const plain = (k: string) =>
    String(data.extmetadata?.[k]?.value || '')
      .replace(/<[^>]*>/g, '')
      .slice(0, 400);
  return {
    text: file,
    details: {
      Автор: plain('Artist'),
      Лицензия: plain('LicenseShortName'),
      Дата: data.timestamp,
      Описание: plain('ImageDescription'),
      Источник: plain('Credit'),
      Оригинал: data.url,
      Портрет: data.thumburl || data.url,
    },
  };
};
