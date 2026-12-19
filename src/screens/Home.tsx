import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { useNav } from '../lib/nav';
import { addMonths, daysUntil, money, monthKey, monthLabel, nextDayOfMonth, todayISO } from '../lib/format';
import { Bars, type Point } from '../components/Charts';
import { BudgetsSheet, fixedCats } from '../components/Budgets';
import { CategoryBudgetsCard } from '../components/CategoryBudgetsCard';
import { CardDuesViewSheet, SpendingViewSheet } from '../components/HomeViews';
import { MonthCal } from '../components/MonthCal';
import { sortTodos } from '../components/Todos';
import { IChevron, IFace, IMessage, IScan, ISettings } from '../components/Icons';
import { CBtn, NavRow, bioName } from '../components/ui';

function cycleSpend(
  c: { id: string; statementDay?: number },
  txns: { date: string; amount: number; payment: { type: string; cardId?: string }; giftCards: { amount: number }[] }[],
) {
  const now = new Date();
  const sd = c.statementDay;
  let from = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  if (sd) {
    const start = now.getDate() > sd ? new Date(now.getFullYear(), now.getMonth(), sd + 1) : new Date(now.getFullYear(), now.getMonth() - 1, sd + 1);
    from = todayISO(start);
  }
  return txns
    .filter((x) => x.payment.type === 'card' && x.payment.cardId === c.id && x.date >= from)
    .reduce((a, x) => a + x.amount - x.giftCards.reduce((s, g) => s + g.amount, 0), 0);
}

/** Smooth polyline points for the 6-month Spending sparkline card. */
function buildSparkPoints(values: number[], width = 132, height = 38) {
  const max = Math.max(...values, 1);
  const padX = 5;
  const padY = 6;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const pts = values.map((v, i) => {
    const x = padX + (i * innerW) / Math.max(1, values.length - 1);
    const y = padY + (1 - v / max) * innerH;
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  });
  const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ');
  return { d, last: pts[pts.length - 1] };
}

const ArrowUpRight = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 17L17 7" />
    <path d="M8 7h9v9" />
  </svg>
);

/** Fiscus PWA app icon (matches public/icon.svg). */
function FiscusLogo() {
  return (
    <span className="sv-brand-mark" aria-hidden="true">
      <svg viewBox="0 0 1024 1024" width="38" height="38">
        <defs>
          <linearGradient id="sv-c1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ff7a59" /><stop offset="1" stopColor="#ff4d6d" /></linearGradient>
          <linearGradient id="sv-c2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ffa24c" /><stop offset="1" stopColor="#ff7a59" /></linearGradient>
          <linearGradient id="sv-c3" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ffc94a" /><stop offset="1" stopColor="#ffa24c" /></linearGradient>
        </defs>
        <rect width="1024" height="1024" rx="240" fill="#fff4ea" />
        <rect x="270" y="250" width="490" height="150" rx="75" fill="url(#sv-c1)" />
        <rect x="270" y="440" width="380" height="150" rx="75" fill="url(#sv-c2)" />
        <rect x="270" y="630" width="170" height="150" rx="75" fill="url(#sv-c3)" />
      </svg>
    </span>
  );
}

