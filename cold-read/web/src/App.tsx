/**
 * Cold Read station: the screen flow and choreography.
 * Ported from the Component class in src/Main.dc.html. Every timing below is
 * the prototype's. Content lives in content.ts, rules in logic/.
 */
import { Component } from 'react';
import { AudioEngine } from './audio/AudioEngine';
import { IMG } from './assets';
import {
  BallZoom, CardTableBackdrop, CloudBackdrop, CloudWipe, CurtainWipe, DrawHands, FortuneHands, GlowBackdrop,
} from './components/Backdrops';
import { CardCameraPanel } from './components/CardCameraPanel';
import { DevPanel } from './components/DevPanel';
import {
  BALL_BEHAVIOR, BALL_CARDS, BALL_NO_BEHAVIOR, BALL_QUIZ, BALL_WAIT, CONSENT_INTRO, CONSENT_REPEAT, DRAW_NUDGE, DRAW_PROMPTS, FLIP_DONE, FLIP_INTRO,
  GREET_NO_NAME, CONSENT_NO_LINE, FORTUNE_NEXT, GOODBYE_LINE, HOW_IT_WORKS, INVITE_DECLINE, INVITE_NUDGE, INVITE_UNSURE, INVITE_LINE, DRAW_INSTRUCTION, NAME_INTRO, QUIZ, THANKS_LINE_1, THANKS_LINE_2, REVEAL_LINE, TYPE_LINE, TAP_HINT, archetypeByKey, revealLine,
  type ArchetypeKey, type BehaviorKey, type BehaviorScores, type DrawnCard, type ScreenId,
} from './content';
import { fallbackCard, toCard, toDrawnCard, type Card } from './logic/deck';
import { TableLink } from './logic/tableLink';
import { HAS_SERVER } from './logic/mode';
import { fortuneScene, type FortuneScene } from './logic/fortuneScene';
import { NameListener } from './logic/nameListener';
import { buildReadingContext, generateReadingLocal, requestReading, type Reading, type ReadingContext } from './logic/reading';
import { computeArchetype, scoreBehavior, usedBehaviorCategories, type BehaviorMetrics, type Responses } from './logic/scoring';
import { IDLE_STATUS, Sensors, type SensingStatus } from './logic/sensors';
import { SensingBadge } from './components/SensingBadge';
import { ResultsCaption } from './components/ResultsCaption';
import { behaviorRequest, fetchExplanation, questionRequest, typeRequest, type ExplainRequest, type Explained } from './logic/explain';
import { SpeechListener, YesNoListener, prepareLocalSpeech, speechIsLocal, speechSupported } from './logic/yesNo';
import { parseChoice } from './logic/spokenChoice';
import type { TrackView } from './logic/attention';
import { Voice, type Mouth } from './logic/voice';
import { Draw, type CameraState } from './screens/Draw';
import { Flip } from './screens/Flip';
import { Fortune } from './screens/Fortune';
import { OracleScenes } from './screens/OracleScenes';
import { Questions } from './screens/Questions';
import { ReadingIntro } from './screens/ReadingIntro';
import { Reveal } from './screens/Reveal';
import { TypeScreen } from './screens/TypeScreen';
import { Welcome } from './screens/Welcome';

interface State {
  screen: ScreenId;
  qIdx: number;
  responses: Responses;
  nameValue: string;
  wantsSensors: boolean;
  cardStep: number;
  /** Cards drawn so far, by slot. Filled by the card camera or the "Place card" fallback. */
  cards: (DrawnCard | undefined)[];
  /** A just-read card is on show in its slot before the carousel moves on. */
  placing: boolean;
  flipIdx: number;
  // speech
  talking: boolean;
  captionWordIdx: number;
  mouth: Mouth;
  // transition overlays
  zooming: boolean;
  wiping: boolean;
  curtainWiping: boolean;
  ballZooming: boolean;
  // thanks / readingIntro choreography
  thanksStep: 0 | 1;
  ballVisible: boolean;
  synthesisButtonVisible: boolean;
  // results
  archetypeKey: ArchetypeKey | null;
  archetypeScores: Record<ArchetypeKey, number> | null;
  behav: BehaviorScores | null;
  /** The measured numbers behind behav, shown on the "What I noticed" screen. */
  metrics: BehaviorMetrics | null;
  reading: Reading | null;
  musicOn: boolean;
  // card camera link
  camServer: boolean;
  camera: CameraState;
  pairOpen: boolean;
  /** Live camera/mic indicator state. */
  sensing: SensingStatus;
  /** Staff have woken the station once, which lets the browser use the camera, sound and speech. */
  armed: boolean;
  /** The oracle calling out to someone on the welcome screen. */
  invite: Invite;
  /** Listening for a spoken yes or no right now. */
  listening: boolean;
  /** What she is saying on the consent screen (the question, or asking again). */
  consentLine: string;
  /** The answer just heard out loud, lit up for a moment before moving on (1-5). */
  heardChoice: number | null;
  /** What she says on the name screen (the question, then her greeting). */
  nameLine: string;
  /** Results pages: the card she is explaining after a tap, and how far along she is. */
  explain: Explain;
  /** Results pages: what she is saying right now, for the caption. */
  resultsLine: string;
}

interface Explain {
  id: string | null;
  status: 'idle' | 'thinking' | 'speaking' | 'error';
}
const NO_EXPLAIN: Explain = { id: null, status: 'idle' };

interface Invite {
  phase: 'idle' | 'speaking' | 'listening' | 'declined';
  line: string;
}
const NO_INVITE: Invite = { phase: 'idle', line: '' };
/** Longest she waits for the server to say the visitor's name before using her recorded greeting. */
const GREET_WAIT_MS = 4000;

const emptyResponses = (): Responses => Array(8).fill(null);

const SESSION_RESET: Partial<State> = {
  qIdx: 0, cardStep: 0, cards: [], placing: false, flipIdx: 0, nameValue: '', responses: emptyResponses(),
  archetypeKey: null, archetypeScores: null, behav: null, metrics: null, reading: null,
  talking: false, captionWordIdx: -1, mouth: 'rest', zooming: false, wiping: false, curtainWiping: false,
  ballZooming: false, thanksStep: 0, ballVisible: false, synthesisButtonVisible: false, explain: NO_EXPLAIN, resultsLine: '',
};

/** Sample data used only by DEV jumps, so skipping ahead shows a realistic spread. */
const DEV_SAMPLE = [4, 3, 4, 3, 5, 4, 3, 2];
const DEV_METRICS: BehaviorMetrics = {
  bodyMovingShare: 0.41, handGestureShare: 0.11, faceEventsPerMin: 5.2, syllablesPerSec: 4.4, speechDb: -31, pitchSpreadSt: null, responseSec: 8.3,
};
const DEV_BEHAV: BehaviorScores = scoreBehavior(DEV_METRICS);

