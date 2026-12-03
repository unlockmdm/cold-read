/**
 * Her voice, captions and lip sync (README section 8).
 *
 * Her lines are pre-recorded ElevenLabs clips (made by tools/voice/, stored in
 * assets/audio/voice with word timings), so captions and lip sync follow her
 * real voice. Lines that change per visitor (their name, cards and fortune)
 * are spoken live in the same voice by the server (/api/tts). If that fails,
 * the line falls back to browser speechSynthesis
 * (female voice by name hints, rate 0.92, pitch 1.18), where captions advance
 * on boundary events or a timer. Each caption word drives a run of mouth frames.
 */
import { HAS_SERVER } from './mode';

export type Mouth = 'rest' | 'open' | 'teeth';

export interface VoiceCallbacks {
  /** Speech started (true) or finished (false). */
  onTalking: (talking: boolean) => void;
  /** Index of the last caption word revealed (-1 = none). */
  onWord: (index: number) => void;
  onMouth: (mouth: Mouth) => void;
}

const VISEME: Record<string, Mouth> = (() => {
  const m: Record<string, Mouth> = {};
  'aouw'.split('').forEach((c) => (m[c] = 'open'));
  'eiycdgjknrstxzfvlhq'.split('').forEach((c) => (m[c] = 'teeth'));
  'mbp'.split('').forEach((c) => (m[c] = 'rest'));
  return m;
})();

interface Clip {
  id: string;
  text: string;
  words: { word: string; start: number; end: number }[];
}

const CLIP_BASE = `${import.meta.env.BASE_URL}audio/voice/`;
/** Same text, ignoring spacing and curly vs straight quotes. */
export const clipKey = (t: string) => t.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim();

const FEMALE_HINTS = ['female', 'samantha', 'victoria', 'karen', 'moira', 'tessa', 'fiona', 'susan', 'allison', 'ava', 'serena', 'zira', 'hazel', 'salli', 'joanna', 'kendra', 'kimberly', 'ivy', 'emma', 'amy', 'catherine', 'shelley', 'monica', 'paulina'];
const MALE_HINTS = ['male', 'david', 'daniel', 'alex', 'fred', 'george', 'james', 'mark', 'tom', 'oliver', 'aaron', 'nathan', 'rishi'];

export class Voice {
  private token = 0;
  private femaleVoice: SpeechSynthesisVoice | null | undefined = undefined;
  private fallbackTimer: number | null = null;
  private talkTimer: number | null = null;
  private mouthTimers: number[] = [];
  private lastWordIdx = -1;
  private clips = new Map<string, Clip>();
  private audioEls = new Map<string, HTMLAudioElement>();
  private playing: HTMLAudioElement | null = null;
  /** Live lines already fetched (or being fetched) from the server, by text. */
  private live = new Map<string, Promise<{ url: string; words: Clip['words'] } | null>>();

  constructor(private cb: VoiceCallbacks) {
    // Load the clip list and start fetching the audio, so every line is ready to play.
    fetch(`${CLIP_BASE}index.json`)
      .then((r) => (r.ok ? r.json() : { lines: [] }))
      .then((m: { lines: Clip[] }) => {
        for (const c of m.lines) {
          this.clips.set(clipKey(c.text), c);
          const a = new Audio(`${CLIP_BASE}${c.id}.mp3`);
          a.preload = 'auto';
          this.audioEls.set(c.id, a);
        }
      })
      .catch(() => undefined);
    const synth = window.speechSynthesis;
    if (synth) {
      try {
        synth.getVoices();
      } catch {
        /* ignore */
      }
      if ('onvoiceschanged' in synth) synth.onvoiceschanged = () => (this.femaleVoice = undefined);
    }
  }

  private pickVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | null {
    if (this.femaleVoice !== undefined) return this.femaleVoice;
    const voices = synth.getVoices?.() ?? [];
    if (!voices.length) return null;
    let found = voices.find((v) => /female/i.test(v.name));
    if (!found) found = voices.find((v) => FEMALE_HINTS.some((h) => v.name.toLowerCase().includes(h)));
    if (!found) {
      found = voices.find((v) => v.lang?.toLowerCase().startsWith('en') && !MALE_HINTS.some((h) => v.name.toLowerCase().includes(h)));
    }
    this.femaleVoice = found ?? null;
    return this.femaleVoice;
  }

  private stopMouth() {
    this.mouthTimers.forEach((t) => clearTimeout(t));
    this.mouthTimers = [];
  }

