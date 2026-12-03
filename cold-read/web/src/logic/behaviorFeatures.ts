/**
 * Behaviour measurement maths (PRD section 6.3, guide 04).
 *
 * Pure code, no browser APIs, so every rule here is unit tested. The browser
 * side (sensors.ts, vision.ts) turns camera frames and mic audio into the
 * small inputs below, then throws the frames and audio away.
 *
 * Each of the seven categories is reduced to one number (a "metric"), then the
 * metric is cut into Low (1), Moderate (2) or High (3) by two thresholds.
 * A category with too little data is null and the fortune ignores it.
 * docs/behaviour-scoring.md explains every formula and threshold.
 */

/** A point in image space, in units of image height (x is corrected for aspect ratio). */
export interface Pt {
  x: number;
  y: number;
}

/** What the vision models found in one camera frame. */
export interface VisionFrame {
  /** Seconds. */
  t: number;
  /** Shoulders from the pose model, only when both are clearly visible. */
  shoulders: [Pt, Pt] | null;
  /** Wrist points (0-2): from the hand model, or from the pose model if the hand model did not load. One source per session, so the points never jump between models. */
  hands: Pt[];
  /** Face from the face model. */
  face: { center: Pt; width: number; blend: Record<string, number> } | null;
}

/** One short slice of microphone audio, already reduced to numbers. */
export interface AudioFrame {
  /** Seconds. */
  t: number;
  /** Root-mean-square level, 0-1. */
  rms: number;
  /** Fundamental frequency in Hz, or null when the slice is not clearly voiced. */
  pitchHz: number | null;
}

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const toDb = (rms: number) => 20 * Math.log10(Math.max(rms, 1e-9));

/** Ticks further apart than this mean the person was lost; no speed is computed across the gap. */
const MAX_GAP_S = 1;

/**
 * Every threshold in one place. All are first estimates from typical webcam
 * and laptop-mic sessions: calibrate them with real visitors (see the doc).
 */
export const THRESHOLDS = {
  /** Body: a tick counts as "moving" above this torso speed (shoulder widths per second). */
  bodyMovingSpeed: 0.12,
  /** Body: share of time moving. Below lo = still most of the time, at or above hi = many movements. */
  bodyMovingShare: [0.12, 0.35],
  /** Hands: a tick counts as a gesture above this hand speed (shoulder widths per second). */
  handGestureSpeed: 0.5,
  /** Hands: share of time gesturing. */
  handGestureShare: [0.06, 0.2],
  /** Face: an expression change starts when the face moves this far from its own resting baseline. */
  faceEventOn: 0.18,
  /** Face: and ends when it comes back within this. */
  faceEventOff: 0.09,
  /** Face: expression changes per minute. */
  faceEventsPerMin: [1.5, 4],
  /** Voice: speech level in dBFS. */
  speechDb: [-38, -26],
  /** Voice: syllables per second of talking time (short pauses included). */
  syllablesPerSec: [2.5, 4],
  /** Voice: pitch spread in semitones. */
  pitchSpreadSt: [1.8, 3.5],
  /** Response: median seconds to answer, after the question finished being read. Slower than hi = Low. */
  responseSec: [3, 7],
} as const;

/** Minimum data before a category is scored at all; below this it is null. */
export const MIN_DATA = {
  personSeconds: 10,
  faceSeconds: 10,
  speechSeconds: 2,
  talkSeconds: 3,
  pitchFrames: 40,
  answers: 3,
} as const;

export type Level = 1 | 2 | 3;

/** Low below lo, Moderate from lo up to hi, High from hi. */
export const band = (v: number | null, [lo, hi]: readonly [number, number]): Level | null =>
  v === null || !Number.isFinite(v) ? null : v < lo ? 1 : v < hi ? 2 : 3;

/* ------------------------------------------------------------------ */
/* Body and hands                                                      */
/* ------------------------------------------------------------------ */

