# Bundled code: `assets/reactor-three/`

Nine TypeScript files, no dependencies beyond `three` and `@reactor-team/js-sdk`. Import browser code from `index.ts` and server code from `server.ts`.

| File | Holds |
| --- | --- |
| `session.ts` | `ReactorThreeSession`, `tokenFrom`, `until` |
| `scene.ts` | `streamScene` |
| `texture.ts` | `modelTexture`, `grabFrame` |
| `controls.ts` | `bindKeys` |
| `presets.ts` | `PRESETS`, `startModel`, `modeOf`, `X2_STYLE_PREFIX` |
| `forge.ts` | `restyleImage` |
| `schema.ts` | `describeCommands` |
| `server.ts` | `mintToken` (server only) |
| `index.ts` | Re-exports everything except `server.ts` |

## Session

```ts
const session = await ReactorThreeSession.connect({ model, token, timeoutMs? });
```

`token` is a JWT string or a function returning one; `tokenFrom(url)` builds that function for a route that returns `{ jwt }`. `connect` resolves once the model is ready and has described itself, and disconnects by itself if that fails.

| Member | What it does |
| --- | --- |
| `session.info` | `{ model, inputs, outputs, commands }` as the model declared them |
| `session.videoInput` | Name of the first video input track, if any |
| `session.videoOutputs` | Output video track names, `main_video` first |
| `session.hasCommand(name)` | Whether the model declares a command |
| `session.publish(track, name?)` | Publishes on the first video input or a named track. Publishing a different track on the same name replaces the old one |
| `session.stream(name?)` | The output `MediaStream` if it has arrived |
| `session.waitForStream(name?, timeoutMs?)` | Waits for it. Defaults to `main_video` |
| `session.onTrack(fn)` | Called for each output stream; returns an unsubscribe function |
| `session.command(name, data)` | Sends a command. Throws with the model's reason if refused |
| `session.upload(blob, name?)` | Uploads a file and returns a reference to pass in a command |
| `session.onMessage(fn)` | Model messages flattened to `{ type, ...data }`; returns an unsubscribe function |
| `session.disconnect()` | Ends the session |
| `session.reactor` | The underlying SDK object, for anything not wrapped here |

Run commands one at a time. A refusal is matched to whichever command is in flight, so two sent together can be blamed for each other's errors.

## Scene → model

```ts
const scene = streamScene(canvasOrRenderer, { fps?: 24, width?: 1280, height?: 704 });
```

Copies the canvas, cover-fitted, onto a fixed-size 2D canvas on a drift-free timer, and gives its capture track exactly one frame per tick. The scene can render at any rate; the model gets a steady one.

| Member | What it does |
| --- | --- |
| `scene.track` | The primary track |
| `scene.fork()` | A new track fed by the same frames. Use one per session |
| `scene.snapshot(type?)` | The current frame as an image blob |
| `scene.holdStill(blob \| null)` | Freezes the stream on a still, or releases it |
| `scene.setRate(fps)` | Changes the frame rate |
| `scene.stop()` | Stops the timer and every track |

## Model → scene

```ts
const { texture, video, dispose } = modelTexture(stream);   // THREE.VideoTexture, sRGB
const blob = await grabFrame(video, width?, height?, type?); // current frame of a playing video
```

## Keys → commands

```ts
const unbind = bindKeys(session, {
  w: { command: "set_movement", press: { movement: "forward" }, release: { movement: "idle" } },
});
```

Sends `press` on key down and `release` on key up or window blur. Ignores keys while an input or textarea has focus. Omit `release` for one-shot commands.

## Starting a model

```ts
await startModel(session, { prompt, image?, sceneTrack? });
```

Uses `PRESETS[session.model].start` when there is one, otherwise the generic sequence. Each preset also has `needs` (which of `prompt`, `image`, `scene` it uses), `mode`, and for some a `restyle(session, prompt)` that changes the look live. `modeOf(session)` returns `"scene-to-model"` or `"model-to-scene"`.

## Restyling a still

```ts
const edited = await restyleImage({ image, instruction, token, model?, passes?, settleChunks?, onPreview?, onProgress? });
```

Opens its own short session (SANA-Streaming by default), feeds the still in as video, waits for `settleChunks` edited chunks, grabs a frame and disconnects. `passes` feeds each result back in. Each pass is a separate billed session.

## Reading a schema

```ts
describeCommands(capabilities.commands, openApiDocument)   // → CommandInfo[]
```

Used by `connect` to fill `session.info.commands`. Call it directly only if you are building something from a model's schema, such as a generated control panel.

## Server

```ts
import { mintToken } from ".../reactor-three/server";
const { jwt, expires_at } = await mintToken({ apiKey, models, maxSessions?, maxSessionSeconds?, apiUrl? });
```

`POST https://api.reactor.inc/tokens` with the key in the `Reactor-API-Key` header. The token is scoped to `models`, to `maxSessions` (default 10) and to `maxSessionSeconds` per session (default 1800). Throws if Reactor refuses.
