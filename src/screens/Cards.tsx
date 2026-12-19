import { useEffect, useMemo, useRef, useState } from 'react';
import { useNav } from '../lib/nav';
import { useStore } from '../lib/store';
import type { CardKind, CardNetwork, PaymentCard, Transaction } from '../lib/types';
import { FINISHES, cardFinishKey, finishFor, suggestFinish } from '../lib/finishes';
import { cardLength, daysUntil, detectNetwork, digits, groupCardNumber, luhnValid, money, nextDayOfMonth, round2, todayISO } from '../lib/format';
import { Logo, fileToDataUrl, hasLogo } from '../lib/logos';
import { DeleteRow, Empty, FieldRow, Group, NavRow, Segmented, Sheet, copyText, toast, SaveBtn, EditBtn, CBtn } from '../components/ui';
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
export function CardVisual({ c, reveal, revealMeta }: { c: PaymentCard; reveal?: boolean; revealMeta?: boolean }) {
  const { data } = useStore();
  const f = finishFor(cardFinishKey(c));
  const light = f.logo === 'dark';
  const bankLogo = hasLogo(c.bank, data.logos) ? <Logo name={c.bank} tone={light ? 'dark' : 'white'} /> : null;
  const showMeta = !!(reveal || revealMeta);
  const fullNumber = c.number ? groupCardNumber(c.number) : `•••• •••• •••• ${c.last4}`;
  return (
    <div className="pcard-wrap">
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

/** Spend charged to this card since its last statement date (current billing cycle). */
function cycleSpend(c: PaymentCard, txns: Transaction[]) {
  let from: string;
  if (c.statementDay) {
    const t = new Date();
    const clamp = (y: number, m: number) => Math.min(c.statementDay!, new Date(y, m + 1, 0).getDate());
    let d = new Date(t.getFullYear(), t.getMonth(), clamp(t.getFullYear(), t.getMonth()));
    if (d > t) d = new Date(t.getFullYear(), t.getMonth() - 1, clamp(t.getFullYear(), t.getMonth() - 1));
    d.setDate(d.getDate() + 1);
    from = todayISO(d);
  } else {
    from = todayISO().slice(0, 8) + '01';
  }
  return txns
    .filter((x) => x.payment.type === 'card' && x.payment.cardId === c.id && x.date >= from)
    .reduce((a, x) => a + x.amount - x.giftCards.reduce((s, g) => s + g.amount, 0), 0);
}

export function Cards() {
  const { data, vault, requestUnlock } = useStore();
  const nav = useNav();
  const { cards, settings, transactions } = data;
  const [kind, setKind] = useState<'all' | CardKind>('all');
  const [form, setForm] = useState<{ open: boolean; edit?: PaymentCard }>({ open: false });
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [migrated, setMigrated] = useState(() => {
    try { return localStorage.getItem('sv-cards-migrated') === '1'; } catch { return false; }
  });
  const [pendingAction, setPendingAction] = useState<{ id: string; type: 'copy' | 'show' } | null>(null);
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
    if (!pendingAction || vault !== 'unlocked') return;
    setMigrated(true);
    const target = cards.find((x) => x.id === pendingAction.id);
    if (!target) { setPendingAction(null); return; }
    if (pendingAction.type === 'copy') {
      if (target.number) copyText(digits(target.number), 'Card number copied');
    } else if (target.expiry || target.cvv) {
      setRevealed((r) => ({ ...r, [target.id]: true }));
    }
    setPendingAction(null);
  }, [pendingAction, vault, cards]);

  const [detail, setDetail] = useState<string | null>(null);
  const fmt = (n: number) => money(n, settings.currency, { hide: settings.hideAmounts, decimals: false });

  const list = cards.filter((c) => kind === 'all' || c.kind === kind);
  const credit = cards.filter((c) => c.kind === 'credit');
  const outstanding = credit.reduce((a, c) => a + (c.totalDue ?? 0) + (c.overdue ?? 0), 0);
  const overdue = credit.reduce((a, c) => a + (c.overdue ?? 0), 0);
  const limit = credit.reduce((a, c) => a + (c.creditLimit ?? 0), 0);
  const cycle = useMemo(() => credit.reduce((a, c) => a + cycleSpend(c, transactions), 0), [credit, transactions]);
  const util = limit > 0 ? ((outstanding + cycle) / limit) * 100 : 0;
  const current = detail ? cards.find((c) => c.id === detail) : undefined;

  const copyNumber = async (c: PaymentCard) => {
    if (c.number) {
      copyText(digits(c.number), 'Card number copied');
      return;
    }
    if (vault === 'locked' && !migrated) {
      setPendingAction({ id: c.id, type: 'copy' });
      const ok = await requestUnlock('Unlock once to restore saved card number');
      if (!ok) setPendingAction(null);
      return;
    }
    toast('No full card number stored', { kind: 'info' });
  };

  const toggleMeta = async (c: PaymentCard) => {
    if (revealed[c.id]) {
      setRevealed((r) => ({ ...r, [c.id]: false }));
      return;
    }
    if (!c.expiry && !c.cvv) {
      if (vault === 'locked' && !migrated) {
        setPendingAction({ id: c.id, type: 'show' });
        const ok = await requestUnlock('Unlock once to restore saved expiry & CVV');
        if (!ok) setPendingAction(null);
        return;
      }
      toast('No expiry or CVV saved', { kind: 'info' });
      return;
    }
    setRevealed((r) => ({ ...r, [c.id]: true }));
  };

  return (
    <div className="screen sv-tab">
      <header className="topbar anim-rise">
        <h1>Cards</h1>
        <div className="actions">
          <CBtn variant="glass" size="lg" icon={<IPlus />} label="Add card" onClick={() => openForm()} />
        </div>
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
        {credit.length > 0 && (
          <div className="sv-hero-card sv-hero-indigo anim-rise d1">
            <div className="row between">
              <span className="label-xs">Total outstanding</span>
              {overdue > 0 && <span className="pill bad">{fmt(overdue)} overdue</span>}
            </div>
            <div className="sv-hero-amt num" style={{ marginTop: 6 }}>{fmt(outstanding)}</div>
            <div className="sv-hero-sub" style={{ marginBottom: 14 }}>{fmt(cycle)} unbilled · {fmt(limit)} total limit</div>
            {limit > 0 && (
              <>
                <div className="bento-util-bar" style={{ height: 7 }}>
                  <div style={{ width: `${Math.min(100, util)}%` }} />
                </div>
                <div className="sv-hero-sub" style={{ marginTop: 7 }}>{util.toFixed(0)}% credit utilisation</div>
              </>
            )}
          </div>
        )}

        {cards.length > 0 && (
          <div className="anim-rise d2">
            <Segmented full value={kind} onChange={setKind} options={[{ value: 'all', label: 'All' }, { value: 'credit', label: 'Credit' }, { value: 'debit', label: 'Debit' }]} />
          </div>
        )}

        <div className="anim-rise d3">
          {list.length === 0 ? (
            <Empty icon="💳" title="No cards yet" text="Add your credit and debit cards to track dues and choose them when logging spends." action={<button className="btn primary" onClick={() => openForm()}>Add card</button>} />
          ) : (
            <div className="wallet">
            {list.map((c) => {
              const due = c.kind === 'credit' && c.dueDay ? nextDayOfMonth(c.dueDay) : null;
              const days = due ? daysUntil(due) : null;
              const owed = c.totalDue ?? 0;
              const over = c.overdue ?? 0;
              const showMeta = !!revealed[c.id];
              return (
                <div key={c.id} className="card card-tile" style={{ padding: 10 }}>
                  <div
                    role="button"
                    tabIndex={0}
                    className="card-tap"
                    onClick={() => setDetail(c.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDetail(c.id); }
                    }}
                    aria-label={`${c.bank} ${c.name} ending ${c.last4}`}
                  >
                    <CardVisual c={c} revealMeta={showMeta} />
                  </div>

                  <div className="card-quick-actions">
                    <button type="button" className="card-act-btn" onClick={() => copyNumber(c)}>
                      <ICopy width={15} />
                      <span>Copy card number</span>
                    </button>
                    <button type="button" className={`card-act-btn ${showMeta ? 'on' : ''}`} onClick={() => toggleMeta(c)} aria-pressed={showMeta}>
                      {showMeta ? <IEyeOff width={15} /> : <IEye width={15} />}
                      <span>{showMeta ? 'Hide' : 'Show'}</span>
                    </button>
                  </div>

                  <div
                    className="card-tap"
                    onClick={() => setDetail(c.id)}
                  >
                  {c.kind === 'credit' ? (
                    <div className="due-strip">
                      <div>
                        <label>Due date</label>
                        <b>{due ? due.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '—'}</b>
                        {due && owed + over > 0 ? <span className={days! <= 3 ? 'bad' : days! <= 7 ? 'warn' : ''}>{days === 0 ? 'Today' : `in ${days} days`}</span> : <span>{owed + over > 0 ? 'Set due day' : 'Nothing due'}</span>}
                      </div>
                      <div>
                        <label>Amount due</label>
                        <b className="num">{fmt(owed)}</b>
                        <span>{c.minDue ? `Min ${fmt(c.minDue)}` : c.creditLimit ? `of ${fmt(c.creditLimit)} limit` : ' '}</span>
                      </div>
                      <div>
                        <label>Overdue</label>
                        <b className={`num ${over > 0 ? 'neg' : ''}`}>{over > 0 ? fmt(over) : 'None'}</b>
                        <span>{over > 0 ? <span className="tag bad">Pay now</span> : <span className="tag good">On track</span>}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="row between foot muted" style={{ padding: '10px 6px 2px' }}><span>{c.name || c.bank} · Debit</span><span>••{c.last4}</span></div>
                  )}
                  </div>
                </div>
              );
            })}
            </div>
          )}
        </div>
      </div>

      {form.open && <CardForm edit={form.edit} onClose={() => setForm({ open: false })} />}
      {current && <CardDetail c={current} cycle={cycleSpend(current, transactions)} onCopy={() => copyNumber(current)} onRestore={needsLegacyRestore ? restoreLegacy : undefined} onClose={() => setDetail(null)} onEdit={() => { setDetail(null); openForm(current); }} />}
    </div>
  );
}