/** Body scale: shoulder width, or the face width times the typical shoulder/face ratio. */
const SHOULDER_PER_FACE = 2.8;
/**
 * Speeds are measured over this window, not frame to frame. Landmark jitter
 * is random per frame, so it does not grow with the window, while real
 * movement does. This is what keeps a still person reading as still.
 */
export const SPEED_WINDOW_S = 0.3;
/** Pauses in hand motion up to this long, between two fast movements, count as part of the gesture. */
const GESTURE_BRIDGE_S = 0.3;

interface Sample {
  t: number;
  anchor: Pt;
  hands: Pt[];
}

/**
 * Body movement = share of time the torso is moving.
 * Hand movements = share of time a hand is moving fast (a gesture).
 * Speeds are in shoulder widths per second, so sitting close to or far from
 * the camera gives the same result, and are measured over SPEED_WINDOW_S.
 */
export class MotionTracker {
  private history: Sample[] = [];
  private prevT: number | null = null;
  private smoothAnchor: Pt | null = null;
  private scale: number | null = null;
  private sinceGesture = Infinity;

  personSeconds = 0;
  movingSeconds = 0;
  handsVisibleSeconds = 0;
  gestureSeconds = 0;

  add(f: VisionFrame) {
    const rawScale = f.shoulders ? dist(f.shoulders[0], f.shoulders[1]) : f.face ? f.face.width * SHOULDER_PER_FACE : null;
    const anchor = f.shoulders ? mid(f.shoulders[0], f.shoulders[1]) : f.face?.center ?? null;
    const dt = this.prevT === null ? 0 : f.t - this.prevT;
    this.prevT = f.t;

    if (!anchor || !rawScale || dt > MAX_GAP_S) {
      // Person lost or a long gap: start fresh so no speed spans the gap.
      this.history = [];
      this.smoothAnchor = null;
      this.sinceGesture = Infinity;
      if (!anchor || !rawScale) return;
    }
    // Scale changes slowly (people lean in and out); smooth it.
    this.scale = this.scale === null ? rawScale! : this.scale * 0.9 + rawScale! * 0.1;
    // Light exponential smoothing removes most landmark jitter.
    this.smoothAnchor = this.smoothAnchor
      ? { x: this.smoothAnchor.x * 0.5 + anchor!.x * 0.5, y: this.smoothAnchor.y * 0.5 + anchor!.y * 0.5 }
      : anchor!;

    const cur: Sample = { t: f.t, anchor: this.smoothAnchor, hands: f.hands };
    // The newest sample at least one window old is the reference.
    let ref: Sample | null = null;
    for (const h of this.history) if (f.t - h.t >= SPEED_WINDOW_S - 1e-9) ref = h;
    this.history.push(cur);
    while (this.history.length > 2 && f.t - this.history[1].t >= SPEED_WINDOW_S) this.history.shift();
    if (!ref || dt <= 0) return;

    const span = f.t - ref.t;
    this.personSeconds += dt;
    if (dist(cur.anchor, ref.anchor) / this.scale / span > THRESHOLDS.bodyMovingSpeed) this.movingSeconds += dt;
    if (cur.hands.length) this.handsVisibleSeconds += dt;
    if (handSpeed(ref.hands, cur.hands, this.scale, span) > THRESHOLDS.handGestureSpeed) {
      // A hand stops for an instant at each turn of a gesture. Pauses that
      // short belong to the gesture, so bridge them once motion resumes.
      if (this.sinceGesture <= GESTURE_BRIDGE_S) this.gestureSeconds += this.sinceGesture;
      this.gestureSeconds += dt;
      this.sinceGesture = 0;
    } else {
      this.sinceGesture += dt;
    }
  }

  /** Share of person-visible time spent moving, or null with too little data. */
  bodyMovingShare(): number | null {
    return this.personSeconds >= MIN_DATA.personSeconds ? this.movingSeconds / this.personSeconds : null;
  }