export default class App extends Component<object, State> {
  state: State = {
    screen: 'welcome', qIdx: 0, responses: emptyResponses(), nameValue: '', wantsSensors: true, cardStep: 0, cards: [], placing: false, flipIdx: 0,
    talking: false, captionWordIdx: -1, mouth: 'rest', zooming: false, wiping: false, curtainWiping: false, ballZooming: false,
    thanksStep: 0, ballVisible: false, synthesisButtonVisible: false,
    archetypeKey: null, archetypeScores: null, behav: null, metrics: null, reading: null, musicOn: true,
    camServer: false, camera: { phone: false, scanning: false, error: null }, pairOpen: false,
    sensing: IDLE_STATUS, armed: false, invite: NO_INVITE, listening: false, consentLine: CONSENT_INTRO, nameLine: NAME_INTRO, heardChoice: null,
    explain: NO_EXPLAIN, resultsLine: '',
  };

  private audio = new AudioEngine();
  private sensors = new Sensors((sensing) => this.setState({ sensing }));
  private yesNo = new YesNoListener();
  private inviteRetries = 0;
  private consentRetries = 0;
  /** Last time anyone was within talking distance of the camera. */
  private lastNearAt = 0;
  /** After a reading or a "no", wait until that visitor has left (or a while has passed) before inviting again. */
  private holdInvites: { until: number; clearSince: number | null } | null = null;
  private voice = new Voice({
    onTalking: (talking) => {
      this.sensors.setOracleTalking(talking);
      this.set({ talking });
    },
    onWord: (captionWordIdx) => this.set({ captionWordIdx }),
    onMouth: (mouth) => this.state.mouth !== mouth && this.set({ mouth }),
  });
  private nameListener = new NameListener((name, final) => this.heardName(name, final));
  /** Bumped whenever the automatic card turning should stop (back, skip, reset). */
  private flipRun = 0;
  private answers = new SpeechListener();
  private greeting = false;
  private link = new TableLink({
    onServer: (camServer) => this.setState({ camServer }),
    onPhone: (phone) => this.setState((s) => ({ camera: { ...s.camera, phone } })),
    onScanning: (scanning) => this.setState((s) => ({ camera: { ...s.camera, scanning, error: scanning ? null : s.camera.error } })),
    onError: (error) => this.setState((s) => ({ camera: { ...s.camera, error } })),
    onCard: (slot, card) => this.cardSeen(slot, card),
  });
  private timers: number[] = [];
  private readingCtx: ReadingContext | null = null;
  private pendingReading: Reading | null = null;
  private sceneCache: { reading: Reading; scene: FortuneScene } | null = null;
  private unlistens: (() => void)[] = [];

  /* ------------------------------------------------------------------ */
  /* lifecycle                                                           */
  /* ------------------------------------------------------------------ */

  componentDidMount() {
    this.audio.prefetch();
    this.link.connect();
    // Sound can only start after a user gesture (browser autoplay rules).
    const kick = () => {
      window.removeEventListener('pointerdown', kick, true);
      window.removeEventListener('keydown', kick, true);
      this.audio.on = this.state.musicOn;
      this.audio.unlock();
    };
    window.addEventListener('pointerdown', kick, true);
    window.addEventListener('keydown', kick, true);
    // Button click sound, deferred a tick so it stays quiet if the button's own handler played an effect.
    const onClick = (e: MouseEvent) => {
      if (!(e.target as Element | null)?.closest?.('button')) return;
      const at = Date.now();
      setTimeout(() => {
        if (this.audio.lastSfxAt < at - 5) this.audio.play('click', 0.55, true);
      }, 0);
    };
    window.addEventListener('click', onClick, true);
    // DEV: press V on the welcome screen to pretend someone walked up.
    const onKey = (e: KeyboardEvent) => {
      if (import.meta.env.DEV && e.key.toLowerCase() === 'v' && this.state.screen === 'welcome' && this.state.armed && !(e.target instanceof HTMLInputElement)) {
        // Pretend the visitor stays put for a minute, so the flow can be tried with nobody in front of the camera.
        this.lastNearAt = performance.now() + 60_000;
        this.invite();
      }
    };
    window.addEventListener('keydown', onKey);
    this.unlistens.push(() => window.removeEventListener('keydown', onKey));
    this.unlistens.push(
      () => window.removeEventListener('pointerdown', kick, true),
      () => window.removeEventListener('keydown', kick, true),
      () => window.removeEventListener('click', onClick, true),
    );
  }

  componentDidUpdate() {
    this.syncCardWant();
  }

  componentWillUnmount() {
    this.link.close();
    this.unlistens.forEach((u) => u());
    this.clearTimers();
    this.voice.cancel();
    this.sensors.stop();
    this.yesNo.stop();
    this.answers.stop();
    this.nameListener.stop();
    this.audio.dispose();
  }

  /* ------------------------------------------------------------------ */
  /* helpers                                                             */
  /* ------------------------------------------------------------------ */

  /**
   * Every state change goes through here, so sound effects are tied to the
   * moment itself (a wipe starting, a card turning), not to a button.
   */
  private set(patch: Partial<State>) {
    try {
      this.sfxFor(patch);
    } catch {
      /* never block a state change on audio */
    }
    this.setState(patch as State);
  }

  private sfxFor(p: Partial<State>) {
    const prev = this.state;
    const turnedOn = (k: 'wiping' | 'curtainWiping' | 'zooming' | 'ballZooming') => p[k] === true && !prev[k];
    if (turnedOn('wiping') || turnedOn('curtainWiping') || turnedOn('zooming') || turnedOn('ballZooming')) {
      this.audio.play('whoosh', 0.8);
    }
    if (typeof p.cardStep === 'number' && p.cardStep !== prev.cardStep && prev.screen === 'draw' && (p.screen === undefined || p.screen === 'draw')) {
      this.audio.play('rotate', 0.7);
    }
    if (typeof p.flipIdx === 'number' && p.flipIdx > prev.flipIdx) this.audio.play('flip', 1.6);
    if (p.screen && p.screen !== prev.screen) {
      this.audio.clearScene();
      const onScreen = (s: ScreenId, name: Parameters<AudioEngine['play']>[0], vol: number) => () => {
        if (this.state.screen === s) this.audio.play(name, vol);
      };
      if (p.screen === 'readingIntro') this.audio.scene(1.7, onScreen('readingIntro', 'whoosh', 0.4));
      if (p.screen === 'fortune') {
        const reading = p.reading ?? this.state.reading;
        this.audio.scene(0.2, onScreen('fortune', 'whoosh', 0.45));
        if (reading) {
          const t = this.sceneFor(reading).times;
          [t.p1, t.p2, t.p3].forEach((at) => this.audio.scene(at, onScreen('fortune', 'rotate', 0.35)));
          this.audio.scene(t.fortuneIn, onScreen('fortune', 'whoosh', 0.5));
          this.audio.scene(t.adviceIn, onScreen('fortune', 'whoosh', 0.45));
        }
      }
    }
  }

