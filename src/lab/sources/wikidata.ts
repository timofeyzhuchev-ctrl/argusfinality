import { read } from './wiki';
import { skip, type Source } from './types';
export const wikidata: Source = async (c) => {
  if (!c.qid || !/^Q[1-9]\d{0,10}$/.test(c.qid))
    return skip('Нет идентификатора Wikidata');
  const url = new URL('https://www.wikidata.org/w/api.php');
  url.search = new URLSearchParams({
    action: 'wbgetentities',
    format: 'json',
    ids: c.qid,
    props: 'labels|descriptions|claims|sitelinks',
    languages: 'ru|en',
    sitefilter: 'ruwiki',
  }).toString();
  const item = (await read(url, c.signal))?.entities?.[c.qid];
  if (
    !item ||
    !item.claims?.P31?.some(
      (v: any) => v.mainsnak?.datavalue?.value?.id === 'Q5',
    )
  )
    return skip('Нет карточки человека', 'Недостаточно данных');
  const title = item.sitelinks?.ruwiki?.title;
  const portrait = item.claims?.P18?.find((p: any) => p.rank !== 'deprecated')
    ?.mainsnak?.datavalue?.value;
  return {
    text: item.labels?.ru?.value || item.labels?.en?.value || c.qid,
    details: {
      Описание: item.descriptions?.ru?.value || item.descriptions?.en?.value,
      Wikidata: 'https://www.wikidata.org/wiki/' + c.qid,
      Портрет:
        typeof portrait === 'string'
          ? 'https://commons.wikimedia.org/wiki/File:' +
            encodeURIComponent(portrait)
          : undefined,
      Wikipedia:
        title && 'https://ru.wikipedia.org/wiki/' + encodeURIComponent(title),
    },
  };
};
