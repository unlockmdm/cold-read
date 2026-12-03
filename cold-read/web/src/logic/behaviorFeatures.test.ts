/**
 * Pressure tests for the behaviour maths. Every test builds a synthetic
 * signal whose true answer is known in advance (a voice at exactly 180 Hz,
 * exactly 4 syllables a second, a body that moves exactly 30% of the time),
 * adds realistic noise and jitter, and checks the measurement against the
 * truth. Random sweeps use a fixed seed so failures are reproducible.
 */
import { describe, expect, it } from 'vitest';
import {
  FaceTracker,
  MotionTracker,
  THRESHOLDS,
  VoiceTracker,
  band,
  detectPitch,
  medianResponseSeconds,
  percentile,
  responseLevel,
  type Pt,
  type VisionFrame,
} from './behaviorFeatures';

/* ---------- seeded randomness ---------- */

/** Set STRESS_SEED to rerun every random scenario with fresh data. */
const SEED_OFFSET = Number(process.env.STRESS_SEED ?? 0) * 7919;

function rng(seed: number) {
  let a = (seed + SEED_OFFSET) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(r: () => number) {
  const u = Math.max(r(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

/* ================================================================== */
/* Pitch                                                               */
/* ================================================================== */

function harmonic(f0: number, sr: number, n: number, harmonics: number[], phase: number[], noise = 0, r = rng(1)) {
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = 0;
    harmonics.forEach((amp, k) => (v += amp * Math.sin((2 * Math.PI * f0 * (k + 1) * i) / sr + phase[k])));
    b[i] = v * 0.2 + noise * gauss(r);
  }
  return b;
}
const relErr = (a: number, b: number) => Math.abs(a - b) / b;

describe('detectPitch (normalised autocorrelation)', () => {
  it('finds pure tones from 75 to 400 Hz within 0.3%, at 44.1 and 48 kHz', () => {
    for (const sr of [44100, 48000]) {
      for (let f = 75; f <= 400; f += 5) {
        const p = detectPitch(harmonic(f, sr, 2048, [1], [0.3]), sr);
        expect(p, `${f} Hz @ ${sr}`).not.toBeNull();
        expect(relErr(p!, f), `${f} Hz @ ${sr}`).toBeLessThan(0.003);
      }
    }
  });

  it('finds voice-like harmonic sounds within 1% (300 random voices)', () => {
    const r = rng(7);
    for (let trial = 0; trial < 300; trial++) {
      const f0 = 80 + r() * 270;
      const amps = [1, 0.7, 0.5, 0.35, 0.25, 0.18].map((a) => a * (0.6 + 0.8 * r()));
      const ph = amps.map(() => r() * 2 * Math.PI);
      const p = detectPitch(harmonic(f0, 48000, 2048, amps, ph), 48000);
      expect(p, `trial ${trial} f0 ${f0.toFixed(1)}`).not.toBeNull();
      expect(relErr(p!, f0), `trial ${trial} f0 ${f0.toFixed(1)}`).toBeLessThan(0.01);
    }
  });

  it('finds the pitch even when the fundamental itself is missing (phone-like audio)', () => {
    const r = rng(11);
    for (let trial = 0; trial < 100; trial++) {
      const f0 = 90 + r() * 200;
      const amps = [0, 0.8, 0.6, 0.5, 0.3, 0.2];
      const p = detectPitch(harmonic(f0, 48000, 2048, amps, amps.map(() => r() * 6.28)), 48000);
      expect(p).not.toBeNull();
      expect(relErr(p!, f0)).toBeLessThan(0.01);
    }
  });

  it.each([10, 5])('with noise only %s dB below the voice: under 1%% wrong answers', (snrDb) => {
    const r = rng(3 + snrDb);
    let wrong = 0;
    let found = 0;
    const N = 300;
    for (let trial = 0; trial < N; trial++) {
      const f0 = 80 + r() * 270;
      const amps = [1, 0.6, 0.4, 0.3];
      const clean = harmonic(f0, 48000, 2048, amps, amps.map(() => r() * 6.28));
      let pow = 0;
      for (const v of clean) pow += v * v;
      const noiseRms = Math.sqrt(pow / clean.length) / Math.sqrt(10 ** (snrDb / 10));
      const noisy = clean.map((v) => v + noiseRms * gauss(r));
      const p = detectPitch(noisy, 48000);
      if (p === null) continue;
      found++;
      if (relErr(p, f0) > 0.03) wrong++;
    }
    expect(found / N).toBeGreaterThan(0.95);
    expect(wrong / N).toBeLessThan(0.01);
  });

  it('says "no pitch" for silence and for white noise (not a voice)', () => {
    expect(detectPitch(new Float32Array(2048), 48000)).toBeNull();
    const r = rng(5);
    let nulls = 0;
    for (let trial = 0; trial < 200; trial++) {
      const b = new Float32Array(2048).map(() => 0.1 * gauss(r));
      if (detectPitch(b, 48000) === null) nulls++;
    }
    expect(nulls / 200).toBeGreaterThan(0.97);
  });
});

/* ================================================================== */
/* Voice: end-to-end through real audio                                */
/* ================================================================== */

interface SpeechSpec {
  seconds: number;
  /** Syllables per second while talking. */
  rate: number;
  /** Peak level of the voice, dBFS. */
  peakDb: number;
  /** Envelope floor inside a syllable gap, 0-1 of peak amplitude (0.15 = -16 dB dips). */
  dip?: number;
  /** Background noise, dBFS. */
  noiseDb?: number;
  /** Silence between talking bouts, and bout length, in seconds. */
  boutS?: number;
  gapS?: number;
  /** Pitch: centre Hz and spread in semitones (AR(1) contour). */
  f0?: number;
  spreadSt?: number;
  seed?: number;
}

/**
 * Builds real audio samples (a harmonic voice with a syllable envelope, plus
 * room noise), slices it exactly like sensors.ts does (2048-sample window
 * every 30 ms), runs detectPitch and feeds the VoiceTracker.
 */
function runSpeech(spec: SpeechSpec) {
  const sr = 48000;
  const r = rng(spec.seed ?? 1);
  const n = Math.round(spec.seconds * sr);
  const x = new Float32Array(n);
  const peak = 10 ** (spec.peakDb / 20) * Math.SQRT2; // sine peak for that rms
  const noise = 10 ** ((spec.noiseDb ?? -60) / 20);
  const dip = spec.dip ?? 0.15;
  const bout = spec.boutS ?? Infinity;
  const gap = spec.gapS ?? 0;
  // Pitch contour: AR(1) in semitones, updated every 10 ms, stationary std = spreadSt.
  const rho = 0.97;
  let z = 0;
  let phase = 0;
  let syllables = 0;
  let talkTime = 0;
  let lastSyl = -1;
  const trueSt: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % 480 === 0) z = rho * z + Math.sqrt(1 - rho * rho) * gauss(r);
    const f0 = (spec.f0 ?? 150) * 2 ** (((spec.spreadSt ?? 2) * z) / 12);
    phase += (2 * Math.PI * f0) / sr;
    // Half a second of room tone first, then bouts of talking separated by gaps.
    const u = t - 0.5;
    const cyc = u % (bout + gap);
    const talking = u >= 0 && cyc < bout;
    let env = 0;
    if (talking) {
      const sylPhase = (cyc * spec.rate) % 1;
      env = dip + (1 - dip) * Math.sin(Math.PI * sylPhase) ** 2;
      const key = Math.floor(u / (bout + gap)) * 1e6 + Math.floor(cyc * spec.rate);
      if (key !== lastSyl) {
        syllables++;
        lastSyl = key;
      }
      talkTime += 1 / sr;
      if (i % 480 === 0) trueSt.push(12 * Math.log2(f0 / 100));
    }
    const voice = Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.3 * Math.sin(3 * phase);
    x[i] = (env * peak * voice) / 1.18 + noise * gauss(r);
  }
  const v = new VoiceTracker();
  const hop = Math.round(0.03 * sr);
  for (let end = 2048; end <= n; end += hop) {
    const buf = x.subarray(end - 2048, end);
    let sum = 0;
    for (let i = 1024; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / 1024);
    v.add({ t: end / sr, rms, pitchHz: rms > 0.003 ? detectPitch(buf, sr) : null });
  }
  const trueSpread = (percentile(trueSt, 0.9) - percentile(trueSt, 0.1)) / 2.56;
  return { v, trueRate: syllables / Math.max(talkTime, 1e-9), trueSpread };
}

describe('speaking speed (syllables per second of talking time)', () => {
  it.each([2, 2.5, 3, 4, 5, 6])('measures %s syllables/s within 10%', (rate) => {
    const { v, trueRate } = runSpeech({ seconds: 14, rate, peakDb: -24, seed: rate * 10 });
    expect(relErr(v.syllablesPerSecond()!, trueRate)).toBeLessThan(0.1);
  });

  it('still works with shallow syllable dips (-10 dB) and a noisy room (-45 dBFS)', () => {
    for (const rate of [2.5, 4, 5.5]) {
      const { v, trueRate } = runSpeech({ seconds: 14, rate, peakDb: -22, dip: 0.32, noiseDb: -45, seed: 99 });
      expect(relErr(v.syllablesPerSecond()!, trueRate), `rate ${rate}`).toBeLessThan(0.12);
    }
  });

  it('counts talking time across bouts and not the long silences between them', () => {
    const { v, trueRate } = runSpeech({ seconds: 24, rate: 4, peakDb: -24, boutS: 3, gapS: 3, seed: 4 });
    expect(relErr(v.syllablesPerSecond()!, trueRate)).toBeLessThan(0.12);
  });

  it('does not depend on how loud the person is', () => {
    const quiet = runSpeech({ seconds: 12, rate: 4, peakDb: -40, noiseDb: -70, seed: 8 }).v.syllablesPerSecond()!;
    const loud = runSpeech({ seconds: 12, rate: 4, peakDb: -18, noiseDb: -70, seed: 8 }).v.syllablesPerSecond()!;
    expect(relErr(quiet, loud)).toBeLessThan(0.05);
  });

  it('a silent room gives no speech data at all (category ignored)', () => {
    const v = new VoiceTracker();
    const r = rng(2);
    for (let i = 0; i < 1000; i++) v.add({ t: i * 0.03, rms: 10 ** (-55 / 20) * (1 + 0.2 * gauss(r)), pitchHz: null });
    expect(v.speechDb()).toBeNull();
    expect(v.syllablesPerSecond()).toBeNull();
    expect(v.pitchSpreadSemitones()).toBeNull();
  });
});

describe('speaking volume (speech level in dBFS)', () => {
  it('moves dB for dB with the real voice level, and ignores silence between words', () => {
    const levels = [-42, -34, -26, -18];
    const measured = levels.map((db) => runSpeech({ seconds: 10, rate: 3.5, peakDb: db, boutS: 2, gapS: 2, noiseDb: -65, seed: 5 }).v.speechDb()!);
    for (let i = 1; i < levels.length; i++) {
      expect(Math.abs(measured[i] - measured[i - 1] - 8)).toBeLessThan(1);
    }
  });

  it('a steady voice at a known level reads within 1.5 dB of it', () => {
    // dip = 1 makes the envelope flat, so the true speech level is exactly peakDb.
    const m = runSpeech({ seconds: 6, rate: 4, peakDb: -30, dip: 1, boutS: 1, gapS: 0.6, noiseDb: -70, seed: 6 }).v.speechDb()!;
    expect(Math.abs(m - -30)).toBeLessThan(1.5);
  });
});

describe('tone (pitch spread in semitones)', () => {
  it.each([0.5, 1, 2, 3, 5])('recovers a true spread of %s semitones within 20% (direct pitch feed)', (sigma) => {
    const r = rng(Math.round(sigma * 100));
    const v = new VoiceTracker();
    let z = 0;
    for (let i = 0; i < 4000; i++) {
      z = 0.9 * z + Math.sqrt(1 - 0.81) * gauss(r);
      // Alternate a little: speech level, with one quiet frame in five as the gap between words.
      const quiet = i % 5 === 0;
      v.add({ t: i * 0.03, rms: quiet ? 0.0005 : 0.05, pitchHz: quiet ? null : 140 * 2 ** ((sigma * z) / 12) });
    }
    expect(relErr(v.pitchSpreadSemitones()!, sigma)).toBeLessThan(0.2);
  });

  it('is not fooled by octave errors in 5% of frames', () => {
    const r = rng(42);
    const v = new VoiceTracker();
    let z = 0;
    for (let i = 0; i < 4000; i++) {
      z = 0.9 * z + Math.sqrt(1 - 0.81) * gauss(r);
      let f = 160 * 2 ** ((2 * z) / 12);
      if (r() < 0.05) f *= r() < 0.5 ? 2 : 0.5;
      const quiet = i % 5 === 0;
      v.add({ t: i * 0.03, rms: quiet ? 0.0005 : 0.05, pitchHz: quiet ? null : f });
    }
    expect(relErr(v.pitchSpreadSemitones()!, 2)).toBeLessThan(0.2);
  });

  it.each([0.8, 2, 3.5, 5])('end to end through audio: a voice with %s semitones of spread is measured within 12%%', (spreadSt) => {
    const { v, trueSpread } = runSpeech({ seconds: 14, rate: 3.5, peakDb: -24, spreadSt, noiseDb: -50, seed: 21 });
    expect(relErr(v.pitchSpreadSemitones()!, trueSpread)).toBeLessThan(0.12);
  });

  it('end to end: a monotone voice reads Low and a lively one High', () => {
    const flat = runSpeech({ seconds: 20, rate: 3.5, peakDb: -24, spreadSt: 0.8, seed: 22 }).v.pitchSpreadSemitones()!;
    const lively = runSpeech({ seconds: 20, rate: 3.5, peakDb: -24, spreadSt: 6, seed: 22 }).v.pitchSpreadSemitones()!;
    expect(band(flat, THRESHOLDS.pitchSpreadSt)).toBe(1);
    expect(band(lively, THRESHOLDS.pitchSpreadSt)).toBe(3);
  });

  it('the spread is the same for a high and a low voice (semitones are relative)', () => {
    const low = runSpeech({ seconds: 14, rate: 3.5, peakDb: -24, f0: 100, spreadSt: 3, seed: 30 });
    const high = runSpeech({ seconds: 14, rate: 3.5, peakDb: -24, f0: 230, spreadSt: 3, seed: 30 });
    expect(relErr(low.v.pitchSpreadSemitones()!, low.trueSpread)).toBeLessThan(0.12);
    expect(relErr(high.v.pitchSpreadSemitones()!, high.trueSpread)).toBeLessThan(0.12);
  });
});

/* ================================================================== */
/* Face                                                                */
/* ================================================================== */

const FACE_CHANNELS = {
  smile: ['mouthSmileLeft', 'mouthSmileRight'],
  browRaise: ['browInnerUp', 'browOuterUpLeft', 'browOuterUpRight'],
  frown: ['mouthFrownLeft', 'mouthFrownRight'],
  browLower: ['browDownLeft', 'browDownRight'],
  eyesWide: ['eyeWideLeft', 'eyeWideRight'],
};
const ALL_KEYS = [...Object.values(FACE_CHANNELS).flat(), 'jawOpen', 'mouthFunnel', 'mouthPucker', 'eyeBlinkLeft', 'eyeBlinkRight', 'mouthClose'];

interface FaceEvent {
  start: number;
  dur: number;
  channel: keyof typeof FACE_CHANNELS;
  amp: number;
}

function runFace(opts: { seconds: number; fps: number; events?: FaceEvent[]; noise?: number; resting?: Record<string, number>; talk?: boolean; seed?: number }) {
  const r = rng(opts.seed ?? 1);
  const f = new FaceTracker();
  for (let i = 0; i < opts.seconds * opts.fps; i++) {
    const t = i / opts.fps;
    const blend: Record<string, number> = {};
    for (const k of ALL_KEYS) blend[k] = Math.max(0, (opts.resting?.[k] ?? 0.05) + (opts.noise ?? 0.03) * gauss(r));
    for (const e of opts.events ?? []) {
      // Smooth rise and fall over 150 ms, like a real expression.
      const ramp = Math.min(1, Math.max(0, Math.min(t - e.start, e.start + e.dur - t) / 0.15));
      for (const k of FACE_CHANNELS[e.channel]) blend[k] += e.amp * ramp;
    }
    if (opts.talk) {
      blend.jawOpen = 0.5 * Math.abs(Math.sin(t * 14));
      blend.mouthFunnel = 0.3 * Math.abs(Math.sin(t * 9));
      blend.mouthPucker = 0.3 * Math.abs(Math.cos(t * 11));
    }
    if (t % 4 < 0.15) blend.eyeBlinkLeft = blend.eyeBlinkRight = 0.95;
    f.add(t, blend);
  }
  return f;
}

function randomEvents(r: () => number, count: number, seconds: number): FaceEvent[] {
  const ch = Object.keys(FACE_CHANNELS) as (keyof typeof FACE_CHANNELS)[];
  // Evenly spaced slots with jitter, so events never overlap.
  const slot = seconds / count;
  return Array.from({ length: count }, (_, i) => ({
    start: i * slot + 0.5 + r() * (slot - 4),
    dur: 0.6 + r() * 2.4,
    channel: ch[Math.floor(r() * ch.length)],
    amp: 0.3 + r() * 0.35,
  }));
}

describe('facial expressiveness (expression changes per minute)', () => {
  it('counts exactly the expressions that happened (200 random sessions, 1-12 expressions each)', () => {
    const r = rng(13);
    for (let trial = 0; trial < 200; trial++) {
      const count = 1 + Math.floor(r() * 12);
      const f = runFace({ seconds: 90, fps: 6.67, events: randomEvents(r, count, 90), seed: trial });
      expect(f.events, `trial ${trial}`).toBe(count);
    }
  });

  it('a still, neutral face counts zero, even with noisy tracking', () => {
    expect(runFace({ seconds: 120, fps: 6.67, noise: 0.04 }).events).toBe(0);
  });

  it('a face that is always smiling (or always serious) is its own baseline: zero', () => {
    const resting = { mouthSmileLeft: 0.6, mouthSmileRight: 0.6, browDownLeft: 0.4, browDownRight: 0.4 };
    expect(runFace({ seconds: 120, fps: 6.67, resting }).events).toBe(0);
  });

  it('talking and blinking are not counted as expressions', () => {
    expect(runFace({ seconds: 120, fps: 6.67, talk: true }).events).toBe(0);
  });

  it('gives the same answer at 5 and 10 frames per second', () => {
    const events = randomEvents(rng(77), 8, 90);
    expect(runFace({ seconds: 90, fps: 5, events }).events).toBe(8);
    expect(runFace({ seconds: 90, fps: 10, events }).events).toBe(8);
  });

  it('turns counts into a per-minute rate and bands it', () => {
    const f = runFace({ seconds: 60, fps: 6.67, events: randomEvents(rng(2), 3, 60) });
    expect(f.eventsPerMinute()!).toBeCloseTo(3, 1);
    expect(band(f.eventsPerMinute(), THRESHOLDS.faceEventsPerMin)).toBe(2);
  });

  it('needs at least 10 seconds of face before it scores', () => {
    expect(runFace({ seconds: 5, fps: 6.67 }).eventsPerMinute()).toBeNull();
  });
});

/* ================================================================== */
/* Body and hands                                                      */
/* ================================================================== */

interface MotionSpec {
  seconds: number;
  fps: number;
  /** Per-landmark jitter, in image heights. */
  jitter: number;
  /** Fraction of time the torso is swaying, and the sway speed in shoulder widths per second. */
  moveShare?: number;
  moveSpeed?: number;
  /** Fraction of time a hand is gesturing (waving at 1.5 Hz, 0.4 shoulder widths amplitude). */
  gestureShare?: number;
  handsVisible?: boolean;
  /** Probability per frame that hand detection drops out. */
  handFlicker?: number;
  /** Whole-scene scale and offset (person nearer/further, off centre). */
  scale?: number;
  offset?: Pt;
  useFace?: boolean;
  seed?: number;
}

/** Builds pose/hand frames with known movement and returns the tracker plus the true shares. */
function runMotion(spec: MotionSpec) {
  const r = rng(spec.seed ?? 1);
  const k = spec.scale ?? 1;
  const off = spec.offset ?? { x: 0, y: 0 };
  const S = 0.3 * k; // shoulder width in image heights
  const tr = new MotionTracker();
  // Alternate still and moving segments of random length so the true share is exact.
  const segs: { moving: boolean; until: number }[] = [];
  let t0 = 0;
  const share = spec.moveShare ?? 0;
  while (t0 < spec.seconds) {
    const len = 1 + r() * 3;
    const moving = share > 0 && r() < share;
    t0 += len;
    segs.push({ moving, until: t0 });
  }
  const gSegs: { on: boolean; until: number }[] = [];
  t0 = 0;
  while (t0 < spec.seconds) {
    const len = 1 + r() * 3;
    t0 += len;
    gSegs.push({ on: (spec.gestureShare ?? 0) > 0 && r() < (spec.gestureShare ?? 0), until: t0 });
  }
  let x = 0;
  let trueMoving = 0;
  let trueGesture = 0;
  let dir = 1;
  const dt = 1 / spec.fps;
  for (let i = 0; i < spec.seconds * spec.fps; i++) {
    const t = i * dt;
    const moving = segs.find((s) => t < s.until)?.moving ?? false;
    const gesturing = gSegs.find((s) => t < s.until)?.on ?? false;
    if (moving) {
      x += dir * (spec.moveSpeed ?? 0.4) * S * dt;
      if (Math.abs(x) > 0.5 * S) dir = -dir;
      trueMoving += dt;
    }
    if (gesturing) trueGesture += dt;
    const j = () => spec.jitter * k * gauss(r);
    const cx = 0.65 * k + off.x + x;
    const cy = 0.6 * k + off.y;
    const handX = cx - 0.35 * S + (gesturing ? 0.4 * S * Math.sin(2 * Math.PI * 1.5 * t) : 0);
    const handY = cy + 0.5 * S;
    const showHands = (spec.handsVisible ?? true) && !(spec.handFlicker && r() < spec.handFlicker);
    const f: VisionFrame = {
      t,
      shoulders: spec.useFace ? null : [{ x: cx - S / 2 + j(), y: cy + j() }, { x: cx + S / 2 + j(), y: cy + j() }],
      hands: showHands ? [{ x: handX + j(), y: handY + j() }, { x: cx + 0.35 * S + j(), y: handY + j() }] : [],
      face: spec.useFace ? { center: { x: cx + j(), y: cy - 0.4 * S + j() }, width: S / 2.8, blend: {} } : null,
    };
    tr.add(f);
  }
  return { tr, trueMoving: trueMoving / spec.seconds, trueGesture: trueGesture / spec.seconds };
}

describe('body movement (share of time moving)', () => {
  it('a still person reads as still despite tracking jitter', () => {
    for (const jitter of [0.002, 0.004, 0.006]) {
      const { tr } = runMotion({ seconds: 120, fps: 6.67, jitter, seed: Math.round(jitter * 1e4) });
      expect(tr.bodyMovingShare()!, `jitter ${jitter}`).toBeLessThan(jitter <= 0.004 ? 0.01 : 0.03);
    }
  });

  it('measures the true share of time moving within 0.07 (100 random sessions)', () => {
    const r = rng(17);
    for (let trial = 0; trial < 100; trial++) {
      const moveShare = 0.1 + r() * 0.7;
      const moveSpeed = 0.3 + r() * 0.9;
      const { tr, trueMoving } = runMotion({ seconds: 120, fps: 6.67, jitter: 0.004, moveShare, moveSpeed, seed: 1000 + trial });
      expect(Math.abs(tr.bodyMovingShare()! - trueMoving), `trial ${trial} speed ${moveSpeed.toFixed(2)}`).toBeLessThan(0.07);
    }
  });

  it('gives identical results when the person sits closer, further or off centre', () => {
    const base = runMotion({ seconds: 90, fps: 6.67, jitter: 0.004, moveShare: 0.4, gestureShare: 0.3, seed: 5 }).tr;
    for (const [scale, offset] of [[0.5, { x: 0.2, y: -0.1 }], [1.6, { x: -0.3, y: 0.05 }]] as const) {
      const other = runMotion({ seconds: 90, fps: 6.67, jitter: 0.004, moveShare: 0.4, gestureShare: 0.3, seed: 5, scale, offset }).tr;
      expect(other.bodyMovingShare()!).toBeCloseTo(base.bodyMovingShare()!, 9);
      expect(other.handGestureShare()!).toBeCloseTo(base.handGestureShare()!, 9);
    }
  });

  it('falls back to the face when the shoulders are out of view, with similar results', () => {
    const { tr, trueMoving } = runMotion({ seconds: 120, fps: 6.67, jitter: 0.003, moveShare: 0.4, useFace: true, seed: 9 });
    expect(Math.abs(tr.bodyMovingShare()! - trueMoving)).toBeLessThan(0.06);
  });

  it('works the same at 5 and 10 frames per second', () => {
    const a = runMotion({ seconds: 120, fps: 5, jitter: 0.004, moveShare: 0.4, seed: 12 });
    const b = runMotion({ seconds: 120, fps: 10, jitter: 0.004, moveShare: 0.4, seed: 12 });
    expect(Math.abs(a.tr.bodyMovingShare()! - a.trueMoving)).toBeLessThan(0.06);
    expect(Math.abs(b.tr.bodyMovingShare()! - b.trueMoving)).toBeLessThan(0.06);
  });

  it('needs 10 seconds of the person before it scores', () => {
    expect(runMotion({ seconds: 5, fps: 6.67, jitter: 0.004 }).tr.bodyMovingShare()).toBeNull();
  });
});

describe('hand movements (share of time gesturing)', () => {
  it('resting hands read as minimal, even with flickering detection', () => {
    const { tr } = runMotion({ seconds: 120, fps: 6.67, jitter: 0.004, handFlicker: 0.15, seed: 3 });
    expect(tr.handGestureShare()!).toBeLessThan(0.02);
  });

  it('measures the true share of gesturing within 0.06 (100 random sessions)', () => {
    const r = rng(23);
    for (let trial = 0; trial < 100; trial++) {
      const gestureShare = 0.05 + r() * 0.6;
      const { tr, trueGesture } = runMotion({ seconds: 120, fps: 6.67, jitter: 0.004, gestureShare, seed: 2000 + trial });
      expect(Math.abs(tr.handGestureShare()! - trueGesture), `trial ${trial}`).toBeLessThan(0.06);
    }
  });

  it('hands that never came into view are "not picked up", not "minimal"', () => {
    expect(runMotion({ seconds: 60, fps: 6.67, jitter: 0.004, handsVisible: false }).tr.handGestureShare()).toBeNull();
  });

  it('body sway alone is not counted as hand gestures', () => {
    const { tr } = runMotion({ seconds: 120, fps: 6.67, jitter: 0.004, moveShare: 0.6, moveSpeed: 0.4, seed: 31 });
    expect(tr.handGestureShare()!).toBeLessThan(0.03);
  });
});

/* ================================================================== */
/* Response speed and banding                                          */
/* ================================================================== */

describe('response speed and the Low/Moderate/High cut', () => {
  it('uses the median, so one long pause does not drag the score down', () => {
    expect(medianResponseSeconds([2000, 2500, 2200, 2800, 90000, 2400, 2600, 2300])).toBeCloseTo(2.45, 2);
    expect(responseLevel(2.45)).toBe(3);
  });

  it('needs at least 3 answers', () => {
    expect(medianResponseSeconds([1000, 2000])).toBeNull();
  });

  it('cuts exactly at the thresholds: below lo is Low, lo itself is Moderate, hi itself is High', () => {
    const t: [number, number] = [1, 2];
    expect(band(0.999, t)).toBe(1);
    expect(band(1, t)).toBe(2);
    expect(band(1.999, t)).toBe(2);
    expect(band(2, t)).toBe(3);
    expect(band(null, t)).toBeNull();
    expect(band(NaN, t)).toBeNull();
    expect(responseLevel(7.01)).toBe(1);
    expect(responseLevel(7)).toBe(2);
    expect(responseLevel(3)).toBe(3);
  });

  it('percentile interpolates correctly', () => {
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(percentile([10, 0], 0.1)).toBeCloseTo(1, 9);
  });
});
