/**
 * Shows it is the visitor's turn to talk: a small pill with a mic and five
 * bars that breathe while she waits and jump when a voice is picked up.
 */
export function ListeningCue({ label = 'Your turn', hearing = false }: { label?: string; hearing?: boolean }) {
  return (
    <div className={'listen-cue' + (hearing ? ' is-hearing' : '')} role="status" aria-live="polite">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
      </svg>
      <span className="listen-bars" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <i key={i} style={{ animationDelay: `${[0.3, 0.1, 0, 0.15, 0.35][i]}s` }} />
        ))}
      </span>
      <span>{label}</span>
    </div>
  );
}
