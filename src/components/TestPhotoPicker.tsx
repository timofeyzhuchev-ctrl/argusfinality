import { useEffect, useRef, useState } from 'react';
import { Images, X } from 'lucide-react';

const photos = [
  { src: '/examples/gallery/01.jpg', alt: 'Снимок в профиль' },
  { src: '/examples/gallery/02.jpg', alt: 'Чёрно-белый портрет' },
  { src: '/examples/gallery/03.jpg', alt: 'Портрет анфас' },
];

export function TestPhotoPicker({ onFile }: { onFile: (file: File) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('photos') === '1') {
      setOpen(true);
      url.searchParams.delete('photos');
      history.replaceState(history.state, '', url);
    }
    return () => pending.current?.abort();
  }, []);

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  function close() {
    pending.current?.abort();
    pending.current = null;
    dialog.current?.close();
    setOpen(false);
    setBusy(null);
    setError(false);
  }

  async function choose(i: number) {
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setBusy(i);
    setError(false);
    const timeout = window.setTimeout(() => request.abort(), 20000);
    try {
      const response = await fetch(photos[i].src, { signal: request.signal });
      const blob = await response.blob();
      if (!response.ok || blob.type !== 'image/jpeg' || !blob.size) throw Error('photo');
      if (pending.current !== request || !dialog.current?.open) return;
      close();
      onFile(new File([blob], 'Тестовое фото ' + (i + 1) + '.jpg', { type: blob.type }));
    } catch {
      if (pending.current === request) {
        pending.current = null;
        setError(true);
        setBusy(null);
      }
    } finally {
      window.clearTimeout(timeout);
    }
  }

  return (
    <>
      <button className="argus-test" type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Images size={18} aria-hidden="true" /> Выбрать тестовое фото
      </button>
      {open && (
        <dialog ref={dialog} className="photo-picker" aria-labelledby="photo-picker-title"
          onCancel={close} onClick={e => { if (e.target === e.currentTarget) close(); }}>
          <div className="photo-picker-inner">
            <div className="photo-picker-top">
              <h2 id="photo-picker-title">Выберите тестовое фото</h2>
              <button type="button" aria-label="Закрыть" onClick={close}><X size={20} /></button>
            </div>
            <p aria-live="polite">{busy === null ? 'Нажмите на снимок, чтобы начать анализ.' : 'Загружаем фото…'}</p>
            <div className="photo-picker-grid" aria-busy={busy !== null}>
              {photos.map((photo, i) => (
                <button key={photo.src} type="button" disabled={busy !== null}
                  aria-label={'Фото ' + (i + 1) + '. ' + photo.alt}
                  onClick={() => void choose(i)}>
                  <img src={photo.src} alt={photo.alt} draggable={false} />
                  <span>Фото {i + 1}</span>
                </button>
              ))}
            </div>
            {error && <p role="alert">Не удалось загрузить фото. Нажмите на снимок ещё раз.</p>}
          </div>
        </dialog>
      )}
    </>
  );
}
