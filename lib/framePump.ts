// Turns the game's WebGL canvas into a steady video track.
//
// The game renders at whatever rate the browser gives it. Reactor models want a steady
// rate (EdenLive: 10–60 fps, and it plays its output at the rate frames arrive). So we copy
// the game canvas onto our own 1280 × 704 canvas on a drift-free timer and hand the capture
// track exactly one frame per tick. One track, many consumers: SANA for forging references,
// EdenLive for the live world.
export const FRAME_W = 1280;
export const FRAME_H = 704;

export interface FramePump {
  track: MediaStreamTrack;
  canvas: HTMLCanvasElement;
  use(source: HTMLCanvasElement): void;
  setRate(fps: number): void;
  snapshot(type?: string): Promise<Blob>;
  stop(): void;
}

export function createFramePump(fps = 24): FramePump {
  const canvas = document.createElement("canvas");
  canvas.width = FRAME_W;
  canvas.height = FRAME_H;
  const ctx = canvas.getContext("2d")!;
  const stream = canvas.captureStream(0);
  const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
  // Hold resolution steady; let the browser drop frame rate instead. SANA crashes on a
  // mid-chunk resolution change, and EdenLive is happier with a stable frame size too.
  track.contentHint = "detail";

  let source: HTMLCanvasElement | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let rate = fps;

  function run() {
    if (timer) clearTimeout(timer);
    const period = 1000 / rate;
    const t0 = performance.now();
    let n = 0;
    const tick = () => {
      if (source) {
        ctx.drawImage(source, 0, 0, FRAME_W, FRAME_H);
        track.requestFrame?.();
      }
      n += 1;
      timer = setTimeout(tick, Math.max(0, t0 + n * period - performance.now()));
    };
    tick();
  }

  return {
    track,
    canvas,
    use(next) {
      source = next;
      run();
    },
    setRate(next) {
      rate = next;
      if (source) run();
    },
    snapshot(type = "image/png") {
      if (source) ctx.drawImage(source, 0, 0, FRAME_W, FRAME_H);
      return new Promise((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Snapshot failed"))), type, 0.95),
      );
    },
    stop() {
      if (timer) clearTimeout(timer);
      timer = null;
      source = null;
    },
  };
}

/** Grab the current frame of a playing <video> as an image blob at the model frame size. */
export function grabVideoFrame(video: HTMLVideoElement, type = "image/png"): Promise<Blob> {
  const c = document.createElement("canvas");
  c.width = FRAME_W;
  c.height = FRAME_H;
  const g = c.getContext("2d")!;
  // Cover-fit, like the model does, so the grab matches the frame layout exactly.
  const vw = video.videoWidth || FRAME_W;
  const vh = video.videoHeight || FRAME_H;
  const s = Math.max(FRAME_W / vw, FRAME_H / vh);
  const dw = vw * s;
  const dh = vh * s;
  g.drawImage(video, (FRAME_W - dw) / 2, (FRAME_H - dh) / 2, dw, dh);
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("Frame grab failed"))), type, 0.95),
  );
}

export async function fetchToken(): Promise<string> {
  const res = await fetch("/api/token", { method: "POST" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.jwt) throw new Error(body.error || `Token request failed (${res.status})`);
  return body.jwt as string;
}

export function waitFor(cond: () => boolean, timeoutMs: number, label: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const check = () => {
      if (cond()) return resolve();
      if (performance.now() - t0 > timeoutMs) return reject(new Error(`Timed out waiting for ${label}`));
      setTimeout(check, 100);
    };
    check();
  });
}