export function Home() {
  const { data, biometricEnabled, vault, requestUnlock } = useStore();
  const nav = useNav();
  const { transactions: txns, cards, settings, merchants } = data;
  const cur = settings.currency;
  const hide = settings.hideAmounts;
  const fmt = (n: number) => money(n, cur, { hide, decimals: false });
  const fmtC = (n: number) => money(n, cur, { hide, compact: true });

  const today = todayISO();
  const now = new Date();
  const selectedMonth = monthKey(today);
  const [budgets, setBudgets] = useState(false);
  const [spendingOpen, setSpendingOpen] = useState(false);
  const [duesOpen, setDuesOpen] = useState(false);

  const openTodos = useMemo(() => sortTodos((data.todos ?? []).filter((t) => !t.done)), [data.todos]);
  const dueTodos = useMemo(() => openTodos.filter((t) => t.due && t.due <= today).length, [openTodos, today]);

  const monthStats = useMemo(() => {
    let month = 0;
    let count = 0;
    const byCat = new Map<string, number>();
    for (const t of txns) {
      if (monthKey(t.date) === selectedMonth) {
        month += t.amount;
        count++;
        byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount);
      }
    }
    return { month, count, byCat };
  }, [txns, selectedMonth]);

  const monthly = useMemo<Point[]>(() => {
    const totals = new Map<string, number>();
    for (const t of txns) totals.set(monthKey(t.date), (totals.get(monthKey(t.date)) ?? 0) + t.amount);
    return Array.from({ length: 6 }, (_, i) => {
      const k = addMonths(selectedMonth, i - 5);
      return { label: monthLabel(k), tick: monthLabel(k, true), value: totals.get(k) ?? 0 };
    });
  }, [txns, selectedMonth]);

  const spark = useMemo(() => buildSparkPoints(monthly.map((m) => m.value)), [monthly]);

  const budget = settings.monthlyBudget;
  const catBudgets = settings.categoryBudgets ?? {};
  const catBudgetList = Object.entries(catBudgets)
    .filter(([, v]) => v > 0)
    .map(([name, limit]) => ({ name, limit, spent: monthStats.byCat.get(name) ?? 0 }));
  const limitTotal = budget || catBudgetList.reduce((a, b) => a + b.limit, 0);
  const hasBudget = limitTotal > 0;
  const budgetPct = hasBudget ? Math.round((monthStats.month / limitTotal) * 100) : 0;

  // Safe to spend works on everyday spending only: fixed lump sums (rent, EMIs...) are set aside first.
  const fixed = fixedCats(settings);
  const spentIn = (c: string) => monthStats.byCat.get(c) ?? 0;
  const fixedScope = [...fixed].filter((c) => (budget ? true : (catBudgets[c] ?? 0) > 0));
  const fixedPaid = fixedScope.reduce((a, c) => a + spentIn(c), 0);
  const fixedReserved = fixedScope.reduce((a, c) => a + Math.max(catBudgets[c] ?? 0, spentIn(c)), 0);
  const varLimit = budget
    ? Math.max(0, budget - fixedReserved)
    : catBudgetList.filter((b) => !fixed.has(b.name)).reduce((a, b) => a + b.limit, 0);
  const varSpent = [...monthStats.byCat.entries()].filter(([c]) => !fixed.has(c)).reduce((a, [, v]) => a + v, 0);

  // Card dues & credit utilisation summary
  const creditSummary = useMemo(() => {
    const credit = cards.filter((c) => c.kind === 'credit');
    const outstanding = credit.reduce((a, c) => a + (c.totalDue ?? 0) + (c.overdue ?? 0), 0);
    const overdue = credit.reduce((a, c) => a + (c.overdue ?? 0), 0);
    const limit = credit.reduce((a, c) => a + (c.creditLimit ?? 0), 0);
    const cycle = credit.reduce((a, c) => a + cycleSpend(c, txns), 0);
    const util = limit > 0 ? Math.min(100, Math.round(((outstanding + cycle) / limit) * 100)) : 0;
    const nextDue = credit
      .filter((c) => c.dueDay && ((c.totalDue ?? 0) > 0 || (c.overdue ?? 0) > 0))
      .map((c) => ({ c, days: daysUntil(nextDayOfMonth(c.dueDay!)) }))
      .sort((a, b) => (b.c.overdue ?? 0) - (a.c.overdue ?? 0) || a.days - b.days)[0];

    let sub = 'No credit cards';
    if (credit.length > 0) {
      if (overdue > 0) sub = `${fmt(overdue)} overdue`;
      else if (nextDue) sub = `${nextDue.c.name || nextDue.c.bank} · ${nextDue.days === 0 ? 'today' : nextDue.days === 1 ? '1 day' : `${nextDue.days} days`}`;
      else if (outstanding > 0) sub = `${credit.length} card${credit.length === 1 ? '' : 's'} due`;
      else sub = 'All bills settled';
    }
    return { count: credit.length, outstanding, limit, util, sub };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards, txns, hide, cur]);

  const todayFormatted = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="screen sv-home">
      {/* Fiscus Topbar */}
      <header className="sv-topbar anim-rise">
        <div className="sv-brand">
          <FiscusLogo />
          <span className="sv-brand-name">Fiscus</span>
        </div>
        <div className="actions">
          <CBtn variant="glass" size="lg" icon={<IMessage />} label="Paste bank SMS" onClick={nav.pasteMessages} />
          <CBtn variant="glass" size="lg" icon={<ISettings />} label="Settings" onClick={nav.openSettings} />
        </div>
      </header>

      {/* Greeting (subordinate to Fiscus header) */}
      <div className="sv-greet anim-rise">
        <h2>Hi{settings.displayName ? `, ${settings.displayName}` : ' there'}</h2>
        <p>{todayFormatted}</p>
      </div>

      <div className="stack-lg">
        {/* MONTH CALENDAR */}
        <div className="anim-rise d1">
          <MonthCal
            txns={txns}
            isFixed={(c) => fixed.has(c)}
            limit={varLimit}
            spent={varSpent}
            hasBudget={hasBudget}
            fixed={fixedReserved > 0 ? { reserved: fixedReserved, paid: fixedPaid } : undefined}
            fmt={fmt}
            onBudget={() => setBudgets(true)}
          />
        </div>

        {/* UNIQUE UTILITY LAUNCHER: CHECKLIST TO-DO + DARK QR VIEWFINDER */}
        <div className="qa-strip anim-rise d1">
          <button type="button" className="qa-card qa-todo" onClick={nav.openTodos} aria-label="Open to-do list">
            <div className="qa-todo-head">
              <span className="qa-kicker">To-do</span>
              <span className={`qa-badge num ${dueTodos > 0 ? 'due' : ''}`}>
                {dueTodos > 0 ? `${dueTodos} due` : openTodos.length > 0 ? `${openTodos.length} open` : 'Clear'}
              </span>
            </div>
            <div className="qa-todo-list" aria-hidden="true">
              {openTodos.length > 0 ? (
                openTodos.slice(0, 2).map((t) => (
                  <div key={t.id} className="qa-todo-item">
                    <span className={`qa-check ${t.due && t.due <= today ? 'due' : ''}`} />
                    <span className="ellipsis">{t.title}</span>
                  </div>
                ))
              ) : (
                <div className="qa-todo-empty">
                  <span className="qa-check done" />
                  <span>All caught up</span>
                </div>
              )}
            </div>
          </button>

          <button type="button" className="qa-card qa-scan" onClick={() => nav.go('scan')} aria-label="Open MCC scanner">
            <div className="qa-scan-frame" aria-hidden="true">
              <i className="c tl" /><i className="c tr" /><i className="c bl" /><i className="c br" />
              <span className="qa-scan-laser" />
              <IScan width={20} height={20} />
            </div>
            <div className="qa-scan-meta">
              <span className="qa-scan-kicker">MCC</span>
              <b>Scan QR</b>
              <small>{merchants.length > 0 ? `${merchants.length} saved` : 'Check code'}</small>
            </div>
          </button>
        </div>

        {/* 2-COLUMN BENTO GRID: SPENDING + CARD DUES */}
        <div className="bento-grid anim-rise d2">
          <button type="button" className="bento-tile bento-blue" onClick={() => setSpendingOpen(true)}>
            <div className="bento-tile-top">
              <span>Spending</span>
              <span className="bento-arrow"><ArrowUpRight /></span>
            </div>
            <div className="bento-tile-amt num">{fmt(monthStats.month)}</div>
            <div className="bento-tile-sub">
              {hasBudget ? `${budgetPct}% of budget` : `${monthStats.count} spend${monthStats.count === 1 ? '' : 's'}`}
            </div>
            <svg viewBox="0 0 132 38" className="bento-spark" aria-hidden="true">
              <path key={selectedMonth} className="spark-draw" d={spark.d} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx={spark.last.x} cy={spark.last.y} r="4.2" fill="currentColor" stroke="#fff" strokeWidth="1.6" />
            </svg>
          </button>

          <button type="button" className="bento-tile bento-peach" onClick={() => setDuesOpen(true)}>
            <div className="bento-tile-top">
              <span>Card dues</span>
              <span className="bento-arrow"><ArrowUpRight /></span>
            </div>
            <div className="bento-tile-amt num">{fmt(creditSummary.outstanding)}</div>
            <div className="bento-tile-sub ellipsis">{creditSummary.sub}</div>
            <div className="bento-dues-foot">
              <div className="bento-dues-prog">
                <span className="bento-util-pill">{creditSummary.limit > 0 ? `${creditSummary.util}% util` : `${creditSummary.count} cards`}</span>
                <div className="bento-util-bar">
                  <div style={{ width: `${creditSummary.util}%` }} />
                </div>
              </div>
              <svg width="42" height="30" viewBox="0 0 42 30" className="bento-card-art" aria-hidden="true">
                <rect x="2" y="4" width="38" height="24" rx="5" fill="#1f2d28" transform="rotate(-8 21 16)" />
                <rect x="7" y="10" width="8" height="6" rx="1.5" fill="#f7c948" transform="rotate(-8 21 16)" />
                <circle cx="31" cy="18" r="3" fill="#ff6b4a" opacity="0.9" />
              </svg>
            </div>
          </button>
        </div>

        {/* CATEGORY BUDGETS (Monthly Split design — tap to open slider editor) */}
        <CategoryBudgetsCard selectedMonth={selectedMonth} />

        {/* Vault Security Nudge (gift cards only) */}
        {vault === 'none' && data.giftCards.length > 0 && (
          <div className="group anim-rise d3">
            <NavRow
              icon={<IFace />}
              iconBg="var(--tint)"
              title="Protect your gift cards with a PIN"
              subtitle="Keeps gift card codes and PINs private"
              onClick={() => requestUnlock('Create a PIN for your gift cards')}
            />
          </div>
        )}
        {vault !== 'none' && !biometricEnabled && data.giftCards.length > 0 && (
          <div className="group anim-rise d3">
            <NavRow
              icon={<IFace />}
              iconBg="var(--tint)"
              title={`Use ${bioName()} for gift cards`}
              subtitle="Faster than typing your PIN"
              onClick={nav.openSettings}
            />
          </div>
        )}

        {/* 6-MONTH SPENDING GRAPH */}
        <section className="anim-rise d3">
          <div className="section-label">
            <span>Last 6 months</span>
            <button type="button" className="link" onClick={() => setSpendingOpen(true)}>
              Daily rhythm <IChevron width={13} />
            </button>
          </div>
          <div className="card pad" style={{ paddingTop: 26 }}>
            <Bars data={monthly} format={fmtC} highlight={monthly.length - 1} height={134} />
          </div>
        </section>
      </div>

      <BudgetsSheet open={budgets} onClose={() => setBudgets(false)} />
      <SpendingViewSheet
        open={spendingOpen}
        onClose={() => setSpendingOpen(false)}
        selectedMonth={selectedMonth}
        onEditBudgets={() => {
          setSpendingOpen(false);
          setBudgets(true);
        }}
      />
      <CardDuesViewSheet open={duesOpen} onClose={() => setDuesOpen(false)} />
    </div>
  );
}