  /** Turn one word into a timed run of mouth frames, ending on rest. */
  private mouthWord(word: string) {
    this.stopMouth();
    const letters = String(word || '').toLowerCase().replace(/[^a-z]/g, '').split('');
    if (!letters.length) return;
    const runs: { f: Mouth; n: number }[] = [];
    letters.forEach((ch) => {
      const f = VISEME[ch] ?? 'teeth';
      if (runs.length && runs[runs.length - 1].f === f) runs[runs.length - 1].n += 1;
      else runs.push({ f, n: 1 });
    });
    if (!runs.some((r) => r.f !== 'rest')) runs.unshift({ f: 'teeth', n: 1 });
    const total = Math.min(560, Math.max(170, letters.length * 68));
    const perLetter = total / letters.length;
    let at = 0;
    runs.forEach((r) => {
      const dur = Math.max(55, r.n * perLetter);
      this.mouthTimers.push(window.setTimeout(() => this.cb.onMouth(r.f), at));
      at += dur;
    });
    this.mouthTimers.push(window.setTimeout(() => this.cb.onMouth('rest'), at));
  }

  /** Fetch a live line from the server ahead of time, so it plays without a pause. */
  prefetch(text: string) {
    const key = clipKey(text);
    if (this.clips.has(key) || this.live.has(key)) return;
    this.live.set(key, fetchLive(text));
  }

  /** Hand over audio the server already made for this line (with its word timings). */
  prime(text: string, audio: { url: string; words: Clip['words'] }) {
    this.live.set(clipKey(text), Promise.resolve(audio));
  }

  /**
   * Is this line ready to play in her voice within `waitMs`? True for recorded
   * clips, or once the server has sent the live line. Lets a caller pick a
   * recorded line instead of the browser voice when the server is slow.
   */
  async ready(text: string, waitMs: number): Promise<boolean> {
    if (this.clips.has(clipKey(text))) return true;
    const timeout = new Promise<null>((r) => window.setTimeout(() => r(null), waitMs));
    return (await Promise.race([this.liveLine(text), timeout])) !== null;
  }

  private liveLine(text: string) {
    const key = clipKey(text);
    const p = this.live.get(key) ?? fetchLive(text);
    this.live.set(key, p);
    // Failed fetches are not kept, so a later try can succeed.
    void p.then((r) => {
      if (!r) this.live.delete(key);
    });
    return p;
  }

  private stopClip() {
    if (!this.playing) return;
    const a = this.playing;
    this.playing = null;
    a.onended = a.onerror = null;
    a.pause();
  }

  private clearTimers() {
    if (this.talkTimer) clearTimeout(this.talkTimer);
    if (this.fallbackTimer) clearInterval(this.fallbackTimer);
    this.talkTimer = null;
    this.fallbackTimer = null;
  }

  /** Stop speaking immediately (screen change, reset). */
  cancel() {
    this.token++;
    this.clearTimers();
    this.stopMouth();
    this.stopClip();
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
  }

