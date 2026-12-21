import { read } from './wiki';
import { skip, type Source } from './types';
export const wikidata: Source = async (c) => {
  if (!c.qid || !/^Q[1-9]\d{0,10}$/.test(c.qid))
    return skip('Нет идентификатора Wikidata');
  const url = new URL(
    'https://www.wikidata.org/wiki/Special:EntityData/' + c.qid + '.json',
  );
  const item = (await read(url, c.signal))?.entities?.[c.qid];
  if (
    !item ||
    !item.claims?.P31?.some(
      (v: any) => v.mainsnak?.datavalue?.value?.id === 'Q5',
    )
  )
    return skip('Нет карточки человека', 'Недостаточно данных');
  const title = item.sitelinks?.ruwiki?.title;
  return {
    text: item.labels?.ru?.value || item.labels?.en?.value || c.qid,
    details: {
      Описание: item.descriptions?.ru?.value || item.descriptions?.en?.value,
      Wikidata: 'https://www.wikidata.org/wiki/' + c.qid,
      Wikipedia:
        title && 'https://ru.wikipedia.org/wiki/' + encodeURIComponent(title),
    },
  };
};
