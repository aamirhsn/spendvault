import { useEffect, useRef, useState } from 'react';
import { useNav } from '../lib/nav';
import { useStore } from '../lib/store';
import type { CardKind, CardNetwork, PaymentCard } from '../lib/types';
import { FINISHES, cardFinishKey, finishFor, suggestFinish } from '../lib/finishes';
import { cardLength, daysUntil, detectNetwork, digits, groupCardNumber, luhnValid, money, nextDayOfMonth, round2, todayISO } from '../lib/format';
import { cardCycleSpend } from '../lib/gc';
import { Logo, fileToDataUrl, hasLogo } from '../lib/logos';
import { DeleteRow, Empty, FieldRow, Group, NavRow, Segmented, Sheet, copyText, toast, SaveBtn, EditBtn } from '../components/ui';
import { DrawCheck, MorphDots, prefersReducedMotion } from '../components/Motion';
import { LogoPicker } from '../components/LogoPicker';
import { IAlert, IBank, IBell, ICalendar, ICard, ICopy, IEdit, IEye, IEyeOff, IHash, ILock, IPie, IPlus, ITag, IUser, IWallet } from '../components/Icons';

/** Suggestions for the Bank field (free text still works). */
const BANK_NAMES = ['HDFC Bank', 'ICICI Bank', 'Axis Bank', 'SBI Card', 'Kotak Mahindra Bank', 'AU Small Finance Bank', 'BOBCARD', 'IDFC FIRST Bank', 'IndusInd Bank', 'Yes Bank', 'HSBC', 'Standard Chartered', 'American Express', 'slice', 'RBL Bank', 'Federal Bank', 'OneCard'];

const NETWORKS: CardNetwork[] = ['Visa', 'Mastercard', 'RuPay', 'Amex', 'Diners', 'Discover', 'Other'];

function ChipSvg() {
  return (
    <svg className="chip-svg" viewBox="0 0 50 38" aria-hidden="true">
      <defs>
        <linearGradient id="chipg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f4e2a1" /><stop offset=".5" stopColor="#c9a24f" /><stop offset="1" stopColor="#efd48c" />
        </linearGradient>
      </defs>
      <rect x=".5" y=".5" width="49" height="37" rx="6" fill="url(#chipg)" stroke="rgba(0,0,0,.2)" />
      <path d="M17 .5v11M33 .5v11M17 26.5v11M33 26.5v11M.5 13h16M33 13h16.5M.5 25h16M33 25h16.5M17 11.5h16v15H17z" fill="none" stroke="rgba(80,55,10,.4)" strokeWidth="1" />
    </svg>
  );
}

function Nfc() {
  return (
    <svg className="nfc" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M7 8.5a5 5 0 0 1 0 7M10.5 6a9 9 0 0 1 0 12M14 3.5a13 13 0 0 1 0 17" />
    </svg>
  );
}

// Heights tuned to how each mark is printed on real cards.
const NET_H: Record<string, string> = { Visa: '5.6cqi', RuPay: '6cqi', Mastercard: '9.5cqi', Amex: '10cqi', Diners: '8cqi', Discover: '7cqi' };
function NetworkMark({ network, light }: { network: string; light: boolean }) {
  if (network === 'Other') return null;
  const style = { height: NET_H[network] ?? '7cqi', width: 'auto' };
  if (network === 'Mastercard') return <Logo name="mastercard" style={style} />;
  if (network === 'RuPay') return <Logo name="rupay" tone={light ? 'color' : 'white'} style={style} />;
  return <Logo name={network} tone={light ? 'dark' : 'white'} style={style} />;
}

/** Bank logo on the card face, sized by its shape so every logo carries similar visual weight:
 *  square marks get taller, long wordmarks get shorter (constant area, clamped). */
function BankMark({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const img = el.querySelector('img');
      if (img) {
        if (img.naturalWidth && img.naturalHeight) setRatio(img.naturalWidth / img.naturalHeight);
        return;
      }
      const svg = el.querySelector('svg');
      if (!svg) return;
      // Built-in marks sit inside a padded 24×24 box: crop the viewBox to the drawn shape.
      try {
        const bb = svg.getBBox();
        if (bb.width && bb.height) {
          svg.setAttribute('viewBox', `${bb.x} ${bb.y} ${bb.width} ${bb.height}`);
          setRatio(bb.width / bb.height);
          return;
        }
      } catch { /* not rendered yet */ }
      const vb = svg.viewBox?.baseVal;
      if (vb && vb.width && vb.height) setRatio(vb.width / vb.height);
    };
    measure();
    const img = el.querySelector('img');
    img?.addEventListener('load', measure);
    return () => img?.removeEventListener('load', measure);
  }, [children]);
  // Square mark ≈ 8cqi tall; 4:1 logo ≈ 6.2cqi; 9:1 wordmark ≈ 4.6cqi (≈ 41cqi wide).
  const h = ratio ? Math.max(4.2, Math.min(8, 10 / Math.pow(ratio, 0.35))) : 7;
  const w = ratio ? Math.min(46, h * ratio) : undefined;
  return (
    <div ref={ref} className="pc-bank" style={{ height: `${h}cqi`, width: w ? `${w}cqi` : undefined, maxWidth: '58%' }}>
      {children}
    </div>
  );
}

