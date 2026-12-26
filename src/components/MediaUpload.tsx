import { useState } from 'react';
import { Camera, Upload, ScanLine } from 'lucide-react';

interface Props {
  canPaste: boolean;
  onSelect: () => void;
  onFile: (file: File) => void;
  onCamera: () => void;
}

function MediaIcon() {
  return (
    <svg aria-hidden="true" className="argus-media-icon" viewBox="0 0 120 88" fill="none">
      <defs>
        <linearGradient id="media-still" x2="0.8" y2="1">
          <stop stopColor="#337d98" /><stop offset="1" stopColor="#0f3247" />
        </linearGradient>
        <linearGradient id="media-film" x2="0.6" y2="1">
          <stop stopColor="#96efd2" /><stop offset="1" stopColor="#339d91" />
        </linearGradient>
      </defs>
      <g transform="rotate(-12 45 40)">
        <rect x="12" y="10" width="67" height="55" rx="10" fill="url(#media-still)" stroke="#88d9eb" strokeWidth="1.6" />
        <circle cx="31" cy="26" r="5.5" fill="#ffdfa4" />
        <path d="m19 49 12-10q2-2 5 0l8 6 15-16q2-2 5 0l8 9v18H19Z" fill="#8bd8ec" fillOpacity=".82" />
      </g>
      <g transform="rotate(10 77 53)">
        <rect x="44" y="27" width="64" height="49" rx="11" fill="#072337" stroke="#0a2630" strokeWidth="6" />
        <rect x="44" y="27" width="64" height="49" rx="11" fill="url(#media-film)" stroke="#b6f8e4" strokeWidth="1.6" />
        <path d="M69 42q0-3 3-1.5l16 9q3 2 0 4l-16 9q-3 1.5-3-1.5Z" fill="#0c3c40" />
      </g>
    </svg>
  );
}

export function MediaUpload({ canPaste, onSelect, onFile, onCamera }: Props) {
  const [dragging, setDragging] = useState(false);
  return (
    <div
      className="argus-upload"
      data-dragging={dragging}
      onDragOver={event => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={event => {
        if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
        setDragging(false);
      }}
      onDrop={event => {
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer.files[0];
        if (file) onFile(file);
      }}
    >
      <MediaIcon />
      <strong className="argus-drag-hint">
        {dragging ? 'Отпустите файл' : 'Перетащите файл сюда'}
      </strong>
      <p className="argus-timing" id="argus-timing">Фото отправится на анализ сразу. Видео можно сначала посмотреть.</p>
      <div className="argus-media-actions">
        <button className="argus-choose" type="button" onClick={onSelect} aria-describedby="argus-timing">
          <Upload size={18} aria-hidden="true" /> Выбрать файл
        </button>
        <button type="button" onClick={onCamera} aria-describedby="argus-timing">
          <Camera size={18} aria-hidden="true" /> Камера
        </button>
        <a href="/test.html" className="argus-test">
          <ScanLine size={18} aria-hidden="true" /> Тестовая проверка
        </a>
      </div>
      {canPaste && <span className="argus-paste">Вставить фото <kbd>Ctrl</kbd> + <kbd>V</kbd></span>}
    </div>
  );
}
