// A thin, promise-based driver around the typed EdenLive SDK for a client-source world:
// connect → publish the blockout as `source_video` → stage reference + prompt → start.
import { EdenLiveModel, type EdenLiveStateUpdateMessage } from "@reactor-models/eden-live";
import type { ReactorStatus } from "@reactor-team/js-sdk";
import { fetchToken, waitFor } from "./framePump";

export interface EdenCallbacks {
  onMain?: (stream: MediaStream) => void;
  onDraft?: (stream: MediaStream) => void;
  onState?: (s: EdenLiveStateUpdateMessage) => void;
  onStatus?: (s: ReactorStatus) => void;
  onError?: (msg: string) => void;
}

export class EdenSession {
  readonly model = new EdenLiveModel();
  status: ReactorStatus = "disconnected";
  state: EdenLiveStateUpdateMessage | null = null;
  private published = false;

  constructor(private cb: EdenCallbacks = {}) {
    this.model.onMainVideo((_t, s) => cb.onMain?.(s));
    this.model.onDraftVideo((_t, s) => cb.onDraft?.(s));
    this.model.onStateUpdate((s) => {
      this.state = s;
      cb.onState?.(s);
    });
    this.model.on("statusChanged", (s) => {
      this.status = s;
      cb.onStatus?.(s);
    });
    this.model.on("error", (e) => cb.onError?.(e.message));
  }

  private must<T>(reply: T | undefined, what: string): T {
    if (reply === undefined) {
      const err = this.model.getLastError?.();
      throw new Error(`${what} refused${err ? `: ${err.message}` : ""}`);
    }
    return reply;
  }

  async connect() {
    await this.model.connect(await fetchToken());
    await waitFor(() => this.status === "ready", 60_000, "EdenLive session");
  }

  /** Publish the draft track and switch the model to read it. */
  async useClientSource(track: MediaStreamTrack) {
    this.must(await this.model.setPaused({ paused: true }), "pause");
    if (!this.published) {
      await this.model.publishSourceVideo(track);
      this.published = true;
    }
    this.must(await this.model.setSource({ source: "client" }), "set_source");
  }

  /** Stage a reference image (requires a paused world; ends the current one). */
  async stageReference(image: Blob, name: string) {
    this.must(await this.model.setPaused({ paused: true }), "pause");
    const file = new File([image], name, { type: image.type || "image/png" });
    const ref = await this.model.uploadFile(file);
    this.must(await this.model.setImage({ image: ref }), "set_image");
  }

  async setPrompt(prompt: string) {
    return this.must(await this.model.setPrompt({ prompt }), "set_prompt");
  }

  async start(seed?: number) {
    return this.must(await this.model.start(seed === undefined ? {} : { seed }), "start");
  }

  async setPaused(paused: boolean) {
    return this.must(await this.model.setPaused({ paused }), paused ? "pause" : "resume");
  }

  async disconnect() {
    try {
      await this.model.disconnect();
    } catch {
      /* already gone */
    }
    this.published = false;
  }
}
