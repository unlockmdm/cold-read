/**
 * Listens for the participant's name on the name screen. Starts after she has
 * finished asking (so her own voice is never transcribed) and restarts itself
 * after pauses until stop() is called (typing in the field, or leaving).
 * Only the latest phrase is used and only the name is kept from it, so
 * "um, my name is Nish" becomes "Nish". Nothing is stored.
 */

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

export const titleCaseName = (transcript: string) =>
  transcript
    .trim()
    .replace(/[.!?]+$/, '')
    .replace(/\w\S*/g, (t) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase());

const NAME_CUES = /\b(?:my name is|my name's|the name is|name is|name's|i am|i'm|im|it is|it's|its|this is|call me|they call me)\b/g;
/** Words that are never part of a name: fillers, greetings, and the words of the question or on-screen hint. */
const NOT_NAME = new Set([
  'um', 'uh', 'er', 'erm', 'hmm', 'mm', 'ah', 'oh', 'hi', 'hello', 'hey', 'so', 'well', 'okay', 'ok', 'yeah', 'yes', 'no',
  'the', 'a', 'and', 'type', 'or', 'say', 'your', 'you', 'name', 'names', "name's", 'what', "what's", 'whats', 'is', 'my', 'please',
  'thanks', 'thank', 'its', "it's", 'just', 'like', 'now', 'me', 'i', "i'm", 'im', 'am', 'call', 'this', 'let', "let's", 'get',
  'to', 'know', 'shall', 'we', 'nice', 'meet',
]);

/** Pulls just the name out of a phrase. Returns '' if there is no name in it. */
export function extractName(transcript: string): string {
  let t = transcript.toLowerCase().replace(/[^a-z' -]+/g, ' ').replace(/\s+/g, ' ').trim();
  // Take what comes after the last "my name is" / "I'm" / "call me".
  let cueEnd = -1;
  for (const m of t.matchAll(NAME_CUES)) cueEnd = m.index! + m[0].length;
  if (cueEnd >= 0) t = t.slice(cueEnd);
  const words = t.split(' ').map((w) => w.replace(/^'+|'+$/g, '')).filter((w) => w && !NOT_NAME.has(w));
  return titleCaseName(words.slice(0, 2).join(' '));
}

export class NameListener {
  private rec: Recognition | null = null;
  private auto = false;

  constructor(private onName: (name: string, final: boolean) => void) {}

  get supported() {
    const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
    return Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition);
  }

  start() {
    const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
    const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SR) return;
    this.auto = true;
    try {
      this.rec?.stop();
    } catch {
      /* ignore */
    }
    try {
      const rec = new SR();
      this.rec = rec;
      rec.lang = 'en-US';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        // Only the latest phrase, never everything heard since listening began.
        const last = e.results[e.results.length - 1];
        const name = extractName(last[0].transcript);
        if (name) this.onName(name, Boolean((last as unknown as { isFinal?: boolean }).isFinal));
      };
      rec.onend = () => {
        this.rec = null;
        if (this.auto) this.start();
      };
      rec.onerror = () => {
        this.rec = null;
        this.auto = false;
      };
      rec.start();
    } catch {
      this.rec = null;
    }
  }

  stop() {
    this.auto = false;
    try {
      this.rec?.stop();
    } catch {
      /* ignore */
    }
    this.rec = null;
  }
}
