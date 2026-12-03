import { ARCHETYPES, type ArchetypeKey } from '../content';

/** "Four answers chose your type": five bottom-aligned orbs sized by score; only the winner is lit. */
export function Reveal({
  scores,
  winner,
  onNext,
}: {
  scores: Record<ArchetypeKey, number> | null;
  winner: ArchetypeKey | null;
  onNext: () => void;
}) {
  const vals = ARCHETYPES.map((a) => (scores ? scores[a.key] : 0));
  const min = Math.min(...vals);
  const range = Math.max(0.0001, Math.max(...vals) - min);

  return (
    <div className="stack">
      <h1 className="display fade-block" style={{ margin: 0, fontSize: 'clamp(38px,5.4vw,72px)', lineHeight: 1.05 }}>
        Four answers chose your type
      </h1>
      <p className="muted fade-block" style={{ margin: '14px 0 0', fontSize: 'clamp(14px,1.2vw,17px)', color: 'var(--body2)', opacity: 0.8, animationDelay: '120ms' }}>
        Questions 5 to 8 only. The highest score won.
      </p>
      <div className="arch-row fade-block" style={{ animationDelay: '220ms' }}>
        {ARCHETYPES.map((a, i) => {
          const raw = vals[i];
          const win = a.key === winner;
          const size = Math.round(win ? 112 : 56 + ((raw - min) / range) * 44);
          const signed = (raw > 0 ? '+' : raw < 0 ? '−' : '') + Math.abs(raw).toFixed(1);
          return (
            <div key={a.key} className={'arch-col' + (win ? ' win' : '')}>
              <div className="arch-orb-box">
                <div className={'arch-orb' + (win ? ' win' : '')} style={{ width: size, height: size, animationDelay: `${260 + i * 90}ms` }} />
              </div>
              <span className="arch-name">{a.name.replace(/^The\s+/, '')}</span>
              <span className="arch-score">{signed}</span>
            </div>
          );
        })}
      </div>
      <button className="btn btn-primary fade-block" style={{ marginTop: 'clamp(36px,7vh,72px)', animationDelay: '460ms' }} onClick={onNext}>
        And what did the room notice? →
      </button>
    </div>
  );
}
