/**
 * "Tap a card to hear more" on the two results pages. Each tap sends one
 * small request to the server (/api/explain); Claude writes a short
 * explanation and the server voices it in her ElevenLabs voice.
 *
 * Privacy (README section 16): for the camera, microphone and timer cards only
 * the 1-3 level and the words shown for it leave the browser, never the
 * measured numbers.
 */
import { ARCHETYPES, BEHAVIOR_META, OBS_META, QUIZ, archetypeByKey, type ArchetypeKey, type BehaviorKey, type BehaviorScores } from '../content';
import { MEASURES } from './measures';
import { HAS_SERVER } from './mode';
import { ARCHETYPE_WEIGHTS, type Responses } from './scoring';

export type ExplainRequest =
  | {
      kind: 'behavior';
      category: BehaviorKey;
      label: string;
      sensor: 'camera' | 'microphone' | 'timer';
      howMeasured: string;
      level: 1 | 2 | 3 | null;
      scale: [string, string, string];
      effect: string;
      usedMost: boolean;
      type: string;
    }
  | {
      kind: 'question';
      number: number;
      question: string;
      answer: string;
      position: number;
      points: { type: string; points: number }[];
      winner: string;
    }
  | {
      kind: 'type';
      type: string;
      traits: string;
      description: string;
      total: number;
      winner: string;
      isWinner: boolean;
      totals: { type: string; total: number }[];
    };

export interface Explained {
  text: string;
  audio: { url: string; words: { word: string; start: number; end: number }[] } | null;
}

/** Card names on the "What I noticed" page. */
export const BEHAVIOR_LABEL = (k: BehaviorKey) => (k === 'facialExpressiveness' ? 'Facial expression' : BEHAVIOR_META[k].label);

const HOW: Record<BehaviorKey, string> = {
  bodyMovement: 'The camera watched how much your shoulders moved while you answered.',
  handMovements: 'The camera watched how often your hands moved.',
  facialExpressiveness: 'The camera watched how often your expression changed.',
  speakingSpeed: 'The microphone counted how quickly you spoke.',
  speakingVolume: 'The microphone listened to how loud your voice was.',
  tone: 'The microphone listened to how much your pitch rose and fell.',
  responseSpeed: 'A timer measured how long you took to answer after my question.',
};

const round1 = (n: number) => Math.round(n * 10) / 10;

export function behaviorRequest(key: BehaviorKey, behav: Partial<BehaviorScores> | null, used: BehaviorKey[], typeName: string): ExplainRequest {
  const level = (behav?.[key] ?? null) as 1 | 2 | 3 | null;
  return {
    kind: 'behavior',
    category: key,
    label: BEHAVIOR_LABEL(key),
    sensor: MEASURES[key].source,
    howMeasured: HOW[key],
    level,
    scale: OBS_META[key].seen,
    effect: level ? OBS_META[key].effect[level - 1] : 'Left out of your fortune',
    usedMost: level != null && used.includes(key),
    type: typeName,
  };
}

/** One of questions 5 to 8 (index 4-7). Null if it was not answered. */
export function questionRequest(q: number, responses: Responses, winner: ArchetypeKey | null): ExplainRequest | null {
  const answer = responses[q];
  if (answer == null || q < 4 || q > 7) return null;
  return {
    kind: 'question',
    number: q + 1,
    question: QUIZ[q].prompt,
    answer: QUIZ[q].options[answer - 1],
    position: answer,
    points: ARCHETYPES.map((a) => ({ type: a.name, points: round1(ARCHETYPE_WEIGHTS[a.key][q - 4] * (answer - 3)) })),
    winner: archetypeByKey(winner).name,
  };
}

export function typeRequest(key: ArchetypeKey, scores: Record<ArchetypeKey, number> | null, winner: ArchetypeKey | null): ExplainRequest {
  const a = archetypeByKey(key);
  const win = archetypeByKey(winner);
  return {
    kind: 'type',
    type: a.name,
    traits: a.traits,
    description: a.desc,
    total: round1(scores?.[key] ?? 0),
    winner: win.name,
    isWinner: a.key === win.key,
    totals: ARCHETYPES.map((x) => ({ type: x.name, total: round1(scores?.[x.key] ?? 0) })),
  };
}

const EXPLAIN_TIMEOUT_MS = 25_000;

/** Ask the server to explain one card. Null if it cannot (no server, limit reached, slow, offline). */
export async function fetchExplanation(req: ExplainRequest): Promise<Explained | null> {
  if (!HAS_SERVER) return null;
  try {
    const res = await fetch('/api/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
      signal: AbortSignal.timeout(EXPLAIN_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { text?: string; audio?: string; words?: { word: string; start: number; end: number }[] };
    if (!data.text) return null;
    let audio: Explained['audio'] = null;
    if (data.audio && data.words) {
      const bytes = Uint8Array.from(atob(data.audio), (c) => c.charCodeAt(0));
      audio = { url: URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' })), words: data.words };
    }
    return { text: data.text, audio };
  } catch {
    return null;
  }
}
