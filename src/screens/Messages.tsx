import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../lib/store';
import type { PaymentType, SmsRule } from '../lib/types';
import { CATEGORIES } from '../lib/categories';
import { money, prettyDate, uid } from '../lib/format';
import { isDuplicateTxn, parseSms, seedRules, splitMessages, toDraft, type Draft } from '../lib/sms';
import { CatIcon } from '../components/CatIcon';
import { RingCheck, prefersReducedMotion } from '../components/Motion';
import { CBtn, DeleteRow, FieldRow, Group, NavRow, SaveBtn, Segmented, Sheet, Toggle, copyText, toast } from '../components/ui';
import { ICheck, IClipboard, IClose, IPlus, IRule, IWand } from '../components/Icons';
import { PAYMENT_LABELS, paymentLabel } from '../components/TxnRow';

/** Import spends from pasted bank SMS (or one handed over by an iOS Shortcut). */
export function MessagesSheet({ initialText, onClose }: { initialText?: string; onClose: () => void }) {
  const { data, saveTransactions, saveRules, updateSettings } = useStore();
  const [text, setText] = useState(initialText ?? '');
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [cats, setCats] = useState<Record<string, string>>({});
  const [reviewMode, setReviewMode] = useState<'deck' | 'list'>('deck');
  const [deckIdx, setDeckIdx] = useState(0);
  const [deckDx, setDeckDx] = useState(0);
  const [deckFlying, setDeckFlying] = useState<null | 'left' | 'right'>(null);
  const [deckCheck, setDeckCheck] = useState(false);
  const deckDragRef = useRef<{ id: number; startX: number; startT: number; active: boolean } | null>(null);
  const [panel, setPanel] = useState<null | 'rules' | 'auto'>(null);
  const fmt = (n: number) => money(n, data.settings.currency);

  // Give new users a useful starting set of rules (editable).
  useEffect(() => {
    if (!data.settings.rulesSeeded && (data.rules ?? []).length === 0) {
      saveRules(seedRules());
      updateSettings({ rulesSeeded: true });
    }
  }, [data.settings.rulesSeeded, data.rules, saveRules, updateSettings]);

  const drafts = useMemo<Draft[]>(() => {
    const seen = new Set(data.smsSeen ?? []);
    return splitMessages(text)
      .map(parseSms)
      .filter((p): p is NonNullable<typeof p> => !!p)
      .map((p) => {
        const d = toDraft(p, data.rules ?? [], data.cards);
        return { ...d, _dupe: seen.has(p.hash) || isDuplicateTxn(d, data.transactions, data.cards) };
      });
  }, [text, data.rules, data.cards, data.smsSeen, data.transactions]);
  const unparsed = text.trim() && drafts.length === 0;

  const isOn = (d: Draft) => off[d._hash] === undefined ? d._parsed.kind === 'debit' && !d._ignored && !d._dupe : !off[d._hash];
  const chosen = drafts.filter(isOn);

  const decideDeck = (keep: boolean) => {
    const cur = drafts[deckIdx];
    if (!cur || deckFlying || deckCheck) return;
    setOff((o) => ({ ...o, [cur._hash]: !keep }));
    const advance = () => {
      setDeckDx(0);
      setDeckFlying(null);
      setDeckCheck(false);
      setDeckIdx((i) => i + 1);
    };
    if (prefersReducedMotion()) {
      advance();
      return;
    }
    setDeckFlying(keep ? 'right' : 'left');
    window.setTimeout(() => {
      if (keep) {
        setDeckCheck(true);
        window.setTimeout(advance, 560);
      } else {
        advance();
      }
    }, 240);
  };

  const onDeckDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (deckFlying || deckCheck || e.button !== 0) return;
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'SELECT' || tag === 'OPTION' || tag === 'BUTTON') return;
    deckDragRef.current = { id: e.pointerId, startX: e.clientX, startT: performance.now(), active: true };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  };
  const onDeckMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = deckDragRef.current;
    if (!d || !d.active || d.id !== e.pointerId) return;
    setDeckDx(Math.max(-220, Math.min(220, e.clientX - d.startX)));
  };
  const onDeckUp = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const d = deckDragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const vel = dx / Math.max(1, performance.now() - d.startT);
    deckDragRef.current = null;
    if (cancelled) { setDeckDx(0); return; }
    if (dx >= 72 || vel >= 0.45) decideDeck(true);
    else if (dx <= -72 || vel <= -0.45) decideDeck(false);
    else setDeckDx(0);
  };

  const paste = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (!t.trim()) return toast('Nothing to paste', { kind: 'info', detail: 'Copy a bank SMS first.' });
      setText((cur) => (cur.trim() ? `${cur.trim()}\n\n${t.trim()}` : t.trim()));
    } catch {
      toast('Paste wasn’t allowed', { kind: 'info', detail: 'Long-press the box and choose Paste instead.' });
    }
  };

  const add = async () => {
    const items = chosen.map(({ _hash, _parsed, _ignored, _dupe, ...t }) => ({ ...t, category: cats[_hash] ?? t.category }));
    await saveTransactions(items, chosen.map((d) => d._hash));
    toast(`${items.length} spend${items.length === 1 ? '' : 's'} added`, { detail: 'From your bank messages.' });
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title="From Messages" actions={<SaveBtn label={`Add ${chosen.length}`} onClick={() => chosen.length && add()} />}>
      <div className="stack-lg">
        <Group footer="Paste one or more bank / UPI / card alerts. Nothing leaves your device.">
          <div className="cell" style={{ alignItems: 'flex-start' }}>
            <textarea style={{ minHeight: 84 }} placeholder="e.g. Rs.250 debited from A/c XX1234 to VPA swiggy@icici…" value={text} onChange={(e) => { setText(e.target.value); setOff({}); setDeckIdx(0); setDeckDx(0); setDeckFlying(null); setDeckCheck(false); }} aria-label="Bank messages" />
          </div>
          <button className="cell tint" onClick={paste}><IClipboard width={18} /> Paste from clipboard</button>
        </Group>

        {unparsed && <div className="group-f bad" style={{ marginTop: -12 }}>Couldn’t find a transaction amount in that text.</div>}

        {drafts.length > 0 && (
          <div className="stack">
            <div className="row between" style={{ padding: '0 2px' }}>
              <span className="label-xs">Found {drafts.length} · {chosen.length} selected</span>
              <Segmented
                value={reviewMode}
                onChange={setReviewMode}
                options={[{ value: 'deck', label: 'Deck' }, { value: 'list', label: 'List' }]}
              />
            </div>

            {reviewMode === 'deck' ? (
              <div className="sms-deck-wrap">
                {deckCheck ? (
                  <div className="sms-deck-card sms-deck-confirm">
                    <RingCheck label="Kept for import" />
                  </div>
                ) : deckIdx >= drafts.length ? (
                  <div className="sms-deck-card sms-deck-done">
                    <RingCheck label={`${chosen.length} ready to add`} />
                    <div className="row" style={{ gap: 8, marginTop: 12 }}>
                      <button type="button" className="btn secondary" onClick={() => setDeckIdx(0)}>Review again</button>
                      {chosen.length > 0 && <button type="button" className="btn primary" onClick={add}>Add {chosen.length}</button>}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="sms-deck-stage">
                      {drafts.slice(deckIdx, deckIdx + 3).reverse().map((d, revIdx, arr) => {
                        const pos = arr.length - 1 - revIdx; // 0 = top
                        const isTop = pos === 0;
                        const cat = cats[d._hash] ?? d.category;
                        const note = d._parsed.kind === 'credit' ? 'Money received' : d._dupe ? 'Already imported' : d._ignored ? 'Ignored by rule' : null;
                        const flyX = deckFlying === 'right' ? 380 : deckFlying === 'left' ? -380 : deckDx;
                        const rot = isTop ? (deckFlying ? flyX * 0.04 : deckDx * 0.045) : pos === 1 ? -2.4 : 2.6;
                        const scale = isTop ? 1 : 1 - pos * 0.045;
                        const ty = isTop ? 0 : pos * 9;
                        const keepOpacity = isTop ? Math.max(0, Math.min(1, (deckDx - 20) / 60)) : 0;
                        const skipOpacity = isTop ? Math.max(0, Math.min(1, (-deckDx - 20) / 60)) : 0;
                        return (
                          <div
                            key={d._hash}
                            className={`sms-deck-card ${isTop ? 'top' : ''} ${deckFlying && isTop ? 'fly' : ''}`}
                            tabIndex={isTop ? 0 : -1}
                            role={isTop ? 'region' : undefined}
                            aria-label={isTop ? `Message ${deckIdx + 1} of ${drafts.length}: ${d.description}, ${fmt(d.amount)}` : undefined}
                            style={{
                              zIndex: 10 - pos,
                              transform: isTop
                                ? `translateX(${flyX}px) rotate(${rot}deg)`
                                : `translateY(${ty}px) scale(${scale}) rotate(${rot}deg)`,
                              opacity: isTop ? (deckFlying ? 0 : 1) : 0.85 - pos * 0.2,
                              transition: isTop && deckDragRef.current ? 'none' : undefined,
                            }}
                            onPointerDown={isTop ? onDeckDown : undefined}
                            onPointerMove={isTop ? onDeckMove : undefined}
                            onPointerUp={isTop ? (e) => onDeckUp(e, false) : undefined}
                            onPointerCancel={isTop ? (e) => onDeckUp(e, true) : undefined}
                            onKeyDown={isTop ? (e) => {
                              if (e.key === 'ArrowRight') { e.preventDefault(); decideDeck(true); }
                              if (e.key === 'ArrowLeft') { e.preventDefault(); decideDeck(false); }
                            } : undefined}
                          >
                            {isTop && <span className="sms-stamp add" style={{ opacity: keepOpacity }}>ADD</span>}
                            {isTop && <span className="sms-stamp skip" style={{ opacity: skipOpacity }}>SKIP</span>}
                            <div className="sms-card-head">
                              <CatIcon name={cat} size={42} round />
                              <div className="sms-card-amt num">{d._parsed.kind === 'debit' ? '−' : '+'}{fmt(d.amount)}</div>
                            </div>
                            <div className="sms-card-title ellipsis">{d.description}</div>
                            <div className="sms-card-sub">
                              {prettyDate(d.date)} · {paymentLabel({ ...d, id: '', createdAt: 0, updatedAt: 0 }, data.cards)}
                            </div>
                            {note ? (
                              <span className="sms-card-note">{note}</span>
                            ) : (
                              <select
                                className="sms-card-cat"
                                value={cat}
                                onChange={(e) => setCats((c) => ({ ...c, [d._hash]: e.target.value }))}
                                aria-label="Category"
                              >
                                {CATEGORIES.map((c) => <option key={c.name}>{c.name}</option>)}
                              </select>
                            )}
                            {isTop && <div className="sms-card-idx num">{deckIdx + 1} / {drafts.length}</div>}
                          </div>
                        );
                      })}
                    </div>

                    <div className="sms-deck-actions">
                      <button type="button" className="sms-act skip" onClick={() => decideDeck(false)} aria-label="Skip message">
                        <IClose width={18} strokeWidth={2.5} />
                        <span>Skip</span>
                      </button>
                      <button type="button" className="sms-act add" onClick={() => decideDeck(true)} aria-label="Keep message">
                        <ICheck width={18} strokeWidth={2.6} />
                        <span>Add</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <Group>
                {drafts.map((d) => {
                  const on = isOn(d);
                  const cat = cats[d._hash] ?? d.category;
                  const note = d._parsed.kind === 'credit' ? 'Money received — not a spend' : d._dupe ? 'Already imported' : d._ignored ? 'Ignored by a rule' : null;
                  return (
                    <div key={d._hash} className="cell" style={{ ['--inset' as string]: '68px', opacity: on ? 1 : 0.55 }}>
                      <CatIcon name={cat} size={40} round />
                      <span className="grow">
                        <div className="t ellipsis" style={{ fontWeight: 500 }}>{d.description}</div>
                        <div className="st ellipsis">{prettyDate(d.date)} · {paymentLabel({ ...d, id: '', createdAt: 0, updatedAt: 0 }, data.cards)}</div>
                        {note ? <div className="tiny warn" style={{ marginTop: 2 }}>{note}</div> : (
                          <select value={cat} onChange={(e) => setCats((c) => ({ ...c, [d._hash]: e.target.value }))} style={{ textAlign: 'left', textAlignLast: 'left', color: 'var(--tint)', fontSize: 13, padding: 0, background: 'none', marginTop: 2, flex: 'none', display: 'block' }} aria-label="Category">
                            {CATEGORIES.map((c) => <option key={c.name}>{c.name}</option>)}
                          </select>
                        )}
                      </span>
                      <span className="amt-col"><div className={`a ${d._parsed.kind === 'debit' ? 'neg' : 'pos'}`}>{d._parsed.kind === 'debit' ? '−' : '+'}{fmt(d.amount)}</div></span>
                      <Toggle on={on} onChange={(v) => setOff((o) => ({ ...o, [d._hash]: !v }))} label="Include" />
                    </div>
                  );
                })}
              </Group>
            )}
          </div>
        )}

        {chosen.length > 0 && <button className="btn primary block" onClick={add}>Add {chosen.length} spend{chosen.length === 1 ? '' : 's'}</button>}

        <Group>
          <NavRow icon={<IRule />} iconBg="var(--indigo)" title="Rules" subtitle={`${(data.rules ?? []).length} rules · name, category & card`} onClick={() => setPanel('rules')} />
          <NavRow icon={<IWand />} iconBg="var(--orange)" title="Automate with Shortcuts" subtitle="Capture bank SMS as they arrive" onClick={() => setPanel('auto')} />
        </Group>
      </div>
      {panel === 'rules' && <RulesSheet onClose={() => setPanel(null)} />}
      {panel === 'auto' && <AutomationGuide onClose={() => setPanel(null)} />}
    </Sheet>
  );
}

export function RulesSheet({ onClose }: { onClose: () => void }) {
  const { data, saveRules } = useStore();
  const rules = data.rules ?? [];
  const [edit, setEdit] = useState<SmsRule | null>(null);
  return (
    <Sheet open onClose={onClose} title="Rules" actions={<CBtn icon={<IPlus />} label="Add rule" variant="tinted" onClick={() => setEdit({ id: uid(), match: '' })} />}>
      <div className="stack-lg">
        <Group footer="When a message contains the keyword, the spend gets that name, category and payment method. The first matching rule wins. Cards are matched automatically by their last 4 digits.">
          {rules.length === 0 && <div className="cell st">No rules yet.</div>}
          {rules.map((r) => (
            <button key={r.id} className="cell" style={{ ['--inset' as string]: '60px' }} onClick={() => setEdit(r)}>
              <CatIcon name={r.ignore ? 'Other' : r.category ?? 'Other'} size={32} />
              <span className="grow">
                <div className="t ellipsis">“{r.match}”</div>
                <div className="st ellipsis">{r.ignore ? 'Ignore these messages' : [r.name, r.category, r.paymentType && PAYMENT_LABELS[r.paymentType]].filter(Boolean).join(' · ') || 'No changes'}</div>
              </span>
            </button>
          ))}
        </Group>
      </div>
      {edit && (
        <RuleEditor
          rule={edit}
          onClose={() => setEdit(null)}
          onSave={async (r) => { await saveRules(rules.some((x) => x.id === r.id) ? rules.map((x) => (x.id === r.id ? r : x)) : [r, ...rules]); setEdit(null); }}
          onDelete={async () => { await saveRules(rules.filter((x) => x.id !== edit.id)); setEdit(null); }}
        />
      )}
    </Sheet>
  );
}

function RuleEditor({ rule, onClose, onSave, onDelete }: { rule: SmsRule; onClose: () => void; onSave: (r: SmsRule) => void; onDelete: () => void }) {
  const { data } = useStore();
  const [r, setR] = useState(rule);
  const set = (p: Partial<SmsRule>) => setR((x) => ({ ...x, ...p }));
  return (
    <Sheet open onClose={onClose} title="Rule" actions={<SaveBtn onClick={() => r.match.trim() ? onSave({ ...r, match: r.match.trim() }) : toast('Add a keyword first', { kind: 'warn' })} />}>
      <div className="stack-lg">
        <Group footer="Matches anywhere in the message, merchant, or UPI ID. Not case-sensitive. Separate multiple keywords with commas.">
          <FieldRow label="If message has"><input placeholder="e.g. swiggy, instamart" value={r.match} onChange={(e) => set({ match: e.target.value })} autoFocus={!rule.match} /></FieldRow>
        </Group>
        <Group>
          <div className="cell"><span className="grow">Ignore these messages</span><Toggle on={!!r.ignore} onChange={(v) => set({ ignore: v })} label="Ignore" /></div>
        </Group>
        {!r.ignore && (
          <Group header="Then set">
            <FieldRow label="Name"><input placeholder="Keep detected" value={r.name ?? ''} onChange={(e) => set({ name: e.target.value || undefined })} /></FieldRow>
            <FieldRow label="Category">
              <select value={r.category ?? ''} onChange={(e) => set({ category: e.target.value || undefined })}>
                <option value="">Keep detected</option>
                {CATEGORIES.map((c) => <option key={c.name}>{c.name}</option>)}
              </select>
            </FieldRow>
            <FieldRow label="Paid with">
              <select value={r.paymentType ?? ''} onChange={(e) => set({ paymentType: (e.target.value || undefined) as PaymentType | undefined, cardId: e.target.value === 'card' ? r.cardId : undefined })}>
                <option value="">Keep detected</option>
                {Object.entries(PAYMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </FieldRow>
            {r.paymentType === 'card' && (
              <FieldRow label="Card">
                <select value={r.cardId ?? ''} onChange={(e) => set({ cardId: e.target.value || undefined })}>
                  <option value="">Match by last 4</option>
                  {data.cards.map((c) => <option key={c.id} value={c.id}>{c.name || c.bank} ••{c.last4}</option>)}
                </select>
              </FieldRow>
            )}
          </Group>
        )}
        <DeleteRow label="Delete rule" onConfirm={onDelete} />
      </div>
    </Sheet>
  );
}

function AutomationGuide({ onClose }: { onClose: () => void }) {
  const url = `${location.origin}${location.pathname}#sms=`;
  const autoUrl = `${location.origin}${location.pathname}#sms-auto=`;
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  const [mode, setMode] = useState<'app' | 'safari'>(standalone ? 'app' : 'safari');
  const Step = ({ n, children }: { n: number; children: React.ReactNode }) => (
    <div className="cell" style={{ alignItems: 'flex-start' }}>
      <span className="cbtn tinted" style={{ width: 28, height: 28, fontSize: 14, fontWeight: 700 }}>{n}</span>
      <span className="grow small" style={{ lineHeight: 1.45 }}>{children}</span>
    </div>
  );
  return (
    <Sheet open onClose={onClose} title="Automate">
      <div className="stack-lg">
        <div className="group-f" style={{ margin: '0 4px', fontSize: 15, color: 'var(--label)' }}>
          iPhone automations can’t be shared, so you set this up once in the <b>Shortcuts</b> app. It runs entirely on your phone.
        </div>
        <div className="seg full" role="tablist">
          <button className={mode === 'app' ? 'on' : ''} onClick={() => setMode('app')}>Home Screen app</button>
          <button className={mode === 'safari' ? 'on' : ''} onClick={() => setMode('safari')}>Safari</button>
        </div>
        {mode === 'app' ? (
          <Group header="1 · Make the shortcut" footer="The Home Screen app keeps its own data, so the shortcut hands over the SMS via the clipboard (cleared after 10 minutes).">
            <Step n={1}>Shortcuts → <b>+</b> → name it <b>Copy SMS for Fiscus</b>.</Step>
            <Step n={2}>Add <b>Copy to Clipboard</b> with <b>Shortcut Input</b>. Tap ▸ → <b>Local Only</b> on, <b>Expire</b> in 10 minutes.</Step>
            <Step n={3}>Add <b>Show Notification</b>: “Bank SMS copied — open Fiscus and tap 💬”.</Step>
          </Group>
        ) : (
          <Group header="1 · Make the shortcut" footer="The message goes after # in the link, which browsers never send to a server.">
            <Step n={1}>Shortcuts → <b>+</b> → name it <b>Log to Fiscus</b>.</Step>
            <Step n={2}>Add <b>URL Encode</b> with <b>Shortcut Input</b>.</Step>
            <Step n={3}>Add <b>Open URLs</b>: paste the link below, then insert <b>URL Encoded Text</b> after it.</Step>
            <div className="cell mono" style={{ fontSize: 13, wordBreak: 'break-all' }}>{url}</div>
            <button className="cell tint" onClick={() => copyText(url, 'Link copied')}>Copy review link</button>
            <div className="cell mono" style={{ fontSize: 13, wordBreak: 'break-all' }}>{autoUrl}</div>
            <button className="cell tint" onClick={() => copyText(autoUrl, 'Auto-add link copied')}>Copy one-tap auto-add link</button>
          </Group>
        )}
        <Group header="2 · Make the automation" footer="Fiscus always asks before saving. Your SMS Rules fill in names, categories and cards.">
          <Step n={1}>Shortcuts → <b>Automation</b> → <b>+</b> → <b>Message</b>.</Step>
          <Step n={2}><b>Message Contains</b>: <b>debited</b> → <b>Run Immediately</b>.</Step>
          <Step n={3}>Add <b>Run Shortcut</b> → pick your shortcut → set its input to <b>Shortcut Input</b>.</Step>
          <Step n={4}>Repeat for <b>spent</b> (and <b>sent Rs</b> if your bank uses it).</Step>
        </Group>
        <div className="group-f center">Have a Mac? Ready-made shortcut files are in the project’s <b>docs/shortcuts</b> folder.</div>
      </div>
    </Sheet>
  );
}
