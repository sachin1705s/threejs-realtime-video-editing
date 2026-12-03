// Scene → Model: turn a Three.js canvas (or renderer) into a steady video track that any
// Reactor model with a video input can read.
import type * as THREE from "three";

export interface SceneStream {
  /** The primary track. */
  track: MediaStreamTrack;
  /** A new track fed by the same frames. Give each model session its own: Reactor stops a
   *  published track when its session disconnects. */
  fork(): MediaStreamTrack;
  /** Freeze the stream on a still image (e.g. while a model forges a reference). */
  holdStill(image: Blob | null): Promise<void>;
  setRate(fps: number): void;
  /** PNG of the current frame at the stream's size. */
  snapshot(type?: string): Promise<Blob>;
  stop(): void;
}

export interface SceneStreamOptions {
  /** Frames per second to send. Reactor video models expect a steady 10–60 fps. */
  fps?: number;
  /** Output size. Defaults to 1280 × 704, the frame size of EdenLive and SANA-Streaming. */
  width?: number;
  height?: number;
}

/**
 * Copy a WebGL canvas onto a fixed-size 2D canvas on a drift-free timer and hand its capture
 * track exactly one frame per tick. The game can render at any rate; the model gets a steady one.
 * The source canvas needs `preserveDrawingBuffer: true`.
 */
export function streamScene(
  source: HTMLCanvasElement | THREE.WebGLRenderer,
  opts: SceneStreamOptions = {},
): SceneStream {
  const src = source instanceof HTMLCanvasElement ? source : source.domElement;
  const width = opts.width ?? 1280;
  const height = opts.height ?? 704;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  type CaptureTrack = MediaStreamTrack & { requestFrame?: () => void };
  const tracks = new Set<CaptureTrack>();
  const newTrack = () => {
    const t = canvas.captureStream(0).getVideoTracks()[0] as CaptureTrack;
    // Hold the resolution steady and let the frame rate adapt instead: some models (SANA) end
    // the session on a mid-stream resolution change.
    t.contentHint = "detail";
    t.addEventListener("ended", () => tracks.delete(t));
    tracks.add(t);
    return t;
  };
  const track = newTrack();

  let rate = opts.fps ?? 24;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let still: ImageBitmap | null = null;

  const draw = () => {
    if (still) ctx.drawImage(still, 0, 0, width, height);
    else {
      // Cover-fit the source into the stream frame.
      const s = Math.max(width / src.width, height / src.height);
      const dw = src.width * s;
      const dh = src.height * s;
      ctx.drawImage(src, (width - dw) / 2, (height - dh) / 2, dw, dh);
    }
  };

  const run = () => {
    if (timer) clearTimeout(timer);
    const period = 1000 / rate;
    const t0 = performance.now();
    let n = 0;
    const tick = () => {
      draw();
      for (const t of tracks) if (t.readyState === "live") t.requestFrame?.();
      n += 1;
      timer = setTimeout(tick, Math.max(0, t0 + n * period - performance.now()));
    };
    tick();
  };
  run();

  return {
    track,
    fork: newTrack,
    async holdStill(image) {
      still = image ? await createImageBitmap(image) : null;
    },
    setRate(fps) {
      rate = fps;
      run();
    },
    snapshot(type = "image/png") {
      draw();
      return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("snapshot failed"))), type, 0.95));
    },
    stop() {
      if (timer) clearTimeout(timer);
      timer = null;
      for (const t of tracks) t.stop();
    },
  };
}
