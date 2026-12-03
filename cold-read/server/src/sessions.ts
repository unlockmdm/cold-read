/**
 * Pairing between one station (the laptop running the reading) and one phone
 * (the card camera). Both join the same session id over a WebSocket. The
 * station says which card slot it is waiting for; the phone only scans while
 * a slot is open; recognised cards are pushed to both.
 */
import type { WebSocket } from 'ws';
import { cardKey, type Card } from './recognize';

export type Role = 'station' | 'phone';

export interface Want {
  slot: number;
  /** Cards already placed this reading, so a card still on the table is not counted twice. */
  seen: Card[];
}

export interface Session {
  id: string;
  stations: Set<WebSocket>;
  phones: Set<WebSocket>;
  want: Want | null;
  scanning: boolean;
  emptySince: number | null;
}

export type ServerMessage =
  | { type: 'phone'; connected: boolean }
  | { type: 'station'; connected: boolean }
  | { type: 'want'; slot: number | null }
  | { type: 'scanning'; on: boolean }
  | { type: 'card'; slot: number; card: Card }
  | { type: 'scan-error'; message: string };

export type StationMessage = { type: 'want'; slot: number | null; seen?: Card[] };

const sessions = new Map<string, Session>();

export const SESSION_ID = /^[a-z0-9]{6,32}$/;

export function getSession(id: string): Session {
  let s = sessions.get(id);
  if (!s) {
    s = { id, stations: new Set(), phones: new Set(), want: null, scanning: false, emptySince: null };
    sessions.set(id, s);
  }
  return s;
}

export function findSession(id: string): Session | undefined {
  return sessions.get(id);
}

function send(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

export function broadcast(s: Session, to: Role | 'all', msg: ServerMessage) {
  if (to !== 'phone') s.stations.forEach((ws) => send(ws, msg));
  if (to !== 'station') s.phones.forEach((ws) => send(ws, msg));
}

export function join(s: Session, role: Role, ws: WebSocket) {
  (role === 'station' ? s.stations : s.phones).add(ws);
  s.emptySince = null;
  // Tell the newcomer the current state, and the other side that it arrived.
  if (role === 'phone') {
    send(ws, { type: 'station', connected: s.stations.size > 0 });
    send(ws, { type: 'want', slot: s.want?.slot ?? null });
    broadcast(s, 'station', { type: 'phone', connected: true });
  } else {
    send(ws, { type: 'phone', connected: s.phones.size > 0 });
    broadcast(s, 'phone', { type: 'station', connected: true });
  }
}

export function leave(s: Session, role: Role, ws: WebSocket) {
  const set = role === 'station' ? s.stations : s.phones;
  set.delete(ws);
  if (set.size === 0) {
    if (role === 'phone') broadcast(s, 'station', { type: 'phone', connected: false });
    else {
      // No station watching: stop the phone scanning (and spending).
      s.want = null;
      broadcast(s, 'phone', { type: 'station', connected: false });
      broadcast(s, 'phone', { type: 'want', slot: null });
    }
  }
  if (s.stations.size === 0 && s.phones.size === 0) s.emptySince = Date.now();
}

export function handleStationMessage(s: Session, raw: string) {
  let msg: StationMessage;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  if (msg?.type !== 'want') return;
  const slot = Number.isInteger(msg.slot) && (msg.slot as number) >= 0 && (msg.slot as number) < 3 ? (msg.slot as number) : null;
  const seen = Array.isArray(msg.seen) ? msg.seen.filter(isCard).slice(0, 3) : [];
  s.want = slot === null ? null : { slot, seen };
  broadcast(s, 'phone', { type: 'want', slot });
}

function isCard(c: unknown): c is Card {
  return !!c && typeof c === 'object' && typeof (c as Card).rank === 'string' && typeof (c as Card).suit === 'string';
}

/** The first recognised card that has not been placed already, or null. */
export function pickNewCard(found: Card[], seen: Card[]): Card | null {
  const seenKeys = new Set(seen.map(cardKey));
  return found.find((c) => !seenKeys.has(cardKey(c))) ?? null;
}

/** Forget sessions nobody has used for 10 minutes. */
setInterval(() => {
  const cutoff = Date.now() - 10 * 60_000;
  for (const [id, s] of sessions) if (s.emptySince !== null && s.emptySince < cutoff) sessions.delete(id);
}, 60_000).unref();
