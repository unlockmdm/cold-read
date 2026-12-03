import { describe, expect, it } from 'vitest';
import { ARCHETYPES, BEHAVIOR_ORDER } from '../content';
import { behaviorRequest, questionRequest, typeRequest } from './explain';
import { archetypeContributions, computeArchetype } from './scoring';

describe('explain requests', () => {
  it('behaviour cards send only the 1-3 level, never measured numbers', () => {
    for (const key of BEHAVIOR_ORDER) {
      const r = behaviorRequest(key, { [key]: 2 }, [key], 'The Comfort Person');
      if (r.kind !== 'behavior') throw new Error('wrong kind');
      expect(r.level).toBe(2);
      expect(r.usedMost).toBe(true);
      // No digits anywhere except the level itself: no percentages, seconds, decibels or semitones.
      const { level: _level, ...rest } = r;
      expect(JSON.stringify(rest)).not.toMatch(/\d/);
    }
  });

  it('a behaviour that was not picked up says so', () => {
    const r = behaviorRequest('tone', null, [], 'The Wild Card');
    if (r.kind !== 'behavior') throw new Error('wrong kind');
    expect(r.level).toBeNull();
    expect(r.usedMost).toBe(false);
    expect(r.effect).toBe('Left out of your fortune');
  });

  it('question points match the scoring for every type', () => {
    const responses = [3, 3, 3, 3, 5, 1, 4, 2];
    const r = questionRequest(4, responses, 'wildcard');
    if (!r || r.kind !== 'question') throw new Error('no request');
    expect(r.number).toBe(5);
    expect(r.position).toBe(5);
    ARCHETYPES.forEach((a, i) => {
      const expected = archetypeContributions(responses, a.key)[0].points;
      expect(r.points[i].points).toBeCloseTo(expected, 1);
    });
  });

  it('skips unanswered questions and questions 1 to 4', () => {
    expect(questionRequest(5, [3, 3, 3, 3, 3, null, 3, 3], 'comfort')).toBeNull();
    expect(questionRequest(2, [3, 3, 3, 3, 3, 3, 3, 3], 'comfort')).toBeNull();
  });

  it('type cards carry every total and mark the winner', () => {
    const responses = [3, 3, 3, 3, 5, 5, 3, 1];
    const info = computeArchetype(responses);
    const r = typeRequest(info.winnerKey, info.scores, info.winnerKey);
    if (r.kind !== 'type') throw new Error('wrong kind');
    expect(r.isWinner).toBe(true);
    expect(r.totals).toHaveLength(5);
    const other = ARCHETYPES.find((a) => a.key !== info.winnerKey)!;
    const r2 = typeRequest(other.key, info.scores, info.winnerKey);
    if (r2.kind !== 'type') throw new Error('wrong kind');
    expect(r2.isWinner).toBe(false);
  });
});
