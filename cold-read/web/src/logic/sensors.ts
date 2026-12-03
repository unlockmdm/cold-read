/**
 * Behavioural sensing (PRD section 6.3, guide 04).
 *
 * Camera and mic permission is asked when the visitor says yes on the consent
 * screen. Sampling runs from the first question until the last card is flipped.
 *
 * Everything stays in the browser: each camera frame becomes a few body points
 * and expression values, each audio slice becomes a level and a pitch, and the
 * frame or slice is dropped at once. Only the final 1-3 scores leave this file.
 */
import type { BehaviorScores } from '../content';
import { FaceTracker, MotionTracker, VoiceTracker, detectPitch, medianResponseSeconds } from './behaviorFeatures';
import { scoreBehavior, type BehaviorMetrics } from './scoring';
import { Vision } from './vision';
import { AttentionTracker, type TrackView } from './attention';

/** 5 frames a second: plenty for the maths (tested at 5 and 10) and light on the station's animations. */
const VISION_MS = 200;
const AUDIO_MS = 30;
/** Ignore the mic this long after the oracle stops, so the tail of her voice is not counted. */
const ORACLE_TAIL_MS = 400;

export type Access = 'idle' | 'asking' | 'granted' | 'denied' | 'unavailable';

/** Live state for the on-screen indicator. Booleans only, nothing recorded. */
export interface SensingStatus {
  access: Access;
  sampling: boolean;
  models: 'idle' | 'loading' | 'ready' | 'failed';
  face: boolean;
  hands: boolean;
  body: boolean;
  voice: boolean;
}

export const IDLE_STATUS: SensingStatus = {
  access: 'idle', sampling: false, models: 'idle', face: false, hands: false, body: false, voice: false,
};

export class Sensors {
  stream: MediaStream | null = null;
  private status: SensingStatus = { ...IDLE_STATUS };
  private video: HTMLVideoElement | null = null;
  private vision: Vision | null = null;
  private visionLoading: Promise<void> | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private buf: Float32Array | null = null;
  private visionTimer: number | null = null;
  private audioTimer: number | null = null;

  /** idle: camera on, nothing analysed. watch: noticing visitors. sample: measuring the visitor's behaviour. */
  private mode: 'idle' | 'watch' | 'sample' = 'idle';
  readonly attention = new AttentionTracker();
  private onWatch: ((ready: TrackView | null, near: boolean) => void) | null = null;
  private motion = new MotionTracker();
  private face = new FaceTracker();
  private voice = new VoiceTracker();
  private responseTimes: number[] = [];
  private qShownAt = performance.now();
  private oracleTalking = false;
  private oracleDoneAt = 0;

  constructor(private onStatus: (s: SensingStatus) => void = () => undefined) {}

  private setStatus(patch: Partial<SensingStatus>) {
    const next = { ...this.status, ...patch };
    const changed = (Object.keys(next) as (keyof SensingStatus)[]).some((k) => next[k] !== this.status[k]);
    this.status = next;
    if (changed) this.onStatus(next);
  }

