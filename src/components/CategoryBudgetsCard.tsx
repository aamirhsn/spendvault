import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { CATEGORIES } from '../lib/categories';
import { money, monthKey, monthLabel } from '../lib/format';
import { txnEffectiveAmount } from '../lib/gc';
import { fixedCats } from './Budgets';
import { categoryColor } from './CatIcon';
import { IChevron } from './Icons';
import { CategoryIllustration } from './ReceiptSheet';
import { TickSlider } from './TickSlider';
import { Sheet, Toggle, toast } from './ui';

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

/** Monthly-split style category budget list with a slide-over tick-bar slider editor. */
export function CategoryBudgetsCard({ selectedMonth }: { selectedMonth: string }) {
  const { data, updateSettings } = useStore();
  const { transactions: txns, giftCards, settings } = data;
  const cur = settings.currency;
  const hide = settings.hideAmounts;
  const fmt = (n: number) => money(n, cur, { hide, decimals: false });
  const fmtC = (n: number) => money(n, cur, { hide, compact: true });

  const [showAll, setShowAll] = useState(false);
  const [editCat, setEditCat] = useState<string | null>(null);
  const [draftLimit, setDraftLimit] = useState(0);
  const [justSavedCat, setJustSavedCat] = useState<string | null>(null);

  const monthStats = useMemo(() => {
    let month = 0;
    const byCat = new Map<string, number>();
    for (const t of txns) {
      if (monthKey(t.date) === selectedMonth) {
        const eff = txnEffectiveAmount(t, giftCards);
        month += eff;
        byCat.set(t.category, (byCat.get(t.category) ?? 0) + eff);
      }
    }
    return { month, byCat };
  }, [txns, giftCards, selectedMonth]);

  const catBudgets = settings.categoryBudgets ?? {};
  const sumCats = Object.values(catBudgets).reduce((a, v) => a + (v || 0), 0);
  const fixed = fixedCats(settings);

  const categories = useMemo(() => {
    if (showAll) return CATEGORIES.map((c) => c.name);
    const active = new Set<string>([
      ...Object.keys(catBudgets).filter((k) => (catBudgets[k] ?? 0) > 0),
      ...monthStats.byCat.keys(),
      ...CORE_POCKETS,
    ]);
    return CATEGORIES.map((c) => c.name).filter((n) => active.has(n));
  }, [showAll, catBudgets, monthStats.byCat]);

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

  const totalBasis = sumCats > 0 ? sumCats : monthStats.month;

  return (
    <>
      <section className="msplit-card anim-rise d2" aria-label="Category budgets">
        <div className="msplit-head">
          <h3>Category budgets</h3>
          <button type="button" className="msplit-link" onClick={() => setShowAll((v) => !v)}>
            <span>{showAll ? 'Show fewer' : 'All categories'}</span>
            <IChevron width={13} height={13} />
          </button>
        </div>

        {totalBasis > 0 && (
          <div className="msplit-bar" aria-hidden="true">
            {categories.map((name) => {
              const theme = POCKET_THEMES[name] ?? POCKET_THEMES.Other;
              const val = sumCats > 0 ? (catBudgets[name] ?? 0) : (monthStats.byCat.get(name) ?? 0);
              if (val <= 0) return null;
              return <i key={name} style={{ width: `${Math.max(4, (val / totalBasis) * 100)}%`, background: theme.accent }} />;
            })}
          </div>
        )}

        <div className="msplit-rows">
          {categories.map((name) => {
            const theme = POCKET_THEMES[name] ?? POCKET_THEMES.Other;
            const limit = catBudgets[name] ?? 0;
            const spent = monthStats.byCat.get(name) ?? 0;
            const over = limit > 0 && spent > limit;
            return (
              <button
                key={name}
                type="button"
                className={`msplit-row ${justSavedCat === name ? 'saved-pop' : ''}`}
                onClick={() => openEditor(name)}
              >
                <span
                  className="msplit-ic"
                  style={{ ['--ms-bg' as string]: theme.bg, ['--ms-dark' as string]: theme.darkBg }}
                >
                  <CategoryIllustration category={name} size={28} />
                </span>
                <span className="grow">
                  <div className="t ellipsis" style={{ fontWeight: 650 }}>{name}</div>
                  <div className="st ellipsis num" style={{ color: over ? 'var(--red)' : undefined }}>
                    {limit > 0
                      ? `${fmtC(spent)} spent · ${over ? `${fmtC(spent - limit)} over` : `${fmtC(limit - spent)} left`}`
                      : spent > 0
                        ? `${fmtC(spent)} spent · Tap to set limit`
                        : 'No limit · Tap to set'}
                  </div>
                </span>
                <span className="msplit-val num" style={{ color: limit > 0 ? undefined : 'var(--tint)' }}>
                  {limit > 0 ? fmtC(limit) : 'Set'}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {editCat && (() => {
        const theme = POCKET_THEMES[editCat] ?? POCKET_THEMES.Other;
        const oldLimit = catBudgets[editCat] ?? 0;
        const delta = draftLimit - oldLimit;
        const spent = monthStats.byCat.get(editCat) ?? 0;
        const sliderMax = niceSliderMax(Math.max(oldLimit, draftLimit), settings.monthlyBudget);
        const step = sliderMax >= 100000 ? 1000 : 500;
        const isFix = fixed.has(editCat);

        return (
          <Sheet open onClose={() => setEditCat(null)} title="Edit budget">
            <div className="stack-lg pocket-editor">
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
      })()}
    </>
  );
}
