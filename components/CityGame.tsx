"use client";

// Courier — the game version. A blockout city you actually play, rendered live by either
// EdenLive (world model + reference image) or SANA-Streaming (live video restyle filter).
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { EdenSession } from "@/lib/eden";
import { forgeReference } from "@/lib/forge";
import { createFramePump, type FramePump } from "@/lib/framePump";
import { recordClip, type ClipRecorder } from "@/lib/recorder";
import { SanaLive } from "@/lib/sanaLive";
import {
  addDragYaw, city, hudSnapshot, pressKey, releaseAll, resetCity, setAutopilot, setFrozen, subscribe,
  targetBearing, targetDistance,
} from "@/lib/city/game";
import { CITY_STYLES, cityStyleById, type CityStyle } from "@/lib/city/styles";
import { STOPS } from "@/lib/city/world";

const CityScene = dynamic(() => import("./CityScene"), { ssr: false });

type Renderer = "eden" | "sana";
type Phase = "idle" | "forging" | "connecting" | "staging" | "live" | "paused" | "error";
const GAME_KEYS = new Set(["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"]);
const RENDERER_LABEL: Record<Renderer, string> = { eden: "EdenLive world model", sana: "SANA live filter" };

export default function CityGame() {
  const [renderer, setRenderer] = useState<Renderer>("eden");
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState("Pick a look, pick a renderer, start your shift.");
  const [styleId, setStyleId] = useState(CITY_STYLES[0].id);
  const [refs, setRefs] = useState<Record<string, string>>({});
  const [morph, setMorph] = useState(-1);
  const [recording, setRecording] = useState(false);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [chunks, setChunks] = useState(0);
  const snap = useSyncExternalStore(subscribe, hudSnapshot, () => "0|90|0|false|false|true|false");
  const [delivered, timeLeft, stopIdx, over, autopilot, , toast] = snap.split("|");

  const stageRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const worldVideo = useRef<HTMLVideoElement>(null);
  const draftVideo = useRef<HTMLVideoElement>(null);
  const forgeVideo = useRef<HTMLVideoElement>(null);
  const compass = useRef<HTMLDivElement>(null);
  const distLabel = useRef<HTMLSpanElement>(null);
  const gameCanvas = useRef<HTMLCanvasElement | null>(null);
  const pump = useRef<FramePump | null>(null);
  const eden = useRef<EdenSession | null>(null);
  const sana = useRef<SanaLive | null>(null);
  const blobs = useRef<Record<string, Blob>>({});
  const recorder = useRef<ClipRecorder | null>(null);
  const busy = useRef(false);
  const forgePasses = useRef(3);
  const [scale, setScale] = useState(1);
  const [forgeStream, setForgeStream] = useState<MediaStream | null>(null);
  const [renderPaused, setRenderPaused] = useState(false);

  const style = cityStyleById(styleId);
  const live = phase === "live";
  const showWorld = live || phase === "paused" || phase === "staging";
  const styleRef = useRef(styleId);
  styleRef.current = styleId;
  const rendererRef = useRef(renderer);
  rendererRef.current = renderer;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  useEffect(() => {
    const el = slotRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 1280));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (forgeVideo.current) forgeVideo.current.srcObject = forgeStream;
  }, [forgeStream]);

  // Compass + distance update every frame without re-rendering React.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      if (compass.current) compass.current.style.transform = `rotate(${-targetBearing()}rad)`;
      if (distLabel.current) distLabel.current.textContent = `${Math.round(targetDistance())} m`;
      setChunks(eden.current?.state?.chunks ?? sana.current?.chunks ?? 0);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const onCanvas = useCallback((c: HTMLCanvasElement) => {
    gameCanvas.current = c;
    if (!pump.current) pump.current = createFramePump(24);
    pump.current.use(c);
  }, []);

  useEffect(() => {
    CITY_STYLES.forEach(async (s) => {
      try {
        const res = await fetch(`/city-styles/${s.id}.png`, { cache: "force-cache" });
        if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) return;
        const blob = await res.blob();
        blobs.current[s.id] = blob;
        setRefs((r) => ({ ...r, [s.id]: URL.createObjectURL(blob) }));
      } catch {}
    });
  }, []);

  useEffect(() => {
    const typing = () => document.activeElement instanceof HTMLInputElement;
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (typing() || !GAME_KEYS.has(k)) return;
      e.preventDefault();
      if (city.autopilot) setAutopilot(false);
      pressKey(k, true);
    };
    const up = (e: KeyboardEvent) => pressKey(e.key.toLowerCase(), false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", releaseAll);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", releaseAll);
    };
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let drag = false;
    const pd = (e: PointerEvent) => {
      drag = true;
      el.setPointerCapture(e.pointerId);
    };
    const pm = (e: PointerEvent) => drag && addDragYaw(-e.movementX);
    const pu = () => (drag = false);
    el.addEventListener("pointerdown", pd);
    el.addEventListener("pointermove", pm);
    el.addEventListener("pointerup", pu);
    return () => {
      el.removeEventListener("pointerdown", pd);
      el.removeEventListener("pointermove", pm);
      el.removeEventListener("pointerup", pu);
    };
  }, []);

  const showMain = (stream: MediaStream) => {
    if (!worldVideo.current) return;
    worldVideo.current.srcObject = stream;
    void worldVideo.current.play().catch(() => {});
  };

  const closeAll = useCallback(async () => {
    const e = eden.current;
    const s = sana.current;
    eden.current = null;
    sana.current = null;
    await Promise.all([e?.disconnect(), s?.disconnect()]);
  }, []);

  const referenceFor = useCallback(async (s: CityStyle, settleChunks = 3, force = false) => {
    if (blobs.current[s.id] && !force) return blobs.current[s.id];
    setPhase("forging");
    setMessage(`Forging the ${s.name} reference from the opening frame with SANA-Streaming…`);
    let still = await pump.current!.snapshot();
    setRenderPaused(true);
    // SANA is a faithful editor: one pass over a realistic-looking blockout only nudges it.
    // Feeding each result back in compounds the edit, so the city gets a few passes.
    const passes = forgePasses.current;
    for (let i = 0; i < passes; i++) {
      still = await forgeReference({
        track: pump.current!.track,
        still,
        instruction: s.forge,
        settleChunks,
        onPreview: setForgeStream,
        onProgress: (m) => setMessage(passes > 1 ? `Pass ${i + 1}/${passes}: ${m}` : m),
      });
    }
    const blob = still;
    setForgeStream(null);
    setRenderPaused(false);
    blobs.current[s.id] = blob;
    setRefs((r) => ({ ...r, [s.id]: URL.createObjectURL(blob) }));
    return blob;
  }, []);

  /** Start a shift with the chosen look and renderer. */
  const start = useCallback(
    async (id: string, opts: { autopilot?: boolean; renderer?: Renderer } = {}) => {
      if (busy.current) return;
      busy.current = true;
      const s = cityStyleById(id);
      const mode = opts.renderer ?? rendererRef.current;
      setStyleId(id);
      setRenderer(mode);
      setMorph(-1);
      try {
        resetCity({ frozen: true, autopilot: opts.autopilot ?? city.autopilot });
        await new Promise((r) => setTimeout(r, 150));

        if (mode === "eden") {
          if (sana.current) {
            await sana.current.disconnect();
            sana.current = null;
          }
          const ref = await referenceFor(s);
          if (!eden.current || eden.current.status !== "ready") {
            setPhase("connecting");
            setMessage("Opening an EdenLive session…");
            const sess = new EdenSession({
              onMain: showMain,
              onDraft: (st) => {
                if (draftVideo.current) {
                  draftVideo.current.srcObject = st;
                  void draftVideo.current.play().catch(() => {});
                }
              },
              onError: (m) => console.warn("[eden]", m),
            });
            eden.current = sess;
            await sess.connect();
            await sess.useClientSource(pump.current!.track);
          }
          setPhase("staging");
          setMessage(`Staging ${s.name}…`);
          await eden.current.stageReference(ref, `${s.id}.png`);
          await eden.current.setPrompt(s.prompt);
          await eden.current.start(2026092901);
        } else {
          if (eden.current) {
            await eden.current.disconnect();
            eden.current = null;
          }
          if (!sana.current || sana.current.status !== "ready") {
            setPhase("connecting");
            setMessage("Opening a SANA-Streaming session…");
            const sess = new SanaLive({ onMain: showMain, onError: (m) => console.warn("[sana]", m) });
            sana.current = sess;
            await sess.connect();
          }
          setPhase("staging");
          setMessage(`Streaming the city into SANA as ${s.name}…`);
          await sana.current.run(pump.current!.track, s.filter);
        }

        setPhase("live");
        setMessage(`${s.name} via ${RENDERER_LABEL[mode]}. Deliver the parcels: follow the green beacon.`);
        setTimeout(() => setFrozen(false), mode === "eden" ? 1200 : 1800);
      } catch (e) {
        console.error(e);
        setPhase("error");
        setMessage(e instanceof Error ? e.message : String(e));
      } finally {
        busy.current = false;
      }
    },
    [referenceFor],
  );

  const applyMorph = useCallback(
    async (i: number) => {
      if (phaseRef.current !== "live") return;
      const s = cityStyleById(styleRef.current);
      setMorph(i);
      recorder.current?.setCaption(i < 0 ? s.name : `Live prompt → ${s.morphs[i].label}`);
      try {
        if (eden.current) await eden.current.setPrompt(i < 0 ? s.prompt : s.morphs[i].prompt);
        else if (sana.current) await sana.current.setPrompt(i < 0 ? s.filter : s.morphs[i].filter);
      } catch (e) {
        setMessage(String(e));
      }
    },
    [],
  );

  const togglePause = useCallback(async () => {
    const pausing = phaseRef.current === "live";
    if (eden.current) await eden.current.setPaused(pausing);
    if (sana.current) await sana.current.pause(pausing);
    setFrozen(pausing);
    setPhase(pausing ? "paused" : "live");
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

  const startRecording = useCallback(() => {
    if (recorder.current || !worldVideo.current) return;
    recorder.current = recordClip({
      world: worldVideo.current,
      draft: () => gameCanvas.current!,
      styleName: () => `Courier · ${cityStyleById(styleRef.current).name}`,
      accent: () => cityStyleById(styleRef.current).accent,
      score: () => `📦 ${city.delivered}   ⏱ ${Math.ceil(city.timeLeft)}s`,
      tagline: () => `LIVE · ${rendererRef.current === "eden" ? "EDENLIVE" : "SANA-STREAMING"} ON REACTOR`,
    });
    recorder.current.setCaption("A Three.js blockout city, rendered live by AI");
    setRecording(true);
    setClipUrl(null);
  }, []);

  const endShift = useCallback(async () => {
    if (recorder.current) await stopRecording();
    await closeAll();
    resetCity({ frozen: true, autopilot: false });
    setPhase("idle");
    setMessage("Shift over. Start again any time.");
  }, [closeAll, stopRecording]);

  // Game over: pause the renderer so it stops billing.
  useEffect(() => {
    if (over === "true" && phaseRef.current === "live") {
      void (async () => {
        if (eden.current) await eden.current.setPaused(true).catch(() => {});
        if (sana.current) await sana.current.pause(true).catch(() => {});
        setPhase("paused");
      })();
    }
  }, [over]);

  useEffect(() => {
    (window as unknown as Record<string, unknown>).__city = {
      start,
      morph: applyMorph,
      setAutopilot,
      startRecording,
      stopRecording,
      caption: (t: string) => recorder.current?.setCaption(t),
      end: endShift,
      phase: () => phaseRef.current,
      state: () => ({ delivered: city.delivered, timeLeft: city.timeLeft, over: city.over, x: city.x, z: city.z, chunks: eden.current?.state?.chunks ?? sana.current?.chunks }),
      forgeOnly: async (id: string, settle = 3, passes = 3) => {
        forgePasses.current = passes;
        resetCity({ frozen: true });
        await new Promise((r) => setTimeout(r, 300));
        await referenceFor(cityStyleById(id), settle, true);
        setPhase("idle");
      },
      referenceDataUrl: async (id: string) => {
        const b = blobs.current[id];
        if (!b) return null;
        return await new Promise<string>((res) => {
          const fr = new FileReader();
          fr.onload = () => res(fr.result as string);
          fr.readAsDataURL(b);
        });
      },
    };
  }, [start, applyMorph, startRecording, stopRecording, endShift, referenceFor]);

  const stop = STOPS[Number(stopIdx) % STOPS.length];
  const secs = Number(timeLeft);

  return (
    <div className="shell">
      <header className="top">
        <div className="brand">
          <span className="mark" style={{ background: style.accent }} />
          <span className="title">Courier</span>
          <span className="sub">Three.js game × {renderer === "eden" ? "EdenLive" : "SANA-Streaming"} on Reactor</span>
          <nav className="nav">
            <Link href="/">Village demo</Link>
            <Link href="/city" className="on">City game</Link>
            <Link href="/lab">Model Lab</Link>
          </nav>
        </div>
        <div className={`pill pill-${phase}`}>
          <span className="dot" />
          {phase === "live" ? "LIVE" : phase.toUpperCase()}
          {chunks ? <span className="pill-meta">{chunks} chunks</span> : null}
        </div>
      </header>

      <main className="layout">
        <section className="stage-col">
          <div ref={stageRef} className="stage" style={{ ["--accent" as string]: style.accent }}>
            <video ref={worldVideo} className={`world ${showWorld ? "on" : ""}`} muted autoPlay playsInline />
            <video ref={draftVideo} className="hidden-video" muted autoPlay playsInline />
            <div ref={slotRef} className={`pip ${showWorld ? "inset" : "full"}`}>
              <div className="pip-inner" style={{ transform: `scale(${scale})` }}>
                <CityScene onCanvas={onCanvas} paused={renderPaused} />
              </div>
              {showWorld && <span className="pip-label">THREE.JS BLOCKOUT</span>}
            </div>

            {phase === "forging" && (
              <div className="forge-overlay">
                <video ref={forgeVideo} muted autoPlay playsInline />
                <div className="forge-caption">SANA-Streaming is repainting the opening frame…</div>
              </div>
            )}

            <div className="hud">
              <div className="hud-score">
                📦 {delivered} · <span className={secs <= 15 ? "hurry" : ""}>⏱ {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}</span>
              </div>
              <div className="hud-target">
                <div className="compass"><div ref={compass} className="needle">▲</div></div>
                <div>
                  <strong>{stop.name}</strong>
                  <span ref={distLabel}>—</span>
                </div>
              </div>
              {showWorld && (
                <div className="hud-style">
                  <strong>{style.name}</strong>
                  <span>{morph >= 0 ? style.morphs[morph].label : RENDERER_LABEL[renderer]}</span>
                </div>
              )}
              {toast === "true" && <div className="toast">Delivered! +15s</div>}
            </div>

            {over === "true" && (
              <div className="center-note">
                <div className="big">Shift over</div>
                <div>You delivered <strong>{delivered}</strong> parcel{delivered === "1" ? "" : "s"}.</div>
                <button className="primary" onClick={() => start(styleId)}>Play again</button>
              </div>
            )}
            {(phase === "connecting" || phase === "staging") && (
              <div className="center-note"><div className="spinner" />{message}</div>
            )}
            {recording && <div className="rec"><span />REC</div>}
          </div>
          <p className={`status ${phase === "error" ? "err" : ""}`}>{message}</p>
          <div className="keys">
            <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> run · drag to turn · <kbd>Shift</kbd> sprint · each delivery adds 15 s · cars stop for you
          </div>
        </section>

        <aside className="panel">
          <h2>1 · Renderer</h2>
          <div className="seg">
            {(["eden", "sana"] as Renderer[]).map((r) => (
              <button key={r} className={renderer === r ? "sel" : ""} disabled={busy.current} onClick={() => (live || phase === "paused" ? start(styleId, { renderer: r }) : setRenderer(r))}>
                <strong>{r === "eden" ? "EdenLive" : "SANA"}</strong>
                <span>{r === "eden" ? "World model + reference" : "Live restyle filter"}</span>
              </button>
            ))}
          </div>

          <h2>2 · City look</h2>
          <div className="styles">
            {CITY_STYLES.map((s) => (
              <button
                key={s.id}
                className={`style-card ${s.id === styleId ? "sel" : ""}`}
                style={{ ["--accent" as string]: s.accent }}
                onClick={() => (live || phase === "paused" ? start(s.id) : setStyleId(s.id))}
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

          <h2>3 · Play</h2>
          <div className="row">
            {!live && phase !== "paused" ? (
              <button className="primary" onClick={() => start(styleId)} disabled={phase === "forging" || phase === "connecting" || phase === "staging"}>
                Start shift
              </button>
            ) : (
              <>
                <button onClick={togglePause} disabled={over === "true"}>{phase === "paused" ? "Resume" : "Pause"}</button>
                <button onClick={() => start(styleId)}>Restart</button>
                <button className="ghost" onClick={endShift}>End</button>
              </>
            )}
          </div>
          <label className="toggle">
            <input type="checkbox" checked={autopilot === "true"} onChange={(e) => setAutopilot(e.target.checked)} />
            Autopilot (plays itself)
          </label>

          <h2>4 · Morph it live</h2>
          <div className="row wrap">
            <button className={morph === -1 ? "chip sel" : "chip"} disabled={!live} onClick={() => applyMorph(-1)}>Original</button>
            {style.morphs.map((m, i) => (
              <button key={m.label} className={morph === i ? "chip sel" : "chip"} disabled={!live} onClick={() => applyMorph(i)}>
                {m.label}
              </button>
            ))}
          </div>

          <h2>5 · Clip</h2>
          <div className="row">
            {!recording ? (
              <button disabled={!live} onClick={startRecording}>● Record</button>
            ) : (
              <button className="danger" onClick={stopRecording}>■ Stop</button>
            )}
            {clipUrl && <a className="button ghost" href={clipUrl} download={`courier-${styleId}-${renderer}.webm`}>Download clip</a>}
          </div>
        </aside>
      </main>
    </div>
  );
}
