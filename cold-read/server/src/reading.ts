/**
 * The fortune, written fresh by Claude for every visitor.
 *
 * Input is the handoff object from the station (PRD 6.6): the archetype and
 * its base fortune, the eight quiz answers, the 1-3 behaviour scores that were
 * actually observed, the 70/30 weighting, and the three cards drawn. No name,
 * no images, no audio. Output is a short fortune and one line of advice.
 *
 * The station falls back to its rule-based fortune if this fails, so a visitor
 * always gets a reading.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

const MODEL = process.env.READING_MODEL || 'claude-opus-5-5';
const USE_FALLBACKS = !MODEL.includes('haiku');

const BEHAVIOR_KEYS = ['bodyMovement', 'handMovements', 'facialExpressiveness', 'speakingSpeed', 'speakingVolume', 'tone', 'responseSpeed'] as const;

export const ReadingInput = z.object({
  archetype: z.object({ key: z.string().max(40), name: z.string().max(60), baseFortune: z.string().max(400), advice: z.string().max(300) }),
  quizResponses: z.record(z.string().regex(/^q[1-8]$/), z.number().int().min(1).max(5).nullable()),
  behaviorScores: z.partialRecord(z.enum(BEHAVIOR_KEYS), z.number().int().min(1).max(3)),
  weighting: z.object({ quiz: z.number(), behavior: z.number() }),
  cards: z.array(z.object({ name: z.string().max(60), theme: z.string().max(300) })).length(3),
});
export type ReadingInput = z.infer<typeof ReadingInput>;

const ReadingOutput = z.object({
  fortuneText: z.string(),
  advice: z.string(),
  usedCategories: z.array(z.enum(BEHAVIOR_KEYS)),
});
export type ReadingOutput = z.infer<typeof ReadingOutput>;

const SYSTEM = `You are the fortune teller in "Cold Read", an interactive fortune-telling exhibit. A visitor has answered a short personality quiz while the station quietly noticed how they moved and spoke, then drew three playing cards: one for their past, one for their present, one for their future. Write their fortune.

You receive one JSON object:
- archetype: their personality archetype (decided by quiz questions 5 to 8), its base fortune and advice. This is the backbone of the reading.
- quizResponses: answers 1 to 5 to eight questions. Q1 to Q4 add themes (PRD 6.2); a 3 adds no strong theme:
  Q1 social awareness: high (4-5) observation, awareness, noticing hidden opportunities; low (1-2) discovering new perspectives, noticing unexpected details.
  Q2 self-presentation: high self-expression, identity, confidence; low comfort and casual self-presentation.
  Q3 speaking speed: high excitement, enthusiasm, fast-moving opportunities; low thoughtful communication, taking time to reflect.
  Q4 speaking volume awareness: high communication awareness, finding one's voice; low communicating with intention, being heard.
  Q5 to Q8 already decided the archetype; do not re-score them.
- behaviorScores: 1 (low) to 3 (high), only for what the camera and microphone actually picked up. A missing category was not observed: never assume a value for it. They tune the wording:
  bodyMovement: calm and reflective / grounded / dynamic and adventurous
  handMovements: straightforward / descriptive / expressive language
  facialExpressiveness: subtle / conversational / playful
  speakingSpeed: thoughtful / natural / energetic delivery
  speakingVolume: gentle / warm / bold tone
  tone: steady / expressive / engaging
  responseSpeed: themes of patience / balance / action
- weighting: the quiz shapes about 70% of the reading, the observations about 30%.
- cards: the three cards in order (past, present, future), each with its theme.

Rules:
1. The archetype and quiz lead. Observations never override them; they only tune wording, tone, pacing and subtle themes. Blend whatever observed categories exist rather than letting one dominate.
2. Never mention scores, numbers, the quiz, the camera, the microphone, or that you observed anything. Speak as a fortune teller who simply sees.
3. Body language and voice are clues, not facts about the visitor's emotions or personality. Do not make claims about their feelings as certainties.
4. Weave all three cards in by name, in order (past, present, future), a few words each. The reading must clearly belong to these cards, not read as a generic archetype blurb.
5. Make it personal and specific to this combination. Every visitor's reading must be different: vary imagery, structure and phrasing. Do not reuse the base fortune's sentence; use its meaning.
6. Keep it short: it is shown inside a crystal ball and read aloud. fortuneText: 2 or 3 short sentences, 30 to 40 words, never more than 240 characters, second person, warm and a little mysterious (no lists, no headings, no emoji, no quotation marks around the whole thing). Name each card briefly; do not explain every theme. advice: one short sentence, at most 15 words.
7. Keep it kind and suitable for all ages. No predictions of illness, death, money amounts or specific dates.
8. usedCategories: the behaviour categories (at most two) whose wording you leaned on most; empty if none were provided.`;

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic());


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

export class ReadingError extends Error {}

export async function writeReading(input: ReadingInput): Promise<ReadingOutput> {
  try {
    const response = await getClient().beta.messages.parse({
      model: MODEL,
      max_tokens: 2048,
      system: SYSTEM,
      // Medium effort: enough thought for a reading that ties the cards together, still a few seconds.
      output_config: { effort: 'medium', format: betaZodOutputFormat(ReadingOutput) },
      ...(USE_FALLBACKS ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      messages: [{ role: 'user', content: JSON.stringify(input) }],
    });
    if (response.stop_reason === 'refusal') throw new ReadingError('The model declined this reading.');
    const out = response.parsed_output;
    if (!out) throw new ReadingError('The model returned no reading.');
    // Only categories that were actually observed can be "used".
    // Hard limits, in case the model runs long: it must fit inside the ball.
    out.fortuneText = fitToLength(out.fortuneText, 260);
    out.advice = fitToLength(out.advice, 110);
    out.usedCategories = out.usedCategories.filter((k) => input.behaviorScores[k] != null).slice(0, 2);
    return out;
  } catch (error) {
    if (error instanceof ReadingError) throw error;
    if (error instanceof Anthropic.APIError) throw new ReadingError(`Reading request failed (${error.status ?? 'network'}).`);
    throw new ReadingError(error instanceof Error ? error.message : String(error));
  }
}
