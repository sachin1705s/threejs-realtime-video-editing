// Presets are optional. The session works with any model on its own (connect → it describes
// its tracks and commands → you call them). A preset only bundles the start-up sequence and
// key bindings a model's docs recommend, so a demo can start it in one call.
import type { KeyBinding } from "./controls";
import { until, type ReactorThreeSession } from "./session";

export interface PresetContext {
  /** Text describing the world or the edit. */
  prompt: string;
  /** An image: a reference (EdenLive, Vidu and X2), or a conditioning image. */
  image?: Blob;
  /** The scene's video track, for models that read video. */
  sceneTrack?: MediaStreamTrack;
}

export interface Preset {
  model: string;
  label: string;
  mode: "scene-to-model" | "model-to-scene";
  /** What the preset needs from you. */
  needs: ("prompt" | "image" | "scene")[];
  start(session: ReactorThreeSession, ctx: PresetContext): Promise<void>;
  /** Update the look live, without restarting. */
  restyle?(session: ReactorThreeSession, prompt: string): Promise<void>;
  keys?: Record<string, KeyBinding>;
}

const viduWatch = new WeakMap<ReactorThreeSession, () => void>();

const hold = (command: string, param: string, value: string): KeyBinding => ({
  command,
  press: { [param]: value },
  release: { [param]: "idle" },
});

/**
 * X2's documented whole-scene style-transfer prefix. On its own it changes little: follow it
 * with one line saying what the scene should become (X2's guide suggests Simplified Chinese).
 */
export const X2_STYLE_PREFIX =
  "视频风格变为参考图指定的风格\n人物、服装和背景统一采用参考图风格。保留原视频的构图、人物动作、空间位置和镜头运动。\n";

export const PRESETS: Record<string, Preset> = {
  "reactor/eden-live": {
    model: "reactor/eden-live",
    label: "EdenLive: your scene becomes the world",
    mode: "scene-to-model",
    needs: ["scene", "image", "prompt"],
    async start(s, { prompt, image, sceneTrack }) {
      if (!sceneTrack || !image) throw new Error("EdenLive needs the scene track and a reference image");
      await s.command("set_paused", { paused: true });
      await s.publish(sceneTrack);
      await s.command("set_source", { source: "client" });
      await s.command("set_image", { image: await s.upload(image, "reference.png") });
      await s.command("set_prompt", { prompt });
      await s.command("start", {});
    },
    restyle: (s, prompt) => s.command("set_prompt", { prompt }).then(() => {}),
  },

  "reactor/sana-streaming": {
    model: "reactor/sana-streaming",
    label: "SANA-Streaming: live restyle of your scene",
    mode: "scene-to-model",
    needs: ["scene", "prompt"],
    async start(s, { prompt, sceneTrack }) {
      if (!sceneTrack) throw new Error("SANA-Streaming needs the scene track");
      await s.publish(sceneTrack);
      await s.command("set_prompt", { prompt });
      await s.command("set_anchor_interval", { chunks: 12 });
      await s.command("start", {});
    },
    restyle: (s, prompt) => s.command("set_prompt", { prompt }).then(() => {}),
  },

  "reactor/vidu-s2-editing": {
    model: "reactor/vidu-s2-editing",
    label: "Vidu S2-Editing: restyle your scene from a reference image",
    mode: "scene-to-model",
    needs: ["scene", "image"],
    async start(s, { image, sceneTrack }) {
      if (!sceneTrack || !image) throw new Error("Vidu S2-Editing needs the scene track and a reference image");
      // The output track starts paused; resume it each time an edit goes live (per Vidu's docs).
      let phase = "";
      // The listener stays for the session's life (later edits go live too); a restart replaces it.
      viduWatch.get(s)?.();
      const off = s.onMessage((m) => {
        if (m.type !== "session_state") return;
        const next = String(m.phase ?? "");
        if (next === "live" && phase !== "live") void s.reactor.resumeTrack("main_video").catch(() => {});
        phase = next;
      });
      viduWatch.set(s, off);
      await s.publish(sceneTrack);
      await s.command("start_edit", { reference_image: await s.upload(image, "reference.png"), editing_type: "style_transfer" });
      await until(() => phase === "live" || phase === "failed", 90_000, "the Vidu edit to go live");
      if (phase === "failed") throw new Error("Vidu S2-Editing could not start the edit");
    },
  },

  "xmax/x2": {
    model: "xmax/x2",
    label: "X2: live video-to-video edit of your scene",
    mode: "scene-to-model",
    needs: ["scene", "image", "prompt"],
    async start(s, { prompt, image, sceneTrack }) {
      if (!sceneTrack) throw new Error("X2 needs the scene track");
      await s.publish(sceneTrack);
      if (image) await s.command("set_reference_image", { reference_image: await s.upload(image, "reference.png") });
      // X2 has no start command: generation begins once a prompt is set and frames arrive.
      await s.command("set_prompt", { prompt });
    },
    restyle: (s, prompt) => s.command("set_prompt", { prompt }).then(() => {}),
  },
};

/**
 * Start any model. Uses its preset when there is one; otherwise falls back to the generic
 * sequence the shared protocol suggests: publish the scene if the model reads video, set the
 * image and prompt if it accepts them, then `start` if it has one.
 */
export async function startModel(s: ReactorThreeSession, ctx: PresetContext) {
  const preset = PRESETS[s.model];
  if (preset) return preset.start(s, ctx);
  if (s.videoInput && ctx.sceneTrack) await s.publish(ctx.sceneTrack);
  if (ctx.image && s.hasCommand("set_image")) await s.command("set_image", { image: await s.upload(ctx.image) });
  if (ctx.prompt && s.hasCommand("set_prompt")) await s.command("set_prompt", { prompt: ctx.prompt });
  if (s.hasCommand("start")) await s.command("start", {});
}

export function modeOf(s: ReactorThreeSession): Preset["mode"] {
  return PRESETS[s.model]?.mode ?? (s.videoInput ? "scene-to-model" : "model-to-scene");
}
