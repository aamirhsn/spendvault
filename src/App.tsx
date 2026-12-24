import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from './lib/store';
import { NavCtx, type Intent, type Nav, type SpendDraft, type Tab } from './lib/nav';
import { toast } from './components/ui';
import { IChecklist, IScan } from './components/Icons';
import { isDuplicateTxn, parseSms, splitMessages, toDraft } from './lib/sms';
import { money, todayISO } from './lib/format';
import { TabBar } from './components/TabBar';
import { ToastHost } from './components/ui';
import { ReceiptSheet } from './components/ReceiptSheet';
import { TodoSheet } from './components/Todos';
import { MigrateScreen, UnlockSheet } from './screens/Lock';
import { MessagesSheet } from './screens/Messages';
import { Home } from './screens/Home';
import { Spends } from './screens/Spends';
import { SpendForm } from './screens/SpendForm';
import { Scanner } from './screens/Scanner';
import { GiftCards } from './screens/GiftCards';
import { Cards } from './screens/Cards';
import { SettingsSheet } from './screens/Settings';
import type { Transaction } from './lib/types';
import { NativeBridge } from './components/NativeBridge';

const THEME_KEY = 'sv-theme'; // non-sensitive UI preference, kept outside the vault so the lock screen matches

function useTheme(pref: string | undefined) {
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(THEME_KEY);
    } catch {
      /* ignore */
    }
    const choice = pref ?? stored ?? 'system';
    try {
      if (pref) localStorage.setItem(THEME_KEY, pref);
    } catch {
      /* ignore */
    }
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      const light = choice === 'light' || (choice === 'system' && mq.matches);
      document.documentElement.dataset.theme = light ? 'light' : 'dark';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#f2f2f7' : '#000000');
      // Android app: dark status-bar icons on the light theme, light icons on the dark theme.
      if ((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) {
        import('@capacitor/status-bar').then(({ StatusBar, Style }) => StatusBar.setStyle({ style: light ? Style.Light : Style.Dark }).catch(() => {}));
      }
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [pref]);
}


