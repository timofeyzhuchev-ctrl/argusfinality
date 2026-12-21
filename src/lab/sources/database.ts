import { sql } from '../db';
import { skip, type Source } from './types';
export const database: Source = async (c) => {
  const [p] = await sql(
    'SELECT confirmed,first_name,last_name FROM argus_lab.profiles WHERE id=$1',
    [c.profile],
  );
  return p?.confirmed
    ? {
        text: 'Подтверждена запись профиля. Личность на снимке не установлена.',
        details: { 'Выбранный профиль': p.first_name + ' ' + p.last_name },
      }
    : skip('Нет подтверждённой записи', 'Недостаточно данных');
};
