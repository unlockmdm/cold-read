import { describe, expect, it } from 'vitest';
import { BEHAVIOR_ORDER } from '../content';
import { MEASURES, SOURCES, scalePosition } from './measures';
import { scoreBehavior, NO_METRICS, type BehaviorMetrics } from './scoring';

describe('measures', () => {
  it('lists every behaviour category under exactly one sensor', () => {
    expect(SOURCES.flatMap((s) => s.keys).sort()).toEqual([...BEHAVIOR_ORDER].sort());
  });

  it('puts the dot in the same third as the scored level, across each scale', () => {
    for (const key of BEHAVIOR_ORDER) {
      const m = MEASURES[key];
      const [min, max] = m.range;
      for (let i = 0; i <= 40; i++) {
        const v = min - 1 + ((max - min + 2) * i) / 40;
        const metrics: BehaviorMetrics = { ...NO_METRICS, [m.metric]: v };
        const level = scoreBehavior(metrics)[key]!;
        const p = scalePosition(m, v, level);
        expect(p, `${key} ${v}`).toBeGreaterThanOrEqual((level - 1) / 3);
        expect(p, `${key} ${v}`).toBeLessThanOrEqual(level / 3);
      }
    }
  });

  it('moves right as the level goes up, including the reversed timer', () => {
    const body = MEASURES.bodyMovement;
    expect(scalePosition(body, 0.05, 1)).toBeLessThan(scalePosition(body, 0.5, 3));
    const rt = MEASURES.responseSpeed;
    // Fast answers (small numbers) are High, on the right.
    expect(scalePosition(rt, 1.5, 3)).toBeGreaterThan(scalePosition(rt, 10, 1));
  });

  it('describes values in plain words', () => {
    expect(MEASURES.bodyMovement.describe(0.412)).toBe('Moving 41% of the time');
    expect(MEASURES.responseSpeed.describe(4.25)).toBe('4.3 seconds per answer');
  });
});
