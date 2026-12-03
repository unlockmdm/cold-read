import { describe, expect, it } from 'vitest';
import { RateLimiter } from './limits';

describe('RateLimiter', () => {
  it('caps each visitor per hour and frees them after an hour', () => {
    let t = 0;
    const lim = new RateLimiter({ perIpPerHour: 2, perDay: 100 }, () => t);
    expect(lim.take('a')).toBe(true);
    expect(lim.take('a')).toBe(true);
    expect(lim.take('a')).toBe(false);
    expect(lim.take('b')).toBe(true);
    t += 3600_001;
    expect(lim.take('a')).toBe(true);
  });

  it('caps the whole station per day', () => {
    let t = 0;
    const lim = new RateLimiter({ perIpPerHour: 100, perDay: 3 }, () => t);
    expect([lim.take('a'), lim.take('b'), lim.take('c'), lim.take('d')]).toEqual([true, true, true, false]);
    t += 24 * 3600_000;
    expect(lim.take('d')).toBe(true);
  });
});
