/**
 * Decides when the phone should send a frame to be read, from tiny grayscale
 * thumbnails of the live camera. Pure logic, no browser APIs, so it is tested.
 *
 * The idea: a card being laid down makes the picture move, then settle. Once
 * it has been still for a moment and looks different from the last frame we
 * sent, send it. A frame that showed no new card is only re-sent after a long
 * wait, so an empty table costs almost nothing.
 */

export interface WatchConfig {
  /** Mean pixel change (0-1) between ticks below which the scene counts as still. */
  stillBelow: number;
  /** How long the scene must stay still before sending (ms). */
  settleMs: number;
  /** Mean change from the last sent frame that counts as a new scene. */
  changedAbove: number;
  /** Minimum gap between sends (ms). */
  minGapMs: number;
  /** Re-send an unchanged scene after this long, in case the last read was unlucky (ms). */
  recheckMs: number;
  /** Send at least this often while active, still or not, so a hand-held phone always reads (ms). */
  maxGapMs: number;
}

export const DEFAULT_WATCH: WatchConfig = {
  // Loose enough that a phone held in a hand (small shake) still counts as settled.
  stillBelow: 0.03,
  settleMs: 600,
  changedAbove: 0.035,
  minGapMs: 1200,
  // While a slot is open, look again every few seconds even if nothing seemed to change.
  recheckMs: 4000,
  // A hand-held phone may never look "still", so read at least this often anyway.
  maxGapMs: 3000,
};

export function meanAbsDiff(a: Float32Array, b: Float32Array): number {
  const n = Math.min(a.length, b.length);
  if (!n) return 1;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.abs(a[i] - b[i]);
  return sum / n;
}

export class SceneWatch {
  private prev: Float32Array | null = null;
  private lastSent: Float32Array | null = null;
  private lastSentAt = -Infinity;
  private stillSince: number | null = null;
  /** Holds off sends until this time (after errors). */
  private holdUntil = 0;

  constructor(private cfg: WatchConfig = DEFAULT_WATCH) {}

  /** Feed one thumbnail. Returns true when this frame should be sent. */
  tick(thumb: Float32Array, now: number, active: boolean): boolean {
    const motion = this.prev ? meanAbsDiff(thumb, this.prev) : 1;
    this.prev = thumb;
    if (motion < this.cfg.stillBelow) this.stillSince ??= now;
    else this.stillSince = null;

    if (!active || now < this.holdUntil) return false;
    if (now - this.lastSentAt > this.cfg.maxGapMs && this.lastSentAt > -Infinity) return this.mark(thumb, now);
    if (this.stillSince === null || now - this.stillSince < this.cfg.settleMs) return false;
    if (now - this.lastSentAt < this.cfg.minGapMs) return false;

    const changed = this.lastSent ? meanAbsDiff(thumb, this.lastSent) > this.cfg.changedAbove : true;
    const stale = now - this.lastSentAt > this.cfg.recheckMs;
    if (!changed && !stale) return false;

    return this.mark(thumb, now);
  }

  private mark(thumb: Float32Array, now: number) {
    this.lastSent = thumb;
    this.lastSentAt = now;
    return true;
  }

  /** A new slot opened: the card may already be on the table, so allow an immediate send. */
  reset() {
    this.lastSent = null;
    this.lastSentAt = -Infinity;
    this.holdUntil = 0;
  }

  /** Pause sends for a while (after an error). */
  hold(now: number, ms: number) {
    this.holdUntil = now + ms;
  }
}
