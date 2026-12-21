import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { useNav } from '../lib/nav';
import { daysUntil, money, monthKey, monthLabel, nextDayOfMonth, parseISO, todayISO } from '../lib/format';
import { Logo, findBrand, hasLogo } from '../lib/logos';
import { IBack, IChevron } from './Icons';
import { CategoryIllustration } from './ReceiptSheet';
import { TxnRow } from './TxnRow';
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
          <div className="spending-txns-box">
            {activeDay.list.length > 0 ? (
              <div className="group">
                {activeDay.list.map((t) => (
                  <TxnRow key={t.id} t={t} cards={cards} merchants={merchants} settings={settings} onClick={() => nav.openReceipt(t)} />
                ))}
              </div>
            ) : (
              <div className="spending-empty foot muted center">No purchases logged on this day.</div>
            )}
          </div>
        </section>

      </div>
    </Sheet>
  );
}

function cycleStartISO(statementDay?: number) {
  const now = new Date();
  if (!statementDay) return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const clamp = (y: number, m: number) => Math.min(statementDay, new Date(y, m + 1, 0).getDate());
  let d = new Date(now.getFullYear(), now.getMonth(), clamp(now.getFullYear(), now.getMonth()));
  if (d > now) d = new Date(now.getFullYear(), now.getMonth() - 1, clamp(now.getFullYear(), now.getMonth() - 1));
  d.setDate(d.getDate() + 1);
  return todayISO(d);
}

