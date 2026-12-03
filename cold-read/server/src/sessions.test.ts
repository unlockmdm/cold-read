import { describe, expect, it } from 'vitest';
import { pickNewCard } from './sessions';

describe('pickNewCard', () => {
  it('skips cards already placed and returns the first new one', () => {
    const seen = [{ rank: '3', suit: 'diamonds' } as const];
    const found = [{ rank: '3', suit: 'diamonds' } as const, { rank: 'Q', suit: 'spades' } as const];
    expect(pickNewCard(found, seen)).toEqual({ rank: 'Q', suit: 'spades' });
  });

  it('returns null when only placed cards are visible', () => {
    expect(pickNewCard([{ rank: 'A', suit: 'hearts' }], [{ rank: 'A', suit: 'hearts' }])).toBeNull();
    expect(pickNewCard([], [])).toBeNull();
  });
});
