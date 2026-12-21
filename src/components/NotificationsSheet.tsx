import { useState } from 'react';
import {
  browserNotifsSupported,
  getBrowserNotifsEnabled,
  setBrowserNotifsEnabled,
  type AppAlert,
} from '../lib/alerts';
import { isNative } from '../lib/native';
import { useNav } from '../lib/nav';
import { IAlert, IBell, ICard, IChecklist, IGift, IPie } from './Icons';
import { Empty, Group, Sheet, Toggle, toast } from './ui';

function alertMeta(a: AppAlert) {
  if (a.target === 'cards') return { icon: <ICard width={18} />, bg: a.severity === 'bad' ? 'var(--red)' : 'var(--orange)' };
  if (a.target === 'todos') return { icon: <IChecklist width={18} />, bg: a.severity === 'bad' ? 'var(--red)' : 'var(--orange)' };
  if (a.target === 'gifts') return { icon: <IGift width={18} />, bg: 'var(--pink)' };
  if (a.target === 'spends') return { icon: <IPie width={18} />, bg: a.severity === 'bad' ? 'var(--red)' : 'var(--orange)' };
  return { icon: <IAlert width={18} />, bg: 'var(--tint)' };
}

export function NotificationsSheet({
  open,
  onClose,
  alerts,
  dismissed,
  onDismissAll,
}: {
  open: boolean;
  onClose: () => void;
  alerts: AppAlert[];
  dismissed: Set<string>;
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
              <span className="icon-tile" style={{ background: 'var(--blue)' }}><IBell width={17} /></span>
              <span className="grow">
                <div className="t">Browser notifications</div>
                <div className="st">Due bills, to-dos &amp; budget warnings</div>
              </span>
              <Toggle on={browserOn} onChange={toggleBrowser} label="Browser notifications" />
            </div>
          </Group>
        )}

        {active.length > 0 ? (
          <Group header={`${active.length} active alert${active.length === 1 ? '' : 's'}`}>
            {active.map((a) => {
              const m = alertMeta(a);
              return (
                <button key={a.id} type="button" className="cell" onClick={() => openAlert(a)}>
                  <span className="icon-tile" style={{ background: m.bg }}>{m.icon}</span>
                  <span className="grow">
                    <div className="t" style={{ fontWeight: 650 }}>{a.title}</div>
                    <div className="st">{a.subtitle}</div>
                  </span>
                  <span className={`notif-dot ${a.severity}`} aria-hidden="true" />
                </button>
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
