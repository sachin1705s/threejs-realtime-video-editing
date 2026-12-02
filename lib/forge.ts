// Style Forge: turns the blockout's opening frame into an EdenLive reference image using
// SANA-Streaming, Reactor's live video editor. We stream the (frozen) opening view as SANA's
// `camera` track with a "scene transform" instruction, wait for the edited stream to settle,
// and grab a frame. Same camera, same layout — new materials, light and style. That is
// exactly what EdenLive's prompt guide asks a reference to be.
import { SanaStreamingModel } from "@reactor-models/sana-streaming";
import { fetchToken, grabVideoFrame, waitFor } from "./framePump";

export interface ForgeOptions {
  track: MediaStreamTrack;
  /** Optional still of the opening frame. When given, SANA is fed this image as a steady
   *  24 fps video instead of the live game track — cheap, and immune to slow game frames. */
  still?: Blob;
  instruction: string;
  /** Chunks to let the edit settle before grabbing (each chunk is 24 frames). */
  settleChunks?: number;
  onPreview?: (stream: MediaStream) => void;
  onProgress?: (msg: string) => void;
}

export async function forgeReference(opts: ForgeOptions): Promise<Blob> {
  const { instruction, settleChunks = 3, onPreview, onProgress } = opts;
  let track = opts.track;
  let stopStill = () => {};
  if (opts.still) {
    const bmp = await createImageBitmap(opts.still);
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const g = c.getContext("2d")!;
    const st = c.captureStream(0).getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
    st.contentHint = "detail";
    const timer = setInterval(() => {
      g.drawImage(bmp, 0, 0);
      st.requestFrame?.();
    }, 1000 / 24);
    track = st;
    stopStill = () => {
      clearInterval(timer);
      st.stop();
    };
  }
  const sana = new SanaStreamingModel();
  let status = "disconnected";
  let chunks = 0;
  let stream: MediaStream | null = null;
  let failure: string | null = null;

  sana.on("statusChanged", (s) => (status = s));
  sana.onMainVideo((_t, s) => {
    stream = s;
    onPreview?.(s);
  });
  sana.onChunkComplete(() => (chunks += 1));
  sana.onCommandError((m) => (failure = JSON.stringify(m)));

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;

  try {
    onProgress?.("Connecting to SANA-Streaming…");
    await sana.connect(await fetchToken());
    await waitFor(() => status === "ready", 60_000, "SANA session");

    onProgress?.("Streaming the blockout…");
    await sana.publishCamera(track);
    await sana.setSeed({ seed: 7 });
    if (!(await sana.setPrompt({ prompt: instruction }))) throw new Error("SANA refused the prompt");
    await sana.start();

    onProgress?.("Repainting the scene…");
    await waitFor(() => !!stream, 60_000, "edited video");
    video.srcObject = stream;
    await video.play().catch(() => {});
    await waitFor(() => chunks >= settleChunks || !!failure, 90_000, "the edit to settle");
    if (failure) throw new Error(`SANA error: ${failure}`);
    await waitFor(() => video.videoWidth > 0, 10_000, "video frames");
    // Give the newest chunk a moment to play out before grabbing.
    await new Promise((r) => setTimeout(r, 400));
    onProgress?.("Capturing the reference…");
    return await grabVideoFrame(video);
  } finally {
    stopStill();
    video.srcObject = null;
    try {
      await sana.unpublishCamera();
    } catch {}
    try {
      await sana.disconnect();
    } catch {}
  }
}
