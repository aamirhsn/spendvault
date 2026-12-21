// Native (Android app) integrations. Every function here is a safe no-op on the web build.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { randomBytes } from './crypto';

export const isNative = Capacitor.isNativePlatform();
export const isAndroid = Capacitor.getPlatform() === 'android';

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (u: Uint8Array) => Array.from(u, (b) => b.toString(16).padStart(2, '0')).join('');

/* ===================== Biometrics =====================
   A random 32-byte secret is stored in the Android Keystore behind a biometric-bound key
   (BiometricPrompt + CryptoObject). Reading it back needs a live fingerprint/face check.
   The vault derives its key-encryption key from that secret, exactly as it does with the
   WebAuthn PRF secret on iPhone/web. */

async function bio() {
  return (await import('@capgo/capacitor-native-biometric')).NativeBiometric;
}
const bioServer = (credentialId: Uint8Array) => `app.fiscus.vault.${hex(credentialId)}`;

export async function nativeBiometricAvailable() {
  if (!isNative) return false;
  try {
    return (await (await bio()).isAvailable()).isAvailable;
  } catch {
    return false;
  }
}

export async function nativeRegisterBiometric(): Promise<{ credentialId: Uint8Array; secret: ArrayBuffer }> {
  const { NativeBiometric, AccessControl } = await import('@capgo/capacitor-native-biometric');
  const credentialId = randomBytes(16);
  const secret = randomBytes(32);
  await NativeBiometric.setCredentials({
    username: 'fiscus',
    password: b64(secret),
    server: bioServer(credentialId),
    accessControl: AccessControl.BIOMETRY_CURRENT_SET,
    title: 'Turn on biometric unlock',
    negativeButtonText: 'Cancel',
  });
  return { credentialId, secret: secret.buffer as ArrayBuffer };
}

export async function nativeBiometricSecret(credentialId: Uint8Array): Promise<ArrayBuffer> {
  const c = await (await bio()).getSecureCredentials({
    server: bioServer(credentialId),
    title: 'Unlock Fiscus',
    subtitle: 'Card numbers and gift codes',
    negativeButtonText: 'Use PIN',
  });
  return unb64(c.password).buffer as ArrayBuffer;
}

export async function nativeForgetBiometric(credentialId: Uint8Array) {
  try {
    await (await bio()).deleteCredentials({ server: bioServer(credentialId) });
  } catch {
    /* already gone */
  }
}

/* ===================== Notifications & badge ===================== */

export async function ensureNotificationPermission() {
  if (!isNative) return false;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  let p = await LocalNotifications.checkPermissions();
  if (p.display === 'prompt' || p.display === 'prompt-with-rationale') p = await LocalNotifications.requestPermissions();
  return p.display === 'granted';
}

let channelReady = false;
async function channels() {
  if (channelReady) return;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.createChannel({ id: 'todos', name: 'To-do reminders', description: 'Reminders for to-dos on their due date', importance: 4, visibility: 0 });
    await LocalNotifications.createChannel({ id: 'sms', name: 'Spends from SMS', description: 'Spends added from your bank messages', importance: 3, visibility: 0 });
    await LocalNotifications.createChannel({ id: 'bills', name: 'Bills & gift cards', description: 'Reminders for card due dates and expiring gift cards', importance: 4, visibility: 0 });
  channelReady = true;
}

/** Stable positive 31-bit id from a string (notification ids must be ints). */
const nid = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return Math.abs(h) % 2_000_000_000 || 1;
};

/** Reminders at 9:00 on each open to-do's due date (or now+1 min if it's already due), and the app-icon badge. */
export async function syncTodoNotifications(todos: { id: string; title: string; done: boolean; due?: string }[]) {
  if (!isNative) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const open = todos.filter((t) => !t.done);
    // Badge = open to-dos (shown as a count where the launcher supports it, a dot elsewhere).
    try {
      const { Badge } = await import('@capawesome/capacitor-badge');
      if (open.length) await Badge.set({ count: open.length });
      else await Badge.clear();
    } catch {
      /* launcher without badge support */
    }
    if ((await LocalNotifications.checkPermissions()).display !== 'granted') return;
    await channels();
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter((n) => (n.extra as { kind?: string } | undefined)?.kind === 'todo');
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map((n) => ({ id: n.id })) });
    const now = Date.now();
    const list = open
      .filter((t) => t.due)
      .map((t) => {
        const [y, m, d] = t.due!.split('-').map(Number);
        let at = new Date(y, m - 1, d, 9, 0, 0).getTime();
        if (at < now) {
          // Already due: only remind if it's today and the 9:00 reminder hasn't fired yet in this session.
          const today = new Date();
          const isToday = today.getFullYear() === y && today.getMonth() === m - 1 && today.getDate() === d;
          if (!isToday) return null;
          at = now + 60_000;
        }
        return {
          id: nid('todo:' + t.id),
          channelId: 'todos',
          title: 'To-do due today',
          body: t.title,
          schedule: { at: new Date(at), allowWhileIdle: true },
          extra: { kind: 'todo', id: t.id },
          smallIcon: 'ic_stat_fiscus',
          number: open.length,
        };
      })
      .filter(Boolean) as Parameters<typeof LocalNotifications.schedule>[0]['notifications'];
    if (list.length) await LocalNotifications.schedule({ notifications: list.slice(0, 60) });
  } catch (e) {
    console.warn('Todo notifications', e);
  }
}

