import { CATEGORIES } from '../lib/categories';
import { useStore } from '../lib/store';
import { money } from '../lib/format';
import { CatIcon, categoryColor } from './CatIcon';
import { TickSlider } from './TickSlider';
import { FieldRow, Group, Sheet } from './ui';

/** Categories usually paid once a month, in one go. Excluded from the daily safe-to-spend pace. */
export const DEFAULT_FIXED = ['Rent', 'EMI & Loans', 'Investments', 'Bills & Utilities', 'Subscriptions'];
export const fixedCats = (s: { fixedCategories?: string[] }) => new Set(s.fixedCategories ?? DEFAULT_FIXED);

export const budgetColor = (pct: number) => (pct > 100 ? 'var(--red)' : pct >= 80 ? 'var(--orange)' : 'var(--green)');

/** Edit the overall monthly budget and a budget slider for each category. */
export function BudgetsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, updateSettings } = useStore();
  const s = data.settings;
  const cat = s.categoryBudgets ?? {};
  const sumCats = Object.values(cat).reduce((a, v) => a + (v || 0), 0);
  const parse = (v: string) => Number(v.replace(/\D/g, '')) || 0;
  const fmt = (n: number) => money(n, s.currency, { decimals: false });
  const fmtC = (n: number) => money(n, s.currency, { compact: true });

  const setCat = (name: string, v: number) => {
    const next = { ...cat };
    if (v > 0) next[name] = v;
    else delete next[name];
    updateSettings({ categoryBudgets: next });
  };
  const fixed = fixedCats(s);
  const toggleFixed = (name: string) => {
    const next = new Set(fixed);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    updateSettings({ fixedCategories: CATEGORIES.map((c) => c.name).filter((n) => next.has(n)) });
  };

  const baseMax = Math.max(25000, s.monthlyBudget || 0);
  const catMax = baseMax <= 25000 ? 25000 : baseMax <= 50000 ? 50000 : Math.ceil(baseMax / 50000) * 50000;
  const step = catMax >= 100000 ? 1000 : 500;

  return (
    <Sheet open={open} onClose={onClose} title="Budgets">
      <div className="stack-lg">
        <Group footer="Your total spending limit for each month. Leave empty for no limit.">
          <FieldRow label="Monthly total">
            <input inputMode="numeric" placeholder="No limit" value={s.monthlyBudget || ''} onChange={(e) => updateSettings({ monthlyBudget: parse(e.target.value) })} />
          </FieldRow>
        </Group>

        <Group header="Fixed monthly costs" footer="Paid in one go, like rent or EMIs. Fiscus sets these aside first so they don't make the rest of the month look over budget.">
          <div className="fixed-chips">
            {CATEGORIES.filter((c) => c.name !== 'Other').map((c) => {
              const on = fixed.has(c.name);
              return (
                <button key={c.name} type="button" className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggleFixed(c.name)}>
                  {c.icon} {c.name}
                </button>
              );
            })}
          </div>
        </Group>

        <Group
          header="By category"
          footer={sumCats ? `Category budgets add up to ${fmt(sumCats)} a month.` : 'Slide to set a monthly limit for any category.'}
        >
          {CATEGORIES.map((c) => {
            const val = cat[c.name] ?? 0;
            const max = Math.max(catMax, val > catMax ? Math.ceil(val / 25000) * 25000 : 0);
            return (
              <div key={c.name} className="bud-slider-row">
                <div className="bud-slider-head">
                  <div className="row" style={{ gap: 10, minWidth: 0 }}>
                    <CatIcon name={c.name} size={32} round />
                    <span className="t ellipsis" style={{ fontWeight: 600 }}>{c.name}</span>
                  </div>
                  <span className={`bud-slider-val num ${val > 0 ? 'on' : ''}`}>
                    {val > 0 ? fmt(val) : 'No limit'}
                  </span>
                </div>
                <TickSlider
                  compact
                  value={val}
                  min={0}
                  max={max}
                  step={step}
                  accent={categoryColor(c.name)}
                  formatLabel={fmtC}
                  onChange={(nextVal) => setCat(c.name, nextVal)}
                  ariaLabel={`${c.name} budget`}
                />
              </div>
            );
          })}
        </Group>
      </div>
    </Sheet>
  );
}
