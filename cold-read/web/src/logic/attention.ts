/**
 * Who looks like they want a reading?
 *
 * While the station waits, the camera sees everyone walking past. Each person
 * is followed from frame to frame and given an "interest" level that builds
 * while they behave like someone who wants a reading and drains while they do
 * not. The oracle invites the first person whose interest fills up.
 *
 * What builds interest, every frame:
 *   closeness  (p): 0 at about 3 m away, 1 at about 1 m
 *   slowness   (s): 1 when standing or drifting, 0 when walking past at a normal pace
 *   facing     (f): 1 when looking at the screen, 0 when turned 45 degrees or more away
 *   approach   (a): 1 when clearly walking towards the station
 *
 *   score = p x s x (0.4 + 0.6 f) + 0.3 a      (capped at 1)
 *
 * So close and slow is required; looking at the screen makes it fast (about
 * 1.5 s), lingering nearby while looking elsewhere still gets there (about
 * 6 s), and walking towards the station adds a boost. Someone walking past,
 * or standing far away, never builds interest.
 *
 *   interest += dt x (score - 0.2) / 0.8     (never below 0)
 *
 * Score 0.2 holds interest steady, above it fills, below it drains.
 *
 * Pure code, no browser APIs: tested in attention.test.ts. Only positions and
 * head turn are used. Nothing identifies anyone and nothing is kept.
 */
import { dist, type Pt } from './behaviorFeatures';

/** One person in one camera frame. */
export interface PersonObs {
  /** Position, in units of image height. */
  center: Pt;
  /** Shoulder width (or face width x 2.8) in the same units. */
  size: number;
  /** Shoulder width as a fraction of the frame width: bigger means closer. */
  sizeFrac: number;
  /** Head turn in degrees (0 = facing the camera), or null when no face is visible. */
  yawDeg: number | null;
}

export const ATTENTION = {
  /**
   * Closeness, as shoulder width / frame width. For a typical 70 degree laptop
   * webcam, 40 cm shoulders fill about 0.29 of the width at 1 m and 0.095 at 3 m.
   */
  nearFrac: 0.27,
  farFrac: 0.1,
  /** Sideways speed in body widths per second. A normal walk is about 3. */
  slowBelow: 0.5,
  fastAbove: 1.5,
  /** Head turn, degrees. */
  facingWithin: 15,
  facingZeroAt: 45,
  /** Growth of apparent size (log per second) that counts as walking towards the station. */
  approachRate: 0.25,
  /** Interest needed before she speaks (seconds of full attention). */
  inviteAt: 1.5,
  /** Score that holds interest steady. */
  floor: 0.2,
  /** A new track must exist this long before it can be invited (filters false detections). */
  minAgeS: 0.5,
  /** A person unseen this long is dropped. */
  trackGapS: 1,
  /** Match a detection to a track within this many body widths. */
  matchWithin: 1,
} as const;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export interface TrackView {
  id: number;
  interest: number;
  score: number;
  closeness: number;
  slowness: number;
  facing: number;
  approach: number;
  ageS: number;
}

interface Track extends TrackView {
  center: Pt;
  size: number;
  sizeFrac: number;
  lastSeen: number;
  firstSeen: number;
  speed: number;
  growth: number;
}

export function scorePerson(t: { sizeFrac: number; speed: number; yawDeg: number | null; growth: number }) {
  const A = ATTENTION;
  const closeness = clamp01((t.sizeFrac - A.farFrac) / (A.nearFrac - A.farFrac));
  const slowness = clamp01((A.fastAbove - t.speed) / (A.fastAbove - A.slowBelow));
  const facing = t.yawDeg === null ? 0 : clamp01((A.facingZeroAt - Math.abs(t.yawDeg)) / (A.facingZeroAt - A.facingWithin));
  const approach = clamp01(t.growth / A.approachRate);
  const score = Math.min(1, closeness * slowness * (0.4 + 0.6 * facing) + 0.3 * approach);
  return { score, closeness, slowness, facing, approach };
}

