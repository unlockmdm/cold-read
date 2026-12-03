import { describe, expect, it } from 'vitest';
import { CARDS } from '../content';
import { cardName, fallbackCard, toCard, toDrawnCard } from './deck';
import { SceneWatch, type WatchConfig } from '../phone/sceneWatch';

describe('deck', () => {
  it('names cards plainly', () => {
    expect(cardName({ rank: 'Q', suit: 'spades' })).toBe('Queen of Spades');
    expect(cardName({ rank: '7', suit: 'clubs' })).toBe('7 of Clubs');
  });

  it('keeps the hand-written text when a prototype card lands in its own slot', () => {
    expect(toDrawnCard({ rank: '10', suit: 'spades' }, 1)).toBe(CARDS[1]);
  });

  it('writes a theme and slot-specific meaning for any other card', () => {
    const d = toDrawnCard({ rank: 'K', suit: 'hearts' }, 2);
    expect(d.label).toBe('Future');
    expect(d.theme).toBe('mastery and taking charge in feeling');
    expect(d.text.startsWith('Ahead of you, the King of Hearts')).toBe(true);
    expect(d.text).not.toMatch(/—/);
  });

  it('round-trips back to the physical card', () => {
    expect(toCard(toDrawnCard({ rank: 'J', suit: 'diamonds' }, 0))).toEqual({ rank: 'J', suit: 'diamonds' });
  });

  it('never repeats a card when filling in with fallbacks', () => {
    const taken = toDrawnCard({ rank: '3', suit: 'diamonds' }, 1); // slot 0's prototype card, drawn into slot 1
    const f = fallbackCard(0, [undefined, taken]);
    expect(f.name).not.toBe('3 of Diamonds');
    expect(f.label).toBe('Past');
    expect(f.text.startsWith('In your past')).toBe(true);
  });
});

describe('scene watch', () => {
  // Fixed timings so the tests do not move when the defaults are tuned.
  const CFG: WatchConfig = { stillBelow: 0.018, settleMs: 700, changedAbove: 0.035, minGapMs: 1200, recheckMs: 8000, maxGapMs: Infinity };
  const frame = (v: number) => new Float32Array(64 * 48).fill(v);

  it('sends once the scene settles, not while it moves', () => {
    const w = new SceneWatch(CFG);
    expect(w.tick(frame(0.2), 0, true)).toBe(false);
    expect(w.tick(frame(0.6), 250, true)).toBe(false); // hand moving in
    expect(w.tick(frame(0.6), 500, true)).toBe(false); // just went still
    expect(w.tick(frame(0.6), 1250, true)).toBe(true); // still for 750 ms
  });

  /** Ticks every 250 ms over [from, to) and returns the times a send fired. */
  const run = (w: SceneWatch, v: number, from: number, to: number) => {
    const sends: number[] = [];
    for (let t = from; t < to; t += 250) if (w.tick(frame(v), t, true)) sends.push(t);
    return sends;
  };

  it('does not resend an unchanged scene until the recheck interval', () => {
    const w = new SceneWatch(CFG);
    // First frame has nothing to compare with, so "still" starts at 250 ms.
    expect(run(w, 0.4, 0, 1250)).toEqual([1000]);
    expect(run(w, 0.4, 1250, 9000)).toEqual([]);
    expect(run(w, 0.4, 9000, 9500)).toEqual([9250]);
  });

  it('sends again when a new card changes the scene', () => {
    const w = new SceneWatch(CFG);
    expect(run(w, 0.4, 0, 1250)).toEqual([1000]);
    // A card goes down: one moving tick, then it settles and is sent.
    expect(run(w, 0.55, 2500, 3750)).toEqual([3500]);
  });

  it('keeps reading a hand-held (never still) phone at the max gap', () => {
    const w = new SceneWatch({ ...CFG, maxGapMs: 3000 });
    // Settles once at the start, then shakes forever.
    expect(run(w, 0.4, 0, 1250)).toEqual([1000]);
    const sends: number[] = [];
    for (let t = 1250; t < 11000; t += 250) if (w.tick(frame(t % 500 ? 0.3 : 0.5), t, true)) sends.push(t);
    expect(sends).toEqual([4250, 7500, 10750]);
  });

  it('stays quiet while the station is not waiting for a card', () => {
    const w = new SceneWatch(CFG);
    for (let t = 0; t < 20000; t += 250) expect(w.tick(frame(0.4), t, false)).toBe(false);
  });
});
