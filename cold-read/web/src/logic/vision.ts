/**
 * Face, hand and body tracking in the browser with MediaPipe.
 *
 * The models and the WebAssembly runtime are served from this app
 * (assets/mediapipe), so nothing is fetched from the internet and no camera
 * frame ever leaves the device. Each frame becomes a handful of points and
 * expression values (a VisionFrame), and the frame itself is dropped.
 */
import type { FaceLandmarker, HandLandmarker, NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision';
import { dist, type Pt, type VisionFrame } from './behaviorFeatures';
import type { PersonObs } from './attention';

const BASE = `${import.meta.env.BASE_URL}mediapipe/`;

/** Pose landmark indices (BlazePose). */
const L_SHOULDER = 11;
const R_SHOULDER = 12;
const L_WRIST = 15;
const R_WRIST = 16;
/** Face mesh: outer cheek points, used for face centre and width. */
const CHEEK_L = 234;
const CHEEK_R = 454;
const VISIBLE = 0.5;
const NOSE_POSE = 0;
/** Face mesh nose tip. */
const NOSE_TIP = 1;
/** Typical shoulder width / face width, to size a person seen only by their face. */
const SHOULDER_PER_FACE = 2.8;
/** Most people the models look for at once (a busy hallway). */
const MAX_PEOPLE = 4;

export interface Scene {
  t: number;
  /** Behaviour inputs for the closest person. */
  frame: VisionFrame;
  /** Everyone in view, for deciding who to invite. */
  people: PersonObs[];
}

/**
 * Head turn from the nose's position between the two cheeks: 0 when facing
 * the camera, about +-90 degrees in full profile.
 */
export function yawFromNose(cheekA: Pt, cheekB: Pt, nose: Pt): number {
  const span = cheekB.x - cheekA.x;
  if (Math.abs(span) < 1e-6) return 90;
  const r = (nose.x - cheekA.x) / span;
  return (Math.asin(Math.max(-1, Math.min(1, 2 * r - 1))) * 180) / Math.PI;
}

export class Vision {
  private face: FaceLandmarker | null = null;
  private hands: HandLandmarker | null = null;
  private pose: PoseLandmarker | null = null;
  private lastTs = 0;

  /** Which models loaded, for the debug readout. */
  get loaded() {
    return { face: !!this.face, hands: !!this.hands, pose: !!this.pose };
  }

  get ready() {
    return !!(this.face || this.hands || this.pose);
  }

  /** Loads all three models. Any that fail are skipped; the others still run. */
  static async load(): Promise<Vision> {
    const v = new Vision();
    const mp = await import('@mediapipe/tasks-vision');
    const fileset = await mp.FilesetResolver.forVisionTasks(`${BASE}wasm`);
    const opts = (file: string, delegate: 'GPU' | 'CPU') => ({
      baseOptions: { modelAssetPath: `${BASE}${file}`, delegate },
      runningMode: 'VIDEO' as const,
    });
    // GPU first; some machines only manage CPU.
    const make = async <T>(fn: (d: 'GPU' | 'CPU') => Promise<T>): Promise<T | null> => {
      try {
        return await fn('GPU');
      } catch {
        try {
          return await fn('CPU');
        } catch (e) {
          console.warn('[vision] model failed to load', e);
          return null;
        }
      }
    };
    [v.face, v.hands, v.pose] = await Promise.all([
      make((d) => mp.FaceLandmarker.createFromOptions(fileset, { ...opts('face_landmarker.task', d), numFaces: MAX_PEOPLE, outputFaceBlendshapes: true })),
      make((d) => mp.HandLandmarker.createFromOptions(fileset, { ...opts('hand_landmarker.task', d), numHands: 2 })),
      make((d) => mp.PoseLandmarker.createFromOptions(fileset, { ...opts('pose_landmarker_lite.task', d), numPoses: MAX_PEOPLE })),
    ]);
    return v;
  }

  /**
   * Runs every loaded model on the current video frame. Returns everyone in
   * view (for noticing visitors) and the behaviour frame of the closest
   * person (for the reading).
   */
  detect(video: HTMLVideoElement, t: number): Scene {
    // MediaPipe needs strictly increasing timestamps in ms.
    const ts = Math.max(this.lastTs + 1, Math.round(t * 1000));
    this.lastTs = ts;
    const aspect = video.videoWidth / (video.videoHeight || 1);
    // Normalised x runs 0-1 across the width; scale it so x and y share units.
    const pt = (l: NormalizedLandmark): Pt => ({ x: l.x * aspect, y: l.y });

    interface PoseObs { shoulders: [Pt, Pt]; nose: Pt | null; wrists: Pt[] }
    interface FaceObs { center: Pt; width: number; yawDeg: number; blend: Record<string, number> }
    const poses: PoseObs[] = [];
    const faces: FaceObs[] = [];
    let hands: Pt[] = [];

    if (this.pose) {
      for (const lm of this.pose.detectForVideo(video, ts).landmarks) {
        const vis = (i: number) => (lm[i]?.visibility ?? 0) > VISIBLE;
        if (!vis(L_SHOULDER) || !vis(R_SHOULDER)) continue;
        poses.push({
          shoulders: [pt(lm[L_SHOULDER]), pt(lm[R_SHOULDER])],
          nose: vis(NOSE_POSE) ? pt(lm[NOSE_POSE]) : null,
          wrists: [L_WRIST, R_WRIST].filter(vis).map((i) => pt(lm[i])),
        });
      }
    }
    if (this.hands) hands = this.hands.detectForVideo(video, ts).landmarks.map((h) => pt(h[0]));
    if (this.face) {
      const r = this.face.detectForVideo(video, ts);
      r.faceLandmarks.forEach((lm, i) => {
        const a = pt(lm[CHEEK_L]);
        const b = pt(lm[CHEEK_R]);
        const nose = pt(lm[NOSE_TIP]);
        const blend: Record<string, number> = {};
        for (const c of r.faceBlendshapes?.[i]?.categories ?? []) blend[c.categoryName] = c.score;
        faces.push({
          center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          width: Math.hypot(a.x - b.x, a.y - b.y),
          yawDeg: yawFromNose(a, b, nose),
          blend,
        });
      });
    }

    // Pair each face with the body it sits on (pose nose close to the face centre).
    const people: (PersonObs & { pose: PoseObs | null; face: FaceObs | null })[] = [];
    const usedFaces = new Set<number>();
    for (const p of poses) {
      const anchor = p.nose ?? { x: (p.shoulders[0].x + p.shoulders[1].x) / 2, y: p.shoulders[0].y - 0.1 };
      let best = -1;
      faces.forEach((f, i) => {
        if (!usedFaces.has(i) && dist(f.center, anchor) < f.width * 1.2 && (best < 0 || dist(f.center, anchor) < dist(faces[best].center, anchor))) best = i;
      });
      if (best >= 0) usedFaces.add(best);
      const face = best >= 0 ? faces[best] : null;
      const shoulderW = dist(p.shoulders[0], p.shoulders[1]);
      people.push({
        center: face?.center ?? anchor,
        size: shoulderW,
        sizeFrac: shoulderW / aspect,
        yawDeg: face?.yawDeg ?? null,
        pose: p,
        face,
      });
    }
    faces.forEach((f, i) => {
      if (usedFaces.has(i)) return;
      const size = f.width * SHOULDER_PER_FACE;
      people.push({ center: f.center, size, sizeFrac: size / aspect, yawDeg: f.yawDeg, pose: null, face: f });
    });

    // The reading follows the closest (largest) person.
    const primary = people.reduce<(typeof people)[number] | null>((m, p) => (!m || p.sizeFrac > m.sizeFrac ? p : m), null);
    const frame: VisionFrame = {
      t,
      shoulders: primary?.pose?.shoulders ?? null,
      // Pose wrists only stand in when the hand model is missing, so the source never switches mid-session.
      hands: this.hands ? hands : primary?.pose?.wrists ?? [],
      face: primary?.face ? { center: primary.face.center, width: primary.face.width, blend: primary.face.blend } : null,
    };
    return { t, frame, people: people.map(({ center, size, sizeFrac, yawDeg }) => ({ center, size, sizeFrac, yawDeg })) };
  }

  close() {
    this.face?.close();
    this.hands?.close();
    this.pose?.close();
    this.face = this.hands = this.pose = null;
  }
}
