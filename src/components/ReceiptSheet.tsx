import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../lib/store';
import { giftName } from '../lib/categories';
import { money, parseISO } from '../lib/format';
import { txnDiscount, txnEffectiveAmount } from '../lib/gc';
import { Logo, findBrand } from '../lib/logos';
import type { Transaction } from '../lib/types';
import { CatIcon, categoryColor } from './CatIcon';
import { IBack, IEdit, ITrash } from './Icons';
import { paymentLabel, useDeleteSpend } from './TxnRow';

/** Playful 2.5D category artwork inspired by Mintday, paired with brand logos when known. */
export function CategoryIllustration({ category, size = 72 }: { category: string; size?: number }) {
  const c = category.toLowerCase();
  if (c.includes('food') || c.includes('dining')) {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" className="rcpt-art-svg" aria-hidden="true">
        <path className="rcpt-sparkle" d="M16 24l2-4 2 4 4 2-4 2-2 4-2-4-4-2 4-2z" fill="#fff" />
        <path className="rcpt-sparkle d2" d="M64 27l1.5-3 1.5 3 3 1.5-3 1.5-1.5 3-1.5-3-3-1.5 3-1.5z" fill="#fff" />
        <path className="rcpt-bob" d="M39 13c-2-3-6-3-6 0 0 3 6 7 6 7s6-4 6-7c0-3-4-3-6 0z" fill="#ef6236" />
        <path d="M56 35h7a7 7 0 0 1 0 14h-7" stroke="#ef6236" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M21 31h36v20c0 10-8 17-18 17s-18-7-18-17V31z" fill="#ef6236" />
        <ellipse cx="39" cy="31" rx="18" ry="5.5" fill="#fff4ea" />
        <ellipse cx="39" cy="31" rx="14.5" ry="3.8" fill="#632e1a" />
        <path d="M39 45c-1.8-2.2-5-2.2-5 .4 0 2.5 5 5.6 5 5.6s5-3.1 5-5.6c0-2.6-3.2-2.6-5-.4z" fill="#fff4ea" />
      </svg>
    );
  }
  if (c.includes('travel') || c.includes('transport')) {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" className="rcpt-art-svg" aria-hidden="true">
        <g className="rcpt-bob">
          <path d="M16 44l6-14c1.5-3.5 4.5-5 8-5h20c3.5 0 6.5 1.5 8 5l6 14v12a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4V44z" fill="#3a86ff" />
          <path d="M24 41l4-10h24l4 10H24z" fill="#d8ebff" />
          <circle cx="25" cy="52" r="4" fill="#fff" />
          <circle cx="55" cy="52" r="4" fill="#fff" />
          <rect x="20" y="58" width="10" height="6" rx="2.5" fill="#13201b" />
          <rect x="50" y="58" width="10" height="6" rx="2.5" fill="#13201b" />
        </g>
      </svg>
    );
  }
  if (c.includes('shop')) {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" className="rcpt-art-svg" aria-hidden="true">
        <g className="rcpt-bob">
          <path d="M30 28v-4a10 10 0 0 1 20 0v4" stroke="#13201b" strokeWidth="4" strokeLinecap="round" />
          <path d="M20 28h40l4 36a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4l4-36z" fill="#ff7aa2" />
          <circle cx="33" cy="40" r="2.3" fill="#13201b" />
          <circle cx="47" cy="40" r="2.3" fill="#13201b" />
          <path d="M35 46c1.5 2.5 8.5 2.5 10 0" stroke="#13201b" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      </svg>
    );
  }
  if (c.includes('entertain') || c.includes('sub')) {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" className="rcpt-art-svg" aria-hidden="true">
        <g className="rcpt-bob">
          <circle cx="36" cy="44" r="20" fill="#1f2d28" />
          <circle cx="36" cy="44" r="7" fill="#c9f0b0" />
          <circle cx="36" cy="44" r="2.5" fill="#1f2d28" />
          <path d="M49 23v24a5 5 0 1 1-4-4.9V28l16-4v18a5 5 0 1 1-4-4.9V25.5L49 23z" fill="#ef6236" />
        </g>
      </svg>
    );
  }
  if (c.includes('grocer')) {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" className="rcpt-art-svg" aria-hidden="true">
        <g className="rcpt-bob">
          <rect x="22" y="30" width="36" height="34" rx="8" fill="#1fb36b" />
          <path d="M29 30v-5a11 11 0 0 1 22 0v5" stroke="#13201b" strokeWidth="4" strokeLinecap="round" />
          <circle cx="40" cy="47" r="8" fill="#c9f0b0" />
          <path d="M36 47l3 3 5-6" stroke="#13201b" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </svg>
    );
  }
  if (c.includes('rent') || c.includes('home')) {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" className="rcpt-art-svg" aria-hidden="true">
        <g className="rcpt-bob">
          <path d="M16 38L40 18l24 20v24a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4V38z" fill="#229968" />
          <path d="M12 40L40 16l28 24" stroke="#134e35" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="33" y="46" width="14" height="20" rx="3" fill="#ffcf4d" />
        </g>
      </svg>
    );
  }
  return <CatIcon name={category} size={Math.round(size * 0.85)} solid />;
}

