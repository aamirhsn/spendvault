import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import type { SavingGoal } from '../lib/types';
import { money, monthKey, monthLabel, round2, todayISO } from '../lib/format';
import { ICalendar, IEdit, IPlus, ITrash, IWallet } from './Icons';
import { DeleteRow, EditBtn, FieldRow, Group, SaveBtn, Sheet, toast } from './ui';

const GOAL_ICONS = ['📺', '📱', '💻', '✈️', '🛵', '🚗', '🏠', '💍', '🎧', '🎮', '🎓', '🛡️'];
const GOAL_PRESETS = [
  { name: 'TV', icon: '📺' },
  { name: 'Phone', icon: '📱' },
  { name: 'Laptop', icon: '💻' },
  { name: 'Trip', icon: '✈️' },
];

const goalSaved = (g: SavingGoal) => round2(g.entries.reduce((a, e) => a + e.amount, 0));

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
            <span className="sg-empty-ic" aria-hidden="true">🎯</span>
            <span className="grow">
              <b>Start a saving goal</b>
              <small>Track monthly savings for a TV, phone, trip, or anything else.</small>
            </span>
          </button>
        ) : (
          <div className="sg-list">
            {goals.map((g) => {
              const saved = goalSaved(g);
              const pct = g.target > 0 ? Math.min(100, Math.round((saved / g.target) * 100)) : 0;
              const monthSaved = round2(g.entries.filter((e) => e.month === curMonth).reduce((a, e) => a + e.amount, 0));
              return (
                <div key={g.id} className="sg-row">
                  <button type="button" className="sg-main" onClick={() => setDetailId(g.id)}>
                    <span className="sg-ic" aria-hidden="true">{g.icon}</span>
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
  const [icon, setIcon] = useState(edit?.icon ?? '📺');
  const [target, setTarget] = useState(edit ? String(edit.target) : '');
  const [monthly, setMonthly] = useState(edit?.monthlyTarget ? String(edit.monthlyTarget) : '');
  const [err, setErr] = useState('');

  const clean = (s: string) => s.replace(/[^\d.]/g, '');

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
      monthlyTarget: m > 0 ? round2(m) : undefined,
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
                <span>{p.icon}</span> {p.name}
              </button>
            ))}
          </div>
        )}

        <Group>
          <FieldRow icon={<IEdit />} tile="#10a36b" label="Goal name">
            <input placeholder="e.g. OLED TV, iPhone" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} />
          </FieldRow>
          <FieldRow icon={<IWallet />} tile="#007aff" label={`Target (${data.settings.currency})`}>
            <input inputMode="decimal" placeholder="0" value={target} onChange={(e) => setTarget(clean(e.target.value))} />
          </FieldRow>
          <FieldRow icon={<ICalendar />} tile="#ff9500" label="Monthly plan">
            <input inputMode="decimal" placeholder="Optional" value={monthly} onChange={(e) => setMonthly(clean(e.target.value))} />
          </FieldRow>
        </Group>

        <Group header="Icon">
          <div className="sg-icon-grid">
            {GOAL_ICONS.map((em) => (
              <button
                key={em}
                type="button"
                className={`sg-icon-opt ${icon === em ? 'on' : ''}`}
                onClick={() => setIcon(em)}
              >
                {em}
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

  const [amount, setAmount] = useState(goal.monthlyTarget ? String(goal.monthlyTarget) : '');
  const [month, setMonth] = useState(monthKey(todayISO()));

  const log = async () => {
    const v = Number(amount) || 0;
    if (!(v > 0)) return toast('Enter an amount', { kind: 'warn' });
    await addGoalEntry(goal.id, v, month);
    setAmount(goal.monthlyTarget ? String(goal.monthlyTarget) : '');
    toast(`Saved ${fmt(v)} for ${goal.name}`);
  };

  const monthsLeft = goal.monthlyTarget && goal.monthlyTarget > 0 && left > 0 ? Math.ceil(left / goal.monthlyTarget) : null;

  return (
    <Sheet open onClose={onClose} title={goal.name} actions={<EditBtn onClick={onEdit} />}>
      <div className="stack-lg">
        <div className="sg-detail-hero">
          <div className="sg-detail-ic" aria-hidden="true">{goal.icon}</div>
          <div className="sg-detail-amt num">{fmt(saved)}</div>
          <div className="sg-detail-sub num">
            {left > 0 ? `${fmt(left)} left of ${fmt(goal.target)}` : `Goal reached! (${fmt(goal.target)})`}
            {monthsLeft ? ` · ~${monthsLeft} mo at ${fmt(goal.monthlyTarget!)}/mo` : ''}
          </div>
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