  /** setTimeout that is cancelled on reset, back and DEV jumps. */
  private later(fn: () => void, ms: number) {
    this.timers.push(window.setTimeout(fn, ms));
  }

  private clearTimers() {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers = [];
    this.yesNo.stop();
    this.answers.stop();
    if (this.state.listening) this.setState({ listening: false });
  }

  private sceneFor(reading: Reading): FortuneScene {
    if (this.sceneCache?.reading !== reading) this.sceneCache = { reading, scene: fortuneScene(reading) };
    return this.sceneCache.scene;
  }

  /** The reading for the fortune screen: the API's if it has arrived, else the rule-based one. */
  private bestReading(): Reading {
    return (
      this.pendingReading ??
      this.state.reading ??
      generateReadingLocal(
        this.readingCtx ??
          buildReadingContext(archetypeByKey(this.state.archetypeKey), this.state.responses, this.state.behav, this.drawnCards()),
      )
    );
  }

  /* ------------------------------------------------------------------ */
  /* flow                                                                */
  /* ------------------------------------------------------------------ */

  /* ------------------------------------------------------------------ */
  /* waiting for a visitor                                               */
  /* ------------------------------------------------------------------ */

  /**
   * Staff click once when the station is first opened. Browsers only allow
   * sound, the camera and speech recognition after a click on the page; after
   * this one, visitors never need to click anything.
   */
  private wakeStation = async () => {
    this.setState({ armed: true });
    void prepareLocalSpeech();
    // Lines without a recorded clip: fetch her voice now so she answers without a pause.
    [INVITE_UNSURE, INVITE_NUDGE, CONSENT_NO_LINE, FORTUNE_NEXT].forEach((l) => this.voice.prefetch(l));
    const access = await this.sensors.requestAccess();
    // Without a camera, the "Begin" button on the welcome screen still works.
    if (access === 'granted') this.startWatching();
  };

  private startWatching() {
    if (!this.state.armed || !this.sensors.stream) return;
    this.lastNearAt = performance.now();
    this.sensors.watch(this.onWatch);
  }

  /** Every camera tick while waiting: is someone interested, and is anyone still near? */
  private onWatch = (ready: TrackView | null, near: boolean) => {
    const now = performance.now();
    if (near) this.lastNearAt = now;
    const s = this.state;
    if (s.screen === 'welcome') {
      if (s.invite.phase !== 'idle') {
        // They walked away while she was talking to them.
        if (now - this.lastNearAt > 6000) this.endInvite(false);
        return;
      }
      const hold = this.holdInvites;
      if (hold) {
        hold.clearSince = near ? null : (hold.clearSince ?? now);
        const left = hold.clearSince !== null && now - hold.clearSince > 3000;
        if (now < hold.until && !left) return;
        this.holdInvites = null;
        this.sensors.attention.reset();
        return;
      }
      if (ready && !s.zooming) this.invite();
    } else if ((s.screen === 'approach' || s.screen === 'consent') && now - this.lastNearAt > 35000) {
      // Nobody has been near for 35 s before they agreed to anything: start over.
      // (Long enough to cover her "how it works" line plus the consent question.)
      this.goWelcome();
    }
  };

  private invite() {
    this.lastNearAt = Math.max(this.lastNearAt, performance.now());
    const line = INVITE_LINE;
    this.inviteRetries = 0;
    this.setState({ invite: { phase: 'speaking', line } });
    this.voice.speak(line, () => this.listenInvite());
  }

  private listenInvite() {
    const s = this.state;
    if (s.screen !== 'welcome' || s.invite.phase === 'idle' || s.zooming) return;
    this.setState({ invite: { ...s.invite, phase: 'listening' }, listening: true });
    this.yesNo.listen((answer) => {
      this.setState({ listening: false });
      if (this.state.screen !== 'welcome' || this.state.invite.phase === 'idle') return;
      if (answer === 'yes') return this.beginReading();
      // First no (or nothing heard): one gentle push. Second time, she lets them go.
      if (this.inviteRetries++ < 1) {
        this.setState({ invite: { phase: 'speaking', line: INVITE_NUDGE } });
        this.voice.speak(INVITE_NUDGE, () => this.listenInvite());
      } else {
        this.endInvite(answer === 'no');
      }
    });
  }

  /** Invitation over without a yes. If they said no she says goodbye. Either way, wait for them to leave. */
  private endInvite(declined: boolean) {
    this.yesNo.stop();
    this.holdInvites = { until: performance.now() + (declined ? 90_000 : 20_000), clearSince: null };
    // She always answers, even when she could not make out what they said.
    const line = declined ? INVITE_DECLINE : INVITE_UNSURE;
    this.setState({ invite: { phase: 'declined', line }, listening: false });
    this.voice.speak(line, () => {
      if (this.state.invite.phase === 'declined') this.setState({ invite: NO_INVITE });
    });
  }

  /* ------------------------------------------------------------------ */
  /* the reading                                                         */
  /* ------------------------------------------------------------------ */

  /** Clicks allow the on-device speech download, so retry it on any click until it is ready. */
  private retryLocalSpeech() {
    if (!speechIsLocal()) void prepareLocalSpeech();
  }

  private beginReading = () => {
    this.retryLocalSpeech();
    this.yesNo.stop();
    this.setState({ invite: NO_INVITE, listening: false });
    this.set({ zooming: true });
    this.later(() => {
      this.set({ screen: 'approach', zooming: false });
      this.later(() => this.enterConsent(), 1400);
    }, 1100);
  };

  /** First time in: a one-line "how it works", then the consent question. Coming back: just the question. */
  private enterConsent(explain = true) {
    this.consentRetries = 0;
    const ask = () => {
      if (this.state.screen !== 'consent') return;
      this.set({ consentLine: CONSENT_INTRO });
      this.voice.speak(CONSENT_INTRO, () => this.listenConsent());
    };
    if (!explain) {
      this.set({ screen: 'consent' });
      return ask();
    }
    this.set({ screen: 'consent', consentLine: HOW_IT_WORKS });
    this.voice.speak(HOW_IT_WORKS, () => this.later(ask, 500));
  }