  /** Share of person-visible time spent gesturing, or null if the hands were never in view. */
  handGestureShare(): number | null {
    if (this.personSeconds < MIN_DATA.personSeconds) return null;
    if (this.handsVisibleSeconds < 1) return null;
    return this.gestureSeconds / this.personSeconds;
  }
}

/**
 * Fastest hand between two frames, in scale units per second. Each hand in the
 * smaller set is paired with its nearest match in the other. A hand that only
 * just appeared or vanished is not a speed (detection can flicker), so it adds nothing.
 */
export function handSpeed(prev: Pt[], cur: Pt[], scale: number, dt: number): number {
  const [few, many] = prev.length <= cur.length ? [prev, cur] : [cur, prev];
  let fastest = 0;
  const used = new Set<number>();
  for (const p of few) {
    let best = Infinity;
    let bestIdx = -1;
    many.forEach((q, i) => {
      const d = dist(p, q);
      if (!used.has(i) && d < best) {
        best = d;
        bestIdx = i;
      }
    });
    used.add(bestIdx);
    fastest = Math.max(fastest, best / scale / dt);
  }
  return fastest;
}

/* ------------------------------------------------------------------ */
/* Face                                                                */
/* ------------------------------------------------------------------ */

/**
 * Expression channels built from the face model's blendshapes (0-1 each).
 * Blinks, eye direction and jaw/lip shapes used in ordinary speech are left
 * out, so talking and blinking do not count as expressions.
 */
export const EXPRESSION_GROUPS: Record<string, string[]> = {
  smile: ['mouthSmileLeft', 'mouthSmileRight'],
  frown: ['mouthFrownLeft', 'mouthFrownRight'],
  browRaise: ['browInnerUp', 'browOuterUpLeft', 'browOuterUpRight'],
  browLower: ['browDownLeft', 'browDownRight'],
  squint: ['cheekSquintLeft', 'cheekSquintRight', 'eyeSquintLeft', 'eyeSquintRight'],
  eyesWide: ['eyeWideLeft', 'eyeWideRight'],
  sneer: ['noseSneerLeft', 'noseSneerRight'],
  press: ['mouthPressLeft', 'mouthPressRight', 'mouthDimpleLeft', 'mouthDimpleRight'],
};
const GROUP_NAMES = Object.keys(EXPRESSION_GROUPS);

/** Time constant of the resting baseline while the face is at rest (seconds). */
const FACE_BASELINE_S = 8;
/** An expression held longer than this becomes the new resting face (seconds). */
const FACE_HOLD_S = 6;

export function expressionVector(blend: Record<string, number>): number[] {
  return GROUP_NAMES.map((g) => {
    const keys = EXPRESSION_GROUPS[g];
    return keys.reduce((s, k) => s + (blend[k] ?? 0), 0) / keys.length;
  });
}

/**
 * Facial expressiveness = expression changes per minute.
 * Each face is compared with its own slowly-updating resting baseline, so a
 * naturally smiley or serious face is not mistaken for expressiveness. A change
 * is counted when any channel moves faceEventOn away from the baseline, and the
 * next one only after the face has settled back (hysteresis).
 */
export class FaceTracker {
  private baseline: number[] | null = null;
  private prevT: number | null = null;
  private inEvent = false;
  private eventStart = 0;
  faceSeconds = 0;
  events = 0;
  /** Largest deviation in the latest frame, for the debug readout. */
  lastDeviation = 0;

