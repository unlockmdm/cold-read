/**
 * THE BACKEND SEAM (README sections 7 and 13).
 *
 * buildReadingContext() shapes the exact handoff object (PRD 6.6).
 * requestReading() turns it into { fortuneText, advice }.
 *
 * requestReading() POSTs the context to the server (/api/reading, or
 * VITE_READING_API if set), where Claude writes a fresh fortune for this
 * visitor. Only if that fails (offline, timeout, malformed reply) does it fall
 * back to the rule-based text below, so a visitor always gets a reading.
 *
 * Privacy: only the 1-3 behaviour scores leave the browser, never audio or video.
 */
import { CARDS, type Archetype, type ArchetypeKey, type BehaviorKey, type BehaviorScores, type DrawnCard } from '../content';
import { behaviorThemes, personalizationSentence, type Responses } from './scoring';
import { HAS_SERVER } from './mode';

export interface ReadingContext {
  archetype: { key: ArchetypeKey; name: string; baseFortune: string; advice: string };
  quizResponses: Record<string, number | null>;
  /** Only categories that were actually observed. Never contains null. */
  behaviorScores: Partial<Record<BehaviorKey, 1 | 2 | 3>>;
  weighting: { quiz: number; behavior: number };
  cards: { name: string; theme: string }[];
}

export interface Reading {
  fortuneText: string;
  advice: string;
  /** Optional: which behaviour categories the model leaned on (for the "Used most" tags). */
  usedCategories?: BehaviorKey[];
  source: 'rules' | 'api';
}

export function buildReadingContext(
  archetype: Archetype,
  responses: Responses,
  behav: BehaviorScores | null,
  /** The cards actually drawn. Defaults to the prototype's fixed three. */
  cards: DrawnCard[] = CARDS,
): ReadingContext {
  const quizResponses: Record<string, number | null> = {};
  responses.forEach((r, i) => (quizResponses[`q${i + 1}`] = r));
  const behaviorScores: ReadingContext['behaviorScores'] = {};
  if (behav) {
    (Object.keys(behav) as BehaviorKey[]).forEach((k) => {
      const v = behav[k];
      if (v != null) behaviorScores[k] = v;
    });
  }
  return {
    archetype: { key: archetype.key, name: archetype.name, baseFortune: archetype.fortune, advice: archetype.advice },
    quizResponses,
    behaviorScores,
    weighting: { quiz: 0.7, behavior: 0.3 },
    cards: cards.map((c) => ({ name: c.name, theme: c.theme })),
  };
}

/** The fortune has to fit inside the crystal ball, and the advice under it. */
export const FORTUNE_MAX_CHARS = 260;
export const ADVICE_MAX_CHARS = 110;

/** Keeps whole sentences up to `max` characters; a single overlong sentence is cut at a word. */
export function fitToLength(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const sentences = t.match(/[^.!?]+[.!?]+["')\]]*\s*/g) ?? [t];
  let out = '';
  for (const s of sentences) {
    if ((out + s).trim().length > max) break;
    out += s;
  }
  out = out.trim();
  if (out) return out;
  const cut = t.slice(0, max - 1);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:\s]+$/, '') + '.';
}

/** Rule-based fortune: base fortune + Q1-Q4 line + up to two behaviour lines. Instant, offline. */
export function generateReadingLocal(ctx: ReadingContext): Reading {
  const q = ctx.quizResponses;
  const parts = [ctx.archetype.baseFortune];
  const personal = personalizationSentence([q.q1, q.q2, q.q3, q.q4]);
  if (personal) parts.push(personal);
  parts.push(...behaviorThemes(ctx.behaviorScores));
  return { fortuneText: fitToLength(parts.join(' '), FORTUNE_MAX_CHARS), advice: fitToLength(ctx.archetype.advice, ADVICE_MAX_CHARS), source: 'rules' };
}

const API_URL: string = import.meta.env.VITE_READING_API || '/api/reading';
const API_TIMEOUT_MS = 25000;

const sentenceCount = (t: string) => (t.match(/[.!?](\s|$)/g) ?? []).length;

function isValidReading(r: unknown): r is { fortuneText: string; advice: string; usedCategories?: BehaviorKey[] } {
  if (!r || typeof r !== 'object') return false;
  const { fortuneText, advice } = r as Record<string, unknown>;
  return (
    typeof fortuneText === 'string' &&
    typeof advice === 'string' &&
    fortuneText.trim().length > 0 &&
    advice.trim().length > 0 &&
    sentenceCount(fortuneText) <= 6
  );
}

/** Never rejects: always resolves to a usable reading. */
export async function requestReading(ctx: ReadingContext): Promise<Reading> {
  const fallback = generateReadingLocal(ctx);
  if (!HAS_SERVER && !import.meta.env.VITE_READING_API) return fallback;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT_MS);
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ctx),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!isValidReading(data)) throw new Error('Malformed reading');
    return { fortuneText: fitToLength(data.fortuneText, FORTUNE_MAX_CHARS), advice: fitToLength(data.advice, ADVICE_MAX_CHARS), usedCategories: data.usedCategories, source: 'api' };
  } catch (err) {
    console.warn('[reading] falling back to rule-based fortune:', err);
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The system prompt for the model, written from the PRD rules. The backend
 * should own its own copy; this one is kept as the reference from the prototype.
 */
export const AI_SYSTEM_PROMPT = `You are generating a short tarot-style fortune and a
matching piece of advice for a participant in a personality-based
fortune-telling experience.

You will receive:
- Their assigned personality archetype and its base fortune.
- Their raw answers (1-5) to 8 scenario questions. Questions 1-4 are
  self-reported personalization signals only; questions 5-8 already decided
  the archetype and should not be re-scored.
- Behavioural observation scores (1-3), ONLY for categories the camera/mic
  actually captured. A category missing from this object was never observed
  — do not assume a neutral or default value for it.
- Three drawn cards, each with a short theme.
- A weighting guide: quiz inputs should influence roughly 70% of the
  reading, behavioural observations roughly 30%.

Rules:
1. Combine whatever behavioural categories are present rather than letting
   one define the whole reading.
2. Behavioural observations must never override what the quiz/archetype
   established, and must never be stated as explicit scores or numbers in
   the fortune's wording — only as tone, pacing, and theme.
3. Body language and vocal cues are clues, not definitive claims about the
   participant's emotions or personality.
4. Weave in the drawn cards' themes; the fortune should read as applying to
   them, not as a generic archetype blurb.
5. Keep the fortune to 2-3 short sentences (under 260 characters) and the advice to one short sentence (under 110 characters).`;
