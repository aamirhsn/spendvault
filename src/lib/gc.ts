import type { GiftCard, Transaction } from './types';
import { monthKey, round2, todayISO } from './format';

/** Actual cash/card amount paid for a gift card (defaults to face value). */
export function gcPaid(g: GiftCard): number {
  return typeof g.paidAmount === 'number' && Number.isFinite(g.paidAmount) && g.paidAmount >= 0
    ? round2(g.paidAmount)
    : round2(g.value);
}

/** Discount saved when buying a gift card (0 when bought at face value). */
export function gcDiscountAmt(g: GiftCard): number {
  return Math.max(0, round2(g.value - gcPaid(g)));
}

/** Discount percentage (e.g. 5 for ₹1,900 paid on a ₹2,000 card). */
export function gcDiscountPct(g: GiftCard): number {
  if (!(g.value > 0)) return 0;
  const disc = gcDiscountAmt(g);
  return disc > 0 ? round2((disc / g.value) * 100) : 0;
}

/** Effective cost ratio (paidAmount / value), clamped to [0, 1]. */
export function gcEffectiveRatio(g: GiftCard): number {
  if (!(g.value > 0)) return 1;
  return Math.max(0, Math.min(1, gcPaid(g) / g.value));
}

/** Date the gift card was bought (falls back to createdAt date). */
export function gcPurchaseDate(g: GiftCard): string {
  return g.purchaseDate || todayISO(new Date(g.createdAt || Date.now()));
}

/** Prorated gift card discount saved on a transaction. */
export function txnDiscount(t: Transaction, giftCards: GiftCard[]): number {
  if (!t.giftCards.length || !giftCards.length) return 0;
  let disc = 0;
  for (const u of t.giftCards) {
    const g = giftCards.find((x) => x.id === u.giftCardId);
    if (!g) continue;
    const ratio = gcEffectiveRatio(g);
    if (ratio < 1) disc += u.amount * (1 - ratio);
  }
  return round2(Math.max(0, Math.min(t.amount, disc)));
}

/** Actual out-of-pocket cost paid for a transaction after gift card discounts. */
export function txnEffectiveAmount(t: Transaction, giftCards: GiftCard[]): number {
  const disc = txnDiscount(t, giftCards);
  return disc > 0 ? round2(Math.max(0, t.amount - disc)) : t.amount;
}

/** Start date (YYYY-MM-DD) of a card's current unbilled billing cycle. */
export function cycleStartISO(statementDay?: number): string {
  const now = new Date();
  if (!statementDay) return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const clamp = (y: number, m: number) => Math.min(statementDay, new Date(y, m + 1, 0).getDate());
  let d = new Date(now.getFullYear(), now.getMonth(), clamp(now.getFullYear(), now.getMonth()));
  if (d > now) d = new Date(now.getFullYear(), now.getMonth() - 1, clamp(now.getFullYear(), now.getMonth() - 1));
  d.setDate(d.getDate() + 1);
  return todayISO(d);
}

/** Unbilled spend charged to a card in the current billing cycle (non-GC remainders + gift cards bought with that card).
 *  When the user sets a manual `unbilledBaseline` at `unbilledAsOf`, newer spends/GC purchases logged afterward add on top. */
export function cardCycleSpend(
  c: { id: string; statementDay?: number; unbilledBaseline?: number; unbilledAsOf?: number },
  txns: Transaction[],
  giftCards: GiftCard[],
): number {
  if (typeof c.unbilledBaseline === 'number' && Number.isFinite(c.unbilledBaseline) && c.unbilledAsOf) {
    const asOf = c.unbilledAsOf;
    const newerDirect = txns
      .filter((x) => x.payment.type === 'card' && x.payment.cardId === c.id && x.createdAt > asOf)
      .reduce((a, x) => a + Math.max(0, x.amount - x.giftCards.reduce((s, g) => s + g.amount, 0)), 0);
    const newerGc = giftCards
      .filter((g) => g.boughtWith?.type === 'card' && g.boughtWith.cardId === c.id && g.createdAt > asOf)
      .reduce((a, g) => a + gcPaid(g), 0);
    return round2(Math.max(0, c.unbilledBaseline) + newerDirect + newerGc);
  }
  const from = cycleStartISO(c.statementDay);
  const direct = txns
    .filter((x) => x.payment.type === 'card' && x.payment.cardId === c.id && x.date >= from)
    .reduce((a, x) => a + Math.max(0, x.amount - x.giftCards.reduce((s, g) => s + g.amount, 0)), 0);
  const gcOutflow = giftCards
    .filter((g) => g.boughtWith?.type === 'card' && g.boughtWith.cardId === c.id && gcPurchaseDate(g) >= from)
    .reduce((a, g) => a + gcPaid(g), 0);
  return round2(direct + gcOutflow);
}

/** Total cash/card outflow charged to a card in a given YYYY-MM month (non-GC remainders + gift cards bought with that card). */
export function cardMonthSpend(
  cardId: string,
  curMonth: string,
  txns: Transaction[],
  giftCards: GiftCard[],
): number {
  const direct = txns
    .filter((t) => t.payment.type === 'card' && t.payment.cardId === cardId && monthKey(t.date) === curMonth)
    .reduce((a, t) => a + Math.max(0, t.amount - t.giftCards.reduce((s, g) => s + g.amount, 0)), 0);
  const gcOutflow = giftCards
    .filter((g) => g.boughtWith?.type === 'card' && g.boughtWith.cardId === cardId && monthKey(gcPurchaseDate(g)) === curMonth)
    .reduce((a, g) => a + gcPaid(g), 0);
  return round2(direct + gcOutflow);
}
