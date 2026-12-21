import { RecognizeCelebritiesCommand } from '@aws-sdk/client-rekognition';
import { createHash } from 'node:crypto';
import { awsReady, send } from './aws';
import { skip, offline, type Source } from './types';
export const celebrity: Source = async (c) => {
  if (
    !c.demo ||
    !process.env.ARGUS_DEMO_SHA256?.split(',').includes(
      createHash('sha256').update(c.image).digest('hex'),
    )
  )
    return skip('Только разрешённый демонстрационный снимок');
  if (!awsReady()) return offline();
  const r = await send(
    new RecognizeCelebritiesCommand({ Image: { Bytes: c.image } }),
    c.signal,
  );
  return {
    text: 'Демонстрация · найдено: ' + r.CelebrityFaces.length,
    details: r.CelebrityFaces.map((v: any) => ({
      Имя: v.Name,
      id: v.Id,
      Оценка: v.MatchConfidence,
      Ссылки: v.Urls,
    })),
  };
};
