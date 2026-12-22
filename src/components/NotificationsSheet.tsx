import { useState } from 'react';
import {
  browserNotifsSupported,
  getBrowserNotifsEnabled,
  setBrowserNotifsEnabled,
  type AppAlert,
} from '../lib/alerts';
import { isNative } from '../lib/native';
import { useNav } from '../lib/nav';
import { IAlert, IBell, ICard, IChecklist, IClose, IGift, IPie } from './Icons';
import { Empty, Group, Sheet, SwipeRow, Toggle, toast } from './ui';

function alertMeta(a: AppAlert) {
  const tone = a.severity === 'bad' ? 'bad' : a.severity === 'warn' ? 'warn' : 'info';
  if (a.target === 'cards') return { icon: <ICard width={18} strokeWidth={1.9} />, tone };
  if (a.target === 'todos') return { icon: <IChecklist width={18} strokeWidth={1.9} />, tone };
  if (a.target === 'gifts') return { icon: <IGift width={18} strokeWidth={1.9} />, tone: 'gift' as const };
  if (a.target === 'spends') return { icon: <IPie width={18} strokeWidth={1.9} />, tone };
  return { icon: <IAlert width={18} strokeWidth={1.9} />, tone };
}

export function NotificationsSheet({
  open,
  onClose,
  alerts,
  dismissed,
  onDismiss,
  onDismissAll,
}: {
  open: boolean;
  onClose: () => void;
  alerts: AppAlert[];
  dismissed: Set<string>;
  onDismiss: (id: string) => void;
  onDismissAll: () => void;
}) {
  const nav = useNav();
  const [browserOn, setBrowserOn] = useState(() => getBrowserNotifsEnabled());
  const active = alerts.filter((a) => !dismissed.has(a.id));

  const openAlert = (a: AppAlert) => {
    onClose();
    if (a.target === 'todos') nav.openTodos();
    else nav.go(a.target);
  };

  const toggleBrowser = async (next: boolean) => {
    const ok = await setBrowserNotifsEnabled(next);
    setBrowserOn(ok);
    if (next && !ok) {
      toast('Notifications blocked', { kind: 'info', detail: 'Allow notifications for Fiscus in your browser settings.' });
    } else if (ok) {
      toast('Browser notifications on', { detail: 'You’ll get alerts for due bills, to-dos & budgets when Fiscus opens.' });
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Notifications"
      actions={
        active.length > 0 ? (
          <button type="button" className="textbtn bold" onClick={onDismissAll}>
            Clear all
          </button>
        ) : undefined
      }
    >
      <div className="stack-lg">
        {!isNative && browserNotifsSupported() && (
          <Group footer="Fiscus runs locally with no server, so browser alerts fire when you open or return to the app.">
            <div className="cell">
              <span className="notif-ic info"><IBell width={18} strokeWidth={1.9} /></span>
              <span className="grow">
                <div className="t">Browser notifications</div>
                <div className="st">Due bills, to-dos &amp; budget warnings</div>
              </span>
              <Toggle on={browserOn} onChange={toggleBrowser} label="Browser notifications" />
            </div>
          </Group>
        )}

        {active.length > 0 ? (
          <Group
            header={`${active.length} active alert${active.length === 1 ? '' : 's'}`}
            footer="Swipe left on an alert or tap × to clear it for today."
          >
            {active.map((a) => {
              const m = alertMeta(a);
              return (
                <SwipeRow key={a.id} label="Clear" onDelete={() => onDismiss(a.id)}>
                  <div className="cell notif-row">
                    <button type="button" className="notif-main" onClick={() => openAlert(a)}>
                      <span className={`notif-ic ${m.tone}`}>{m.icon}</span>
                      <span className="grow" style={{ minWidth: 0 }}>
                        <div className="t ellipsis" style={{ fontWeight: 650 }}>{a.title}</div>
                        <div className="st ellipsis">{a.subtitle}</div>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="notif-x"
                      aria-label={`Clear alert: ${a.title}`}
                      onClick={() => onDismiss(a.id)}
                    >
                      <IClose width={14} height={14} strokeWidth={2.3} />
                    </button>
                  </div>
                </SwipeRow>
              );
            })}
          </Group>
        ) : (
          <Empty
            icon="🔔"
            title="All caught up"
            text="No overdue bills, expiring gift cards, or due to-dos right now."
          />
        )}
      </div>
    </Sheet>
  );
}
