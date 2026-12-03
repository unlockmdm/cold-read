import { describe, expect, it } from 'vitest';
import { ADVICE_MAX_CHARS, FORTUNE_MAX_CHARS, fitToLength } from './reading';

const long =
  'The 10 of Diamonds sits behind you like a closed ledger, a chapter where you measured your worth one way. Now the 5 of Spades rattles the ground beneath your feet. Ahead, the 9 of Diamonds glimmers, something you have been quietly shaping. Let your voice ring out with that same warmth and boldness.';

describe('fitToLength', () => {
  it('leaves short text alone', () => expect(fitToLength('Trust the quiet part of you.', 110)).toBe('Trust the quiet part of you.'));
  it('keeps whole sentences under the limit', () => {
    const out = fitToLength(long, FORTUNE_MAX_CHARS);
    expect(out.length).toBeLessThanOrEqual(FORTUNE_MAX_CHARS);
    expect(out.endsWith('.')).toBe(true);
    expect(long.startsWith(out)).toBe(true);
  });
  it('cuts one overlong sentence at a word', () => {
    const one = 'word '.repeat(60).trim() + '.';
    const out = fitToLength(one, ADVICE_MAX_CHARS);
    expect(out.length).toBeLessThanOrEqual(ADVICE_MAX_CHARS);
    expect(out).toMatch(/word\.$/);
  });
});
