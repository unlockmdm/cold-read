/**
 * Scoring and rule-based personalization (PRD sections 5 and 6).
 * Pure functions: no React, no browser APIs. Covered by scoring.test.ts.
 */
import {
  ARCHETYPES,
  BEHAVIOR_META,
  BEHAVIOR_ORDER,
  PERSONALIZATION,
  type ArchetypeKey,
  type BehaviorKey,
  type BehaviorScores,
} from '../content';
import { THRESHOLDS, band, responseLevel } from './behaviorFeatures';

/** One slot per question, 1-5, null until answered. */
export type Responses = (number | null)[];

export interface ArchetypeResult {
  scores: Record<ArchetypeKey, number>;
  winnerKey: ArchetypeKey;
}

/** Archetype from Q5-Q8 only. E = Q5, A = Q6, F = Q7, J = Q8. Ties go to the earlier archetype. */
export function computeArchetype(responses: Responses): ArchetypeResult {
  const [E, A, F, J] = [4, 5, 6, 7].map((i) => responses[i] ?? 3);
  const scores: Record<ArchetypeKey, number> = {
    wildcard: E - 3 + (A - 3) + 0.7 * (3 - J),
    wandering: F - 3 + (3 - J) + 0.3 * (3 - E),
    curious: 3 - E + (3 - A) + 0.3 * (J - 3),
    planner: J - 3 + (3 - F) + 0.7 * (A - 3),
    comfort: F - 3 + (3 - A) + 0.5 * (3 - E),
  };
  let winnerKey = ARCHETYPES[0].key;
  let winnerScore = -Infinity;
  for (const a of ARCHETYPES) {
    if (scores[a.key] > winnerScore + 1e-9) {
      winnerScore = scores[a.key];
      winnerKey = a.key;
    }
  }
  return { scores, winnerKey };
}

/**
 * The same formulas as computeArchetype, written as one weight per question
 * (Q5-Q8, index 4-7): each answer adds weight x (answer - 3) to a type.
 * Used to show which answers gave the winning type its points.
 */
export const ARCHETYPE_WEIGHTS: Record<ArchetypeKey, [number, number, number, number]> = {
  wildcard: [1, 1, 0, -0.7],
  wandering: [-0.3, 0, 1, -1],
  curious: [-1, -1, 0, 0.3],
  planner: [0, 0.7, -1, 1],
  comfort: [-0.5, -1, 1, 0],
};

export interface Contribution {
  /** Question index, 4-7. */
  q: number;
  /** The visitor's answer, 1-5. */
  answer: number;
  /** Points this answer gave the type (can be negative or zero). */
  points: number;
}

/** How each of Q5-Q8 moved one type's score. The points add up to that type's score. */
export function archetypeContributions(responses: Responses, key: ArchetypeKey): Contribution[] {
  return ARCHETYPE_WEIGHTS[key].map((w, i) => {
    const answer = responses[4 + i] ?? 3;
    return { q: 4 + i, answer, points: w * (answer - 3) };
  });
}

/**
 * Q1-Q4: the answer furthest from 3 (ties: lowest question number) adds its
 * high (4-5) or low (1-2) line. All 3s add nothing.
 */
export function personalizationSentence(q1to4: (number | null | undefined)[]): string | null {
  let bestIdx = -1;
  let bestDist = 0;
  for (let i = 0; i < 4; i++) {
    const v = q1to4[i];
    if (v == null) continue;
    const d = Math.abs(v - 3);
    if (d > bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  if (bestIdx === -1) return null;
  return (q1to4[bestIdx] as number) > 3 ? PERSONALIZATION[bestIdx].high : PERSONALIZATION[bestIdx].low;
}

/**
 * The (up to) two observed categories furthest from moderate (2), ties in
 * category order. Missing categories are skipped. Shared by the fortune text
 * and the "Used most" tags on the behaviour screen, so they always agree.
 */
export function usedBehaviorCategories(behav: Partial<BehaviorScores> | null | undefined): BehaviorKey[] {
  if (!behav) return [];
  return BEHAVIOR_ORDER.map((key) => ({ key, score: behav[key] }))
    .filter((e): e is { key: BehaviorKey; score: 1 | 2 | 3 } => e.score != null)
    .sort((a, b) => Math.abs(b.score - 2) - Math.abs(a.score - 2))
    .slice(0, 2)
    .map((e) => e.key);
}

/** PRD 6.4 words woven into the fortune. Never states a score. */
export function behaviorThemes(behav: Partial<BehaviorScores> | null | undefined): string[] {
  return usedBehaviorCategories(behav).map((key) => {
    const word = BEHAVIOR_META[key].words[(behav![key] as number) - 1];
    return key === 'responseSpeed'
      ? `Themes of ${word} are shaping what's ahead.`
      : `There's a ${word} quality moving through you right now.`;
  });
}

/* ------------------------------------------------------------------ */
/* Measured metrics -> 1-3 scores (formulas in behaviorFeatures.ts)    */
/* ------------------------------------------------------------------ */

/** One number per category, or null when there was not enough data to measure it. */
export interface BehaviorMetrics {
  /** Share of time the torso was moving, 0-1. */
  bodyMovingShare: number | null;
  /** Share of time a hand was gesturing, 0-1. */
  handGestureShare: number | null;
  /** Expression changes per minute. */
  faceEventsPerMin: number | null;
  /** Syllables per second of talking time. */
  syllablesPerSec: number | null;
  /** Average speech level, dBFS. */
  speechDb: number | null;
  /** Pitch spread, semitones. */
  pitchSpreadSt: number | null;
  /** Median seconds to answer a question. */
  responseSec: number | null;
}

export const NO_METRICS: BehaviorMetrics = {
  bodyMovingShare: null, handGestureShare: null, faceEventsPerMin: null, syllablesPerSec: null,
  speechDb: null, pitchSpreadSt: null, responseSec: null,
};

/** PRD 6.3: each metric is cut into Low / Moderate / High by two thresholds. */
export function scoreBehavior(m: BehaviorMetrics): BehaviorScores {
  return {
    bodyMovement: band(m.bodyMovingShare, THRESHOLDS.bodyMovingShare),
    handMovements: band(m.handGestureShare, THRESHOLDS.handGestureShare),
    facialExpressiveness: band(m.faceEventsPerMin, THRESHOLDS.faceEventsPerMin),
    speakingSpeed: band(m.syllablesPerSec, THRESHOLDS.syllablesPerSec),
    speakingVolume: band(m.speechDb, THRESHOLDS.speechDb),
    tone: band(m.pitchSpreadSt, THRESHOLDS.pitchSpreadSt),
    responseSpeed: responseLevel(m.responseSec),
  };
}
