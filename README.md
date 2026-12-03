# threejs-realtime-video-editing

A Claude skill that wires a Three.js scene into a real-time video editing model on [Reactor](https://reactor.inc). Your scene is streamed to the model, and the model sends back live video of that scene restyled from a prompt or a reference image.

![Four models restyling the same Three.js city street, with the plain scene inset in the centre](docs/four-models.jpg)

One live frame from each model, all given the same Three.js scene (centre). EdenLive was given the reference image shown in its corner plus a prompt, SANA-Streaming a text instruction only, Vidu S2-Editing a neon reference image only, and X2 a snowy reference image plus a prompt.

## What it is

Not an app and not a UI. It is instructions plus about 740 lines of TypeScript that Claude copies into your project and connects to the interface you already have. You decide where the model's video appears and what starts a session.

| Path | What it holds |
| --- | --- |
| `SKILL.md` | The steps Claude follows, and the mistakes that fail quietly |
| `assets/reactor-three/` | The integration code that gets copied into your project |
| `references/models.md` | What each model needs, and how each behaved in live runs |
| `references/api.md` | Every export of the bundled code |

## Install

Clone it into your skills folder, for all projects or for one:

```bash
git clone https://github.com/sachin1705s/threejs-realtime-video-editing ~/.claude/skills/threejs-realtime-video-editing
# or, inside a project
git clone https://github.com/sachin1705s/threejs-realtime-video-editing .claude/skills/threejs-realtime-video-editing
```

Then ask Claude Code for what you want, for example: "restyle my Three.js scene live with SANA-Streaming and show the result in the `#output` video".

You need a Reactor API key from https://reactor.inc/dashboard. Sessions are billed per second.

## Status

The code ran live against EdenLive, SANA-Streaming, Vidu S2-Editing and X2 on 3 December 2026, from the demo app on the `demo-app` branch. Four small fixes were made after those runs (session cleanup on a failed connect, replacing a published track, a timer leak and a stacking listener); they pass the typecheck and have not been run live. There are no automated tests.

Reactor's own `create-reactor-app` has an `eden-live` template that streams a React Three Fiber game to EdenLive. This skill covers the same idea for four models and puts it in your app instead of a new one.