/** Wallet-style card face. Always shows full card number when unlocked; `reveal` / `revealMeta` reveals expiry and CVV. */
export function CardVisual({ c, reveal, revealMeta, interactive = false }: { c: PaymentCard; reveal?: boolean; revealMeta?: boolean; interactive?: boolean }) {
  const { data } = useStore();
  const wrapRef = useRef<HTMLDivElement>(null);
  const f = finishFor(cardFinishKey(c));
  const light = f.logo === 'dark';
  const bankLogo = hasLogo(c.bank, data.logos) ? <Logo name={c.bank} tone={light ? 'dark' : 'white'} /> : null;
  const showMeta = !!(reveal || revealMeta);
  const fullNumber = c.number ? groupCardNumber(c.number) : `•••• •••• •••• ${c.last4}`;

  const onTiltMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || prefersReducedMotion()) return;
    const el = wrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    el.style.setProperty('--rx', `${((0.5 - py) * 12).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${((px - 0.5) * 14).toFixed(2)}deg`);
    el.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
    el.style.setProperty('--hue', `${Math.round((px - 0.5) * 140 + (py - 0.5) * 80)}deg`);
    el.classList.add('tilting');
  };
  const resetTilt = () => {
    const el = wrapRef.current;
    if (!el) return;
    el.classList.remove('tilting');
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };

  return (
    <div
      ref={wrapRef}
      className={`pcard-wrap ${interactive ? 'tiltable' : ''}`}
      onPointerMove={interactive ? onTiltMove : undefined}
      onPointerLeave={interactive ? resetTilt : undefined}
      onPointerCancel={interactive ? resetTilt : undefined}
    >
      <div className="pcard" style={{ ['--ink' as string]: c.art ? '#fff' : f.ink }}>
        {c.art ? (
          <>
            <div className="bgl photo" style={{ backgroundImage: `url(${c.art})` }} />
            <div className="tex" style={{ background: showMeta ? 'rgba(0,0,0,.55)' : 'linear-gradient(180deg, rgba(0,0,0,.15) 0%, rgba(0,0,0,.62) 100%)' }} />
          </>
        ) : (
          <>
            <div className="bgl" style={{ background: f.bg }} />
            {f.texture && <div className={`tex ${f.texture}`} />}
            <div className="sheen" />
          </>
        )}
        {interactive && <div className="pcard-holo" aria-hidden="true" />}
        <div className="edge" />
        <div className="face">
          {!c.art && (
            <div className="pc-top">
              {bankLogo ? <BankMark key={c.bank}>{bankLogo}</BankMark> : <div className="pc-bank"><span className="wordmark">{c.bank || 'Bank'}</span></div>}
              <div className="pc-product">{c.name}</div>
            </div>
          )}
          {!c.art && (
            <div className="pc-chip"><ChipSvg /><Nfc /></div>
          )}
          {c.art && <div style={{ marginTop: 'auto' }} />}
          <div className="pc-num">{fullNumber}</div>
          <div className="pc-bottom">
            <div style={{ minWidth: 0 }}>
              {showMeta ? (
                <div className="row" style={{ gap: '5cqi' }}>
                  <div><div className="pc-sub">Valid thru</div><div className="pc-last4">{c.expiry || '—'}</div></div>
                  {c.cvv && <div><div className="pc-sub">CVV</div><div className="pc-last4">{c.cvv}</div></div>}
                </div>
              ) : (
                <div className="pc-sub" style={{ opacity: 0.72 }}>{c.holder || `${c.kind === 'credit' ? 'Credit' : 'Debit'} card`}</div>
              )}
            </div>
            {!c.art && <div className="pc-net"><NetworkMark network={c.network} light={light} /></div>}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Cards() {
  const { data, vault, requestUnlock } = useStore();
  const nav = useNav();
  const { cards, settings, transactions } = data;
  const [kind, setKind] = useState<CardKind>('credit');
  const [expanded, setExpanded] = useState(false);
  const [dragDy, setDragDy] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<{ id: number; startY: number; startT: number; active: boolean; didDrag: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const lastCardOpenerRef = useRef<HTMLButtonElement | null>(null);
  const cardBtnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [announce, setAnnounce] = useState('');
  const [form, setForm] = useState<{ open: boolean; edit?: PaymentCard }>({ open: false });
  const [migrated, setMigrated] = useState(() => {
    try { return localStorage.getItem('sv-cards-migrated') === '1'; } catch { return false; }
  });
  const [pendingCopyId, setPendingCopyId] = useState<string | null>(null);
  const needsLegacyRestore = vault === 'locked' && !migrated && cards.some((c) => !c.number || (!c.expiry && !c.cvv));

  const restoreLegacy = async () => {
    const ok = await requestUnlock('Unlock once to restore your saved card details');
    if (ok) {
      setMigrated(true);
      toast('Card details restored', { detail: 'Now stored encrypted on this device without needing a lock.' });
    }
    return ok;
  };

  const openForm = async (edit?: PaymentCard) => {
    if (edit && vault === 'locked' && !migrated && (!edit.number || (!edit.expiry && !edit.cvv))) {
      if (!(await restoreLegacy())) return;
    }
    setForm({ open: true, edit });
  };
  useEffect(() => {
    if (nav.intent === 'card') { nav.clearIntent(); openForm(); }
  }, [nav]);
  useEffect(() => {
    if (!pendingCopyId || vault !== 'unlocked') return;
    setMigrated(true);
    const target = cards.find((x) => x.id === pendingCopyId);
    if (target?.number) copyText(digits(target.number), 'Card number copied');
    setPendingCopyId(null);
  }, [pendingCopyId, vault, cards]);

  const [detail, setDetail] = useState<string | null>(null);
  const fmt = (n: number) => money(n, settings.currency, { hide: settings.hideAmounts, decimals: false });

  const list = cards.filter((c) => c.kind === kind);
  const credit = cards.filter((c) => c.kind === 'credit');
  const billedTotal = credit.reduce((a, c) => a + (c.totalDue ?? 0) + (c.overdue ?? 0), 0);
  const unbilledTotal = credit.reduce((a, c) => a + cardCycleSpend(c, transactions, data.giftCards), 0);
  const outstanding = billedTotal + unbilledTotal;
  const current = detail ? cards.find((c) => c.id === detail) : undefined;

  const commitExpanded = (next: boolean) => {
    setExpanded(next);
    setAnnounce(next ? `Expanded, ${list.length} cards shown` : 'Cards collapsed');
  };

  const closeDetail = () => {
    setDetail(null);
    const opener = lastCardOpenerRef.current;
    if (opener) requestAnimationFrame(() => opener.focus());
  };

  const onDeckPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (list.length <= 1 || e.button !== 0) return;
    suppressClickRef.current = false;
    dragRef.current = { id: e.pointerId, startY: e.clientY, startT: performance.now(), active: true, didDrag: false };
  };
  const onDeckPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || !d.active || d.id !== e.pointerId) return;
    const dy = e.clientY - d.startY;
    if (!d.didDrag && Math.abs(dy) > 8) {
      d.didDrag = true;
      setIsDragging(true);
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    if (d.didDrag) {
      const clamped = Math.max(-68, Math.min(68, dy));
      setDragDy(clamped);
    }
  };
  const endDeckDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const dy = e.clientY - d.startY;
    const dt = Math.max(1, performance.now() - d.startT);
    const vel = dy / dt; // px/ms (+ down = expand, - up = collapse)
    const didDrag = d.didDrag;
    dragRef.current = null;
    setIsDragging(false);
    setDragDy(0);
    if (!didDrag) return;
    suppressClickRef.current = true;
    window.setTimeout(() => { suppressClickRef.current = false; }, 120);
    if (cancelled) return;
    if (!expanded && (dy >= 28 || vel >= 0.35)) commitExpanded(true);
    else if (expanded && (dy <= -28 || vel <= -0.35)) commitExpanded(false);
  };

  const onSlipKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!expanded && list.length > 1) commitExpanded(true);
      const next = Math.min(list.length - 1, idx + 1);
      cardBtnRefs.current[next]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = Math.max(0, idx - 1);
      cardBtnRefs.current[prev]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      cardBtnRefs.current[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      cardBtnRefs.current[list.length - 1]?.focus();
    }
  };

  const baseStep = expanded ? 54 : 40;
  const liveStep = isDragging ? Math.max(32, Math.min(68, baseStep + dragDy * 0.45)) : baseStep;
  const progress = Math.max(0, Math.min(1, (liveStep - 40) / 14));

  const copyNumber = async (c: PaymentCard) => {
    if (c.number) {
      copyText(digits(c.number), 'Card number copied');
      return;
    }
    if (vault === 'locked' && !migrated) {
      setPendingCopyId(c.id);
      const ok = await requestUnlock('Unlock once to restore saved card number');
      if (!ok) setPendingCopyId(null);
      return;
    }
    toast('No full card number stored', { kind: 'info' });
  };

  return (
    <div className="screen sv-tab">
      <header className="topbar anim-rise">
        <h1>Cards</h1>
        <div className="actions" />
      </header>

      <div className="stack-lg">
        {needsLegacyRestore && (
          <button type="button" className="group card-restore-banner anim-rise" onClick={restoreLegacy}>
            <span className="grow">
              <b>Restore saved card details</b>
              <small>Your numbers, expiry &amp; CVVs are safely stored under your old PIN. Tap once to move them over permanently.</small>
            </span>
            <span className="card-restore-cta">Restore</span>
          </button>
        )}
        <div className="anim-rise d2">
          <Segmented full value={kind} onChange={setKind} options={[{ value: 'credit', label: 'Credit' }, { value: 'debit', label: 'Debit' }]} />
        </div>

        <div className="anim-rise d3">
          {list.length === 0 ? (
            <Empty
              icon="💳"
              title={kind === 'credit' ? 'No credit cards yet' : 'No debit cards yet'}
              text={kind === 'credit' ? 'Add your credit cards to track dues inside your credit wallet.' : 'Add your debit cards to keep them handy in your debit wallet.'}
              action={<button className="btn primary" onClick={() => openForm()}>Add {kind} card</button>}
            />
          ) : (
            <div className="wp-card">
              <div className="wp-head">
                <div>
                  <span className="wp-lbl">{kind === 'debit' ? 'Debit wallet' : 'Total outstanding'}</span>
                  <div className="wp-amt num">
                    {kind === 'debit' ? `${list.length} card${list.length === 1 ? '' : 's'}` : fmt(outstanding)}
                  </div>
                  {kind === 'credit' && (billedTotal > 0 || unbilledTotal > 0) && (
                    <div className="wp-sub num">
                      Billed {fmt(billedTotal)} · Unbilled {fmt(unbilledTotal)}
                    </div>
                  )}
                </div>
                <button type="button" className="wp-add-btn" onClick={() => openForm()}>
                  <IPlus width={15} height={15} strokeWidth={2.5} />
                  <span>Add card</span>
                </button>
              </div>

              {/* Quilted Leather Wallet Pouch */}
              <div className={`wp-pouch ${expanded ? 'open' : 'shut'} ${isDragging ? 'dragging' : ''}`}>
                <div
                  id="wp-cards-list"
                  className="wp-cards"
                  role="group"
                  aria-label={`${kind === 'credit' ? 'Credit' : 'Debit'} cards stack`}
                  style={{ touchAction: list.length > 1 ? 'none' : undefined }}
                  onPointerDown={onDeckPointerDown}
                  onPointerMove={onDeckPointerMove}
                  onPointerUp={(e) => endDeckDrag(e, false)}
                  onPointerCancel={(e) => endDeckDrag(e, true)}
                >
                  {list.map((c, idx) => {
                    const f = finishFor(cardFinishKey(c));
                    const over = c.overdue ?? 0;
                    const rightText = `••${c.last4}`;
                    const depth = list.length - 1 - idx;
                    const scale = 1 - depth * (1 - progress) * 0.022;
                    const inkColor = c.art ? '#fff' : f.ink;
                    const isLight = !c.art && f.logo === 'dark';
                    return (
                      <button
                        key={c.id}
                        ref={(el) => { cardBtnRefs.current[idx] = el; }}
                        type="button"
                        className={`wp-slip ${over > 0 ? 'over' : ''} ${isLight ? 'light' : 'dark'}`}
                        style={{
                          background: c.art ? `linear-gradient(180deg, rgba(0,0,0,0.48), rgba(0,0,0,0.18)), url(${c.art}) center/cover` : f.bg,
                          color: inkColor,
                          marginTop: idx === 0 ? 0 : -(104 - liveStep),
                          transform: `scale(${scale.toFixed(4)})`,
                          transitionDelay: isDragging ? '0ms' : `${idx * 24}ms`,
                          zIndex: idx + 1,
                        }}
                        onClick={(e) => {
                          if (suppressClickRef.current) { e.preventDefault(); return; }
                          lastCardOpenerRef.current = e.currentTarget;
                          setDetail(c.id);
                        }}
                        onKeyDown={(e) => onSlipKeyDown(e, idx)}
                        aria-label={`Open ${c.bank} ${c.name} ending ${c.last4}`}
                      >
                        <span className="wp-slip-top">
                          <span className="wp-slip-name ellipsis">
                            {c.name || c.bank}
                            {c.bank && c.name ? <small> · {c.bank}</small> : null}
                          </span>
                          <span className="wp-slip-amt num">{rightText}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="wp-pocket" aria-hidden="true">
                  <div className="wp-pocket-rim" />
                </div>
              </div>

              {list.length > 1 && (
                <button
                  type="button"
                  className="wp-toggle"
                  aria-expanded={expanded}
                  aria-controls="wp-cards-list"
                  onClick={() => commitExpanded(!expanded)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown' && !expanded) { e.preventDefault(); commitExpanded(true); }
                    if (e.key === 'ArrowUp' && expanded) { e.preventDefault(); commitExpanded(false); }
                  }}
                >
                  <span>{expanded ? 'Collapse cards' : 'Expand cards'}</span>
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{ transform: expanded ? 'rotate(0deg)' : 'rotate(180deg)', transition: 'transform 0.25s ease' }}
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
              )}
              <span className="sr-only" aria-live="polite">{announce}</span>
            </div>
          )}
        </div>
      </div>

      {form.open && <CardForm edit={form.edit} onClose={() => setForm({ open: false })} />}
      {current && <CardDetail c={current} cycle={cardCycleSpend(current, transactions, data.giftCards)} onCopy={() => copyNumber(current)} onRestore={needsLegacyRestore ? restoreLegacy : undefined} onClose={closeDetail} onEdit={() => { setDetail(null); openForm(current); }} />}
    </div>
  );
}

function CardDetail({ c, cycle, onCopy, onRestore, onClose, onEdit }: { c: PaymentCard; cycle: number; onCopy: () => void; onRestore?: () => Promise<boolean>; onClose: () => void; onEdit: () => void }) {
  const { data, saveCard, deleteCard } = useStore();
  const nav = useNav();
  const [showMeta, setShowMeta] = useState(false);
  const [dues, setDues] = useState(false);
  const [payPhase, setPayPhase] = useState<'idle' | 'dots' | 'done'>('idle');
  const cur = data.settings.currency;
  const m = (n?: number) => (n == null ? '—' : money(n, cur));
  const due = c.dueDay ? nextDayOfMonth(c.dueDay) : null;
  const avail = c.creditLimit ? c.creditLimit - (c.totalDue ?? 0) - (c.overdue ?? 0) - cycle : undefined;
  const txCount = data.transactions.filter((t) => t.payment.cardId === c.id).length;

  const copyNum = () => {
    onCopy();
  };

  const copyCvv = async () => {
    if (!c.cvv && onRestore) { await onRestore(); return; }
    if (c.cvv) copyText(c.cvv, 'CVV copied');
  };

  const toggleShowMeta = async () => {
    if (showMeta) return setShowMeta(false);
    if (!c.expiry && !c.cvv && onRestore) {
      if (await onRestore()) setShowMeta(true);
      return;
    }
    setShowMeta(true);
  };

  return (
    <Sheet open onClose={onClose} title={c.name || c.bank} actions={<EditBtn onClick={onEdit} />}>
      <div className="stack-lg">
        <CardVisual c={c} revealMeta={showMeta} interactive />

        <div className="card-quick-actions" style={{ marginTop: -4 }}>
          <button type="button" className="card-act-btn" onClick={copyNum}>
            <ICopy width={15} />
            <span>Copy card number</span>
          </button>
          <button type="button" className={`card-act-btn ${showMeta ? 'on' : ''}`} onClick={toggleShowMeta} aria-pressed={showMeta}>
            {showMeta ? <IEyeOff width={15} /> : <IEye width={15} />}
            <span>{showMeta ? 'Hide' : 'Show'}</span>
          </button>
        </div>

        <Group header="Card details">
          <div className="cell">
            <span className="grow">
              <div className="st" style={{ marginTop: 0 }}>Card number</div>
              <div className="mono" style={{ fontSize: 17, marginTop: 2 }}>{c.number ? groupCardNumber(c.number) : `•••• •••• •••• ${c.last4}`}</div>
            </span>
            <button className="glass-btn" style={{ width: 36, height: 36, background: 'var(--fill)', color: 'var(--tint)' }} onClick={copyNum} aria-label="Copy Card number">
              <ICopy width={18} />
            </button>
          </div>
          <div className="cell">
            <span className="grow">
              <div className="st" style={{ marginTop: 0 }}>Expiry</div>
              <div className="mono" style={{ fontSize: 17, marginTop: 2 }}>{showMeta ? (c.expiry || '—') : '••/••'}</div>
            </span>
            <button className="glass-btn" style={{ width: 36, height: 36, background: 'var(--fill)', color: 'var(--tint)' }} onClick={toggleShowMeta} aria-label={showMeta ? 'Hide expiry and CVV' : 'Show expiry and CVV'}>
              {showMeta ? <IEyeOff width={18} /> : <IEye width={18} />}
            </button>
          </div>
          {c.cvv && (
            <div className="cell">
              <span className="grow">
                <div className="st" style={{ marginTop: 0 }}>CVV</div>
                <div className="mono" style={{ fontSize: 17, marginTop: 2 }}>{showMeta ? c.cvv : '•••'}</div>
              </span>
              <button className="glass-btn" style={{ width: 36, height: 36, background: 'var(--fill)', color: 'var(--tint)' }} onClick={copyCvv} aria-label="Copy CVV">
                <ICopy width={18} />
              </button>
            </div>
          )}
          <NavRow title="Name on card" value={c.holder || '—'} />
          <NavRow title="Type" value={`${c.kind === 'credit' ? 'Credit' : 'Debit'} · ${c.network}`} />
        </Group>

        {c.kind === 'credit' && (
          <>
            <Group
              header="Statement bill"
              footer={c.lastPaid ? `Last bill marked paid on ${new Date(c.lastPaid).toLocaleDateString()}. Paying the bill keeps your current unbilled spends intact.` : undefined}
            >
              <NavRow title="Total due" value={<b style={{ color: 'var(--label)' }}>{m(c.totalDue)}</b>} />
              <NavRow title="Minimum due" value={m(c.minDue)} />
              <NavRow title="Overdue" value={<span className={(c.overdue ?? 0) > 0 ? 'bad' : ''}>{m(c.overdue ?? 0)}</span>} />
              <NavRow title="Due date" value={due ? `${due.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · in ${daysUntil(due)}d` : '—'} />
              <NavRow title="Statement day" value={c.statementDay ? `${c.statementDay} of month` : '—'} />
              <button
                className={`cell tint ox-pay-btn ${payPhase === 'done' ? 'done' : ''}`}
                disabled={payPhase !== 'idle' || !((c.totalDue ?? 0) + (c.overdue ?? 0))}
                style={{ opacity: payPhase !== 'idle' || (c.totalDue ?? 0) + (c.overdue ?? 0) ? 1 : 0.4 }}
                onClick={async () => {
                  if (payPhase !== 'idle') return;
                  setPayPhase('dots');
                  await saveCard({ ...c, totalDue: 0, minDue: 0, overdue: 0, lastPaid: todayISO() });
                  if (prefersReducedMotion()) {
                    setPayPhase('idle');
                    toast('Bill marked as paid', { detail: 'Statement due is now ₹0. Unbilled spends are kept.' });
                    return;
                  }
                  window.setTimeout(() => {
                    setPayPhase('done');
                    toast('Bill marked as paid', { detail: 'Statement due is now ₹0. Unbilled spends are kept.' });
                    window.setTimeout(() => setPayPhase('idle'), 900);
                  }, 320);
                }}
              >
                {payPhase === 'dots' ? (
                  <MorphDots dark />
                ) : payPhase === 'done' ? (
                  <span className="ox-inline-done"><DrawCheck size={17} strokeWidth={2.8} /> Bill paid</span>
                ) : (
                  'Mark bill as paid'
                )}
              </button>
            </Group>

            <Group
              header="Current unbilled"
              footer={
                c.unbilledAsOf
                  ? `Manually updated ${new Date(c.unbilledAsOf).toLocaleDateString()}. Any new spends added after that are added automatically.`
                  : 'Calculated from spends logged since your last statement. Tap Update dues & unbilled to set it directly.'
              }
            >
              <NavRow title="Unbilled spends" value={<b style={{ color: 'var(--label)' }}>{m(cycle)}</b>} />
              <NavRow title="Available limit" value={avail == null ? '—' : m(avail)} />
              <NavRow title="Credit limit" value={m(c.creditLimit)} />
              <button className="cell tint" onClick={() => setDues(true)}>Update dues &amp; unbilled</button>
              <button
                className="cell tint"
                onClick={() => {
                  onClose();
                  nav.newSpend({ payment: { type: 'card', cardId: c.id } });
                }}
              >
                + Log new spend on this card
              </button>
            </Group>
          </>
        )}

        {c.notes && <Group header="Notes"><div className="cell" style={{ whiteSpace: 'pre-wrap' }}>{c.notes}</div></Group>}
        <div className="group-f" style={{ marginTop: -12 }}>{txCount} spend{txCount === 1 ? '' : 's'} logged on this card</div>
        <DeleteRow label="Delete card" onConfirm={async () => { await deleteCard(c.id); toast('Card deleted', { kind: 'info' }); onClose(); }} />
      </div>
      {dues && <DuesSheet c={c} currentCycle={cycle} onClose={() => setDues(false)} />}
    </Sheet>
  );
}

function DuesSheet({ c, currentCycle, onClose }: { c: PaymentCard; currentCycle: number; onClose: () => void }) {
  const { saveCard } = useStore();
  const [total, setTotal] = useState(c.totalDue ? String(c.totalDue) : '');
  const [min, setMin] = useState(c.minDue ? String(c.minDue) : '');
  const [over, setOver] = useState(c.overdue ? String(c.overdue) : '');
  const [unbilled, setUnbilled] = useState(currentCycle ? String(round2(currentCycle)) : '');
  const [unbilledTouched, setUnbilledTouched] = useState(false);
  const n = (s: string) => (s === '' ? 0 : round2(Number(s) || 0));
  const clean = (s: string) => s.replace(/[^\d.]/g, '');
  const save = async () => {
    const patch: Partial<PaymentCard> = {
      totalDue: n(total),
      minDue: n(min),
      overdue: n(over),
    };
    if (unbilledTouched) {
      if (unbilled === '') {
        patch.unbilledBaseline = undefined;
        patch.unbilledAsOf = undefined;
      } else {
        patch.unbilledBaseline = n(unbilled);
        patch.unbilledAsOf = Date.now();
      }
    }
    await saveCard({ ...c, ...patch });
    toast(unbilledTouched ? 'Dues & unbilled updated' : 'Dues updated');
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title="Dues & unbilled" actions={<SaveBtn onClick={save} />}>
      <div className="stack-lg">
        <Group header="Statement bill" footer="Overdue is anything unpaid from previous statements.">
          <FieldRow icon={<IWallet />} tile="#007aff" label="Total due"><input inputMode="decimal" placeholder="0" value={total} onChange={(e) => setTotal(clean(e.target.value))} /></FieldRow>
          <FieldRow icon={<IWallet />} tile="#30b0c7" label="Minimum due"><input inputMode="decimal" placeholder="0" value={min} onChange={(e) => setMin(clean(e.target.value))} /></FieldRow>
          <FieldRow icon={<IAlert />} tile="#ff3b30" label="Overdue"><input inputMode="decimal" placeholder="0" value={over} onChange={(e) => setOver(clean(e.target.value))} /></FieldRow>
        </Group>
        <Group header="Current unbilled" footer="Sets your current unbilled total as of now. Any new spends logged after saving are added on top automatically. Leave blank to auto-calculate from logged spends.">
          <FieldRow icon={<IPie />} tile="#34c759" label="Unbilled spends">
            <input
              inputMode="decimal"
              placeholder="Auto"
              value={unbilled}
              onChange={(e) => { setUnbilledTouched(true); setUnbilled(clean(e.target.value)); }}
            />
          </FieldRow>
        </Group>
      </div>
    </Sheet>
  );
}

function CardForm({ edit, onClose }: { edit?: PaymentCard; onClose: () => void }) {
  const { data, saveCard } = useStore();
  const artRef = useRef<HTMLInputElement>(null);
  const initialCycle = edit ? round2(cardCycleSpend(edit, data.transactions, data.giftCards)) : 0;
  const [kind, setKind] = useState<CardKind>(edit?.kind ?? 'credit');
  const [bank, setBank] = useState(edit?.bank ?? '');
  const [name, setName] = useState(edit?.name ?? '');
  const [number, setNumber] = useState(edit ? groupCardNumber(edit.number) : '');
  const [network, setNetwork] = useState<CardNetwork>(edit?.network ?? 'Visa');
  const [holder, setHolder] = useState(edit?.holder ?? '');
  const [expiry, setExpiry] = useState(edit?.expiry ?? '');
  const [cvv, setCvv] = useState(edit?.cvv ?? '');
  const [theme, setTheme] = useState(edit ? cardFinishKey(edit) : 'midnight');
  const [themeTouched, setThemeTouched] = useState(!!edit);
  const [art, setArt] = useState(edit?.art ?? '');
  const [limit, setLimit] = useState(edit?.creditLimit ? String(edit.creditLimit) : '');
  const [stmt, setStmt] = useState(edit?.statementDay ? String(edit.statementDay) : '');
  const [dueDay, setDueDay] = useState(edit?.dueDay ? String(edit.dueDay) : '');
  const [totalDue, setTotalDue] = useState(edit?.totalDue ? String(edit.totalDue) : '');
  const [minDue, setMinDue] = useState(edit?.minDue ? String(edit.minDue) : '');
  const [overdue, setOverdue] = useState(edit?.overdue ? String(edit.overdue) : '');
  const [unbilled, setUnbilled] = useState(initialCycle ? String(initialCycle) : '');
  const [unbilledTouched, setUnbilledTouched] = useState(false);
  const [notes, setNotes] = useState(edit?.notes ?? '');
  const [err, setErr] = useState('');

  const d = digits(number);
  const luhnWarn = d.length >= cardLength(d) && !luhnValid(d);

  const autoFinish = (b: string, n: string) => {
    if (themeTouched) return;
    const s = suggestFinish(b, n);
    if (s) setTheme(s);
  };
  const onNumber = (v: string) => {
    const dd = digits(v).slice(0, 19);
    setNumber(groupCardNumber(dd));
    const net = detectNetwork(dd);
    if (net) setNetwork(net as CardNetwork);
  };
  const onExpiry = (v: string) => {
    const dd = digits(v).slice(0, 4);
    setExpiry(dd.length > 2 ? `${dd.slice(0, 2)}/${dd.slice(2)}` : dd);
  };
  const day = (s: string) => {
    const n = Number(s);
    return n >= 1 && n <= 31 ? n : undefined;
  };
  const num = (s: string) => (s === '' ? undefined : round2(Number(s) || 0));
  const clean = (s: string) => s.replace(/[^\d.]/g, '');

  const save = async () => {
    setErr('');
    if (!bank.trim()) return setErr('Enter the bank or issuer name.');
    if (d.length < 4) return setErr('Enter at least the last 4 digits of the card number.');
    if (expiry && !/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiry)) return setErr('Expiry should be MM/YY.');
    await saveCard({
      id: edit?.id,
      kind, bank: bank.trim(), name: name.trim(), network, number: d, holder: holder.trim().toUpperCase(), expiry, cvv, theme, finishChosen: true, art: art || undefined,
      creditLimit: kind === 'credit' ? num(limit) : undefined,
      statementDay: kind === 'credit' ? day(stmt) : undefined,
      dueDay: kind === 'credit' ? day(dueDay) : undefined,
      totalDue: kind === 'credit' ? num(totalDue) : undefined,
      minDue: kind === 'credit' ? num(minDue) : undefined,
      overdue: kind === 'credit' ? num(overdue) : undefined,
      unbilledBaseline: kind === 'credit' ? (unbilledTouched ? num(unbilled) : edit?.unbilledBaseline) : undefined,
      unbilledAsOf: kind === 'credit' ? (unbilledTouched ? (unbilled === '' ? undefined : Date.now()) : edit?.unbilledAsOf) : undefined,
      lastPaid: edit?.lastPaid,
      notes: notes.trim(),
    });
    toast(edit ? 'Card updated' : 'Card added', edit ? undefined : { detail: 'Stored encrypted on this device.' });
    onClose();
  };

  const previewCard: PaymentCard = {
    id: edit?.id ?? 'preview',
    kind,
    bank: bank.trim() || 'Your Bank',
    name: name.trim() || (kind === 'credit' ? 'Credit Card' : 'Debit Card'),
    network,
    number: d,
    last4: d.slice(-4) || '••••',
    holder: holder.trim().toUpperCase(),
    expiry: expiry || '',
    cvv: '',
    theme,
    finishChosen: true,
    art: art || undefined,
    notes: '',
    createdAt: 0,
    updatedAt: 0,
  };

  return (
    <Sheet open onClose={onClose} title={edit ? 'Edit Card' : 'New Card'} actions={<SaveBtn onClick={save} />} footer={<button className="btn primary" onClick={save}>{edit ? 'Save Changes' : 'Add Card'}</button>}>
      <form className="stack-lg form-revamp" autoComplete="off" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="form-preview-card anim-rise">
          <CardVisual c={previewCard} interactive revealMeta={!!expiry} />
        </div>

        <Segmented full value={kind} onChange={setKind} options={[{ value: 'credit', label: 'Credit' }, { value: 'debit', label: 'Debit' }]} />

        <Group header="Finish & photo" footer={art ? 'Using your photo as the card face.' : 'Pick the finish closest to your card, or use a photo of it.'}>
          {!art && (
            <div className="cell" style={{ display: 'block' }}>
              <div className="swatches form-swatches">
                {Object.entries(FINISHES).map(([k, f]) => (
                  <button type="button" key={k} title={f.name} aria-label={f.name} className={`swatch ${theme === k ? 'on' : ''}`} style={{ background: f.bg }} onClick={() => { setTheme(k); setThemeTouched(true); }} />
                ))}
              </div>
              <div className="tiny muted" style={{ marginTop: 8 }}>{finishFor(theme).name}</div>
            </div>
          )}
          <NavRow title={art ? 'Change card photo' : 'Use a photo of my card'} onClick={() => artRef.current?.click()} />
          {art && <button type="button" className="cell danger" style={{ justifyContent: 'flex-start' }} onClick={() => setArt('')}>Remove photo</button>}
          <input ref={artRef} type="file" accept="image/*" className="hidden-input" onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = '';
            if (f) { try { setArt(await fileToDataUrl(f, 1000, 'image/jpeg')); } catch { toast('Couldn’t use that photo', { kind: 'error', detail: 'Try another image of your card.' }); } }
          }} />
          {bank.trim() && <LogoPicker name={bank} label="Bank logo" />}
          <datalist id="bank-names">
            {BANK_NAMES.map((b) => <option key={b} value={b} />)}
          </datalist>
        </Group>

        <Group header="Card info">
          <FieldRow icon={<IBank />} tile="#e8efff" label="Bank"><input placeholder="HDFC Bank" list="bank-names" autoComplete="off" value={bank} onChange={(e) => { setBank(e.target.value); autoFinish(e.target.value, name); }} /></FieldRow>
          <FieldRow icon={<ITag />} tile="#efeaff" label="Card name"><input placeholder="Infinia" value={name} onChange={(e) => { setName(e.target.value); autoFinish(bank, e.target.value); }} /></FieldRow>
          <FieldRow icon={<ICard />} tile="#e6f6ff" label="Network">
            <select value={network} onChange={(e) => setNetwork(e.target.value as CardNetwork)}>
              {NETWORKS.map((n) => <option key={n}>{n}</option>)}
            </select>
          </FieldRow>
        </Group>

        <Group header="Card details" footer={luhnWarn ? <span className="bad">This number fails the checksum — please double-check it.</span> : 'Encrypted on this device with AES-256-GCM.'}>
          <FieldRow icon={<IHash />} tile="#f4ebff" label="Card number"><input className="mono" inputMode="numeric" placeholder="Required" value={number} onChange={(e) => onNumber(e.target.value)} /></FieldRow>
          <FieldRow icon={<ICalendar />} tile="#ffeaea" label="Expiry"><input className="mono" inputMode="numeric" placeholder="MM/YY" value={expiry} onChange={(e) => onExpiry(e.target.value)} /></FieldRow>
          <FieldRow icon={<ILock />} tile="#eef0f4" label="CVV"><input className="mono" type="password" inputMode="numeric" placeholder="Optional" maxLength={4} value={cvv} onChange={(e) => setCvv(digits(e.target.value).slice(0, 4))} /></FieldRow>
          <FieldRow icon={<IUser />} tile="#fff3e0" label="Name on card"><input placeholder="Optional" value={holder} onChange={(e) => setHolder(e.target.value)} /></FieldRow>
        </Group>

        {kind === 'credit' && (
          <Group header="Billing" footer="Unbilled spends sets your current unbilled total as of now; newer spends logged afterward are added on top.">
            <FieldRow icon={<IPie />} tile="#e5f8f2" label="Credit limit"><input inputMode="decimal" placeholder="Optional" value={limit} onChange={(e) => setLimit(clean(e.target.value))} /></FieldRow>
            <FieldRow icon={<ICalendar />} tile="#fff3e0" label="Statement day"><input inputMode="numeric" placeholder="1–31" value={stmt} onChange={(e) => setStmt(digits(e.target.value).slice(0, 2))} /></FieldRow>
            <FieldRow icon={<IBell />} tile="#ffeaea" label="Due day"><input inputMode="numeric" placeholder="1–31" value={dueDay} onChange={(e) => setDueDay(digits(e.target.value).slice(0, 2))} /></FieldRow>
            <FieldRow icon={<IWallet />} tile="#e8efff" label="Total due"><input inputMode="decimal" placeholder="0" value={totalDue} onChange={(e) => setTotalDue(clean(e.target.value))} /></FieldRow>
            <FieldRow icon={<IWallet />} tile="#e6f6ff" label="Minimum due"><input inputMode="decimal" placeholder="0" value={minDue} onChange={(e) => setMinDue(clean(e.target.value))} /></FieldRow>
            <FieldRow icon={<IAlert />} tile="#ffeaea" label="Overdue"><input inputMode="decimal" placeholder="0" value={overdue} onChange={(e) => setOverdue(clean(e.target.value))} /></FieldRow>
            <FieldRow icon={<IPie />} tile="#e5f8f2" label="Unbilled spends"><input inputMode="decimal" placeholder="Auto" value={unbilled} onChange={(e) => { setUnbilledTouched(true); setUnbilled(clean(e.target.value)); }} /></FieldRow>
          </Group>
        )}

        <Group>
          <FieldRow icon={<IEdit />} tile="#efeaff" label="Notes"><input placeholder="Reward rate, fee waiver…" value={notes} onChange={(e) => setNotes(e.target.value)} /></FieldRow>
        </Group>
        {err && <div className="group-f bad" style={{ marginTop: -10 }}>{err}</div>}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}

