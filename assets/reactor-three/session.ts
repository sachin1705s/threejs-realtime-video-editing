// A model-agnostic session: works with any Reactor model by reading what the model declares
// at runtime (its tracks and commands) instead of hardcoding a model's API.
import { Reactor, type ReactorStatus, type TrackCapability, type FileRef } from "@reactor-team/js-sdk";
import { describeCommands, type CommandInfo } from "./schema";

export interface ModelInfo {
  model: string;
  /** Video/audio tracks the model reads from the client (e.g. EdenLive `source_video`, SANA `camera`). */
  inputs: TrackCapability[];
  /** Tracks the model sends back (e.g. `main_video`, `draft_video`, `main_audio`). */
  outputs: TrackCapability[];
  /** Commands the model accepts, with their parameters when the model publishes a schema. */
  commands: CommandInfo[];
}

export interface ConnectOptions {
  /** Full `owner/name`, e.g. `reactor/eden-live`. */
  model: string;
  /** A session-scoped JWT, or a function that fetches one from your server. */
  token: string | (() => Promise<string>);
  apiUrl?: string;
  /** How long to wait for the session to become ready and describe itself. */
  timeoutMs?: number;
}

type Listener<T extends unknown[]> = (...args: T) => void;

export class ReactorThreeSession {
  readonly reactor: Reactor;
  readonly model: string;
  status: ReactorStatus = "disconnected";
  info: ModelInfo;
  private streams = new Map<string, MediaStream>();
  private trackListeners = new Set<Listener<[string, MediaStream]>>();
  private messageListeners = new Set<Listener<[Record<string, unknown>]>>();
  private published = new Map<string, MediaStreamTrack>();

  private constructor(model: string, apiUrl?: string) {
    this.model = model;
    this.reactor = new Reactor({ modelName: model, ...(apiUrl ? { apiUrl } : {}) });
    this.info = { model, inputs: [], outputs: [], commands: [] };
    this.reactor.on("statusChanged", (s) => (this.status = s));
    this.reactor.on("trackReceived", (name, _track, stream) => {
      this.streams.set(name, stream);
      for (const fn of this.trackListeners) fn(name, stream);
    });
    this.reactor.on("message", (raw) => {
      // Messages arrive as an envelope { type, data }; flatten to { type, ...data }.
      const env = raw as unknown as { type?: string; data?: Record<string, unknown> };
      const m = env && typeof env.data === "object" && env.data ? { ...env.data, type: env.type } : (raw as unknown as Record<string, unknown>);
      for (const fn of this.messageListeners) fn(m);
    });
  }

  /** Connect to any Reactor model and discover its tracks and commands. */
  static async connect(opts: ConnectOptions): Promise<ReactorThreeSession> {
    const s = new ReactorThreeSession(opts.model, opts.apiUrl);
    const token = typeof opts.token === "string" ? opts.token : await opts.token();
    try {
      await s.reactor.connect(token);
      await until(() => s.status === "ready", opts.timeoutMs ?? 60_000, `${opts.model} to become ready`);
      await s.refreshInfo(opts.timeoutMs ?? 20_000);
    } catch (e) {
      // A session that never became ready still holds a quota slot (and bills once it does).
      await s.disconnect();
      throw e;
    }
    return s;
  }

  /** Re-read the model's declared capabilities and command schema. */
  async refreshInfo(timeoutMs = 20_000) {
    const r = this.reactor;
    await until(() => !!r.getCapabilities(), timeoutMs, `${this.model} capabilities`).catch(() => {});
    let schema = r.getSchema();
    if (!schema) schema = await r.requestSchema().catch(() => undefined);
    const caps = r.getCapabilities();
    const tracks = caps?.tracks ?? [];
    this.info = {
      model: this.model,
      inputs: tracks.filter((t) => t.direction === "sendonly"),
      outputs: tracks.filter((t) => t.direction === "recvonly"),
      commands: describeCommands(caps?.commands, schema),
    };
    return this.info;
  }

  /** The first input video track name, if the model reads video (Scene → Model). */
  get videoInput(): string | undefined {
    return this.info.inputs.find((t) => t.kind === "video")?.name;
  }

  /** Output video track names (Model → Scene). `main_video` first when present. */
  get videoOutputs(): string[] {
    const names = this.info.outputs.filter((t) => t.kind === "video").map((t) => t.name);
    return names.sort((a, b) => (a === "main_video" ? -1 : b === "main_video" ? 1 : 0));
  }

  hasCommand(name: string) {
    return this.info.commands.some((c) => c.name === name);
  }

  /** Publish a media track on one of the model's input tracks (defaults to the first video input). */
  async publish(track: MediaStreamTrack, name = this.videoInput) {
    if (!name) throw new Error(`${this.model} declares no video input track`);
    const current = this.published.get(name);
    if (current === track) return name;
    if (current) await this.reactor.unpublishTrack(name).catch(() => {});
    await this.reactor.publishTrack(name, track);
    this.published.set(name, track);
    return name;
  }

  /** The MediaStream for an output track, once it arrives. */
  stream(name = this.videoOutputs[0] ?? "main_video"): MediaStream | undefined {
    return this.streams.get(name);
  }

  /** Wait for an output track's stream. */
  async waitForStream(name = this.videoOutputs[0] ?? "main_video", timeoutMs = 60_000) {
    await until(() => this.streams.has(name), timeoutMs, `track ${name}`);
    return this.streams.get(name)!;
  }

  onTrack(fn: Listener<[string, MediaStream]>) {
    this.trackListeners.add(fn);
    for (const [n, s] of this.streams) fn(n, s);
    return () => this.trackListeners.delete(fn);
  }

  onMessage(fn: Listener<[Record<string, unknown>]>) {
    this.messageListeners.add(fn);
    return () => this.messageListeners.delete(fn);
  }

  /** Send any command by name. Throws with the model's refusal reason instead of returning undefined. */
  async command<T = unknown>(name: string, data: Record<string, unknown> = {}): Promise<T | undefined> {
    // Some commands (e.g. `start`) succeed without a reply, so "no reply" is not a refusal.
    // Refusals surface as a new error on the SDK's error channel during the call.
    let failure: Error | null = null;
    const onError = (e: Error & { operation?: string }) => {
      if (!e.operation || e.operation === "sendCommand") failure = e;
    };
    this.reactor.on("error", onError);
    try {
      const reply = await this.reactor.sendCommand(name, data);
      if (failure) throw new Error(`${this.model} refused ${name}: ${(failure as Error).message}`);
      return reply as T | undefined;
    } finally {
      this.reactor.off("error", onError);
    }
  }

  /** Upload an image or other file and get a reference to pass in a command. */
  upload(file: File | Blob, name = "upload.png"): Promise<FileRef> {
    const f = file instanceof File ? file : new File([file], name, { type: file.type || "image/png" });
    return this.reactor.uploadFile(f);
  }

  async disconnect() {
    try {
      await this.reactor.disconnect();
    } catch {
      /* already closed */
    }
    this.published.clear();
    this.streams.clear();
  }
}

export function until(cond: () => boolean, timeoutMs: number, label: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const tick = () => {
      if (cond()) return resolve();
      if (performance.now() - t0 > timeoutMs) return reject(new Error(`Timed out waiting for ${label}`));
      setTimeout(tick, 100);
    };
    tick();
  });
}

/** Fetch a session token from your own server route (which holds the API key). */
export function tokenFrom(url = "/api/token", init: RequestInit = { method: "POST" }) {
  return async () => {
    const res = await fetch(url, init);
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.jwt) throw new Error(body.error || `Token request failed (${res.status})`);
    return body.jwt as string;
  };
}