  /**
   * Speak a line. onDone fires once, when she actually finishes.
   * `captionOnly`: if her voice is not available, show the words without
   * sound instead of using the browser's robot voice.
   */
  speak(text: string, onDone?: () => void, opts: { captionOnly?: boolean } = {}) {
    this.clearTimers();
    this.stopClip();
    const token = ++this.token;
    this.lastWordIdx = -1;
    this.cb.onTalking(true);
    this.cb.onWord(-1);

    const words = text.split(/\s+/).filter(Boolean);
    let searchFrom = 0;
    const offsets = words.map((w) => {
      const idx = text.indexOf(w, searchFrom);
      const start = idx >= 0 ? idx : searchFrom;
      searchFrom = start + w.length;
      return start;
    });

    const setWord = (i: number) => {
      if (this.token !== token) return;
      const c = Math.max(-1, Math.min(words.length - 1, i));
      if (c !== this.lastWordIdx) {
        this.lastWordIdx = c;
        this.cb.onWord(c);
        if (c >= 0) this.mouthWord(words[c]);
      }
    };
    const toOffset = (charIndex: number) => {
      let idx = 0;
      offsets.forEach((o, i) => {
        if (charIndex >= o) idx = i;
      });
      setWord(idx);
    };

    let boundaryFired = false;
    const startFallback = (msPerWord: number) => {
      const start = Date.now();
      this.fallbackTimer = window.setInterval(() => {
        if (this.token !== token || boundaryFired) {
          if (this.fallbackTimer) clearInterval(this.fallbackTimer);
          this.fallbackTimer = null;
          return;
        }
        const i = Math.floor((Date.now() - start) / msPerWord);
        if (i >= words.length - 1) {
          setWord(words.length - 1);
          if (this.fallbackTimer) clearInterval(this.fallbackTimer);
          this.fallbackTimer = null;
          return;
        }
        setWord(i);
      }, 60);
    };

    let doneFired = false;
    const finish = () => {
      if (this.token !== token) return;
      this.clearTimers();
      this.stopMouth();
      this.lastWordIdx = words.length - 1;
      this.cb.onWord(words.length - 1);
      this.cb.onMouth('rest');
      this.cb.onTalking(false);
      if (onDone && !doneFired) {
        doneFired = true;
        onDone();
      }
    };

    const speakWithBrowser = () => {
      if (opts.captionOnly) {
        startFallback(330);
        this.talkTimer = window.setTimeout(finish, words.length * 330 + 1500);
        return;
      }
      const synth = window.speechSynthesis;
      if (!synth) {
        startFallback(280);
        this.talkTimer = window.setTimeout(finish, Math.max(1600, words.length * 280));
        return;
      }
      const trySpeak = (attempt: number) => {
        if (this.token !== token) return;
        const voice = this.pickVoice(synth);
        if (!voice && attempt < 5) {
          window.setTimeout(() => trySpeak(attempt + 1), 150);
          return;
        }
        try {
          synth.cancel();
          const u = new SpeechSynthesisUtterance(text);
          u.rate = 0.92;
          u.pitch = 1.18;
          if (voice) u.voice = voice;
          u.onboundary = (e) => {
            if (this.token !== token) return;
            boundaryFired = true;
            if (this.fallbackTimer) clearInterval(this.fallbackTimer);
            this.fallbackTimer = null;
            toOffset(typeof e.charIndex === 'number' ? e.charIndex : 0);
          };
          u.onend = finish;
          u.onerror = finish;
          synth.speak(u);
          // Give boundary events a head start; if none come, use the timer.
          window.setTimeout(() => {
            if (this.token === token && !boundaryFired) startFallback(260 / Math.max(0.5, u.rate));
          }, 500);
          // Safety net: some browsers never fire onend (e.g. no voices installed).
          this.talkTimer = window.setTimeout(finish, Math.max(4000, words.length * 600));
        } catch {
          startFallback(280);
          this.talkTimer = window.setTimeout(finish, Math.max(1600, words.length * 280));
        }
      };
      trySpeak(0);
    };

    /** Play her voice from an audio element, with word timings driving captions and the mouth. */
    const playWith = (el: HTMLAudioElement, timings: Clip['words']) => {
      el.currentTime = 0;
      this.playing = el;
      const ticker = window.setInterval(() => {
        if (this.token !== token) return clearInterval(ticker);
        let i = -1;
        timings.forEach((w, k) => {
          if (el.currentTime >= w.start) i = k;
        });
        if (i >= 0) setWord(i);
      }, 40);
      this.fallbackTimer = ticker;
      el.onended = () => {
        this.playing = null;
        finish();
      };
      // Audio that will not play (missing file, blocked) falls back to the browser voice.
      let fellBack = false;
      const fallBack = () => {
        if (fellBack || this.token !== token) return;
        fellBack = true;
        clearInterval(ticker);
        this.stopClip();
        speakWithBrowser();
      };
      el.onerror = fallBack;
      el.play().catch(fallBack);
      // Safety net in case "ended" never arrives.
      const last = timings[timings.length - 1];
      this.talkTimer = window.setTimeout(finish, ((last?.end ?? words.length * 0.4) + 2.5) * 1000);
    };

    // 1. A recorded clip.
    const clip = this.clips.get(clipKey(text));
    const el = clip && this.audioEls.get(clip.id);
    if (clip && el) return playWith(el, clip.words);

    // 2. Spoken live by the server in the same voice.
    void this.liveLine(text).then((r) => {
      if (this.token !== token) return;
      if (r) playWith(new Audio(r.url), r.words);
      else speakWithBrowser();
    });
  }
}

const LIVE_TIMEOUT_MS = 12000;

/** Ask the server to speak a line. Resolves to null if it cannot (no key, offline, slow). */
async function fetchLive(text: string): Promise<{ url: string; words: Clip['words'] } | null> {
  if (!HAS_SERVER) return null;
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(LIVE_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { audio: string; words: Clip['words'] };
    const bytes = Uint8Array.from(atob(data.audio), (c) => c.charCodeAt(0));
    return { url: URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' })), words: data.words };
  } catch {
    return null;
  }
}
