import { sql } from '../db';
import type { Source } from './types';
export const archive: Source = async (c) => {
  const rows = await sql(
    'SELECT created_at,result FROM argus_lab.analysis_history WHERE profile=$1 AND id<>$2 ORDER BY created_at DESC LIMIT 10',
    [c.profile, c.primary.id],
  );
  return {
    text: 'Предыдущих анализов в выборке: ' + rows.length,
    details: rows.map((r) => ({
      Дата: r.created_at,
      Возраст: r.result.age,
      Признаки: r.result.smoking,
    })),
  };
};
