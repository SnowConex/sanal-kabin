import { useRef, useState } from 'react';
import { Columns2, SlidersHorizontal } from 'lucide-react';

export default function BeforeAfterCompare({ beforeUrl, afterUrl }) {
  const [position, setPosition] = useState(50);
  const [viewMode, setViewMode] = useState('slider'); // 'slider' | 'side'
  const containerRef = useRef(null);

  const updateFromClientX = (clientX) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPosition(Math.max(0, Math.min(100, Math.round(pct))));
  };

  return (
    <div>
      <div className="result-header" style={{ marginBottom: 10 }}>
        <span className="section-label" style={{ margin: 0 }}>
          Önce / Sonra Karşılaştırma
        </span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className={`chip-btn ${viewMode === 'slider' ? 'active' : ''}`}
            onClick={() => setViewMode('slider')}
          >
            <SlidersHorizontal size={13} />
            Kaydır
          </button>
          <button
            type="button"
            className={`chip-btn ${viewMode === 'side' ? 'active' : ''}`}
            onClick={() => setViewMode('side')}
          >
            <Columns2 size={13} />
            Yan Yana
          </button>
        </div>
      </div>

      {viewMode === 'slider' ? (
        <>
          <div
            ref={containerRef}
            className="compare-container"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              updateFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (e.buttons > 0) updateFromClientX(e.clientX);
            }}
            onTouchMove={(e) => {
              if (e.touches[0]) updateFromClientX(e.touches[0].clientX);
            }}
          >
            <img src={afterUrl} alt="Sonra" className="compare-img" />
            <img
              src={beforeUrl}
              alt="Önce"
              className="compare-img"
              style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
            />
            <span className="compare-badge left">Önce</span>
            <span className="compare-badge right">Sonra</span>
            <div className="compare-divider" style={{ left: `${position}%` }}>
              <div className="compare-handle">⇄</div>
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={position}
            aria-label="Önce ve sonra karşılaştırma kaydırıcısı"
            onChange={(e) => setPosition(Number(e.target.value))}
            className="compare-range"
          />
        </>
      ) : (
        <div className="side-by-side">
          <div className="side-pane">
            <img src={beforeUrl} alt="Önce" />
            <span className="compare-badge left">Önce</span>
          </div>
          <div className="side-pane">
            <img src={afterUrl} alt="Sonra" />
            <span className="compare-badge right">Sonra</span>
          </div>
        </div>
      )}
    </div>
  );
}
