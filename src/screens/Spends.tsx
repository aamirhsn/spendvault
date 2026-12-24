import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { useNav } from '../lib/nav';
import { CATEGORIES, isCustomCategory } from '../lib/categories';
import { addMonths, money, monthKey, monthLabel, prettyDate, todayISO } from '../lib/format';
import { txnEffectiveAmount } from '../lib/gc';
import { useDeleteSpend, TxnRow, paymentLabel } from '../components/TxnRow';
import { IBack, IChevron, IMessage, ISearch } from '../components/Icons';
import { Empty, CBtn } from '../components/ui';

export function Spends() {
  const { data } = useStore();
  const nav = useNav();
  const delSpend = useDeleteSpend();
  const { transactions, cards, giftCards, settings } = data;
  const [month, setMonth] = useState<string | 'all'>(monthKey(todayISO()));
  const [cat, setCat] = useState<string | null>(null);
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return transactions.filter(
      (t) =>
        (month === 'all' || monthKey(t.date) === month) &&
        (!cat || t.category === cat) &&
        (!s || [
          t.description,
          t.notes,
          t.channel ?? '',
          t.category,
          paymentLabel(t, cards),
          String(t.amount),
          String(txnEffectiveAmount(t, giftCards)),
          ...t.giftCards.map((u) => {
            const g = giftCards.find((x) => x.id === u.giftCardId);
            return g ? `${g.brand} ${g.source ?? ''}` : '';
          }),
        ].some((x) => x.toLowerCase().includes(s))),
    );
  }, [transactions, cards, giftCards, month, cat, q]);

  const groups = useMemo(() => {
    const m = new Map<string, typeof filtered>();
    for (const t of filtered) m.set(t.date, [...(m.get(t.date) ?? []), t]);
    return [...m.entries()];
  }, [filtered]);

  const total = filtered.reduce((a, t) => a + txnEffectiveAmount(t, giftCards), 0);
  const usedCats = new Set(transactions.map((t) => t.category));
  const fmt = (n: number) => money(n, settings.currency, { hide: settings.hideAmounts });

  return (
    <div className="screen sv-tab">
      <header className="topbar anim-rise">
        <h1>Spends</h1>
        <div className="actions">
          <CBtn variant="glass" size="lg" icon={<IMessage />} label="Add from messages" onClick={() => nav.openMessages()} />
        </div>
      </header>

      <div className="stack-lg">
        {/* Sky-blue Pastel Hero Card matching Home's Spending Bento */}
        <div className="sv-hero-card sv-hero-blue center anim-rise d1">
          <div className="sv-hero-pager">
            <button
              type="button"
              className="sv-hero-step"
              disabled={month === 'all'}
              aria-label="Previous month"
              onClick={() => month !== 'all' && setMonth(addMonths(month, -1))}
            >
              <IBack width={16} />
            </button>
            <button
              type="button"
              className="sv-hero-month"
              onClick={() => setMonth(month === 'all' ? monthKey(todayISO()) : 'all')}
            >
              {month === 'all' ? 'All time' : monthLabel(month)}
            </button>
            <button
              type="button"
              className="sv-hero-step"
              disabled={month === 'all'}
              aria-label="Next month"
              onClick={() => month !== 'all' && setMonth(addMonths(month, 1))}
            >
              <IChevron width={16} />
            </button>
          </div>
          <div className="sv-hero-amt num">{fmt(total)}</div>
          <div className="sv-hero-sub">
            {filtered.length} {filtered.length === 1 ? 'spend' : 'spends'}
            {cat ? ` · ${cat}` : ''}
          </div>
        </div>

        <div className="stack anim-rise d2">
          <div className="search">
            <ISearch />
            <input className="input" placeholder="Search spends, cards, notes…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search spends" />
          </div>

          {usedCats.size > 1 && (
            <div className="chips">
              <button
                type="button"
                className={`chip ${!cat ? 'on' : ''}`}
                onClick={(e) => {
                  setCat(null);
                  e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                }}
              >
                All
              </button>
              {[...CATEGORIES.map((c) => c.name).filter((n) => usedCats.has(n)), ...[...usedCats].filter(isCustomCategory)].map((n) => (
                <button
                  type="button"
                  key={n}
                  className={`chip ${cat === n ? 'on' : ''}`}
                  onClick={(e) => {
                    const next = cat === n ? null : n;
                    setCat(next);
                    e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="anim-rise d3">
          {groups.length === 0 ? (
            <Empty
              icon="🧾"
              title={transactions.length ? 'No results' : 'No spends yet'}
              text={transactions.length ? 'Try another month, category or search.' : 'Log purchases made by card, UPI, cash or gift cards.'}
              action={<button type="button" className="btn primary" onClick={() => nav.newSpend()}>Add spend</button>}
            />
          ) : (
            <div key={`${month}-${cat ?? 'all'}`} className="sp-list-rise">
              {groups.map(([date, list]) => (
                <section key={date}>
                  <div className="date-h">
                    <span>{prettyDate(date)}</span>
                    <span className="num">{fmt(list.reduce((a, t) => a + txnEffectiveAmount(t, giftCards), 0))}</span>
                  </div>
                  <div className="group recent-group">
                    {list.map((t) => (
                      <TxnRow
                        key={t.id}
                        t={t}
                        cards={cards}
                        merchants={data.merchants}
                        settings={settings}
                        highlighted={nav.highlightedTxnId === t.id}
                        onClick={() => nav.openReceipt(t)}
                        onDelete={() => delSpend(t)}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
