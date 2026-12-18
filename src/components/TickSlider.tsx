import { useRef, useState } from 'react';

const TICKS = 36;

/**
 * Mintday-inspired vertical tick-bar slider.
 * Renders evenly spaced vertical tick bars that light up to the thumb position,
 * with smooth pointer/touch dragging and keyboard support.
 */
export function TickSlider({
  value,
  min = 0,
  max,
  step = 500,
  accent = 'var(--tint)',
  formatLabel,
  onChange,
  compact = false,
  ariaLabel = 'Budget amount',
}: {
  value: number;
  min?: number;
  max: number;
  step?: number;
  accent?: string;
  formatLabel: (n: number) => string;
  onChange: (n: number) => void;
  compact?: boolean;
  ariaLabel?: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const clamped = Math.max(min, Math.min(max, value));
  const pct = max > min ? (clamped - min) / (max - min) : 0;
  const activeCount = Math.round(pct * (TICKS - 1));

  const updateFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const raw = min + frac * (max - min);
    const snapped = Math.round(raw / step) * step;
    onChange(Math.max(min, Math.min(max, snapped)));
  };

  return (
    <div className={`tick-slider ${compact ? 'compact' : ''} ${dragging ? 'dragging' : ''}`}>
      <div
        ref={trackRef}
        className="tick-track"
        role="slider"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={clamped}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          updateFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          updateFromClientX(e.clientX);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            onChange(Math.min(max, clamped + step));
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            onChange(Math.max(min, clamped - step));
          }
        }}
      >
        <div className="tick-bars" aria-hidden="true">
          {Array.from({ length: TICKS }, (_, i) => (
            <i
              key={i}
              className={i <= activeCount ? 'on' : ''}
              style={i <= activeCount ? { background: accent } : undefined}
            />
          ))}
        </div>
        <div className="tick-thumb" style={{ left: `${pct * 100}%` }} aria-hidden="true">
          <span className="tick-handle" />
        </div>
      </div>
      <div className="tick-scale">
        <span className="num">{formatLabel(min)}</span>
        <span className="num">{formatLabel(max)}</span>
      </div>
    </div>
  );
}
