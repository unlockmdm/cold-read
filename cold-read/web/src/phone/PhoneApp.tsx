/**
 * The card camera, running on a phone propped above the table. It shows the
 * live camera, watches for a card being laid down, and sends a single still
 * frame to the server only when the station is waiting for a card and the
 * picture has just settled. The station advances on its own when a card is read.
 */
import { useEffect, useRef, useState } from 'react';
import { cardName, type Card } from '../logic/deck';
import { FrameGrabber } from './frameGrabber';
import { SceneWatch } from './sceneWatch';

type Status =
  | { kind: 'start' }
  | { kind: 'no-session' }
  | { kind: 'camera-error'; message: string }
  | { kind: 'connecting' }
  | { kind: 'no-station' }
  | { kind: 'waiting' }
  | { kind: 'watching'; slot: number }
  | { kind: 'reading'; slot: number }
  | { kind: 'seen'; card: Card; slot: number }
  | { kind: 'error'; message: string };

const SLOT_NAMES = ['past', 'present', 'future'];
const TICK_MS = 250;

const session = new URLSearchParams(location.search).get('s') ?? '';

export function PhoneApp() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<Status>(/^[a-z0-9]{6,32}$/.test(session) ? { kind: 'start' } : { kind: 'no-session' });
  const [started, setStarted] = useState(false);
  /** The last frame sent to be read, shown small in the corner so you can see what the server sees. */
  const [lastSent, setLastSent] = useState('');
  const [debug, setDebug] = useState('');

  // Live state the loop reads without re-rendering.
  const live = useRef({ slot: null as number | null, station: false, connected: false, inFlight: false, seenUntil: 0 });
  /** Set while the camera runs: reads the current frame right now (used by tap). */
  const scanNow = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!started) return;
    let stopped = false;
    let ws: WebSocket | null = null;
    let stream: MediaStream | null = null;
    let wakeLock: { release: () => Promise<void> } | null = null;
    let timer: number | null = null;
    let retry = 0;
    const watch = new SceneWatch();
    const grabber = new FrameGrabber();

    const showIdle = () => {
      const l = live.current;
      if (Date.now() < l.seenUntil || l.inFlight) return;
      if (!l.connected) setStatus({ kind: 'connecting' });
      else if (!l.station) setStatus({ kind: 'no-station' });
      else if (l.slot === null) setStatus({ kind: 'waiting' });
      else setStatus({ kind: 'watching', slot: l.slot });
    };

    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const sock = new WebSocket(`${proto}://${location.host}/api/ws?session=${session}&role=phone`);
      ws = sock;
      sock.onopen = () => {
        retry = 0;
        live.current.connected = true;
        showIdle();
      };
      sock.onmessage = (e) => {
        let msg: { type: string; [k: string]: unknown };
        try {
          msg = JSON.parse(String(e.data));
        } catch {
          return;
        }
        const l = live.current;
        if (msg.type === 'station') l.station = Boolean(msg.connected);
        if (msg.type === 'want') {
          const slot = typeof msg.slot === 'number' ? msg.slot : null;
          if (slot !== null && slot !== l.slot) watch.reset();
          l.slot = slot;
        }
        if (msg.type === 'card') {
          l.seenUntil = Date.now() + 2500;
          setStatus({ kind: 'seen', card: msg.card as Card, slot: Number(msg.slot) });
          navigator.vibrate?.(60);
          window.setTimeout(showIdle, 2600);
        }
        showIdle();
      };
      sock.onclose = () => {
        if (ws !== sock || stopped) return;
        live.current.connected = false;
        showIdle();
        window.setTimeout(connect, Math.min(10_000, 1000 * 2 ** retry++));
      };
    };

    const scan = async (video: HTMLVideoElement, slot: number) => {
      const l = live.current;
      l.inFlight = true;
      setStatus({ kind: 'reading', slot });
      const image = await grabber.jpeg(video);
      if (!image) {
        l.inFlight = false;
        return;
      }
      setLastSent(image);
      try {
        const res = await fetch('/api/card/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session, image }),
        });
        const data = (await res.json()) as { status: string; message?: string; retryable?: boolean };
        if (data.status === 'error') {
          watch.hold(performance.now(), data.retryable ? 3000 : 15000);
          setStatus({ kind: 'error', message: data.message ?? 'Could not read the card.' });
          l.seenUntil = Date.now() + 3000;
        }
        // "card" arrives over the socket too; "none", "idle" and "busy" just keep watching.
      } catch {
        watch.hold(performance.now(), 3000);
      } finally {
        l.inFlight = false;
        showIdle();
      }
    };

    const loop = async () => {
      const video = videoRef.current;
      const l = live.current;
      try {
      if (video && video.readyState >= 2 && video.videoWidth) {
        const thumb = await grabber.thumbnail(video);
        if (thumb) {
          setDebug(`${grabber.methodName} · light ${Math.round(thumb.mean * 100)}%`);
          const active = l.connected && l.station && l.slot !== null && !l.inFlight && !grabber.allBlank;
          if (watch.tick(thumb.pixels, performance.now(), active)) void scan(video, l.slot!);
        }
        if (grabber.allBlank && !l.inFlight && Date.now() > l.seenUntil) {
          setStatus({ kind: 'error', message: 'This browser gives blank camera pictures. Try opening the link in Chrome on this phone.' });
        }
      }
      } catch (e) {
        console.warn('[card camera] tick failed', e);
      } finally {
        // Always schedule the next tick, so one bad frame can never stop the camera.
        if (!stopped) timer = window.setTimeout(loop, TICK_MS);
      }
    };

    scanNow.current = () => {
      const video = videoRef.current;
      const l = live.current;
      // A tap always answers, so it never looks like nothing happened.
      if (!l.connected) setStatus({ kind: 'error', message: 'Not connected yet. Check the internet on this phone.' });
      else if (!l.station)
        setStatus({ kind: 'error', message: 'The station is not open. Scan the QR code on the station screen again.' });
      else if (l.slot === null) setStatus({ kind: 'error', message: 'Not time for a card yet. The station will ask for one.' });
      else if (video && !l.inFlight) return void scan(video, l.slot);
      else return;
      l.seenUntil = Date.now() + 3000;
      window.setTimeout(showIdle, 3000);
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
      } catch (e) {
        const denied = e instanceof DOMException && e.name === 'NotAllowedError';
        setStatus({
          kind: 'camera-error',
          message: denied
            ? 'Camera access was blocked. Allow the camera for this page in your browser settings, then reload.'
            : 'The camera could not start. Make sure this page is open over https and no other app is using the camera.',
        });
        return;
      }
      if (stopped) return stream.getTracks().forEach((t) => t.stop());
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play().catch(() => undefined);
      try {
        wakeLock = await (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null;
      } catch {
        /* the screen may dim; not fatal */
      }
      setStatus({ kind: 'connecting' });
      connect();
      void loop();
    })();

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      ws?.close();
      stream?.getTracks().forEach((t) => t.stop());
      void wakeLock?.release().catch(() => undefined);
    };
  }, [started]);

  return (
    <div className="phone">
      <video ref={videoRef} className="phone-video" playsInline muted autoPlay onClick={() => scanNow.current()} />
      <header className="phone-top">
        <span className="phone-wordmark">Cold Read</span>
        <span className="phone-sub">Card camera</span>
      </header>

      {status.kind === 'start' && (
        <div className="phone-centre">
          <p className="phone-lead">Prop this phone above the table so it looks straight down at where the cards go.</p>
          <button className="phone-btn" onClick={() => setStarted(true)}>
            Start the card camera
          </button>
        </div>
      )}
      {status.kind === 'no-session' && (
        <div className="phone-centre">
          <p className="phone-lead">Open this page by scanning the QR code on the station, so it knows which reading to join.</p>
        </div>
      )}
      {status.kind === 'camera-error' && (
        <div className="phone-centre">
          <p className="phone-lead">{status.message}</p>
        </div>
      )}

      {started && status.kind !== 'camera-error' && <PhoneStatus status={status} />}
      {started && (lastSent || debug) && (
        <div className="phone-debug" aria-hidden="true">
          {lastSent && <img src={lastSent} alt="" />}
          <span>{debug}</span>
        </div>
      )}
    </div>
  );
}

function PhoneStatus({ status }: { status: Status }) {
  let text = '';
  let tone: 'calm' | 'busy' | 'good' | 'bad' = 'calm';
  switch (status.kind) {
    case 'connecting':
      text = 'Connecting to the station';
      break;
    case 'no-station':
      text = 'The station is not open. Scan the QR code on the station screen.';
      break;
    case 'waiting':
      text = 'Connected. Waiting for the station to ask for a card';
      break;
    case 'watching':
      text = `Lay your ${SLOT_NAMES[status.slot] ?? ''} card face up, or tap to read`;
      tone = 'busy';
      break;
    case 'reading':
      text = 'Reading the card';
      tone = 'busy';
      break;
    case 'seen':
      text = `Got it: ${cardName(status.card)}`;
      tone = 'good';
      break;
    case 'error':
      text = status.message;
      tone = 'bad';
      break;
    default:
      return null;
  }
  return (
    <div className={`phone-status phone-status-${tone}`} role="status" aria-live="polite">
      {tone === 'busy' && <span className="phone-dot" />}
      {tone === 'good' && <span aria-hidden="true">✓</span>}
      <span>{text}</span>
    </div>
  );
}
