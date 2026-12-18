import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { useNav } from '../lib/nav';
import { addMonths, daysUntil, money, monthKey, monthLabel, nextDayOfMonth, parseISO, todayISO } from '../lib/format';
import { Bars, type Point } from './Charts';
import { budgetColor } from './Budgets';
import { CatIcon } from './CatIcon';
import { IBack, IChevron, IEdit } from './Icons';
import { Insights, buildInsights } from './Pulse';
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
  onEditBudgets,
}: {
  open: boolean;
  onClose: () => void;
  selectedMonth: string;
  onEditBudgets: () => void;
}) {
  const { data } = useStore();
  const nav = useNav();
  const { transactions: txns, cards, giftCards, settings, merchants } = data;
  const cur = settings.currency;
  const hide = settings.hideAmounts;
  const fmt = (n: number) => money(n, cur, { hide, decimals: false });
  const fmtC = (n: number) => money(n, cur, { hide, compact: true });

  const today = todayISO();
  const [weekOffset, setWeekOffset] = useState(0);
  const [selDay, setSelDay] = useState(today);

  const monthStats = useMemo(() => {
    const prevMonth = addMonths(selectedMonth, -1);
    const dom = selectedMonth === monthKey(today) ? Number(today.slice(8, 10)) : 31;
    let month = 0;
    let lastToDate = 0;
    const byCat = new Map<string, number>();
    for (const t of txns) {
      const mk = monthKey(t.date);
      if (mk === selectedMonth) {
        month += t.amount;
        byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount);
      } else if (mk === prevMonth && Number(t.date.slice(8, 10)) <= dom) {
        lastToDate += t.amount;
      }
    }
    const cats = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
    return { month, lastToDate, byCat, top: cats[0], cats };
  }, [txns, selectedMonth, today]);

  const catBudgets = Object.entries(settings.categoryBudgets ?? {})
    .filter(([, v]) => v > 0)
    .map(([name, limit]) => ({ name, limit, spent: monthStats.byCat.get(name) ?? 0 }))
    .sort((a, b) => b.spent / b.limit - a.spent / a.limit);
  const limitTotal = settings.monthlyBudget || catBudgets.reduce((a, b) => a + b.limit, 0);

  const dues = useMemo(
    () =>
      cards
        .filter((c) => c.kind === 'credit' && c.dueDay && ((c.totalDue ?? 0) > 0 || (c.overdue ?? 0) > 0))
        .map((c) => ({ c, due: nextDayOfMonth(c.dueDay!), days: daysUntil(nextDayOfMonth(c.dueDay!)), owed: (c.totalDue ?? 0) + (c.overdue ?? 0) }))
        .sort((a, b) => (b.c.overdue ?? 0) - (a.c.overdue ?? 0) || a.days - b.days),
    [cards],
  );

  const insights = useMemo(
    () =>
      buildInsights({
        txns,
        giftCards,
        dues,
        monthTotal: monthStats.month,
        lastToDate: monthStats.lastToDate,
        top: monthStats.top,
        fmt,
        go: {
          cards: () => {
            onClose();
            nav.go('cards');
          },
          gifts: () => {
            onClose();
            nav.go('gifts');
          },
          spends: () => {
            onClose();
            nav.go('spends');
          },
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [txns, giftCards, dues, monthStats, hide, cur],
  );

  const monthly = useMemo<Point[]>(() => {
    const totals = new Map<string, number>();
    for (const t of txns) totals.set(monthKey(t.date), (totals.get(monthKey(t.date)) ?? 0) + t.amount);
    return Array.from({ length: 6 }, (_, i) => {
      const k = addMonths(selectedMonth, i - 5);
      return { label: monthLabel(k), tick: monthLabel(k, true), value: totals.get(k) ?? 0 };
    });
  }, [txns, selectedMonth]);

  // 7-day Daily Rhythm window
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
    const sorted = [...activeDay.list].sort((a, b) => b.amount - a.amount);
    return sorted[0].category;
  }, [activeDay]);

  const weekRangeLabel = `${parseISO(weekDays[0].iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} — ${parseISO(weekDays[6].iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  const activeDayHeading =
    activeDay.iso === today
      ? 'Today'
      : activeDay.iso === addDaysISO(today, -1)
        ? 'Yesterday'
        : parseISO(activeDay.iso).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
  const monthPct = monthStats.month > 0 ? Math.round((activeDay.total / monthStats.month) * 100) : 0;
  const remaining = limitTotal - monthStats.month;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Spending"
      actions={
        <button type="button" className="textbtn bold" onClick={onEditBudgets}>
          {limitTotal ? 'Budgets' : 'Set budget'}
        </button>
      }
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

        {/* Monthly budget bar */}
        <div className="card pad">
          <div className="row between">
            <div>
              <div className="label-xs">Monthly spending · {monthLabel(selectedMonth, true)}</div>
              <div className="mcal-total num" style={{ marginTop: 4 }}>{fmt(monthStats.month)}</div>
            </div>
            <button type="button" className="rhythm-budget-pill" onClick={onEditBudgets}>
              <span>{limitTotal > 0 ? `Budget ${fmt(limitTotal)}` : 'Set budget'}</span>
              <IEdit width={12} />
            </button>
          </div>
          {limitTotal > 0 && (
            <>
              <div className="bar thick" style={{ marginTop: 12 }}>
                <div
                  style={{
                    width: `${Math.min(100, (monthStats.month / limitTotal) * 100)}%`,
                    background: budgetColor((monthStats.month / limitTotal) * 100),
                  }}
                />
              </div>
              <div className="foot muted" style={{ marginTop: 8 }}>
                {remaining >= 0 ? `${fmt(remaining)} left in your budget` : `${fmt(Math.abs(remaining))} over your budget`}
              </div>
            </>
          )}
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

        {/* Insights (moved from Home to Spending view) */}
        <section>
          <div className="section-label">Insights</div>
          <Insights items={insights} />
        </section>

        {/* Category budgets if set */}
        {catBudgets.length > 0 && (
          <section>
            <div className="section-label">
              Category budgets
              <button type="button" className="link" onClick={onEditBudgets}>
                Edit <IChevron width={13} />
              </button>
            </div>
            <div className="card">
              {catBudgets.map((b) => {
                const p = (b.spent / b.limit) * 100;
                return (
                  <div key={b.name} className="cell" style={{ ['--inset' as string]: '68px' }}>
                    <CatIcon name={b.name} size={40} />
                    <span className="grow">
                      <div className="t ellipsis" style={{ fontWeight: 500 }}>{b.name}</div>
                      <div className="bud-prog">
                        <div className="bar">
                          <div style={{ width: `${Math.min(100, Math.max(p, p > 0 ? 3 : 0))}%`, background: budgetColor(p) }} />
                        </div>
                        <span style={{ color: p > 100 ? 'var(--red)' : undefined }}>{p.toFixed(0)}%</span>
                      </div>
                    </span>
                    <span className="amt-col">
                      <div className="a" style={{ color: b.limit - b.spent < 0 ? 'var(--red)' : undefined }}>{fmt(Math.abs(b.limit - b.spent))}</div>
                      <div className="b">{b.limit - b.spent >= 0 ? `left of ${fmt(b.limit)}` : `over ${fmt(b.limit)}`}</div>
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 6-month trend */}
        <section>
          <div className="section-label">Last 6 months</div>
          <div className="card pad" style={{ paddingTop: 26 }}>
            <Bars data={monthly} format={fmtC} highlight={monthly.length - 1} height={128} />
          </div>
        </section>
      </div>
    </Sheet>
  );
}

export function CardDuesViewSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data } = useStore();
  const nav = useNav();
  const { cards, transactions: txns, settings } = data;
  const hide = settings.hideAmounts;
  const fmt = (n: number) => money(n, settings.currency, { hide, decimals: false });

  const credit = useMemo(() => cards.filter((c) => c.kind === 'credit'), [cards]);
  const dues = useMemo(
    () =>
      credit
        .filter((c) => (c.totalDue ?? 0) > 0 || (c.overdue ?? 0) > 0 || !!c.dueDay)
        .map((c) => {
          const due = c.dueDay ? nextDayOfMonth(c.dueDay) : null;
          const days = due ? daysUntil(due) : null;
          const owed = (c.totalDue ?? 0) + (c.overdue ?? 0);
          return { c, due, days, owed, over: c.overdue ?? 0 };
        })
        .sort((a, b) => b.over - a.over || (a.days ?? 99) - (b.days ?? 99) || b.owed - a.owed),
    [credit],
  );

  const totalDue = credit.reduce((a, c) => a + (c.totalDue ?? 0) + (c.overdue ?? 0), 0);
  const totalOverdue = credit.reduce((a, c) => a + (c.overdue ?? 0), 0);

  const openCards = () => {
    onClose();
    nav.go('cards');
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
        {/* Peach Dues Summary */}
        <div className="dues-hero">
          <div className="row between">
            <span className="label-xs">Total bills due</span>
            {totalOverdue > 0 && <span className="pill bad">{fmt(totalOverdue)} overdue</span>}
          </div>
          <div className="dues-hero-amt num">{fmt(totalDue)}</div>
          <div className="foot" style={{ opacity: 0.78 }}>
            {credit.length
              ? `Across ${credit.length} credit card${credit.length === 1 ? '' : 's'}`
              : 'Add a credit card to track statements, due dates and utilisation'}
          </div>
        </div>

        {/* Upcoming bills */}
        {dues.length > 0 ? (
          <section>
            <div className="section-label">Upcoming &amp; active bills</div>
            <div className="group">
              {dues.map(({ c, due, days, owed, over }) => (
                <button key={c.id} type="button" className="cell" onClick={openCards}>
                  <span className="grow">
                    <div className="t ellipsis" style={{ fontWeight: 600 }}>
                      {c.name || c.bank} <span className="muted" style={{ fontWeight: 400 }}>••{c.last4}</span>
                    </div>
                    <div className="st">
                      {over > 0
                        ? `Overdue ${fmt(over)}`
                        : due
                          ? `${due.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · ${days === 0 ? 'due today' : days === 1 ? 'due tomorrow' : `in ${days} days`}`
                          : 'Set due date in Cards'}
                    </div>
                  </span>
                  <span className="amt-col">
                    <div className={`a ${over > 0 ? 'neg' : ''}`}>{owed > 0 ? fmt(owed) : 'Paid'}</div>
                    <div className="b">{owed > 0 ? (over > 0 ? 'Pay now' : 'Total due') : 'No balance'}</div>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <Empty
            icon="💳"
            title="No credit cards yet"
            text="Add your credit cards to monitor due dates and daily utilisation."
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

        {/* Card Utilisation Matrix (moved from Home to Card Dues view) */}
        {credit.length > 0 && (
          <section>
            <div className="section-label">
              Card utilisation
              <button type="button" className="link" onClick={openCards}>
                Manage <IChevron width={13} />
              </button>
            </div>
            <UtilMatrix cards={cards} txns={txns} fmt={fmt} onOpen={openCards} />
          </section>
        )}
      </div>
    </Sheet>
  );
}
