import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../lib/store';
import type { SpendDraft } from '../lib/nav';
import type { GiftCardUse, PaymentType, Transaction } from '../lib/types';
import { CATEGORIES, giftName, isCustomCategory } from '../lib/categories';
import { money, parseISO, prettyDate, round2, todayISO } from '../lib/format';
import { gcDiscountPct, gcEffectiveRatio } from '../lib/gc';
import { categoryForMcc } from '../lib/mcc';
import { CBtn, FieldRow, Group, NavRow, Sheet, Toggle, hasOpenSheet, toast } from '../components/ui';
import { DrawCheck, MorphDots, SavingsPop, prefersReducedMotion } from '../components/Motion';
import { PAYMENT_LABELS } from '../components/TxnRow';
import { LogoTile } from './GiftCards';
import { CatIcon, categoryColor } from '../components/CatIcon';
import { cardFinishKey, finishFor } from '../lib/finishes';
import { IBank, ICalendar, ICard, ICheck, IChevron, IClose, IEdit, IEllipsis, IGift, IScan, IStore, ITrash, IWallet } from '../components/Icons';

function currencySymbol(c: string) {
  try {
    return (0).toLocaleString(c === 'INR' ? 'en-IN' : undefined, { style: 'currency', currency: c, maximumFractionDigits: 0 }).replace(/[\d\s.,]/g, '');
  } catch {
    return c;
  }
}

