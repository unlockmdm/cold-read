import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ARCHETYPES, CONSENT_INTRO, GOODBYE_LINE, HOW_IT_WORKS, REVEAL_LINE, TYPE_LINE, TAP_HINT, CONSENT_NO_LINE, CONSENT_REPEAT, FORTUNE_NEXT, INVITE_NUDGE, INVITE_UNSURE, DRAW_INSTRUCTION, INVITE_DECLINE, INVITE_LINE, INVITE_REPEAT, NAME_INTRO, QUIZ,
  THANKS_LINE_1, THANKS_LINE_2, revealLine,
} from '../content';
import { clipKey } from './voice';

const manifest = JSON.parse(readFileSync(new URL('../../../assets/audio/voice/index.json', import.meta.url), 'utf8')) as {
  lines: { id: string; text: string; words: { word: string; start: number; end: number }[] }[];
};
const byText = new Map(manifest.lines.map((l) => [clipKey(l.text), l]));

const SPOKEN = [
  CONSENT_INTRO, CONSENT_REPEAT, NAME_INTRO, DRAW_INSTRUCTION, THANKS_LINE_1, THANKS_LINE_2, INVITE_REPEAT, INVITE_DECLINE,
  INVITE_NUDGE, INVITE_UNSURE, CONSENT_NO_LINE, FORTUNE_NEXT, HOW_IT_WORKS, GOODBYE_LINE, REVEAL_LINE, TYPE_LINE, TAP_HINT,
  INVITE_LINE, ...QUIZ.map((q) => q.prompt), ...ARCHETYPES.map((a) => revealLine(a.name)),
];

describe('her recorded voice', () => {
  it.each(SPOKEN)('has a recording for: %s', (line) => {
    expect(byText.has(clipKey(line)), 'line changed? re-run tools/voice/cold_read_voice.py').toBe(true);
  });

  it('word timings line up with the caption words, in order', () => {
    for (const l of manifest.lines) {
      expect(l.words.length, l.id).toBe(l.text.split(/\s+/).filter(Boolean).length);
      for (let i = 1; i < l.words.length; i++) expect(l.words[i].start, l.id).toBeGreaterThanOrEqual(l.words[i - 1].start);
    }
  });
});