export class AttentionTracker {
  private tracks: Track[] = [];
  private nextId = 1;
  private lastT: number | null = null;

  /** Feed one frame. Returns everyone currently followed, most interested first. */
  update(people: PersonObs[], t: number): TrackView[] {
    const dt = this.lastT === null ? 0 : Math.min(t - this.lastT, ATTENTION.trackGapS);
    this.lastT = t;

    // Greedy nearest matching, closest pairs first.
    const pairs: { ti: number; pi: number; d: number }[] = [];
    this.tracks.forEach((tr, ti) =>
      people.forEach((p, pi) => {
        const d = dist(tr.center, p.center) / Math.max(tr.size, p.size);
        if (d < ATTENTION.matchWithin) pairs.push({ ti, pi, d });
      }),
    );
    pairs.sort((a, b) => a.d - b.d);
    const tUsed = new Set<number>();
    const pUsed = new Set<number>();
    for (const { ti, pi } of pairs) {
      if (tUsed.has(ti) || pUsed.has(pi)) continue;
      tUsed.add(ti);
      pUsed.add(pi);
      this.step(this.tracks[ti], people[pi], t);
    }
    people.forEach((p, pi) => {
      if (pUsed.has(pi)) return;
      this.tracks.push({
        id: this.nextId++, center: p.center, size: p.size, sizeFrac: p.sizeFrac, lastSeen: t, firstSeen: t,
        speed: 0, growth: 0, interest: 0, ageS: 0, ...scorePerson({ sizeFrac: p.sizeFrac, speed: 0, yawDeg: p.yawDeg, growth: 0 }),
      });
    });
    // Unmatched tracks drain while briefly unseen, then are dropped.
    for (const tr of this.tracks) {
      if (tr.lastSeen !== t) tr.interest = Math.max(0, tr.interest - dt / (1 - ATTENTION.floor) * ATTENTION.floor);
    }
    this.tracks = this.tracks.filter((tr) => t - tr.lastSeen <= ATTENTION.trackGapS);
    return this.view();
  }

  private step(tr: Track, p: PersonObs, t: number) {
    const dt = t - tr.lastSeen;
    if (dt > 0) {
      // Smoothed over about half a second, so tracking jitter is not read as motion.
      const k = 1 - Math.exp(-dt / 0.5);
      const v = dist(p.center, tr.center) / ((p.size + tr.size) / 2) / dt;
      tr.speed += k * (v - tr.speed);
      const g = Math.log(p.size / tr.size) / dt;
      tr.growth += (1 - Math.exp(-dt / 0.7)) * (g - tr.growth);
    }
    tr.center = p.center;
    tr.size = p.size;
    tr.sizeFrac = p.sizeFrac;
    tr.lastSeen = t;
    tr.ageS = t - tr.firstSeen;
    Object.assign(tr, scorePerson({ sizeFrac: p.sizeFrac, speed: tr.speed, yawDeg: p.yawDeg, growth: tr.growth }));
    if (dt > 0) {
      tr.interest = Math.max(0, Math.min(ATTENTION.inviteAt * 2, tr.interest + (dt * (tr.score - ATTENTION.floor)) / (1 - ATTENTION.floor)));
    }
  }

  private view(): TrackView[] {
    return this.tracks
      .map(({ id, interest, score, closeness, slowness, facing, approach, ageS }) => ({ id, interest, score, closeness, slowness, facing, approach, ageS }))
      .sort((a, b) => b.interest - a.interest);
  }

  /** The person to invite, if anyone's interest has filled up. */
  ready(): TrackView | null {
    const best = this.view()[0];
    return best && best.interest >= ATTENTION.inviteAt && best.ageS >= ATTENTION.minAgeS ? best : null;
  }

  /** Is anyone within talking distance (closer than about 3 m)? */
  someoneNear(): boolean {
    return this.tracks.some((tr) => tr.closeness > 0);
  }

  has(id: number): boolean {
    return this.tracks.some((tr) => tr.id === id);
  }

  reset() {
    this.tracks = [];
    this.lastT = null;
  }
}
