import { Fragment } from 'react';
import { CardFace } from '../components/CardFace';
import type { DrawnCard } from '../content';

/** Three face-down cards. Each press turns the next one; the active card lifts and its meaning writes itself out. */
export function Flip({ cards, flipIdx, onNext }: { cards: DrawnCard[]; flipIdx: number; onNext: () => void }) {
  const activeIdx = flipIdx - 1;
  const active = activeIdx >= 0 ? cards[activeIdx] : null;
  // Just the first sentence: she reads the same gist out loud.
  const gist = active ? (active.text.match(/^.*?[.!?](\s|$)/)?.[0].trim() ?? active.text) : '';
  const words = gist.split(/\s+/).filter(Boolean);

  return (
    <div className="stack">
      <div className="fade-block" style={{ display: 'flex', gap: 44, justifyContent: 'center', marginBottom: 40, flexWrap: 'wrap' }}>
        {cards.map((c, i) => {
          const flipped = i < flipIdx;
          const isActive = i === activeIdx;
          const dim = activeIdx >= 0 && !isActive;
          return (
            <div
              key={c.label}
              className="flip-slot"
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16,
                transform: isActive ? 'scale(1.07) translateY(-14px)' : 'scale(1) translateY(0)',
                opacity: dim ? 0.45 : 1,
              }}
            >
              <div className="flip-card-wrap" style={{ width: 184, height: 258, perspective: 1400, position: 'relative' }}>
                <div className="flip-inner" style={{ transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)' }}>
                  <div className="flip-face card-back">
                    <div className="card-back-rays" />
                  </div>
                  <div className="flip-face flip-rear card-face">
                    <CardFace card={c} />
                  </div>
                </div>
              </div>
              <span className="note" style={{ letterSpacing: '.14em', textTransform: 'uppercase', fontSize: 13, color: isActive ? 'var(--copper)' : 'var(--muted)' }}>
                {c.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Keyed per active card so the heading and words remount and replay. */}
      {active && (
        <div key={activeIdx} style={{ display: 'contents' }}>
          <h2 className="display fade-block" style={{ margin: 0, fontSize: 'clamp(32px,5vw,50px)' }}>
            {active.name}
          </h2>
          <p style={{ maxWidth: 720, margin: '16px 0 32px', fontFamily: 'var(--font-display)', fontSize: 'clamp(20px,3vw,32px)', lineHeight: 1.38, color: 'var(--ink)' }}>
            {words.map((w, i) => (
              // The space sits outside the inline-block span, which would otherwise swallow it.
              <Fragment key={i}>
                <span className="caption-word" style={{ animationDelay: `${i * 28}ms` }}>
                  {w}
                </span>
                {i < words.length - 1 ? ' ' : ''}
              </Fragment>
            ))}
          </p>
        </div>
      )}
      <button className="btn btn-primary" onClick={onNext}>
        {flipIdx < 3 ? 'Turn the next card →' : 'What does it mean? →'}
      </button>
    </div>
  );
}
