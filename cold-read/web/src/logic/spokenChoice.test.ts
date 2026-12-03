import { describe, expect, it } from 'vitest';
import { QUIZ } from '../content';
import { parseChoice } from './spokenChoice';

const opts = (q: number) => QUIZ[q - 1].options;

describe('parseChoice by position', () => {
  it.each([
    ['the first one', 1], ['second one', 2], ['the middle one', 3], ['I guess the fourth', 4], ['the last one please', 5],
    ['number three', 3], ['option two', 2], ['three', 3], ['5', 5], ["I'll go with number four", 4], ['um two', 2],
  ])('%s -> %i', (t, n) => {
    expect(parseChoice(t as string, opts(2))).toBe(n);
  });
  it('is unsure when two positions are said', () => {
    expect(parseChoice('the second or third', opts(2))).toBeNull();
  });
});

describe('parseChoice by words', () => {
  it.each([
    [1, 'their facial expressions', 4], [1, 'body language', 5], [1, 'the funny story', 1], [1, 'their mood I think', 3], [1, 'the words', 2],
    [2, 'comfy clothes', 2], [2, 'sweatpants probably', 2], [2, 'a carefully curated outfit', 5], [2, "I'm lazy, whatever I pull", 1], [2, 'a planned outfit', 4],
    [3, 'I talk so fast I can barely breathe', 5], [3, 'normally', 3], [3, 'too fast oops', 4], [3, 'slowly with all the details', 1],
    [5, 'go home to sleep', 1], [5, 'after party', 5], [5, 'stay a bit longer', 3], [5, 'find more people', 4],
    [6, 'wait for someone to choose', 1], [6, 'convince them', 4], [6, 'force everyone to agree', 5], [6, 'suggest an idea', 3],
    [7, 'a gift card', 1], [7, 'something they once said they wanted', 4],
    [8, 'follow the vibes', 1], [8, 'full itinerary', 5], [8, 'roughly planned', 3], [8, 'important things booked', 4],
  ])('Q%i "%s" -> %i', (q, t, n) => {
    expect(parseChoice(t as string, opts(q as number))).toBe(n);
  });
  it.each([[1, 'hmm let me think'], [2, 'outfit'], [3, ''], [5, 'what was the question']])('Q%i "%s" is unclear', (q, t) => {
    expect(parseChoice(t as string, opts(q as number))).toBeNull();
  });
});
