/**
 * Cold Read server. In development it runs on 127.0.0.1:8787 and the web dev
 * server forwards /api here. In production (PORT set by the host) it also
 * serves the built web app, so the station, the phone page and the API share
 * one https address.
 *
 *   GET  /api/health       status and recogniser mode
 *   GET  /api/lan          the ngrok tunnel address (if running) and LAN addresses, for the pairing link
 *   POST /api/card/scan    { session, image } -> the new card on the table, if any
 *   POST /api/reading      the reading handoff (PRD 6.6) -> { fortuneText, advice, usedCategories }, written by Claude
 *   POST /api/tts          { text } -> { audio, words }: her voice for lines that cannot be pre-recorded
 *   POST /api/explain      one tapped results card -> { text, audio?, words? }: written by Claude, in her voice
 *   WS   /api/ws?session=<id>&role=station|phone
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { WebSocketServer } from 'ws';
import { RecognizerError, recognizeCards, recognizerMode } from './recognize';
import { ExplainError, ExplainInput, writeExplanation } from './explain';
import { ReadingError, ReadingInput, writeReading } from './reading';
import { MAX_TTS_CHARS, TtsError, speak, ttsAvailable } from './tts';
import {
  SESSION_ID, broadcast, findSession, getSession, handleStationMessage, join, leave, pickNewCard, type Role,
} from './sessions';
import { LIMITS, RateLimiter, clientIp } from './limits';
import { serveStatic, staticEnabled, STATIC_DIR } from './static';

const PORT = Number(process.env.PORT) || 8787;
const MAX_BODY = 4 * 1024 * 1024;
// Loopback in development; every interface when a host gives us a PORT.
const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const SERVE_APP = staticEnabled() && process.env.SERVE_APP !== '0' && Boolean(process.env.PORT || process.env.SERVE_APP);

const limiters = {
  reading: new RateLimiter(LIMITS.reading),
  tts: new RateLimiter(LIMITS.tts),
  scan: new RateLimiter(LIMITS.scan),
  explain: new RateLimiter(LIMITS.explain),
};
/** True if over the limit (and the 429 is already sent). */
function limited(kind: keyof typeof limiters, req: IncomingMessage, res: ServerResponse): boolean {
  if (limiters[kind].take(clientIp(req))) return false;
  console.warn(`[limit] ${kind} limit reached`);
  json(res, 429, { error: 'Too many requests. Try again later.', status: 'error', retryable: false });
  return true;
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/**
 * The public https address of a running ngrok tunnel, if any (npm run tunnel in
 * cold-read/web). Read from ngrok's local agent API, which only listens on this machine.
 */
async function tunnelUrl(): Promise<string | null> {
  try {
    const res = await fetch('http://127.0.0.1:4040/api/tunnels', { signal: AbortSignal.timeout(600) });
    const data = (await res.json()) as { tunnels?: { public_url?: string; config?: { addr?: string } }[] };
    const t = data.tunnels?.find((x) => x.public_url?.startsWith('https://') && x.config?.addr?.includes('5173'));
    return t?.public_url ?? null;
  } catch {
    return null;
  }
}

function lanAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a!.address);
}

async function handleScan(req: IncomingMessage, res: ServerResponse) {
  let body: { session?: unknown; image?: unknown };
  try {
    body = JSON.parse(await readBody(req));
  } catch {
    return json(res, 400, { status: 'error', message: 'Bad request body.' });
  }
  const id = typeof body.session === 'string' ? body.session : '';
  const image = typeof body.image === 'string' ? body.image.replace(/^data:image\/jpeg;base64,/, '') : '';
  if (!SESSION_ID.test(id) || !image) return json(res, 400, { status: 'error', message: 'Missing session or image.' });

  const s = findSession(id);
  if (!s?.want) return json(res, 200, { status: 'idle' });
  if (s.scanning) return json(res, 200, { status: 'busy' });

  const want = s.want;
  s.scanning = true;
  broadcast(s, 'station', { type: 'scanning', on: true });
  try {
    const found = await recognizeCards(image, want.seen);
    // The station may have moved on while we were reading.
    if (s.want !== want) return json(res, 200, { status: 'idle' });
    const card = pickNewCard(found, want.seen);
    // Card names only; the image itself is never logged.
    const names = found.map((c) => `${c.rank}${c.suit[0]}`).join(' ') || 'no card';
    console.log(`[scan] slot ${want.slot + 1}: saw ${names}${card ? ` -> new ${card.rank} of ${card.suit}` : ''}`);
    if (!card) return json(res, 200, { status: 'none', visible: found.length });
    s.want = null;
    broadcast(s, 'all', { type: 'card', slot: want.slot, card });
    broadcast(s, 'phone', { type: 'want', slot: null });
    return json(res, 200, { status: 'card', slot: want.slot, card });
  } catch (error) {
    const e = error instanceof RecognizerError ? error : new RecognizerError(String(error), true);
    console.warn('[scan]', e.message);
    broadcast(s, 'station', { type: 'scan-error', message: e.message });
    return json(res, 200, { status: 'error', message: e.message, retryable: e.retryable });
  } finally {
    s.scanning = false;
    broadcast(s, 'station', { type: 'scanning', on: false });
  }
}

