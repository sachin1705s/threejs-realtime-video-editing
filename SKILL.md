---
name: threejs-realtime-video-editing
description: Wire a Three.js or React Three Fiber scene into a Reactor real-time video model (EdenLive, SANA-Streaming, Vidu S2-Editing, X2) so the model restyles the rendered scene live. Use this whenever the user wants an AI model to repaint, restyle, re-render or "skin" a 3D scene, WebGL canvas, game or blockout in real time, wants to stream a canvas to Reactor, mentions EdenLive, SANA-Streaming, Vidu or X2 together with Three.js, R3F or a game, or asks for a world model on top of their own 3D scene, even if they do not name Reactor. Bundles the integration code to copy into their project. It adds no UI of its own: the output goes into the user's existing interface.
---

# Three.js × real-time video editing models

The user has a Three.js scene. A Reactor model can take that scene as live video and send back the same scene restyled: flat boxes in, a painted city out, while the user keeps moving through it. This skill holds the code that connects the two and the things that go wrong when you write it from scratch.

The integration is small. The canvas is copied onto a steady video track, the track is published to the model, the model's start-up commands are sent, and the model's output arrives as a `MediaStream`. The bundled code in `assets/reactor-three/` does this for any Reactor model, because it reads the tracks and commands each model declares after connecting.

## What you are building, and what you are not

You are adding a connection to the user's app. You are not adding an interface. The user already has, or will design, their own screen: where the output appears, what starts a session, how styles are chosen. Fit into that.

- Put the model's video where the user wants it: their `<video>` element, or a mesh in their scene.
- Hook `connect` and `disconnect` to controls they already have. If there are none, add the plainest possible trigger and say so, or ask where it should live.
- Do not add panels, pickers, status pills or styling they did not ask for.

If it is unclear where the output should go or what should start a session, ask one question before writing code. Everything else has a sensible default.

## Steps

### 1. Read the project

Find out: plain Three.js or React Three Fiber; the framework and where server code lives (the API key needs a server route); where the renderer or `<Canvas>` is created; TypeScript or JavaScript.

### 2. Copy the code in

Copy the whole `assets/reactor-three/` folder into the project's library folder (for example `src/lib/reactor-three/`). It is about 740 lines in nine files and is meant to be owned and edited by the user, not installed as a package. For a JavaScript project, strip the types as you copy.

Install the one dependency the project will not have yet:

```bash
npm install @reactor-team/js-sdk
```

`three` (0.160 or newer) is already there.

### 3. Add the token route

The browser must never see the `rk_...` API key. A server route swaps it for a short-lived session token, and the browser fetches that. `server.ts` exports `mintToken` for this; it has no browser code in it, so import it only from server files.

```ts
// Next.js: app/api/reactor-token/route.ts
import { mintToken } from "@/lib/reactor-three/server";

export async function POST() {
  const apiKey = process.env.REACTOR_API_KEY;
  if (!apiKey) return Response.json({ error: "REACTOR_API_KEY is not set" }, { status: 500 });
  return Response.json(await mintToken({ apiKey, models: ["reactor/sana-streaming"] }));
}
```

List only the models the app uses in `models`. For Express, Hono, a Vite dev middleware or anything else, the body is the same: call `mintToken`, return its result as JSON. Put `REACTOR_API_KEY` in the project's env file, confirm that file is gitignored, and add the name (not the value) to `.env.example` if there is one. If the app has no server at all, tell the user it needs one small route; do not put the key in client code.

### 4. Make the canvas readable

The canvas is copied every frame, so WebGL must keep its buffer:

```ts
new THREE.WebGLRenderer({ preserveDrawingBuffer: true });        // plain Three.js
<Canvas gl={{ preserveDrawingBuffer: true }}>                    // React Three Fiber
```

Without this the model receives black frames and nothing errors. In R3F, get the canvas from `useThree((s) => s.gl.domElement)` in a small component inside `<Canvas>`.

### 5. Stream, connect, start

```ts
import { ReactorThreeSession, streamScene, startModel, tokenFrom } from "@/lib/reactor-three";

const scene = streamScene(renderer, { fps: 24 });   // once, when the renderer exists

// later, from a user action:
const session = await ReactorThreeSession.connect({
  model: "reactor/sana-streaming",
  token: tokenFrom("/api/reactor-token"),
});
await startModel(session, { prompt, image, sceneTrack: scene.fork() });
const output = await session.waitForStream();        // a MediaStream
```

Start a session from a user action, not on page load or in a bare effect. A session bills from the moment it is ready until it disconnects, and React Strict Mode mounts effects twice, which opens two.

Pass `scene.fork()`, not `scene.track`: Reactor stops a published track when its session ends, so each session needs its own.

### 6. Show the output

```ts
videoEl.srcObject = output;                                   // in their <video muted autoplay playsinline>

import { modelTexture } from "@/lib/reactor-three";
mesh.material.map = modelTexture(output).texture;             // or on a mesh in their scene
```

To change the look without restarting, send the model's command by name: `await session.command("set_prompt", { prompt })`. A refusal throws with the model's reason.

### 7. Clean up

Call `session.disconnect()` when the user stops, when the component unmounts, and on `pagehide`. Call `scene.stop()` when the renderer is disposed. A session left open keeps billing until its token's time limit.

## Choosing a model

Ask what the user wants the result to look like, then pick. Read `references/models.md` before writing the start-up call for any of them: each needs different inputs and has its own quirks.

| Model | Needs | What it does to the scene |
| --- | --- | --- |
| `reactor/eden-live` | A reference image and a prompt | Builds a detailed world from the reference and keeps it going as the camera moves. The strongest result, and the fussiest about its reference. |
| `reactor/sana-streaming` | A text instruction | Restyles each frame from text. Easiest to start with. Mild on very flat scenes. |
| `reactor/vidu-s2-editing` | A reference image | Recolours the scene to the reference's palette and keeps the geometry exactly. |
| `xmax/x2` | A prompt, and usually a reference image | Repaints the whole scene with new detail when the prompt says what the scene should become. |

If the user has no preference, start with SANA-Streaming: one text instruction, no image.

For any other Reactor model, `startModel` falls back to a generic sequence built from what the model declares, and `session.info` lists its tracks and commands.

## Check your work

- Run the project's typecheck or build.
- Load the page and confirm the scene still renders and the token route answers.
- A real session needs the user's API key and costs money. If you have the key and their go-ahead, run one short session and look at the output. If not, say plainly that the live path is untested.
- Before quoting a cost, fetch current prices: `curl https://api.reactor.inc/pricing` needs no key. Rates are per second and differ by model.

## Things that fail quietly

- **Black output:** `preserveDrawingBuffer` is missing.
- **Nothing changes:** the prompt is too vague for the model. See the model's section in `references/models.md`.
- **HUD or logos painted into the world:** the reference image had them. Use a clean frame.
- **The session ends mid-stream:** the stream's resolution changed. `streamScene` holds a fixed size (1280×704 by default); do not resize it while a session is live.
- **Choppy output in a background tab:** browsers throttle timers in hidden tabs to about one tick a second, so the stream drops to about 1 fps until the tab is visible again.
- **429 or "quota" on connect:** an earlier session is still open. Disconnect it, or wait for it to expire.

## Reference files

- `references/models.md`: per-model inputs, start-up order, prompt advice and observed behaviour. Read the section for the model in use.
- `references/api.md`: every export of the bundled code. Read it when you need something beyond the steps above (key bindings, snapshots, restyling a still image, reading a model's command schema).