const fmtShortDate = (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const utilTone = (pct: number) => (pct >= 50 ? 'bad' : pct >= 30 ? 'warn' : 'good');

export function CardDuesViewSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data } = useStore();
  const nav = useNav();
  const { cards, transactions: txns, settings, logos } = data;
  const hide = settings.hideAmounts;
  const fmt = (n: number) => money(n, settings.currency, { hide, decimals: false });
  const fmtC = (n: number) => money(n, settings.currency, { hide, compact: true });
  const curMonth = monthKey(todayISO());

  const credit = useMemo(() => cards.filter((c) => c.kind === 'credit'), [cards]);
  const cardModels = useMemo(
    () =>
      credit.map((c) => {
        const due = c.dueDay ? nextDayOfMonth(c.dueDay) : null;
        const stmt = c.statementDay ? nextDayOfMonth(c.statementDay) : null;
        const days = due ? daysUntil(due) : null;
        const over = c.overdue ?? 0;
        const owed = (c.totalDue ?? 0) + over;
        const cycleFrom = cycleStartISO(c.statementDay);
        const paidThisCycle = !!c.lastPaid && c.lastPaid >= cycleFrom;
        const cycleSpends = txns
          .filter((t) => t.payment.type === 'card' && t.payment.cardId === c.id && t.date >= cycleFrom)
          .reduce((a, t) => a + Math.max(0, t.amount - t.giftCards.reduce((s, g) => s + g.amount, 0)), 0);
        const used = (paidThisCycle ? 0 : owed) + cycleSpends;
        const limit = c.creditLimit ?? 0;
        const utilPct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
        const monthTotal = txns
          .filter((t) => t.payment.type === 'card' && t.payment.cardId === c.id && monthKey(t.date) === curMonth)
          .reduce((a, t) => a + t.amount, 0);
        const shortName = (c.name || c.bank).split(/\s+/)[0].slice(0, 8);
        return { c, due, stmt, days, owed, over, used, limit, utilPct, monthTotal, shortName };
      }),
    [credit, txns, curMonth],
  );

  const anyDues = cardModels.some((m) => m.owed > 0);
  const [mode, setMode] = useState<'dues' | 'spends'>(anyDues ? 'dues' : 'spends');
  const [selectedId, setSelectedId] = useState<string>('');
  const activeCard = cardModels.find((m) => m.c.id === selectedId) ?? cardModels[0];

  const valOf = (m: (typeof cardModels)[number]) => (mode === 'dues' ? m.owed : m.monthTotal);
  const maxBarVal = Math.max(...cardModels.map(valOf), 1);

  const utilModels = useMemo(
    () =>
      cardModels
        .filter((m) => m.limit > 0)
        .sort((a, b) => {
          const ua = a.over > 0 ? -1 : a.owed > 0 && a.days != null ? a.days : 999;
          const ub = b.over > 0 ? -1 : b.owed > 0 && b.days != null ? b.days : 999;
          return ua - ub || b.utilPct - a.utilPct;
        }),
    [cardModels],
  );
  const totUsed = utilModels.reduce((a, m) => a + m.used, 0);
  const totLim = utilModels.reduce((a, m) => a + m.limit, 0);
  const overallPct = totLim > 0 ? Math.min(100, Math.round((totUsed / totLim) * 100)) : 0;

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
            {/* SECTION 1: COMPACT PEACH CARD RHYTHM (NO TRANSACTION LIST) */}
            <div className="rhythm-card rhythm-peach">
              <div className="rhythm-head">
                <div>
                  <span className="label-xs">Your card rhythm</span>
                  <div className="rhythm-day">
                    {activeCard.c.name || activeCard.c.bank} · ••{activeCard.c.last4}
                  </div>
                  <div className="rhythm-amt num">{fmt(valOf(activeCard))}</div>
                  <div className="rhythm-sub">
                    {mode === 'dues'
                      ? activeCard.over > 0
                        ? `${fmt(activeCard.over)} overdue`
                        : activeCard.owed > 0 && activeCard.due
                          ? `Due ${fmtShortDate(activeCard.due)} (${activeCard.days === 0 ? 'today' : activeCard.days === 1 ? 'tomorrow' : `in ${activeCard.days}d`})`
                          : 'No pending dues'
                      : `${monthLabel(curMonth, true)} spend · ${activeCard.owed > 0 ? `${fmt(activeCard.owed)} due` : 'settled'}`}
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
                aria-label="Credit card rhythm"
              >
                {cardModels.map((m) => {
                  const on = m.c.id === activeCard.c.id;
                  const val = valOf(m);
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

              <div className="rhythm-mode-foot">
                <div className="rhythm-mode-pills" role="tablist" aria-label="Rhythm metric">
                  <button type="button" role="tab" aria-selected={mode === 'dues'} className={mode === 'dues' ? 'on' : ''} onClick={() => setMode('dues')}>
                    Dues
                  </button>
                  <button type="button" role="tab" aria-selected={mode === 'spends'} className={mode === 'spends' ? 'on' : ''} onClick={() => setMode('spends')}>
                    Spends
                  </button>
                </div>
                <span className="rhythm-count">{cardModels.length} card{cardModels.length === 1 ? '' : 's'}</span>
              </div>
            </div>

            {/* SECTION 2: DOT-BAR SCALE UTILISATION WITH DUE DATE INDICATORS */}
            {utilModels.length > 0 ? (
              <div className="util-bento">
                <div className="util-bento-head">
                  <div>
                    <span className="label-xs">Card utilisation</span>
                    <div className="util-bento-amt num">{overallPct}%</div>
                    <div className="util-bento-sub num">{fmtC(totUsed)} of {fmtC(totLim)} limit</div>
                  </div>
                  <span className={`util-bento-badge ${utilTone(overallPct)}`}>
                    {overallPct >= 50 ? 'High' : overallPct >= 30 ? 'Over 30%' : 'Healthy'}
                  </span>
                </div>

                <div className="util-dot-list">
                  {utilModels.map((m) => {
                    const tone = utilTone(m.utilPct);
                    const filled = m.used > 0 ? Math.max(1, Math.round((m.utilPct / 100) * 12)) : 0;
                    const isOver = m.over > 0;
                    const isHot = isOver || (m.owed > 0 && m.days != null && m.days <= 3);
                    const isSoon = !isHot && m.owed > 0 && m.days != null && m.days <= 7;
                    const dueLabel = isOver
                      ? 'Overdue'
                      : m.due
                        ? m.owed > 0 && m.days != null && m.days <= 7
                          ? m.days === 0
                            ? 'Due today'
                            : `Due in ${m.days}d`
                          : `Due ${fmtShortDate(m.due)}`
                        : '';
                    const on = m.c.id === activeCard.c.id;

                    return (
                      <button
                        key={m.c.id}
                        type="button"
                        className={`util-dot-row${on ? ' on' : ''}${isHot ? ' hot' : isSoon ? ' soon' : ''}`}
                        onClick={() => setSelectedId(m.c.id)}
                      >
                        <div className="util-dot-top">
                          <div className="util-dot-meta">
                            <div className="util-dot-name ellipsis">
                              {m.c.bank} {m.c.name}
                            </div>
                            <div className="util-dot-dates">
                              {m.stmt && <span>Stmt {fmtShortDate(m.stmt)}</span>}
                              {m.stmt && dueLabel && <span className="util-sep-dot">·</span>}
                              {dueLabel && (
                                <span className={`util-due-tag${isHot ? ' hot' : isSoon ? ' soon' : ''}`}>
                                  {dueLabel}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className={`util-dot-pct num ${tone}`}>{m.utilPct}%</span>
                        </div>

                        <div className="util-dot-bar" aria-label={`${m.utilPct}% of limit used`}>
                          {Array.from({ length: 12 }, (_, i) => (
                            <i key={i} className={i < filled ? `on ${tone}` : undefined} />
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="card pad foot muted center">
                Add credit limits and due dates in Cards to track utilisation here.
              </div>
            )}
          </>
        ) : (
          <Empty
            icon="💳"
            title="No credit cards yet"
            text="Add your credit cards to monitor due dates, card rhythm, and utilisation."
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
