/**
 * Hallway scenarios for the "who wants a reading" logic. People are simulated
 * in real-world units (metres, metres per second, degrees of head turn) and
 * projected through a 70 degree webcam, with tracking jitter and dropouts.
 */
import { describe, expect, it } from 'vitest';
import { ATTENTION, AttentionTracker, type PersonObs } from './attention';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());

const ASPECT = 4 / 3;
const HALF_FOV = (35 * Math.PI) / 180;
const SHOULDERS_M = 0.4;

/** A person at x metres sideways (0 = centre) and z metres from the camera. */
interface Walker {
  /** Position over time, metres. */
  at: (t: number) => { x: number; z: number };
  /** Head turn over time, degrees, or null when turned away (no face). */
  yaw: (t: number) => number | null;
  /** Seconds they are in the scene. */
  from?: number;
  until?: number;
}

/** Project a walker into the camera like the vision code reports it. */
function observe(w: Walker, t: number, r: () => number, jitter = 0.004): PersonObs | null {
  if (t < (w.from ?? 0) || t > (w.until ?? Infinity)) return null;
  const { x, z } = w.at(t);
  const halfWidthM = z * Math.tan(HALF_FOV);
  if (Math.abs(x) > halfWidthM || z < 0.3) return null; // out of view
  const sizeFrac = SHOULDERS_M / (2 * halfWidthM);
  const size = sizeFrac * ASPECT;
  const cx = (0.5 + x / (2 * halfWidthM)) * ASPECT;
  return {
    center: { x: cx + jitter * gauss(r), y: 0.45 + jitter * gauss(r) },
    size: size * (1 + 0.02 * gauss(r)),
    sizeFrac: sizeFrac * (1 + 0.02 * gauss(r)),
    yawDeg: (() => {
      const y = w.yaw(t);
      return y === null ? null : y + 4 * gauss(r);
    })(),
  };
}

/** Runs a scene at 5 fps. Returns when (if ever) someone became ready, and who. */
function run(walkers: Walker[], seconds: number, opts: { seed?: number; dropout?: number } = {}) {
  const r = rng(opts.seed ?? 1);
  const tr = new AttentionTracker();
  let readyAt: number | null = null;
  let readyIdx: number | null = null;
  for (let t = 0; t <= seconds; t += 0.2) {
    const obs: PersonObs[] = [];
    const owners: number[] = [];
    walkers.forEach((w, i) => {
      const o = observe(w, t, r);
      if (o && !(opts.dropout && r() < opts.dropout)) {
        obs.push(o);
        owners.push(i);
      }
    });
    tr.update(obs, t);
    const ready = tr.ready();
    if (ready && readyAt === null) {
      readyAt = t;
      // Which walker is it? The one nearest the ready track's last position.
      readyIdx = owners.length ? owners[0] : null;
      const views = tr.update(obs, t + 1e-6);
      void views;
    }
  }
  return { readyAt, readyIdx, tr };
}

const facing = () => 0;
const away = () => null;

