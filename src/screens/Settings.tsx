import { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/store';
import * as V from '../lib/vault';
import { platformAuthenticatorAvailable } from '../lib/webauthn';
import { todayISO } from '../lib/format';
import type { Settings } from '../lib/types';
import { FieldRow, Group, NavRow, Segmented, Sheet, Toggle, bioName, toast } from '../components/ui';
import { isAndroid, smsPermission } from '../lib/native';
import { paymentLabel } from '../components/TxnRow';
import { IDownload, IFace, IKey, ILock, IMessage, IRule, ITimer, ITrash, IUpload, IWallet } from '../components/Icons';
import { PinPad } from './Lock';
import { RulesSheet } from './Messages';
import { useNav } from '../lib/nav';

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY'];
const LOCKS = [1, 2, 5, 15, 30, 0];

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Panel = null | 'bio' | 'passcode' | 'export' | 'import' | 'wipe' | 'csv' | 'rules';

export function SettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const store = useStore();
  const { data, updateSettings, biometricEnabled, lock, vault, requestUnlock } = store;
  const { openMessages } = useNav();
  const s = data.settings;
  const [panel, setPanel] = useState<Panel>(null);
  const [bioAvail, setBioAvail] = useState<boolean | null>(null);

  useEffect(() => {
    platformAuthenticatorAvailable().then(setBioAvail);
  }, []);

  const set = (patch: Partial<Settings>) => updateSettings(patch);

  return (
    <Sheet open={open} onClose={onClose} title="Settings">
      <div className="stack-lg set-revamp">
        {/* Modern Profile & Encryption Hero */}
        <div className="set-hero anim-rise">
          <div className="set-hero-top">
            <svg className="set-brand-svg" viewBox="0 0 1024 1024" width="46" height="46" aria-hidden="true">
              <defs>
                <linearGradient id="st-c1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ff7a59" /><stop offset="1" stopColor="#ff4d6d" /></linearGradient>
                <linearGradient id="st-c2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ffa24c" /><stop offset="1" stopColor="#ff7a59" /></linearGradient>
                <linearGradient id="st-c3" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ffc94a" /><stop offset="1" stopColor="#ffa24c" /></linearGradient>
              </defs>
              <rect width="1024" height="1024" rx="240" fill="#fff4ea" />
              <rect x="270" y="250" width="490" height="150" rx="75" fill="url(#st-c1)" />
              <rect x="270" y="440" width="380" height="150" rx="75" fill="url(#st-c2)" />
              <rect x="270" y="630" width="170" height="150" rx="75" fill="url(#st-c3)" />
            </svg>
            <div className="set-hero-info">
              <div className="set-hero-title">{s.displayName ? s.displayName : 'Fiscus'}</div>
              <span className="set-enc-pill">
                <ILock width={11} height={11} strokeWidth={2.4} />
                Encrypted on device · AES-256
              </span>
            </div>
          </div>
          <div className="set-stats num">
            <div><b>{data.transactions.length}</b><span>Spends</span></div>
            <i aria-hidden="true" />
            <div><b>{data.cards.length}</b><span>Cards</span></div>
            <i aria-hidden="true" />
            <div><b>{data.giftCards.length}</b><span>Gift cards</span></div>
          </div>
        </div>

        <Group header="Preferences">
          <FieldRow label="Your name"><input placeholder="For the greeting" value={s.displayName} onChange={(e) => set({ displayName: e.target.value.slice(0, 30) })} /></FieldRow>
          <FieldRow label="Currency">
            <select value={s.currency} onChange={(e) => set({ currency: e.target.value })}>
              {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </FieldRow>
          <div className="cell" style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
            <span className="t">Appearance</span>
            <Segmented
              full
              value={s.theme}
              options={[{ value: 'system', label: 'Auto' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]}
              onChange={(v) => set({ theme: v })}
            />
          </div>
          <div className="cell"><span className="grow">Hide amounts</span><Toggle label="Hide amounts" on={s.hideAmounts} onChange={(v) => set({ hideAmounts: v })} /></div>
        </Group>

        <Group header="Optional PIN lock" footer={vault === 'none' ? 'All cards, gift cards, and spends are already AES-256-GCM encrypted on this device without needing a lock.' : bioAvail === false && !biometricEnabled ? `${bioName()} isn’t available in this browser.` : 'Cards and gift cards open smoothly without a prompt while staying encrypted on this device.'}>
          {vault === 'none' ? (
            <NavRow icon={<IKey />} iconBg="#fff3e0" title="Set up optional PIN" onClick={() => requestUnlock('Create an optional PIN for backups')} />
          ) : (
            <>
              <NavRow icon={<IFace />} iconBg="#e5f8f2" title={bioName()} right={<Toggle label={bioName()} on={biometricEnabled} onChange={async (on) => {
                if (on) setPanel('bio');
                else { await V.disableBiometric(); await store.refreshMeta(); toast(`${bioName()} turned off`, { kind: 'info' }); }
              }} />} />
              <NavRow icon={<ITimer />} iconBg="#efeaff" title="Auto-lock after" right={
                <select style={{ flex: 'none', width: 'auto' }} value={s.autoLockMinutes} onChange={(e) => set({ autoLockMinutes: Number(e.target.value) })} aria-label="Auto-lock after">
                  {LOCKS.map((m) => <option key={m} value={m}>{m ? `${m} min` : 'Never'}</option>)}
                </select>} />
              <NavRow icon={<IKey />} iconBg="#fff3e0" title="Change PIN" onClick={() => setPanel('passcode')} />
              {vault === 'unlocked' && <NavRow icon={<ILock />} iconBg="#eef0f4" title="Lock vault now" onClick={() => { lock(); toast('Vault locked', { kind: 'info' }); }} />}
            </>
          )}
        </Group>

        {isAndroid && (
          <Group
            header="Bank SMS"
            footer={(data.settings.smsImport ?? 'off') === 'auto'
              ? 'New bank debit messages become spends automatically when you open Fiscus, categorised by your SMS Rules. You can undo each import.'
              : (data.settings.smsImport ?? 'off') === 'review'
                ? 'Fiscus shows new bank debit messages for a quick check before adding them.'
                : 'Let Fiscus read bank and card alerts on this phone. Messages are read on the device and never uploaded.'}
          >
            <div className="cell">
              <Segmented
                full
                value={data.settings.smsImport ?? 'off'}
                options={[{ value: 'off', label: 'Off' }, { value: 'review', label: 'Review' }, { value: 'auto', label: 'Auto-add' }]}
                onChange={async (v) => {
                  if (v !== 'off' && !(await smsPermission(true))) {
                    toast('SMS access is off', { kind: 'warn', detail: 'Allow SMS for Fiscus in Android Settings → Apps → Fiscus → Permissions.' });
                    return;
                  }
                  set({ smsImport: v });
                  if (v !== 'off') toast(v === 'auto' ? 'Auto-add is on' : 'Review is on', { detail: 'Checking the last 7 days of bank messages next time Fiscus opens.' });
                }}
              />
            </div>
          </Group>
        )}

        <Group header="Messages">
          <NavRow icon={<IMessage />} iconBg="#e6f6ff" title="Import from Bank SMS" onClick={() => { onClose(); openMessages(); }} />
          <NavRow icon={<IRule />} iconBg="#efeaff" title="SMS Rules" value={`${(data.rules ?? []).length}`} onClick={() => setPanel('rules')} />
        </Group>

        <Group header="Data & backup" footer="Backups are encrypted with a password you choose and can be restored on any device.">
          <NavRow icon={<IDownload />} iconBg="#e8efff" title="Export Encrypted Backup" onClick={async () => { if (vault === 'none' || (await requestUnlock('Unlock to include legacy items in the backup'))) setPanel('export'); }} />
          <NavRow icon={<IUpload />} iconBg="#e6f6ff" title="Restore from Backup" onClick={async () => { if (await requestUnlock('Restoring needs your PIN (or a new one)')) setPanel('import'); }} />
          <NavRow icon={<IWallet />} iconBg="#e5f8f2" title="Export Spends (CSV)" onClick={() => setPanel('csv')} />
        </Group>

        <div className="group"><button className="cell danger" style={{ justifyContent: 'center', fontWeight: 700 }} onClick={() => setPanel('wipe')}>Erase All Data</button></div>

        <div className="group-f center" style={{ lineHeight: 1.55 }}>
          No accounts, no servers, no tracking.<br />
          Fiscus 3.0 · Stored locally on this device
        </div>
      </div>

      {panel === 'bio' && <BioPanel onClose={() => setPanel(null)} />}
      {panel === 'passcode' && <PasscodePanel onClose={() => setPanel(null)} />}
      {panel === 'export' && <ExportPanel onClose={() => setPanel(null)} />}
      {panel === 'import' && <ImportPanel onClose={() => setPanel(null)} />}
      {panel === 'csv' && <CsvPanel onClose={() => setPanel(null)} />}
      {panel === 'wipe' && <WipePanel onClose={() => setPanel(null)} />}
      {panel === 'rules' && <RulesSheet onClose={() => setPanel(null)} />}
    </Sheet>
  );
}

function BioPanel({ onClose }: { onClose: () => void }) {
  const { refreshMeta } = useStore();
  return (
    <Sheet open onClose={onClose} title="">
      <PinPad title="Enter your PIN" subtitle={`Then approve the ${bioName()} prompt`} onComplete={async (pin) => {
        if (!(await V.verifyPasscode(pin))) return 'Wrong PIN — try again';
        try {
          await V.enableBiometric(pin);
          await refreshMeta();
          toast(`${bioName()} turned on`, { detail: 'Use it to open your cards.' });
        } catch (e) {
          const m = e instanceof Error ? e.message : String(e);
          if (m === 'PRF_UNSUPPORTED') toast(`${bioName()} isn’t available here`, { kind: 'info', detail: 'This browser can’t use it to protect data. Your PIN still works.' });
          else if (/NotAllowed|cancel|abort/i.test(m) || (e instanceof Error && e.name === 'NotAllowedError')) toast(`${bioName()} not turned on`, { kind: 'info', detail: 'You can try again anytime.' });
          else toast(`Couldn’t turn on ${bioName()}`, { kind: 'error', detail: 'Please try again.' });
        }
        onClose();
        return null;
      }} />
    </Sheet>
  );
}

function PasscodePanel({ onClose }: { onClose: () => void }) {
  const { refreshMeta } = useStore();
  const [stage, setStage] = useState<'cur' | 'new' | 'confirm'>('cur');
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  return (
    <Sheet open onClose={onClose} title="">
      {stage === 'cur' && <PinPad key="c" title="Current PIN" onComplete={async (p) => { if (!(await V.verifyPasscode(p))) return 'Incorrect PIN'; setCur(p); setStage('new'); return null; }} />}
      {stage === 'new' && <PinPad key="n" title="New PIN" onComplete={async (p) => { setNext(p); setStage('confirm'); return null; }} />}
      {stage === 'confirm' && <PinPad key="f" title="Confirm new PIN" onComplete={async (p) => {
        if (p !== next) { setStage('new'); return 'PINs didn’t match'; }
        await V.changePasscode(cur, p, 'pin');
        await refreshMeta();
        toast('PIN changed');
        onClose();
        return null;
      }} />}
    </Sheet>
  );
}

function ExportPanel({ onClose }: { onClose: () => void }) {
  const { data } = useStore();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <Sheet open onClose={onClose} title="Encrypted backup">
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault();
        if (pw.length < 8) return setErr('Use at least 8 characters.');
        if (pw !== pw2) return setErr('Passwords don’t match.');
        setBusy(true);
        const blob = await V.exportBackup(data, pw);
        download(blob, `fiscus-backup-${todayISO()}.fiscus`);
        setBusy(false);
        toast('Backup saved', { detail: 'Keep the file and its password somewhere safe.' });
        onClose();
      }}>
        <p className="small muted" style={{ margin: 0 }}>Choose a backup password. The file is AES-256 encrypted and can be restored on any device with this password.</p>
        <input className="input" type="password" placeholder="Backup password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
        <input className="input" type="password" placeholder="Confirm password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
        {err && <div className="err">{err}</div>}
        <button className="btn primary block" disabled={busy}><IDownload /> {busy ? 'Encrypting…' : 'Download backup'}</button>
      </form>
    </Sheet>
  );
}

