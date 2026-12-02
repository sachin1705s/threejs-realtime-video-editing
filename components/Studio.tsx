"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { EdenLiveStateUpdateMessage } from "@reactor-models/eden-live";
import { EdenSession } from "@/lib/eden";
import { forgeReference } from "@/lib/forge";
import { createFramePump, type FramePump } from "@/lib/framePump";
import {
  addDragYaw, game, pressKey, releaseAll, resetGame, score, setAutopilot, setFrozen, subscribe,
} from "@/lib/game";
import { recordClip, type ClipRecorder } from "@/lib/recorder";
import { STYLES, styleById, type WorldStyle } from "@/lib/styles";
import { ORBS } from "@/lib/world";

const BlockoutScene = dynamic(() => import("./BlockoutScene"), { ssr: false });

type Phase = "idle" | "forging" | "connecting" | "staging" | "live" | "paused" | "error";

const GAME_KEYS = new Set(["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"]);

function useGameSnapshot() {
  return useSyncExternalStore(
    subscribe,
    () => `${score()}|${game.autopilot}|${game.frozen}`,
    () => "0|false|true",
  );
}

export default function Studio() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState("Pick a style and enter the world.");
  const [styleId, setStyleId] = useState(STYLES[0].id);
  const [refs, setRefs] = useState<Record<string, string>>({}); // style id → object URL
  const [eden, setEden] = useState<EdenLiveStateUpdateMessage | null>(null);
  const [morph, setMorph] = useState<number>(-1);
  const [recording, setRecording] = useState(false);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [forgePreview, setForgePreview] = useState<MediaStream | null>(null);
  const snap = useGameSnapshot();
  const [scoreNow, autopilot] = snap.split("|");

  const stageRef = useRef<HTMLDivElement>(null);
  const pipRef = useRef<HTMLDivElement>(null);
  const worldVideo = useRef<HTMLVideoElement>(null);
  const draftVideo = useRef<HTMLVideoElement>(null);
  const forgeVideo = useRef<HTMLVideoElement>(null);
  const gameCanvas = useRef<HTMLCanvasElement | null>(null);
  const pump = useRef<FramePump | null>(null);
  const session = useRef<EdenSession | null>(null);
  const blobs = useRef<Record<string, Blob>>({});
  const recorder = useRef<ClipRecorder | null>(null);
  const busy = useRef(false);
  const [scale, setScale] = useState(1);

  const style = styleById(styleId);
  const live = phase === "live";
  const showWorld = live || phase === "paused" || phase === "staging";

  // Keep the 1280 × 704 game canvas scaled into whichever slot it occupies.
  useEffect(() => {
    const el = pipRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 1280));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (forgeVideo.current) forgeVideo.current.srcObject = forgePreview;
  }, [forgePreview]);

  const onCanvas = useCallback((c: HTMLCanvasElement) => {
    gameCanvas.current = c;
    if (!pump.current) pump.current = createFramePump(24);
    pump.current.use(c);
  }, []);

  // Pre-baked references shipped in /public/styles, if present.
  useEffect(() => {
    STYLES.forEach(async (s) => {
      try {
        const res = await fetch(`/styles/${s.id}.png`, { cache: "force-cache" });
        if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) return;
        const blob = await res.blob();
        blobs.current[s.id] = blob;
        setRefs((r) => ({ ...r, [s.id]: URL.createObjectURL(blob) }));
      } catch {}
    });
  }, []);

  // Keyboard + drag-to-turn.
  useEffect(() => {
    const isTyping = () => {
      const a = document.activeElement;
      return a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement;
    };
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (isTyping() || !GAME_KEYS.has(k)) return;
      e.preventDefault();
      if (game.autopilot) setAutopilot(false);
      pressKey(k, true);
    };
    const up = (e: KeyboardEvent) => pressKey(e.key.toLowerCase(), false);
    const blur = () => releaseAll();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let dragging = false;
    const pd = (e: PointerEvent) => {
      dragging = true;
      el.setPointerCapture(e.pointerId);
    };
    const pm = (e: PointerEvent) => dragging && addDragYaw(-e.movementX);
    const pu = () => (dragging = false);
    el.addEventListener("pointerdown", pd);
    el.addEventListener("pointermove", pm);
    el.addEventListener("pointerup", pu);
    return () => {
      el.removeEventListener("pointerdown", pd);
      el.removeEventListener("pointermove", pm);
      el.removeEventListener("pointerup", pu);
    };
  }, []);

  const getSession = useCallback(async () => {
    if (session.current && session.current.status === "ready") return session.current;
    const s = new EdenSession({
      onMain: (stream) => {
        if (worldVideo.current) {
          worldVideo.current.srcObject = stream;
          void worldVideo.current.play().catch(() => {});
        }
      },
      onDraft: (stream) => {
        if (draftVideo.current) {
          draftVideo.current.srcObject = stream;
          void draftVideo.current.play().catch(() => {});
        }
      },
      onState: setEden,
      onStatus: (st) => {
        if (st === "disconnected" && session.current === s) {
          setPhase((p) => (p === "live" || p === "paused" ? "idle" : p));
        }
      },
      onError: (m) => console.warn("[eden]", m),
    });
    session.current = s;
    setPhase("connecting");
    setMessage("Opening an EdenLive session…");
    await s.connect();
    await s.useClientSource(pump.current!.track);
    return s;
  }, []);

  /** Reference for a style: cached → pre-baked → forged live from the blockout with SANA. */
  const referenceFor = useCallback(async (s: WorldStyle) => {
    if (blobs.current[s.id]) return blobs.current[s.id];
    setPhase("forging");
    setMessage(`Forging the ${s.name} reference from your blockout with SANA-Streaming…`);
    const blob = await forgeReference({
      track: pump.current!.track,
      instruction: s.forge,
      onPreview: setForgePreview,
      onProgress: setMessage,
    });
    setForgePreview(null);
    blobs.current[s.id] = blob;
    setRefs((r) => ({ ...r, [s.id]: URL.createObjectURL(blob) }));
    return blob;
  }, []);

  /** Enter (or switch to) a style: reset to the opening pose, stage, start, play. */
  const enter = useCallback(
    async (id: string, opts: { autopilot?: boolean } = {}) => {
      if (busy.current) return;
      busy.current = true;
      const s = styleById(id);
      setStyleId(id);
      setMorph(-1);
      try {
        // The reference must match the view the world starts from.
        resetGame({ frozen: true, autopilot: opts.autopilot ?? game.autopilot });
        if (session.current?.status === "ready") await session.current.setPaused(true).catch(() => {});
        await new Promise((r) => setTimeout(r, 150));
        const ref = await referenceFor(s);
        const sess = await getSession();
        setPhase("staging");
        setMessage(`Staging ${s.name}…`);
        await sess.stageReference(ref, `${s.id}.png`);
        await sess.setPrompt(s.prompt);
        await sess.start(2026092901);
        setPhase("live");
        setMessage(`${s.name} is live. WASD to move, drag to turn, Shift to sprint.`);
        // Let the world materialise for a beat before moving.
        setTimeout(() => setFrozen(false), 1200);
      } catch (e) {
        console.error(e);
        setPhase("error");
        setMessage(e instanceof Error ? e.message : String(e));
      } finally {
        busy.current = false;
      }
    },
    [getSession, referenceFor],
  );

  const applyMorph = useCallback(
    async (i: number) => {
      const sess = session.current;
      if (!sess || phase !== "live") return;
      const prompt = i < 0 ? style.prompt : style.morphs[i].prompt;
      setMorph(i);
      recorder.current?.setCaption(i < 0 ? style.name : `Live prompt → ${style.morphs[i].label}`);
      await sess.setPrompt(prompt).catch((e) => setMessage(String(e)));
    },
    [phase, style],
  );

  const togglePause = useCallback(async () => {
    const sess = session.current;
    if (!sess) return;
    if (phase === "live") {
      await sess.setPaused(true);
      setFrozen(true);
      setPhase("paused");
      setMessage("Paused.");
    } else if (phase === "paused") {
      await sess.setPaused(false);
      setFrozen(false);
      setPhase("live");
      setMessage(`${style.name} is live.`);
    }
  }, [phase, style]);

  const leave = useCallback(async () => {
    if (recorder.current) await stopRecording();
    await session.current?.disconnect();
    session.current = null;
    resetGame({ frozen: true, autopilot: false });
    setEden(null);
    setPhase("idle");
    setMessage("Session closed. Pick a style to go again.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startRecording = useCallback(() => {
    if (recorder.current || !worldVideo.current) return;
    recorder.current = recordClip({
      world: worldVideo.current,
      // The real blockout canvas (EdenLive's draft_video can arrive already painted).
      draft: () => gameCanvas.current!,
      styleName: () => styleById(styleIdRef.current).name,
      accent: () => styleById(styleIdRef.current).accent,
      score: () => `◆ ${score()} / ${ORBS.length}`,
    });
    recorder.current.setCaption("A Three.js blockout, repainted live");
    setRecording(true);
    setClipUrl(null);
  }, []);

  const stopRecording = useCallback(async () => {
    const r = recorder.current;
    if (!r) return null;
    recorder.current = null;
    const blob = await r.stop();
    const url = URL.createObjectURL(blob);
    setClipUrl(url);
    setRecording(false);
    return url;
  }, []);

  const styleIdRef = useRef(styleId);
  styleIdRef.current = styleId;

  // Automation hooks for scripted demo capture (see scripts/record-demo.mjs).
  useEffect(() => {
    (window as unknown as Record<string, unknown>).__studio = {
      enter,
      morph: applyMorph,
      setAutopilot,
      startRecording,
      stopRecording,
      caption: (t: string) => recorder.current?.setCaption(t),
      leave,
      phase: () => phaseRef.current,
      eden: () => session.current?.state,
      score,
      referenceDataUrl: async (id: string) => {
        const b = blobs.current[id];
        if (!b) return null;
        return await new Promise<string>((res) => {
          const fr = new FileReader();
          fr.onload = () => res(fr.result as string);
          fr.readAsDataURL(b);
        });
      },
      forgeOnly: async (id: string) => {
        await referenceFor(styleById(id));
        setPhase("idle");
      },
    };
  }, [enter, applyMorph, startRecording, stopRecording, leave, referenceFor]);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const downloadRef = (id: string) => {
    const url = refs[id];
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = `${id}.png`;
    a.click();
  };

  return (
    <div className="shell">
      <header className="top">
        <div className="brand">
          <span className="mark" style={{ background: style.accent }} />
          <span className="title">Blockout&nbsp;→&nbsp;World</span>
          <span className="sub">Three.js × EdenLive on Reactor</span>
          <nav className="nav">
            <Link href="/" className="on">Village demo</Link>
            <Link href="/city">City game</Link>
            <Link href="/lab">Model Lab</Link>
          </nav>
        </div>
        <div className={`pill pill-${phase}`}>
          <span className="dot" />
          {phase === "live" ? "LIVE" : phase.toUpperCase()}
          {eden?.seconds ? <span className="pill-meta">{eden.chunks} chunks</span> : null}
        </div>
      </header>

      <main className="layout">
        <section className="stage-col">
          <div ref={stageRef} className="stage" style={{ ["--accent" as string]: style.accent }}>
            <video ref={worldVideo} className={`world ${showWorld ? "on" : ""}`} muted autoPlay playsInline />
            <video ref={draftVideo} className="hidden-video" muted autoPlay playsInline />

            <div ref={pipRef} className={`pip ${showWorld ? "inset" : "full"}`}>
              <div className="pip-inner" style={{ transform: `scale(${scale})` }}>
                <BlockoutScene onCanvas={onCanvas} />
              </div>
              {showWorld && <span className="pip-label">THREE.JS BLOCKOUT</span>}
            </div>

            {phase === "forging" && (
              <div className="forge-overlay">
                <video ref={forgeVideo} muted autoPlay playsInline />
                <div className="forge-caption">SANA-Streaming is repainting your opening frame…</div>
              </div>
            )}

            <div className="hud">
              <div className="hud-score">◆ {scoreNow} / {ORBS.length}</div>
              {showWorld && (
                <div className="hud-style">
                  <strong>{style.name}</strong>
                  <span>{morph >= 0 ? style.morphs[morph].label : style.tagline}</span>
                </div>
              )}
            </div>

            {(phase === "connecting" || phase === "staging") && (
              <div className="center-note"><div className="spinner" />{message}</div>
            )}
            {recording && <div className="rec"><span />REC</div>}
          </div>
          <p className={`status ${phase === "error" ? "err" : ""}`}>{message}</p>
          <div className="keys">
            <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move · drag to turn · <kbd>Shift</kbd> sprint · collect the gold orbs
          </div>
        </section>

        <aside className="panel">
          <h2>1 · Pick a world style</h2>
          <div className="styles">
            {STYLES.map((s) => (
              <button
                key={s.id}
                className={`style-card ${s.id === styleId ? "sel" : ""}`}
                style={{ ["--accent" as string]: s.accent }}
                onClick={() => (live || phase === "paused" ? enter(s.id) : setStyleId(s.id))}
                disabled={busy.current}
              >
                <div className="thumb" style={refs[s.id] ? { backgroundImage: `url(${refs[s.id]})` } : undefined}>
                  {!refs[s.id] && <span>forged on first use</span>}
                </div>
                <div className="meta">
                  <strong>{s.name}</strong>
                  <span>{s.tagline}</span>
                </div>
              </button>
            ))}
          </div>

          <h2>2 · Go</h2>
          <div className="row">
            {!live && phase !== "paused" ? (
              <button className="primary" onClick={() => enter(styleId)} disabled={phase === "forging" || phase === "connecting" || phase === "staging"}>
                Enter {style.name}
              </button>
            ) : (
              <>
                <button onClick={togglePause}>{phase === "paused" ? "Resume" : "Pause"}</button>
                <button onClick={() => enter(styleId)}>Restart</button>
                <button className="ghost" onClick={leave}>End session</button>
              </>
            )}
          </div>
          <label className="toggle">
            <input type="checkbox" checked={autopilot === "true"} onChange={(e) => setAutopilot(e.target.checked)} />
            Autopilot tour
          </label>

          <h2>3 · Morph it live</h2>
          <p className="hint">Sends <code>set_prompt</code>: the world keeps its history and changes over a few seconds.</p>
          <div className="row wrap">
            <button className={morph === -1 ? "chip sel" : "chip"} disabled={!live} onClick={() => applyMorph(-1)}>Original</button>
            {style.morphs.map((m, i) => (
              <button key={m.label} className={morph === i ? "chip sel" : "chip"} disabled={!live} onClick={() => applyMorph(i)}>
                {m.label}
              </button>
            ))}
          </div>

          <h2>4 · Capture a clip</h2>
          <div className="row">
            {!recording ? (
              <button disabled={!live} onClick={startRecording}>● Record</button>
            ) : (
              <button className="danger" onClick={stopRecording}>■ Stop</button>
            )}
            {clipUrl && (
              <a className="button ghost" href={clipUrl} download={`blockout-world-${styleId}.webm`}>Download clip</a>
            )}
            {refs[styleId] && (
              <button className="ghost" onClick={() => downloadRef(styleId)}>Save reference</button>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
