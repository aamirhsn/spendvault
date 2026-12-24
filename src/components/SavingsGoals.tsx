import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import type { SavingGoal } from '../lib/types';
import { money, monthKey, monthLabel, round2, todayISO } from '../lib/format';
import { ICalendar, IEdit, IPlus, ITrash, IWallet } from './Icons';
import { prefersReducedMotion } from './Motion';
import { DeleteRow, EditBtn, FieldRow, Group, SaveBtn, Sheet, toast } from './ui';

type GoalIconDef = {
  key: string;
  label: string;
  bg: string;
  fg: string;
  darkBg: string;
  darkFg: string;
  svg: React.ReactNode;
};

const ICON_PROPS = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

const GOAL_ICON_DEFS: GoalIconDef[] = [
  {
    key: 'tv',
    label: 'TV',
    bg: '#e8efff',
    fg: '#2563eb',
    darkBg: 'rgba(59,130,246,0.22)',
    darkFg: '#93c5fd',
    svg: (
      <svg {...ICON_PROPS}>
        <rect x="3" y="5" width="18" height="12" rx="2.5" />
        <path d="M8 20h8M12 17v3" />
      </svg>
    ),
  },
  {
    key: 'phone',
    label: 'Phone',
    bg: '#efeaff',
    fg: '#6d28d9',
    darkBg: 'rgba(139,92,246,0.22)',
    darkFg: '#c4b5fd',
    svg: (
      <svg {...ICON_PROPS}>
        <rect x="7" y="2.8" width="10" height="18.4" rx="2.4" />
        <path d="M11 18h2" />
      </svg>
    ),
  },
  {
    key: 'laptop',
    label: 'Laptop',
    bg: '#e6f6ff',
    fg: '#0284c7',
    darkBg: 'rgba(14,165,233,0.22)',
    darkFg: '#7dd3fc',
    svg: (
      <svg {...ICON_PROPS}>
        <rect x="4" y="5" width="16" height="10.5" rx="2" />
        <path d="M2.5 18.5h19" />
      </svg>
    ),
  },
  {
    key: 'trip',
    label: 'Trip',
    bg: '#e5f8f2',
    fg: '#059669',
    darkBg: 'rgba(16,185,129,0.22)',
    darkFg: '#6ee7b7',
    svg: (
      <svg {...ICON_PROPS}>
        <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2Z" />
      </svg>
    ),
  },
  {
    key: 'bike',
    label: 'Bike',
    bg: '#fff3e2',
    fg: '#d97706',
    darkBg: 'rgba(245,158,11,0.22)',
    darkFg: '#fcd34d',
    svg: (
      <svg {...ICON_PROPS}>
        <circle cx="6.5" cy="16.5" r="3" />
        <circle cx="17.5" cy="16.5" r="3" />
        <path d="M9.5 16.5h5l-2-5.5H8l1.5 5.5ZM14.5 11h2l1.5 3M11.5 8h3" />
      </svg>
    ),
  },
  {
    key: 'car',
    label: 'Car',
    bg: '#ffeae9',
    fg: '#dc2626',
    darkBg: 'rgba(239,68,68,0.22)',
    darkFg: '#fca5a5',
    svg: (
      <svg {...ICON_PROPS}>
        <path d="M5 13l1.8-4.5A2 2 0 0 1 8.6 7h6.8a2 2 0 0 1 1.8 1.5L19 13" />
        <rect x="3" y="12.5" width="18" height="5.5" rx="2" />
        <path d="M6.5 18v1.5M17.5 18v1.5M7 15.2h1.5M15.5 15.2H17" />
      </svg>
    ),
  },
  {
    key: 'home',
    label: 'Home',
    bg: '#e9f6ea',
    fg: '#15803d',
    darkBg: 'rgba(34,197,94,0.22)',
    darkFg: '#86efac',
    svg: (
      <svg {...ICON_PROPS}>
        <path d="M3.5 11 12 4l8.5 7" />
        <path d="M6 9.5V19a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9.5" />
        <path d="M10 20v-5h4v5" />
      </svg>
    ),
  },
  {
    key: 'gift',
    label: 'Gift',
    bg: '#ffebf3',
    fg: '#db2777',
    darkBg: 'rgba(236,72,153,0.22)',
    darkFg: '#f9a8d4',
    svg: (
      <svg {...ICON_PROPS}>
        <rect x="3.5" y="8" width="17" height="4" rx="1" />
        <path d="M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7M12 8v12" />
        <path d="M12 8H8.8a2 2 0 1 1 0-4C11 4 12 8 12 8ZM12 8h3.2a2 2 0 1 0 0-4C13 4 12 8 12 8Z" />
      </svg>
    ),
  },
  {
    key: 'audio',
    label: 'Audio',
    bg: '#eef0ff',
    fg: '#4f46e5',
    darkBg: 'rgba(99,102,241,0.22)',
    darkFg: '#a5b4fc',
    svg: (
      <svg {...ICON_PROPS}>
        <path d="M4 13a8 8 0 0 1 16 0" />
        <rect x="3.5" y="13" width="3.8" height="6.2" rx="1.6" />
        <rect x="16.7" y="13" width="3.8" height="6.2" rx="1.6" />
      </svg>
    ),
  },
  {
    key: 'game',
    label: 'Gaming',
    bg: '#f4ebff',
    fg: '#9333ea',
    darkBg: 'rgba(168,85,247,0.22)',
    darkFg: '#d8b4fe',
    svg: (
      <svg {...ICON_PROPS}>
        <rect x="3" y="8" width="18" height="9" rx="4.5" />
        <path d="M8 10.8v3.4M6.3 12.5h3.4M15.2 11.4h.01M17.2 13.4h.01" />
      </svg>
    ),
  },
  {
    key: 'edu',
    label: 'Course',
    bg: '#fff5e0',
    fg: '#b45309',
    darkBg: 'rgba(217,119,6,0.22)',
    darkFg: '#fde68a',
    svg: (
      <svg {...ICON_PROPS}>
        <path d="M2.5 9.5 12 5l9.5 4.5L12 14 2.5 9.5Z" />
        <path d="M6.5 11.5v4.8c0 1.4 2.5 2.7 5.5 2.7s5.5-1.3 5.5-2.7v-4.8" />
      </svg>
    ),
  },
  {
    key: 'shield',
    label: 'Fund',
    bg: '#e2f7f5',
    fg: '#0d9488',
    darkBg: 'rgba(20,184,166,0.22)',
    darkFg: '#5eead4',
    svg: (
      <svg {...ICON_PROPS}>
        <path d="M12 3.2 19 6v5.4c0 4.5-3 7.7-7 9.4-4-1.7-7-4.9-7-9.4V6l7-2.8Z" />
        <path d="M9.3 12.2l1.8 1.8 3.6-3.8" />
      </svg>
    ),
  },
];

