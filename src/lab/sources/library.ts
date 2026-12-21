import { sql, decrypt } from '../db';
import { extractFaceEmbedding } from '../../server/faceEngine';
import { skip, noConsent, type Source } from './types';
export const library: Source = async (c) => {
  if (!(await c.allowed('comparison'))) return noConsent();
  const photos = await sql(
    'SELECT id,content FROM argus_lab.photos WHERE profile=$1 ORDER BY created_at DESC LIMIT 10',
    [c.profile],
  );
  if (!photos.length) return skip('Библиотека пуста', 'Недостаточно данных');
  const scores: number[] = [];
  const original = await extractFaceEmbedding(c.image);
  if (original.status !== 'ok')
    return skip('Нужно одно чёткое лицо', 'Недостаточно данных');
  for (const p of photos) {
    c.signal.throwIfAborted();
    if (!(await c.allowed('comparison'))) return noConsent();
    const other = await extractFaceEmbedding(decrypt(p.content));
    if (other.status !== 'ok') continue;
    const value = other.embedding.reduce(
      (sum, n, i) => sum + n * original.embedding[i],
      0,
    );
    if (Number.isFinite(value)) scores.push(value);
  }
  return scores.length
    ? {
        text:
          'SFace · сравнено фото: ' +
          scores.length +
          ' из ' +
          photos.length +
          '. Косинусное сходство не удостоверяет личность.',
        details: {
          'Косинусное сходство': scores.map((v) => Number(v.toFixed(4))),
        },
      }
    : skip(
        'Для сравнения нужно одно чёткое лицо на каждом снимке',
        'Недостаточно данных',
      );
};
