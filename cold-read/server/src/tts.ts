/**
 * Her voice for lines that cannot be recorded ahead of time: the visitor's
 * name, the cards they drew and their fortune. Same ElevenLabs voice as the
 * recorded clips (tools/voice), on the fast model so she answers quickly.
 *
 * The key stays here on the server (ELEVENLABS_API_KEY in server/.env).
 * Results are cached in memory, so a repeated line costs nothing.
 */

const VOICE_ID = process.env.ELEVENLABS_VOICE_ID || 'KCExatSD9BiwkOnmmO8m';
const MODEL_ID = process.env.ELEVENLABS_MODEL || 'eleven_flash_v2_5';
const VOICE_SETTINGS = { stability: 0.5, similarity_boost: 0.8, style: 0.3, use_speaker_boost: true };
export const MAX_TTS_CHARS = 1500;

export interface Spoken {
  /** MP3, base64. */
  audio: string;
  words: { word: string; start: number; end: number }[];
}

export class TtsError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const cache = new Map<string, Spoken>();
const CACHE_MAX = 300;

export const ttsAvailable = () => Boolean(process.env.ELEVENLABS_API_KEY);

interface Alignment {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}

/** Characters with times -> words with times, split on whitespace (same as the recorded clips). */
export function wordTimings(a: Alignment | undefined): Spoken['words'] {
  const words: Spoken['words'] = [];
  if (!a) return words;
  let cur = '';
  let start = 0;
  let end = 0;
  a.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) {
      if (cur) words.push({ word: cur, start, end });
      cur = '';
      return;
    }
    if (!cur) start = a.character_start_times_seconds[i];
    cur += ch;
    end = a.character_end_times_seconds[i];
  });
  if (cur) words.push({ word: cur, start, end });
  return words.map((w) => ({ ...w, start: Math.round(w.start * 1000) / 1000, end: Math.round(w.end * 1000) / 1000 }));
}

export async function speak(text: string): Promise<Spoken> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new TtsError('No ElevenLabs key on the server.', 503);
  const hit = cache.get(text);
  if (hit) return hit;

  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ text, model_id: MODEL_ID, voice_settings: VOICE_SETTINGS }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 200);
    throw new TtsError(`ElevenLabs ${res.status}: ${detail}`, res.status === 401 || res.status === 403 ? 503 : 502);
  }
  const data = (await res.json()) as { audio_base64: string; alignment?: Alignment; normalized_alignment?: Alignment };
  const out: Spoken = { audio: data.audio_base64, words: wordTimings(data.alignment ?? data.normalized_alignment) };
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(text, out);
  return out;
}
