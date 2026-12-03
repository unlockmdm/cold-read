/**
 * Every image and sound the app uses, by role. Files live in cold-read/assets/
 * (served as the Vite public dir). assets/asset-map.json lists the original
 * Claude Design blob id for each one.
 */
const base = import.meta.env.BASE_URL;
const img = (f: string) => `${base}images/${f}`;
const aud = (f: string) => `${base}audio/${f}`;

export const IMG = {
  cardTable: img('card-table-background.png'),
  crystalBall: img('crystal-ball.png'),
  cloudWipe: img('cloud-wipe.png'),
  curtainPanel: img('curtain-panel.png'),
  handLeft: img('hand-left.png'),
  handRight: img('hand-right.png'),
  starDot: img('star-dot.png'),
  iconQuestion: img('fortune-icon-question-mark.png'),
  iconEye: img('fortune-icon-eye.png'),
  iconCards: img('fortune-icon-cards.png'),
};

/** The oracle character rig, back to front. All layers are 1920x1080 and align when stacked. */
export const CHAR = {
  sky: img('char-00-background-sky.png'),
  backHair: img('char-01-back-hair.png'),
  hairLeft: img('char-02-hair-left.png'),
  hairRight: img('char-03-hair-right.png'),
  cloak: img('char-04-cloak.png'),
  handA: img('char-05-hand-a.png'),
  handB: img('char-06-hand-b.png'),
  head: img('char-07-head.png'),
  eyeWhite: img('char-08-third-eye-white.png'),
  iris: img('char-09-third-eye-iris.png'),
  eyeOutline: img('char-10-third-eye-outline.png'),
  mouthRest: img('char-11-mouth-rest.png'),
  mouthOpen: img('char-12-mouth-open.png'),
  mouthTeeth: img('char-13-mouth-teeth.png'),
  blink: img('char-14-blink.png'),
  foreground: img('char-15-foreground.png'),
};

export const WELCOME = {
  sky: img('welcome-00-sky.png'),
  cloudUL: img('welcome-01-cloud-upper-left.png'),
  cloudUR: img('welcome-02-cloud-upper-right.png'),
  cloudML: img('welcome-03-cloud-mid-left.png'),
  cloudMR: img('welcome-04-cloud-mid-right.png'),
  girl: img('welcome-05-girl.png'),
  cloudLL: img('welcome-06-cloud-lower-left.png'),
  cloudLR: img('welcome-07-cloud-lower-right.png'),
};

export const AUDIO = {
  music: aud('music-ambient-loop.mp4'),
  sfx: {
    click: aud('sfx-click.mp4'),
    rotate: aud('sfx-rotate.mp4'),
    whoosh: aud('sfx-whoosh.mp4'),
    flip: aud('sfx-flip.mp4'),
  },
};

export type SfxName = keyof typeof AUDIO.sfx;