const EMOJI_TO_KEY: Record<string, string> = {
  '📺': 'tv',
  '📱': 'phone',
  '💻': 'laptop',
  '✈️': 'trip',
  '🛵': 'bike',
  '🚗': 'car',
  '🏠': 'home',
  '💍': 'gift',
  '🎧': 'audio',
  '🎮': 'game',
  '🎓': 'edu',
  '🛡️': 'shield',
};

const ICON_BY_KEY = Object.fromEntries(GOAL_ICON_DEFS.map((d) => [d.key, d]));

function resolveGoalIcon(icon: string): GoalIconDef | undefined {
  return ICON_BY_KEY[icon] ?? ICON_BY_KEY[EMOJI_TO_KEY[icon]];
}

function GoalIconBadge({ icon, size = 'md' }: { icon: string; size?: 'sm' | 'md' | 'lg' }) {
  const def = resolveGoalIcon(icon);
  const cls = size === 'lg' ? 'sg-ic-badge lg' : size === 'sm' ? 'sg-ic-badge sm' : 'sg-ic-badge';
  if (!def) {
    return (
      <span className={cls} aria-hidden="true">
        <span className="sg-ic-emoji">{icon}</span>
      </span>
    );
  }
  return (
    <span
      className={cls}
      aria-hidden="true"
      style={{
        ['--sg-bg' as string]: def.bg,
        ['--sg-fg' as string]: def.fg,
        ['--sg-dbg' as string]: def.darkBg,
        ['--sg-dfg' as string]: def.darkFg,
      }}
    >
      {def.svg}
    </span>
  );
}

