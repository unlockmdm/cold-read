/**
 * Card recognition: one still frame from the phone in, the face-up playing
 * cards it shows out.
 *
 * Two modes, picked by CARD_RECOGNIZER:
 * - "claude" (default): asks Claude to read the cards. Needs an Anthropic
 *   credential in the server environment (ANTHROPIC_API_KEY in server/.env).
 * - "mock": returns a random card that has not been seen yet. For testing the
 *   phone and station flow without a key or any cost.
 *
 * Frames are held in memory for the one request and never written to disk or logged.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'] as const;

export type Rank = (typeof RANKS)[number];
export type Suit = (typeof SUITS)[number];
export interface Card {
  rank: Rank;
  suit: Suit;
}

export const cardKey = (c: Card) => `${c.rank}-${c.suit}`;

const CardsSchema = z.object({
  cards: z.array(z.object({ rank: z.enum(RANKS), suit: z.enum(SUITS) })),
});

// Haiku is plenty for reading a playing card and costs a small fraction of Opus.
// Set CARD_MODEL=claude-opus-5-5 in .env for the strongest (and priciest) reader.
const MODEL = process.env.CARD_MODEL || 'claude-haiku-5-5';
// Server-side refusal fallbacks exist for Opus and Sonnet models, not Haiku.
const USE_FALLBACKS = !MODEL.includes('haiku');
const MODE = (process.env.CARD_RECOGNIZER || 'claude').toLowerCase();

const PROMPT = `This photo is from a camera looking down at a table during a card reading.
List every standard playing card that is lying face up and clearly readable.
Ignore cards that are face down, cut off so the rank or suit cannot be read, or too blurry to read with confidence.
If no card is readable, return an empty list. Never guess.`;

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic());

export class RecognizerError extends Error {
  constructor(
    message: string,
    /** True when retrying later may help (rate limit, overload, network). */
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export function recognizerMode(): 'claude' | 'mock' {
  return MODE === 'mock' ? 'mock' : 'claude';
}

/** Returns every readable face-up card in the frame, in the order Claude lists them. */
export async function recognizeCards(jpegBase64: string, seen: Card[]): Promise<Card[]> {
  if (recognizerMode() === 'mock') return mockRecognize(seen);

  try {
    const response = await getClient().beta.messages.parse({
      model: MODEL,
      max_tokens: 1024,
      // Reading a few cards is a quick visual check; low effort keeps the reply fast.
      output_config: { effort: 'low', format: betaZodOutputFormat(CardsSchema) },
      // If a request is ever declined, the API retries it on a fallback model (not available for Haiku).
      ...(USE_FALLBACKS ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpegBase64 } },
            { type: 'text', text: PROMPT },
          ],
        },
      ],
    });
    if (response.stop_reason === 'refusal') return [];
    return response.parsed_output?.cards ?? [];
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      throw new RecognizerError('The server has no valid Anthropic credential. Set ANTHROPIC_API_KEY in server/.env.', false);
    }
    if (error instanceof Anthropic.BadRequestError) {
      throw new RecognizerError(`Card recognition request was rejected: ${error.message}`, false);
    }
    if (error instanceof Anthropic.RateLimitError) {
      throw new RecognizerError('Card recognition is rate limited. Trying again shortly.', true);
    }
    if (error instanceof Anthropic.APIError) {
      throw new RecognizerError(`Card recognition failed (${error.status ?? 'network'}).`, true);
    }
    // Missing credentials surface as a plain Error from the client constructor.
    throw new RecognizerError(error instanceof Error ? error.message : String(error), false);
  }
}

/** Pretends to see the seen cards plus one new random card, after a short think. */
async function mockRecognize(seen: Card[]): Promise<Card[]> {
  await new Promise((r) => setTimeout(r, 600));
  const seenKeys = new Set(seen.map(cardKey));
  const unseen = RANKS.flatMap((rank) => SUITS.map((suit) => ({ rank, suit }))).filter((c) => !seenKeys.has(cardKey(c)));
  const next = unseen[Math.floor(Math.random() * unseen.length)];
  return [...seen, next];
}
