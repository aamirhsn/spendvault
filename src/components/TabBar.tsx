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

/** Floating glass dock with a centered "+" button that opens Add Spend directly. */
export function TabBar({
  tab,
  onChange,
  onAddSpend,
}: {
  tab: Tab;
  onChange: (t: Tab) => void;
  onAddSpend: () => void;
}) {
  const col = COL_INDEX[tab];

  const renderTab = ({ id, label, Icon }: { id: Tab; label: string; Icon: typeof IHome }) => (
    <button
      key={id}
      type="button"
      className={`tab ${tab === id ? 'active' : ''}`}
      onClick={() => onChange(id)}
      aria-current={tab === id ? 'page' : undefined}
    >
      <Icon className="tab-ic" strokeWidth={tab === id ? 2.25 : 1.85} />
      <span>{label}</span>
    </button>
  );

  return (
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
            className="tab-plus"
            onClick={onAddSpend}
            aria-label="Add spend"
          >
            <IPlus strokeWidth={2.5} />
          </button>
        </div>
        {RIGHT_TABS.map(renderTab)}
      </nav>
    </div>
  );
}
