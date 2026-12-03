/**
 * How each behaviour category is shown on the "What I noticed" screen: which
 * sensor it came from, the visitor's measured number in plain words, and
 * where that number sits on a Low / Moderate / High scale. The cut points are
 * the same THRESHOLDS the scoring uses, so the picture always matches the score.
 */
import type { BehaviorKey } from '../content';
import { THRESHOLDS } from './behaviorFeatures';
import type { BehaviorMetrics } from './scoring';

export type Source = 'camera' | 'microphone' | 'timer';

export interface Measure {
  source: Source;
  metric: keyof BehaviorMetrics;
  /** The visitor's number, in plain words. */
  describe: (v: number) => string;
  /** Ends of the drawn scale (values outside are pinned to the ends). */
  range: [number, number];
  /** Cut points between Low and Moderate, and Moderate and High. */
  cuts: readonly [number, number];
  /** A bigger number means a lower level (slower answers = Low). */
  reversed?: boolean;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const one = (v: number) => (Math.round(v * 10) / 10).toFixed(1);

export const MEASURES: Record<BehaviorKey, Measure> = {
  bodyMovement: { source: 'camera', metric: 'bodyMovingShare', describe: (v) => `Moving ${pct(v)} of the time`, range: [0, 0.6], cuts: THRESHOLDS.bodyMovingShare },
  handMovements: { source: 'camera', metric: 'handGestureShare', describe: (v) => `Gesturing ${pct(v)} of the time`, range: [0, 0.4], cuts: THRESHOLDS.handGestureShare },
  facialExpressiveness: { source: 'camera', metric: 'faceEventsPerMin', describe: (v) => `${one(v)} expression changes a minute`, range: [0, 8], cuts: THRESHOLDS.faceEventsPerMin },
  speakingSpeed: { source: 'microphone', metric: 'syllablesPerSec', describe: (v) => `${one(v)} syllables a second`, range: [1, 6], cuts: THRESHOLDS.syllablesPerSec },
  speakingVolume: { source: 'microphone', metric: 'speechDb', describe: (v) => `${Math.round(v)} dB on average`, range: [-55, -10], cuts: THRESHOLDS.speechDb },
  tone: { source: 'microphone', metric: 'pitchSpreadSt', describe: (v) => `Pitch moved ${one(v)} semitones`, range: [0, 6], cuts: THRESHOLDS.pitchSpreadSt },
  responseSpeed: { source: 'timer', metric: 'responseSec', describe: (v) => `${one(v)} seconds per answer`, range: [0, 12], cuts: THRESHOLDS.responseSec, reversed: true },
};

/** The sensors in the order shown, with one line on what each one did. */
export const SOURCES: { source: Source; title: string; how: string; keys: BehaviorKey[] }[] = [
  { source: 'camera', title: 'Camera', how: 'Tracked your shoulders, hands and face.', keys: ['bodyMovement', 'handMovements', 'facialExpressiveness'] },
  { source: 'microphone', title: 'Microphone', how: 'Listened to the pace, loudness and pitch of your voice.', keys: ['speakingSpeed', 'speakingVolume', 'tone'] },
  { source: 'timer', title: 'Timer', how: 'Timed each answer from the end of my question.', keys: ['responseSpeed'] },
];

/**
 * Where a value sits on the drawn scale, 0 (left) to 1 (right). Low, Moderate
 * and High each get an equal third. The dot is kept inside the level's own
 * third, so a value right on a cut point never looks like the wrong level.
 */
export function scalePosition(m: Measure, v: number, level: 1 | 2 | 3): number {
  const [min, max] = m.range;
  const [lo, hi] = m.cuts;
  const part = (x: number, a: number, b: number, from: number) => from + Math.min(1, Math.max(0, (x - a) / (b - a))) / 3;
  let p = v < lo ? part(v, min, lo, 0) : v < hi ? part(v, lo, hi, 1 / 3) : part(v, hi, max, 2 / 3);
  if (m.reversed) p = 1 - p;
  const start = (level - 1) / 3;
  return Math.min(start + 1 / 3 - 0.03, Math.max(start + 0.03, p));
}