  /** Spoken consent. The buttons stay on screen as a fallback. */
  private listenConsent() {
    if (this.state.screen !== 'consent') return;
    this.setState({ listening: true });
    this.yesNo.listen((answer) => {
      this.setState({ listening: false });
      if (this.state.screen !== 'consent') return;
      if (answer === 'yes') return this.consentYes();
      if (answer === 'no') return this.consentNo();
      if (this.consentRetries++ < 2) {
        this.set({ consentLine: CONSENT_REPEAT });
        this.voice.speak(CONSENT_REPEAT, () => this.listenConsent());
      }
    }, 10_000);
  }

  /** Consent given. The camera and mic are normally already on (staff woke the station); ask if not. */
  private consentYes = () => {
    this.retryLocalSpeech();
    this.yesNo.stop();
    this.sensors.stopSampling();
    void this.sensors.requestAccess().then((access) => {
      if (access !== 'granted') this.setState({ wantsSensors: false });
    });
    this.enterName(true);
  };

  private consentNo = () => {
    this.retryLocalSpeech();
    this.yesNo.stop();
    this.sensors.stopSampling();
    this.set({ consentLine: CONSENT_NO_LINE, listening: false });
    this.voice.speak(CONSENT_NO_LINE, () => this.later(() => this.state.screen === 'consent' && this.enterName(false), 300));
  };

  private enterName(wantsSensors?: boolean) {
    this.greeting = false;
    this.set({ screen: 'name', nameLine: NAME_INTRO, ...(wantsSensors === undefined ? {} : { wantsSensors }) });
    // Listen only once she has finished asking, so her own words are not taken for the name.
    this.voice.speak(NAME_INTRO, () => {
      if (this.state.screen === 'name' && !this.greeting) this.nameListener.start();
    });
  }

  /** A name was heard. Show it as it comes in; once the phrase is final, greet them by it. */
  private heardName(name: string, final: boolean) {
    if (this.state.screen !== 'name' || this.greeting) return;
    this.set({ nameValue: name });
    if (final) {
      this.nameListener.stop();
      // Start fetching her greeting now, so it is ready by the time she says it.
      if (name.trim()) this.voice.prefetch(`Nice to meet you, ${name.trim()}.`);
      // A short beat so they can see their name before she says it.
      this.later(() => this.state.screen === 'name' && this.greetAndContinue(), 900);
    }
  }

  /** "Nice to meet you, Nish." Live voice, so she says their actual name. Then the first question. */
  private greetAndContinue = () => {
    if (this.greeting) return;
    this.greeting = true;
    this.nameListener.stop();
    const name = this.state.nameValue.trim();
    const line = name ? `Nice to meet you, ${name}.` : GREET_NO_NAME;
    this.set({ nameLine: line });
    const next = () => this.later(() => this.state.screen === 'name' && this.goQuestions(), 350);
    // Her voice saying their name comes from the server. If it is not back
    // within 4 s, she says the recorded "Nice to meet you." rather than letting
    // the browser's robot voice read it.
    void this.voice.ready(line, GREET_WAIT_MS).then((ok) => {
      if (this.state.screen !== 'name' || !this.greeting) return;
      if (!ok) this.set({ nameLine: GREET_NO_NAME });
      this.voice.speak(ok ? line : GREET_NO_NAME, next);
    });
  };

  private goQuestions = () => {
    this.nameListener.stop();
    this.greeting = false;
    this.set({ screen: 'questions', qIdx: 0, responses: emptyResponses(), cards: [], placing: false, heardChoice: null });
    this.askQuestion(0);
    // The response timer always runs; camera and mic only with consent.
    void this.sensors.start(this.state.wantsSensors);
  };

  /** She reads the question; then they can tap an answer or say it. */
  private askQuestion(q: number) {
    this.answers.stop();
    this.voice.speak(QUIZ[q].prompt, () => this.listenAnswer(q));
  }

  /**
   * Spoken answers, only for visitors who agreed to the microphone. Runs on the
   * device when the browser supports it; only the chosen number is kept.
   */
  private listenAnswer(q: number) {
    const s = this.state;
    if (s.screen !== 'questions' || s.qIdx !== q || !s.wantsSensors || !speechSupported()) return;
    this.setState({ listening: true });
    this.answers.listenFor(
      (words) => parseChoice(words, QUIZ[q].options),
      (choice) => {
        this.setState({ listening: false });
        if (choice == null || this.state.screen !== 'questions' || this.state.qIdx !== q) return;
        // Time the answer when it was said, not after the highlight.
        this.sensors.recordResponseTime();
        this.set({ heardChoice: choice });
        this.later(() => this.state.qIdx === q && this.pick(choice, true), 650);
      },
      // Long enough for anyone; tapping still works the whole time.
      { timeoutMs: 120_000, finalOnly: true },
    );
  }

  private pick = (value: number, timed = false) => {
    this.retryLocalSpeech();
    const s = this.state;
    if (s.qIdx > 7) return;
    this.answers.stop();
    const responses = s.responses.slice();
    responses[s.qIdx] = value;
    if (!timed) this.sensors.recordResponseTime();
    if (s.qIdx < 7) {
      const next = s.qIdx + 1;
      this.set({ responses, qIdx: next, heardChoice: null, listening: false });
      this.askQuestion(next);
      return;
    }
    this.set({ heardChoice: null, listening: false });
    // Camera and mic keep running through the card pull and flip.
    this.set({ responses, qIdx: 8 });
    this.later(() => {
      this.set({ wiping: true });
      this.later(() => {
        this.set({ screen: 'draw', cardStep: 0, cards: [], placing: false });
        // Her hands are already parting; the line lands while they move.
        this.later(() => this.voice.speak(DRAW_INSTRUCTION, () => this.promptCard(0)), 1100);
      }, 600);
      this.later(() => this.set({ wiping: false }), 1200);
    }, 300);
  };

  /** "Place card" pressed: use the camera's card if one was read, else the fallback card. */
  private placeCard = () => {
    const { cardStep, cards, placing } = this.state;
    if (placing) return;
    const next = cards.slice();
    next[cardStep] ??= fallbackCard(cardStep, cards);
    this.setState({ cards: next, placing: true });
    this.announceCard(next[cardStep]!);
  };

  /** Tells them which card to lay down next, and nudges once if nothing shows up for a while. */
  private promptCard(slot: number) {
    const s = this.state;
    if (s.screen !== 'draw' || s.cardStep !== slot || s.placing) return;
    this.voice.speak(DRAW_PROMPTS[slot]);
    this.later(() => {
      const st = this.state;
      if (st.screen === 'draw' && st.cardStep === slot && !st.placing && !st.talking) this.voice.speak(DRAW_NUDGE);
    }, 20_000);
  }

