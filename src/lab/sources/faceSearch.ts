import { SearchFacesByImageCommand } from '@aws-sdk/client-rekognition';
import { createHash } from 'node:crypto';
import { awsReady, send } from './aws';
import { offline, skip, type Source } from './types';

export function comprefaceUrl() {
  try {
    const url = new URL(process.env.COMPREFACE_URL || '');
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      process.env.COMPREFACE_API_KEY
    )
      return new URL(
        '/api/v1/recognition/recognize?limit=2&prediction_count=2',
        url,
      );
  } catch {}
}
export function approvedDemo(image: Buffer, source: string) {
  const list =
    source === 'compreface'
      ? process.env.COMPREFACE_DEMO_SHA256
      : source === 'collection'
        ? process.env.ARGUS_COLLECTION_DEMO_SHA256
        : process.env.ARGUS_DEMO_SHA256;
  return !!list
    ?.split(',')
    .some((v) => v.trim() === createHash('sha256').update(image).digest('hex'));
}
// Only preapproved demo images can invoke searches of separate demonstration collections.
// Never publish arbitrary external subject IDs or other collection attributes.
export const collection: Source = async (c) => {
  if (!c.demo || !approvedDemo(c.image, 'collection'))
    return skip('Снимок вне демонстрационной коллекции');
  if (!awsReady() || !process.env.ARGUS_AWS_COLLECTION) return offline();
  if (c.primary.faces !== 1)
    return skip('Нужно одно лицо', 'Недостаточно данных');
  const data = await send(
    new SearchFacesByImageCommand({
      CollectionId: process.env.ARGUS_AWS_COLLECTION,
      Image: { Bytes: c.image },
      MaxFaces: 2,
      FaceMatchThreshold: 95,
      QualityFilter: 'AUTO',
    }),
    c.signal,
  );
  if (!Array.isArray(data.FaceMatches)) throw Error('Invalid response');
  return summarize(
    data.FaceMatches.map((r: any) => r.Similarity),
    100,
  );
};
function summarize(scores: number[], scale: number) {
  if (scores.some((s) => !Number.isFinite(s) || s < 0 || s > scale))
    throw Error('Invalid score');
  return {
    text: scores.length
      ? 'Похожие записи в демонстрационной коллекции. Личность не подтверждена.'
      : 'Совпадений нет.',
    details: { 'Шкала сходства': '0–' + scale, 'Оценки модели': scores },
  };
}
export const compreface: Source = async (c) => {
  if (!c.demo || !approvedDemo(c.image, 'compreface'))
    return skip('Снимок вне демонстрационной коллекции');
  const url = comprefaceUrl();
  if (!url) return offline();
  const body = new FormData();
  body.append('file', new Blob([new Uint8Array(c.image)]), 'image.jpg');
  const res = await fetch(url, {
    method: 'POST',
    body,
    signal: c.signal,
    redirect: 'error',
    headers: { 'x-api-key': process.env.COMPREFACE_API_KEY! },
  });
  if (!res.ok) throw Error('CompreFace');
  const { result } = await res.json();
  if (!Array.isArray(result)) throw Error('Invalid response');
  if (result.length !== 1)
    return skip('Нужно одно лицо', 'Недостаточно данных');
  return summarize(
    result[0].subjects.slice(0, 2).map((s: any) => s.similarity),
    1,
  );
};
