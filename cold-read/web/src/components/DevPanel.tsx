import { useState } from 'react';
import { SCREEN_ORDER, type ScreenId } from '../content';

/**
 * Screen jumper for development only. Rendered only when import.meta.env.DEV
 * is true, so it never ships in a production build (README section 12, item 7).
 * A round button like the header ones; click it for the screen menu.
 */
export function DevPanel({ screen, onJump }: { screen: ScreenId; onJump: (s: ScreenId) => void }) {
  const [open, setOpen] = useState(false);
  const next = SCREEN_ORDER[Math.min(SCREEN_ORDER.indexOf(screen) + 1, SCREEN_ORDER.length - 1)];
  return (
    <div className="dev-fab">
      <button className="back-btn" onClick={() => setOpen((o) => !o)} aria-label="Developer tools" title="Developer tools">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 7l-5 5 5 5M16 7l5 5-5 5" />
        </svg>
      </button>
      {open && (
        <div className="dev-menu">
          <select value={screen} onChange={(e) => onJump(e.target.value as ScreenId)} aria-label="Jump to screen">
            {SCREEN_ORDER.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button onClick={() => onJump(next)}>Skip</button>
        </div>
      )}
    </div>
  );
}
