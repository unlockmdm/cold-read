import { useMemo } from 'react';
import { IMG } from '../assets';
import { OrbitRing } from '../components/OrbitRing';
import type { Archetype } from '../content';
import { orbitChars } from '../logic/fortuneScene';

/**
 * Inside the ball: the lead line first, then ~1.7 s later the archetype name
 * orbits the ball in 3D and the description sits still under it.
 */
export function ReadingIntro({ archetype, showButton, onNext }: { archetype: Archetype; showButton: boolean; onNext: () => void }) {
  const chars = useMemo(() => orbitChars(archetype.name), [archetype.name]);
  return (
    <div className="synthesis-stage">
      <p className="synthesis-lead fade-block">The stars are telling me you are</p>
      <div className="synthesis-ball-wrap fade-block" style={{ animationDelay: '120ms' }}>
        <img className="synthesis-ball" src={IMG.crystalBall} alt="" aria-hidden="true" />
        <div className="orbit-wrap fade-block" style={{ animationDelay: '1700ms' }} aria-hidden="true">
          <OrbitRing chars={chars} />
        </div>
        <p className="orbit-caption fade-block" style={{ animationDelay: '1900ms' }} aria-hidden="true">
          {archetype.desc}
        </p>
        <h1 className="display sr-only">
          {archetype.name} — {archetype.desc}
        </h1>
      </div>
      {showButton && (
        <button className="btn btn-primary fade-block" style={{ marginTop: 34 }} onClick={onNext}>
          See your fortune →
        </button>
      )}
    </div>
  );
}