  /**
   * Ask for the camera and mic. Call from the consent "yes" click so the
   * browser shows its permission prompt right then. Starts loading the vision
   * models in the background.
   */
  async requestAccess(): Promise<Access> {
    if (this.stream) return 'granted';
    if (!navigator.mediaDevices?.getUserMedia) {
      this.setStatus({ access: 'unavailable' });
      return 'unavailable';
    }
    this.setStatus({ access: 'asking' });
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        // Automatic gain would flatten loud and quiet voices to the same level, so it is off.
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
      });
    } catch (e) {
      const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      const access: Access = denied ? 'denied' : 'unavailable';
      this.setStatus({ access });
      return access;
    }
    this.setStatus({ access: 'granted' });
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.srcObject = this.stream;
    v.play().catch(() => undefined);
    this.video = v;
    void this.loadVision();
    return 'granted';
  }

  private loadVision() {
    this.visionLoading ??= (async () => {
      this.setStatus({ models: 'loading' });
      try {
        this.vision = await Vision.load();
        await this.warmUp();
        this.setStatus({ models: this.vision.ready ? 'ready' : 'failed' });
      } catch (e) {
        console.warn('[sensors] vision models unavailable', e);
        this.setStatus({ models: 'failed' });
      }
    })();
    return this.visionLoading;
  }

  /**
   * The first detection compiles the GPU programs and can take a second or
   * more. Do it now, on the name screen, so the quiz never stutters.
   */
  private async warmUp() {
    const v = this.video;
    if (!v || !this.vision?.ready) return;
    for (let i = 0; i < 50 && (v.readyState < 2 || !v.videoWidth); i++) await new Promise((r) => setTimeout(r, 100));
    try {
      if (v.videoWidth) this.vision.detect(v, performance.now() / 1000);
    } catch {
      /* a failed warm-up only means the first real tick is slower */
    }
  }

  /** Reset samples and start sampling. Camera and mic only if `withMedia`; the response timer always runs. */
  async start(withMedia: boolean) {
    this.stopSampling();
    this.motion = new MotionTracker();
    this.face = new FaceTracker();
    this.voice = new VoiceTracker();
    this.responseTimes = [];
    this.qShownAt = performance.now();
    if (!withMedia) return;
    if (!this.stream && (await this.requestAccess()) !== 'granted') return;
    if (!this.stream) return;

    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AC();
      void this.audioCtx.resume().catch(() => undefined);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.buf = new Float32Array(this.analyser.fftSize);
      this.audioCtx.createMediaStreamSource(this.stream).connect(this.analyser);
      this.audioTimer = window.setInterval(() => this.audioTick(), AUDIO_MS);
    } catch {
      /* mic analysis unavailable: the voice categories stay null */
    }
    this.mode = 'sample';
    this.ensureVisionTimer();
    this.setStatus({ sampling: true });
  }

  /**
   * Waiting for a visitor: look for someone who seems to want a reading.
   * Only positions and head turn are used, nothing is measured or kept, and
   * behaviour sampling only starts after the visitor says yes to it.
   */
  watch(onWatch: (ready: TrackView | null, near: boolean) => void) {
    this.stopSampling();
    this.attention.reset();
    this.onWatch = onWatch;
    this.mode = 'watch';
    this.ensureVisionTimer();
  }

  private ensureVisionTimer() {
    this.visionTimer ??= window.setInterval(() => this.visionTick(), VISION_MS);
  }

  private audioTick() {
    if (!this.analyser || !this.buf || !this.audioCtx) return;
    const now = performance.now();
    if (this.oracleTalking || now - this.oracleDoneAt < ORACLE_TAIL_MS) {
      this.setStatus({ voice: false });
      return;
    }
    this.analyser.getFloatTimeDomainData(this.buf);
    // Level from the newest 1024 samples (~21 ms): short enough to follow fast syllables.
    let sum = 0;
    const from = this.buf.length - 1024;
    for (let i = from; i < this.buf.length; i++) sum += this.buf[i] * this.buf[i];
    const rms = Math.sqrt(sum / 1024);
    // Pitch only for slices loud enough to possibly be a voice, to save work.
    const pitchHz = rms > 0.003 ? detectPitch(this.buf, this.audioCtx.sampleRate) : null;
    this.voice.add({ t: now / 1000, rms, pitchHz });
    this.setStatus({ voice: this.voice.speaking });
  }

  private visionTick() {
    const v = this.video;
    if (!v || !this.vision || v.readyState < 2 || !v.videoWidth || document.hidden) return;
    try {
      const scene = this.vision.detect(v, performance.now() / 1000);
      if (this.mode === 'watch') {
        this.attention.update(scene.people, scene.t);
        this.onWatch?.(this.attention.ready(), this.attention.someoneNear());
        return;
      }
      if (this.mode !== 'sample') return;
      const f = scene.frame;
      this.motion.add(f);
      this.face.add(f.t, f.face?.blend ?? null);
      this.setStatus({ face: !!f.face, hands: f.hands.length > 0, body: !!(f.shoulders || f.face) });
    } catch (e) {
      console.warn('[sensors] vision tick failed', e);
    }
  }

  /** The oracle's voice must not be measured as the visitor's. */
  setOracleTalking(talking: boolean) {
    if (talking === this.oracleTalking) return;
    this.oracleTalking = talking;
    if (talking) this.voice.breakBout();
    else this.oracleDoneAt = performance.now();
  }

  /**
   * Call when a quiz answer is picked. Time runs from when the question was
   * on screen and the oracle had finished reading it, whichever is later.
   */
  recordResponseTime() {
    const now = performance.now();
    const readyAt = Math.max(this.qShownAt, this.oracleTalking ? this.qShownAt : this.oracleDoneAt);
    this.responseTimes.push(now - readyAt);
    this.qShownAt = now;
  }

  /** Stop measuring and watching, but keep the camera on (the station waits for the next visitor). */
  stopSampling() {
    this.mode = 'idle';
    this.onWatch = null;
    if (this.visionTimer) clearInterval(this.visionTimer);
    if (this.audioTimer) clearInterval(this.audioTimer);
    this.visionTimer = this.audioTimer = null;
    this.audioCtx?.close().catch(() => undefined);
    this.audioCtx = null;
    this.analyser = null;
    this.buf = null;
    this.setStatus({ sampling: false, face: false, hands: false, body: false, voice: false });
  }

  /** Stop sampling and release the camera and mic. Safe to call more than once. */
  stop() {
    this.stopSampling();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video = null;
    if (this.status.access === 'granted') this.setStatus({ access: 'idle' });
  }

  metrics(): BehaviorMetrics {
    return {
      bodyMovingShare: this.motion.bodyMovingShare(),
      handGestureShare: this.motion.handGestureShare(),
      faceEventsPerMin: this.face.eventsPerMinute(),
      syllablesPerSec: this.voice.syllablesPerSecond(),
      speechDb: this.voice.speechDb(),
      pitchSpreadSt: this.voice.pitchSpreadSemitones(),
      responseSec: medianResponseSeconds(this.responseTimes),
    };
  }

  finalize(): BehaviorScores {
    const m = this.metrics();
    // Numbers only, kept on this machine: useful for tuning the thresholds.
    console.info('[sensors] behaviour metrics', m);
    return scoreBehavior(m);
  }
}
