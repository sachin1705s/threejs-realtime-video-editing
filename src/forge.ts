// Model → model: restyle a still image with a video-editing model (SANA-Streaming by default)
// and return the edited frame. Used to make EdenLive reference images from a text prompt.
import { ReactorThreeSession } from "./session.js";
import { grabFrame } from "./texture.js";

export interface RestyleOptions {
  image: Blob;
  instruction: string;
  token: string | (() => Promise<string>);
  model?: string;
  /** Edited chunks to wait for before grabbing. */
  settleChunks?: number;
  /** Feed each result back in to compound weak edits. */
  passes?: number;
  onPreview?: (stream: MediaStream) => void;
  onProgress?: (msg: string) => void;
}

function stillTrack(bitmap: ImageBitmap) {
  const c = document.createElement("canvas");
  c.width = bitmap.width;
  c.height = bitmap.height;
  const g = c.getContext("2d")!;
  const track = c.captureStream(0).getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
  track.contentHint = "detail";
  const timer = setInterval(() => {
    g.drawImage(bitmap, 0, 0);
    track.requestFrame?.();
  }, 1000 / 24);
  return { track, stop: () => (clearInterval(timer), track.stop()) };
}

async function onePass(opts: RestyleOptions, image: Blob): Promise<Blob> {
  const model = opts.model ?? "reactor/sana-streaming";
  const src = stillTrack(await createImageBitmap(image));
  const s = await ReactorThreeSession.connect({ model, token: opts.token });
  let chunks = 0;
  const off = s.onMessage((m) => {
    if (m.type === "chunk_complete") chunks += 1;
  });
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  try {
    await s.publish(src.track);
    if (s.hasCommand("set_seed")) await s.command("set_seed", { seed: 7 });
    await s.command("set_prompt", { prompt: opts.instruction });
    await s.command("start", {});
    const stream = await s.waitForStream();
    opts.onPreview?.(stream);
    video.srcObject = stream;
    await video.play().catch(() => {});
    const t0 = performance.now();
    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (chunks >= (opts.settleChunks ?? 4) && video.videoWidth) return resolve();
        if (performance.now() - t0 > 90_000) return reject(new Error("Timed out waiting for the edit"));
        setTimeout(tick, 100);
      };
      tick();
    });
    await new Promise((r) => setTimeout(r, 400));
    return await grabFrame(video);
  } finally {
    off();
    src.stop();
    video.srcObject = null;
    await s.disconnect();
  }
}

export async function restyleImage(opts: RestyleOptions): Promise<Blob> {
  let img = opts.image;
  const passes = opts.passes ?? 1;
  for (let i = 0; i < passes; i++) {
    opts.onProgress?.(passes > 1 ? `Restyle pass ${i + 1}/${passes}…` : "Restyling…");
    img = await onePass(opts, img);
  }
  return img;
}
