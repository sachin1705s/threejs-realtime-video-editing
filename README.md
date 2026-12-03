# threejs-realtime-video-editing

Three.js meets real-time video editing models. Your scene is streamed into a model running on [Reactor](https://reactor.inc) (EdenLive, SANA-Streaming, Vidu S2-Editing, X2), and the model sends back live video of that scene restyled from a prompt or a reference image.

![Four models restyling the same Three.js city street, with the plain scene inset in the centre](docs/four-models.jpg)

One live frame from each model, all given the same Three.js scene (centre). EdenLive was given the reference image shown in its corner plus a prompt, SANA-Streaming a text instruction only, Vidu S2-Editing a neon reference image only, and X2 a snowy reference image plus a prompt.

- `streamScene` turns your canvas into a steady video track a model can read.
- `ReactorThreeSession` connects to a model, reads the tracks and commands it declares, and sends any command by name.
- `modelTexture` puts a model's output video on a mesh.
- `bindKeys` maps held keys to commands.

It is a library, not an app: no React, no UI. It works with models it has no preset for, because every Reactor model describes its own tracks and commands after you connect.

| Direction | What happens | Tested with |
| --- | --- | --- |
| Scene → Model | Your canvas is the model's input; the model's output is the final picture | EdenLive, SANA-Streaming, Vidu S2-Editing, X2 |
| Model → Model | One model prepares another's input (SANA restyles a frame into EdenLive's reference image) | SANA → EdenLive |
| Model → Scene | A model's output plays on a surface in your scene (`modelTexture`, `bindKeys`) | Not covered by the live test |

## Install

The package is not on npm yet. Build it here and install it from the folder:

```bash
npm install
npm run build
# in your project
npm install /path/to/threejs-realtime-video-editing three @reactor-team/js-sdk
```

`three` (0.160 or newer) and `@reactor-team/js-sdk` (3.5 or newer) are peer dependencies.

## Usage

```ts
import { ReactorThreeSession, streamScene, startModel, modelTexture, tokenFrom } from "threejs-realtime-video-editing";

// The renderer needs preserveDrawingBuffer: true
const scene = streamScene(renderer, { fps: 24 });   // 1280×704 video of your canvas

const session = await ReactorThreeSession.connect({
  model: "reactor/sana-streaming",                   // any owner/name
  token: tokenFrom("/api/token"),                    // your server route, see below
});

await startModel(session, { prompt: "A hand-painted anime village", sceneTrack: scene.fork() });

// The model's output: show it in a <video>…
video.srcObject = await session.waitForStream();
// …or on a mesh
screenMesh.material.map = modelTexture(await session.waitForStream()).texture;

// Any declared command, by name. A refusal throws with the model's reason.
await session.command("set_prompt", { prompt: "The same village at sunset" });
```

Give each session its own track with `scene.fork()`: Reactor stops a published track when that session disconnects.

### The token route

The browser needs a short-lived session token. Your API key stays on your server:

```ts
// e.g. a Next.js route handler, app/api/token/route.ts
import { mintToken } from "threejs-realtime-video-editing/server";

export async function POST() {
  const token = await mintToken({
    apiKey: process.env.REACTOR_API_KEY!,
    models: ["reactor/eden-live", "reactor/sana-streaming"],
  });
  return Response.json(token);
}
```

`tokenFrom(url)` on the client fetches that route and returns the `jwt`.

## Presets

After connecting, `session.info` lists the model's input tracks, output tracks and commands with typed parameters. Presets bundle the start-up steps a model's docs recommend: EdenLive's reference image, Vidu's `start_edit` and resuming its output track, X2's reference image and prompt. X2 changes little with the style prefix alone: add a line that says what the scene should become, as in the winter frame above. Without a preset, `startModel()` publishes the scene, then calls `set_image`, `set_prompt` and `start`, skipping any the model does not declare.

## API

| Export | What it does |
| --- | --- |
| `ReactorThreeSession.connect({ model, token })` | Connects and fills `info` (inputs, outputs, commands with typed params) |
| `session.publish(track, name?)` | Publishes on the first video input, or on a named track |
| `session.stream(name?)` / `waitForStream(name?)` | The output `MediaStream` (defaults to `main_video`) |
| `session.command(name, data)` | Sends a command; throws on refusal |
| `session.upload(blob)` | Uploads a file and returns a reference to pass in commands |
| `session.onMessage(fn)` | Model messages, flattened to `{ type, ...data }` |
| `streamScene(canvasOrRenderer, opts)` | A canvas as a steady video track; `fork()`, `snapshot()`, `holdStill()`, `setRate()`, `stop()` |
| `modelTexture(stream)` | A `THREE.VideoTexture` (plus its `<video>`) from an output stream |
| `grabFrame(video)` | The current frame of a playing video as an image blob |
| `bindKeys(session, map)` | Maps held keys to commands, with press and release payloads |
| `PRESETS`, `startModel`, `modeOf` | Per-model start-up steps and the fallback sequence |
| `restyleImage({ image, instruction, token })` | Restyles a still through a video-editing model (SANA by default) |
| `describeCommands(capabilities, openapi)` | Turns a model's schema into typed parameter lists |
| `tokenFrom(url)` | Client: fetches a session token from your route |
| `mintToken({ apiKey, models })` | Server (`threejs-realtime-video-editing/server`): swaps the API key for a session token |

## Example

`examples/basic` is one HTML page and one script: a plain Three.js scene, a model picker, and the model's video beside the canvas.

```bash
cp .env.example .env.local   # put your rk_... key in it
npm run example
```

Starting a session bills your Reactor account. Models that need a reference image (EdenLive, Vidu, X2) get one made from the current frame by SANA first, which opens a second session.

## Status

The Scene → Model path was last run live against EdenLive, SANA-Streaming, Vidu S2-Editing and X2 from the demo app this library was split out of (the `demo-app` branch). This branch has a typecheck and a build, and no automated live test yet.
