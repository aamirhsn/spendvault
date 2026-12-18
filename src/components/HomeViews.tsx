import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { useNav } from '../lib/nav';
import { CATEGORIES } from '../lib/categories';
import { addMonths, daysUntil, money, monthKey, monthLabel, nextDayOfMonth, parseISO, todayISO } from '../lib/format';
import { Logo, hasLogo } from '../lib/logos';
import { Bars, type Point } from './Charts';
import { budgetColor, fixedCats } from './Budgets';
import { categoryColor } from './CatIcon';
import { IBack, IChevron, IEdit } from './Icons';
import { CategoryIllustration } from './ReceiptSheet';
import { TickSlider } from './TickSlider';
import { TxnRow } from './TxnRow';
import { UtilMatrix } from './UtilMatrix';
import { Empty, Sheet, Toggle, toast } from './ui';

const addDaysISO = (iso: string, delta: number) => {
  const d = parseISO(iso);
  d.setDate(d.getDate() + delta);
  return todayISO(d);
};

const POCKET_THEMES: Record<string, { bg: string; darkBg: string; ink: string; accent: string }> = {
  'Food & Dining': { bg: '#ffe5be', darkBg: '#463218', ink: '#3b240c', accent: '#ea6f35' },
  Groceries: { bg: '#d2ebd9', darkBg: '#1c3e29', ink: '#12311f', accent: '#1fb36b' },
  Shopping: { bg: '#fcdce6', darkBg: '#492030', ink: '#421626', accent: '#ec4899' },
  Travel: { bg: '#d4e7fc', darkBg: '#183352', ink: '#122a4a', accent: '#2a7de1' },
  Fuel: { bg: '#ffe0db', darkBg: '#4a231e', ink: '#421712', accent: '#ef4444' },
  'Bills & Utilities': { bg: '#fef0c7', darkBg: '#443714', ink: '#3d2f0a', accent: '#d97706' },
  Entertainment: { bg: '#fff1b8', darkBg: '#443b15', ink: '#3a3008', accent: '#8b5cf6' },
  Subscriptions: { bg: '#dfe3ff', darkBg: '#232852', ink: '#1c214a', accent: '#6366f1' },
  Health: { bg: '#ffdce4', darkBg: '#4a1f2b', ink: '#421320', accent: '#f43f5e' },
  'Personal Care': { bg: '#f8dcff', darkBg: '#42204a', ink: '#3a1542', accent: '#d946ef' },
  Education: { bg: '#d4efff', darkBg: '#18384a', ink: '#102e40', accent: '#0ea5e9' },
  Rent: { bg: '#d2f4ee', darkBg: '#184039', ink: '#0f332d', accent: '#14b8a6' },
  Investments: { bg: '#d3f4e2', darkBg: '#1a3f2c', ink: '#113322', accent: '#0f9d58' },
  'EMI & Loans': { bg: '#e4e8ee', darkBg: '#2a303a', ink: '#1e242e', accent: '#64748b' },
  'Gifts & Donations': { bg: '#ffdbe3', darkBg: '#4a1f29', ink: '#42141e', accent: '#e11d48' },
  Transfers: { bg: '#d5f3ef', darkBg: '#183f3a', ink: '#10332e', accent: '#0d9488' },
  Other: { bg: '#ffd8c2', darkBg: '#492a1b', ink: '#361e14', accent: '#f97316' },
};

const CORE_POCKETS = ['Food & Dining', 'Groceries', 'Shopping', 'Travel', 'Bills & Utilities', 'Entertainment'];

