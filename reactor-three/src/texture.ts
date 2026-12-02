// Model → Scene: put any model's live video on a Three.js surface.
import * as THREE from "three";

export interface ModelTexture {
  texture: THREE.VideoTexture;
  video: HTMLVideoElement;
  dispose(): void;
}

/** A VideoTexture fed by a model's output stream (e.g. `session.stream("main_video")`). */
export function modelTexture(stream: MediaStream): ModelTexture {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.srcObject = stream;
  void video.play().catch(() => {});
  const texture = new THREE.VideoTexture(video);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return {
    texture,
    video,
    dispose() {
      texture.dispose();
      video.srcObject = null;
    },
  };
}

/** Grab the current frame of a playing video at a given size (cover-fit), as an image blob. */
export function grabFrame(video: HTMLVideoElement, width = 1280, height = 704, type = "image/png"): Promise<Blob> {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const g = c.getContext("2d")!;
  const vw = video.videoWidth || width;
  const vh = video.videoHeight || height;
  const s = Math.max(width / vw, height / vh);
  g.drawImage(video, (width - vw * s) / 2, (height - vh * s) / 2, vw * s, vh * s);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("frame grab failed"))), type, 0.95));
}
