import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { useNav } from '../lib/nav';
import { daysUntil, money, monthKey, monthLabel, nextDayOfMonth, parseISO, todayISO } from '../lib/format';
import { Logo, findBrand, hasLogo } from '../lib/logos';
import { IBack, IChevron } from './Icons';
import { CategoryIllustration } from './ReceiptSheet';
import { TxnRow } from './TxnRow';
import { UtilMatrix } from './UtilMatrix';
import { Empty, Sheet } from './ui';

const addDaysISO = (iso: string, delta: number) => {
  const d = parseISO(iso);
  d.setDate(d.getDate() + delta);
  return todayISO(d);
};

export function SpendingViewSheet({
  open,
  onClose,
  selectedMonth,
}: {
  open: boolean;
  onClose: () => void;
  selectedMonth: string;
}) {
  const { data } = useStore();
  const nav = useNav();
  const { transactions: txns, cards, settings, merchants } = data;
  const cur = settings.currency;
  const hide = settings.hideAmounts;
  const fmt = (n: number) => money(n, cur, { hide, decimals: false });

  const today = todayISO();
  const [weekOffset, setWeekOffset] = useState(0);
  const [selDay, setSelDay] = useState(today);

  const monthStats = useMemo(() => {
    let month = 0;
    for (const t of txns) {
      if (monthKey(t.date) === selectedMonth) month += t.amount;
    }
    return { month };
  }, [txns, selectedMonth]);

  const weekDays = useMemo(() => {
    const end = addDaysISO(today, weekOffset * 7);
    return Array.from({ length: 7 }, (_, i) => {
      const iso = addDaysISO(end, i - 6);
      const d = parseISO(iso);
      const list = txns.filter((t) => t.date === iso);
      const total = list.reduce((a, t) => a + t.amount, 0);
      return {
        iso,
        wd: d.toLocaleDateString(undefined, { weekday: 'narrow' }),
        dom: d.getDate(),
        total,
        list,
      };
    });
  }, [txns, today, weekOffset]);

  const activeDay = weekDays.find((d) => d.iso === selDay) ?? weekDays[weekDays.length - 1];
  const maxDay = Math.max(...weekDays.map((d) => d.total), 1);
  const topDayCat = useMemo(() => {
    if (!activeDay.list.length) return 'Food & Dining';
    return [...activeDay.list].sort((a, b) => b.amount - a.amount)[0].category;
  }, [activeDay]);

  const weekRangeLabel = `${parseISO(weekDays[0].iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} — ${parseISO(weekDays[6].iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  const activeDayHeading =
    activeDay.iso === today
      ? 'Today'
      : activeDay.iso === addDaysISO(today, -1)
        ? 'Yesterday'
        : parseISO(activeDay.iso).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
  const monthPct = monthStats.month > 0 ? Math.round((activeDay.total / monthStats.month) * 100) : 0;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Spending"
    >
      <div className="stack-lg">
        {/* Daily Rhythm Blue Bento */}
        <div className="rhythm-card">
          <div className="rhythm-head">
            <div>
              <span className="label-xs">Your daily rhythm</span>
              <div className="rhythm-day">{activeDayHeading}</div>
              <div className="rhythm-amt num">{fmt(activeDay.total)}</div>
              <div className="rhythm-sub">
                {activeDay.list.length} {activeDay.list.length === 1 ? 'purchase' : 'purchases'}
                {monthStats.month > 0 ? ` · ${monthPct}% of this month` : ''}
              </div>
            </div>
            <div className="rhythm-art" key={topDayCat}>
              <CategoryIllustration category={topDayCat} size={62} />
            </div>
          </div>

          <div className="rhythm-bars" role="radiogroup" aria-label="Daily spending bars">
            {weekDays.map((d) => {
              const on = d.iso === activeDay.iso;
              const hPct = d.total > 0 ? Math.max(16, Math.round((d.total / maxDay) * 100)) : 8;
              return (
                <button
                  key={d.iso}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={`rhythm-col ${on ? 'on' : ''}`}
                  onClick={() => setSelDay(d.iso)}
                >
                  <span className="rhythm-track">
                    <span className={`rhythm-bar ${d.total === 0 ? 'zero' : ''}`} style={{ height: `${hPct}%` }} />
                  </span>
                  <span className="rhythm-wd">{d.wd}</span>
                  <span className="rhythm-dom num">{d.dom}</span>
                </button>
              );
            })}
          </div>

          <div className="rhythm-pager">
            <button
              type="button"
              className="rhythm-step"
              aria-label="Previous week"
              onClick={() => {
                const next = weekOffset - 1;
                setWeekOffset(next);
                setSelDay(addDaysISO(today, next * 7));
              }}
            >
              <IBack width={14} />
            </button>
            <span>{weekRangeLabel}</span>
            <button
              type="button"
              className="rhythm-step"
              aria-label="Next week"
              disabled={weekOffset >= 0}
              onClick={() => {
                const next = Math.min(0, weekOffset + 1);
                setWeekOffset(next);
                setSelDay(addDaysISO(today, next * 7));
              }}
            >
              <IChevron width={14} />
            </button>
          </div>
        </div>

        {/* Day purchases */}
        <section>
          <div className="section-label">
            <span>{activeDayHeading} purchases</span>
            <button
              type="button"
              className="link"
              onClick={() => {
                onClose();
                nav.go('spends');
              }}
            >
              All spends <IChevron width={13} />
            </button>
          </div>
          {activeDay.list.length > 0 ? (
            <div className="group">
              {activeDay.list.map((t) => (
                <TxnRow key={t.id} t={t} cards={cards} merchants={merchants} settings={settings} onClick={() => nav.openReceipt(t)} />
              ))}
            </div>
          ) : (
            <div className="card pad foot muted center">No purchases logged on this day.</div>
          )}
        </section>

      </div>
    </Sheet>
  );
}

export function CardDuesViewSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data } = useStore();
  const nav = useNav();
  const { cards, transactions: txns, settings, merchants, logos } = data;
  const hide = settings.hideAmounts;
  const fmt = (n: number) => money(n, settings.currency, { hide, decimals: false });
  const curMonth = monthKey(todayISO());

  const credit = useMemo(() => cards.filter((c) => c.kind === 'credit'), [cards]);
  const cardModels = useMemo(
    () =>
      credit
        .map((c) => {
          const due = c.dueDay ? nextDayOfMonth(c.dueDay) : null;
          const days = due ? daysUntil(due) : null;
          const over = c.overdue ?? 0;
          const owed = (c.totalDue ?? 0) + over;
          const monthSpends = txns.filter((t) => t.payment.type === 'card' && t.payment.cardId === c.id && monthKey(t.date) === curMonth);
          const monthTotal = monthSpends.reduce((a, t) => a + t.amount, 0);
          const shortName = (c.name || c.bank).split(/\s+/)[0].slice(0, 7);
          return { c, due, days, owed, over, monthSpends, monthTotal, shortName };
        })
        .filter((m) => m.monthTotal > 0),
    [credit, txns, curMonth],
  );

  const [selectedId, setSelectedId] = useState<string>('');
  const activeCard = cardModels.find((m) => m.c.id === selectedId) ?? cardModels[0];

  const anyDues = cardModels.some((m) => m.owed > 0);
  const maxBarVal = Math.max(...cardModels.map((m) => (anyDues ? m.owed : m.monthTotal)), 1);

  const openCards = () => {
    onClose();
    nav.go('cards');
  };

  const renderCardLogo = () => {
    if (!activeCard) return null;
    const { c } = activeCard;
    if (hasLogo(c.bank, logos)) return <Logo name={c.bank} />;
    const matched = findBrand(c.bank) ?? findBrand(c.name);
    if (matched && hasLogo(matched, logos)) return <Logo name={matched} />;
    if (c.network && c.network !== 'Other' && hasLogo(c.network, logos)) return <Logo name={c.network} />;
    return <span className="rhythm-logo-text">{(c.bank || c.name).slice(0, 4).toUpperCase()}</span>;
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Card dues"
      actions={
        <button type="button" className="textbtn bold" onClick={openCards}>
          Cards
        </button>
      }
    >
      <div className="stack-lg">
        {activeCard ? (
          <>
            <div className="rhythm-card rhythm-peach">
              <div className="rhythm-head">
                <div>
                  <span className="label-xs">Your card rhythm</span>
                  <div className="rhythm-day">
                    {activeCard.c.name || activeCard.c.bank} · ••{activeCard.c.last4}
                  </div>
                  <div className="rhythm-amt num">{fmt(activeCard.owed)}</div>
                  <div className="rhythm-sub">
                    {activeCard.over > 0
                      ? `${fmt(activeCard.over)} overdue`
                      : activeCard.owed > 0 && activeCard.due
                        ? `Due ${activeCard.due.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} (${activeCard.days === 0 ? 'today' : activeCard.days === 1 ? 'tomorrow' : `in ${activeCard.days}d`})`
                        : 'No dues'}
                    {` · ${fmt(activeCard.monthTotal)} spent this month`}
                  </div>
                </div>

                <div key={activeCard.c.id} className="rhythm-bank-logo rhythm-art" aria-hidden="true">
                  {renderCardLogo()}
                </div>
              </div>

              <div
                className="rhythm-bars"
                style={{ gridTemplateColumns: `repeat(${Math.max(1, cardModels.length)}, minmax(0, 1fr))` }}
                role="radiogroup"
                aria-label="Credit card dues rhythm"
              >
                {cardModels.map((m) => {
                  const on = m.c.id === activeCard.c.id;
                  const val = anyDues ? m.owed : m.monthTotal;
                  const hPct = val > 0 ? Math.max(18, Math.round((val / maxBarVal) * 100)) : 8;
                  return (
                    <button
                      key={m.c.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className={`rhythm-col ${on ? 'on' : ''}`}
                      onClick={() => setSelectedId(m.c.id)}
                    >
                      <span className="rhythm-track">
                        <span className={`rhythm-bar ${val === 0 ? 'zero' : ''}`} style={{ height: `${hPct}%` }} />
                      </span>
                      <span className="rhythm-wd ellipsis" style={{ maxWidth: '100%' }}>{m.shortName}</span>
                      <span className="rhythm-dom card-last4 num">{m.c.last4}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <section>
              <div className="section-label">
                <span>
                  {activeCard.c.name || activeCard.c.bank} · {monthLabel(curMonth, true)} spends
                </span>
                <span className="muted num" style={{ textTransform: 'none', letterSpacing: 0 }}>
                  {activeCard.monthSpends.length} {activeCard.monthSpends.length === 1 ? 'spend' : 'spends'} · {fmt(activeCard.monthTotal)}
                </span>
              </div>
              {activeCard.monthSpends.length > 0 ? (
                <div className="group">
                  {activeCard.monthSpends.map((t) => (
                    <TxnRow
                      key={t.id}
                      t={t}
                      cards={cards}
                      merchants={merchants}
                      settings={settings}
                      showDate
                      highlighted={nav.highlightedTxnId === t.id}
                      onClick={() => nav.openReceipt(t)}
                    />
                  ))}
                </div>
              ) : (
                <div className="card pad foot muted center">
                  No spends on {activeCard.c.name || activeCard.c.bank} in {monthLabel(curMonth)}.
                </div>
              )}
            </section>

            <section>
              <div className="section-label">
                Card utilisation
                <button type="button" className="link" onClick={openCards}>
                  Manage <IChevron width={13} />
                </button>
              </div>
              <UtilMatrix cards={cards} txns={txns} fmt={fmt} onOpen={openCards} />
            </section>
          </>
        ) : credit.length > 0 ? (
          <>
            <div className="card pad foot muted center">
              No credit card spends logged in {monthLabel(curMonth)}.
            </div>
            <section>
              <div className="section-label">
                Card utilisation
                <button type="button" className="link" onClick={openCards}>
                  Manage <IChevron width={13} />
                </button>
              </div>
              <UtilMatrix cards={cards} txns={txns} fmt={fmt} onOpen={openCards} />
            </section>
          </>
        ) : (
          <Empty
            icon="💳"
            title="No credit cards yet"
            text="Add your credit cards to monitor due dates, card rhythm, and daily utilisation."
            action={
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  onClose();
                  nav.goAdd('card');
                }}
              >
                Add card
              </button>
            }
          />
        )}
      </div>
    </Sheet>
  );
}
