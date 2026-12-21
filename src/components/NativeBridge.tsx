import { useEffect, useRef } from 'react';
import { useStore } from '../lib/store';
import { useNav } from '../lib/nav';
import { isDuplicateTxn, parseSms, toDraft } from '../lib/sms';
import { buildAlerts, sendBrowserAlertsIfDue } from '../lib/alerts';
import { money, todayISO } from '../lib/format';
import { ensureNotificationPermission, isAndroid, isNative, notifySmsImport, readSmsSince, smsPermission, syncCardAndGiftNotifications, syncTodoNotifications } from '../lib/native';
import { toast } from './ui';

const FIRST_LOOKBACK = 7 * 86_400_000; // first SMS sync looks at the last week

/** Android-app glue: notifications, app-icon badge and bank-SMS import. Renders nothing; no-op on the web. */
export function NativeBridge() {
  const { status, data, saveTransactions, updateSettings, deleteTransaction } = useStore();
  const nav = useNav();
  const dataRef = useRef(data);
  dataRef.current = data;
  const syncing = useRef(false);

  // Ask for notification permission once, the first time the app opens.
  useEffect(() => {
    if (!isNative || status !== 'ready') return;
    let asked = false;
    try { asked = localStorage.getItem('fx-notif-asked') === '1'; } catch { /* ignore */ }
    if (asked) return;
    try { localStorage.setItem('fx-notif-asked', '1'); } catch { /* ignore */ }
    ensureNotificationPermission().then(() => syncTodoNotifications(dataRef.current.todos ?? []));
  }, [status]);

  // To-do reminders + badge follow the to-do list.
  useEffect(() => {
    if (!isNative || status !== 'ready') return;
    const t = setTimeout(() => syncTodoNotifications(data.todos ?? []), 600);
    return () => clearTimeout(t);
  }, [status, data.todos]);

  // Native card bill & gift card expiry reminders.
  useEffect(() => {
    if (!isNative || status !== 'ready') return;
    const t = setTimeout(() => syncCardAndGiftNotifications(data.cards, data.giftCards), 900);
    return () => clearTimeout(t);
  }, [status, data.cards, data.giftCards]);

  // Webapp / PWA browser notifications on open & tab focus.
  useEffect(() => {
    if (isNative || status !== 'ready') return;
    const fire = () => sendBrowserAlertsIfDue(buildAlerts(dataRef.current));
    const t = setTimeout(fire, 1200);
    const onVis = () => { if (!document.hidden) fire(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [status, data.cards, data.giftCards, data.todos, data.transactions]);

  // Bank SMS → spends, on launch and whenever the app comes back to the foreground.
  useEffect(() => {
    if (!isAndroid || status !== 'ready') return;
    const sync = async (fromResume: boolean) => {
      const d = dataRef.current;
      const mode = d.settings.smsImport ?? 'off';
      if (mode === 'off' || syncing.current) return;
      if (!(await smsPermission())) return;
      syncing.current = true;
      try {
        const since = d.settings.smsLastSync || Date.now() - FIRST_LOOKBACK;
        const msgs = await readSmsSince(since);
        if (!msgs.length) return;
        const newest = Math.max(...msgs.map((m) => m.date));
        const seen = new Set(d.smsSeen ?? []);
        const drafts = msgs
          .map((m) => {
            const p = parseSms(m.body);
            if (!p) return null;
            // The phone's received-time is more reliable than a date written in the text.
            const date = todayISO(new Date(m.date));
            return toDraft({ ...p, date: p.date !== todayISO() || date === todayISO() ? p.date : date }, d.rules ?? [], d.cards);
          })
          .filter((x): x is NonNullable<typeof x> => !!x && x._parsed.kind === 'debit' && !x._ignored && !seen.has(x._hash) && !isDuplicateTxn(x, d.transactions, d.cards));
        updateSettings({ smsLastSync: newest });
        if (!drafts.length) return;
        if (mode === 'review') {
          nav.openMessages(msgs.filter((m) => drafts.some((x) => x._parsed.raw === m.body.trim())).map((m) => m.body.trim()).join('\n\n'));
          return;
        }
        const items = drafts.map(({ _hash, _parsed, _ignored, _dupe, ...t }) => t);
        const before = new Set(d.transactions.map((t) => t.id));
        await saveTransactions(items, drafts.map((x) => x._hash));
        const added = dataRef.current.transactions.filter((t) => !before.has(t.id));
        const total = money(items.reduce((a, t) => a + t.amount, 0), d.settings.currency, { decimals: false });
        toast(`${items.length} spend${items.length === 1 ? '' : 's'} added from SMS`, {
          kind: 'success',
          detail: `${total} · categorised by your rules`,
          action: { label: 'Undo', run: () => added.forEach((t) => deleteTransaction(t.id)) },
        });
        if (!fromResume) notifySmsImport(items.length, total);
      } catch (e) {
        console.warn('SMS sync failed', e);
      } finally {
        syncing.current = false;
      }
    };
    sync(false);
    let remove: (() => void) | undefined;
    import('@capacitor/app').then(({ App }) =>
      App.addListener('appStateChange', ({ isActive }) => isActive && sync(true)).then((h) => (remove = () => h.remove())),
    );
    return () => remove?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  // Tapping a notification opens the relevant tab.
  useEffect(() => {
    if (!isNative) return;
    let remove: (() => void) | undefined;
    import('@capacitor/local-notifications').then(({ LocalNotifications }) =>
      LocalNotifications.addListener('localNotificationActionPerformed', (e) => {
        const kind = (e.notification.extra as { kind?: string } | undefined)?.kind;
        nav.go(kind === 'sms' ? 'spends' : kind === 'bill' ? 'cards' : kind === 'gift' ? 'gifts' : 'home');
      }).then((h) => (remove = () => h.remove())),
    );
    return () => remove?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
