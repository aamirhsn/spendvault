import { useMemo, useState } from 'react';
import type { GiftCard, Transaction } from '../lib/types';
import { parseISO, todayISO } from '../lib/format';
import { txnEffectiveAmount } from '../lib/gc';

type Fmt = (n: number) => string;

/* Pure Dot-Matrix month calendar (Option D):
   Stacked month/year + selected everyday spend on the left,
   minimal single-color green density dots on the right. */

const levelOf = (r: number) => (r <= 0 ? 0 : r <= 0.5 ? 1 : r <= 1 ? 2 : r <= 1.5 ? 3 : r <= 2.5 ? 4 : 5);

export function MonthCal(p: {
  txns: Transaction[];
  giftCards?: GiftCard[];
  isFixed: (category: string) => boolean;
  limit: number;
  fmt: Fmt;
}) {
  const today = todayISO();
  const [sel, setSel] = useState(today);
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
    const gcs = p.giftCards ?? [];
    for (const t of p.txns) {
      if (p.isFixed(t.category)) continue;
      const amt = txnEffectiveAmount(t, gcs);
      if (t.date.startsWith(monthKey)) {
        daily.set(t.date, (daily.get(t.date) ?? 0) + amt);
      }
      if (t.date >= from60 && t.date <= today) recentDaily.set(t.date, (recentDaily.get(t.date) ?? 0) + amt);
    }
    for (const v of recentDaily.values()) if (v > 0) recent.push(v);
    recent.sort((a, b) => a - b);
    const scale = p.limit > 0 ? p.limit / dim : recent[Math.floor(recent.length / 2)] ?? 0;
    return { daily, scale };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.txns, p.giftCards, p.limit, monthKey, today]);

  const lead = (new Date(y, m, 1).getDay() + 6) % 7; // Monday-first
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: dim }, (_, i) => i + 1)];
  const iso = (d: number) => `${monthKey}-${String(d).padStart(2, '0')}`;
  const shortMon = now.toLocaleDateString(undefined, { month: 'short' }).toUpperCase();
  const selDate = parseISO(sel);
  const selLabel = sel === today ? 'Today' : selDate.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const selSpend = daily.get(sel) ?? 0;

  return (
    <div className="card mdot-card" role="region" aria-label={`${shortMon} ${y} spending calendar`}>
      <div className="mdot-side">
        <div className="mdot-mon">{shortMon}</div>
        <div className="mdot-yr">{y}</div>
        <div className="mdot-dt">{selLabel}</div>
        <div className="mdot-amt num">{p.fmt(selSpend)}</div>
      </div>

      <div className="mdot-matrix" role="grid" aria-label={`${shortMon} ${y} daily spending dots`}>
        {cells.map((d, i) => {
          if (d == null) return <span key={`e${i}`} className="mdot-empty" />;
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
              className={`mdot-btn${future ? ' fut' : ''}${isToday ? ' today' : ''}${isSel ? ' sel' : ''}`}
              data-l={lvl}
              disabled={future}
              onClick={() => setSel(key)}
              aria-label={`${d} ${shortMon}: ${p.fmt(v)}`}
            />
          );
        })}
      </div>
    </div>
  );
}
