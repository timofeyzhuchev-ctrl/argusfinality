import PDFDocument from 'pdfkit';
import type { Response } from 'express';
import type { Job } from './jobs';
export function pdf(res: Response, j: Job) {
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  doc.font(process.env.ARGUS_FONT || 'C:/Windows/Fonts/arial.ttf');
  res.type('application/pdf').attachment('ARGUS-' + j.id + '.pdf');
  doc.pipe(res);
  const title = (s: string) =>
    doc.moveDown(0.6).fillColor('#006263').fontSize(17).text(s).moveDown(0.25);
  const line = (s: string) =>
    doc.fillColor('#153344').fontSize(11).text(s, { lineGap: 3 });
  doc.fillColor('#0D414F').fontSize(26).text('АРГУС   /   Отчёт');
  line(new Date(j.start).toLocaleString('ru-RU') + '    ' + j.id);
  const p = j.primary;
  title('Основной анализ');
  line(
    'Возраст: ' +
      (p.age || 'недостаточно данных') +
      '   ·   Рамок лиц: ' +
      (p.faces ?? 'нет данных'),
  );
  line(
    'Признаки курения: ' +
      (p.smoking === 'yes'
        ? 'обнаружены'
        : p.smoking === 'no'
          ? 'не обнаружены'
          : 'недостаточно данных'),
  );
  line('Объект: ' + (p.device || 'нет данных'));
  line('Время обработки: ' + p.ms + ' мс');
  title('Дополнительная проверка');
  for (const r of j.rows) {
    line(r.source + '   /   ' + r.status + '   /   ' + r.ms + ' мс');
    line(r.text || '');
    if (r.details) line(JSON.stringify(r.details, null, 1).slice(0, 2000));
    doc.moveDown(0.4);
  }
  title('Итоги');
  line(
    'Завершено: ' +
      j.rows.filter((r) => r.status === 'Проверка завершена').length +
      ' из ' +
      j.rows.length +
      '   ·   Ошибок: ' +
      j.rows.filter((r) => r.status === 'Ошибка подключения').length,
  );
  line('Время фоновой проверки: ' + ((j.end || Date.now()) - j.start) + ' мс');
  line(
    'Суммарное время этапов: ' +
      (p.ms + (j.end || Date.now()) - j.start) +
      ' мс',
  );
  doc
    .moveDown()
    .fontSize(10)
    .text(
      'Оценки требуют проверки человеком. Из одного кадра нельзя установить привычку или доказать нарушение. Имя в профиле не подтверждает личность на снимке.',
    );
  doc.end();
}
