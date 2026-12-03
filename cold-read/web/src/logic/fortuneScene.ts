/**
 * Fortune scene choreography. Everything on that screen is sequenced by CSS
 * animation delays computed here, so it replays cleanly every time the screen
 * mounts. Times are in seconds. Ported 1:1 from fortuneSceneVals().
 */
import type { CSSProperties } from 'react';

export interface OrbitChar {
  ch: string;
  rotateDeg: string;
}

/** Text repeated around a 3D ring at a fixed 3.6 degree step (100 slots), with a star between passes. */
export function orbitChars(text: string): OrbitChar[] {
  const unit = text + '   ✦   ';
  const stepDeg = 3.6;
  const totalSlots = Math.round(360 / stepDeg);
  let full = '';
  while (full.length < totalSlots) full += unit;
  return full
    .slice(0, totalSlots)
    .split('')
    .map((ch, i) => ({ ch: ch === ' ' ? ' ' : ch, rotateDeg: (i * stepDeg).toFixed(1) }));
}

export interface TimedWord {
  text: string;
  delay: string;
}

export interface FortuneScene {
  phase1Chars: OrbitChar[];
  phase2Chars: OrbitChar[];
  phase3Chars: OrbitChar[];
  icon1Style: CSSProperties;
  icon2Style: CSSProperties;
  icon3Style: CSSProperties;
  phase1Style: CSSProperties;
  phase2Style: CSSProperties;
  phase3Style: CSSProperties;
  fortuneWords: TimedWord[];
  adviceWords: TimedWord[];
  fortuneTextStyle: CSSProperties;
  adviceTextStyle: CSSProperties;
  fortuneBtnStyle: CSSProperties;
  /** Moments (s) the scene sound effects fire. */
  times: { p1: number; p2: number; p3: number; fortuneIn: number; adviceIn: number };
}

const countWords = (t: string) => String(t || '').trim().split(/\s+/).filter(Boolean).length;

export function fortuneScene(reading: { fortuneText: string; advice: string }): FortuneScene {
  const FADE = 0.8;
  const inOut = (start: number, end: number): CSSProperties => ({
    animation: `phaseIn ${FADE}s var(--ease) ${start.toFixed(2)}s both,phaseOut ${FADE}s var(--ease) ${end.toFixed(2)}s forwards`,
  });
  const iconInOut = (start: number, end: number): CSSProperties => ({
    animation: `iconIn .8s var(--ease) ${start.toFixed(2)}s both,iconOut .7s var(--ease) ${end.toFixed(2)}s forwards`,
  });

  // Hands slide in (0.2-1.8s), then each phrase holds 4.5s with a short gap.
  const HOLD = 4.5;
  const GAP = 0.6;
  const p1 = 2.2;
  const p2 = p1 + FADE + HOLD + GAP;
  const p3 = p2 + FADE + HOLD + GAP;
  const p3End = p3 + FADE + HOLD;
  // A couple of quiet seconds with only the ball before the fortune.
  const fortuneIn = p3End + FADE + 2.2;

  const WORD_STEP = 0.2;
  const WORD_LEAD = 0.6;
  const WORD_SETTLE = 0.9;
  const wordList = (text: string, start: number): TimedWord[] => {
    const list = String(text || '').trim().split(/\s+/).filter(Boolean);
    return list.map((w, i) => ({
      text: w + (i < list.length - 1 ? ' ' : ''),
      delay: (start + WORD_LEAD + i * WORD_STEP).toFixed(2) + 's',
    }));
  };
  const revealTime = (t: string) => WORD_LEAD + Math.max(0, countWords(t) - 1) * WORD_STEP + WORD_SETTLE;
  // She reads the fortune aloud (about 2.4 words a second, plus her short
  // opening), so it stays up at least that long.
  const spoken = (t: string, lead: number) => countWords(t) / 2.4 + lead;
  // Held for as long as she takes to read it, plus a short beat; no dead air after.
  const fortuneOut = fortuneIn + Math.max(revealTime(reading.fortuneText) + 2.5, spoken(reading.fortuneText, 3));
  const adviceIn = fortuneOut + FADE + 0.4;
  const btnIn = adviceIn + Math.max(revealTime(reading.advice) + 1.5, spoken(reading.advice, 2));

  const textBox: CSSProperties = {
    position: 'absolute',
    left: '15%',
    width: '70%',
    top: '45%',
    height: 0,
    zIndex: 5,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    pointerEvents: 'none',
  };

  return {
    phase1Chars: orbitChars('Taking in quiz results'),
    phase2Chars: orbitChars('Taking in behavior results'),
    phase3Chars: orbitChars('Taking in the meaning of the cards'),
    // Each picture comes in just after its phrase starts and leaves just before it ends.
    icon1Style: iconInOut(p1 + 0.3, p1 + FADE + HOLD - 0.4),
    icon2Style: iconInOut(p2 + 0.3, p2 + FADE + HOLD - 0.4),
    icon3Style: iconInOut(p3 + 0.3, p3End - 0.4),
    phase1Style: inOut(p1, p1 + FADE + HOLD),
    phase2Style: inOut(p2, p2 + FADE + HOLD),
    phase3Style: inOut(p3, p3End),
    fortuneWords: wordList(reading.fortuneText, fortuneIn),
    adviceWords: wordList(reading.advice, adviceIn),
    fortuneTextStyle: {
      ...textBox,
      animation: `phaseIn .5s var(--ease) ${fortuneIn.toFixed(2)}s both,phaseOut ${FADE}s var(--ease) ${fortuneOut.toFixed(2)}s forwards`,
    },
    adviceTextStyle: { ...textBox, animation: `phaseIn .5s var(--ease) ${adviceIn.toFixed(2)}s both` },
    fortuneBtnStyle: {
      marginTop: 30,
      opacity: 0,
      visibility: 'hidden',
      animation: `btnReveal .7s var(--ease) ${btnIn.toFixed(2)}s both`,
    },
    times: { p1, p2, p3, fortuneIn, adviceIn },
  };
}
