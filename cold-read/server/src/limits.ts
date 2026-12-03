/**
 * Usage limits for the public deployment, so a shared link cannot run up the
 * Claude and ElevenLabs bills. Each visitor (by IP) gets a budget per hour,
 * and the whole station gets a budget per day. When a limit is hit the
 * station falls back on its own: the rule-based fortune, recorded clips or
 * the browser voice. Limits can be changed with environment variables.
 * The phone sends a photo every 1 to 3 seconds while a card slot is open,
 * so the scan budget is much larger than the others.
 */
import type { IncomingMessage } from 'node:http';

export interface Limit {
  perIpPerHour: number;
  perDay: number;
}

const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);

export const LIMITS: Record<'reading' | 'tts' | 'scan' | 'explain', Limit> = {
  reading: { perIpPerHour: num(process.env.LIMIT_READING_HOUR, 10), perDay: num(process.env.LIMIT_READING_DAY, 300) },
  tts: { perIpPerHour: num(process.env.LIMIT_TTS_HOUR, 120), perDay: num(process.env.LIMIT_TTS_DAY, 3000) },
  scan: { perIpPerHour: num(process.env.LIMIT_SCAN_HOUR, 1500), perDay: num(process.env.LIMIT_SCAN_DAY, 8000) },
  // Each tap on a results card is one Claude call plus one voice line.
  explain: { perIpPerHour: num(process.env.LIMIT_EXPLAIN_HOUR, 60), perDay: num(process.env.LIMIT_EXPLAIN_DAY, 1500) },
};

const HOUR = 3600_000;
const DAY = 24 * HOUR;

/** In-memory counters; they reset when the server restarts, which is fine for a cap. */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  private day = { start: 0, count: 0 };

  constructor(private readonly limit: Limit, private readonly now: () => number = Date.now) {}

  /** Records a request and says whether it is allowed. */
  take(ip: string): boolean {
    const t = this.now();
    if (t - this.day.start >= DAY) this.day = { start: t, count: 0 };
    if (this.day.count >= this.limit.perDay) return false;
    const recent = (this.hits.get(ip) ?? []).filter((h) => t - h < HOUR);
    if (recent.length >= this.limit.perIpPerHour) {
      this.hits.set(ip, recent);
      return false;
    }
    recent.push(t);
    this.hits.set(ip, recent);
    this.day.count++;
    if (this.hits.size > 5000) this.prune(t);
    return true;
  }

  private prune(t: number) {
    for (const [ip, list] of this.hits) if (!list.some((h) => t - h < HOUR)) this.hits.delete(ip);
  }
}

/** The visitor's address. Behind a host's proxy the first X-Forwarded-For entry is the real client. */
export function clientIp(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
  return first || req.socket.remoteAddress || 'unknown';
}
