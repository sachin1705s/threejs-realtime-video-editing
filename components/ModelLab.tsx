"use client";

// Model Lab: one page, any Reactor model. Connect, see what the model declares, and the lab
// wires the Three.js scene to it automatically:
//   - the model reads video  → Scene → Model: the blockout streams in, the model's output is the view
//   - the model only outputs → Model → Scene: its video plays on a screen inside the 3D world
// A command panel is generated from the model's own schema, so models the lab has never seen work too.
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type * as THREE from "three";
import {
  PRESETS, ReactorThreeSession, bindKeys, modeOf, modelTexture, startModel, streamScene, tokenFrom,
  type CommandInfo, type ModelInfo, type ParamInfo, type SceneStream,
} from "reactor-three";
import { resetGame, setFrozen } from "@/lib/game";
import { styleById } from "@/lib/styles";

const BlockoutScene = dynamic(() => import("./BlockoutScene"), { ssr: false });

const ANIME = styleById("anime");
const LINGBOT_PROMPT =
  "A hand-painted anime village on a bright summer afternoon: cream cottages with terracotta and blue roofs, a sunlit cobblestone lane leading to a white stone tower, lush rounded trees, wildflower meadows and big white cumulus clouds. Third-person view, the small orange figure locked at the exact centre of the frame at constant size and distance. Neither the figure nor the camera moves on its own; arrow-key look-input is the only source of camera motion, arcing the camera around the stationary, centred figure only while held. The figure stands still on the cobblestones while a light breeze stirs the grass and flowers.";

const DEFAULTS: Record<string, { prompt: string; image: boolean }> = {
  "reactor/eden-live": { prompt: ANIME.prompt, image: true },
  "reactor/sana-streaming": { prompt: ANIME.forge, image: false },
  "reactor/lingbot-world-2": { prompt: LINGBOT_PROMPT, image: true },
  "reactor/helios": {
    prompt: "A slow cinematic flight over a hand-painted anime village on a summer afternoon: cream cottages with terracotta roofs, a cobblestone lane, a white stone tower, lush trees and drifting white clouds. Soft cel shading and painterly gouache textures.",
    image: true,
  },
};
const MODELS = Object.keys(PRESETS);

type Phase = "idle" | "connecting" | "connected" | "starting" | "live" | "error";

function ParamField({ p, value, onChange }: { p: ParamInfo; value: unknown; onChange: (v: unknown) => void }) {
  if (p.type === "enum")
    return (
      <select value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {p.options!.map((o) => <option key={String(o)} value={String(o)}>{String(o)}</option>)}
      </select>
    );
  if (p.type === "boolean") return <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />;
  if (p.type === "number" || p.type === "integer")
    return <input type="number" value={value === undefined ? "" : String(value)} min={p.min} max={p.max} step={p.type === "integer" ? 1 : "any"} onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))} placeholder={p.default !== undefined ? String(p.default) : ""} />;
  if (p.type === "file") return <span className="hint">uses the scene snapshot</span>;
  return <input type="text" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} placeholder={p.default !== undefined ? String(p.default) : ""} />;
}

function CommandRow({ c, session, snapshot }: { c: CommandInfo; session: ReactorThreeSession | null; snapshot: () => Promise<Blob> }) {
  const [vals, setVals] = useState<Record<string, unknown>>({});
  const [note, setNote] = useState("");
  const send = async () => {
    if (!session) return;
    try {
      const data: Record<string, unknown> = {};
      for (const p of c.params) {
        if (p.type === "file") data[p.name] = await session.upload(await snapshot(), "snapshot.png");
        else if (vals[p.name] !== undefined && vals[p.name] !== "") data[p.name] = vals[p.name];
      }
      await session.command(c.name, data);
      setNote("✓ sent");
    } catch (e) {
      setNote(e instanceof Error ? e.message.replace(/^.*refused /, "refused: ") : String(e));
    }
    setTimeout(() => setNote(""), 3000);
  };
  return (
    <div className="cmd">
      <div className="cmd-head">
        <code>{c.name}</code>
        <button className="chip" onClick={send} disabled={!session}>Send</button>
      </div>
      {c.params.map((p) => (
        <label key={p.name} className="param">
          <span>{p.name}{p.required ? " *" : ""}</span>
          <ParamField p={p} value={vals[p.name]} onChange={(v) => setVals((s) => ({ ...s, [p.name]: v }))} />
        </label>
      ))}
      {note && <div className="cmd-note">{note}</div>}
    </div>
  );
}