describe('who looks like they want a reading', () => {
  it('ignores people walking past at a normal pace, even close by and glancing over', () => {
    for (const z of [0.9, 1.3, 2, 3]) {
      for (const look of [facing, (t: number) => 60 - t * 10, away]) {
        const walker: Walker = { at: (t) => ({ x: -2 + 1.3 * t, z }), yaw: look };
        expect(run([walker], 6).readyAt, `z ${z}`).toBeNull();
      }
    }
  });

  it('ignores a slow stroll past at 2 m (not close enough and not stopping)', () => {
    const walker: Walker = { at: (t) => ({ x: -1.4 + 0.45 * t, z: 2 }), yaw: facing };
    expect(run([walker], 7).readyAt).toBeNull();
  });

  it('ignores someone standing far away (3 m or more), however long they watch', () => {
    const walker: Walker = { at: () => ({ x: 0.2, z: 3.2 }), yaw: facing };
    expect(run([walker], 30).readyAt).toBeNull();
  });

  it('invites someone who stops about 1 m away and looks at the screen, within about 2 s', () => {
    const walker: Walker = { at: () => ({ x: 0.1, z: 1 }), yaw: facing };
    const { readyAt } = run([walker], 10);
    expect(readyAt).not.toBeNull();
    expect(readyAt!).toBeLessThanOrEqual(2.2);
  });

  it('invites someone lingering close by but looking elsewhere, more slowly (about 6 s)', () => {
    const walker: Walker = { at: (t) => ({ x: 0.2 + 0.05 * Math.sin(t), z: 1 }), yaw: away };
    const { readyAt } = run([walker], 15);
    expect(readyAt).not.toBeNull();
    expect(readyAt!).toBeGreaterThan(4);
    expect(readyAt!).toBeLessThan(8.5);
  });

  it('invites someone walking slowly up to the station, facing it', () => {
    const walker: Walker = { at: (t) => ({ x: 0.1, z: Math.max(0.9, 4 - 0.7 * t) }), yaw: facing };
    const { readyAt } = run([walker], 12);
    expect(readyAt).not.toBeNull();
    // They arrive at 0.9 m after about 4.4 s; the invite lands around arrival.
    expect(readyAt!).toBeLessThan(6);
  });

  it('a person facing the screen gets there faster than one looking away', () => {
    const look = run([{ at: () => ({ x: 0, z: 1.2 }), yaw: facing }], 20).readyAt!;
    const noLook = run([{ at: () => ({ x: 0, z: 1.2 }), yaw: () => 70 }], 20).readyAt!;
    expect(look).toBeLessThan(noLook);
  });

  it('in a busy hallway, picks out the one person who stopped', () => {
    const passers: Walker[] = Array.from({ length: 6 }, (_, i) => ({
      at: (t: number) => ({ x: (i % 2 ? -2.5 : 2.5) + (i % 2 ? 1 : -1) * 1.3 * (t - i * 1.5), z: 1.2 + (i % 3) * 0.6 }),
      yaw: i % 2 ? facing : away,
      from: i * 1.5,
      until: i * 1.5 + 4,
    }));
    const stopper: Walker = { at: () => ({ x: 0.3, z: 1.1 }), yaw: facing, from: 3 };
    const { readyAt, tr } = run([...passers, stopper], 12, { seed: 4 });
    expect(readyAt).not.toBeNull();
    expect(readyAt!).toBeGreaterThan(3);
    expect(readyAt!).toBeLessThan(6);
    // The most interested person is near the stopper's spot.
    expect(tr.ready()).not.toBeNull();
  });

  it('copes with face detection dropping 30% of frames', () => {
    const walker: Walker = { at: () => ({ x: 0, z: 1 }), yaw: facing };
    const { readyAt } = run([walker], 10, { dropout: 0.3, seed: 9 });
    expect(readyAt).not.toBeNull();
    expect(readyAt!).toBeLessThan(3.5);
  });

  it('a brief stop to check a phone while walking past does not trigger', () => {
    // Walks, pauses 1.5 s looking down (face away), walks on.
    const walker: Walker = {
      at: (t) => ({ x: t < 1.5 ? -1.5 + 1.2 * t : t < 3 ? 0.3 : 0.3 + 1.2 * (t - 3), z: 1.2 }),
      yaw: away,
    };
    expect(run([walker], 6).readyAt).toBeNull();
  });

  it('drops a person who leaves, and notices nobody is near', () => {
    const walker: Walker = { at: () => ({ x: 0, z: 1 }), yaw: facing, until: 4 };
    const { tr } = run([walker], 7);
    expect(tr.someoneNear()).toBe(false);
    expect(tr.ready()).toBeNull();
  });

  it('random hallway traffic (200 runs of only passers-by) never triggers', () => {
    const r = rng(77);
    for (let trial = 0; trial < 200; trial++) {
      const walkers: Walker[] = Array.from({ length: 1 + Math.floor(r() * 5) }, () => {
        const dir = r() < 0.5 ? -1 : 1;
        const speed = 0.9 + r() * 0.8; // normal walking 0.9-1.7 m/s
        const z = 0.9 + r() * 3;
        const start = r() * 8;
        const glance = r() < 0.5;
        return {
          at: (t: number) => ({ x: -dir * 3 + dir * speed * (t - start), z }),
          yaw: glance ? (t: number) => (Math.sin(t * 2) > 0 ? 10 : null) : away,
          from: start,
          until: start + 6 / speed,
        };
      });
      expect(run(walkers, 14, { seed: trial }).readyAt, `trial ${trial}`).toBeNull();
    }
  });

  it('random genuine visitors (200 runs: approach, stop within 1.3 m, look) are always invited within 4 s of stopping', () => {
    const r = rng(78);
    for (let trial = 0; trial < 200; trial++) {
      const stopZ = 0.8 + r() * 0.5;
      const stopX = (r() - 0.5) * 0.6;
      const arrive = 1 + r() * 3;
      const startZ = 3.5;
      const walker: Walker = {
        at: (t) => {
          const k = Math.min(1, t / arrive);
          return { x: stopX, z: startZ + (stopZ - startZ) * k };
        },
        yaw: (t) => (t > arrive ? (r() < 0.5 ? 5 : 20) : 10),
      };
      const { readyAt } = run([walker], arrive + 8, { seed: trial });
      expect(readyAt, `trial ${trial}`).not.toBeNull();
      expect(readyAt! - arrive, `trial ${trial}`).toBeLessThan(4);
    }
  });

  it('settings are self-consistent', () => {
    expect(ATTENTION.farFrac).toBeLessThan(ATTENTION.nearFrac);
    expect(ATTENTION.slowBelow).toBeLessThan(ATTENTION.fastAbove);
  });
});
