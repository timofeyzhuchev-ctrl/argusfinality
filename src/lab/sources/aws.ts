import {
  RekognitionClient,
  CompareFacesCommand,
  DetectLabelsCommand,
  DetectFacesCommand,
} from '@aws-sdk/client-rekognition';
import { sql, decrypt } from '../db';
import { skip, offline, noConsent, type Source } from './types';
export function awsReady() {
  const e = process.env;
  return Boolean(
    e.ARGUS_ALLOW_PAID === '1' &&
    e.AWS_REGION &&
    e.AWS_ACCESS_KEY_ID &&
    e.AWS_SECRET_ACCESS_KEY &&
    Number(e.ARGUS_AWS_LIMIT) > 0,
  );
}
export async function send(command: any, signal: AbortSignal) {
  if (!awsReady()) throw Error('disabled');
  signal.throwIfAborted();
  const [ok] = await sql(
    "INSERT INTO argus_lab.settings AS s VALUES ('aws_calls','1'::jsonb) ON CONFLICT(id) DO UPDATE SET value=to_jsonb((s.value::text)::int+1) WHERE (s.value::text)::int<$1 RETURNING id",
    [Number(process.env.ARGUS_AWS_LIMIT)],
  );
  if (!ok) throw Error('limit');
  const client = new RekognitionClient({
    region: process.env.AWS_REGION,
    maxAttempts: 1,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
      sessionToken: process.env.AWS_SESSION_TOKEN,
    },
  });
  try {
    return (await client.send(command, { abortSignal: signal })) as any;
  } finally {
    client.destroy();
  }
}
export const aws: Source = async (c) => {
  if (!awsReady()) return offline();
  if (!(await c.allowed('aws'))) return noConsent();
  if (c.primary.faces !== 1)
    return skip('Для сравнения нужно одно лицо', 'Недостаточно данных');
  const Image = { Bytes: c.image };
  const face = await send(new DetectFacesCommand({ Image }), c.signal);
  const labels = await send(
    new DetectLabelsCommand({ Image, MaxLabels: 10 }),
    c.signal,
  );
  const [p] = await sql(
    'SELECT content FROM argus_lab.photos WHERE profile=$1 ORDER BY created_at DESC LIMIT 1',
    [c.profile],
  );
  const details: any = {
    Лиц: face.FaceDetails?.length,
    Объекты: labels.Labels?.map((l: any) => ({
      name: l.Name,
      confidence: l.Confidence,
    })),
  };
  if (
    p &&
    face.FaceDetails?.length === 1 &&
    (await c.allowed('comparison')) &&
    (await c.allowed('aws'))
  ) {
    const TargetImage = { Bytes: decrypt(p.content) };
    const target = await send(
      new DetectFacesCommand({ Image: TargetImage }),
      c.signal,
    );
    if (target.FaceDetails?.length === 1) {
      const res = await send(
        new CompareFacesCommand({
          SourceImage: Image,
          TargetImage,
          SimilarityThreshold: 0,
        }),
        c.signal,
      );
      details['Сходство AWS, %'] = res.FaceMatches?.[0]?.Similarity;
    }
  }
  return {
    text: 'Сходство не является вероятностью установления личности',
    details,
  };
};
