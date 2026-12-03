import { describe, expect, it } from 'vitest';
import { ARCHETYPES, PERSONALIZATION, archetypeByKey, type BehaviorScores } from '../content';
import { fortuneScene, orbitChars } from './fortuneScene';
import { buildReadingContext, generateReadingLocal } from './reading';
import { archetypeContributions, computeArchetype, personalizationSentence, scoreBehavior, NO_METRICS, usedBehaviorCategories } from './scoring';

const NONE: BehaviorScores = {
  bodyMovement: null, handMovements: null, facialExpressiveness: null, speakingSpeed: null,
  speakingVolume: null, tone: null, responseSpeed: null,
};

describe('computeArchetype', () => {
  it('uses only Q5-Q8', () => {
    const a = computeArchetype([1, 1, 1, 1, 5, 5, 3, 1]);
    const b = computeArchetype([5, 5, 5, 5, 5, 5, 3, 1]);
    expect(a).toEqual(b);
  });

  it('breaks an all-neutral tie in favour of the first archetype', () => {
    const r = computeArchetype([3, 3, 3, 3, 3, 3, 3, 3]);
    expect(Object.values(r.scores).every((s) => s === 0)).toBe(true);
    expect(r.winnerKey).toBe(ARCHETYPES[0].key);
  });

  it('treats unanswered questions as 3', () => {
    expect(computeArchetype(Array(8).fill(null))).toEqual(computeArchetype(Array(8).fill(3)));
  });

  it('picks the planner for a structured, agreeable, low-feeling profile', () => {
    expect(computeArchetype([3, 3, 3, 3, 3, 5, 1, 5]).winnerKey).toBe('planner');
  });

  it('picks the curious one for a quiet, reserved profile', () => {
    expect(computeArchetype([3, 3, 3, 3, 1, 1, 3, 3]).winnerKey).toBe('curious');
  });
});

describe('personalizationSentence', () => {
  it('returns nothing when Q1-Q4 are all 3', () => {
    expect(personalizationSentence([3, 3, 3, 3])).toBeNull();
  });

  it('uses the answer furthest from 3, lowest question on ties', () => {
    expect(personalizationSentence([4, 1, 5, 3])).toBe(PERSONALIZATION[1].low);
    expect(personalizationSentence([5, 1, 3, 3])).toBe(PERSONALIZATION[0].high);
  });
});

describe('behaviour', () => {
  it('picks the two categories furthest from moderate, in category order on ties', () => {
    const used = usedBehaviorCategories({ ...NONE, bodyMovement: 2, speakingSpeed: 3, speakingVolume: 1, responseSpeed: 3 });
    expect(used).toEqual(['speakingSpeed', 'speakingVolume']);
  });

  it('returns no categories when nothing was observed', () => {
    expect(usedBehaviorCategories(NONE)).toEqual([]);
    expect(usedBehaviorCategories(null)).toEqual([]);
  });

  it('scores raw samples into 1-3 and leaves unmeasured categories null', () => {
    const b = scoreBehavior({ ...NO_METRICS, speechDb: -20, bodyMovingShare: 0.05, syllablesPerSec: 1.8, responseSec: 9 });
    expect(b.speakingVolume).toBe(3);
    expect(b.bodyMovement).toBe(1);
    expect(b.speakingSpeed).toBe(1);
    expect(b.responseSpeed).toBe(1);
    expect(b.handMovements).toBeNull();
    expect(b.tone).toBeNull();
  });

  it('gives null for sensors that never ran (camera and mic declined)', () => {
    const b = scoreBehavior({ ...NO_METRICS, responseSec: 2 });
    expect(b.bodyMovement).toBeNull();
    expect(b.speakingVolume).toBeNull();
    expect(b.speakingSpeed).toBeNull();
    expect(b.responseSpeed).toBe(3);
  });
});

describe('reading context and rule-based fortune', () => {
  const responses = [5, 3, 3, 3, 3, 5, 1, 5];

  it('only sends observed behaviour scores, never nulls', () => {
    const ctx = buildReadingContext(archetypeByKey('planner'), responses, { ...NONE, bodyMovement: 3 });
    expect(ctx.behaviorScores).toEqual({ bodyMovement: 3 });
    expect(ctx.weighting).toEqual({ quiz: 0.7, behavior: 0.3 });
    expect(ctx.quizResponses.q1).toBe(5);
    expect(ctx.cards).toHaveLength(3);
  });

  it('builds the fortune from the base text, Q1-Q4 line and behaviour themes', () => {
    const arch = archetypeByKey('planner');
    const ctx = buildReadingContext(arch, responses, { ...NONE, bodyMovement: 3 });
    const r = generateReadingLocal(ctx);
    expect(r.source).toBe('rules');
    expect(r.fortuneText.startsWith(arch.fortune)).toBe(true);
    expect(r.fortuneText).toContain(PERSONALIZATION[0].high);
    expect(r.advice).toBe(arch.advice);
  });
});

describe('fortune scene', () => {
  it('fills the orbit ring with exactly 100 slots', () => {
    expect(orbitChars('Three of Diamonds')).toHaveLength(100);
  });

  it('sequences the phases in order', () => {
    const t = fortuneScene({ fortuneText: 'A short fortune. Another line.', advice: 'Go gently.' }).times;
    expect(t.p1).toBeLessThan(t.p2);
    expect(t.p2).toBeLessThan(t.p3);
    expect(t.p3).toBeLessThan(t.fortuneIn);
    expect(t.fortuneIn).toBeLessThan(t.adviceIn);
  });
});

describe('archetypeContributions', () => {
  it('adds up to every type score, for all 625 answer combinations', () => {
    for (let a = 1; a <= 5; a++)
      for (let b = 1; b <= 5; b++)
        for (let c = 1; c <= 5; c++)
          for (let d = 1; d <= 5; d++) {
            const responses = [3, 3, 3, 3, a, b, c, d];
            const { scores } = computeArchetype(responses);
            for (const t of ARCHETYPES) {
              const sum = archetypeContributions(responses, t.key).reduce((n, x) => n + x.points, 0);
              expect(sum).toBeCloseTo(scores[t.key], 9);
            }
          }
  });

  it('reports the question, the answer and the points', () => {
    const parts = archetypeContributions([3, 3, 3, 3, 5, 4, 3, 2], 'wildcard');
    expect(parts).toEqual([
      { q: 4, answer: 5, points: 2 },
      { q: 5, answer: 4, points: 1 },
      { q: 6, answer: 3, points: 0 },
      { q: 7, answer: 2, points: expect.closeTo(0.7, 9) },
    ]);
  });
});