export default function ModelLab() {
  const [model, setModel] = useState(MODELS[0]);
  const [custom, setCustom] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState("Pick any Reactor model. The lab reads what it declares and wires the scene to it.");
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const [prompt, setPrompt] = useState(DEFAULTS[MODELS[0]].prompt);
  const [screen, setScreen] = useState<THREE.Texture | null>(null);
  const [flat, setFlat] = useState(false);
  const [scale, setScale] = useState(1);

  const session = useRef<ReactorThreeSession | null>(null);
  const scene = useRef<SceneStream | null>(null);
  const gameCanvas = useRef<HTMLCanvasElement | null>(null);
  const outVideo = useRef<HTMLVideoElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const cleanup = useRef<(() => void)[]>([]);
  const lastTrack = useRef<MediaStreamTrack | null>(null);
  const messages = useRef<string[]>([]);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const target = custom.trim() || model;

  useEffect(() => {
    const el = slot.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 1280));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (DEFAULTS[target]) setPrompt(DEFAULTS[target].prompt);
  }, [target]);

  const onCanvas = useCallback((c: HTMLCanvasElement) => {
    gameCanvas.current = c;
    if (!scene.current) scene.current = streamScene(c, { fps: 24 });
  }, []);

  const snapshot = useCallback(() => scene.current!.snapshot(), []);

  const disconnect = useCallback(async () => {
    for (const fn of cleanup.current.splice(0)) fn();
    const s = session.current;
    session.current = null;
    setScreen(null);
    setFlat(false);
    setInfo(null);
    if (outVideo.current) outVideo.current.srcObject = null;
    await s?.disconnect();
    resetGame({ frozen: false, autopilot: false });
    setPhase("idle");
  }, []);

  const connect = useCallback(async (name: string) => {
    await disconnect();
    setPhase("connecting");
    setMessage(`Connecting to ${name}…`);
    try {
      const s = await ReactorThreeSession.connect({
        model: name,
        token: tokenFrom("/api/token", { method: "POST", body: JSON.stringify({ models: [name] }), headers: { "Content-Type": "application/json" } }),
      });
      session.current = s;
      messages.current = [];
      s.onMessage((m) => messages.current.push(String(m.type)));
      setInfo(s.info);
      setPhase("connected");
      setMessage(`${name} declares ${s.info.inputs.length} input and ${s.info.outputs.length} output track(s) and ${s.info.commands.length} commands. Mode: ${modeOf(s) === "scene-to-model" ? "Scene → Model" : "Model → Scene"}.`);
    } catch (e) {
      setPhase("error");
      setMessage(e instanceof Error ? e.message : String(e));
    }
  }, [disconnect]);

  const start = useCallback(async () => {
    const s = session.current;
    if (!s) return;
    setPhase("starting");
    try {
      const mode = modeOf(s);
      resetGame({ frozen: true, autopilot: false });
      await new Promise((r) => setTimeout(r, 200));
      const wantsImage = DEFAULTS[s.model]?.image ?? s.hasCommand("set_image");
      const image = wantsImage ? await (await fetch("/styles/anime.png")).blob() : undefined;
      setMessage(`Starting ${s.model}…`);
      const sceneTrack = scene.current!.fork();
      lastTrack.current = sceneTrack;
      await startModel(s, { prompt, image, sceneTrack });

      const out = await s.waitForStream();
      // The flat <video> always carries the output (visible only in Scene → Model), which also
      // lets tests measure decoded frames in both modes.
      if (outVideo.current) {
        outVideo.current.srcObject = out;
        void outVideo.current.play().catch(() => {});
      }
      if (mode === "scene-to-model") {
        setFlat(true);
        setTimeout(() => setFrozen(false), 1200);
        setMessage(`${s.model} is rendering your scene. WASD to move.`);
      } else {
        const tex = modelTexture(out);
        cleanup.current.push(() => tex.dispose());
        setScreen(tex.texture);
        const keys = PRESETS[s.model]?.keys;
        if (keys) {
          // The keys now drive the model's world on the screen, so the hero stands still.
          cleanup.current.push(bindKeys(s, keys));
          setMessage(`${s.model} is live on the screen in the village. WASD and arrows drive the world inside it.`);
        } else {
          setFrozen(false);
          setMessage(`${s.model} is live on the screen in the village. Walk up to it with WASD.`);
        }
      }
      setPhase("live");
    } catch (e) {
      setPhase("error");
      setMessage(e instanceof Error ? e.message : String(e));
    }
  }, [prompt]);

  useEffect(() => {
    (window as unknown as Record<string, unknown>).__lab = {
      connect,
      start,
      disconnect,
      setPrompt,
      phase: () => phaseRef.current,
      info: () => session.current?.info,
      command: (n: string, d: Record<string, unknown>) => session.current?.command(n, d),
      debug: () => ({
        track: lastTrack.current && { state: lastTrack.current.readyState, muted: lastTrack.current.muted, ...lastTrack.current.getSettings() },
        messages: messages.current.slice(-12),
      }),
    };
  }, [connect, start, disconnect]);

  const mode = session.current ? modeOf(session.current) : null;

  return (
    <div className="shell">
      <header className="top">
        <div className="brand">
          <span className="mark" style={{ background: "#9b8cff" }} />
          <span className="title">Model Lab</span>
          <span className="sub">reactor-three × any Reactor model</span>
          <nav className="nav">
            <Link href="/">Village demo</Link>
            <Link href="/city">City game</Link>
            <Link href="/lab" className="on">Model Lab</Link>
          </nav>
        </div>
        <div className={`pill pill-${phase === "live" ? "live" : phase === "error" ? "error" : phase === "idle" ? "idle" : "connecting"}`}>
          <span className="dot" />
          {phase.toUpperCase()}
        </div>
      </header>

      <main className="layout">
        <section className="stage-col">
          <div className="stage">
            <video ref={outVideo} className={`world ${flat ? "on" : ""}`} muted autoPlay playsInline />
            <div ref={slot} className={`pip ${flat ? "inset" : "full"}`}>
              <div className="pip-inner" style={{ transform: `scale(${scale})` }}>
                <BlockoutScene onCanvas={onCanvas} screen={screen} />
              </div>
              {flat && info && <span className="pip-label">THREE.JS SCENE → {info.model.split("/")[1].toUpperCase()}</span>}
            </div>
            {mode && phase === "live" && (
              <div className="hud"><div className="hud-style"><strong>{info?.model}</strong><span>{mode === "scene-to-model" ? "Scene → Model" : "Model → Scene"}</span></div></div>
            )}
            {(phase === "connecting" || phase === "starting") && <div className="center-note"><div className="spinner" />{message}</div>}
          </div>
          <p className={`status ${phase === "error" ? "err" : ""}`}>{message}</p>
        </section>

        <aside className="panel">
          <h2>1 · Model</h2>
          <select value={model} onChange={(e) => { setModel(e.target.value); setCustom(""); }}>
            {MODELS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <input type="text" placeholder="…or any owner/name, e.g. reactor/lingbot" value={custom} onChange={(e) => setCustom(e.target.value)} />
          <div className="row">
            <button className="primary" onClick={() => connect(target)} disabled={phase === "connecting" || phase === "starting"}>Connect</button>
            {session.current && <button className="ghost" onClick={disconnect}>Disconnect</button>}
          </div>

          {info && (
            <>
              <h2>2 · What it declares</h2>
              <div className="decl">
                <div><span>reads</span>{info.inputs.length ? info.inputs.map((t) => <code key={t.name}>{t.name}</code>) : <em>nothing</em>}</div>
                <div><span>sends</span>{info.outputs.map((t) => <code key={t.name}>{t.name}</code>)}</div>
              </div>

              <h2>3 · Start</h2>
              <textarea rows={4} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
              <div className="row">
                <button className="primary" onClick={start} disabled={phase !== "connected"}>
                  Start {PRESETS[info.model] ? "(preset)" : "(generic)"}
                </button>
                {PRESETS[info.model]?.restyle && phase === "live" && (
                  <button onClick={() => PRESETS[info.model].restyle!(session.current!, prompt)}>Send prompt live</button>
                )}
              </div>

              <h2>4 · Commands (from the model&apos;s schema)</h2>
              <div className="cmds">
                {info.commands.map((c) => <CommandRow key={c.name} c={c} session={session.current} snapshot={snapshot} />)}
              </div>
            </>
          )}
        </aside>
      </main>
    </div>
  );
}
