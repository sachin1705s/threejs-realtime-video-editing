// SANA-Streaming as a live renderer: the game canvas streams in as the `camera` track and
// comes back edited by a text instruction, chunk by chunk (~1 chunk of latency). No reference
// image needed; anchoring re-grounds on the source every few chunks to limit drift.
import { SanaStreamingModel } from "@reactor-models/sana-streaming";
import type { ReactorStatus } from "@reactor-team/js-sdk";
import { fetchToken, waitFor } from "./framePump";

export class SanaLive {
  readonly model = new SanaStreamingModel();
  status: ReactorStatus = "disconnected";
  chunks = 0;
  private published = false;

  constructor(private cb: { onMain?: (s: MediaStream) => void; onError?: (m: string) => void } = {}) {
    this.model.on("statusChanged", (s) => (this.status = s));
    this.model.onMainVideo((_t, s) => cb.onMain?.(s));
    this.model.onChunkComplete(() => (this.chunks += 1));
    this.model.onCommandError((m) => cb.onError?.(JSON.stringify(m)));
    this.model.on("error", (e) => cb.onError?.(e.message));
  }

  async connect() {
    await this.model.connect(await fetchToken());
    await waitFor(() => this.status === "ready", 60_000, "SANA session");
  }

  async run(track: MediaStreamTrack, instruction: string) {
    if (!this.published) {
      await this.model.publishCamera(track);
      this.published = true;
    }
    await this.model.setSeed({ seed: 7 });
    if (!(await this.model.setPrompt({ prompt: instruction }))) throw new Error("SANA refused the prompt");
    await this.model.setAnchorInterval({ chunks: 12 });
    await this.model.start();
  }

  async setPrompt(instruction: string) {
    await this.model.setPrompt({ prompt: instruction });
  }

  async pause(paused: boolean) {
    if (paused) await this.model.pause();
    else await this.model.resume();
  }

  async disconnect() {
    try {
      await this.model.disconnect();
    } catch {}
    this.published = false;
  }
}
