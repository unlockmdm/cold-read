/**
 * Spoken yes or no, for the invitation and the consent question.
 *
 * Uses the browser's speech recognition, on the device when the browser
 * supports it (Chrome downloads an English language pack once, when staff wake
 * the station), so the visitor's voice does not leave the laptop. Only the
 * yes/no decision is kept; the words are dropped.
 */

export type Answer = 'yes' | 'no';

const NO = [
  /\bno\b/, /\bnope\b/, /\bnah\b/, /\bnot (now|today|really|interested|right now)\b/, /\bno thanks?\b/,
  /\bi (don'?t|do not) (want|think so)\b/, /\bmaybe later\b/, /\bpass\b/, /\bnever\b/, /\bdon'?t\b/, /\bstop\b/,
];
const YES = [
  /\byes\b/, /\byeah\b/, /\byep\b/, /\byup\b/, /\bya\b/, /\bsure\b/, /\bok(ay)?\b/, /\bof course\b/, /\bplease\b/,
  /\babsolutely\b/, /\bdefinitely\b/, /\blet'?s (go|do it)\b/, /\bgo ahead\b/, /\bi do\b/, /\bi would\b/, /\bwhy not\b/,
  /\bi'?d love\b/, /\bsounds good\b/, /\bgo for it\b/, /\bfine\b/, /\byou do\b/, /\byou have (it|my permission)\b/,
  /\bi agree\b/, /\bi consent\b/, /\bcorrect\b/, /\balright\b/, /\ball right\b/,
];
/** Polite ways of saying no that contain a "yes" word ("I'm good", "no thank you"). */
const NO_DESPITE_YES = [/^know$/, /\bi'?m (good|fine|okay|ok|alright|all right) (thanks|thank you)\b/, /^(i'?m|im) (good|fine|okay|ok|alright)$/, /\bno thank/, /\bmaybe (later|another time|next time)\b/, /\bnot interested\b/];
/** Phrases that contain a "no" word but mean yes. */
const YES_DESPITE_NO = [/\bwhy not\b/, /\bi don'?t mind\b/, /\bno problem\b/, /\bdon'?t see why not\b/, /\bno doubt\b/];

/** Reads a transcript as yes, no, or null when it is not clearly either. */
export function parseYesNo(transcript: string): Answer | null {
  const t = transcript.toLowerCase().replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (NO_DESPITE_YES.some((r) => r.test(t))) return 'no';
  if (YES_DESPITE_NO.some((r) => r.test(t))) return 'yes';
  const no = NO.some((r) => r.test(t));
  const yes = YES.some((r) => r.test(t));
  if (no && !yes) return 'no';
  if (yes && !no) return 'yes';
  return null; // both or neither: ask again
}

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
interface RecognitionCtor {
  new (): Recognition;
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string>;
  install?: (o: { langs: string[]; processLocally: boolean }) => Promise<boolean>;
}

