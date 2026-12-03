import type { DrawnCard } from '../content';

/** The painted face of a playing card: corner indices, centre suit, sheen. Fills its parent. */
export function CardFace({ card, scale = 1 }: { card: DrawnCard; scale?: number }) {
  const idx = 14 * scale;
  return (
    <>
      <div className="card-index" style={{ left: 10 * scale, top: 10 * scale, fontSize: idx, color: card.suitColor }}>
        <span>{card.rank}</span>
        <span>{card.suitChar}</span>
      </div>
      <div className="card-centre">
        <span style={{ fontSize: 28 * scale, color: card.suitColor }}>{card.suitChar}</span>
      </div>
      <div className="card-index" style={{ right: 10 * scale, bottom: 10 * scale, fontSize: idx, transform: 'rotate(180deg)', color: card.suitColor }}>
        <span>{card.rank}</span>
        <span>{card.suitChar}</span>
      </div>
      <div className="card-sheen" />
    </>
  );
}
