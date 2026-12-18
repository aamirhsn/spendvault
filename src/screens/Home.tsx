import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { useNav } from '../lib/nav';
import { addMonths, daysUntil, money, monthKey, monthLabel, nextDayOfMonth, todayISO } from '../lib/format';
import { Bars, type Point } from '../components/Charts';
import { BudgetsSheet, fixedCats } from '../components/Budgets';
import { CardDuesViewSheet, SpendingViewSheet } from '../components/HomeViews';
import { CategoryIllustration } from '../components/ReceiptSheet';
import { IChevron, IEye, IEyeOff, IFace, IMessage, ISettings } from '../components/Icons';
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

const ArrowDownLeft = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M17 7L7 17" />
    <path d="M16 17H7V8" />
  </svg>
);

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

const LIFESTYLE_CATS = new Set(['Shopping', 'Entertainment', 'Personal Care', 'Gifts & Donations', 'Other']);

export function Home() {
  const { data, biometricEnabled, vault, requestUnlock, updateSettings } = useStore();
  const nav = useNav();
  const { transactions: txns, cards, settings } = data;
  const cur = settings.currency;
  const hide = settings.hideAmounts;
  const fmt = (n: number) => money(n, cur, { hide, decimals: false });
  const fmtC = (n: number) => money(n, cur, { hide, compact: true });

  const today = todayISO();
  const now = new Date();
  const currentMonth = monthKey(today);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [budgets, setBudgets] = useState(false);
  const [spendingOpen, setSpendingOpen] = useState(false);
  const [duesOpen, setDuesOpen] = useState(false);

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
  const catBudgetSum = Object.values(catBudgets).reduce((a, b) => a + (b > 0 ? b : 0), 0);
  const limitTotal = budget || catBudgetSum;
  const hasBudget = limitTotal > 0;
  const remaining = limitTotal - monthStats.month;
  const budgetPct = hasBudget ? Math.round((monthStats.month / limitTotal) * 100) : 0;

  // Monthly split (Essentials, Lifestyle, Fixed & bills) — modeled after Mintday Payday split
  const splitData = useMemo(() => {
    const fixed = fixedCats(settings);
    const useBudgets = catBudgetSum > 0;
    let ess = 0;
    let life = 0;
    let fix = 0;

    if (useBudgets) {
      for (const [c, v] of Object.entries(catBudgets)) {
        if (!v || v <= 0) continue;
        if (fixed.has(c)) fix += v;
        else if (LIFESTYLE_CATS.has(c)) life += v;
        else ess += v;
      }
    } else {
      for (const [c, v] of monthStats.byCat.entries()) {
        if (fixed.has(c)) fix += v;
        else if (LIFESTYLE_CATS.has(c)) life += v;
        else ess += v;
      }
    }

    const total = ess + life + fix;
    const denom = budget > 0 ? budget : Math.max(total, 1);
    const pct = budget > 0 ? Math.min(100, Math.round((total / budget) * 100)) : total > 0 ? 100 : 0;

    return {
      useBudgets,
      pct,
      label: useBudgets ? (budget > 0 ? `${pct}% allocated` : 'Category limits') : budget > 0 ? `${pct}% of budget` : 'This month',
      rows: [
        {
          id: 'ess',
          title: 'Essentials',
          sub: 'Food, groceries & travel',
          val: ess,
          barPct: total > 0 ? (ess / denom) * 100 : 0,
          color: '#3b82f6',
          bg: '#d2ebd9',
          darkBg: '#1c3e29',
          cat: 'Groceries',
        },
        {
          id: 'life',
          title: 'Lifestyle',
          sub: 'Shopping, dining & fun',
          val: life,
          barPct: total > 0 ? (life / denom) * 100 : 0,
          color: '#f48c6b',
          bg: '#fcdce6',
          darkBg: '#492030',
          cat: 'Shopping',
        },
        {
          id: 'fix',
          title: 'Fixed & bills',
          sub: 'Rent, utilities & EMIs',
          val: fix,
          barPct: total > 0 ? (fix / denom) * 100 : 0,
          color: '#5ec26a',
          bg: '#ffe5be',
          darkBg: '#463218',
          cat: 'Rent',
        },
      ],
    };
  }, [settings, catBudgets, catBudgetSum, monthStats.byCat, budget]);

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

  const cycleMonth = () => {
    const options = Array.from({ length: 6 }, (_, i) => addMonths(currentMonth, -i));
    const idx = options.indexOf(selectedMonth);
    setSelectedMonth(options[(idx + 1) % options.length]);
  };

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
        {/* HERO MINT BENTO CARD */}
        <section className="bento-mint anim-rise d1" aria-label="Monthly overview">
          <div className="bento-mint-top">
            <div className="bento-mint-left">
              <button
                type="button"
                className="bento-eye-btn"
                onClick={() => updateSettings({ hideAmounts: !hide })}
                aria-label={hide ? 'Show amounts' : 'Hide amounts'}
              >
                <span>{hasBudget ? (remaining >= 0 ? 'Left to spend' : 'Over budget') : 'Spent this month'}</span>
                {hide ? <IEyeOff width={15} height={15} /> : <IEye width={15} height={15} />}
              </button>

              <div className="bento-mint-amt num">
                {hasBudget ? fmt(Math.abs(remaining)) : fmt(monthStats.month)}
              </div>

              <button type="button" className="bento-month-pill" onClick={cycleMonth} title="Tap to switch month">
                <span>{monthLabel(selectedMonth)}</span>
                <IChevron width={12} height={12} style={{ transform: 'rotate(90deg)' }} />
              </button>
            </div>

            <div className="bento-wallet-art" aria-hidden="true">
              <svg viewBox="0 0 120 120" className="wallet-svg">
                <rect x="40" y="18" width="58" height="36" rx="7" transform="rotate(-14 69 36)" fill="#4d82e8" />
                <rect x="44" y="25" width="58" height="36" rx="7" transform="rotate(-5 73 43)" fill="#ffcf4d" />
                <g className="coin-bob">
                  <circle cx="33" cy="36" r="15" fill="#f7b731" stroke="#d99311" strokeWidth="2" />
                  <text x="33" y="41" textAnchor="middle" fontSize="14" fontWeight="800" fill="#8f5b00">₹</text>
                </g>
                <rect x="26" y="40" width="76" height="54" rx="14" fill="#108857" />
                <rect x="26" y="40" width="76" height="16" rx="8" fill="#159f67" />
                <path d="M29 49h70" stroke="#0b6942" strokeWidth="1.5" strokeDasharray="3 3" />
                <rect x="78" y="59" width="28" height="18" rx="9" fill="#0d6e46" />
                <circle cx="87" cy="68" r="3.5" fill="#8be068" />
              </svg>
            </div>
          </div>

          <div className="bento-mint-split">
            <button type="button" className="bento-split-item" onClick={() => setBudgets(true)}>
              <span className="bento-split-ic"><ArrowDownLeft /></span>
              <span>
                <small>Budget</small>
                <b className="num">{hasBudget ? fmt(limitTotal) : 'Set budget'}</b>
              </span>
            </button>
            <button type="button" className="bento-split-item" onClick={() => setSpendingOpen(true)}>
              <span className="bento-split-ic"><ArrowUpRight /></span>
              <span>
                <small>Spent</small>
                <b className="num">{fmt(monthStats.month)}</b>
              </span>
            </button>
          </div>
        </section>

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

        {/* MONTHLY SPLIT (modeled after Mintday Payday video) */}
        <section className="msplit-card anim-rise d2" aria-label="Monthly split">
          <div className="msplit-head">
            <h3>Monthly split</h3>
            <span className="msplit-pct">{splitData.label}</span>
          </div>

          <div className="msplit-bar" aria-hidden="true">
            {splitData.rows.map((r) =>
              r.barPct > 0 ? (
                <i key={r.id} style={{ width: `${Math.max(4, r.barPct)}%`, background: r.color }} />
              ) : null,
            )}
          </div>

          <div className="msplit-rows">
            {splitData.rows.map((r) => (
              <button key={r.id} type="button" className="msplit-row" onClick={() => setSpendingOpen(true)}>
                <span
                  className="msplit-ic"
                  style={{ ['--ms-bg' as string]: r.bg, ['--ms-dark' as string]: r.darkBg }}
                >
                  <CategoryIllustration category={r.cat} size={28} />
                </span>
                <span className="grow">
                  <div className="t ellipsis" style={{ fontWeight: 650 }}>{r.title}</div>
                  <div className="st ellipsis">{r.sub}</div>
                </span>
                <span className="msplit-val num">{fmt(r.val)}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Vault Security Nudge */}
        {vault === 'none' && (data.cards.length > 0 || data.giftCards.length > 0) && (
          <div className="group anim-rise d3">
            <NavRow
              icon={<IFace />}
              iconBg="var(--tint)"
              title="Protect your cards with a PIN"
              subtitle="Keeps card numbers and gift codes private"
              onClick={() => requestUnlock('Create a PIN for your cards')}
            />
          </div>
        )}
        {vault !== 'none' && !biometricEnabled && (
          <div className="group anim-rise d3">
            <NavRow
              icon={<IFace />}
              iconBg="var(--tint)"
              title={`Use ${bioName()} for your cards`}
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
              Daily rhythm &amp; budgets <IChevron width={13} />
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
