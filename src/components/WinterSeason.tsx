import { useState, type CSSProperties } from 'react';
import { Snowflake, Sparkles } from 'lucide-react';
import './WinterSeason.css';

export function WinterSeason() {
  const [snowEnabled, setSnowEnabled] = useState(true);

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
      <section className="argus-winter-greeting" aria-labelledby="winter-title">
        <div className="argus-garland" aria-hidden="true">
          {Array.from({ length: 19 }, (_, index) => <span key={index} />)}
        </div>
        <div className="argus-winter-copy">
          <div className="argus-winter-eyebrow"><Sparkles size={15} /> АРГУС · ЗИМНИЙ СЕЗОН</div>
          <h1 id="winter-title">С наступающим<br /><span>2027 годом.</span></h1>
          <p>Пусть впереди будет больше спокойных дней<br className="argus-winter-linebreak" /> и хороших новостей.</p>
          <button type="button" className="argus-snow-toggle" aria-pressed={snowEnabled}
            onClick={() => setSnowEnabled(enabled => !enabled)}>
            <Snowflake size={15} /> Снег {snowEnabled ? 'включён' : 'выключен'}
          </button>
        </div>
        <div className="argus-winter-art" aria-hidden="true">
          <span className="argus-winter-year">2027</span>
          <svg viewBox="0 0 280 300" fill="none">
            <defs>
              <linearGradient id="winter-pine" x1="30" y1="80" x2="240" y2="260" gradientUnits="userSpaceOnUse">
                <stop stopColor="#85e0c2" /><stop offset=".45" stopColor="#1f8d70" /><stop offset="1" stopColor="#084f46" />
              </linearGradient>
              <linearGradient id="winter-gold" x1="100" y1="20" x2="170" y2="260" gradientUnits="userSpaceOnUse">
                <stop stopColor="#fff2c3" /><stop offset="1" stopColor="#c79951" />
              </linearGradient>
              <radialGradient id="winter-halo">
                <stop stopColor="#82e6c6" stopOpacity=".25" /><stop offset="1" stopColor="#82e6c6" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx="140" cy="155" r="140" fill="url(#winter-halo)" />
            <ellipse cx="145" cy="274" rx="100" ry="9" fill="#b9ede0" fillOpacity=".08" />
            <path d="M132 250h17v24h-17z" fill="#96754b" />
            <path d="M140 123 241 255H39L140 123Z" fill="url(#winter-pine)" stroke="#8bdcc1" strokeOpacity=".4" />
            <path d="M140 79 218 197H62L140 79Z" fill="url(#winter-pine)" stroke="#a9edd3" strokeOpacity=".5" />
            <path d="M140 39 194 138H86L140 39Z" fill="url(#winter-pine)" stroke="#bcebd7" strokeOpacity=".55" />
            <path d="m140 16 6 13 14 2-10 10 2 14-12-7-13 7 3-14-11-10 15-2 6-13Z" fill="url(#winter-gold)" />
            <path d="M112 108q19 15 64 10M90 164q51 27 106 9M65 225q75 29 149 5" stroke="url(#winter-gold)" strokeWidth="2" strokeLinecap="round" />
            {[[121, 112], [159, 119], [109, 172], [171, 181], [85, 232], [141, 242], [197, 235]].map(([cx, cy]) =>
              <g key={cx}><circle cx={cx} cy={cy} r="8" fill="#ffd994" fillOpacity=".12" /><circle cx={cx} cy={cy} r="3" fill="#ffe2a6" /></g>)}
            <circle cx="140" cy="147" r="6" fill="#eaa393" />
            <circle cx="119" cy="211" r="7" fill="#c6e7e8" />
            <circle cx="175" cy="214" r="6" fill="#eaa393" />
            <path d="M224 83v14m-7-7h14M55 140v10m-5-5h10M204 44v8m-4-4h8" stroke="#f8dfa7" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="59" cy="66" r="2" fill="#bfe7e0" /><circle cx="233" cy="180" r="2" fill="#bfe7e0" />
          </svg>
          <span className="argus-winter-art-caption">ДЕКАБРЬ 2026 · ЯНВАРЬ 2027</span>
        </div>
      </section>
    </>
  );
}