  /** She names the card that was laid down, then moves on once she has said it. */
  private announceCard(card: DrawnCard) {
    const slot = this.state.cardStep;
    let moved = false;
    const move = () => {
      if (moved || this.state.screen !== 'draw' || this.state.cardStep !== slot) return;
      moved = true;
      this.advanceCard();
    };
    this.voice.speak(`The ${card.name}.`, () => this.later(move, 500));
    // Never wait forever on the voice.
    this.later(move, 6000);
  }

  private advanceCard() {
    const { cardStep } = this.state;
    if (cardStep < 2) {
      this.set({ cardStep: cardStep + 1, placing: false });
      this.promptCard(cardStep + 1);
    } else {
      this.voice.cancel();
      this.set({ screen: 'flip', flipIdx: 0, talking: false, placing: false });
      this.runFlip();
    }
  }

  /** She turns the cards herself, one at a time, and reads each one out. */
  private runFlip() {
    const run = ++this.flipRun;
    this.voice.speak(FLIP_INTRO, () => this.later(() => this.turnCard(1, run), 400));
  }

  private turnCard(i: number, run: number) {
    if (run !== this.flipRun || this.state.screen !== 'flip') return;
    this.set({ flipIdx: i });
    const card = this.drawnCards()[i - 1];
    const next = () => {
      if (run !== this.flipRun || this.state.screen !== 'flip') return;
      if (i < 3) this.turnCard(i + 1, run);
      else this.voice.speak(FLIP_DONE, () => this.later(() => run === this.flipRun && this.finishFlip(), 500));
    };
    // Let the card finish turning before she reads it.
    this.later(() => {
      if (run !== this.flipRun || this.state.screen !== 'flip') return;
      // Just the gist out loud; the full meaning is on screen.
      const gist = card.text.match(/^.*?[.!?](\s|$)/)?.[0].trim() ?? card.text;
      this.voice.speak(`${card.label}. The ${card.name}. ${gist}`, () => this.later(next, 700));
    }, 700);
  }

  /** The card camera read a card: show it in its slot for a moment, then move on. */
  private cardSeen(slot: number, card: Card) {
    const s = this.state;
    if (s.screen !== 'draw' || slot !== s.cardStep || s.placing) return;
    const cards = s.cards.slice();
    cards[slot] = toDrawnCard(card, slot);
    this.audio.play('flip', 1.2);
    this.setState((st) => ({ cards, placing: true, camera: { ...st.camera, error: null } }));
    this.announceCard(cards[slot]!);
  }

  /** Tells the server which slot the station is waiting on, so the phone only scans then. */
  private syncCardWant() {
    const s = this.state;
    if (s.screen === 'draw' && !s.placing && s.cardStep < 3) {
      const seen = s.cards.slice(0, s.cardStep).map((c) => (c ? toCard(c) : null)).filter((c): c is Card => !!c);
      this.link.setWant(s.cardStep, seen);
    } else this.link.setWant(null, []);
  }

  /** All three cards, filling any slot that was skipped (DEV jumps) with a fallback card. */
  private drawnCards(): DrawnCard[] {
    const out: (DrawnCard | undefined)[] = this.state.cards.slice(0, 3);
    for (let i = 0; i < 3; i++) out[i] ??= fallbackCard(i, out);
    return out as DrawnCard[];
  }

  /** The button on the flip screen: skips ahead (she keeps reading from there). */
  private nextCard = () => {
    const s = this.state;
    this.voice.cancel();
    const run = ++this.flipRun;
    if (s.flipIdx < 3) return this.turnCard(s.flipIdx + 1, run);
    this.finishFlip();
  };

  private finishFlip() {
    if (this.state.screen !== 'flip') return;
    this.flipRun++;
    const s = this.state;
    // The seam: finalize behaviour, score, build the handoff, request the reading.
    // Sampling stops; the camera stays on so the next visitor can be noticed.
    this.sensors.stopSampling();
    const metrics = this.sensors.metrics();
    const behav = this.sensors.finalize();
    const archInfo = computeArchetype(s.responses);
    // Why this type won: Q5-Q8 answers and each type's score (nothing leaves the page).
    console.info('[archetype] answers', s.responses.join(','), '-> scores', archInfo.scores, '-> winner', archInfo.winnerKey);
    const archetype = archetypeByKey(archInfo.winnerKey);
    const ctx = buildReadingContext(archetype, s.responses, behav, this.drawnCards());
    this.readingCtx = ctx;
    this.pendingReading = null;
    requestReading(ctx).then((r) => {
      if (this.readingCtx !== ctx) return;
      this.pendingReading = r;
      // Fetch her voice for the fortune now, so it plays without a pause.
      this.voice.prefetch(this.fortuneLine(r));
      this.voice.prefetch(this.adviceLine(r));
    });

    // Cloud wipe into a last quiet beat with her, then into the ball.
    this.later(() => {
      this.set({ wiping: true });
      this.later(() => {
        this.set({ screen: 'thanks', thanksStep: 0, ballVisible: false });
        this.later(() => {
          this.voice.speak(THANKS_LINE_1, () => {
            this.set({ ballVisible: true });
            // Let the ball grow in and settle before her second line.
            this.later(() => {
              this.set({ thanksStep: 1 });
              this.voice.speak(THANKS_LINE_2, () => {
                this.later(() => {
                  // Push into the ball; the screen swaps while it is most blurred.
                  this.set({ ballZooming: true });
                  this.later(() => {
                    this.set({
                      screen: 'readingIntro', archetypeScores: archInfo.scores, archetypeKey: archInfo.winnerKey, behav, metrics,
                      reading: this.pendingReading, synthesisButtonVisible: false,
                    });
                  }, 1500);
                  this.later(() => this.set({ ballZooming: false }), 2500);
                  // She says only the name, never the description. Auto-advance after a reading pause.
                  this.later(() => {
                    this.voice.speak(revealLine(archetype.name), () => {
                      this.set({ synthesisButtonVisible: true });
                      this.later(() => {
                        if (this.state.screen === 'readingIntro') this.goFortune();
                      }, 4200);
                    });
                  }, 2500);
                }, 500);
              });
            }, 1900);
          });
        }, 700);
      }, 600);
      this.later(() => this.set({ wiping: false }), 1200);
    }, 300);
  }

  private fortuneLine(r: Reading) {
    const name = this.state.nameValue.trim();
    return `${name ? `${name}, here` : 'Here'} is what I see. ${r.fortuneText}`;
  }

  private adviceLine(r: Reading) {
    return `My advice to you: ${r.advice}`;
  }

