export async function read(url: URL, signal: AbortSignal) {
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'ArgusSchool/1.0 (https://github.com/timofeyzhuchev-ctrl/argusfinality)',
    },
    redirect: 'error',
    signal,
  });
  if (!res.ok) throw Error('wiki ' + res.status);
  const data = await res.json();
  if (data?.error) throw Error('wiki API');
  return data;
}