function CardDetail({ c, cycle, onCopy, onRestore, onClose, onEdit }: { c: PaymentCard; cycle: number; onCopy: () => void; onRestore?: () => Promise<boolean>; onClose: () => void; onEdit: () => void }) {
  const { data, saveCard, deleteCard } = useStore();
  const [showMeta, setShowMeta] = useState(false);
  const [dues, setDues] = useState(false);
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
        <CardVisual c={c} revealMeta={showMeta} />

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
          <Group header="Billing" footer={c.lastPaid ? `Last marked paid on ${new Date(c.lastPaid).toLocaleDateString()}` : undefined}>
            <NavRow title="Total due" value={<b style={{ color: 'var(--label)' }}>{m(c.totalDue)}</b>} />
            <NavRow title="Minimum due" value={m(c.minDue)} />
            <NavRow title="Overdue" value={<span className={(c.overdue ?? 0) > 0 ? 'bad' : ''}>{m(c.overdue ?? 0)}</span>} />
            <NavRow title="Due date" value={due ? `${due.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · in ${daysUntil(due)}d` : '—'} />
            <NavRow title="Unbilled this cycle" value={m(cycle)} />
            <NavRow title="Available limit" value={avail == null ? '—' : m(avail)} />
            <NavRow title="Credit limit" value={m(c.creditLimit)} />
            <NavRow title="Statement day" value={c.statementDay ? `${c.statementDay} of month` : '—'} />
          </Group>
        )}

        {c.kind === 'credit' && (
          <div className="group">
            <button className="cell tint" onClick={() => setDues(true)}>Update dues</button>
            <button className="cell tint" disabled={!((c.totalDue ?? 0) + (c.overdue ?? 0))} style={{ opacity: (c.totalDue ?? 0) + (c.overdue ?? 0) ? 1 : 0.4 }} onClick={async () => { await saveCard({ ...c, totalDue: 0, minDue: 0, overdue: 0, lastPaid: todayISO() }); toast('Marked as paid', { detail: 'Dues for this card are now ₹0.' }); }}>Mark as paid</button>
          </div>
        )}

        {c.notes && <Group header="Notes"><div className="cell" style={{ whiteSpace: 'pre-wrap' }}>{c.notes}</div></Group>}
        <div className="group-f" style={{ marginTop: -12 }}>{txCount} spend{txCount === 1 ? '' : 's'} logged on this card</div>
        <DeleteRow label="Delete card" onConfirm={async () => { await deleteCard(c.id); toast('Card deleted', { kind: 'info' }); onClose(); }} />
      </div>
      {dues && <DuesSheet c={c} onClose={() => setDues(false)} />}
    </Sheet>
  );
}