  /** Into the ball. If the AI is still writing the fortune, she says so and waits a little. */
  private goFortune = () => {
    if (this.pendingReading || !this.readingCtx) return this.showFortune();
    const ctx = this.readingCtx;
    this.voice.speak(BALL_WAIT);
    const started = Date.now();
    const poll = () => {
      if (this.readingCtx !== ctx || this.state.screen === 'fortune') return;
      if (this.pendingReading || Date.now() - started > 20_000) return this.showFortune();
      this.later(poll, 400);
    };
    this.later(poll, 400);
  };

  private showFortune() {
    const reading = this.bestReading();
    // Lock the reading in before the scene mounts: its timings depend on the text.
    this.set({ screen: 'fortune', reading });
    const t = this.sceneFor(reading).times;
    const s = this.state;
    const noticed = s.wantsSensors && !!s.behav && Object.values(s.behav).some((v) => v != null);
    // Her lines follow the ball's phases. If one runs long, the next waits for it.
    const queue: { line: string; then?: () => void }[] = [];
    let busy = false;
    const pump = () => {
      if (busy || !queue.length || this.state.screen !== 'fortune') return;
      busy = true;
      const item = queue.shift()!;
      this.voice.speak(item.line, () => {
        busy = false;
        item.then?.();
        pump();
      });
    };
    const at = (sec: number, line: string, then?: () => void) =>
      this.later(() => {
        queue.push({ line, then });
        pump();
      }, sec * 1000);
    at(t.p1 + 0.2, BALL_QUIZ);
    at(t.p2 + 0.2, noticed ? BALL_BEHAVIOR : BALL_NO_BEHAVIOR);
    at(t.p3 + 0.2, BALL_CARDS);
    at(t.fortuneIn, this.fortuneLine(reading));
    // After the advice, a moment to let it land, then she moves them on herself.
    at(t.adviceIn, this.adviceLine(reading), () =>
      this.later(() => {
        if (this.state.screen !== 'fortune') return;
        this.voice.speak(FORTUNE_NEXT, () => this.later(() => this.state.screen === 'fortune' && this.goReveal(), 600));
      }, 1800),
    );
  }

  /** Curtain panels hold closed from ~650 ms to ~1115 ms; the screen swaps at 900 ms. */
  private goReveal = () => {
    this.voice.cancel();
    this.set({ curtainWiping: true });
    this.later(() => {
      this.explainRun++;
      this.explainCache.clear();
      this.set({ screen: 'reveal', explain: NO_EXPLAIN, resultsLine: '' });
      const touch = this.resultsTouch;
      const untouched = () => this.state.screen === 'reveal' && this.resultsTouch === touch;
      this.later(() => {
        if (!untouched()) return;
        // Time to take in the scores, then on to what she noticed. With a server
        // she first says the cards can be tapped; a tap stops her moving on.
        this.sayResults(REVEAL_LINE, () => {
          if (!HAS_SERVER) return this.later(() => untouched() && this.goType(), 7000);
          this.later(() => untouched() && this.sayResults(TAP_HINT, () => this.later(() => untouched() && this.goType(), 14_000)), 400);
        });
      }, 500);
    }, 900);
    this.later(() => this.set({ curtainWiping: false }), 1800);
  };

  private typeVisit = 0;

  private goType = () => {
    this.voice.cancel();
    const visit = ++this.typeVisit;
    this.explainRun++;
    this.set({ screen: 'type', explain: NO_EXPLAIN, resultsLine: '' });
    const touch = this.resultsTouch;
    const untouched = () => this.state.screen === 'type' && this.resultsTouch === touch;
    this.later(
      () => untouched() && this.sayResults(TYPE_LINE, () => HAS_SERVER && this.later(() => untouched() && this.sayResults(TAP_HINT), 300)),
      400,
    );
    // Left alone (they walked off), it moves on to the goodbye by itself. A tap restarts this clock.
    this.later(() => this.state.screen === 'type' && this.typeVisit === visit && this.resultsTouch === touch && this.goGoodbye(), 120_000);
  };

  /* ------------------------------------------------------------------ */
  /* results pages: tap a card to hear more                              */
  /* ------------------------------------------------------------------ */

  private explainRun = 0;
  /** Explanations already heard this session, so a second tap replays without asking again. */
  private explainCache = new Map<string, Explained>();
  private resultsTouch = 0;

  /** Say a line on a results page, with its caption. */
  private sayResults(line: string, onDone?: () => void, captionOnly = false) {
    this.set({ resultsLine: line });
    this.voice.speak(line, onDone, { captionOnly });
  }

  /** A tap on a results page: no moving on while they explore, only after a long quiet spell. */
  private touchResults() {
    const n = ++this.resultsTouch;
    const screen = this.state.screen;
    this.later(() => {
      if (this.resultsTouch !== n || this.state.screen !== screen) return;
      if (screen === 'reveal') this.goType();
      else if (screen === 'type') this.goGoodbye();
    }, screen === 'reveal' ? 90_000 : 120_000);
  }

  /** Claude explains the tapped card, in her voice. Tapping the card she is on stops her. */
  private explainCard(id: string, req: ExplainRequest) {
    if (!HAS_SERVER) return;
    const screen = this.state.screen;
    this.touchResults();
    const cur = this.state.explain;
    const run = ++this.explainRun;
    this.voice.cancel();
    if (cur.id === id && (cur.status === 'thinking' || cur.status === 'speaking')) {
      this.set({ explain: NO_EXPLAIN, talking: false });
      return;
    }
    this.set({ explain: { id, status: 'thinking' }, talking: false });
    const cached = this.explainCache.get(id);
    void (cached ? Promise.resolve(cached) : fetchExplanation(req)).then((r) => {
      if (run !== this.explainRun || this.state.screen !== screen) return;
      if (!r) {
        this.set({ explain: { id, status: 'error' } });
        this.later(() => run === this.explainRun && this.set({ explain: NO_EXPLAIN }), 4000);
        return;
      }
      this.explainCache.set(id, r);
      if (r.audio) this.voice.prime(r.text, r.audio);
      this.set({ explain: { id, status: 'speaking' } });
      // Her voice only: if the server could not voice it, the words show without sound.
      this.sayResults(r.text, () => run === this.explainRun && this.set({ explain: NO_EXPLAIN }), true);
    });
  }

  private explainBehavior = (key: BehaviorKey) =>
    this.explainCard(`b:${key}`, behaviorRequest(key, this.state.behav, this.usedCategories(), archetypeByKey(this.state.archetypeKey).name));

  private explainQuestion = (q: number) => {
    const req = questionRequest(q, this.state.responses, this.state.archetypeKey);
    if (req) this.explainCard(`q:${q}`, req);
  };

  private explainType = (key: ArchetypeKey) => this.explainCard(`t:${key}`, typeRequest(key, this.state.archetypeScores, this.state.archetypeKey));

