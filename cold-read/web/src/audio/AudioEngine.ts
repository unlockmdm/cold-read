/**
 * One shared AudioContext for music and sound effects (README section 8).
 * The context can only start after a user gesture (browser autoplay rules),
 * so unlock() is called from the first pointerdown/keydown.
 */
import { AUDIO, type SfxName } from '../assets';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicStarting = false;
  private sfxRaw: Partial<Record<SfxName, ArrayBuffer>> = {};
  private sfxBufs: Partial<Record<SfxName, AudioBuffer | 'pending'>> = {};
  private sceneTimers: number[] = [];
  /** Time of the last non-generic effect; lets the button click stay quiet when another effect fired. */
  lastSfxAt = 0;
  on = true;

  /** Fetch the effect files straight away so they are ready to decode once sound is allowed. */
  prefetch() {
    (Object.keys(AUDIO.sfx) as SfxName[]).forEach((name) => {
      fetch(AUDIO.sfx[name])
        .then((r) => r.arrayBuffer())
        .then((b) => {
          this.sfxRaw[name] = b;
          this.decode(name);
        })
        .catch(() => {});
    });
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    try {
      this.ctx = new AC();
    } catch {
      return null;
    }
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.on ? 1 : 0;
    this.sfxGain.connect(this.ctx.destination);
    this.ctx.resume?.().catch(() => {});
    return this.ctx;
  }

  private decode(name: SfxName) {
    const ctx = this.ctx;
    const raw = this.sfxRaw[name];
    if (!ctx || !raw || this.sfxBufs[name]) return;
    this.sfxBufs[name] = 'pending';
    ctx.decodeAudioData(
      raw.slice(0),
      (buf) => (this.sfxBufs[name] = buf),
      () => delete this.sfxBufs[name],
    );
  }

  /** First user gesture: create the context, decode effects, start music. */
  unlock() {
    this.ensure();
    (Object.keys(this.sfxRaw) as SfxName[]).forEach((n) => this.decode(n));
    if (this.on) this.startMusic();
  }

  /** generic = the button click; anything else marks a "real" effect. */
  play(name: SfxName, vol = 1, generic = false) {
    if (!generic) this.lastSfxAt = Date.now();
    const ctx = this.ctx;
    const buf = this.sfxBufs[name];
    if (!ctx || !buf || buf === 'pending' || !this.sfxGain || !this.on) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = vol;
      src.connect(g);
      g.connect(this.sfxGain);
      src.start();
    } catch {
      /* ignore */
    }
  }

  /** Schedule an effect for a moment in a scene; cancelled by clearScene(). */
  scene(atSec: number, fire: () => void) {
    this.sceneTimers.push(window.setTimeout(fire, atSec * 1000));
  }

  clearScene() {
    this.sceneTimers.forEach((t) => clearTimeout(t));
    this.sceneTimers = [];
  }

  /**
   * The track is a 20 s swell that fades to silence at both ends, so a new
   * copy starts 4 s before the previous one ends: a continuous drone.
   */
  startMusic() {
    if (this.musicStarting) return;
    const ctx = this.ensure();
    if (!ctx) return;
    this.musicStarting = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(ctx.destination);
    this.musicGain = gain;
    ctx.resume?.().catch(() => {});
    fetch(AUDIO.music)
      .then((r) => r.arrayBuffer())
      .then((b) => new Promise<AudioBuffer>((res, rej) => ctx.decodeAudioData(b, res, rej)))
      .then((buf) => {
        const OVERLAP = 4;
        const period = Math.max(1, buf.duration - OVERLAP);
        let next = ctx.currentTime + 0.05;
        const schedule = () => {
          while (next < ctx.currentTime + 6) {
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.connect(gain);
            src.start(next);
            next += period;
          }
        };
        schedule();
        this.musicTimer = window.setInterval(schedule, 1000);
        this.setVolume(this.on);
      })
      .catch(() => {
        this.musicStarting = false;
      });
  }

  /** Sound toggle: fades music and mutes effects together. */
  setOn(on: boolean) {
    this.on = on;
    if (on && !this.musicGain) this.startMusic();
    else this.setVolume(on);
  }

  private setVolume(on: boolean) {
    const ctx = this.ctx;
    const g = this.musicGain;
    if (!ctx) return;
    const t = ctx.currentTime;
    try {
      if (g) {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(g.gain.value, t);
        g.gain.linearRampToValueAtTime(on ? 0.35 : 0, t + (on ? 2.5 : 0.6));
      }
      this.sfxGain?.gain.setValueAtTime(on ? 1 : 0, t);
      if (on) ctx.resume?.().catch(() => {});
    } catch {
      /* ignore */
    }
  }

  dispose() {
    this.clearScene();
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
