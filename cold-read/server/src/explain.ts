/**
 * "Tap a card to hear more" on the two results pages. Claude writes a short
 * spoken explanation of the one card the visitor tapped; index.ts then voices
 * it in her ElevenLabs voice.
 *
 * Privacy: for the behaviour cards only the 1-3 level (and the words shown for
 * it) arrive here, never the measured numbers. Quiz answers and type scores
 * are not camera or microphone data.
 */
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { fitToLength } from './reading';

const MODEL = process.env.EXPLAIN_MODEL || process.env.READING_MODEL || 'claude-opus-5-5';
const USE_FALLBACKS = !MODEL.includes('haiku');

const BEHAVIOR_KEYS = ['bodyMovement', 'handMovements', 'facialExpressiveness', 'speakingSpeed', 'speakingVolume', 'tone', 'responseSpeed'] as const;
const short = z.string().trim().min(1).max(120);

export const ExplainInput = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('behavior'),
    category: z.enum(BEHAVIOR_KEYS),
    label: short,
    sensor: z.enum(['camera', 'microphone', 'timer']),
    howMeasured: short,
    /** 1 low, 2 middle, 3 high; null when it was not picked up. */
    level: z.number().int().min(1).max(3).nullable(),
    /** The three words on the scale, low to high. */
    scale: z.array(short).length(3),
    /** The wording it produced in the fortune. */
    effect: short,
    usedMost: z.boolean(),
    type: short,
  }),
  z.object({
    kind: z.literal('question'),
    number: z.number().int().min(5).max(8),
    question: z.string().trim().min(1).max(200),
    /** The answer they picked and where it sits on the five options (1 to 5). */
    answer: short,
    position: z.number().int().min(1).max(5),
    /** Points this answer gave (or took from) each type. */
    points: z.array(z.object({ type: short, points: z.number().min(-5).max(5) })).length(5),
    winner: short,
  }),
  z.object({
    kind: z.literal('type'),
    type: short,
    traits: short,
    description: z.string().trim().min(1).max(200),
    total: z.number().min(-20).max(20),
    winner: short,
    isWinner: z.boolean(),
    /** Every type's total, so it can say how far ahead or behind this one was. */
    totals: z.array(z.object({ type: short, total: z.number().min(-20).max(20) })).length(5),
  }),
]);
export type ExplainInput = z.infer<typeof ExplainInput>;

const SYSTEM = `You are the fortune teller in "Cold Read", an interactive fortune-telling exhibit. The reading is over and the visitor is looking at the screens that show how it was made. They tapped one card to hear more about it. Explain that card to them, out loud, in your own voice.

You receive one JSON object with a "kind":
- "question": one of quiz questions 5 to 8. Only these four questions decided their personality type. You get the question, the answer they picked (position 1 to 5 on the scale of options), the points that answer gave to or took from each of the five types, and the type that won overall. Say what their answer suggests about them and how it pushed them toward or away from the type that won.
- "type": one of the five personality types, shown as orbs. You get its name, traits, description, its total, every type's total and the winner. If it won, say why their answers pointed there. If not, say what this type is like and why it came out behind.
- "behavior": one thing the station noticed while they answered, from the camera, the microphone or the answer timer. You get what it is, how it was measured, the level it landed on (1 low, 2 middle, 3 high, with the words shown for each level), the wording it produced in their fortune, and whether the fortune leaned on it most. If level is null it was not picked up: say so simply, and that it was left out of their fortune.

Rules:
1. Speak to them directly ("you") as the fortune teller ("I"). Warm and a little mysterious, but always clear about the actual reason.
2. Two or three short sentences, at most 45 words. It is read aloud and shown as a caption.
3. Plain text only: no lists, no headings, no emoji, no em dashes, no quotation marks around the whole thing.
4. Body language and voice are clues, not facts. Say "you seemed" or "I noticed"; never claim to know how they felt or who they are.
5. You may mention the quiz, points, the camera, the microphone and the timer: this screen exists to show how the reading was made. Say points in words, for example "a point and a half", never with plus or minus signs.
6. Kind and suitable for all ages.`;

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic());

export class ExplainError extends Error {}

export async function writeExplanation(input: ExplainInput): Promise<string> {
  try {
    const response = await getClient().beta.messages.create({
      model: MODEL,
      max_tokens: 400,
      system: SYSTEM,
      // Low effort: a short, direct answer within a couple of seconds of the tap.
      output_config: { effort: 'low' },
      ...(USE_FALLBACKS ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      messages: [{ role: 'user', content: JSON.stringify(input) }],
    });
    if (response.stop_reason === 'refusal') throw new ExplainError('The model declined.');
    const text = response.content
      .filter((b) => b.type === 'text')
      .map((b) => (b as { text: string }).text)
      .join(' ')
      .replace(/\s*[—–]\s*/g, ', ')
      .trim();
    if (!text) throw new ExplainError('The model returned nothing.');
    return fitToLength(text, 320);
  } catch (error) {
    if (error instanceof ExplainError) throw error;
    if (error instanceof Anthropic.APIError) throw new ExplainError(`Explain request failed (${error.status ?? 'network'}).`);
    throw new ExplainError(error instanceof Error ? error.message : String(error));
  }
}