  add(t: number, blend: Record<string, number> | null) {
    const dt = this.prevT === null ? 0 : t - this.prevT;
    this.prevT = t;
    if (!blend) return;
    const e = expressionVector(blend);
    if (!this.baseline) {
      this.baseline = e;
      return;
    }
    if (dt > 0 && dt <= MAX_GAP_S) this.faceSeconds += dt;
    const deviation = Math.max(...e.map((v, i) => Math.abs(v - this.baseline![i])));
    this.lastDeviation = deviation;
    if (!this.inEvent && deviation > THRESHOLDS.faceEventOn) {
      this.inEvent = true;
      this.eventStart = t;
      this.events++;
    } else if (this.inEvent && deviation < THRESHOLDS.faceEventOff) {
      this.inEvent = false;
    } else if (this.inEvent && t - this.eventStart > FACE_HOLD_S) {
      // Held this long, it is the new resting face: adopt it and end the event.
      this.baseline = e;
      this.inEvent = false;
      return;
    }
    // The baseline only learns while the face is at rest, so an expression
    // never shifts it (that would hide the next expression).
    if (this.inEvent) return;
    // Exponential moving average: k = 1 - e^(-dt / tau).
    const k = 1 - Math.exp(-Math.min(dt, MAX_GAP_S) / FACE_BASELINE_S);
    this.baseline = this.baseline.map((b, i) => b + k * (e[i] - b));
  }

  eventsPerMinute(): number | null {
    return this.faceSeconds >= MIN_DATA.faceSeconds ? this.events / (this.faceSeconds / 60) : null;
  }
}

/* ------------------------------------------------------------------ */
/* Voice                                                               */
/* ------------------------------------------------------------------ */

/** Speech is anything this many dB above the room's noise floor. */
const SPEECH_ABOVE_FLOOR_DB = 10;
/** Seconds of audio the noise floor is estimated from. */
const FLOOR_WINDOW_S = 15;
/** Seconds of audio averaged before taking the minimum. */
const FLOOR_SMOOTH_S = 0.3;
/** Silence longer than this ends a stretch of talking. */
const BOUT_GAP_S = 1.5;
/** A syllable peak must stand this many dB above the dip before it. */
const SYLLABLE_PROMINENCE_DB = 3;
const MIN_SYLLABLE_GAP_S = 0.1;

/**
 * Speaking volume = speech level (dBFS, 90th percentile while speaking).
 * Speaking speed = syllables per second of talking time. Short pauses count as
 * talking time, so many pauses lower the rate, which matches "slow with many pauses".
 * Tone = spread of the voice pitch in semitones.
 * Frames while the oracle is speaking are never passed in (they are gated off).
 */
export class VoiceTracker {
  private floorDb: number | null = null;
  private recentDb: { t: number; db: number }[] = [];
  private shortDb: { t: number; db: number }[] = [];
  private prevT: number | null = null;
  private boutStart: number | null = null;
  private lastSpeechT = -Infinity;
  private runMax = -Infinity;
  private runMin = Infinity;
  private rising = true;
  private lastPeakT = -Infinity;

  speechSeconds = 0;
  talkSeconds = 0;
  syllables = 0;
  private speechLevels: number[] = [];
  readonly pitchSt: number[] = [];
  /** True when the latest frame was speech, for the live indicator. */
  speaking = false;

  add(f: AudioFrame) {
    // Clamp so digital silence (rms 0) cannot drag the floor to minus infinity.
    const db = Math.max(toDb(f.rms), -90);
    const dt = this.prevT === null ? 0 : Math.min(f.t - this.prevT, 0.2);
    this.prevT = f.t;
    // Noise floor: the quietest 0.3 s stretch in the last 15 s. Averaging over
    // 0.3 s ignores single odd frames; 15 s is long enough to always include a
    // breath or a pause, even during long sentences.
    this.shortDb.push({ t: f.t, db });
    while (f.t - this.shortDb[0].t > FLOOR_SMOOTH_S) this.shortDb.shift();
    const smooth = this.shortDb.reduce((a, r) => a + r.db, 0) / this.shortDb.length;
    this.recentDb.push({ t: f.t, db: smooth });
    while (f.t - this.recentDb[0].t > FLOOR_WINDOW_S) this.recentDb.shift();
    this.floorDb = Math.min(...this.recentDb.map((r) => r.db));
    const speech = db > this.floorDb + SPEECH_ABOVE_FLOOR_DB && db > -60;
    this.speaking = speech;
    if (speech) {
      this.speechSeconds += dt;
      this.speechLevels.push(db);
      if (this.boutStart === null || f.t - this.lastSpeechT > BOUT_GAP_S) {
        this.closeBout();
        this.boutStart = f.t;
      }
      this.lastSpeechT = f.t;
      if (f.pitchHz) this.pitchSt.push(12 * Math.log2(f.pitchHz / 100));
    }
    this.trackSyllables(f.t, speech ? db : this.floorDb);
  }

