import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from './lib/store';
import { NavCtx, type Intent, type Nav, type SpendDraft, type Tab } from './lib/nav';
import { todayISO } from './lib/format';
import { toast } from './components/ui';
import { TabBar } from './components/TabBar';
import { ToastHost } from './components/ui';
import { ReceiptSheet } from './components/ReceiptSheet';
import { TodoSheet, sortTodos } from './components/Todos';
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
  const { status, data } = useStore();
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

  const today = todayISO();
  const openTodos = useMemo(() => sortTodos((data.todos ?? []).filter((t) => !t.done)), [data.todos]);
  const dueTodos = useMemo(() => openTodos.filter((t) => t.due && t.due <= today).length, [openTodos, today]);

  // Bank SMS handed over by an iOS Shortcut: …/spendvault/#sms=<url-encoded message>
  useEffect(() => {
    if (status !== 'ready') return;
    const read = () => {
      const m = location.hash.match(/[#&]sms=([^&]*)/);
      if (!m) return;
      let text = m[1];
      try { text = decodeURIComponent(text.replace(/\+/g, ' ')); } catch { /* keep raw */ }
      history.replaceState(null, '', location.pathname + location.search);
      setMessages({ open: true, text });
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [status]);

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

  if (status === 'loading') return null;
  if (status === 'migrate')
    return (
      <>
        <MigrateScreen />
        <ToastHost />
      </>
    );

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
        onOpenTodos={() => setTodoOpen(true)}
        onOpenScanner={() => go('scan')}
        todoOpenCount={openTodos.length}
        todoDueCount={dueTodos}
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
