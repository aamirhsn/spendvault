import type { ReactNode } from 'react';
import type { Tab } from '../lib/nav';
import { ICard, IGift, IHome, IPlus, IReceipt } from './Icons';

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

/** Dark navy icon-only floating dock with a centered cobalt-blue "+" button and optional mini utility bar above it. */
export function TabBar({
  tab,
  onChange,
  onAddSpend,
  utilityBar,
}: {
  tab: Tab;
  onChange: (t: Tab) => void;
  onAddSpend: () => void;
  utilityBar?: ReactNode;
}) {
  const col = COL_INDEX[tab];

  const renderTab = ({ id, label, Icon }: { id: Tab; label: string; Icon: typeof IHome }) => (
    <button
      key={id}
      type="button"
      className={`ndock-tab ${tab === id ? 'active' : ''}`}
      onClick={() => onChange(id)}
      aria-label={label}
      aria-current={tab === id ? 'page' : undefined}
    >
      <Icon strokeWidth={tab === id ? 2.2 : 1.9} width={22} height={22} />
    </button>
  );

  return (
    <div className="tabbar-wrap">
      {utilityBar}
      <nav className="ndock" aria-label="Main">
        {col !== undefined && (
          <span
            className="ndock-lens"
            style={{
              width: 'calc((100% - 12px) / 5)',
              transform: `translateX(${col * 100}%)`,
            }}
          />
        )}
        {LEFT_TABS.map(renderTab)}
        <div className="ndock-plus-slot">
          <button
            type="button"
            className="ndock-plus"
            onClick={onAddSpend}
            aria-label="Add spend"
          >
            <IPlus strokeWidth={2.5} width={24} height={24} />
          </button>
        </div>
        {RIGHT_TABS.map(renderTab)}
      </nav>
    </div>
  );
}