const RECEIPT_TINTS: Record<string, string> = {
  'Food & Dining': '#fde8ce',
  Groceries: '#d4f3df',
  Shopping: '#ffdce9',
  Travel: '#d2e8ff',
  Fuel: '#ffe0db',
  'Bills & Utilities': '#fef0c7',
  Entertainment: '#e8e0ff',
  Subscriptions: '#dfe3ff',
  Health: '#ffdce4',
  'Personal Care': '#f8dcff',
  Education: '#d4efff',
  Rent: '#d2f4ee',
  Investments: '#d3f4e2',
  'EMI & Loans': '#e4e8ee',
  'Gifts & Donations': '#ffdbe3',
  Transfers: '#d5f3ef',
};

export function ReceiptSheet({
  transaction,
  onClose,
  onEdit,
  onDone,
}: {
  transaction: Transaction;
  onClose: () => void;
  onEdit: (t: Transaction) => void;
  onDone: (t: Transaction) => void;
}) {
  const { data } = useStore();
  const delSpend = useDeleteSpend();
  const { cards, giftCards, merchants, settings } = data;
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    document.documentElement.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = '';
    };
  }, [onClose]);

  const m = transaction.merchantId ? merchants.find((x) => x.id === transaction.merchantId) : undefined;
  const brand = findBrand(m?.name) ?? findBrand(transaction.description);
  const catColor = categoryColor(transaction.category);
  const tintBg = RECEIPT_TINTS[transaction.category] ?? `color-mix(in srgb, ${catColor} 18%, var(--card))`;
  const formattedDate = parseISO(transaction.date).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const fmt = (n: number) => money(n, settings.currency, { hide: settings.hideAmounts });

  const giftTotal = transaction.giftCards.reduce((a, g) => a + g.amount, 0);
  const discTotal = txnDiscount(transaction, giftCards);
  const actualPaid = txnEffectiveAmount(transaction, giftCards);
  const giftSummary = transaction.giftCards
    .map((u) => {
      const g = giftCards.find((x) => x.id === u.giftCardId);
      const src = g?.source ? ` via ${g.source}` : '';
      return `${g ? giftName(g) : 'Gift card'}${src} (${fmt(u.amount)})`;
    })
    .join(', ');

  const rows: { label: string; value: ReactNode }[] = [
    { label: 'Date', value: <span className="num">{formattedDate}</span> },
    { label: 'Payment method', value: paymentLabel(transaction, cards) },
  ];
  if (transaction.channel) {
    rows.push({ label: 'App / channel', value: transaction.channel });
  }
  if (discTotal > 0) {
    rows.push({ label: 'Bill amount', value: <span className="num">{fmt(transaction.amount)}</span> });
  }
  if (giftTotal > 0) {
    rows.push({ label: 'Gift card applied', value: <span className="rcpt-gift">{giftSummary}</span> });
  }
  if (discTotal > 0) {
    rows.push({
      label: 'GC discount saved',
      value: <span className="num" style={{ color: 'var(--green)', fontWeight: 700 }}>−{fmt(discTotal)}</span>,
    });
  }
  if (m) {
    rows.push({ label: 'Merchant', value: m.name || m.vpa });
  }
  rows.push({
    label: 'Status',
    value: (
      <span className="rcpt-paid">
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path className="rcpt-check" d="M3.5 8.5L6.5 11.5L12.5 4.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Paid
      </span>
    ),
  });
  if (transaction.notes.trim()) {
    rows.push({ label: 'Notes', value: <span className="rcpt-note">{transaction.notes.trim()}</span> });
  }

  return createPortal(
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet rcpt-sheet" role="dialog" aria-modal="true" aria-label="Transaction receipt">
        <div className="rcpt-topbar">
          <button type="button" className="rcpt-nav-btn" onClick={onClose} aria-label="Back">
            <IBack width={18} />
          </button>
          <h3>Transaction</h3>
          <span />
        </div>

        <div className="rcpt-body">
          <div className="rcpt-ticket" style={{ ['--rcpt-bg' as string]: tintBg, ['--rcpt-cat' as string]: catColor }}>
            <div className="rcpt-art-wrap">
              {brand ? (
                <span className="rcpt-brand-badge">
                  <Logo name={brand} preferMark />
                </span>
              ) : (
                <CategoryIllustration category={transaction.category} size={74} />
              )}
            </div>
            <div className="rcpt-title">{transaction.description || transaction.category}</div>
            <div className="rcpt-amt num">{fmt(actualPaid)}</div>
            <div className="rcpt-cat-pill">{transaction.category}</div>
            <div className="rcpt-scallop" aria-hidden="true" />
          </div>

          <div className="rcpt-ledger">
            {rows.map((r, i) => (
              <div key={r.label} className="rcpt-row" style={{ animationDelay: `${80 + i * 45}ms` }}>
                <span className="rcpt-k">{r.label}</span>
                <span className="rcpt-v">{r.value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rcpt-foot">
          <div className="rcpt-actions-row">
            <button type="button" className="rcpt-act-btn" onClick={() => onEdit(transaction)}>
              <IEdit width={16} />
              <span>Edit</span>
            </button>
            {confirmDel ? (
              <button
                type="button"
                className="rcpt-act-btn danger armed"
                onClick={async () => {
                  await delSpend(transaction);
                  onClose();
                }}
              >
                <ITrash width={16} />
                <span>Confirm delete</span>
              </button>
            ) : (
              <button type="button" className="rcpt-act-btn danger" onClick={() => setConfirmDel(true)}>
                <ITrash width={16} />
                <span>Delete</span>
              </button>
            )}
          </div>
          <button type="button" className="rcpt-done-btn" onClick={() => onDone(transaction)}>
            Done
          </button>
        </div>
      </div>
    </>,
    document.body,
  );
}