  private usedCategories(): BehaviorKey[] {
    return this.state.reading?.usedCategories ?? usedBehaviorCategories(this.state.behav);
  }

  /** "That's all for now": she thanks them, then the station resets on its own. */
  private goGoodbye = () => {
    this.voice.cancel();
    this.clearTimers();
    this.set({ screen: 'goodbye' });
    this.later(() => {
      if (this.state.screen !== 'goodbye') return;
      this.voice.speak(GOODBYE_LINE, () => this.later(() => this.state.screen === 'goodbye' && this.goWelcome(), 25_000));
    }, 700);
  };

  /** Finish & erase: stop everything and clear the session. */
  private goWelcome = () => {
    this.clearTimers();
    this.voice.cancel();
    this.sensors.stopSampling();
    this.nameListener.stop();
    this.readingCtx = null;
    this.pendingReading = null;
    this.set({ ...SESSION_RESET, screen: 'welcome', invite: NO_INVITE, listening: false, wantsSensors: true });
    // The visitor is probably still standing there: do not invite them again until they leave.
    this.holdInvites = { until: performance.now() + 60_000, clearSince: null };
    this.startWatching();
  };

  /**
   * Back button. Unlike the prototype (which only swapped the screen), this
   * stops her mid-sentence and re-enters the earlier screen properly.
   */
  private goBack = () => {
    const s = this.state;
    this.clearTimers();
    this.voice.cancel();
    this.flipRun++;
    this.greeting = false;
    this.set({ talking: false, zooming: false, wiping: false, curtainWiping: false, ballZooming: false, placing: false });
    switch (s.screen) {
      case 'consent':
        this.holdInvites = { until: performance.now() + 20_000, clearSince: null };
        this.set({ screen: 'welcome', invite: NO_INVITE });
        return this.startWatching();
      case 'name':
        this.nameListener.stop();
        return this.enterConsent(false);
      case 'questions':
        this.sensors.stopSampling();
        return this.enterName();
      case 'draw':
        return this.goQuestions();
      case 'flip':
        this.set({ screen: 'draw', cardStep: 0, cards: [] });
        return this.promptCard(0);
      case 'thanks':
      case 'readingIntro':
        // Back to the flipped cards; pressing "What does it mean?" replays the reading.
        return this.set({ screen: 'flip', flipIdx: 3 });
      case 'fortune':
        return this.set({ screen: 'readingIntro', synthesisButtonVisible: true });
      case 'reveal':
        return this.showFortune();
      case 'type':
        return this.set({ screen: 'reveal' });
      case 'goodbye':
        return this.goType();
    }
  };

  private phoneUrl = () => this.link.phoneUrl();
  private closePair = () => this.setState({ pairOpen: false });

  private toggleSound = () => {
    const on = !this.state.musicOn;
    this.set({ musicOn: on });
    this.audio.setOn(on);
  };

  /** DEV only: jump to any screen, filling in sample answers and results where needed. */
  private devJump = (screen: ScreenId) => {
    this.clearTimers();
    this.voice.cancel();
    const s = this.state;
    const responses = s.responses.map((r, i) => r ?? DEV_SAMPLE[i]);
    const patch: Partial<State> = { screen, talking: false, responses, ballZooming: false, wiping: false, curtainWiping: false, zooming: false, placing: false };
    const afterDraw = ['flip', 'thanks', 'readingIntro', 'fortune', 'reveal', 'type', 'goodbye'].includes(screen);
    if (afterDraw) patch.cards = this.drawnCards();
    if (['readingIntro', 'fortune', 'reveal', 'type', 'goodbye'].includes(screen) && !s.archetypeKey) {
      const info = computeArchetype(responses);
      const behav = s.behav ?? DEV_BEHAV;
      patch.metrics = s.metrics ?? (s.behav ? null : DEV_METRICS);
      this.readingCtx = buildReadingContext(archetypeByKey(info.winnerKey), responses, behav, this.drawnCards());
      this.pendingReading = generateReadingLocal(this.readingCtx);
      Object.assign(patch, { archetypeScores: info.scores, archetypeKey: info.winnerKey, behav, reading: this.pendingReading });
    }
    if (screen === 'questions') patch.qIdx = Math.min(s.qIdx, 7);
    if (screen === 'draw' && s.screen !== 'draw') Object.assign(patch, { cardStep: 0, cards: [] });
    if (screen === 'flip' && s.screen !== 'flip') patch.flipIdx = 0;
    if (screen === 'thanks' && s.screen !== 'thanks') Object.assign(patch, { thanksStep: 0, ballVisible: true });
    if (screen === 'readingIntro') patch.synthesisButtonVisible = true;
    if (screen === 'welcome') patch.invite = NO_INVITE;
    this.set(patch);
    if (screen === 'welcome') this.startWatching();
  };

  /* ------------------------------------------------------------------ */
  /* render                                                              */
  /* ------------------------------------------------------------------ */

  private progress(): number {
    const { screen, qIdx, cardStep, flipIdx } = this.state;
    const fixed: Partial<Record<ScreenId, number>> = {
      welcome: 4, approach: 9, consent: 14, name: 22, thanks: 85, readingIntro: 87, fortune: 90, reveal: 96, type: 98, goodbye: 100,
    };
    if (screen === 'questions') return 28 + (qIdx / 8) * 30;
    if (screen === 'draw') return 60 + (cardStep / 3) * 12;
    if (screen === 'flip') return 74 + (flipIdx / 3) * 10;
    return fixed[screen] ?? 4;
  }

  private captionText(): string {
    const s = this.state;
    if (s.screen === 'consent') return s.consentLine;
    if (s.screen === 'name') return s.nameLine;
    if (s.screen === 'thanks') return s.thanksStep === 0 ? THANKS_LINE_1 : THANKS_LINE_2;
    if (s.screen === 'goodbye') return GOODBYE_LINE;
    if (s.screen === 'reveal' || s.screen === 'type') return s.resultsLine;
    return QUIZ[Math.min(s.qIdx, 7)].prompt;
  }

