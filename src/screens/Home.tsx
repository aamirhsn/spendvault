import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { useNav } from '../lib/nav';
import { addMonths, daysUntil, money, monthKey, monthLabel, nextDayOfMonth, todayISO } from '../lib/format';
import { BudgetsSheet } from '../components/Budgets';
import { CardDuesViewSheet, SpendingViewSheet } from '../components/HomeViews';
import { IChevron, IEye, IEyeOff, IFace, IMessage, ISettings } from '../components/Icons';
import { TxnRow } from '../components/TxnRow';
import { CBtn, NavRow, bioName } from '../components/ui';

function cycleSpend(c: { id: string; statementDay?: number }, txns: { date: string; amount: number; payment: { type: string; cardId?: string }; giftCards: { amount: number }[] }[]) {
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

/** Build smooth polyline points for the 6-month Spending sparkline card. */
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

export function Home() {
  const { data, biometricEnabled, vault, requestUnlock, updateSettings } = useStore();
  const nav = useNav();
  const { transactions: txns, cards, settings, merchants } = data;
  const cur = settings.currency;
  const hide = settings.hideAmounts;
  const fmt = (n: number) => money(n, cur, { hide, decimals: false });

  const today = todayISO();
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

  const sparkValues = useMemo(() => {
    const totals = new Map<string, number>();
    for (const t of txns) totals.set(monthKey(t.date), (totals.get(monthKey(t.date)) ?? 0) + t.amount);
    return Array.from({ length: 6 }, (_, i) => totals.get(addMonths(selectedMonth, i - 5)) ?? 0);
  }, [txns, selectedMonth]);
  const spark = useMemo(() => buildSparkPoints(sparkValues), [sparkValues]);

  const budget = settings.monthlyBudget;
  const catBudgetSum = Object.values(settings.categoryBudgets ?? {}).reduce((a, b) => a + (b > 0 ? b : 0), 0);
  const limitTotal = budget || catBudgetSum;
  const hasBudget = limitTotal > 0;
  const remaining = limitTotal - monthStats.month;
  const budgetPct = hasBudget ? Math.round((monthStats.month / limitTotal) * 100) : 0;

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

  const recentTxns = useMemo(() => {
    const inMonth = txns.filter((t) => monthKey(t.date) === selectedMonth);
    return (inMonth.length ? inMonth : txns).slice(0, 6);
  }, [txns, selectedMonth]);

  // Cycle through the last 6 months on tap of the hero month pill
  const cycleMonth = () => {
    const options = Array.from({ length: 6 }, (_, i) => addMonths(currentMonth, -i));
    const idx = options.indexOf(selectedMonth);
    setSelectedMonth(options[(idx + 1) % options.length]);
  };

  return (
    <div className="screen sv-home">
      {/* Mintday-inspired Header */}
      <header className="sv-topbar anim-rise">
        <div className="sv-brand">
          <span className="sv-brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
              <path d="M5 13c0-5 4-8 9-8 1.5 0 3 .4 4 1-.3 5-3.6 9-8.5 9-1.8 0-3.3-.6-4.5-2z" fill="#9cf07c" />
              <path d="M12 19c3.5 0 6.5-2.5 7-6-2.5-.5-5.5.8-7 3.5V19z" fill="#35c47c" />
            </svg>
          </span>
          <div>
            <span className="sv-brand-name">SpendVault</span>
            {settings.displayName && <span className="sv-brand-sub">Hi, {settings.displayName}</span>}
          </div>
        </div>
        <div className="actions">
          <CBtn variant="glass" size="lg" icon={<IMessage />} label="Paste bank SMS" onClick={nav.pasteMessages} />
          <CBtn variant="glass" size="lg" icon={<ISettings />} label="Settings" onClick={nav.openSettings} />
        </div>
      </header>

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

            {/* 2.5D Wallet + Cards + Gold Coin Illustration */}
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
              <span className="bento-split-ic">↙</span>
              <span>
                <small>Budget</small>
                <b className="num">{hasBudget ? fmt(limitTotal) : 'Set budget'}</b>
              </span>
            </button>
            <button type="button" className="bento-split-item" onClick={() => setSpendingOpen(true)}>
              <span className="bento-split-ic">↗</span>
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
              <span className="bento-arrow" aria-hidden="true">↗</span>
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
              <span className="bento-arrow" aria-hidden="true">↗</span>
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

        {/* Vault Security Nudge (preserved compactly when relevant) */}
        {vault === 'none' && (data.cards.length > 0 || data.giftCards.length > 0) && (
          <div className="group anim-rise d2">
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
          <div className="group anim-rise d2">
            <NavRow
              icon={<IFace />}
              iconBg="var(--tint)"
              title={`Use ${bioName()} for your cards`}
              subtitle="Faster than typing your PIN"
              onClick={nav.openSettings}
            />
          </div>
        )}

        {/* RECENT ACTIVITY */}
        <section className="anim-rise d3">
          <div className="section-label">
            <span>Recent activity</span>
            <button type="button" className="link" onClick={() => nav.go('spends')}>
              See all <IChevron width={13} />
            </button>
          </div>

          {recentTxns.length > 0 ? (
            <div className="group recent-group">
              {recentTxns.map((t) => (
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
            <div className="card pad center" style={{ padding: '28px 18px' }}>
              <div style={{ fontWeight: 700, fontSize: 17 }}>No spends yet</div>
              <div className="foot muted" style={{ marginTop: 4 }}>Tap the + button below to log your first purchase.</div>
              <button type="button" className="btn primary sm" style={{ marginTop: 14 }} onClick={() => nav.newSpend()}>
                Add spend
              </button>
            </div>
          )}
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
