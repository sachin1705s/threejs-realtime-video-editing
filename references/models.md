# Models

Notes for the four models this code has run against, from live sessions on 3 December 2026 with `@reactor-team/js-sdk` 3.5.0. Models change: when something here disagrees with `session.info` or with the model's page at `https://docs.reactor.inc/model-api-reference/<slug>/overview.md`, trust those.

Contents: [EdenLive](#edenlive) · [SANA-Streaming](#sana-streaming) · [Vidu S2-Editing](#vidu-s2-editing) · [X2](#x2) · [Any other model](#any-other-model) · [Reference images](#reference-images)

All four take the scene as a video input and return `main_video`. `startModel(session, { prompt, image, sceneTrack })` runs the right start-up order for each; the sections below say what to pass.

## EdenLive

`reactor/eden-live` · input track `source_video` · outputs `main_video` and `draft_video` · 1280×704

Built for this job: it reads a rough 3D scene and generates a finished world over it.

**Pass:** `prompt`, `image` (required) and `sceneTrack`.

**Start-up order** (the preset does this): `set_paused {paused: true}` → publish the scene → `set_source {source: "client"}` → `set_image` → `set_prompt` → `start`.

**The reference image decides the result.** EdenLive opens on the reference and continues from it, so:
- It should show the same view the scene starts from: same camera, same layout. Hold the scene still on its opening pose until the session is live.
- It should be clean. Anything in it becomes part of the world, including HUD elements, logos and watermarks.
- If the user has no reference, make one from their own opening frame with `restyleImage` (SANA restyles a snapshot from a text instruction). That guarantees the layout matches.

**Prompt:** describe the scene, not an edit. Say what the layout is, what the style is, and what the stand-in shapes represent ("the orange capsule represents a courier on a scooter, seen from behind"). End with "No text or HUD."

**Changing the look live:** `session.command("set_prompt", { prompt })` keeps the world and shifts it over a few seconds, which suits time of day or weather.

**Observed:** with a matching reference the first frames are very close to the reference itself. How well it holds under fast camera movement was not measured.

## SANA-Streaming

`reactor/sana-streaming` · input track `camera` · output `main_video` · 1280×704

A video editor driven by a text instruction. Its own starter uses a webcam; a rendered scene works the same way.

**Pass:** `prompt` and `sceneTrack`. No image.

**Start-up order:** publish the scene → `set_prompt` → `set_anchor_interval {chunks: 12}` → `start`.

**Prompt:** write an instruction that names what is in the scene and what each thing becomes: "Re-render the city street as a hand-painted anime film background: convert the buildings, windows, road, cars, trees and street lamps into soft cel-shaded forms… Preserve the original composition, camera and object layout." Naming the objects matters; a bare style word does little.

**Observed:** it keeps the layout faithfully and edits conservatively. On a flat-shaded scene, light styles (anime, claymation) gave a clean but mild change and a dark neon instruction mostly just darkened the frame. A scene with more shading or texture gives it more to work with.

**Do not change the stream's resolution mid-session:** a note in the code records SANA ending the session when that happens. `streamScene` holds it fixed.

**As a reference maker:** `restyleImage({ image, instruction, token, passes })` runs a still through SANA and returns the edited frame. One pass is subtle; `passes: 3` feeds the result back in and compounds it.

## Vidu S2-Editing

`reactor/vidu-s2-editing` · input track `camera` · output `main_video` · 952×544 observed

Restyles video from one reference image, with no prompt.

**Pass:** `image` (required) and `sceneTrack`. `prompt` is ignored.

**Start-up order:** publish the scene → `start_edit {reference_image, editing_type: "style_transfer"}` → wait for a `session_state` message with `phase: "live"`. The output track starts paused and has to be resumed each time an edit goes live; the preset does that and waits up to 90 seconds.

**Observed:** it keeps the geometry exactly and takes colour and surface from the reference. It does not add detail: blocky buildings stay blocky. So the reference's palette is what shows.
- A pale watercolour reference gave a faint wash that was easy to miss.
- A saturated neon reference gave a strong, obvious recolour.

Tell the user this up front: Vidu will not make their scene look like the reference's content, only like its colours. If they want the scene to become the reference, that is EdenLive.

**Changing the reference live:** `switch_reference {reference_image}` (upload the file first with `session.upload`).

**Cost:** about four times the per-second rate of the other three when checked. Fetch current prices before quoting.

## X2

`xmax/x2` · input track `source` · output `main_video` · 1472×832 observed

A video-to-video editor aimed at character and object swaps, which also repaints whole scenes.

**Pass:** `prompt` and `sceneTrack`; `image` is optional but helps for style.

**Start-up order:** publish the scene → `set_reference_image` if there is an image → `set_prompt`. There is no start command: generation begins once a prompt is set and frames arrive.

**Prompt: this is where it goes wrong.** X2's guide gives a fixed style-transfer prefix, exported as `X2_STYLE_PREFIX`. Sent alone with a style reference, it barely changed the scene. Adding one line that says what the scene should become produced a full repaint:

```ts
import { X2_STYLE_PREFIX } from "@/lib/reactor-three";

const prompt = X2_STYLE_PREFIX +
  "把整个城市街道变成大雪覆盖的冬夜：建筑、树木、路灯和道路都积满厚厚的白雪，天空是深蓝色的夜晚，窗户透出温暖的橙色灯光，雪花飘落。";
// "Turn the whole city street into a snow-covered winter night: thick snow on the buildings,
//  trees, lamps and road, a deep blue night sky, warm orange light in the windows, snow falling."
```

The guide recommends concise Simplified Chinese for that line. A scene line without the prefix also worked. Name concrete nouns and what each becomes before adding adjectives.

**Observed:** the strongest text-driven restyle of the four. It added real detail (snow on ledges, lit windows, neon signage) and turned the stand-in capsule into a figure. It also invents things that are not in the scene, such as extra pedestrians. Give it about 20 seconds after a prompt change.

**If nothing changes:** the guide's advice is a more concrete instruction, slower source motion, and waiting several chunks.

## Any other model

`ReactorThreeSession.connect` works with any `owner/name`. After connecting:

```ts
session.info.inputs     // tracks the model reads; session.videoInput is the first video one
session.info.outputs    // tracks it sends
session.info.commands   // [{ name, description, params: [{ name, type, required, options, min, max }] }]
```

Without a preset, `startModel` publishes the scene if the model has a video input, then calls `set_image`, `set_prompt` and `start`, skipping any the model does not declare. If the model needs a different order, send the commands yourself with `session.command`, and consider adding a preset in `presets.ts`.

Models with no video input only send video. Use `modelTexture` to show their output on a mesh and `bindKeys` to drive them; that direction is in the code but was not part of the live runs.

## Reference images

- 16:9, at or near the stream size (1280×704).
- No interface elements, watermarks or text overlays. Crop or paint them out first.
- For EdenLive: the same view as the scene's opening frame.
- For Vidu and X2: only the style matters, so framing is free.
- Upload happens inside the presets; to upload yourself, `await session.upload(blob, "reference.png")` returns a reference to pass in a command.
