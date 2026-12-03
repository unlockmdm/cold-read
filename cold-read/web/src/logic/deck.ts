/**
 * The full 52-card deck. A recognised card ({ rank, suit }) becomes a
 * DrawnCard with a theme for the fortune and a meaning for the flip screen.
 *
 * Suits follow the welcome copy: hearts are love, diamonds are wealth, clubs
 * are success, spades are challenge. Ranks add the shape of the event. The
 * three hand-written cards from the prototype keep their own text when they
 * land in the slot they were written for.
 */
import { CARDS, CARD_LABELS, type DrawnCard } from '../content';

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'] as const;
export type Rank = (typeof RANKS)[number];
export type Suit = (typeof SUITS)[number];

/** A physical card as the recogniser reports it. */
export interface Card {
  rank: Rank;
  suit: Suit;
}

export const sameCard = (a: Card, b: Card) => a.rank === b.rank && a.suit === b.suit;

const RANK_NAME: Record<Rank, string> = {
  A: 'Ace', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9', '10': '10',
  J: 'Jack', Q: 'Queen', K: 'King',
};

const SUIT_META: Record<Suit, { char: string; color: string; name: string; domain: string; line: string }> = {
  hearts: { char: '♥', color: '#b23b3b', name: 'Hearts', domain: 'feeling', line: 'It touches love, friendship and the people you let close.' },
  diamonds: { char: '♦', color: '#b23b3b', name: 'Diamonds', domain: 'money and worth', line: 'It touches money, work and what you believe you are worth.' },
  clubs: { char: '♣', color: '#1b1621', name: 'Clubs', domain: 'ambition', line: 'It touches your plans, your growth and the work you are proud of.' },
  spades: { char: '♠', color: '#1b1621', name: 'Spades', domain: 'challenge', line: 'It touches the hard things, and what they leave you stronger for.' },
};

const RANK_THEME: Record<Rank, string> = {
  A: 'a new beginning',
  '2': 'a choice between two paths',
  '3': 'something growing with help from others',
  '4': 'a steady foundation',
  '5': 'a shake-up that forces change',
  '6': 'harmony after a hard stretch',
  '7': 'a pause to reflect before acting',
  '8': 'momentum picking up',
  '9': 'something close to complete',
  '10': 'a cycle coming to its end',
  J: 'news or a message on its way',
  Q: 'quiet insight and care',
  K: 'mastery and taking charge',
};

const LEAD = ['In your past', 'Right now', 'Ahead of you'];

export function cardName(c: Card): string {
  return `${RANK_NAME[c.rank]} of ${SUIT_META[c.suit].name}`;
}

/** Turns a recognised card into what the flip screen and fortune use, for slot 0-2. */
export function toDrawnCard(c: Card, slot: number): DrawnCard {
  const name = cardName(c);
  const written = CARDS[slot];
  if (written && written.name === name) return written;
  const suit = SUIT_META[c.suit];
  const theme = `${RANK_THEME[c.rank]} in ${suit.domain}`;
  return {
    label: CARD_LABELS[slot],
    rank: c.rank,
    suitChar: suit.char,
    suitColor: suit.color,
    name,
    theme,
    text: `${LEAD[slot]}, the ${name} points to ${theme}. ${suit.line}`,
  };
}

/** The card used when "Place card" is pressed without the card camera: the prototype's own three, skipping any already drawn. */
export function fallbackCard(slot: number, drawn: (DrawnCard | undefined)[]): DrawnCard {
  const taken = new Set(drawn.filter(Boolean).map((d) => d!.name));
  const pick = [CARDS[slot], ...CARDS].find((c) => !taken.has(c.name)) ?? CARDS[slot];
  if (pick === CARDS[slot]) return pick;
  // A card written for another slot: regenerate its text so the lead ("Right now") matches this slot.
  const card = toCard(pick);
  return card ? toDrawnCard(card, slot) : pick;
}

/** Back from DrawnCard to the physical card, so the server knows which cards are already on the table. */
export function toCard(d: DrawnCard): Card | null {
  const suit = SUITS.find((s) => SUIT_META[s].char === d.suitChar);
  const rank = RANKS.find((r) => r === d.rank);
  return suit && rank ? { rank, suit } : null;
}
