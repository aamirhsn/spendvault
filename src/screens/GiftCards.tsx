import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { useNav } from '../lib/nav';
import type { GiftCard } from '../lib/types';
import { GIFT_BRANDS, giftBackground, giftBrand, giftName } from '../lib/categories';
import { daysUntil, money, parseISO, prettyDate, round2 } from '../lib/format';
import { Logo, hasLogo } from '../lib/logos';
import { CBtn, DeleteRow, Empty, FieldRow, Group, NavRow, Segmented, Sheet, copyText, toast, SaveBtn, EditBtn } from '../components/ui';
import { useVerify } from '../components/Verify';
import { LogoPicker } from '../components/LogoPicker';
import { IBack, ICalendar, IChevron, ICopy, IEdit, IEye, IEyeOff, IHash, ILock, IPie, IPlus, ITag, IWallet } from '../components/Icons';

type Filter = 'active' | 'used' | 'archived';

export function LogoTile({ brand, size }: { brand: string; size?: number }) {
  const { data } = useStore();
  const b = giftBrand(brand);
  const logo = hasLogo(brand, data.logos) ? <Logo name={brand} /> : null;
  const s = size ? { width: size, height: size, minWidth: size, padding: Math.round(size * 0.17) } : undefined;
  return (
    <span className="logo-tile" style={s}>
      {logo ?? <span className="mono-l" style={{ color: b.color }}>{brand.slice(0, 2).toUpperCase()}</span>}
    </span>
  );
}

function MiniLogo({ brand }: { brand: string }) {
  const { data } = useStore();
  const b = giftBrand(brand);
  if (hasLogo(brand, data.logos)) return <Logo name={brand} />;
  return <span className="mini-l" style={{ color: b.color }}>{brand.slice(0, 2).toUpperCase()}</span>;
}

function GiftPass({ g, currency, hide, big }: { g: GiftCard; currency: string; hide: boolean; big?: boolean }) {
  const b = giftBrand(g.brand);
  const pct = g.value > 0 ? Math.min(100, (g.balance / g.value) * 100) : 0;
  const days = g.expiry ? daysUntil(parseISO(g.expiry)) : null;
  const exp = days == null ? '' : days < 0 ? 'Expired' : days === 0 ? 'Expires today' : days <= 30 ? `${days}d left` : parseISO(g.expiry).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
  const cls = `gcard ${big ? 'big' : ''} ${g.balance <= 0 || g.archived ? 'dim' : ''}`;
  return (
    <div className={cls} style={{ background: giftBackground(b.color), ['--ink' as string]: b.ink ?? '#fff' }}>
      <div className="top">
        <LogoTile brand={g.brand} />
        {exp && <span className="exp">{exp}</span>}
      </div>
      <div>
        <div className="brand">{giftName(g)}</div>
        <div className="bal num">{money(g.balance, currency, { hide, decimals: false })}</div>
        {g.value > 0 && <div className="of">of {money(g.value, currency, { hide, decimals: false })}</div>}
        {g.value > 0 && <div className="pbar"><div style={{ width: `${pct}%` }} /></div>}
      </div>
    </div>
  );
}

