/**
 * Spoken quiz answers. The visitor can say where the answer sits ("the first
 * one", "number three", "the last one") or some of its words ("comfy clothes").
 * Returns 1-5, or null when it is not clear which answer they meant.
 */

const ORDINALS: [RegExp, number][] = [
  [/\b(first|1st)\b/, 1], [/\b(second|2nd)\b/, 2], [/\b(third|3rd|middle)\b/, 3], [/\b(fourth|4th|forth)\b/, 4], [/\b(fifth|5th|last)\b/, 5],
];
const CARDINALS: [RegExp, number][] = [
  [/\b(one|1|won)\b/, 1], [/\b(two|2|to|too)\b/, 2], [/\b(three|3|tree)\b/, 3], [/\b(four|4|for)\b/, 4], [/\b(five|5)\b/, 5],
];
/** "to", "too", "for", "won" only count as numbers right after these words. */
const NUMBER_LEAD = /\b(number|option|answer|choice|pick|say|go with|choose|it'?s)\s+(one|won|two|to|too|three|tree|four|for|five|\d)\b/;

const STOP = new Set(
  ('a an the i i\'m im me my mine you your they their them it its is are am be was were to of and or but so in on at for with ' +
    'that this what which some just like maybe really very would will do does did go get i\'d i\'ll um uh yeah okay ok one ' +
    'think guess probably definitely say pick choose answer option number first second third fourth fifth last middle').split(' '),
);

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
const stem = (w: string) => w.replace(/'s$/, '').replace(/(ing|ed|es|s|ly)$/, '');
const tokens = (t: string) => norm(t).split(' ').filter((w) => w && !STOP.has(w)).map(stem).filter((w) => w.length > 1);

function byPosition(t: string): number | null {
  const ord = new Set(ORDINALS.filter(([r]) => r.test(t)).map(([, n]) => n));
  if (ord.size === 1) return [...ord][0];
  if (ord.size > 1) return null;
  const lead = t.match(NUMBER_LEAD);
  if (lead) return CARDINALS.find(([r]) => r.test(lead[2]))?.[1] ?? null;
  // A bare number on its own ("three", "number 4").
  const words = t.split(' ').filter((w) => !['the', 'um', 'uh', 'number', 'option'].includes(w));
  if (words.length === 1) {
    const hit = CARDINALS.find(([r]) => r.test(words[0]) && /^(one|two|three|four|five|\d)$/.test(words[0]));
    if (hit) return hit[1];
  }
  return null;
}

function byWords(t: string, options: string[]): number | null {
  const said = new Set(tokens(t));
  if (!said.size) return null;
  const opts = options.map((o) => new Set(tokens(o)));
  // Words shared by several answers say less about which one was meant.
  const df = new Map<string, number>();
  opts.forEach((o) => o.forEach((w) => df.set(w, (df.get(w) ?? 0) + 1)));
  const matches = (w: string) => [...said].some((s) => s === w || (s.length >= 4 && w.length >= 4 && (s.startsWith(w) || w.startsWith(s))));
  const scores = opts.map((o) => [...o].reduce((sum, w) => sum + (matches(w) ? 1 / df.get(w)! : 0), 0));
  const ranked = scores.map((s, i) => ({ s, i })).sort((a, b) => b.s - a.s);
  const [best, second] = ranked;
  if (best.s < 0.99 || best.s - second.s < 0.5) return null;
  return best.i + 1;
}

export function parseChoice(transcript: string, options: string[]): number | null {
  const t = norm(transcript);
  if (!t) return null;
  // "The second one" is about position; anything else is matched on the answer's words.
  return byPosition(t) ?? byWords(t, options);
}
