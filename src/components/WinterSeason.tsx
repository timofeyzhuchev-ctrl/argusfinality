import { useState, type CSSProperties } from 'react';
import { Snowflake } from 'lucide-react';
import './WinterSeason.css';

export function WinterSeason() {
  const [snowEnabled, setSnowEnabled] = useState(false);

  return (
    <>
      {snowEnabled && <div className="argus-snow" aria-hidden="true">
        {Array.from({ length: 24 }, (_, index) => <span key={index} style={{
          '--left': `${(index * 43) % 100}%`,
          '--duration': `${14 + (index % 7) * 3}s`,
          '--delay': `${-index * 2.7}s`,
          '--size': `${2 + index % 4}px`,
        } as CSSProperties} />)}
      </div>}
      <button type="button" className="argus-snow-toggle" role="switch"
        aria-checked={snowEnabled} aria-label="Снег"
        onClick={() => setSnowEnabled(enabled => !enabled)}>
        <Snowflake size={15} aria-hidden="true" /> Снег
      </button>
    </>
  );
}