export default function App() {
  const { status, data, saveTransactions, deleteTransaction } = useStore();
  const dataRef = useRef(data);
  dataRef.current = data;
  useTheme(status === 'ready' ? data.settings.theme : undefined);
  const [tab, setTab] = useState<Tab>('home');
  const [form, setForm] = useState<{ open: boolean; draft?: SpendDraft; edit?: Transaction }>({ open: false });
  const [receipt, setReceipt] = useState<Transaction | null>(null);
  const [todoOpen, setTodoOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const [messages, setMessages] = useState<{ open: boolean; text?: string }>({ open: false });
  const [intent, setIntent] = useState<Intent>(null);
  const [highlightedTxnId, setHighlightedTxnId] = useState<string | null>(null);
  const flashTimer = useRef<number>(0);

  // Bank SMS handed over by an iOS Shortcut (#sms=... review, #sms-auto=... one-tap auto-add)
  // OR via Android Chrome PWA Share Target (?text=... / ?title=...).
  useEffect(() => {
    if (status !== 'ready') return;
    const autoAddText = async (raw: string) => {
      const d = dataRef.current;
      const seen = new Set(d.smsSeen ?? []);
      const drafts = splitMessages(raw)
        .map(parseSms)
        .filter((p): p is NonNullable<typeof p> => !!p)
        .map((p) => toDraft(p, d.rules ?? [], d.cards))
        .filter((x) => x._parsed.kind === 'debit' && !x._ignored && !seen.has(x._hash) && !isDuplicateTxn(x, d.transactions, d.cards));
      if (!drafts.length) {
        setMessages({ open: true, text: raw });
        return;
      }
      const items = drafts.map(({ _hash, _parsed, _ignored, _dupe, ...t }) => t);
      const before = new Set(d.transactions.map((t) => t.id));
      await saveTransactions(items, drafts.map((x) => x._hash));
      const added = dataRef.current.transactions.filter((t) => !before.has(t.id));
      const total = money(items.reduce((a, t) => a + t.amount, 0), d.settings.currency, { decimals: false });
      toast(`${items.length} spend${items.length === 1 ? '' : 's'} auto-added`, {
        kind: 'success',
        detail: `${total} · from message`,
        action: { label: 'Undo', run: () => added.forEach((t) => deleteTransaction(t.id)) },
      });
    };

    const read = () => {
      // 1. PWA Share Target (?text=... or ?title=...)
      const qs = new URLSearchParams(location.search);
      const shared = [qs.get('title'), qs.get('text'), qs.get('url')].filter(Boolean).join('\n').trim();
      if (shared && (qs.has('text') || qs.has('title'))) {
        qs.delete('title');
        qs.delete('text');
        qs.delete('url');
        const nextSearch = qs.toString();
        history.replaceState(null, '', location.pathname + (nextSearch ? `?${nextSearch}` : '') + location.hash);
        setMessages({ open: true, text: shared });
        return;
      }

      // 2. Hash handoff (#sms=... or #sms-auto=...)
      const autoMatch = location.hash.match(/[#&]sms-auto=([^&]*)/);
      const reviewMatch = location.hash.match(/[#&]sms=([^&]*)/);
      const m = autoMatch ?? reviewMatch;
      if (!m) return;
      let text = m[1];
      try { text = decodeURIComponent(text.replace(/\+/g, ' ')); } catch { /* keep raw */ }
      history.replaceState(null, '', location.pathname + location.search);
      if (autoMatch) void autoAddText(text);
      else setMessages({ open: true, text });
    };

    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [status, saveTransactions, deleteTransaction]);

  const go = useCallback((t: Tab) => {
    setTab(t);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const flashTxn = useCallback((id: string) => {
    window.clearTimeout(flashTimer.current);
    setHighlightedTxnId(id);
    flashTimer.current = window.setTimeout(() => setHighlightedTxnId(null), 700);
  }, []);

  const nav = useMemo<Nav>(
    () => ({
      tab,
      go,
      newSpend: (draft) => setForm({ open: true, draft }),
      editSpend: (t) => setForm({ open: true, edit: t }),
      openReceipt: (t) => setReceipt(t),
      openTodos: () => setTodoOpen(true),
      openSettings: () => setSettings(true),
      openMessages: (text?: string) => setMessages({ open: true, text }),
      pasteMessages: () => {
        // readText() must run inside the tap itself for iOS to allow it.
        const read = navigator.clipboard?.readText?.();
        if (!read) return setMessages({ open: true });
        read
          .then((t) => {
            if (!t.trim()) toast('Nothing to paste', { kind: 'info', detail: 'Copy a bank SMS first, then tap 💬 again.' });
            setMessages({ open: true, text: t.trim() || undefined });
          })
          .catch(() => setMessages({ open: true }));
      },
      highlightedTxnId,
      flashTxn,
      intent,
      goAdd: (i) => {
        setIntent(i);
        go(i === 'gift' ? 'gifts' : 'cards');
      },
      clearIntent: () => setIntent(null),
    }),
    [tab, go, intent, highlightedTxnId, flashTxn],
  );

  // Keep receipt synced if transaction is edited or deleted while open
  const activeReceipt = receipt ? data.transactions.find((x) => x.id === receipt.id) ?? null : null;

  if (status === 'loading')
    return (
      <div className="fx-splash" role="status" aria-label="Unlocking Fiscus">
        <div className="fx-splash-wrap">
          <span className="fx-pulse-ring" aria-hidden="true" />
          <span className="fx-pulse-ring d2" aria-hidden="true" />
          <svg className="fx-splash-mark" viewBox="0 0 1024 1024" width="64" height="64" aria-hidden="true">
            <defs>
              <linearGradient id="sp-c1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ff7a59" /><stop offset="1" stopColor="#ff4d6d" /></linearGradient>
              <linearGradient id="sp-c2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ffa24c" /><stop offset="1" stopColor="#ff7a59" /></linearGradient>
              <linearGradient id="sp-c3" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ffc94a" /><stop offset="1" stopColor="#ffa24c" /></linearGradient>
            </defs>
            <rect width="1024" height="1024" rx="240" fill="#fff4ea" />
            <rect x="270" y="250" width="490" height="150" rx="75" fill="url(#sp-c1)" />
            <rect x="270" y="440" width="380" height="150" rx="75" fill="url(#sp-c2)" />
            <rect x="270" y="630" width="170" height="150" rx="75" fill="url(#sp-c3)" />
          </svg>
        </div>
      </div>
    );
  if (status === 'migrate')
    return (
      <>
        <MigrateScreen />
        <ToastHost />
      </>
    );

  const today = todayISO();
  const openTodoList = useMemo(() => (data.todos ?? []).filter((t) => !t.done), [data.todos]);
  const dueTodoCount = useMemo(() => openTodoList.filter((t) => t.due && t.due <= today).length, [openTodoList, today]);
  const miniBar = tab === 'home' ? (
    <div className="mini-dock" role="region" aria-label="Quick actions">
      <button
        type="button"
        className={`mini-dock-btn ${dueTodoCount > 0 ? 'due' : ''}`}
        onClick={() => setTodoOpen(true)}
        aria-label="Open to-do list"
      >
        <span className="mini-dock-ic amber" aria-hidden="true">
          <IChecklist width={15} height={15} strokeWidth={2.2} />
        </span>
        <span className="mini-dock-lbl">To-do</span>
        {dueTodoCount > 0 ? (
          <span className="mini-dock-badge due num">{dueTodoCount} due</span>
        ) : openTodoList.length > 0 ? (
          <span className="mini-dock-badge num">{openTodoList.length}</span>
        ) : null}
      </button>
      <span className="mini-dock-sep" aria-hidden="true" />
      <button
        type="button"
        className="mini-dock-btn"
        onClick={() => go('scan')}
        aria-label="Open MCC scanner"
      >
        <span className="mini-dock-ic indigo" aria-hidden="true">
          <IScan width={15} height={15} strokeWidth={2.2} />
        </span>
        <span className="mini-dock-lbl">Scan MCC</span>
      </button>
    </div>
  ) : undefined;

  return (
    <NavCtx.Provider value={nav}>
      <div className="app">
        {tab === 'home' && <Home />}
        {tab === 'spends' && <Spends />}
        {tab === 'scan' && <Scanner />}
        {tab === 'gifts' && <GiftCards />}
        {tab === 'cards' && <Cards />}
      </div>
      <TabBar
        tab={tab}
        onChange={go}
        onAddSpend={() => nav.newSpend()}
        utilityBar={miniBar}
      />
      {activeReceipt && (
        <ReceiptSheet
          transaction={activeReceipt}
          onClose={() => setReceipt(null)}
          onEdit={(t) => {
            setReceipt(null);
            setForm({ open: true, edit: t });
          }}
          onDone={(t) => {
            setReceipt(null);
            flashTxn(t.id);
          }}
        />
      )}
      {form.open && <SpendForm draft={form.draft} edit={form.edit} onClose={() => setForm({ open: false })} />}
      {todoOpen && <TodoSheet onClose={() => setTodoOpen(false)} />}
      <SettingsSheet open={settings} onClose={() => setSettings(false)} />
      {messages.open && <MessagesSheet initialText={messages.text} onClose={() => setMessages({ open: false })} />}
      <UnlockSheet />
      <ToastHost />
      <NativeBridge />
    </NavCtx.Provider>
  );
}