function expiryLabel(g: GiftCard) {
  if (!g.expiry) return '';
  const d = daysUntil(parseISO(g.expiry));
  if (d < 0) return 'Expired';
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d <= 30) return `${d}d left`;
  return parseISO(g.expiry).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function VoucherTicket({ g, fmt, onClick, active }: { g: GiftCard; fmt: (n: number) => string; onClick(): void; active?: boolean }) {
  const b = giftBrand(g.brand);
  const d = g.expiry ? daysUntil(parseISO(g.expiry)) : null;
  const expired = d != null && d < 0;
  const exp = expiryLabel(g);
  const pct = g.value > 0 ? Math.min(100, (g.balance / g.value) * 100) : 0;
  return (
    <button className={`vt${g.balance <= 0 || g.archived || expired ? ' dim' : ''}${active ? ' vt-active' : ''}`} onClick={onClick} aria-label={`${giftName(g)}, ${fmt(g.balance)} left`}>
      <span className="vt-stub" style={{ background: giftBackground(b.color) }}>
        <span className="vt-logo"><MiniLogo brand={g.brand} /></span>
      </span>
      <span className="vt-body">
        <span className="vt-name">{g.brand}{(g.codeTail || g.code) && <em> ••{g.codeTail || g.code.replace(/[\s-]/g, '').slice(-4)}</em>}</span>
        <span className="vt-amt">{fmt(g.balance)}{g.value > 0 && g.value !== g.balance && <small> of {fmt(g.value)}</small>}</span>
        {g.value > 0 && <span className="vt-bar"><i style={{ width: `${pct}%`, background: b.color }} /></span>}
        {exp && <span className={`vt-exp${expired ? ' bad' : d != null && d <= 30 ? ' hot' : ''}`}>{exp}</span>}
      </span>
    </button>
  );
}

const RUNWAY_DAYS = 183;
/** Timeline of the next ~6 months with each active card pinned to its expiry date. */
export function ExpiryRunway({ cards, fmt, onOpen }: { cards: GiftCard[]; fmt: (n: number) => string; onOpen(id: string): void }) {
  const items = cards
    .map((g) => ({ g, d: daysUntil(parseISO(g.expiry)) }))
    .filter((x) => x.d >= 0 && x.d <= RUNWAY_DAYS)
    .sort((a, b) => a.d - b.d);
  if (!items.length) return null;
  const W = 24;
  const lastX = [-99, -99, -99, -99];
  const pins = items.map((x) => {
    const pos = 3 + (x.d / RUNWAY_DAYS) * 94;
    let lane = lastX.findIndex((l) => pos - l >= W);
    if (lane < 0) lane = lastX.indexOf(Math.min(...lastX));
    lastX[lane] = pos;
    return { ...x, pos, lane };
  });
  const up = pins.some((p) => p.lane === 2) ? 2 : pins.some((p) => p.lane === 0) ? 1 : 0;
  const down = pins.some((p) => p.lane === 3) ? 2 : pins.some((p) => p.lane === 1) ? 1 : 0;
  const railTop = 8 + up * 54;
  const height = railTop + 28 + down * 54;
  const now = new Date();
  const months = [1, 2, 3, 4, 5, 6].map((m) => {
    const d = new Date(now.getFullYear(), now.getMonth() + m, 1);
    return { label: d.toLocaleDateString(undefined, { month: 'short' }), pos: 3 + (Math.round((d.getTime() - now.getTime()) / 86_400_000) / RUNWAY_DAYS) * 94 };
  }).filter((m) => m.pos > 12 && m.pos < 97);
  const first = items[0];
  return (
    <div className="rw">
      <div className="label-xs">Expiring in the next 6 months</div>
      <div className="rw-track" style={{ height, ['--rail' as string]: `${railTop}px` }}>
        <div className="rw-rail" />
        <span className="rw-m" style={{ left: '3%' }}>Now</span>
        {months.map((m) => <span key={m.label} className="rw-m" style={{ left: `${m.pos}%` }}>{m.label}</span>)}
        {pins.map(({ g, d, pos, lane }) => {
          const c = giftBrand(g.brand).color;
          return (
            <button key={g.id} className={`rw-pin l${lane}${d <= 30 ? ' hot' : ''}`} style={{ left: `${pos}%`, ['--c' as string]: c }} onClick={() => onOpen(g.id)} aria-label={`${giftName(g)} expires in ${d} days`}>
              <span className="rw-card">
                <span className="rw-logo"><MiniLogo brand={g.brand} /></span>
                <b>{fmt(g.balance)}</b>
              </span>
              <i className="rw-dot" />
            </button>
          );
        })}
      </div>
      <button className={`rw-first${first.d <= 30 ? ' hot' : ''}`} onClick={() => onOpen(first.g.id)}>
        <b>Use {first.g.brand} first</b> · {fmt(first.g.balance)} expires {first.d === 0 ? 'today' : first.d === 1 ? 'tomorrow' : `in ${first.d} days`}
      </button>
    </div>
  );
}

