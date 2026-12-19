import { useMemo, useState } from 'react';
import type { Transaction } from '../lib/types';
import { parseISO, todayISO } from '../lib/format';

type Fmt = (n: number) => string;

/* Modern month calendar heatmap for the top of Home.
   Each day is tinted emerald -> amber -> coral by everyday spending against the daily budget
   (everyday budget / days in month). Fixed lump sums (rent, EMIs...) show as an indigo dot. */

const LEVELS = 5;
const levelOf = (r: number) => (r <= 0 ? 0 : r <= 0.5 ? 1 : r <= 1 ? 2 : r <= 1.5 ? 3 : r <= 2.5 ? 4 : 5);

export function MonthCal(p: {
  txns: Transaction[];
  isFixed: (category: string) => boolean;
  limit: number;
  spent: number;
  hasBudget: boolean;
  fixed?: { reserved: number; paid: number };
  fmt: Fmt;
  onBudget(): void;
}) {
  const today = todayISO();
  const [sel, setSel] = useState(today);
  const now = parseISO(today);
  const y = now.getFullYear();
  const m = now.getMonth();
  const dim = new Date(y, m + 1, 0).getDate();
  const dom = now.getDate();
  const daysLeft = dim - dom + 1;
  const monthKey = today.slice(0, 7);

  const { daily, fixedDays, counts, scale } = useMemo(() => {
    const daily = new Map<string, number>();
    const counts = new Map<string, number>();
    const fixedDays = new Map<string, number>();
    const recent: number[] = [];
    const from60 = todayISO(new Date(y, m, dom - 60));
    const recentDaily = new Map<string, number>();
    for (const t of p.txns) {
      if (p.isFixed(t.category)) {
        if (t.date.startsWith(monthKey)) fixedDays.set(t.date, (fixedDays.get(t.date) ?? 0) + t.amount);
        continue;
      }
      if (t.date.startsWith(monthKey)) {
        daily.set(t.date, (daily.get(t.date) ?? 0) + t.amount);
        counts.set(t.date, (counts.get(t.date) ?? 0) + 1);
      }
      if (t.date >= from60 && t.date <= today) recentDaily.set(t.date, (recentDaily.get(t.date) ?? 0) + t.amount);
    }
    for (const v of recentDaily.values()) if (v > 0) recent.push(v);
    recent.sort((a, b) => a - b);
    const scale = p.limit > 0 ? p.limit / dim : recent[Math.floor(recent.length / 2)] ?? 0;
    return { daily, fixedDays, counts, scale };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.txns, p.limit, monthKey, today]);

  const lead = (new Date(y, m, 1).getDay() + 6) % 7; // Monday-first
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: dim }, (_, i) => i + 1)];
  const iso = (d: number) => `${monthKey}-${String(d).padStart(2, '0')}`;
  const remaining = p.limit - p.spent;
  const expected = (p.limit * dom) / dim;
  const pacePct = Math.min(100, Math.max(0, (dom / dim) * 100));
  const spentPct = p.limit > 0 ? Math.min(100, Math.max(0, (p.spent / p.limit) * 100)) : 0;
  const dailyLeft = remaining > 0 ? remaining / Math.max(1, daysLeft) : 0;
  const tone = !p.limit ? 'none' : remaining < 0 ? 'bad' : p.spent > expected * 1.1 ? 'warn' : 'good';
  const label = { none: '', bad: 'Over budget', warn: 'Fast pace', good: 'On track' }[tone];

  const selDate = parseISO(sel);
  const selSpend = daily.get(sel) ?? 0;
  const selFixed = fixedDays.get(sel) ?? 0;
  const selCount = counts.get(sel) ?? 0;
  const monthName = now.toLocaleDateString(undefined, { month: 'long' });

  return (
    <div className={`card mcal mcal2 tone-${tone}`}>
      <div className="mcal2-head">
        <div className="mcal2-title-col">
          <div className="mcal2-eyebrow">
            <span className="mcal2-month">{monthName} {y}</span>
            <span className="mcal2-dot" aria-hidden="true">·</span>
            <span>Everyday</span>
          </div>
          <div className="mcal2-total num">
            {p.fmt(p.spent)}
            {p.limit > 0 && <small> / {p.fmt(p.limit)}</small>}
          </div>
        </div>
        {label ? (
          <span className="mcal2-pill">{label}</span>
        ) : (
          <button type="button" className="mcal2-cta" onClick={p.onBudget}>
            Set budget ›
          </button>
        )}
      </div>

      {p.limit > 0 && (
        <div className="mcal2-pace" aria-label={`Spent ${Math.round(spentPct)}% of budget`}>
          <div className="mcal2-pace-track">
            <div className="mcal2-pace-fill" style={{ width: `${spentPct}%` }} />
            <span className="mcal2-pace-mark" style={{ left: `${pacePct}%` }} title={`Expected pace on day ${dom}`} />
          </div>
          <div className="mcal2-pace-meta">
            <span>{Math.round(spentPct)}% used</span>
            <span>Day {dom} of {dim}</span>
          </div>
        </div>
      )}

      <div className="mcal2-grid" role="grid" aria-label={`${monthName} daily spending`}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <span key={i} className="mcal2-wd">{d}</span>
        ))}
        {cells.map((d, i) => {
          if (d == null) return <span key={`e${i}`} className="mcal2-empty" />;
          const key = iso(d);
          const future = d > dom;
          const v = daily.get(key) ?? 0;
          const lvl = future ? -1 : scale > 0 ? levelOf(v / scale) : v > 0 ? 2 : 0;
          const isToday = key === today;
          const isSel = key === sel;
          return (
            <button
              key={key}
              type="button"
              className={`mcal2-d${isToday ? ' today' : ''}${isSel ? ' sel' : ''}${future ? ' fut' : ''}`}
              data-l={lvl}
              disabled={future}
              onClick={() => setSel(key)}
              aria-label={`${d} ${monthName}: ${p.fmt(v)}${fixedDays.has(key) ? ' plus fixed costs' : ''}`}
            >
              <span>{d}</span>
              {fixedDays.has(key) && <i className="mcal2-fx" aria-hidden="true" />}
              {isToday && <i className="mcal2-today-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      <div className="mcal2-legend">
        <span className="mcal2-lg-lbl">Less</span>
        <div className="mcal2-lg-swatches" aria-hidden="true">
          {Array.from({ length: LEVELS }, (_, i) => (
            <i key={i} data-l={i + 1} />
          ))}
        </div>
        <span className="mcal2-lg-lbl">More</span>
        {scale > 0 && (
          <span className="mcal2-scale num">
            {p.limit > 0 ? 'Target' : 'Typical'} {p.fmt(scale)}/d
          </span>
        )}
      </div>

      <div className="mcal2-foot">
        <div className="mcal2-sel">
          <b>{sel === today ? 'Today' : selDate.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</b>
          <span className="num">
            {selSpend > 0 ? `${p.fmt(selSpend)} · ${selCount} spend${selCount === 1 ? '' : 's'}` : 'No everyday spends'}
            {selFixed > 0 ? ` · ${p.fmt(selFixed)} fixed` : ''}
          </span>
        </div>
        {p.limit > 0 && (
          <div className="mcal2-left">
            <b className={`num ${remaining < 0 ? 'neg' : ''}`}>
              {p.fmt(Math.abs(remaining))} {remaining < 0 ? 'over' : 'left'}
            </b>
            <span className="num">
              {remaining > 0 ? `${p.fmt(dailyLeft)}/day · ${daysLeft === 1 ? 'last day' : `${daysLeft}d`}` : `${daysLeft === 1 ? 'last day' : `${daysLeft} days left`}`}
            </span>
          </div>
        )}
      </div>

      {p.fixed && (
        <button type="button" className="mcal2-fixed" onClick={p.onBudget}>
          <i className="mcal2-fx inline" aria-hidden="true" />
          <span>
            {p.fmt(p.fixed.reserved)} fixed set aside · {p.fixed.paid >= p.fixed.reserved ? 'all paid' : `${p.fmt(p.fixed.paid)} paid`}
          </span>
        </button>
      )}
    </div>
  );
}