  private renderScreen() {
    const s = this.state;
    const speech = { captionText: this.captionText(), shown: s.captionWordIdx + 1, talking: s.talking, mouth: s.mouth };
    switch (s.screen) {
      case 'welcome':
        return <Welcome zooming={s.zooming} onBegin={this.beginReading} invite={s.invite} listening={s.listening} watching={s.sensing.access === 'granted'} />;
      case 'approach':
        return <OracleScenes scene={{ kind: 'approach' }} speech={speech} />;
      case 'consent':
        return (
          <OracleScenes
            speech={speech}
            scene={{ kind: 'consent', onYes: this.consentYes, onNo: this.consentNo, listening: s.listening, explaining: s.consentLine === HOW_IT_WORKS }}
          />
        );
      case 'name':
        return (
          <OracleScenes
            speech={speech}
            scene={{
              kind: 'name',
              name: s.nameValue,
              onName: (v) => {
                // Typing stops recognition so a stray word cannot overwrite it.
                this.nameListener.stop();
                this.set({ nameValue: v });
              },
              onContinue: this.greetAndContinue,
            }}
          />
        );
      case 'thanks':
        return <OracleScenes speech={speech} scene={{ kind: 'thanks', ballVisible: s.ballVisible }} />;
      case 'questions':
        return (
          <Questions qIdx={s.qIdx} shown={speech.shown} talking={s.talking} mouth={s.mouth} heard={s.heardChoice} listening={s.listening} hearing={s.sensing.voice} onPick={(v) => this.pick(v)} />
        );
      case 'draw':
        return <Draw cardStep={s.cardStep} cards={s.cards} placing={s.placing} camera={s.camera} onPlace={this.placeCard} />;
      case 'flip':
        return <Flip cards={this.drawnCards()} flipIdx={s.flipIdx} onNext={this.nextCard} />;
      case 'readingIntro':
        return <ReadingIntro archetype={archetypeByKey(s.archetypeKey)} showButton={s.synthesisButtonVisible} onNext={this.goFortune} />;
      case 'fortune': {
        const reading = s.reading ?? this.bestReading();
        return <Fortune reading={reading} scene={this.sceneFor(reading)} onNext={this.goReveal} />;
      }
      case 'reveal':
        return (
          <Reveal
            scores={s.archetypeScores}
            winner={s.archetypeKey}
            responses={s.responses}
            onNext={this.goType}
            canTap={HAS_SERVER}
            explaining={s.explain}
            onTapQuestion={this.explainQuestion}
            onTapType={this.explainType}
          />
        );
      case 'type':
        return (
          <TypeScreen
            behav={s.behav}
            metrics={s.metrics}
            used={this.usedCategories()}
            canTap={HAS_SERVER}
            explaining={s.explain}
            onTap={this.explainBehavior}
            archetypeName={archetypeByKey(s.archetypeKey).name}
            writtenBy={s.reading?.source ?? null}
            cards={this.drawnCards()}
            onNext={this.goGoodbye}
          />
        );
      case 'goodbye':
        return <OracleScenes speech={speech} scene={{ kind: 'goodbye', onRestart: this.goWelcome }} />;
    }
  }

  render() {
    const s = this.state;
    const sc = s.screen;
    const cardFlow = ['draw', 'readingIntro', 'flip', 'fortune', 'reveal', 'type'].includes(sc);
    const label = s.musicOn ? 'Mute sound' : 'Turn sound on';

    return (
      <div className="station">
        <div className="progress" style={{ width: `${Math.min(100, this.progress())}%` }} />
        {import.meta.env.DEV && <DevPanel screen={sc} onJump={this.devJump} />}

        {!cardFlow && <GlowBackdrop />}
        {(sc === 'draw' || sc === 'flip' || sc === 'reveal' || sc === 'type') && <CardTableBackdrop />}
        {(sc === 'readingIntro' || sc === 'fortune') && <CloudBackdrop />}
        {sc === 'fortune' && <FortuneHands />}
        {sc === 'draw' && <DrawHands />}

        {/* Decode the curtain once, off-screen, so it never decodes mid-animation. */}
        <img src={IMG.curtainPanel} alt="" aria-hidden="true" style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none', top: 0, left: 0 }} />
        {s.curtainWiping && <CurtainWipe />}
        {s.wiping && <CloudWipe />}
        {s.ballZooming && <BallZoom />}
        {(sc === 'reveal' || sc === 'type') && <ResultsCaption text={s.resultsLine} shown={s.captionWordIdx + 1} talking={s.talking} status={s.explain.status} />}
        {(sc === 'name' || sc === 'questions' || sc === 'draw' || sc === 'flip') && (s.wantsSensors || s.sensing.access === 'denied' || s.sensing.access === 'unavailable') && (
          <SensingBadge status={s.sensing} stream={this.sensors.stream} />
        )}
        {!s.armed && (
          <button className="wake-overlay" onClick={this.wakeStation}>
            <span className="eyebrow">{HAS_SERVER ? 'Station asleep' : 'Cold Read'}</span>
            <span className="display wake-title">{HAS_SERVER ? 'Click once to wake' : 'Click to begin'}</span>
            <span className="note">
              {HAS_SERVER
                ? 'For staff. This turns on the camera, microphone and sound. After this, visitors are greeted automatically and never need to click.'
                : 'This turns on sound, and asks for your camera and microphone. Nothing is recorded or sent anywhere. Works best in Chrome.'}
            </span>
          </button>
        )}
        {s.pairOpen && (
          <CardCameraPanel getUrl={this.phoneUrl} server={s.camServer} phone={s.camera.phone} onClose={this.closePair} />
        )}

        <div className="column">
          <header className="header">
            <div>
              {sc !== 'welcome' && sc !== 'approach' && (
                <button className="back-btn" onClick={this.goBack} aria-label="Go back">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M15 18l-6-6 6-6" />
                  </svg>
                </button>
              )}
            </div>
            <span className="wordmark">Cold Read</span>
            <div style={{ justifySelf: 'end', display: 'flex', gap: 10 }}>
              {HAS_SERVER && (
              <button
                className="back-btn cam-btn"
                onClick={() => this.setState({ pairOpen: true })}
                aria-label={s.camera.phone ? 'Card camera connected' : 'Pair the card camera'}
                title={s.camera.phone ? 'Card camera connected' : 'Pair the card camera'}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
                  <circle cx="12" cy="8" r="2.2" />
                  <path d="M10.5 18h3" />
                </svg>
                <span className={'cam-dot' + (s.camera.phone ? ' on' : '')} />
              </button>
              )}
              <button className="back-btn" onClick={this.toggleSound} aria-label={label} title={label}>
                {s.musicOn ? (
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 9v6h4l5 4V5L8 9H4z" />
                    <path d="M16.5 8.5a5 5 0 0 1 0 7" />
                    <path d="M19 6a8.5 8.5 0 0 1 0 12" />
                  </svg>
                ) : (
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 9v6h4l5 4V5L8 9H4z" />
                    <path d="M17 9l5 6" />
                    <path d="M22 9l-5 6" />
                  </svg>
                )}
              </button>
            </div>
          </header>
          <main className="main">
            <div className="inner">{this.renderScreen()}</div>
          </main>
        </div>
      </div>
    );
  }
}
