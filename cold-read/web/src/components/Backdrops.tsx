import { IMG } from '../assets';

/** Soft copper and lavender glows behind the oracle screens. */
export function GlowBackdrop() {
  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 0 }}>
      <div
        style={{
          position: 'absolute', left: '50%', bottom: '-25%', width: '78vmax', height: '78vmax', marginLeft: '-39vmax',
          borderRadius: '50%',
          background: 'radial-gradient(closest-side, rgba(214,108,62,.5), rgba(160,70,92,.24) 48%, rgba(80,50,110,.09) 68%, transparent 76%)',
          filter: 'blur(30px)', animation: 'drift1 28s ease-in-out infinite alternate',
        }}
      />
      <div
        style={{
          position: 'absolute', left: '-10%', top: '-15%', width: '46vmax', height: '46vmax', borderRadius: '50%',
          background: 'radial-gradient(closest-side, rgba(182,166,230,.22), transparent 70%)',
          filter: 'blur(30px)', animation: 'drift2 32s ease-in-out infinite alternate',
        }}
      />
    </div>
  );
}

/** Painted card table: draw, flip, reveal and type screens. */
export function CardTableBackdrop() {
  return <img className="card-bg-layer" src={IMG.cardTable} alt="" aria-hidden="true" />;
}

const STARS: [number, number, number, boolean][] = [
  [8, 16, 0, false], [17, 62, 0.6, true], [14, 38, 1.8, false], [26, 80, 2.6, false],
  [88, 22, 0.3, true], [80, 12, 2.1, false], [91, 48, 1.1, false], [76, 72, 3.2, true],
  [84, 86, 1.6, false], [6, 88, 2.9, false], [48, 8, 0.9, false], [55, 92, 2.3, false],
];

/** Slow drifting cloud storm with twinkling stars: archetype reveal and fortune. */
export function CloudBackdrop() {
  return (
    <div className="synthesis-bg" aria-hidden="true">
      <img className="synthesis-cloud synthesis-cloud-a" src={IMG.cloudWipe} alt="" />
      <img className="synthesis-cloud synthesis-cloud-b" src={IMG.cloudWipe} alt="" />
      <div className="synthesis-vignette" />
      {STARS.map(([l, t, d, lg], i) => (
        <span key={i} className={'synthesis-star' + (lg ? ' lg' : '')} style={{ left: `${l}%`, top: `${t}%`, animationDelay: `${d}s` }} />
      ))}
    </div>
  );
}

/** Her hands slide in from the sides and cup the ball for the whole fortune. */
export function FortuneHands() {
  return (
    <div aria-hidden="true">
      <img className="fortune-hand fortune-hand-left" src={IMG.handLeft} alt="" />
      <img className="fortune-hand fortune-hand-right" src={IMG.handRight} alt="" />
    </div>
  );
}

/** Her hands start together at the top and part toward the corners. */
export function DrawHands() {
  return (
    <div className="draw-hands" aria-hidden="true">
      <div className="draw-glow" />
      <img className="draw-hand draw-hand-left" src={IMG.handLeft} alt="" />
      <img className="draw-hand draw-hand-right" src={IMG.handRight} alt="" />
    </div>
  );
}

/** Two mirrored curtain panels meet, hold closed while the screen swaps, then part. */
export function CurtainWipe() {
  return (
    <div className="curtain-wipe-overlay" aria-hidden="true">
      <img className="curtain-panel curtain-panel-left" src={IMG.curtainPanel} alt="" />
      <img className="curtain-panel curtain-panel-right" src={IMG.curtainPanel} alt="" />
      <div className="curtain-seam" />
    </div>
  );
}

/** Diagonal cloud sweep between chapters. */
export function CloudWipe() {
  return (
    <div className="wipe-overlay" aria-hidden="true">
      <div className="wipe-group">
        <img className="wipe-cloud wipe-cloud-a" src={IMG.cloudWipe} alt="" />
        <img className="wipe-cloud wipe-cloud-b" src={IMG.cloudWipe} alt="" />
        <img className="wipe-cloud wipe-cloud-c" src={IMG.cloudWipe} alt="" />
      </div>
    </div>
  );
}

/** Screen-level copy of the ball that grows past the frame while blurring (the push into the reading). */
export function BallZoom() {
  return (
    <div className="ball-zoom-overlay" aria-hidden="true">
      <img className="ball-zoom-img" src={IMG.crystalBall} alt="" />
    </div>
  );
}
