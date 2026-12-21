import {
  extractFaceEmbedding,
  type FaceExtraction,
} from '../../server/faceEngine';
import { skip, type Source, type Result } from './types';

const reasons = {
  invalid_image: 'Неверный формат изображения',
  no_face: 'Лицо не найдено',
  multiple_faces: 'В кадре несколько лиц',
  poor_quality: 'Лицо видно недостаточно чётко',
};

export async function inspectFace(image: Buffer, signal: AbortSignal) {
  signal.throwIfAborted();
  const face = await extractFaceEmbedding(image);
  signal.throwIfAborted();
  return face;
}

export const portrait: Source = async (c) => {
  const face = await inspectFace(c.image, c.signal);
  if (face.status !== 'ok')
    return skip(reasons[face.status], 'Недостаточно данных');
  return {
    text: 'Одно лицо подходит для сравнения.',
    details: { Модель: 'OpenCV YuNet и SFace' },
  };
};

// Only download the public portrait returned by Commons. User photos never go to Wikimedia.
export async function compareReference(
  image: Buffer,
  link: unknown,
  signal: AbortSignal,
): Promise<Result> {
  if (typeof link !== 'string')
    return skip('Нет портрета для сравнения', 'Недостаточно данных');
  const url = new URL(link);
  if (
    url.origin !== 'https://upload.wikimedia.org' ||
    url.username ||
    url.password ||
    !url.pathname.startsWith('/wikipedia/commons/')
  )
    return skip('Нет портрета на Commons');
  const response = await fetch(url, {
    signal,
    redirect: 'error',
    headers: {
      'User-Agent':
        'ArgusSchool/1.0 (https://github.com/timofeyzhuchev-ctrl/argusfinality)',
    },
  });
  if (
    !response.ok ||
    !response.body ||
    !/^image\/(jpeg|png|webp)\b/i.test(
      response.headers.get('content-type') || '',
    )
  )
    throw Error('Image unavailable');
  const reader = response.body.getReader(),
    chunks: Buffer[] = [];
  let bytes = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 6 * 1024 * 1024) {
      await reader.cancel();
      return skip('Портрет больше 6 МБ');
    }
    chunks.push(Buffer.from(value));
  }
  const a = await inspectFace(image, signal);
  if (a.status !== 'ok') return skip(reasons[a.status], 'Недостаточно данных');
  const b: FaceExtraction = await inspectFace(Buffer.concat(chunks), signal);
  if (b.status !== 'ok')
    return skip(
      'На эталонном фото нужно одно чёткое лицо',
      'Недостаточно данных',
    );
  const score = a.embedding.reduce((sum, n, i) => sum + n * b.embedding[i], 0);
  return {
    text:
      'Сходство по SFace · ' +
      score.toFixed(3) +
      ' из 1. Личность не подтверждена.',
    details: {
      'Портрет для сравнения': link,
      Метрика: 'Косинусное сходство от −1 до 1. Это не вероятность.',
    },
  };
}
