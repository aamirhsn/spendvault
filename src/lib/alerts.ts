import type { VaultData } from './types';
import { daysUntil, money, monthKey, nextDayOfMonth, parseISO, todayISO } from './format';

export type AlertSeverity = 'bad' | 'warn' | 'info';
export type AlertTarget = 'cards' | 'gifts' | 'todos' | 'spends' | 'home';

export interface AppAlert {
  id: string;
  severity: AlertSeverity;
  title: string;
  subtitle: string;
  target: AlertTarget;
}

const DISMISS_KEY = 'fx-alerts-dismissed';
const BROWSER_NOTIF_KEY = 'fx-browser-notifs';

function cycleStartISO(statementDay?: number) {
  const now = new Date();
  if (!statementDay) return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const clamp = (y: number, m: number) => Math.min(statementDay, new Date(y, m + 1, 0).getDate());
  let d = new Date(now.getFullYear(), now.getMonth(), clamp(now.getFullYear(), now.getMonth()));
  if (d > now) d = new Date(now.getFullYear(), now.getMonth() - 1, clamp(now.getFullYear(), now.getMonth() - 1));
  d.setDate(d.getDate() + 1);
  return todayISO(d);
}

/** Build live, prioritized local alerts across cards, utilisation, to-dos, gift cards & budget. */
export function buildAlerts(data: VaultData): AppAlert[] {
  const { cards, giftCards, todos = [], transactions: txns, settings } = data;
  const cur = settings.currency;
  const hide = settings.hideAmounts;
  const fmt = (n: number) => money(n, cur, { hide, decimals: false });
  const today = todayISO();
  const curMonth = monthKey(today);
  const list: AppAlert[] = [];

  // 1. Credit card overdue, due soon, and high utilisation
  for (const c of cards) {
    if (c.kind !== 'credit') continue;
    const label = c.name || c.bank;
    const over = c.overdue ?? 0;
    const owed = (c.totalDue ?? 0) + over;
    const due = c.dueDay ? nextDayOfMonth(c.dueDay) : null;
    const days = due ? daysUntil(due) : null;

    if (over > 0) {
      list.push({
        id: `card-over:${c.id}`,
        severity: 'bad',
        title: `${label} overdue`,
        subtitle: `${fmt(over)} unpaid from a previous statement`,
        target: 'cards',
      });
    } else if (owed > 0 && due && days != null && days <= 7) {
      list.push({
        id: `card-due:${c.id}:${todayISO(due)}`,
        severity: days <= 2 ? 'bad' : 'warn',
        title: days === 0 ? `${label} due today` : `${label} due in ${days}d`,
        subtitle: `${fmt(owed)} due on ${due.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`,
        target: 'cards',
      });
    }

    if (c.creditLimit && c.creditLimit > 0) {
      const from = cycleStartISO(c.statementDay);
      const paid = !!c.lastPaid && c.lastPaid >= from;
      const cycleSpend = txns
        .filter((t) => t.payment.type === 'card' && t.payment.cardId === c.id && t.date >= from)
        .reduce((a, t) => a + Math.max(0, t.amount - t.giftCards.reduce((s, g) => s + g.amount, 0)), 0);
      const used = (paid ? 0 : owed) + cycleSpend;
      const pct = Math.round((used / c.creditLimit) * 100);
      if (pct >= 30) {
        list.push({
          id: `card-util:${c.id}:${pct >= 50 ? 'hi' : 'mid'}`,
          severity: pct >= 50 ? 'bad' : 'warn',
          title: `${label} at ${pct}% limit`,
          subtitle: `${fmt(used)} of ${fmt(c.creditLimit)} — aim for under 30%`,
          target: 'cards',
        });
      }
    }
  }

  // 2. To-dos due today or overdue
  const dueTodos = todos.filter((t) => !t.done && t.due && t.due <= today);
  if (dueTodos.length === 1) {
    const t = dueTodos[0];
    list.push({
      id: `todo:${t.id}:${t.due}`,
      severity: t.due! < today ? 'bad' : 'warn',
      title: t.due! < today ? 'Overdue to-do' : 'To-do due today',
      subtitle: t.title,
      target: 'todos',
    });
  } else if (dueTodos.length > 1) {
    list.push({
      id: `todos:${dueTodos.length}:${today}`,
      severity: dueTodos.some((t) => t.due! < today) ? 'bad' : 'warn',
      title: `${dueTodos.length} to-dos due`,
      subtitle: dueTodos.slice(0, 2).map((t) => t.title).join(' · '),
      target: 'todos',
    });
  }

  // 3. Gift cards expiring in <= 7 days
  for (const g of giftCards) {
    if (g.archived || g.balance <= 0 || !g.expiry) continue;
    const d = daysUntil(parseISO(g.expiry));
    if (d >= 0 && d <= 7) {
      list.push({
        id: `gift-exp:${g.id}:${g.expiry}`,
        severity: d <= 2 ? 'bad' : 'warn',
        title: d === 0 ? `${g.brand} gift card expires today` : `${g.brand} expires in ${d}d`,
        subtitle: `${fmt(g.balance)} remaining balance`,
        target: 'gifts',
      });
    }
  }

  // 4. Monthly budget crossing 80% / 100%
  const catSum = Object.values(settings.categoryBudgets ?? {}).reduce((a, b) => a + (b > 0 ? b : 0), 0);
  const limit = settings.monthlyBudget || catSum;
  if (limit > 0) {
    const spent = txns.filter((t) => monthKey(t.date) === curMonth).reduce((a, t) => a + t.amount, 0);
    const pct = Math.round((spent / limit) * 100);
    if (pct >= 80) {
      list.push({
        id: `budget:${curMonth}:${pct >= 100 ? 'over' : 'near'}`,
        severity: pct >= 100 ? 'bad' : 'warn',
        title: pct >= 100 ? 'Monthly budget exceeded' : `${pct}% of monthly budget used`,
        subtitle: `${fmt(spent)} spent of ${fmt(limit)}`,
        target: 'spends',
      });
    }
  }

  const rank: Record<AlertSeverity, number> = { bad: 0, warn: 1, info: 2 };
  return list.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

/** Read today's dismissed alert IDs from localStorage. */
export function loadDismissedAlerts(): Set<string> {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as { day: string; ids: string[] };
    if (parsed.day !== todayISO()) return new Set();
    return new Set(parsed.ids);
  } catch {
    return new Set();
  }
}

