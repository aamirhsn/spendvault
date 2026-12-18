import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Tab } from '../lib/nav';
import { ICard, IChecklist, IGift, IHome, IPlus, IReceipt, IScan } from './Icons';

const LEFT_TABS: { id: Tab; label: string; Icon: typeof IHome }[] = [
  { id: 'home', label: 'Home', Icon: IHome },
  { id: 'spends', label: 'Spends', Icon: IReceipt },
];

const RIGHT_TABS: { id: Tab; label: string; Icon: typeof IHome }[] = [
  { id: 'gifts', label: 'Gifts', Icon: IGift },
  { id: 'cards', label: 'Cards', Icon: ICard },
];

const COL_INDEX: Partial<Record<Tab, number>> = {
  home: 0,
  spends: 1,
  gifts: 3,
  cards: 4,
};

/** Mintday-inspired floating glass dock with a centered "+" quick-action hub. */
export function TabBar({
  tab,
  onChange,
  onAddSpend,
  onOpenTodos,
  onOpenScanner,
  todoOpenCount = 0,
  todoDueCount = 0,
}: {
  tab: Tab;
  onChange: (t: Tab) => void;
  onAddSpend: () => void;
  onOpenTodos: () => void;
  onOpenScanner: () => void;
  todoOpenCount?: number;
  todoDueCount?: number;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const col = COL_INDEX[tab];

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const actions = [
    {
      id: 'spend',
      label: 'Add spend',
      sub: 'Log a purchase',
      color: 'linear-gradient(145deg, #1fb36b, #0e8b52)',
      icon: <IReceipt />,
      run: onAddSpend,
    },
    {
      id: 'todo',
      label: 'To-do',
      sub: todoOpenCount > 0 ? `${todoOpenCount} open${todoDueCount > 0 ? ` · ${todoDueCount} due` : ''}` : 'Reminders & bills',
      badge: todoOpenCount,
      due: todoDueCount > 0,
      color: 'linear-gradient(145deg, #ffb340, #ff8a00)',
      icon: <IChecklist />,
      run: onOpenTodos,
    },
    {
      id: 'scan',
      label: 'MCC scanner',
      sub: 'Scan UPI QR code',
      color: 'linear-gradient(145deg, #3b82f6, #1d56b3)',
      icon: <IScan />,
      run: onOpenScanner,
    },
  ];

  const renderTab = ({ id, label, Icon }: { id: Tab; label: string; Icon: typeof IHome }) => (
    <button
      key={id}
      type="button"
      className={`tab ${tab === id ? 'active' : ''}`}
      onClick={() => {
        setMenuOpen(false);
        onChange(id);
      }}
      aria-current={tab === id ? 'page' : undefined}
    >
      <Icon className="tab-ic" strokeWidth={tab === id ? 2.25 : 1.85} />
      <span>{label}</span>
    </button>
  );

  return (
    <>
      {menuOpen &&
        createPortal(
          <>
            <div className="center-fab-scrim" onClick={() => setMenuOpen(false)} />
            <div className="center-fab-menu" role="menu" aria-label="Quick actions">
              {actions.map((a, i) => (
                <button
                  key={a.id}
                  type="button"
                  role="menuitem"
                  className="center-fab-item"
                  style={{ animationDelay: `${(actions.length - 1 - i) * 35}ms` }}
                  onClick={() => {
                    setMenuOpen(false);
                    a.run();
                  }}
                >
                  <span className="center-fab-ic" style={{ background: a.color }}>
                    {a.icon}
                  </span>
                  <span className="center-fab-txt">
                    <b>{a.label}</b>
                    <small>{a.sub}</small>
                  </span>
                  {a.badge ? (
                    <span className={`center-fab-pill ${a.due ? 'due' : ''}`}>{a.badge}</span>
                  ) : null}
                </button>
              ))}
            </div>
          </>,
          document.body,
        )}

      <div className="tabbar-wrap">
        <nav className="tabbar tabbar-5 liquid" aria-label="Main">
          {col !== undefined && (
            <span
              className="tab-lens"
              style={{
                width: 'calc((100% - 10px) / 5)',
                transform: `translateX(${col * 100}%)`,
              }}
            />
          )}
          {LEFT_TABS.map(renderTab)}
          <div className="tab-plus-slot">
            <button
              type="button"
              className={`tab-plus ${menuOpen ? 'open' : ''} ${tab === 'scan' ? 'scan-on' : ''}`}
              onClick={() => setMenuOpen((o) => !o)}
              aria-label={menuOpen ? 'Close quick actions' : 'Add spend, to-do, or MCC scanner'}
              aria-expanded={menuOpen}
            >
              <IPlus strokeWidth={2.5} />
              {!menuOpen && todoOpenCount > 0 && (
                <span className={`tab-plus-dot ${todoDueCount > 0 ? 'due' : ''}`} aria-hidden="true" />
              )}
            </button>
          </div>
          {RIGHT_TABS.map(renderTab)}
        </nav>
      </div>
    </>
  );
}
