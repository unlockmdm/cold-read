/**
 * The station's side of the card camera link. Joins a session on the server
 * over a WebSocket, says which card slot it is waiting for, and hears back
 * when the phone is connected and when a card has been recognised.
 *
 * The session id is kept in localStorage so a paired phone survives a page reload.
 */
import type { Card } from './deck';
import { HAS_SERVER } from './mode';

export interface TableLinkEvents {
  onPhone: (connected: boolean) => void;
  onServer: (connected: boolean) => void;
  onCard: (slot: number, card: Card) => void;
  onScanning: (on: boolean) => void;
  onError: (message: string) => void;
}

const STORAGE_KEY = 'coldread.session';

function sessionId(): string {
  let id = '';
  try {
    id = localStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    /* storage blocked: a fresh id per load is fine */
  }
  if (!/^[a-z0-9]{6,32}$/.test(id)) {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    id = Array.from(bytes, (b) => (b % 36).toString(36)).join('') + Date.now().toString(36).slice(-4);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      /* ignore */
    }
  }
  return id;
}

export class TableLink {
  readonly session = sessionId();
  private ws: WebSocket | null = null;
  private want: { slot: number | null; seen: Card[] } = { slot: null, seen: [] };
  private retry = 0;
  private retryTimer: number | null = null;
  private closed = false;

  constructor(private events: TableLinkEvents) {}

  connect() {
    this.closed = false;
    if (!HAS_SERVER) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/api/ws?session=${this.session}&role=station`);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.events.onServer(true);
      this.flushWant();
    };
    ws.onmessage = (e) => {
      let msg: { type: string; [k: string]: unknown };
      try {
        msg = JSON.parse(String(e.data));
      } catch {
        return;
      }
      if (msg.type === 'phone') this.events.onPhone(Boolean(msg.connected));
      else if (msg.type === 'card') this.events.onCard(Number(msg.slot), msg.card as Card);
      else if (msg.type === 'scanning') this.events.onScanning(Boolean(msg.on));
      else if (msg.type === 'scan-error') this.events.onError(String(msg.message));
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.events.onServer(false);
      this.events.onPhone(false);
      if (this.closed) return;
      // The server may not be running yet: keep trying, backing off to 10 s.
      const delay = Math.min(10_000, 1000 * 2 ** this.retry++);
      this.retryTimer = window.setTimeout(() => this.connect(), delay);
    };
  }

  /** Which slot (0-2) the station is waiting on, or null to stop the phone scanning. */
  setWant(slot: number | null, seen: Card[]) {
    const same = slot === this.want.slot && JSON.stringify(seen) === JSON.stringify(this.want.seen);
    this.want = { slot, seen };
    if (!same) this.flushWant();
  }

  private flushWant() {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: 'want', ...this.want }));
  }

  close() {
    this.closed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.ws?.close();
    this.ws = null;
  }

  /**
   * The address the phone should open. Prefers the ngrok tunnel (works on any
   * network, real certificate); falls back to this machine's LAN address.
   */
  async phoneUrl(): Promise<{ url: string; tunnel: boolean }> {
    let host = location.host;
    try {
      const res = await fetch('/api/lan');
      const { addresses, publicUrl } = (await res.json()) as { addresses: string[]; publicUrl: string | null };
      if (publicUrl) return { url: `${publicUrl}/phone.html?s=${this.session}`, tunnel: true };
      if (/^(localhost|127\.|\[::1\])/.test(location.hostname)) {
        const lan = addresses.find((a) => a.startsWith('192.168.')) ?? addresses.find((a) => a.startsWith('10.')) ?? addresses[0];
        if (lan) host = `${lan}:${location.port}`;
      }
    } catch {
      /* server down: fall back to the current host */
    }
    return { url: `https://${host}/phone.html?s=${this.session}`, tunnel: false };
  }
}