function niceSliderMax(current: number, monthlyBudget: number) {
  const base = Math.max(20000, current * 2, monthlyBudget || 0);
  if (base <= 25000) return 25000;
  if (base <= 50000) return 50000;
  if (base <= 100000) return 100000;
  return Math.ceil(base / 50000) * 50000;
}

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
  const { data, updateSettings } = useStore();
  const nav = useNav();
  const { transactions: txns, cards, settings, merchants } = data;
  const cur = settings.currency;
  const hide = settings.hideAmounts;
  const fmt = (n: number) => money(n, cur, { hide, decimals: false });
  const fmtC = (n: number) => money(n, cur, { hide, compact: true });

  const today = todayISO();
  const [weekOffset, setWeekOffset] = useState(0);
  const [selDay, setSelDay] = useState(today);
  const [showAllPockets, setShowAllPockets] = useState(false);
  const [editCat, setEditCat] = useState<string | null>(null);
  const [draftLimit, setDraftLimit] = useState(0);
  const [justSavedCat, setJustSavedCat] = useState<string | null>(null);

  const monthStats = useMemo(() => {
    let month = 0;
    const byCat = new Map<string, number>();
    for (const t of txns) {
      if (monthKey(t.date) === selectedMonth) {
        month += t.amount;
        byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount);
      }
    }
    return { month, byCat };
  }, [txns, selectedMonth]);

  const catBudgets = settings.categoryBudgets ?? {};
  const sumCats = Object.values(catBudgets).reduce((a, v) => a + (v || 0), 0);
  const limitTotal = settings.monthlyBudget || sumCats;
  const fixed = fixedCats(settings);

  const pocketCategories = useMemo(() => {
    if (showAllPockets) return CATEGORIES.map((c) => c.name);
    const active = new Set<string>([
      ...Object.keys(catBudgets).filter((k) => (catBudgets[k] ?? 0) > 0),
      ...monthStats.byCat.keys(),
      ...CORE_POCKETS,
    ]);
    return CATEGORIES.map((c) => c.name).filter((n) => active.has(n));
  }, [showAllPockets, catBudgets, monthStats.byCat]);

  const monthly = useMemo<Point[]>(() => {
    const totals = new Map<string, number>();
    for (const t of txns) totals.set(monthKey(t.date), (totals.get(monthKey(t.date)) ?? 0) + t.amount);
    return Array.from({ length: 6 }, (_, i) => {
      const k = addMonths(selectedMonth, i - 5);
      return { label: monthLabel(k), tick: monthLabel(k, true), value: totals.get(k) ?? 0 };
    });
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
  const remaining = limitTotal - monthStats.month;

  const openEditor = (catName: string) => {
    setEditCat(catName);
    setDraftLimit(catBudgets[catName] ?? 0);
  };

  const toggleFixed = (name: string) => {
    const next = new Set(fixed);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    updateSettings({ fixedCategories: CATEGORIES.map((c) => c.name).filter((n) => next.has(n)) });
  };

  const saveEditor = async () => {
    if (!editCat) return;
    const next = { ...catBudgets };
    if (draftLimit > 0) next[editCat] = draftLimit;
    else delete next[editCat];
    await updateSettings({ categoryBudgets: next });
    const saved = editCat;
    setEditCat(null);
    setJustSavedCat(saved);
    window.setTimeout(() => setJustSavedCat(null), 900);
    toast(`${saved} budget updated`);
  };

  if (editCat) {
    const theme = POCKET_THEMES[editCat] ?? POCKET_THEMES.Other;
    const oldLimit = catBudgets[editCat] ?? 0;
    const delta = draftLimit - oldLimit;
    const spent = monthStats.byCat.get(editCat) ?? 0;
    const sliderMax = niceSliderMax(Math.max(oldLimit, draftLimit), settings.monthlyBudget);
    const step = sliderMax >= 100000 ? 1000 : 500;
    const isFix = fixed.has(editCat);

    return (
      <Sheet
        open={open}
        onClose={() => {
          setEditCat(null);
          onClose();
        }}
        title={
          <span className="pocket-ed-title">
            <button type="button" className="pocket-ed-back" onClick={() => setEditCat(null)}>
              <IBack width={15} />
            </button>
            <span>Edit budget</span>
          </span>
        }
      >
        <div className="stack-lg pocket-editor">
          {/* Expanded Pastel Hero Card */}
          <div
            className="pocket-hero"
            style={{
              ['--pk-bg' as string]: theme.bg,
              ['--pk-dark' as string]: theme.darkBg,
              ['--pk-ink' as string]: theme.ink,
            }}
          >
            <div className="pocket-hero-left">
              <div className="pocket-hero-name">{editCat}</div>
              <div className="pocket-hero-sub">Monthly limit</div>
              <div className="pocket-hero-amt num">{draftLimit > 0 ? fmt(draftLimit) : fmt(0)}</div>
            </div>
            <div className="pocket-hero-art">
              <CategoryIllustration category={editCat} size={78} />
            </div>
          </div>

          {/* Tick-Bar Slider */}
          <div className="pocket-slider-box">
            <div className="row between" style={{ marginBottom: 10 }}>
              <span style={{ fontWeight: 700, fontSize: 15 }}>Monthly limit</span>
              {delta !== 0 ? (
                <span className={`pocket-delta num ${delta > 0 ? 'pos' : 'warn'}`}>
                  {delta > 0 ? `+${fmt(delta)}` : `−${fmt(Math.abs(delta))}`}
                </span>
              ) : (
                <span className="foot muted">Drag slider</span>
              )}
            </div>

            <TickSlider
              value={draftLimit}
              min={0}
              max={sliderMax}
              step={step}
              accent={theme.accent || categoryColor(editCat)}
              formatLabel={fmtC}
              onChange={setDraftLimit}
              ariaLabel={`${editCat} monthly budget`}
            />

            <div className="pocket-presets">
              {[0, Math.round(sliderMax * 0.1), Math.round(sliderMax * 0.2), Math.round(sliderMax * 0.4)].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`pocket-preset ${draftLimit === preset ? 'on' : ''}`}
                  onClick={() => setDraftLimit(preset)}
                >
                  {preset === 0 ? 'No limit' : fmtC(preset)}
                </button>
              ))}
            </div>
          </div>

          {/* Supporting info rows (matching Edit pocket screen) */}
          <div className="group">
            <div className="cell">
              <span className="grow">
                <div className="t" style={{ fontWeight: 600 }}>Spent in {monthLabel(selectedMonth, true)}</div>
                <div className="st">
                  {draftLimit > 0
                    ? draftLimit - spent >= 0
                      ? `${fmt(draftLimit - spent)} remaining`
                      : `${fmt(spent - draftLimit)} over limit`
                    : 'No category limit set'}
                </div>
              </span>
              <span className="amt num">{fmt(spent)}</span>
            </div>
            <div className="cell">
              <span className="grow">
                <div className="t" style={{ fontWeight: 600 }}>Fixed monthly cost</div>
                <div className="st">Set aside first in daily safe-to-spend</div>
              </span>
              <Toggle on={isFix} onChange={() => toggleFixed(editCat)} label={`Fixed monthly cost for ${editCat}`} />
            </div>
          </div>

          <button type="button" className="rcpt-done-btn" onClick={saveEditor}>
            Save changes →
          </button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Spending"
      actions={
        <button type="button" className="textbtn bold" onClick={onEditBudgets}>
          {limitTotal ? 'All limits' : 'Set total'}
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

        {/* Mintday Pockets Grid: Category Budgets */}
        <section>
          <div className="section-label">
            <span>Category budgets</span>
            <button type="button" className="link" onClick={() => setShowAllPockets((v) => !v)}>
              {showAllPockets ? 'Show fewer' : 'All categories'} <IChevron width={13} />
            </button>
          </div>

          <div className="pocket-grid">
            {pocketCategories.map((name) => {
              const theme = POCKET_THEMES[name] ?? POCKET_THEMES.Other;
              const limit = catBudgets[name] ?? 0;
              const spent = monthStats.byCat.get(name) ?? 0;
              const pct = limit > 0 ? Math.min(100, (spent / limit) * 100) : 0;
              return (
                <button
                  key={name}
                  type="button"
                  className={`pocket-card ${justSavedCat === name ? 'saved-pop' : ''}`}
                  style={{
                    ['--pk-bg' as string]: theme.bg,
                    ['--pk-dark' as string]: theme.darkBg,
                    ['--pk-ink' as string]: theme.ink,
                    ['--pk-acc' as string]: theme.accent,
                  }}
                  onClick={() => openEditor(name)}
                >
                  <div className="pocket-card-top">
                    <span className="ellipsis">{name}</span>
                    <span className="pocket-arrow" aria-hidden="true">↗</span>
                  </div>

                  <div className="pocket-card-mid">
                    <div className="pocket-card-amt num">{limit > 0 ? fmtC(limit) : 'Set limit'}</div>
                    <div className="pocket-card-spent num">{spent > 0 ? `${fmtC(spent)} spent` : 'Tap to adjust'}</div>
                  </div>

                  <div className="pocket-card-art">
                    <CategoryIllustration category={name} size={46} />
                  </div>

                  {limit > 0 && (
                    <div className="pocket-card-bar">
                      <div style={{ width: `${pct}%`, background: spent > limit ? 'var(--red)' : theme.accent }} />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </section>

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
  const { cards, transactions: txns, settings, merchants, logos } = data;
  const hide = settings.hideAmounts;
  const fmt = (n: number) => money(n, settings.currency, { hide, decimals: false });
  const curMonth = monthKey(todayISO());

  const credit = useMemo(() => cards.filter((c) => c.kind === 'credit'), [cards]);
  const cardModels = useMemo(
    () =>
      credit.map((c) => {
        const due = c.dueDay ? nextDayOfMonth(c.dueDay) : null;
        const days = due ? daysUntil(due) : null;
        const over = c.overdue ?? 0;
        const owed = (c.totalDue ?? 0) + over;
        const monthSpends = txns.filter((t) => t.payment.type === 'card' && t.payment.cardId === c.id && monthKey(t.date) === curMonth);
        const monthTotal = monthSpends.reduce((a, t) => a + t.amount, 0);
        const shortName = (c.name || c.bank).split(/\s+/)[0].slice(0, 7);
        return { c, due, days, owed, over, monthSpends, monthTotal, shortName };
      }),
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
    if (hasLogo(c.bank, logos)) return <Logo name={c.bank} preferMark />;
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