async function handleReading(req: IncomingMessage, res: ServerResponse) {
  let input: ReadingInput;
  try {
    input = ReadingInput.parse(JSON.parse(await readBody(req)));
  } catch {
    return json(res, 400, { error: 'Bad reading request.' });
  }
  const t0 = Date.now();
  try {
    const out = await writeReading(input);
    // The cards and archetype only; nothing about the visitor is logged.
    console.log(`[reading] ${input.archetype.name} / ${input.cards.map((c) => c.name).join(', ')} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    return json(res, 200, out);
  } catch (error) {
    const msg = error instanceof ReadingError ? error.message : String(error);
    console.warn('[reading]', msg);
    return json(res, 502, { error: msg });
  }
}

async function handleExplain(req: IncomingMessage, res: ServerResponse) {
  let input: ExplainInput;
  try {
    input = ExplainInput.parse(JSON.parse(await readBody(req)));
  } catch {
    return json(res, 400, { error: 'Bad explain request.' });
  }
  const t0 = Date.now();
  let text: string;
  try {
    text = await writeExplanation(input);
  } catch (error) {
    const msg = error instanceof ExplainError ? error.message : String(error);
    console.warn('[explain]', msg);
    return json(res, 502, { error: msg });
  }
  // Her voice. Without it the station shows the words as a caption only, never a robot voice.
  let spoken: Awaited<ReturnType<typeof speak>> | null = null;
  try {
    spoken = await speak(text);
  } catch (error) {
    console.warn('[explain] voice failed:', error instanceof TtsError ? error.message : String(error));
  }
  // What kind of card only; nothing about the visitor is logged.
  console.log(`[explain] ${input.kind} in ${((Date.now() - t0) / 1000).toFixed(1)}s${spoken ? '' : ' (no voice)'}`);
  return json(res, 200, { text, ...(spoken ?? {}) });
}

async function handleTts(req: IncomingMessage, res: ServerResponse) {
  let text = '';
  try {
    const body = JSON.parse(await readBody(req)) as { text?: unknown };
    text = typeof body.text === 'string' ? body.text.trim() : '';
  } catch {
    /* handled below */
  }
  if (!text || text.length > MAX_TTS_CHARS) return json(res, 400, { error: 'Bad text.' });
  try {
    return json(res, 200, await speak(text));
  } catch (error) {
    const e = error instanceof TtsError ? error : new TtsError(String(error), 502);
    console.warn('[tts]', e.message);
    return json(res, e.status, { error: e.message });
  }
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/api/health') return json(res, 200, { ok: true, recognizer: recognizerMode(), tts: ttsAvailable() });
  if (req.method === 'POST' && url.pathname === '/api/reading') {
    if (limited('reading', req, res)) return;
    handleReading(req, res).catch((e) => json(res, 500, { error: String(e) }));
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api/explain') {
    if (limited('explain', req, res)) return;
    handleExplain(req, res).catch((e) => json(res, 500, { error: String(e) }));
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api/tts') {
    if (limited('tts', req, res)) return;
    handleTts(req, res).catch((e) => json(res, 500, { error: String(e) }));
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/lan') {
    tunnelUrl().then((publicUrl) => json(res, 200, { addresses: lanAddresses(), publicUrl }));
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api/card/scan') {
    if (limited('scan', req, res)) return;
    handleScan(req, res).catch((e) => json(res, 500, { status: 'error', message: String(e) }));
    return;
  }
  if (SERVE_APP && !url.pathname.startsWith('/api/') && serveStatic(req, res, url.pathname)) return;
  json(res, 404, { error: 'Not found' });
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const id = url.searchParams.get('session') ?? '';
  const role = url.searchParams.get('role') as Role | null;
  if (url.pathname !== '/api/ws' || !SESSION_ID.test(id) || (role !== 'station' && role !== 'phone')) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    const s = getSession(id);
    join(s, role, ws);
    if (role === 'station') ws.on('message', (data) => handleStationMessage(s, data.toString()));
    ws.on('close', () => leave(s, role, ws));
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Cold Read server on http://${HOST}:${PORT} (card recogniser: ${recognizerMode()})`);
  if (SERVE_APP) console.log(`Serving the web app from ${STATIC_DIR}`);
});
