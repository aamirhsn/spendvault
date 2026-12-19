import { useMemo, useState } from 'react';
import type { Transaction } from '../lib/types';
import { parseISO, todayISO } from '../lib/format';

type Fmt = (n: number) => string;

/* Plain, minimal month calendar heatmap for the top of Home.
   Only shows the month title, circular green density tiles for everyday spending,
   and the tapped date's spend number when selected. */

const levelOf = (r: number) => (r <= 0 ? 0 : r <= 0.5 ? 1 : r <= 1 ? 2 : r <= 1.5 ? 3 : r <= 2.5 ? 4 : 5);

export function MonthCal(p: {
  txns: Transaction[];
  isFixed: (category: string) => boolean;
  limit: number;
  fmt: Fmt;
}) {
  const today = todayISO();
  const [sel, setSel] = useState<string | null>(null);
  const now = parseISO(today);
  const y = now.getFullYear();
  const m = now.getMonth();
  const dim = new Date(y, m + 1, 0).getDate();
  const dom = now.getDate();
  const monthKey = today.slice(0, 7);

  const { daily, scale } = useMemo(() => {
    const daily = new Map<string, number>();
    const recent: number[] = [];
    const from60 = todayISO(new Date(y, m, dom - 60));
    const recentDaily = new Map<string, number>();
    for (const t of p.txns) {
      if (p.isFixed(t.category)) continue;
      if (t.date.startsWith(monthKey)) {
        daily.set(t.date, (daily.get(t.date) ?? 0) + t.amount);
      }
      if (t.date >= from60 && t.date <= today) recentDaily.set(t.date, (recentDaily.get(t.date) ?? 0) + t.amount);
    }
    for (const v of recentDaily.values()) if (v > 0) recent.push(v);
    recent.sort((a, b) => a - b);
    const scale = p.limit > 0 ? p.limit / dim : recent[Math.floor(recent.length / 2)] ?? 0;
    return { daily, scale };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.txns, p.limit, monthKey, today]);

  const lead = (new Date(y, m, 1).getDay() + 6) % 7;
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: dim }, (_, i) => i + 1)];
  const iso = (d: number) => `${monthKey}-${String(d).padStart(2, '0')}`;
  const monthName = now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const selSpend = sel ? daily.get(sel) ?? 0 : 0;

  return (
    <div className="card mcal2">
      <div className="mcal2-plain-head">
        <span className="mcal2-plain-month">{monthName}</span>
        {sel && (
          <span className="mcal2-sel-chip num">
            {sel === today ? 'Today' : parseISO(sel).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
            {' · '}
            <b>{p.fmt(selSpend)}</b>
          </span>
        )}
      </div>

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
              onClick={() => setSel((cur) => (cur === key ? null : key))}
              aria-label={`${d} ${monthName}: ${p.fmt(v)}`}
            >
              <span>{d}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
