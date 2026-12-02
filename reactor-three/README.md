# reactor-three

**Model-agnostic Three.js integration for [Reactor](https://reactor.inc) real-time world models.**

Stream a 3D scene into any Reactor model that reads video, put any model's live video inside your scene, and drive models from the keyboard. It works with models it has never seen, because every Reactor model describes its own tracks and commands at runtime.

| Mode | What happens | Tested with |
| --- | --- | --- |
| **Scene → Model** | Your Three.js canvas is the model's input; the model renders the final look | EdenLive, SANA-Streaming |
| **Model → Scene** | The model's live video becomes a `THREE.VideoTexture` on any surface | LingBot World 2, Helios |
| **Scene ↔ Model** | Held keys become model commands (e.g. LingBot movement) | LingBot World 2 |
| **Model → Model** | One model prepares another (SANA restyles a frame into EdenLive's reference) | SANA → EdenLive |

## How it stays model-agnostic

Reactor models all speak one protocol. After connecting, a model reports:

```ts
session.info
// { inputs:   [{ name: "source_video", kind: "video", direction: "sendonly" }],
//   outputs:  [{ name: "main_video", … }, { name: "draft_video", … }],
//   commands: [{ name: "set_prompt", params: [{ name: "prompt", type: "string", required: true }] }, …] }
```

`reactor-three` wires itself from that information: it publishes your scene on the model's video input (if it has one), exposes its video outputs as textures, and sends any declared command by name. **Presets** are optional. They only bundle the start-up steps a model's docs recommend (EdenLive's reference image, LingBot's key bindings). Without one, `startModel()` falls back to a generic sequence: publish the scene → `set_image` → `set_prompt` → `start`, using whichever of those the model declares.

## Usage

```ts
import { ReactorThreeSession, streamScene, modelTexture, startModel, bindKeys, PRESETS, tokenFrom } from "reactor-three";

// Your renderer needs preserveDrawingBuffer: true
const scene = streamScene(renderer, { fps: 24 });            // steady 1280×704 video of your canvas

const session = await ReactorThreeSession.connect({
  model: "reactor/eden-live",                                 // any owner/name
  token: tokenFrom("/api/token"),                             // your server swaps the API key for a JWT
});

await startModel(session, { prompt, image, sceneTrack: scene.fork() });

// Model → Scene: any output, as a texture
const { texture } = modelTexture(await session.waitForStream("main_video"));
screenMesh.material.map = texture;

// Any command, by name (refusals throw with the model's reason)
await session.command("set_prompt", { prompt: "The same village at sunset" });

// Scene ↔ Model
bindKeys(session, PRESETS["reactor/lingbot-world-2"].keys!);
```

Give each session its own track with `scene.fork()`: Reactor stops a published track when that session disconnects.

## API

| Export | What it does |
| --- | --- |
| `ReactorThreeSession.connect({ model, token })` | Connects to any model and discovers `info` (inputs, outputs, commands with typed params) |
| `session.publish(track, name?)` | Publishes on the model's first video input, or on a named track |
| `session.stream(name?)` / `waitForStream(name?)` | The output `MediaStream` (defaults to `main_video`) |
| `session.command(name, data)` | Sends any command; throws on refusal |
| `session.upload(blob)` | Uploads a file and returns a reference to pass in commands |
| `session.onMessage(fn)` | Model messages, flattened to `{ type, ...data }` |
| `streamScene(canvasOrRenderer, opts)` | A canvas as a steady video track; `fork()`, `snapshot()`, `holdStill()` |
| `modelTexture(stream)` | A `THREE.VideoTexture` (plus its `<video>`) from any output |
| `bindKeys(session, map)` | Maps held keys to commands, with press and release payloads |
| `PRESETS`, `startModel`, `modeOf` | Optional per-model start-up recipes and the generic fallback |
| `restyleImage({ image, instruction, token })` | Model → model image restyle (SANA by default) |
| `describeCommands(capabilities, openapi)` | Turns a model's schema into typed parameter lists, for validation or auto-UIs |

## Tested

`scripts/test-lab.mjs` drives the Model Lab page (`/lab`) against several models with the same generic code path. It checks that each one connects, starts and streams video. Last run: 5/5 passed (EdenLive, SANA, LingBot World 2, Helios, then SANA again). See `test-results/lab-report.json`.