const ctor = (): RecognitionCtor | null => {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

let local: boolean | null = null;
let preparing: Promise<boolean> | null = null;
const warned = new Set<string>();
/** Logs each kind of recognition problem once, so it shows up in the console without flooding it. */
function warnOnce(code: string, detail: string) {
  if (warned.has(code)) return;
  warned.add(code);
  console.warn(`[speech] ${code}: ${detail}`);
}

/**
 * Makes on-device recognition ready if the browser offers it. Call from a
 * click (staff waking the station): the one-time download needs one.
 * Returns true when recognition will run on the device.
 */
export function prepareLocalSpeech(): Promise<boolean> {
  // One attempt at a time; a failed or unfinished one can be retried later.
  preparing ??= installLocal().finally(() => {
    preparing = null;
  });
  return preparing;
}

async function installLocal(): Promise<boolean> {
  const SR = ctor();
  if (!SR?.available) return (local = false);
  const opts = { langs: ['en-US'], processLocally: true };
  try {
    let state = await SR.available(opts);
    if (state === 'downloadable' || state === 'downloading') {
      await SR.install?.(opts);
      state = await SR.available(opts);
    }
    local = state === 'available';
    console.info(`[speech] on-device recognition: ${state}`);
  } catch (e) {
    local = false;
    console.info('[speech] on-device recognition unavailable, using the browser service', e);
  }
  return local;
}

export const speechSupported = () => !!ctor();
export const speechIsLocal = () => local === true;

/**
 * Listens until `parse` recognises what was said, or until `timeoutMs` passes.
 * onHeard(null) means it timed out. With finalOnly, only finished phrases are
 * parsed (for longer answers, where half a phrase could match the wrong thing).
 */
export class SpeechListener {
  private rec: Recognition | null = null;
  private timer: number | null = null;
  private done = false;

  listenFor<T>(
    parse: (words: string) => T | null,
    onHeard: (a: T | null, words: string) => void,
    { timeoutMs = 9000, finalOnly = false, onUnclear }: { timeoutMs?: number; finalOnly?: boolean; onUnclear?: (words: string) => void } = {},
  ) {
    this.stop();
    const SR = ctor();
    if (!SR) {
      onHeard(null, '');
      return;
    }
    this.done = false;
    let lastWords = '';
    const finish = (a: T | null) => {
      if (this.done) return;
      this.done = true;
      this.stop();
      onHeard(a, lastWords);
    };
    let startedAt = 0;
    let lastError = '';
    const start = () => {
      if (this.done) return;
      startedAt = performance.now();
      lastError = '';
      try {
        const rec = new SR();
        this.rec = rec;
        rec.lang = 'en-US';
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        if (local) rec.processLocally = true;
        rec.onresult = (e) => {
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const final = Boolean(e.results[i].isFinal);
            if (finalOnly && !final) continue;
            const words = e.results[i][0].transcript;
            lastWords = words;
            const a = parse(words);
            // Act on a clear answer straight away.
            if (a != null) return finish(a);
            if (final && words.trim()) onUnclear?.(words);
          }
        };
        // Recognition stops itself after silence; keep listening until timeout.
        rec.onend = () => {
          this.rec = null;
          if (this.done) return;
          // A session that died straight away (an error, not silence) waits a moment
          // before trying again, instead of spinning in a tight loop.
          const quick = performance.now() - startedAt < 1500;
          const wait = lastError && lastError !== 'no-speech' && lastError !== 'aborted' ? 1000 : quick ? 400 : 0;
          if (wait) window.setTimeout(start, wait);
          else start();
        };
        rec.onerror = (e) => {
          lastError = e.error;
          const engine = rec.processLocally ? 'on-device' : 'browser service';
          if (e.error === 'no-speech' || e.error === 'aborted') return;
          if (e.error === 'not-allowed') {
            warnOnce('not-allowed', 'microphone permission is blocked for this site');
            return finish(null);
          }
          warnOnce(`${e.error}-${engine}`, `recognition failed using the ${engine}`);
          if (rec.processLocally) {
            // The on-device model is not usable here; fall back to the browser service.
            local = false;
          } else {
            // The browser service failed (offline, or a browser without it): try the
            // on-device model, which may have finished downloading since.
            void prepareLocalSpeech();
          }
        };
        rec.start();
      } catch {
        finish(null);
      }
    };
    start();
    this.timer = window.setTimeout(() => finish(null), timeoutMs);
  }

  stop() {
    this.done = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    try {
      this.rec?.abort();
    } catch {
      /* ignore */
    }
    this.rec = null;
  }
}

/** Listens until a clear yes or no is heard, or until `timeoutMs` passes. */
export class YesNoListener extends SpeechListener {
  listen(onHeard: (a: Answer | null, words: string) => void, timeoutMs = 9000) {
    this.listenFor(parseYesNo, onHeard, { timeoutMs });
  }
}