function ImportPanel({ onClose }: { onClose: () => void }) {
  const { replaceAll } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [fname, setFname] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open onClose={onClose} title="Restore backup">
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr('');
        try {
          const d = await V.importBackup(text, pw);
          await replaceAll(d);
          toast('Backup restored', { detail: 'All your data is back.' });
          onClose();
        } catch (e) {
          setErr(e instanceof Error ? e.message : 'Restore failed');
        } finally {
          setBusy(false);
        }
      }}>
        <p className="small warn" style={{ margin: 0 }}>Restoring replaces everything currently in this vault.</p>
        <button type="button" className="btn secondary block" onClick={() => fileRef.current?.click()}><IUpload /> {fname || 'Choose backup file'}</button>
        <input ref={fileRef} className="hidden-input" type="file" accept=".fiscus,.kosh,.svault,application/json" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setFname(f.name); setText(await f.text()); } }} />
        <input className="input" type="password" placeholder="Backup password" value={pw} onChange={(e) => setPw(e.target.value)} />
        {err && <div className="err">{err}</div>}
        <button className="btn primary block" disabled={!text || !pw || busy}>{busy ? 'Decrypting…' : 'Restore'}</button>
      </form>
    </Sheet>
  );
}

function CsvPanel({ onClose }: { onClose: () => void }) {
  const { data } = useStore();
  const go = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['Date', 'Description', 'Category', 'Amount', 'Paid with', 'Gift card amount', 'Notes']];
    for (const t of data.transactions) {
      rows.push([t.date, t.description, t.category, String(t.amount), paymentLabel(t, data.cards), String(t.giftCards.reduce((a, g) => a + g.amount, 0)), t.notes]);
    }
    download(new Blob([rows.map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv' }), `fiscus-spends-${todayISO()}.csv`);
    toast('CSV saved', { kind: 'warn', detail: 'This file isn’t encrypted — store it carefully.' });
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title="Export CSV">
      <div className="stack">
        <p className="small warn" style={{ margin: 0 }}>The CSV is <b>not encrypted</b>. It contains your spends and card last-4 digits (no full card numbers, CVVs or gift card codes). Store it carefully.</p>
        <button className="btn primary block" onClick={go}><IDownload /> Download {data.transactions.length} spends</button>
      </div>
    </Sheet>
  );
}

function WipePanel({ onClose }: { onClose: () => void }) {
  const [txt, setTxt] = useState('');
  return (
    <Sheet open onClose={onClose} title="Erase all data">
      <div className="stack">
        <p className="small" style={{ margin: 0 }}>This permanently deletes the vault on this device — spends, cards, gift cards, merchants and keys. It can’t be undone.</p>
        <input className="input" placeholder='Type "ERASE" to confirm' value={txt} onChange={(e) => setTxt(e.target.value)} />
        <button className="btn danger block" disabled={txt !== 'ERASE'} onClick={async () => { await V.wipeVault(); location.reload(); }}><ITrash /> Erase everything</button>
      </div>
    </Sheet>
  );
}

