import { useRef, useState } from 'react';
import type { Point } from './Charts';

/** Interactive scrubbable 6-month bar chart with glowing dot & live budget status (Revolut · 1667894422). */
export function ScrubBars({
  data,
  budget,
  format,
  formatShort,
}: {
  data: Point[];
  budget: number;
  format: (n: number) => string;
  formatShort: (n: number) => string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [activeIdx, setActiveIdx] = useState(Math.max(0, data.length - 1));
  const [scrubbing, setScrubbing] = useState(false);

  const safeIdx = Math.min(activeIdx, Math.max(0, data.length - 1));
  const item = data[safeIdx] ?? { label: '', value: 0 };
  const maxV = Math.max(...data.map((d) => d.value), budget > 0 ? budget * 0.7 : 1, 1);
  const hasBudget = budget > 0;
  const under = hasBudget ? item.value <= budget : true;
  const guidePct = data.length > 0 ? ((safeIdx + 0.5) / data.length) * 100 : 50;

  const scrubAt = (clientX: number) => {
    const el = wrapRef.current;
    if (!el || !data.length) return;
    const r = el.getBoundingClientRect();
    const p = Math.max(0, Math.min(0.999, (clientX - r.left) / Math.max(1, r.width)));
    setActiveIdx(Math.floor(p * data.length));
  };

  return (
    <div className="scrub-card card">
      <div className="scrub-head">
        <div>
          <div className="scrub-lbl">{item.label}</div>
          <div className={`scrub-amt num ${hasBudget ? (under ? 'good' : 'over') : ''}`}>
            {format(item.value)}
          </div>
        </div>
        {hasBudget ? (
          <span className={`scrub-pill num ${under ? 'good' : 'over'}`}>
            {under
              ? `${formatShort(Math.max(0, budget - item.value))} under`
              : `${formatShort(item.value - budget)} over`}
          </span>
        ) : (
          <span className="scrub-pill muted">Scrub bars</span>
        )}
      </div>

      <div
        ref={wrapRef}
        className="scrub-track"
        role="group"
        aria-label="Last 6 months spending. Drag or use arrow keys to inspect each month."
        onPointerDown={(e) => {
          setScrubbing(true);
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
          scrubAt(e.clientX);
        }}
        onPointerMove={(e) => {
          if (scrubbing || e.pointerType === 'mouse') scrubAt(e.clientX);
        }}
        onPointerUp={() => setScrubbing(false)}
        onPointerCancel={() => setScrubbing(false)}
      >
        <span className="scrub-guide" style={{ left: `${guidePct}%` }} aria-hidden="true" />
        {data.map((d, i) => {
          const isOn = i === safeIdx;
          const barUnder = hasBudget ? d.value <= budget : true;
          const h = Math.max(10, Math.round((d.value / maxV) * 86));
          return (
            <button
              key={d.label}
              type="button"
              className="scrub-col"
              aria-label={`${d.label}: ${format(d.value)}`}
              aria-pressed={isOn}
              onClick={() => setActiveIdx(i)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') { e.preventDefault(); setActiveIdx((k) => Math.min(data.length - 1, k + 1)); }
                if (e.key === 'ArrowLeft') { e.preventDefault(); setActiveIdx((k) => Math.max(0, k - 1)); }
              }}
            >
              <span
                className={`scrub-bar ${isOn ? 'on' : ''} ${isOn && hasBudget ? (barUnder ? 'good' : 'over') : ''}`}
                style={{ height: `${h}px` }}
              />
              <span className={`scrub-tick ${isOn ? 'on' : ''}`}>{d.tick || d.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
