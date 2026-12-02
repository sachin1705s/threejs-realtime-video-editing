// Presets are optional. The session works with any model on its own (connect → it describes
// its tracks and commands → you call them). A preset only bundles the start-up sequence and
// key bindings a model's docs recommend, so a demo can start it in one call.
import type { KeyBinding } from "./controls";
import type { ReactorThreeSession } from "./session";

export interface PresetContext {
  /** Text describing the world or the edit. */
  prompt: string;
  /** An image: a reference (EdenLive), a starting frame (LingBot), or a conditioning image. */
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

const hold = (command: string, param: string, value: string): KeyBinding => ({
  command,
  press: { [param]: value },
  release: { [param]: "idle" },
});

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

  "reactor/lingbot-world-2": {
    model: "reactor/lingbot-world-2",
    label: "LingBot World 2: an explorable world inside your scene",
    mode: "model-to-scene",
    needs: ["image", "prompt"],
    async start(s, { prompt, image }) {
      if (!image) throw new Error("LingBot World 2 needs a starting image");
      await s.command("set_image", { image: await s.upload(image, "start.png") });
      await s.command("set_prompt", { prompt });
      await s.command("start", {});
    },
    restyle: (s, prompt) => s.command("set_prompt", { prompt }).then(() => {}),
    keys: {
      w: hold("set_move_longitudinal", "move_longitudinal", "forward"),
      s: hold("set_move_longitudinal", "move_longitudinal", "back"),
      a: hold("set_move_lateral", "move_lateral", "strafe_left"),
      d: hold("set_move_lateral", "move_lateral", "strafe_right"),
      arrowleft: hold("set_look_horizontal", "look_horizontal", "left"),
      arrowright: hold("set_look_horizontal", "look_horizontal", "right"),
      arrowup: hold("set_look_vertical", "look_vertical", "up"),
      arrowdown: hold("set_look_vertical", "look_vertical", "down"),
    },
  },

  "reactor/helios": {
    model: "reactor/helios",
    label: "Helios: live generated video on a surface in your scene",
    mode: "model-to-scene",
    needs: ["prompt"],
    async start(s, { prompt, image }) {
      if (image) await s.command("set_image", { image: await s.upload(image, "start.png") });
      await s.command("set_prompt", { prompt });
      await s.command("start", {});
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