  /** Call when the oracle starts talking or sampling pauses, so a bout never spans her voice. */
  breakBout() {
    this.closeBout();
    this.boutStart = null;
  }

  private closeBout() {
    if (this.boutStart !== null && this.lastSpeechT > this.boutStart) this.talkSeconds += this.lastSpeechT - this.boutStart;
    this.boutStart = null;
  }

  /** Peak picking on the smoothed loudness envelope: each prominent peak is one syllable nucleus. */
  private trackSyllables(t: number, db: number) {
    // The level is already averaged over a ~20 ms window, so no further smoothing (it would blur fast syllables).
    const e = db;
    if (this.rising) {
      this.runMax = Math.max(this.runMax, e);
      if (e < this.runMax - SYLLABLE_PROMINENCE_DB) {
        const prominent = this.runMax - this.runMin >= SYLLABLE_PROMINENCE_DB;
        const loud = this.floorDb !== null && this.runMax > this.floorDb + SPEECH_ABOVE_FLOOR_DB;
        if (prominent && loud && t - this.lastPeakT >= MIN_SYLLABLE_GAP_S) {
          this.syllables++;
          this.lastPeakT = t;
        }
        this.rising = false;
        this.runMin = e;
      }
    } else {
      this.runMin = Math.min(this.runMin, e);
      if (e > this.runMin + SYLLABLE_PROMINENCE_DB) {
        this.rising = true;
        this.runMax = e;
      }
    }
  }

  /**
   * Speech level = 90th percentile of the level during speech. Using the loud
   * end of each syllable, not the average, means it does not matter exactly
   * where speech detection drew the line between a syllable and the quiet
   * gap after it.
   */
  speechDb(): number | null {
    return this.speechSeconds >= MIN_DATA.speechSeconds && this.speechLevels.length ? percentile(this.speechLevels, 0.9) : null;
  }

  syllablesPerSecond(): number | null {
    const talk = this.talkSeconds + (this.boutStart !== null ? Math.max(0, this.lastSpeechT - this.boutStart) : 0);
    return talk >= MIN_DATA.talkSeconds ? this.syllables / talk : null;
  }

  /** Robust pitch spread: (90th - 10th percentile) / 2.56, which equals the standard deviation for a normal spread. */
  pitchSpreadSemitones(): number | null {
    if (this.pitchSt.length < MIN_DATA.pitchFrames) return null;
    const cleaned = medianFilter3(foldOctaveErrors(this.pitchSt));
    return (percentile(cleaned, 0.9) - percentile(cleaned, 0.1)) / 2.56;
  }
}