export function saveDismissedAlerts(ids: Set<string>) {
  try {
    localStorage.setItem(DISMISS_KEY, JSON.stringify({ day: todayISO(), ids: [...ids] }));
  } catch {
    /* ignore */
  }
}

export const browserNotifsSupported = () => typeof window !== 'undefined' && 'Notification' in window;

export function getBrowserNotifsEnabled(): boolean {
  try {
    return browserNotifsSupported() && Notification.permission === 'granted' && localStorage.getItem(BROWSER_NOTIF_KEY) === '1';
  } catch {
    return false;
  }
}

export async function setBrowserNotifsEnabled(on: boolean): Promise<boolean> {
  if (!browserNotifsSupported()) return false;
  if (!on) {
    try { localStorage.setItem(BROWSER_NOTIF_KEY, '0'); } catch { /* ignore */ }
    return false;
  }
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  const granted = perm === 'granted';
  try { localStorage.setItem(BROWSER_NOTIF_KEY, granted ? '1' : '0'); } catch { /* ignore */ }
  return granted;
}

/** Fire up to 2 OS notifications per day for unread critical/warning alerts while the webapp is open. */
export function sendBrowserAlertsIfDue(alerts: AppAlert[]) {
  if (!getBrowserNotifsEnabled()) return;
  const urgent = alerts.filter((a) => a.severity !== 'info');
  if (!urgent.length) return;
  const sentKey = 'fx-browser-notifs-sent';
  try {
    const raw = localStorage.getItem(sentKey);
    const prev = raw ? (JSON.parse(raw) as { day: string; ids: string[] }) : { day: todayISO(), ids: [] };
    const seen = prev.day === todayISO() ? new Set(prev.ids) : new Set<string>();
    const fresh = urgent.filter((a) => !seen.has(a.id)).slice(0, 2);
    if (!fresh.length) return;
    for (const a of fresh) {
      new Notification(a.title, { body: a.subtitle, icon: './icon-192.png', tag: a.id });
      seen.add(a.id);
    }
    localStorage.setItem(sentKey, JSON.stringify({ day: todayISO(), ids: [...seen] }));
  } catch {
    /* ignore */
  }
}