export function SpendForm({ draft, edit, onClose }: { draft?: SpendDraft; edit?: Transaction; onClose: () => void }) {
  const { data, saveTransaction, deleteTransaction } = useStore();
  const { cards, giftCards, merchants, settings } = data;
  const init = edit ?? draft ?? {};
  const [amount, setAmount] = useState(init.amount ? String(init.amount) : '');
  const [date, setDate] = useState(init.date ?? todayISO());
  const [description, setDescription] = useState(init.description ?? draft?.merchantName ?? '');
  const [category, setCategory] = useState(init.category ?? 'Shopping');
  const [ptype, setPtype] = useState<PaymentType>(init.payment?.type ?? (cards.length ? 'card' : 'upi'));
  const [cardId, setCardId] = useState(init.payment?.cardId ?? cards[0]?.id ?? '');
  const [merchantId, setMerchantId] = useState(init.merchantId ?? '');
  const [channel, setChannel] = useState(init.channel ?? '');
  const [useGift, setUseGift] = useState((init.giftCards?.length ?? 0) > 0);
  const [gifts, setGifts] = useState<Record<string, string>>(() =>
    Object.fromEntries((init.giftCards ?? []).map((g) => [g.giftCardId, g.amount ? String(g.amount) : ''])),
  );
  const [error, setError] = useState('');
  const [savePhase, setSavePhase] = useState<'idle' | 'dots' | 'done'>('idle');
  const [showVoucher, setShowVoucher] = useState(false);
  const [textFocused, setTextFocused] = useState(false);
  const descRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [autoGift, setAutoGift] = useState<Set<string>>(() => new Set((init.giftCards ?? []).filter((g) => !g.amount).map((g) => g.giftCardId)));

  const giftOptions = useMemo(
    () =>
      giftCards
        .map((g) => ({ g, available: round2(g.balance + (edit?.giftCards.find((u) => u.giftCardId === g.id)?.amount ?? 0)) }))
        .filter(({ g, available }) => (!g.archived && available > 0) || gifts[g.id] !== undefined)
        .sort((a, b) => Number(gifts[b.g.id] !== undefined) - Number(gifts[a.g.id] !== undefined) || (a.g.expiry || '9999').localeCompare(b.g.expiry || '9999')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [giftCards, edit],
  );

  const amt = Number(amount) || 0;
  useEffect(() => {
    if (!autoGift.size) return;
    setGifts((cur) => {
      const next = { ...cur };
      let left = amt;
      for (const id of autoGift) {
        const g = giftCards.find((x) => x.id === id);
        if (!g) continue;
        const v = Math.max(0, Math.min(g.balance, round2(left)));
        next[id] = v ? String(v) : '';
        left -= v;
      }
      return next;
    });
  }, [amt, autoGift, giftCards]);

  const giftUses: GiftCardUse[] = useGift
    ? Object.entries(gifts).map(([giftCardId, v]) => ({ giftCardId, amount: round2(Number(v) || 0) })).filter((u) => u.amount > 0)
    : [];
  const giftSum = round2(giftUses.reduce((a, u) => a + u.amount, 0));
  const giftDisc = round2(
    giftUses.reduce((a, u) => {
      const g = giftCards.find((x) => x.id === u.giftCardId);
      if (!g) return a;
      const ratio = gcEffectiveRatio(g);
      return ratio < 1 ? a + u.amount * (1 - ratio) : a;
    }, 0),
  );
  const actualAmt = round2(Math.max(0, amt - giftDisc));
  const remainder = round2(amt - giftSum);

  const pickMerchant = (id: string) => {
    setMerchantId(id);
    const m = merchants.find((x) => x.id === id);
    if (!m) return;
    if (!description) setDescription(m.name);
    const c = m.mcc ? categoryForMcc(m.mcc) : undefined;
    if (c) setCategory(c);
  };

  const fill = (id: string) => {
    const opt = giftOptions.find((o) => o.g.id === id);
    if (!opt) return;
    const others = giftUses.filter((u) => u.giftCardId !== id).reduce((a, u) => a + u.amount, 0);
    const v = Math.max(0, Math.min(opt.available, round2(amt - others)));
    setGifts((s) => ({ ...s, [id]: v ? String(v) : '' }));
  };

  const save = async () => {
    if (savePhase !== 'idle') return;
    setError('');
    if (!(amt > 0)) { setError('Enter an amount'); return toast('Enter an amount first', { kind: 'warn' }); }
    if (ptype === 'card' && !cardId) return setError('Choose a card, or add one in the Cards tab.');
    for (const u of giftUses) {
      const opt = giftOptions.find((o) => o.g.id === u.giftCardId);
      if (!opt || u.amount > opt.available + 0.001) return setError('Gift card amount is more than its balance.');
    }
    if (giftSum > amt + 0.001) return setError('Gift cards cover more than the bill amount.');
    if (ptype === 'giftcard' && Math.abs(remainder) > 0.001) return setError('“Gift card only” needs gift cards to cover the full amount.');
    setSavePhase('dots');
    await saveTransaction({
      id: edit?.id,
      amount: round2(amt),
      date,
      description: description.trim(),
      category,
      payment: ptype === 'card' ? { type: 'card', cardId } : { type: ptype },
      giftCards: giftUses,
      channel: channel.trim() || undefined,
      merchantId: merchantId || undefined,
      notes: edit?.notes ?? '',
    });
    if (prefersReducedMotion()) {
      toast(edit ? 'Spend updated' : giftDisc > 0 ? `Saved ${fmt(giftDisc)} with gift card` : 'Spend added');
      onClose();
      return;
    }
    window.setTimeout(() => {
      setSavePhase('done');
      if (giftDisc > 0) setShowVoucher(true);
      toast(edit ? 'Spend updated' : 'Spend added');
      window.setTimeout(() => onClose(), giftDisc > 0 ? 860 : 420);
    }, 290);
  };

  const yesterday = (() => { const d = new Date(); d.setDate(d.getDate() - 1); return todayISO(d); })();
  const selCard = cards.find((c) => c.id === cardId);
  const merchant = merchants.find((m) => m.id === merchantId);
  const fmt = (n: number) => money(n, settings.currency);
  const [picker, setPicker] = useState<null | 'category' | 'other' | 'pay' | 'date' | 'merchant' | 'gift' | 'channel'>(null);
  const pickerOpenerRef = useRef<HTMLElement | null>(null);
  const [amtTick, setAmtTick] = useState(0);
  const openPicker = (next: 'category' | 'other' | 'pay' | 'date' | 'merchant' | 'gift' | 'channel', el?: HTMLElement | null) => {
    pickerOpenerRef.current = el ?? (document.activeElement as HTMLElement | null);
    setPicker(next);
  };
  const closePicker = () => {
    setPicker(null);
    const opener = pickerOpenerRef.current;
    if (opener) requestAnimationFrame(() => opener.focus());
  };
  const [otherName, setOtherName] = useState('');
  const usedCustom = useMemo(() => [...new Set(data.transactions.map((t) => t.category).filter(isCustomCategory))].slice(0, 12), [data.transactions]);
  const [armDelete, setArmDelete] = useState(false);
  const payIcon: Record<string, React.ReactNode> = { card: <ICard width={17} />, upi: <IScan width={17} />, cash: <IWallet width={17} />, netbanking: <IBank width={17} />, wallet: <IWallet width={17} />, giftcard: <IGift width={17} />, other: <IEllipsis width={17} /> };

  const press = useCallback((k: string) => {
    setError('');
    setAmtTick((n) => n + 1);
    setAmount((cur) => {
      if (k === 'del') return cur.slice(0, -1);
      if (k === '.') return cur.includes('.') ? cur : (cur || '0') + '.';
      if (cur.includes('.') && cur.split('.')[1].length >= 2) return cur;
      if (cur.replace('.', '').length >= 9) return cur;
      if (cur === '0') return k;
      return cur + k;
    });
  }, []);

  useEffect(() => {
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = prev; };
  }, []);

  useEffect(() => {
    if (picker) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (hasOpenSheet()) return;
        if (textFocused) { descRef.current?.blur(); return; }
        onClose();
        return;
      }
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === '.' || e.key === ',') press('.');
      else if (e.key === 'Backspace') press('del');
      else if (e.key === 'Enter') save();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  const hasGiftOptions = giftCards.some((g) => !g.archived && g.balance > 0) || useGift;
  const chosenGifts = giftCards.filter((g) => gifts[g.id] !== undefined && (Number(gifts[g.id]) > 0 || autoGift.has(g.id)));
  const display = amount ? Number(amount.split('.')[0] || 0).toLocaleString(settings.currency === 'INR' ? 'en-IN' : undefined) + (amount.includes('.') ? '.' + amount.split('.')[1] : '') : '0';
  const amtSizeCls = display.length >= 10 ? 'sm' : display.length >= 7 ? 'md' : '';
  const dateLabel = date === todayISO() ? 'Today' : date === yesterday ? 'Yesterday' : prettyDate(date);
  const payLabel = ptype === 'card' ? (selCard ? `${selCard.name || selCard.bank} ••${selCard.last4}` : 'Choose card') : PAYMENT_LABELS[ptype];
  const catColor = categoryColor(category);

  return createPortal(
    <div className="sf-page" role="dialog" aria-modal="true" aria-label={edit ? 'Edit spend' : 'Add spend'}>
      <header className="sf-page-head">
        <CBtn icon={<IClose />} label="Close" onClick={onClose} />
        <h2 className="ellipsis">{edit ? 'Edit spend' : 'Add spend'}</h2>
        <div className="r">
          {edit && (
            <CBtn
              icon={<ITrash />}
              label={armDelete ? 'Tap again to delete' : 'Delete'}
              variant="danger"
              onClick={async () => {
                if (!armDelete) { setArmDelete(true); toast('Tap trash again to delete', { kind: 'warn' }); return; }
                await deleteTransaction(edit.id);
                toast('Spend deleted', { kind: 'info' });
                onClose();
              }}
            />
          )}
        </div>
      </header>

      <div ref={bodyRef} className="sf-page-body">
        <div className={`sf ${showVoucher ? 'voucher-dim' : ''}`}>
          {showVoucher && <SavingsPop amount={fmt(giftDisc)} />}
          {/* Category-tinted Amount & Description Hero */}
          <div className="sf-hero" style={{ ['--hc' as string]: catColor }} onClick={(e) => {
            if (textFocused && (e.target as HTMLElement).tagName !== 'INPUT') descRef.current?.blur();
          }}>
            <button type="button" className="sf-cat-pill" onClick={(e) => openPicker('category', e.currentTarget)}>
              <CatIcon name={category} size={22} round solid />
              <span className="ellipsis">{category}</span>
              <IChevron width={13} height={13} style={{ opacity: 0.55, transform: 'rotate(90deg)' }} />
            </button>

            <div className={`sf-amount ${amtSizeCls} ${amount ? '' : 'empty'} ${error ? 'shake' : ''}`} aria-label={`Amount ${fmt(amt)}`}>
              <span className="cur">{currencySymbol(settings.currency)}</span>
              <span key={amtTick} className="digits sf-amt-tick">{display}</span>
            </div>

          <div className="sf-live-meta num" aria-live="polite">
            {useGift && chosenGifts.length > 0 ? (
              amt > 0 && giftSum > 0 ? (
                giftDisc > 0 ? (
                  <span className="sf-live-pill save">
                    Saving {fmt(giftDisc)} · pay {fmt(actualAmt)}
                  </span>
                ) : (
                  <span className="sf-live-pill">
                    −{fmt(giftSum)} gift · {fmt(Math.max(0, remainder))} {ptype === 'giftcard' ? 'left' : payLabel}
                  </span>
                )
              ) : (
                <span className="sf-live-pill">
                  {chosenGifts.length === 1 ? `${giftName(chosenGifts[0])}` : `${chosenGifts.length} gift cards`}
                  {(() => {
                    const maxPct = Math.max(...chosenGifts.map((g) => gcDiscountPct(g)));
                    return maxPct > 0 ? ` (${maxPct}% off)` : '';
                  })()}
                  {amt === 0 ? ' · enter bill' : ' · set gift amount'}
                </span>
              )
            ) : null}
          </div>

          <label className="sf-desc-wrap">
            <IEdit width={15} height={15} aria-hidden="true" />
            <input
              ref={descRef}
              type="text"
              placeholder="What was this for?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onFocus={() => {
                setTextFocused(true);
                requestAnimationFrame(() => {
                  if (bodyRef.current) bodyRef.current.scrollTop = 0;
                  window.scrollTo(0, 0);
                });
              }}
              onBlur={() => setTextFocused(false)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
              maxLength={120}
              enterKeyHint="done"
            />
          </label>

          {error && <div className="sf-err">{error}</div>}
        </div>

        {/* Compact 2-row Pill-shaped Metadata Controls */}
        <div className="sf-pills">
          <button type="button" className="sf-pill wide" onClick={(e) => openPicker('pay', e.currentTarget)}>
            <span className="sf-pill-ic">
              {ptype === 'card' && selCard ? (
                <span className="mini-card" style={{ background: finishFor(cardFinishKey(selCard)).bg, width: 18, height: 12, borderRadius: 3 }} />
              ) : (
                payIcon[ptype]
              )}
            </span>
            <span className="ellipsis">{payLabel}</span>
          </button>

          <button type="button" className="sf-pill wide" onClick={(e) => openPicker('date', e.currentTarget)}>
            <span className="sf-pill-ic date"><ICalendar width={13} /></span>
            <span className="ellipsis">{dateLabel}</span>
          </button>

          {merchants.length > 0 && (
            <button type="button" className={`sf-pill ${!hasGiftOptions ? 'wide' : ''} ${merchant ? 'on' : 'ghost'}`} onClick={(e) => openPicker('merchant', e.currentTarget)}>
              <span className="sf-pill-ic merchant"><IStore width={13} /></span>
              <span className="ellipsis">{merchant ? merchant.name || merchant.vpa : 'Merchant'}</span>
            </button>
          )}

          {hasGiftOptions && (
            <button type="button" className={`sf-pill ${merchants.length === 0 ? 'wide' : ''} ${useGift && chosenGifts.length ? 'on' : 'ghost'}`} onClick={(e) => openPicker('gift', e.currentTarget)}>
              <span className="sf-pill-ic gift"><IGift width={13} /></span>
              <span className="ellipsis">
                {useGift && chosenGifts.length
                  ? giftSum > 0
                    ? fmt(giftSum)
                    : chosenGifts.length === 1
                      ? giftName(chosenGifts[0])
                      : `${chosenGifts.length} gifts`
                  : 'Gift card'}
              </span>
            </button>
          )}

          <button type="button" className={`sf-pill ${merchants.length === 0 && !hasGiftOptions ? 'full' : !merchants.length || !hasGiftOptions ? 'wide' : ''} ${channel.trim() ? 'on' : 'ghost'}`} onClick={(e) => openPicker('channel', e.currentTarget)}>
            <span className="sf-pill-ic"><IStore width={13} /></span>
            <span className="ellipsis">{channel.trim() || 'Channel'}</span>
          </button>
        </div>

        {/* Modern Tactile Number Pad (auto-tucks while typing description so mobile keyboard stays steady) */}
        <div className={`sf-pad-wrap ${textFocused ? 'tucked' : ''}`}>
          <div className="sf-pad" role="group" aria-label="Number pad">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'].map((k) => (
              <button
                key={k}
                type="button"
                className={`sf-key ${k === 'del' || k === '.' ? 'util' : ''}`}
                onClick={() => press(k)}
                aria-label={k === 'del' ? 'Delete' : k === '.' ? 'Decimal point' : k}
              >
                {k === 'del' ? (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 6H9l-6 6 6 6h12a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2z" />
                    <path d="M17 10l-4 4M13 10l4 4" />
                  </svg>
                ) : k}
              </button>
            ))}
          </div>
        </div>

        <button type="button" className={`sf-save ${savePhase !== 'idle' ? 'busy' : ''} ${savePhase === 'done' ? 'done' : ''}`} disabled={savePhase !== 'idle'} onClick={save}>
          {savePhase === 'dots' ? (
            <MorphDots />
          ) : savePhase === 'done' ? (
            <span className="ox-inline-done">
              <DrawCheck size={22} strokeWidth={3} />
              <span>{edit ? 'Saved' : 'Added'}</span>
            </span>
          ) : (
            <>
              <ICheck strokeWidth={2.6} width={20} />
              <span>{edit ? 'Save changes' : amt > 0 ? `Add ${fmt(giftDisc > 0 ? actualAmt : amt)}` : 'Add spend'}</span>
              {useGift && giftSum > 0 && (
                <em className="sf-save-sub">
                  {giftDisc > 0 ? `Bill ${fmt(amt)} · saved ${fmt(giftDisc)}` : `−${fmt(giftSum)} gift`}
                </em>
              )}
            </>
          )}
        </button>
      </div>

      {picker === 'category' && (
        <Sheet open onClose={closePicker} title="Category">
          <div className="cat-grid">
            {CATEGORIES.map((c) => {
              const on = c.name === 'Other' ? category === 'Other' || isCustomCategory(category) : category === c.name;
              return (
                <button
                  key={c.name}
                  type="button"
                  className={`cat-pick ${on ? 'on' : ''}`}
                  onClick={() => {
                    if (c.name === 'Other') { setOtherName(isCustomCategory(category) ? category : ''); setPicker('other'); }
                    else { setCategory(c.name); closePicker(); }
                  }}
                >
                  <CatIcon name={c.name} size={44} solid={on} />
                  <span>{c.name === 'Other' && isCustomCategory(category) ? category : c.name}</span>
                </button>
              );
            })}
          </div>
        </Sheet>
      )}

      {picker === 'other' && (
        <Sheet open onClose={closePicker} title="Other category" actions={<CBtn icon={<ICheck strokeWidth={2.6} />} label="Done" variant="primary" onClick={() => { setCategory(otherName.trim() || 'Other'); closePicker(); }} />}>
          <form onSubmit={(e) => { e.preventDefault(); setCategory(otherName.trim() || 'Other'); closePicker(); }}>
            <Group footer="Name it yourself, e.g. “Pets” or “Wedding”, or leave it blank to use Other.">
              <FieldRow icon={<IEdit />} tile="#8e8e93" label="Category name"><input autoFocus placeholder="Optional" maxLength={30} value={otherName} onChange={(e) => setOtherName(e.target.value)} enterKeyHint="done" /></FieldRow>
            </Group>
            {usedCustom.length > 0 && (
              <div className="choice-row" style={{ flexWrap: 'wrap', margin: '14px 0 0', padding: 0 }}>
                {usedCustom.map((c) => <button type="button" key={c} className={`cchip ${category === c ? 'on' : ''}`} onClick={() => { setCategory(c); closePicker(); }}>{c}</button>)}
              </div>
            )}
          </form>
        </Sheet>
      )}

      {picker === 'pay' && (
        <Sheet open onClose={closePicker} title="Paid with">
          <div className="stack-lg">
            {cards.length > 0 && (
              <Group header="Cards">
                {cards.map((c) => (
                  <NavRow
                    key={c.id}
                    icon={<span className="mini-card" style={{ background: finishFor(cardFinishKey(c)).bg, width: 34, height: 22 }} />}
                    iconBg="transparent"
                    title={c.name || c.bank}
                    subtitle={`${c.bank} · ••${c.last4}`}
                    chevron={false}
                    right={ptype === 'card' && cardId === c.id ? <ICheck style={{ color: 'var(--tint)' }} /> : undefined}
                    onClick={() => { setPtype('card'); setCardId(c.id); closePicker(); }}
                  />
                ))}
              </Group>
            )}
            <Group header="Other">
              {(['upi', 'cash', 'netbanking', 'wallet', 'giftcard', 'other'] as PaymentType[]).map((m) => (
                <NavRow
                  key={m}
                  icon={payIcon[m]}
                  iconBg="var(--tint)"
                  title={PAYMENT_LABELS[m]}
                  chevron={false}
                  right={ptype === m ? <ICheck style={{ color: 'var(--tint)' }} /> : undefined}
                  onClick={() => { setPtype(m); if (m === 'giftcard') { setUseGift(true); setPicker('gift'); } else closePicker(); }}
                />
              ))}
            </Group>
          </div>
        </Sheet>
      )}

      {picker === 'date' && (
        <Sheet open onClose={closePicker} title="Date">
          <div className="stack-lg">
            <div className="choice-row" style={{ padding: '2px 0', margin: 0, flexWrap: 'wrap' }}>
              {[0, 1, 2, 3].map((n) => {
                const d = new Date(); d.setDate(d.getDate() - n); const iso = todayISO(d);
                return <button type="button" key={n} className={`cchip ${date === iso ? 'on' : ''}`} onClick={() => { setDate(iso); closePicker(); }}>{n === 0 ? 'Today' : n === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'long' })}</button>;
              })}
            </div>
            <Group><FieldRow icon={<ICalendar />} tile="#ff3b30" label="Pick a date"><input type="date" value={date} max={todayISO()} onChange={(e) => e.target.value && setDate(e.target.value)} /></FieldRow></Group>
          </div>
        </Sheet>
      )}

      {picker === 'merchant' && (
        <Sheet open onClose={closePicker} title="Merchant">
          <Group>
            <NavRow title="None" chevron={false} right={!merchantId ? <ICheck style={{ color: 'var(--tint)' }} /> : undefined} onClick={() => { setMerchantId(''); closePicker(); }} />
            {merchants.map((m) => (
              <NavRow
                key={m.id}
                title={m.name || m.vpa}
                subtitle={m.mcc ? `MCC ${m.mcc}` : m.vpa}
                chevron={false}
                right={merchantId === m.id ? <ICheck style={{ color: 'var(--tint)' }} /> : undefined}
                onClick={() => { pickMerchant(m.id); closePicker(); }}
              />
            ))}
          </Group>
        </Sheet>
      )}

      {picker === 'gift' && (
        <Sheet open onClose={closePicker} title="Gift cards" actions={<CBtn icon={<ICheck strokeWidth={2.6} />} label="Done" variant="primary" onClick={closePicker} />}>
          <div className="stack-lg">
            <Group footer={giftSum > 0 ? `${fmt(giftSum)} from gift cards${giftDisc > 0 ? ` (saved ${fmt(giftDisc)} · actual cost ${fmt(actualAmt)})` : ''} · ${fmt(Math.max(0, remainder))} ${ptype === 'giftcard' ? 'remaining' : `charged to ${PAYMENT_LABELS[ptype].toLowerCase()}`}` : 'Balances are deducted automatically.'}>
              <div className="cell"><span className="grow">Use gift cards</span><Toggle on={useGift} onChange={setUseGift} label="Use gift cards" /></div>
              {useGift && giftOptions.length === 0 && <div className="cell st">No gift cards with balance.</div>}
              {useGift && giftOptions.map(({ g, available }) => {
                const dp = gcDiscountPct(g);
                return (
                <div className="cell" key={g.id}>
                  <LogoTile brand={g.brand} size={30} />
                  <span className="grow">
                    <div className="t ellipsis" style={{ fontSize: 15, fontWeight: gifts[g.id] ? 600 : 400 }}>{giftName(g)}</div>
                    <div className="st" style={{ fontSize: 13 }}>
                      {fmt(available)} left
                      {dp > 0 ? ` · ${dp}% off` : ''}
                      {g.source ? ` · ${g.source}` : ''}
                      {g.expiry ? ` · exp ${parseISO(g.expiry).toLocaleDateString(undefined, { month: 'short', year: '2-digit' })}` : ''}
                    </div>
                  </span>
                  <input inputMode="decimal" placeholder="0" style={{ maxWidth: 90 }} value={gifts[g.id] ?? ''} onChange={(e) => { setAutoGift((a) => { const n = new Set(a); n.delete(g.id); return n; }); setGifts((s) => ({ ...s, [g.id]: e.target.value.replace(/[^\d.]/g, '') })); }} aria-label={`Amount from ${giftName(g)}`} />
                  <button type="button" className="textbtn" style={{ fontSize: 15 }} onClick={() => { setAutoGift((a) => { const n = new Set(a); n.delete(g.id); return n; }); fill(g.id); }}>Max</button>
                </div>
                );
              })}
            </Group>
          </div>
        </Sheet>
      )}

      {picker === 'channel' && (
        <Sheet open onClose={closePicker} title="App / channel" actions={<CBtn icon={<ICheck strokeWidth={2.6} />} label="Done" variant="primary" onClick={closePicker} />}>
          <div className="stack-lg">
            <Group footer="Optional — e.g. District, Zomato, or Swiggy Dineout when paying an offline place through an app.">
              <FieldRow icon={<IStore />} tile="#5856d6" label="Channel">
                <input autoFocus placeholder="e.g. District" maxLength={40} value={channel} onChange={(e) => setChannel(e.target.value)} enterKeyHint="done" />
              </FieldRow>
            </Group>
            <div className="choice-row" style={{ flexWrap: 'wrap', margin: 0, padding: 0 }}>
              {['District', 'Zomato', 'Swiggy Dineout', 'EazyDiner', 'Swiggy', 'Blinkit', 'Zepto', 'Amazon', 'Flipkart', 'Myntra', 'Uber'].map((ch) => (
                <button
                  key={ch}
                  type="button"
                  className={`cchip ${channel === ch ? 'on' : ''}`}
                  onClick={() => { setChannel(channel === ch ? '' : ch); closePicker(); }}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>
        </Sheet>
      )}
      </div>
    </div>,
    document.body,
  );
}
