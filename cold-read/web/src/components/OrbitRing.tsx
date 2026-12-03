import type { OrbitChar } from '../logic/fortuneScene';

/**
 * True 3D ring of letters around the ball: the ring spins on the Y axis and
 * each letter sits on it with rotateY + translateZ, so back-facing letters
 * swing behind the ball (README section 15).
 */
export function OrbitRing({ chars }: { chars: OrbitChar[] }) {
  return (
    <div className="orbit-ring">
      {chars.map((c, i) => (
        <span
          key={i}
          className="orbit-char"
          style={{ transform: `translate(-50%,-50%) rotateY(${c.rotateDeg}deg) translateZ(clamp(190px,26vw,380px))` }}
        >
          {c.ch}
        </span>
      ))}
    </div>
  );
}