function DuesSheet({ c, onClose }: { c: PaymentCard; onClose: () => void }) {
  const { saveCard } = useStore();
  const [total, setTotal] = useState(c.totalDue ? String(c.totalDue) : '');
  const [min, setMin] = useState(c.minDue ? String(c.minDue) : '');
  const [over, setOver] = useState(c.overdue ? String(c.overdue) : '');
  const n = (s: string) => (s === '' ? 0 : round2(Number(s) || 0));
  const clean = (s: string) => s.replace(/[^\d.]/g, '');
  const save = async () => { await saveCard({ ...c, totalDue: n(total), minDue: n(min), overdue: n(over) }); toast('Dues updated'); onClose(); };
  return (
    <Sheet open onClose={onClose} title="Update dues" actions={<SaveBtn onClick={save} />}>
      <Group footer="Overdue is anything unpaid from previous statements.">
        <FieldRow icon={<IWallet />} tile="#007aff" label="Total due"><input inputMode="decimal" placeholder="0" value={total} onChange={(e) => setTotal(clean(e.target.value))} /></FieldRow>
        <FieldRow icon={<IWallet />} tile="#30b0c7" label="Minimum due"><input inputMode="decimal" placeholder="0" value={min} onChange={(e) => setMin(clean(e.target.value))} /></FieldRow>
        <FieldRow icon={<IAlert />} tile="#ff3b30" label="Overdue"><input inputMode="decimal" placeholder="0" value={over} onChange={(e) => setOver(clean(e.target.value))} /></FieldRow>
      </Group>
    </Sheet>
  );
}

