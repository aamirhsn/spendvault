/** True when the user prefers reduced motion. */
export function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Four rippling square dots that gather into the center (adapted from open-ui snippets/009). */
export function MorphDots({ dark = false }: { dark?: boolean }) {
  return (
    <span className={`ox-dots ${dark ? 'dark' : ''}`} aria-hidden="true">
      <i /><i /><i /><i />
    </span>
  );
}

/** Self-drawing checkmark stroke (adapted from open-ui snippets/009 & 093). */
export function DrawCheck({ size = 20, strokeWidth = 2.6 }: { size?: number; strokeWidth?: number }) {
  return (
    <svg className="ox-check" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 12.5l4.6 4.6L19 7.5" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Green savings voucher pop celebrating gift-card discounts (adapted from open-ui snippets/046). */
export function SavingsPop({ amount, label }: { amount: string; label?: string }) {
  return (
    <div className="ox-voucher-wrap" role="status" aria-live="polite">
      <div className="ox-voucher">
        <span className="ox-voucher-star" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2l2.6 5.9 6.4.6-4.8 4.2 1.4 6.3L12 15.8 6.4 19l1.4-6.3L3 8.5l6.4-.6L12 2z" />
          </svg>
        </span>
        <span className="ox-voucher-copy">
          <b>{label ?? 'Saved'} {amount}!</b>
          <small>Gift card discount applied</small>
        </span>
      </div>
    </div>
  );
}

/** Pulsing confirmation ring with self-drawing checkmark (adapted from open-ui snippets/093). */
export function RingCheck({ label }: { label: string }) {
  return (
    <div className="ox-ring-wrap" role="status" aria-live="polite">
      <span className="ox-ring">
        <i className="r1" aria-hidden="true" />
        <i className="r2" aria-hidden="true" />
        <span className="core">
          <DrawCheck size={30} strokeWidth={3} />
        </span>
      </span>
      <span className="ox-ring-lbl">{label}</span>
    </div>
  );
}
