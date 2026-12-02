// Records the demo clip in the page: the generated world full-frame, the live Three.js
// blockout inset, and labels — composited on a 1920 × 1080 canvas and encoded with
// MediaRecorder. What you see is what gets posted.

export interface ClipRecorder {
  stop(): Promise<Blob>;
  setCaption(text: string): void;
}

interface Sources {
  world: HTMLVideoElement;
  /** The draft shown in the inset; EdenLive's `draft_video` keeps it in sync with the world. */
  draft: () => HTMLVideoElement | HTMLCanvasElement;
  styleName: () => string;
  accent: () => string;
  score: () => string;
  /** Small line under the title, e.g. which model is rendering. */
  tagline?: () => string;
}

const W = 1920;
const H = 1080;

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function recordClip(src: Sources, fps = 30): ClipRecorder {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  let caption = "";
  let captionAt = 0;
  let running = true;

  const draw = () => {
    if (!running) return;
    g.fillStyle = "#07080a";
    g.fillRect(0, 0, W, H);

    // Generated world, cover-fit.
    const v = src.world;
    if (v.videoWidth) {
      const s = Math.max(W / v.videoWidth, H / v.videoHeight);
      const dw = v.videoWidth * s;
      const dh = v.videoHeight * s;
      g.drawImage(v, (W - dw) / 2, (H - dh) / 2, dw, dh);
    }

    // Top vignette for legibility.
    const grad = g.createLinearGradient(0, 0, 0, 220);
    grad.addColorStop(0, "rgba(0,0,0,0.55)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, W, 220);

    // Blockout inset, bottom-left.
    const iw = 520;
    const ih = Math.round((iw * 704) / 1280);
    const ix = 48;
    const iy = H - ih - 48;
    g.save();
    g.shadowColor = "rgba(0,0,0,0.6)";
    g.shadowBlur = 30;
    roundRect(g, ix, iy, iw, ih, 18);
    g.fillStyle = "#000";
    g.fill();
    g.restore();
    g.save();
    roundRect(g, ix, iy, iw, ih, 18);
    g.clip();
    g.drawImage(src.draft(), ix, iy, iw, ih);
    g.restore();
    g.lineWidth = 3;
    g.strokeStyle = "rgba(255,255,255,0.85)";
    roundRect(g, ix, iy, iw, ih, 18);
    g.stroke();
    // Inset label
    g.font = "600 22px ui-monospace, SFMono-Regular, Menlo, monospace";
    const label = "THREE.JS BLOCKOUT";
    const lw = g.measureText(label).width + 28;
    roundRect(g, ix + 14, iy + 14, lw, 38, 10);
    g.fillStyle = "rgba(0,0,0,0.7)";
    g.fill();
    g.fillStyle = "#fff";
    g.fillText(label, ix + 28, iy + 41);

    // Title card, top-left, on a dark plate so it reads over any sky.
    const title = src.styleName();
    const tag = src.tagline ? src.tagline() : "LIVE · EDENLIVE ON REACTOR";
    g.font = "700 46px Inter, system-ui, sans-serif";
    const tw = g.measureText(title).width;
    g.font = "600 22px ui-monospace, SFMono-Regular, Menlo, monospace";
    const gw = g.measureText(tag).width;
    roundRect(g, 40, 40, Math.max(tw, gw + 22) + 40, 116, 18);
    g.fillStyle = "rgba(0,0,0,0.55)";
    g.fill();
    g.fillStyle = "#fff";
    g.font = "700 46px Inter, system-ui, sans-serif";
    g.fillText(title, 60, 96);
    g.fillStyle = src.accent();
    g.beginPath();
    g.arc(68, 129, 6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#fff";
    g.font = "600 22px ui-monospace, SFMono-Regular, Menlo, monospace";
    g.fillText(tag, 84, 137);

    // Score, top-right.
    const sc = src.score();
    g.font = "600 28px ui-monospace, SFMono-Regular, Menlo, monospace";
    const sw = g.measureText(sc).width + 36;
    roundRect(g, W - sw - 48, 54, sw, 52, 14);
    g.fillStyle = "rgba(0,0,0,0.55)";
    g.fill();
    g.fillStyle = "#ffd25a";
    g.fillText(sc, W - sw - 30, 90);

    // Caption, bottom-right, fades in.
    if (caption) {
      const a = Math.min(1, (performance.now() - captionAt) / 400);
      g.globalAlpha = a;
      g.font = "700 40px Inter, system-ui, sans-serif";
      const cw = g.measureText(caption).width + 56;
      roundRect(g, W - cw - 48, H - 48 - 76, cw, 76, 18);
      g.fillStyle = "rgba(0,0,0,0.65)";
      g.fill();
      g.fillStyle = "#fff";
      g.fillText(caption, W - cw - 20, H - 48 - 24);
      g.globalAlpha = 1;
    }

    requestAnimationFrame(draw);
  };
  draw();

  const stream = canvas.captureStream(fps);
  const mime = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((m) =>
    MediaRecorder.isTypeSupported(m),
  );
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 12_000_000 });
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  rec.start(1000);

  return {
    setCaption(text) {
      caption = text;
      captionAt = performance.now();
    },
    stop() {
      return new Promise((resolve) => {
        rec.onstop = () => {
          running = false;
          resolve(new Blob(parts, { type: "video/webm" }));
        };
        rec.stop();
      });
    },
  };
}
