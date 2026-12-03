/**
 * Copies pictures out of the live camera <video>.
 *
 * Some phone browsers (seen on iPhone Safari) hand back an all-black image
 * from the plain canvas.drawImage(video) copy, even while the preview on
 * screen is fine. So this tries several copy methods, checks that the result
 * is not blank, and sticks with the first one that works.
 */

type Source = CanvasImageSource & { close?: () => void };
type Method = { name: string; grab: (video: HTMLVideoElement) => Promise<Source | null> };

const METHODS: Method[] = [
  { name: 'drawImage', grab: async (v) => v },
  {
    name: 'imageBitmap',
    grab: async (v) => (typeof createImageBitmap === 'function' ? createImageBitmap(v) : null),
  },
  {
    name: 'videoFrame',
    grab: async (v) => {
      const VF = (globalThis as { VideoFrame?: new (src: HTMLVideoElement) => Source }).VideoFrame;
      return VF ? new VF(v) : null;
    },
  },
];

export interface Thumb {
  /** Grayscale 0-1, THUMB_W x THUMB_H. */
  pixels: Float32Array;
  /** Mean brightness 0-1. */
  mean: number;
  /** Brightness spread; near 0 means a flat (blank) picture. */
  spread: number;
}

export const THUMB_W = 64;
export const THUMB_H = 48;

/** A blank copy is near-black AND flat. A dark but real room still has some spread. */
const isBlank = (t: Thumb) => t.mean < 0.03 && t.spread < 0.015;

export class FrameGrabber {
  private method: Method | null = null;
  private tried = new Set<string>();
  private thumbCanvas = document.createElement('canvas');
  // Plain 2D context on purpose: the "willReadFrequently" option is one of the
  // things that makes Safari return black video frames.
  private thumbCtx = this.thumbCanvas.getContext('2d')!;
  private frameCanvas = document.createElement('canvas');
  private blankStreak = 0;

  constructor() {
    this.thumbCanvas.width = THUMB_W;
    this.thumbCanvas.height = THUMB_H;
  }

  /** Which method is in use, for the on-screen debug line. */
  get methodName() {
    return this.method?.name ?? 'finding';
  }

  /** True once every method has produced only blank pictures. */
  get allBlank() {
    return this.tried.size >= METHODS.length && this.blankStreak > 8;
  }

  /** A small grayscale copy for motion detection. Switches method if copies come back blank. */
  async thumbnail(video: HTMLVideoElement): Promise<Thumb | null> {
    const method = this.method ?? METHODS.find((m) => !this.tried.has(m.name)) ?? METHODS[0];
    const t = await this.drawThumb(video, method);
    if (!t) {
      this.tried.add(method.name);
      this.method = null;
      return null;
    }
    if (isBlank(t)) {
      this.blankStreak++;
      // Give a method a few ticks (the camera can start dark), then try the next one.
      if (this.blankStreak > 4 && this.tried.size < METHODS.length) {
        this.tried.add(method.name);
        this.method = null;
        this.blankStreak = 0;
      }
    } else {
      this.blankStreak = 0;
      this.method = method;
    }
    return t;
  }

  /** A full JPEG (data URL) of the current frame, using the method that works. */
  async jpeg(video: HTMLVideoElement, maxSide = 1280, quality = 0.85): Promise<string | null> {
    const method = this.method ?? METHODS[0];
    const src = await method.grab(video).catch(() => null);
    if (!src) return null;
    try {
      const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
      this.frameCanvas.width = Math.round(video.videoWidth * scale);
      this.frameCanvas.height = Math.round(video.videoHeight * scale);
      this.frameCanvas.getContext('2d')!.drawImage(src, 0, 0, this.frameCanvas.width, this.frameCanvas.height);
      return this.frameCanvas.toDataURL('image/jpeg', quality);
    } finally {
      src.close?.();
    }
  }

  private async drawThumb(video: HTMLVideoElement, method: Method): Promise<Thumb | null> {
    let src: Source | null = null;
    try {
      src = await method.grab(video);
      if (!src) return null;
      this.thumbCtx.drawImage(src, 0, 0, THUMB_W, THUMB_H);
      const px = this.thumbCtx.getImageData(0, 0, THUMB_W, THUMB_H).data;
      const pixels = new Float32Array(THUMB_W * THUMB_H);
      let sum = 0;
      for (let i = 0; i < pixels.length; i++) {
        const v = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) / 255;
        pixels[i] = v;
        sum += v;
      }
      const mean = sum / pixels.length;
      let dev = 0;
      for (let i = 0; i < pixels.length; i++) dev += Math.abs(pixels[i] - mean);
      return { pixels, mean, spread: dev / pixels.length };
    } catch {
      return null;
    } finally {
      src?.close?.();
    }
  }
}
