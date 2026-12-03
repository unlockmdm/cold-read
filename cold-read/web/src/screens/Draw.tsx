import { CardFace } from '../components/CardFace';
import { CARD_LABELS, type DrawnCard } from '../content';
import { HAS_SERVER } from '../logic/mode';

const BRACKETS = [
  { left: 16, top: 16, borderTopWidth: 2, borderLeftWidth: 2, borderRadius: '6px 0 0 0' },
  { right: 16, top: 16, borderTopWidth: 2, borderRightWidth: 2, borderRadius: '0 6px 0 0' },
  { left: 16, bottom: 16, borderBottomWidth: 2, borderLeftWidth: 2, borderRadius: '0 0 0 6px' },
  { right: 16, bottom: 16, borderBottomWidth: 2, borderRightWidth: 2, borderRadius: '0 0 6px 0' },
];

export interface CameraState {
  /** A phone is paired and watching the table. */
  phone: boolean;
  /** The phone has sent a frame and the server is reading it. */
  scanning: boolean;
  /** The last recognition error, if any. */
  error: string | null;
}

/**
 * 3-slot circular carousel (Past, Present, Future). The active card sits
 * centre and large; the next sits small on the right, the previous on the left.
 * When the card camera reads a card it appears in the active slot, then the
 * carousel moves on. "Place card" stays as a manual fallback.
 */
export function Draw({
  cardStep,
  cards,
  placing,
  camera,
  onPlace,
}: {
  cardStep: number;
  cards: (DrawnCard | undefined)[];
  /** The active slot's card was just read and is on show before moving on. */
  placing: boolean;
  camera: CameraState;
  onPlace: () => void;
}) {
  const rightIdx = (cardStep + 1) % 3;
  const place = (idx: number) => {
    const done = idx < cardStep;
    if (idx === cardStep) return { x: 0, y: -10, scale: 1, opacity: 1, z: 5, active: true, done: false };
    if (idx === rightIdx) return { x: 260, y: 0, scale: 0.6, opacity: 0.62, z: 2, active: false, done };
    return { x: -260, y: 0, scale: 0.62, opacity: 0.78, z: 2, active: false, done };
  };
  const placed = placing ? cards[cardStep] : undefined;

  let statusText = 'Waiting for your card';
  if (placed) statusText = `I see the ${placed.name}`;
  else if (camera.scanning) statusText = 'Reading your card';
  else if (camera.error) statusText = camera.error;
  else if (camera.phone) statusText = 'Lay it down and I will see it';

  return (
    <div className="stack draw-stack">
      {/* Keyed per step so the heading remounts and replays its fade-up. */}
      <div key={cardStep} style={{ display: 'contents' }}>
        <span className="eyebrow fade-block">Card {cardStep + 1} of 3</span>
        <h1 className="display fade-block" style={{ margin: '10px 0 0', fontSize: 'clamp(40px,5.5vw,64px)', lineHeight: 1.02, animationDelay: '120ms' }}>
          Your {CARD_LABELS[cardStep].toLowerCase()}
        </h1>
        <p className="note fade-block" style={{ margin: '16px auto 0', maxWidth: 400, animationDelay: '240ms' }}>
          {HAS_SERVER ? 'Lay it face up under the camera.' : 'Tap the button to draw your card.'}
        </p>
      </div>

      <div className="draw-carousel fade-block" style={{ animationDelay: '80ms' }}>
        {[0, 1, 2].map((idx) => {
          const c = place(idx);
          return (
            <div
              key={idx}
              className="draw-card"
              style={{ transform: `translate(${c.x}px,${c.y}px) scale(${c.scale})`, opacity: c.opacity, zIndex: c.z }}
            >
              <div className={'draw-card-frame' + (c.done || (c.active && placed) ? ' draw-slot-done' : '')}>
                {c.active && !placed && (
                  <>
                    {BRACKETS.map((b, i) => (
                      <div key={i} className="bracket" style={b} />
                    ))}
                    <div className="scan-line" />
                    <span className="note">Place your card here</span>
                  </>
                )}
                {c.active && placed && (
                  <div className="draw-placed card-face">
                    <CardFace card={placed} scale={1.4} />
                  </div>
                )}
                {c.done && cards[idx] && (
                  <div className="draw-placed card-face">
                    <CardFace card={cards[idx]!} scale={1.4} />
                  </div>
                )}
                {c.done && (
                  <span className={cards[idx] ? 'draw-done-badge' : 'draw-slot-check'} aria-label="Placed">
                    ✓
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="fade-block" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 24, animationDelay: '200ms' }}>
        {!placed && <span className="pulse-dot" />}
        <span className="note" style={{ fontSize: 13, color: placed ? 'var(--copper)' : undefined }} role="status" aria-live="polite">
          {statusText}
        </span>
      </div>
      <div className="fade-block" style={{ marginTop: 20, animationDelay: '320ms', visibility: placed ? 'hidden' : 'visible' }}>
        <button className="btn btn-primary" onClick={onPlace} disabled={placing}>
          Place card →
        </button>
      </div>
    </div>
  );
}