function CardForm({ edit, onClose }: { edit?: PaymentCard; onClose: () => void }) {
  const { saveCard } = useStore();
  const artRef = useRef<HTMLInputElement>(null);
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
      lastPaid: edit?.lastPaid,
      notes: notes.trim(),
    });
    toast(edit ? 'Card updated' : 'Card added', edit ? undefined : { detail: 'Stored encrypted on this device.' });
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={edit ? 'Edit Card' : 'New Card'} actions={<SaveBtn onClick={save} />} footer={<button className="btn primary" onClick={save}>{edit ? 'Save Changes' : 'Add Card'}</button>}>
      <form className="stack-lg" autoComplete="off" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Segmented full value={kind} onChange={setKind} options={[{ value: 'credit', label: 'Credit' }, { value: 'debit', label: 'Debit' }]} />

        <Group>
          <FieldRow icon={<IBank />} tile="#007aff" label="Bank"><input placeholder="HDFC Bank" list="bank-names" autoComplete="off" value={bank} onChange={(e) => { setBank(e.target.value); autoFinish(e.target.value, name); }} /></FieldRow>
          <FieldRow icon={<ITag />} tile="#5856d6" label="Card name"><input placeholder="Infinia" value={name} onChange={(e) => { setName(e.target.value); autoFinish(bank, e.target.value); }} /></FieldRow>
          <FieldRow icon={<ICard />} tile="#30b0c7" label="Network">
            <select value={network} onChange={(e) => setNetwork(e.target.value as CardNetwork)}>
              {NETWORKS.map((n) => <option key={n}>{n}</option>)}
            </select>
          </FieldRow>
        </Group>

        <Group footer={luhnWarn ? <span className="bad">This number fails the checksum — please double-check it.</span> : 'Stored encrypted on this device.'}>
          <FieldRow icon={<IHash />} tile="#af52de" label="Card number"><input className="mono" inputMode="numeric" placeholder="Required" value={number} onChange={(e) => onNumber(e.target.value)} /></FieldRow>
          <FieldRow icon={<ICalendar />} tile="#ff3b30" label="Expiry"><input className="mono" inputMode="numeric" placeholder="MM/YY" value={expiry} onChange={(e) => onExpiry(e.target.value)} /></FieldRow>
          <FieldRow icon={<ILock />} tile="#8e8e93" label="CVV"><input className="mono" type="password" inputMode="numeric" placeholder="Optional" maxLength={4} value={cvv} onChange={(e) => setCvv(digits(e.target.value).slice(0, 4))} /></FieldRow>
          <FieldRow icon={<IUser />} tile="#ff9500" label="Name on card"><input placeholder="Optional" value={holder} onChange={(e) => setHolder(e.target.value)} /></FieldRow>
        </Group>

        <Group header="Appearance" footer={art ? 'Using your photo as the card face.' : 'Pick the finish closest to your card, or use a photo of it.'}>
          {!art && (
            <div className="cell" style={{ display: 'block' }}>
              <div className="swatches">
                {Object.entries(FINISHES).map(([k, f]) => (
                  <button type="button" key={k} title={f.name} aria-label={f.name} className={`swatch ${theme === k ? 'on' : ''}`} style={{ background: f.bg }} onClick={() => { setTheme(k); setThemeTouched(true); }} />
                ))}
              </div>
              <div className="tiny muted" style={{ marginTop: 6 }}>{finishFor(theme).name}</div>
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

        {kind === 'credit' && (
          <Group header="Billing">
            <FieldRow icon={<IPie />} tile="#34c759" label="Credit limit"><input inputMode="decimal" placeholder="Optional" value={limit} onChange={(e) => setLimit(clean(e.target.value))} /></FieldRow>
            <FieldRow icon={<ICalendar />} tile="#ff9500" label="Statement day"><input inputMode="numeric" placeholder="1–31" value={stmt} onChange={(e) => setStmt(digits(e.target.value).slice(0, 2))} /></FieldRow>
            <FieldRow icon={<IBell />} tile="#ff3b30" label="Due day"><input inputMode="numeric" placeholder="1–31" value={dueDay} onChange={(e) => setDueDay(digits(e.target.value).slice(0, 2))} /></FieldRow>
            <FieldRow icon={<IWallet />} tile="#007aff" label="Total due"><input inputMode="decimal" placeholder="0" value={totalDue} onChange={(e) => setTotalDue(clean(e.target.value))} /></FieldRow>
            <FieldRow icon={<IWallet />} tile="#30b0c7" label="Minimum due"><input inputMode="decimal" placeholder="0" value={minDue} onChange={(e) => setMinDue(clean(e.target.value))} /></FieldRow>
            <FieldRow icon={<IAlert />} tile="#ff3b30" label="Overdue"><input inputMode="decimal" placeholder="0" value={overdue} onChange={(e) => setOverdue(clean(e.target.value))} /></FieldRow>
          </Group>
        )}

        <Group>
          <FieldRow icon={<IEdit />} tile="#5856d6" label="Notes"><input placeholder="Reward rate, fee waiver…" value={notes} onChange={(e) => setNotes(e.target.value)} /></FieldRow>
        </Group>
        {err && <div className="group-f bad" style={{ marginTop: -10 }}>{err}</div>}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}