const BARCODE_BARS = [2, 1, 3, 1, 2, 2, 1, 3, 1, 2, 1, 2];

export function GiftCards() {
  const { data } = useStore();
  const { giftCards, settings } = data;
  const [filter, setFilter] = useState<Filter>('active');
  const [form, setForm] = useState<{ open: boolean; edit?: GiftCard }>({ open: false });
  const [detail, setDetail] = useState<string | null>(null);
  const [deckIdx, setDeckIdx] = useState(0);
  const dragRef = useRef<{ x: number; moved: boolean } | null>(null);
  const nav = useNav();

  useEffect(() => {
    if (nav.intent === 'gift') { nav.clearIntent(); setForm({ open: true }); }
  }, [nav]);

  const list = useMemo(
    () =>
      giftCards
        .filter((g) => (filter === 'archived' ? g.archived : !g.archived && (filter === 'active' ? g.balance > 0 : g.balance <= 0)))
        .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999')),
    [giftCards, filter],
  );

  // Clamp deck index when switching filters or removing cards
  const safeIdx = list.length ? Math.min(deckIdx, list.length - 1) : 0;
  const focused = list[safeIdx];

  const active = giftCards.filter((g) => !g.archived && g.balance > 0);
  const total = active.reduce((a, g) => a + g.balance, 0);
  const expiring = active.filter((g) => g.expiry && daysUntil(parseISO(g.expiry)) >= 0 && daysUntil(parseISO(g.expiry)) <= 30).length;
  const fmt = (n: number) => money(n, settings.currency, { hide: settings.hideAmounts, decimals: false });
  const current = detail ? giftCards.find((g) => g.id === detail) : undefined;

  const stepDeck = (delta: number) => {
    if (!list.length) return;
    setDeckIdx((safeIdx + delta + list.length) % list.length);
  };

  return (
    <div className="screen sv-tab roam-gifts">
      {/* Roam-style Header */}
      <header className="roam-topbar anim-rise">
        <div className="roam-brand">
          <span className="roam-dot" aria-hidden="true" />
          <span className="roam-brand-name">Gift Cards</span>
        </div>
        <div className="actions">
          <CBtn variant="glass" size="lg" icon={<IPlus />} label="Add gift card" onClick={() => setForm({ open: true })} />
        </div>
      </header>

      <div className="roam-subhead anim-rise">
        <h1>Your vouchers</h1>
        <p className="num">
          {fmt(total)} available across {active.length} active {active.length === 1 ? 'card' : 'cards'}
          {expiring > 0 ? ` · ${expiring} expiring soon` : ''}
        </p>
      </div>

      <div className="stack-lg">
        {/* Filter Pills */}
        <div className="anim-rise d1">
          <Segmented
            full
            value={filter}
            onChange={(f) => {
              setFilter(f);
              setDeckIdx(0);
            }}
            options={[
              { value: 'active', label: 'Active' },
              { value: 'used', label: 'Used up' },
              { value: 'archived', label: 'Archived' },
            ]}
          />
        </div>

        {/* Tilted 3D Voucher Deck */}
        {list.length === 0 ? (
          <div className="anim-rise d2">
            <Empty
              icon="🎁"
              title={filter === 'active' ? 'No gift cards' : 'Nothing here'}
              text="Keep Amazon, Flipkart, Myntra and other gift cards here and use them while logging spends."
              action={filter === 'active' ? <button className="btn primary" onClick={() => setForm({ open: true })}>Add gift card</button> : undefined}
            />
          </div>
        ) : (
          <section className="roam-deck-wrap anim-rise d2" aria-label="Gift card voucher carousel">
            <div
              className="roam-deck-stage"
              onPointerDown={(e) => {
                dragRef.current = { x: e.clientX, moved: false };
              }}
              onPointerMove={(e) => {
                if (dragRef.current && Math.abs(e.clientX - dragRef.current.x) > 14) {
                  dragRef.current.moved = true;
                }
              }}
              onPointerUp={(e) => {
                const d = dragRef.current;
                dragRef.current = null;
                if (!d || list.length <= 1) return;
                const dx = e.clientX - d.x;
                if (dx < -40) stepDeck(1);
                else if (dx > 40) stepDeck(-1);
              }}
              onPointerCancel={() => { dragRef.current = null; }}
            >
              {list.map((g, i) => {
                const n = list.length;
                const diff = (i - safeIdx + n) % n;
                let role: 'center' | 'right' | 'left' | 'hidden' = 'hidden';
                if (diff === 0) role = 'center';
                else if (diff === 1 && n > 1) role = 'right';
                else if (diff === n - 1 && n > 2) role = 'left';
                else if (n === 2 && diff === 1) role = 'right';

                if (role === 'hidden') return null;

                const b = giftBrand(g.brand);
                const d = g.expiry ? daysUntil(parseISO(g.expiry)) : null;
                const expired = d != null && d < 0;
                const exp = expiryLabel(g);
                const pct = g.value > 0 ? Math.min(100, (g.balance / g.value) * 100) : 0;
                const tail = g.codeTail || (g.code ? g.code.replace(/[\s-]/g, '').slice(-4) : '');
                const sticker = expired
                  ? 'EXPIRED'
                  : g.archived
                    ? 'ARCHIVED'
                    : g.balance <= 0
                      ? 'USED UP'
                      : d != null && d <= 30
                        ? `${d === 0 ? 'TODAY' : `${d} DAYS`}`
                        : 'ACTIVE';

                return (
                  <button
                    key={g.id}
                    type="button"
                    className={`roam-ticket role-${role}${expired || g.balance <= 0 || g.archived ? ' dim' : ''}`}
                    style={{ ['--tk-color' as string]: b.color }}
                    onClick={() => {
                      if (dragRef.current?.moved) return;
                      if (role === 'center') setDetail(g.id);
                      else setDeckIdx(i);
                    }}
                    aria-label={`${giftName(g)}, ${fmt(g.balance)} left`}
                  >
                    <div className="roam-ticket-top">
                      <div className="roam-ticket-meta">
                        <span>VOUCHER / {String(i + 1).padStart(2, '0')}</span>
                        <span className="roam-ticket-tag">{exp || (g.balance > 0 ? 'No expiry' : 'Empty')}</span>
                      </div>

                      <div className="roam-ticket-hero">
                        <div className="roam-ticket-logo">
                          <LogoTile brand={g.brand} size={52} />
                        </div>
                        <div className="roam-ticket-brand ellipsis">{g.brand}</div>
                        <div className="roam-ticket-bal num">{fmt(g.balance)}</div>
                        {g.value > 0 && (
                          <div className="roam-ticket-of num">of {fmt(g.value)}</div>
                        )}
                        {g.value > 0 && (
                          <div className="roam-ticket-bar"><i style={{ width: `${pct}%`, background: b.color }} /></div>
                        )}
                      </div>

                      <div className={`roam-sticker${expired ? ' bad' : ''}`} aria-hidden="true">
                        <span>★</span>
                        <b>{sticker}</b>
                      </div>
                    </div>

                    <div className="roam-ticket-stub">
                      <div>
                        <div className="roam-stub-lbl">{tail ? 'CARD TAIL' : g.expiry ? 'EXPIRES' : 'STATUS'}</div>
                        <div className="roam-stub-val num">
                          {tail ? `••${tail}` : g.expiry ? parseISO(g.expiry).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : 'Ready'}
                        </div>
                      </div>
                      <div className="roam-barcode" aria-hidden="true">
                        {BARCODE_BARS.map((w, bi) => <i key={bi} style={{ width: `${w}px` }} />)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Stepper + Expanding Capsule Dots */}
            {list.length > 1 && (
              <div className="roam-stepper">
                <button type="button" className="roam-step-btn" onClick={() => stepDeck(-1)} aria-label="Previous gift card">
                  <IBack width={15} />
                </button>
                <div className="roam-dots" role="tablist" aria-label="Choose gift card">
                  {list.map((g, i) => (
                    <button
                      key={g.id}
                      type="button"
                      className={`roam-dot-pill${i === safeIdx ? ' on' : ''}`}
                      onClick={() => setDeckIdx(i)}
                      aria-label={g.brand}
                      aria-selected={i === safeIdx}
                    />
                  ))}
                </div>
                <button type="button" className="roam-step-btn" onClick={() => stepDeck(1)} aria-label="Next gift card">
                  <IChevron width={15} />
                </button>
              </div>
            )}

            {/* Cobalt Gradient Primary CTA */}
            {focused && (
              <button
                type="button"
                className="roam-cta"
                onClick={() => {
                  if (focused.balance > 0 && !focused.archived) {
                    nav.newSpend({ giftCards: [{ giftCardId: focused.id, amount: 0 }], category: 'Shopping' });
                  } else {
                    setDetail(focused.id);
                  }
                }}
              >
                <span>
                  {focused.balance > 0 && !focused.archived
                    ? `Spend with ${focused.brand}`
                    : `View ${focused.brand} details`}
                </span>
                <span className="roam-cta-ic" aria-hidden="true">
                  <IChevron width={15} />
                </span>
              </button>
            )}
          </section>
        )}

        {/* Neutral Expiry Runway */}
        {active.some((g) => g.expiry) && (
          <div className="card hero gift-hero anim-rise d3" style={{ paddingTop: 4 }}>
            <ExpiryRunway cards={active.filter((g) => g.expiry)} fmt={fmt} onOpen={setDetail} />
          </div>
        )}

        {/* Compact All Vouchers List for quick direct access */}
        {list.length > 1 && (
          <section className="anim-rise d3">
            <div className="section-label">
              <span>All {filter} vouchers</span>
              <span className="muted num" style={{ textTransform: 'none', letterSpacing: 0 }}>{list.length}</span>
            </div>
            <div className="vt-list">
              {list.map((g, i) => (
                <VoucherTicket
                  key={g.id}
                  g={g}
                  fmt={fmt}
                  active={i === safeIdx}
                  onClick={() => {
                    setDeckIdx(i);
                    setDetail(g.id);
                  }}
                />
              ))}
            </div>
          </section>
        )}
      </div>

      {form.open && <GiftForm edit={form.edit} onClose={() => setForm({ open: false })} />}
      {current && <GiftDetail g={current} onClose={() => setDetail(null)} onEdit={() => { setDetail(null); setForm({ open: true, edit: current }); }} />}
    </div>
  );
}

function GiftDetail({ g, onClose, onEdit }: { g: GiftCard; onClose: () => void; onEdit: () => void }) {
  const { data, saveGiftCard, deleteGiftCard } = useStore();
  const nav = useNav();
  const { verify, element } = useVerify();
  const [show, setShow] = useState(false);
  const cur = data.settings.currency;
  const uses = data.transactions.filter((t) => t.giftCards.some((u) => u.giftCardId === g.id));

  const { requestUnlock } = useStore();
  const ready = async () => (await requestUnlock('Unlock to see gift card codes')) && (await verify());
  const reveal = async () => (show ? setShow(false) : (await ready()) && setShow(true));
  const copy = async (k: 'code' | 'pin', label: string) => {
    if (!(await ready())) return;
    await new Promise((r) => setTimeout(r, 60));
    copyText(document.querySelector<HTMLElement>(`[data-secret="${k}"]`)?.dataset.value ?? '', label);
  };
  const Secret = ({ label, value, k }: { label: string; value: string; k: 'code' | 'pin' }) => (
    <div className="cell">
      <span className="grow">
        <div className="st" style={{ marginTop: 0 }}>{label}</div>
        <div className="mono" data-secret={k} data-value={value} style={{ fontSize: 17, marginTop: 2, wordBreak: 'break-all' }}>{show ? value || '—' : '•••• ••••'}</div>
      </span>
      <button className="glass-btn" style={{ width: 36, height: 36, background: 'var(--fill)', color: 'var(--tint)' }} onClick={reveal} aria-label={show ? 'Hide' : 'Show'}>{show ? <IEyeOff width={18} /> : <IEye width={18} />}</button>
      <button className="glass-btn" style={{ width: 36, height: 36, background: 'var(--fill)', color: 'var(--tint)' }} onClick={() => copy(k, `${label} copied`)} aria-label={`Copy ${label}`}><ICopy width={18} /></button>
    </div>
  );

  return (
    <Sheet open onClose={onClose} title={g.brand} actions={<EditBtn onClick={onEdit} />}>
      <div className="stack-lg">
        <GiftPass g={g} currency={cur} hide={false} big />
        <Group header="Redeem">
          <Secret k="code" label="Card number / code" value={g.code} />
          <Secret k="pin" label="PIN" value={g.pin} />
        </Group>
        <Group>
          <NavRow title="Balance" value={<b style={{ color: 'var(--label)' }}>{money(g.balance, cur)}</b>} />
          <NavRow title="Face value" value={money(g.value, cur)} />
          <NavRow title="Used" value={money(Math.max(0, g.value - g.balance), cur)} />
          <NavRow title="Expires" value={g.expiry ? parseISO(g.expiry).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never'} />
        </Group>
        {g.notes && <Group header="Notes"><div className="cell" style={{ whiteSpace: 'pre-wrap' }}>{g.notes}</div></Group>}
        {uses.length > 0 && (
          <Group header="Used in">
            {uses.map((t) => (
              <NavRow key={t.id} title={t.description || t.category} subtitle={prettyDate(t.date)} value={`−${money(t.giftCards.filter((u) => u.giftCardId === g.id).reduce((a, u) => a + u.amount, 0), cur)}`} onClick={() => { onClose(); nav.openReceipt(t); }} />
            ))}
          </Group>
        )}
        <div className="group">
          <button className="cell tint" disabled={g.balance <= 0} style={{ opacity: g.balance > 0 ? 1 : 0.4 }} onClick={() => { onClose(); nav.newSpend({ giftCards: [{ giftCardId: g.id, amount: 0 }], category: 'Shopping' }); }}>Spend with this card</button>
          <button className="cell tint" onClick={async () => { await saveGiftCard({ ...g, archived: !g.archived }); toast(g.archived ? 'Moved back to Active' : 'Moved to Archived', { kind: 'info' }); onClose(); }}>{g.archived ? 'Unarchive' : 'Archive'}</button>
        </div>
        <DeleteRow label="Delete gift card" onConfirm={async () => { await deleteGiftCard(g.id); toast('Gift card deleted', { kind: 'info' }); onClose(); }} />
      </div>
      {element}
    </Sheet>
  );
}

function GiftForm({ edit, onClose }: { edit?: GiftCard; onClose: () => void }) {
  const { saveGiftCard, data, vault, requestUnlock } = useStore();
  const known = GIFT_BRANDS.some((b) => b.name === edit?.brand);
  const [brand, setBrand] = useState(edit ? (known ? edit.brand : 'Other') : 'Amazon');
  const [custom, setCustom] = useState(edit && !known ? edit.brand : '');
  const [code, setCode] = useState(edit?.code ?? '');
  const [pin, setPin] = useState(edit?.pin ?? '');
  const [value, setValue] = useState(edit ? String(edit.value) : '');
  const [balance, setBalance] = useState(edit ? String(edit.balance) : '');
  const [expiry, setExpiry] = useState(edit?.expiry ?? '');
  const [notes, setNotes] = useState(edit?.notes ?? '');
  const [err, setErr] = useState('');
  const name = brand === 'Other' ? custom.trim() : brand;
  useEffect(() => {
    if (vault !== 'unlocked' || !edit) return;
    const cur = data.giftCards.find((x) => x.id === edit.id);
    if (cur) { setCode((c) => c || cur.code); setPin((p) => p || cur.pin); }
  }, [vault, edit, data.giftCards]);
  const clean = (s: string) => s.replace(/[^\d.]/g, '');

  const save = async () => {
    const v = Number(value) || 0;
    const b = balance === '' ? v : Number(balance) || 0;
    if (!name) return setErr('Enter the brand name.');
    if (!(v > 0)) return setErr('Enter the gift card value.');
    if ((code.trim() || pin.trim()) && !(await requestUnlock('Unlock to save the code securely'))) return;
    await saveGiftCard({ id: edit?.id, brand: name, code: code.trim(), pin: pin.trim(), value: round2(v), balance: round2(b), expiry, notes: notes.trim(), archived: edit?.archived ?? false });
    toast(edit ? 'Gift card updated' : 'Gift card added');
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={edit ? 'Edit Gift Card' : 'New Gift Card'} actions={<SaveBtn onClick={save} />} footer={<button className="btn primary" onClick={save}>{edit ? 'Save Changes' : 'Add Gift Card'}</button>}>
      <div className="stack-lg">
        <Group>
          <FieldRow icon={<ITag />} tile="#ff2d55" label="Brand">
            <select value={brand} onChange={(e) => setBrand(e.target.value)}>
              {GIFT_BRANDS.map((b) => <option key={b.name}>{b.name}</option>)}
            </select>
          </FieldRow>
          {brand === 'Other' && <FieldRow icon={<IEdit />} tile="#ff2d55" label="Brand name"><input placeholder="Required" value={custom} onChange={(e) => setCustom(e.target.value)} /></FieldRow>}
          {name && <LogoPicker name={name} label="Logo" />}
        </Group>
        <Group footer="Codes and PINs are kept in your PIN-protected vault.">
          {edit && vault !== 'unlocked' && <button className="cell tint" onClick={() => requestUnlock('Unlock to view or change the code')}><ILock width={17} /> Unlock to edit code & PIN</button>}
          <FieldRow icon={<IHash />} tile="#5856d6" label="Card / code"><input className="mono" autoComplete="off" spellCheck={false} placeholder="Required" value={code} onChange={(e) => setCode(e.target.value)} /></FieldRow>
          <FieldRow icon={<ILock />} tile="#8e8e93" label="PIN"><input className="mono" autoComplete="off" spellCheck={false} placeholder="Optional" value={pin} onChange={(e) => setPin(e.target.value)} /></FieldRow>
        </Group>
        <Group footer={edit ? 'Balance updates automatically when you log spends with this card.' : undefined}>
          <FieldRow icon={<IWallet />} tile="#34c759" label={`Value (${data.settings.currency})`}><input inputMode="decimal" placeholder="0" value={value} onChange={(e) => setValue(clean(e.target.value))} /></FieldRow>
          <FieldRow icon={<IPie />} tile="#30b0c7" label="Balance"><input inputMode="decimal" placeholder={value || 'Same as value'} value={balance} onChange={(e) => setBalance(clean(e.target.value))} /></FieldRow>
          <FieldRow icon={<ICalendar />} tile="#ff3b30" label="Expires"><input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></FieldRow>
        </Group>
        <Group>
          <FieldRow icon={<IEdit />} tile="#5856d6" label="Notes"><input placeholder="Where it came from, terms…" value={notes} onChange={(e) => setNotes(e.target.value)} /></FieldRow>
        </Group>
        {err && <div className="group-f bad" style={{ marginTop: -10 }}>{err}</div>}
      </div>
    </Sheet>
  );
}