export async function notifySmsImport(count: number, total: string) {
  if (!isNative || !count) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    if ((await LocalNotifications.checkPermissions()).display !== 'granted') return;
    await channels();
    await LocalNotifications.schedule({
      notifications: [{ id: nid('sms:' + Date.now()), channelId: 'sms', title: `${count} spend${count === 1 ? '' : 's'} added from SMS`, body: `${total} · tap to review`, smallIcon: 'ic_stat_fiscus', extra: { kind: 'sms' } }],
    });
  } catch {
    /* ignore */
  }
}

/** Schedule 9:00 AM reminders for credit card due dates (2 days before + due day) and gift cards expiring in 3 days. */
export async function syncCardAndGiftNotifications(
  cards: { id: string; kind: string; name: string; bank: string; dueDay?: number; totalDue?: number; overdue?: number }[],
  giftCards: { id: string; brand: string; balance: number; expiry?: string; archived?: boolean }[],
) {
  if (!isNative) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    if ((await LocalNotifications.checkPermissions()).display !== 'granted') return;
    await channels();
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter((n) => {
      const k = (n.extra as { kind?: string } | undefined)?.kind;
      return k === 'bill' || k === 'gift';
    });
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map((n) => ({ id: n.id })) });

    const now = Date.now();
    const today = new Date();
    const out: Parameters<typeof LocalNotifications.schedule>[0]['notifications'] = [];

    for (const c of cards) {
      if (c.kind !== 'credit' || !c.dueDay) continue;
      const owed = (c.totalDue ?? 0) + (c.overdue ?? 0);
      if (owed <= 0) continue;
      const label = c.name || c.bank;
      let y = today.getFullYear();
      let m = today.getMonth();
      const clamp = (yy: number, mm: number) => Math.min(c.dueDay!, new Date(yy, mm + 1, 0).getDate());
      let dueDate = new Date(y, m, clamp(y, m), 9, 0, 0);
      if (dueDate.getTime() < now - 86_400_000) {
        m += 1;
        if (m > 11) { m = 0; y += 1; }
        dueDate = new Date(y, m, clamp(y, m), 9, 0, 0);
      }
      const twoBefore = dueDate.getTime() - 2 * 86_400_000;
      if (twoBefore > now) {
        out.push({
          id: nid('bill2:' + c.id),
          channelId: 'bills',
          title: `${label} due in 2 days`,
          body: 'Open Fiscus to review your bill and mark it paid.',
          schedule: { at: new Date(twoBefore), allowWhileIdle: true },
          extra: { kind: 'bill', id: c.id },
          smallIcon: 'ic_stat_fiscus',
        });
      }
      if (dueDate.getTime() > now) {
        out.push({
          id: nid('bill0:' + c.id),
          channelId: 'bills',
          title: `${label} due today`,
          body: 'Tap to review your credit card bill.',
          schedule: { at: dueDate, allowWhileIdle: true },
          extra: { kind: 'bill', id: c.id },
          smallIcon: 'ic_stat_fiscus',
        });
      }
    }

    for (const g of giftCards) {
      if (g.archived || g.balance <= 0 || !g.expiry) continue;
      const [y, m, d] = g.expiry.split('-').map(Number);
      const exp = new Date(y, m - 1, d, 9, 0, 0).getTime();
      const threeBefore = exp - 3 * 86_400_000;
      if (threeBefore > now) {
        out.push({
          id: nid('gift3:' + g.id),
          channelId: 'bills',
          title: `${g.brand} gift card expires in 3 days`,
          body: 'Use the remaining balance before it expires.',
          schedule: { at: new Date(threeBefore), allowWhileIdle: true },
          extra: { kind: 'gift', id: g.id },
          smallIcon: 'ic_stat_fiscus',
        });
      }
    }

    if (out.length) await LocalNotifications.schedule({ notifications: out.slice(0, 40) });
  } catch (e) {
    console.warn('Bill/gift notifications', e);
  }
}

/* ===================== Bank SMS (custom native plugin) ===================== */

export interface SmsMessage { body: string; address: string; date: number }
interface SmsInboxPlugin {
  checkPermission(): Promise<{ granted: boolean }>;
  requestPermission(): Promise<{ granted: boolean }>;
  read(opts: { since: number; limit?: number }): Promise<{ messages: SmsMessage[] }>;
}
const SmsInbox = registerPlugin<SmsInboxPlugin>('SmsInbox');

export async function smsPermission(request = false) {
  if (!isAndroid) return false;
  try {
    return (await (request ? SmsInbox.requestPermission() : SmsInbox.checkPermission())).granted;
  } catch {
    return false;
  }
}

export async function readSmsSince(since: number) {
  if (!isAndroid) return [];
  return (await SmsInbox.read({ since, limit: 300 })).messages;
}
