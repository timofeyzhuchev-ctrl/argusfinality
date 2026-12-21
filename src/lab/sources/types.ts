export type Context = {
  image: Buffer;
  primary: any;
  profile?: string;
  qid?: string;
  file?: string;
  demo?: boolean;
  signal: AbortSignal;
  allowed: (scope: string) => Promise<boolean>;
};
export type Result = { text: string; details?: any; status?: string };
export type Source = (c: Context) => Promise<Result>;
export const skip = (text: string, status = 'Проверка пропущена') => ({
  text,
  status,
});
export const offline = () =>
  skip('Проверьте настройки подключения', 'Источник не подключён');
export const noConsent = () =>
  skip('Нет разрешения на эту операцию', 'Требуется согласие');