const GOAL_PRESETS = [
  { name: 'TV', icon: 'tv' },
  { name: 'Phone', icon: 'phone' },
  { name: 'Laptop', icon: 'laptop' },
  { name: 'Trip', icon: 'trip' },
];

const goalSaved = (g: SavingGoal) => round2(g.entries.reduce((a, e) => a + e.amount, 0));

/** Months remaining from `fromMonth` (YYYY-MM) inclusive of `targetMonth` (YYYY-MM). */
function monthsUntil(targetMonth: string, fromMonth: string): number {
  const [ty, tm] = targetMonth.split('-').map(Number);
  const [fy, fm] = fromMonth.split('-').map(Number);
  if (!ty || !tm || !fy || !fm) return 0;
  return (ty - fy) * 12 + (tm - fm) + 1;
}

export function SavingsGoalsCard() {
  const { data } = useStore();
  const goals = data.goals ?? [];
  const cur = data.settings.currency;
  const hide = data.settings.hideAmounts;
  const fmt = (n: number) => money(n, cur, { hide, decimals: false });
  const fmtC = (n: number) => money(n, cur, { hide, compact: true });
  const curMonth = monthKey(todayISO());

  const [formOpen, setFormOpen] = useState<{ open: boolean; edit?: SavingGoal }>({ open: false });
  const [detailId, setDetailId] = useState<string | null>(null);
  const [quickId, setQuickId] = useState<string | null>(null);

  const totalSaved = useMemo(() => goals.reduce((a, g) => a + goalSaved(g), 0), [goals]);
  const totalTarget = useMemo(() => goals.reduce((a, g) => a + g.target, 0), [goals]);
  const detailGoal = detailId ? goals.find((g) => g.id === detailId) : undefined;
  const quickGoal = quickId ? goals.find((g) => g.id === quickId) : undefined;

  return (
    <>
      <section className="msplit-card anim-rise d2" aria-label="Saving goals">
        <div className="msplit-head">
          <div>
            <h3>Saving goals</h3>
            {goals.length > 0 && (
              <div className="sg-head-sub num">
                {fmtC(totalSaved)} saved of {fmtC(totalTarget)}
              </div>
            )}
          </div>
          <button type="button" className="msplit-link" onClick={() => setFormOpen({ open: true })}>
            <IPlus width={14} height={14} />
            <span>Add goal</span>
          </button>
        </div>

        {goals.length === 0 ? (
          <button type="button" className="sg-empty" onClick={() => setFormOpen({ open: true })}>
            <GoalIconBadge icon="shield" />
            <span className="grow">
              <b>Start a saving goal</b>
              <small>Track monthly savings for a TV, phone, trip, or anything else.</small>
            </span>
          </button>
        ) : (
          <div className="sg-list">
            {goals.map((g) => {
              const saved = goalSaved(g);
              const left = Math.max(0, g.target - saved);
              const pct = g.target > 0 ? Math.min(100, Math.round((saved / g.target) * 100)) : 0;
              const monthSaved = round2(g.entries.filter((e) => e.month === curMonth).reduce((a, e) => a + e.amount, 0));
              const mLeft = g.targetMonth ? monthsUntil(g.targetMonth, curMonth) : 0;
              const neededPerMo = g.targetMonth && mLeft > 0 && left > 0 ? Math.ceil(left / mLeft) : 0;
              return (
                <div key={g.id} className="sg-row">
                  <button type="button" className="sg-main" onClick={() => setDetailId(g.id)}>
                    <GoalIconBadge icon={g.icon} />
                    <span className="grow" style={{ minWidth: 0 }}>
                      <span className="sg-title-line">
                        <b className="ellipsis">{g.name}</b>
                        <span className="sg-pct num">{pct}%</span>
                      </span>
                      <span className="sg-track" aria-hidden="true">
                        <i style={{ width: `${pct}%` }} />
                      </span>
                      <span className="sg-sub num">
                        {fmt(saved)} of {fmt(g.target)}
                        {monthSaved > 0 ? ` · +${fmtC(monthSaved)} in ${monthLabel(curMonth, true)}` : ''}
                      </span>
                      {g.targetMonth && (
                        <span className="sg-target-line num">
                          Target {monthLabel(g.targetMonth, true)}
                          {neededPerMo > 0 ? ` · ${fmtC(neededPerMo)}/mo needed` : left === 0 ? ' · Goal reached' : ' · Past due'}
                        </span>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="sg-add-btn"
                    onClick={() => setQuickId(g.id)}
                    aria-label={`Add saving for ${g.name}`}
                  >
                    <IPlus width={15} height={15} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {formOpen.open && (
        <GoalFormSheet
          edit={formOpen.edit}
          onClose={() => setFormOpen({ open: false })}
        />
      )}
      {detailGoal && (
        <GoalDetailSheet
          goal={detailGoal}
          onClose={() => setDetailId(null)}
          onEdit={() => {
            setDetailId(null);
            setFormOpen({ open: true, edit: detailGoal });
          }}
        />
      )}
      {quickGoal && (
        <QuickSaveSheet
          goal={quickGoal}
          onClose={() => setQuickId(null)}
        />
      )}
    </>
  );
}

function GoalFormSheet({ edit, onClose }: { edit?: SavingGoal; onClose: () => void }) {
  const { data, saveGoal } = useStore();
  const [name, setName] = useState(edit?.name ?? '');
  const [icon, setIcon] = useState(edit?.icon ? (EMOJI_TO_KEY[edit.icon] ?? edit.icon) : 'tv');
  const [target, setTarget] = useState(edit ? String(edit.target) : '');
  const [targetMonth, setTargetMonth] = useState(edit?.targetMonth ?? '');
  const [monthly, setMonthly] = useState(edit?.monthlyTarget ? String(edit.monthlyTarget) : '');
  const [err, setErr] = useState('');

  const curMonth = monthKey(todayISO());
  const clean = (s: string) => s.replace(/[^\d.]/g, '');

  const parsedTarget = Number(target) || 0;
  const savedSoFar = edit ? goalSaved(edit) : 0;
  const remaining = Math.max(0, parsedTarget - savedSoFar);
  const mLeft = targetMonth ? monthsUntil(targetMonth, curMonth) : 0;
  const autoMonthly = targetMonth && mLeft > 0 && remaining > 0 ? Math.ceil(remaining / mLeft) : 0;

  const save = async () => {
    const t = Number(target) || 0;
    const m = Number(monthly) || 0;
    if (!name.trim()) return setErr('Enter a goal name.');
    if (!(t > 0)) return setErr('Enter a target amount.');
    await saveGoal({
      id: edit?.id,
      name: name.trim(),
      icon,
      target: round2(t),
      targetMonth: targetMonth || undefined,
      monthlyTarget: m > 0 ? round2(m) : autoMonthly > 0 ? autoMonthly : undefined,
      entries: edit?.entries ?? [],
    });
    toast(edit ? 'Goal updated' : 'Saving goal added');
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={edit ? 'Edit goal' : 'New saving goal'}
      actions={<SaveBtn onClick={save} />}
      footer={<button type="button" className="btn primary" onClick={save}>{edit ? 'Save Changes' : 'Add Goal'}</button>}
    >
      <div className="stack-lg">
        {!edit && (
          <div className="sg-presets">
            {GOAL_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                className={`sg-preset ${name === p.name ? 'on' : ''}`}
                onClick={() => { setName(p.name); setIcon(p.icon); }}
              >
                <GoalIconBadge icon={p.icon} size="sm" />
                <span>{p.name}</span>
              </button>
            ))}
          </div>
        )}

        <Group
          footer={
            autoMonthly > 0
              ? `To reach this by ${monthLabel(targetMonth, true)} (${mLeft} mo), save ~${money(autoMonthly, data.settings.currency, { decimals: false })}/mo.`
              : undefined
          }
        >
          <FieldRow icon={<IEdit />} tile="#10a36b" label="Goal name">
            <input placeholder="e.g. OLED TV, iPhone" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} />
          </FieldRow>
          <FieldRow icon={<IWallet />} tile="#007aff" label={`Target (${data.settings.currency})`}>
            <input inputMode="decimal" placeholder="0" value={target} onChange={(e) => setTarget(clean(e.target.value))} />
          </FieldRow>
          <FieldRow icon={<ICalendar />} tile="#5856d6" label="Target month">
            <input type="month" value={targetMonth} min={curMonth} onChange={(e) => setTargetMonth(e.target.value)} />
          </FieldRow>
          <FieldRow icon={<ICalendar />} tile="#ff9500" label="Monthly plan">
            <input
              inputMode="decimal"
              placeholder={autoMonthly > 0 ? String(autoMonthly) : 'Optional'}
              value={monthly}
              onChange={(e) => setMonthly(clean(e.target.value))}
            />
          </FieldRow>
        </Group>

        <Group header="Icon">
          <div className="sg-icon-grid">
            {GOAL_ICON_DEFS.map((d) => (
              <button
                key={d.key}
                type="button"
                className={`sg-icon-opt ${icon === d.key ? 'on' : ''}`}
                onClick={() => setIcon(d.key)}
                title={d.label}
                aria-label={d.label}
              >
                <GoalIconBadge icon={d.key} size="sm" />
              </button>
            ))}
          </div>
        </Group>

        {err && <div className="group-f bad" style={{ marginTop: -8 }}>{err}</div>}
      </div>
    </Sheet>
  );
}

function QuickSaveSheet({ goal, onClose }: { goal: SavingGoal; onClose: () => void }) {
  const { data, addGoalEntry } = useStore();
  const [amount, setAmount] = useState(goal.monthlyTarget ? String(goal.monthlyTarget) : '');
  const [month, setMonth] = useState(monthKey(todayISO()));
  const cur = data.settings.currency;

  const save = async () => {
    const v = Number(amount) || 0;
    if (!(v > 0)) return toast('Enter an amount', { kind: 'warn' });
    await addGoalEntry(goal.id, v, month);
    toast(`Saved ${money(v, cur, { decimals: false })} for ${goal.name}`);
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={`Save for ${goal.name}`}
      actions={<SaveBtn onClick={save} />}
      footer={<button type="button" className="btn primary" onClick={save}>Log Saving</button>}
    >
      <Group>
        <FieldRow icon={<IWallet />} tile="#10a36b" label={`Amount (${cur})`}>
          <input
            autoFocus
            inputMode="decimal"
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
          />
        </FieldRow>
        <FieldRow icon={<ICalendar />} tile="#007aff" label="Month">
          <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        </FieldRow>
      </Group>
    </Sheet>
  );
}

function GoalDetailSheet({ goal, onClose, onEdit }: { goal: SavingGoal; onClose: () => void; onEdit: () => void }) {
  const { data, addGoalEntry, deleteGoalEntry, deleteGoal } = useStore();
  const cur = data.settings.currency;
  const fmt = (n: number) => money(n, cur, { decimals: false });
  const saved = goalSaved(goal);
  const left = Math.max(0, goal.target - saved);
  const pct = goal.target > 0 ? Math.min(100, Math.round((saved / goal.target) * 100)) : 0;
  const curMonth = monthKey(todayISO());

  const [amount, setAmount] = useState(goal.monthlyTarget ? String(goal.monthlyTarget) : '');
  const [month, setMonth] = useState(curMonth);
  const [celebrate, setCelebrate] = useState(false);

  const log = async () => {
    const v = Number(amount) || 0;
    if (!(v > 0)) return toast('Enter an amount', { kind: 'warn' });
    const hitsGoal = saved < goal.target && saved + v >= goal.target;
    await addGoalEntry(goal.id, v, month);
    setAmount(goal.monthlyTarget ? String(goal.monthlyTarget) : '');
    if (hitsGoal && !prefersReducedMotion()) {
      setCelebrate(true);
      window.setTimeout(() => setCelebrate(false), 950);
      toast(`Goal reached: ${goal.name}!`);
    } else {
      toast(`Saved ${fmt(v)} for ${goal.name}`);
    }
  };

  const mUntilTarget = goal.targetMonth ? monthsUntil(goal.targetMonth, curMonth) : 0;
  const neededPerMo = goal.targetMonth && mUntilTarget > 0 && left > 0 ? Math.ceil(left / mUntilTarget) : 0;
  const monthsLeft = goal.monthlyTarget && goal.monthlyTarget > 0 && left > 0 ? Math.ceil(left / goal.monthlyTarget) : null;

  return (
    <Sheet open onClose={onClose} title={goal.name} actions={<EditBtn onClick={onEdit} />}>
      <div className="stack-lg">
        <div className={`sg-detail-hero ${pct >= 100 ? 'complete' : ''}`}>
          {celebrate && (
            <div className="sg-burst" aria-hidden="true">
              {Array.from({ length: 12 }).map((_, i) => (
                <i key={i} style={{ ['--ang' as string]: `${i * 30}deg` }} />
              ))}
            </div>
          )}
          <div className="sg-detail-ic-wrap">
            <GoalIconBadge icon={goal.icon} size="lg" />
          </div>
          <div className="sg-detail-amt num">{fmt(saved)}</div>
          <div className="sg-detail-sub num">
            {left > 0 ? `${fmt(left)} left of ${fmt(goal.target)}` : `Goal reached! (${fmt(goal.target)})`}
            {!goal.targetMonth && monthsLeft ? ` · ~${monthsLeft} mo at ${fmt(goal.monthlyTarget!)}/mo` : ''}
          </div>
          {goal.targetMonth && (
            <div className="sg-detail-pill num">
              Target {monthLabel(goal.targetMonth, true)}
              {neededPerMo > 0 ? ` · ${fmt(neededPerMo)}/mo needed` : left === 0 ? ' · Done' : ' · Past due'}
            </div>
          )}
          <div className="sg-detail-bar"><i style={{ width: `${pct}%` }} /></div>
          <div className="sg-detail-pct num">{pct}% saved</div>
        </div>

        <Group header="Add monthly saving">
          <FieldRow icon={<IWallet />} tile="#10a36b" label={`Amount (${cur})`}>
            <input inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} />
          </FieldRow>
          <FieldRow icon={<ICalendar />} tile="#007aff" label="Month">
            <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          </FieldRow>
          <button type="button" className="cell tint" style={{ justifyContent: 'center', fontWeight: 700 }} onClick={log}>
            Log saving
          </button>
        </Group>

        {goal.entries.length > 0 && (
          <Group header="Saved history">
            {[...goal.entries]
              .sort((a, b) => b.month.localeCompare(a.month) || b.date.localeCompare(a.date))
              .map((e) => (
                <div key={e.id} className="cell">
                  <span className="grow">
                    <div className="t" style={{ fontWeight: 600 }}>{monthLabel(e.month)}</div>
                    <div className="st">{e.date}</div>
                  </span>
                  <span className="amt num" style={{ color: 'var(--green)', fontWeight: 700 }}>+{fmt(e.amount)}</span>
                  <button
                    type="button"
                    className="sg-del-entry"
                    aria-label="Remove entry"
                    onClick={() => deleteGoalEntry(goal.id, e.id)}
                  >
                    <ITrash width={15} height={15} />
                  </button>
                </div>
              ))}
          </Group>
        )}

        <DeleteRow
          label="Delete goal"
          onConfirm={async () => {
            await deleteGoal(goal.id);
            toast('Goal deleted', { kind: 'info' });
            onClose();
          }}
        />
      </div>
    </Sheet>
  );
}