export function percentile(values: number[], p: number): number {
  const s = [...values].sort((a, b) => a - b);
  const i = (s.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}

function medianFilter3(v: number[]): number[] {
  return v.map((x, i) => (i === 0 || i === v.length - 1 ? x : [v[i - 1], x, v[i + 1]].sort((a, b) => a - b)[1]));
}

/**
 * Pitch trackers sometimes jump exactly an octave (12 semitones). A real
 * voice glides; it does not leap an octave in one 30 ms step. So a reading
 * that sits 9.5 to 14.5 semitones from the local median AND jumped that far
 * from the previous reading is moved back an octave. Genuine wide swings
 * build up gradually, so they are kept and lively voices are not clipped.
 */
export function foldOctaveErrors(v: number[], window = 15): number[] {
  const out: number[] = [];
  for (let i = 0; i < v.length; i++) {
    const recent = out.slice(Math.max(0, out.length - window));
    const ahead = v.slice(i + 1, i + 1 + Math.floor(window / 2));
    const local = recent.concat(ahead);
    if (!local.length) {
      out.push(v[i]);
      continue;
    }
    const m = percentile(local, 0.5);
    let x = v[i];
    const d = x - m;
    const prev = out[out.length - 1];
    // Both signs of an octave error: about 12 semitones from the local median,
    // and a sudden jump from the previous reading. A real glide has neither.
    if (Math.abs(d) >= 9.5 && Math.abs(d) <= 14.5 && prev !== undefined && Math.abs(x - prev) > 9.5) x -= 12 * Math.sign(d);
    out.push(x);
  }
  return out;
}

/**
 * Fundamental frequency of a voice slice by normalised autocorrelation.
 * Returns null when the slice is too quiet or not periodic enough to be voiced.
 * Searches 60-400 Hz, which covers deep adult voices up to children's voices.
 */
export function detectPitch(buf: Float32Array, sampleRate: number, minHz = 60, maxHz = 400): number | null {
  const n = buf.length;
  let energy = 0;
  for (let i = 0; i < n; i++) energy += buf[i] * buf[i];
  if (energy / n < 1e-6) return null;
  const minLag = Math.floor(sampleRate / maxHz);
  const maxLag = Math.min(Math.floor(sampleRate / minHz), n - 1);
  let bestLag = -1;
  let bestR = 0;
  // Prefix sums of x^2 give each lag's two energies in O(1), so the whole search is O(n * lags).
  const sq = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) sq[i + 1] = sq[i] + buf[i] * buf[i];
  const r = new Float64Array(maxLag + 2);
  // One lag either side of the range so a peak sitting right on the edge is still found.
  for (let lag = Math.max(1, minLag - 1); lag <= maxLag + 1 && lag < n; lag++) {
    let sum = 0;
    const m = n - lag;
    for (let i = 0; i < m; i++) sum += buf[i] * buf[i + lag];
    // Normalised: r = sum(x[i] x[i+lag]) / sqrt(sum(x[i]^2) * sum(x[i+lag]^2)), so r = 1 for a perfect repeat.
    const e1 = sq[m];
    const e2 = sq[n] - sq[lag];
    r[lag] = sum / Math.sqrt(e1 * e2 || 1);
  }
  // First strong peak, not the global maximum, to avoid picking an octave too low.
  let globalMax = 0;
  for (let lag = minLag; lag <= maxLag; lag++) globalMax = Math.max(globalMax, r[lag]);
  if (globalMax < 0.6) return null;
  // Then the true top of that peak's lobe: noise adds small ripples on the
  // slope, so take the highest point until the curve falls well away again.
  let start = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (r[lag] >= 0.9 * globalMax) {
      start = lag;
      break;
    }
  }
  if (start >= 0) {
    for (let lag = start; lag <= maxLag && r[lag] >= 0.5 * globalMax; lag++) {
      if (r[lag] > bestR) {
        bestR = r[lag];
        bestLag = lag;
      }
    }
  }
  if (bestLag < 0 || bestR < 0.6) return null;
  // Parabolic interpolation around the peak for sub-sample accuracy.
  const a = r[bestLag - 1];
  const b = r[bestLag];
  const c = r[bestLag + 1];
  const denom = a - 2 * b + c;
  const shift = denom ? (0.5 * (a - c)) / denom : 0;
  return sampleRate / (bestLag + shift);
}

/* ------------------------------------------------------------------ */
/* Response speed                                                      */
/* ------------------------------------------------------------------ */

export function medianResponseSeconds(ms: number[]): number | null {
  return ms.length >= MIN_DATA.answers ? percentile(ms, 0.5) / 1000 : null;
}

/** Response speed is reversed: a long time means Low (patience), a short time High (action). */
export const responseLevel = (sec: number | null): Level | null =>
  sec === null ? null : sec > THRESHOLDS.responseSec[1] ? 1 : sec > THRESHOLDS.responseSec[0] ? 2 : 3;
