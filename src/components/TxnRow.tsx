import { money, prettyDate } from '../lib/format';
import { txnDiscount, txnEffectiveAmount } from '../lib/gc';
import { Logo, findBrand } from '../lib/logos';
import type { Merchant, PaymentCard, Settings, Transaction } from '../lib/types';
import { CatIcon } from './CatIcon';
import { SwipeRow, toast } from './ui';
import { useStore } from '../lib/store';

export const PAYMENT_LABELS: Record<string, string> = {
  card: 'Card', upi: 'UPI', cash: 'Cash', netbanking: 'Net banking', wallet: 'Wallet', giftcard: 'Gift card only', other: 'Other',
};

export function paymentLabel(t: Transaction, cards: PaymentCard[]) {
  if (t.payment.type === 'card') {
    const c = cards.find((x) => x.id === t.payment.cardId);
    return c ? `${c.name || c.bank} ••${c.last4}` : 'Removed card';
  }
  return PAYMENT_LABELS[t.payment.type] ?? 'Other';
}

/** Merchant logo when the spend mentions a known brand, otherwise the coloured category icon. */
export function TxnIcon({ t, merchants, size = 40 }: { t: Transaction; merchants?: Merchant[]; size?: number }) {
  const m = t.merchantId ? merchants?.find((x) => x.id === t.merchantId) : undefined;
  const brand = findBrand(m?.name) ?? findBrand(t.description);
  if (brand) return <span className="logo-round" style={{ width: size, height: size }}><Logo name={brand} preferMark /></span>;
  return <CatIcon name={t.category} size={size} round />;
}

export function TxnRow({
  t,
  cards,
  settings,
  merchants,
  onClick,
  onDelete,
  showDate = false,
  highlighted = false,
}: {
  t: Transaction;
  cards: PaymentCard[];
  settings: Settings;
  merchants?: Merchant[];
  onClick?: () => void;
  onDelete?: () => void;
  showDate?: boolean;
  highlighted?: boolean;
}) {
  const { data } = useStore();
  const gift = t.giftCards.reduce((a, g) => a + g.amount, 0);
  const disc = txnDiscount(t, data.giftCards);
  const displayAmt = txnEffectiveAmount(t, data.giftCards);
  const subParts = [t.category];
  if (t.channel) subParts.push(`via ${t.channel}`);
  if (showDate) subParts.push(prettyDate(t.date));
  const sub = subParts.join(' · ');
  const row = (
    <button className={`cell txn-btn ${highlighted ? 'txn-flash' : ''}`} style={{ ['--inset' as string]: '68px' }} onClick={onClick}>
      <span className="txn-ic-wrap">
        <TxnIcon t={t} merchants={merchants} />
        {highlighted && (
          <span className="txn-burst" aria-hidden="true">
            <i /><i /><i /><i /><i /><i />
          </span>
        )}
      </span>
      <span className="grow">
        <div className="t ellipsis" style={{ fontWeight: 600 }}>{t.description || t.category}</div>
        <div className="st ellipsis">{sub}</div>
      </span>
      <span className="amt-col">
        <div className="a neg">−{money(displayAmt, settings.currency, { hide: settings.hideAmounts })}</div>
        <div className="b ellipsis" style={{ maxWidth: 140 }}>
          {disc > 0 ? `Saved ${money(disc, settings.currency, { hide: settings.hideAmounts, decimals: false })} · ` : ''}
          {gift > 0 ? '🎁 ' : ''}{paymentLabel(t, cards)}
        </div>
      </span>
    </button>
  );
  return onDelete ? <SwipeRow onDelete={onDelete}>{row}</SwipeRow> : row;
}

/** Delete a spend with a 5-second Undo (gift card balances are refunded and re-applied). */
export function useDeleteSpend() {
  const { deleteTransaction, saveTransaction } = useStore();
  return async (t: Transaction) => {
    await deleteTransaction(t.id);
    toast('Spend deleted', { kind: 'info', action: { label: 'Undo', run: () => { saveTransaction(t); } } });
  };
}
