// A plain Three.js scene streamed into a Reactor model, with the model's video shown beside it.
import * as THREE from "three";
import { PRESETS, ReactorThreeSession, restyleImage, startModel, streamScene, tokenFrom } from "threejs-realtime-video-editing";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = (text: string) => ($("status").textContent = text);

// 1. Any Three.js scene. The renderer needs preserveDrawingBuffer so its canvas can be copied.
const renderer = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>("scene"), preserveDrawingBuffer: true });
renderer.setSize(1280, 704, false);
const scene = new THREE.Scene();
scene.background = new THREE.Color("#8fc7ff");
scene.add(new THREE.HemisphereLight("#ffffff", "#5a7a4a", 2.5));
const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshLambertMaterial({ color: "#6fae5a" }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
for (let i = 0; i < 8; i++) {
  const house = new THREE.Mesh(new THREE.BoxGeometry(3, 2 + (i % 3), 3), new THREE.MeshLambertMaterial({ color: "#e8dcc0" }));
  const a = (i / 8) * Math.PI * 2;
  house.position.set(Math.cos(a) * 12, house.geometry.parameters.height / 2, Math.sin(a) * 12);
  scene.add(house);
}
const camera = new THREE.PerspectiveCamera(55, 1280 / 704, 0.1, 200);
renderer.setAnimationLoop((ms) => {
  const t = ms / 8000;
  camera.position.set(Math.cos(t) * 26, 7, Math.sin(t) * 26);
  camera.lookAt(0, 2, 0);
  renderer.render(scene, camera);
});

// 2. The scene as a steady 24 fps video track.
const stream = streamScene(renderer, { fps: 24 });
const token = tokenFrom("/api/token");
let session: ReactorThreeSession | null = null;

$("start").onclick = async () => {
  const model = $<HTMLSelectElement>("model").value;
  const prompt = $<HTMLInputElement>("prompt").value;
  $<HTMLButtonElement>("start").disabled = true;
  try {
    // EdenLive, Vidu and X2 want a reference image: restyle the current frame with SANA.
    let image: Blob | undefined;
    if (PRESETS[model]?.needs.includes("image")) {
      status("Making a reference image with SANA-Streaming…");
      image = await restyleImage({ image: await stream.snapshot(), instruction: prompt, token });
    }

    // 3. Connect. The model reports its tracks and commands in session.info.
    status(`Connecting to ${model}…`);
    session = await ReactorThreeSession.connect({ model, token });
    console.log(session.info);

    // 4. Publish the scene, send the model's start-up commands, show what comes back.
    await startModel(session, { prompt, image, sceneTrack: stream.fork() });
    $<HTMLVideoElement>("out").srcObject = await session.waitForStream();
    status(`${model} is rendering the scene.`);
    $<HTMLButtonElement>("stop").disabled = false;
  } catch (e) {
    status(e instanceof Error ? e.message : String(e));
    await session?.disconnect();
    session = null;
    $<HTMLButtonElement>("start").disabled = false;
  }
};

$("stop").onclick = async () => {
  await session?.disconnect();
  session = null;
  $<HTMLVideoElement>("out").srcObject = null;
  status("Session closed.");
  $<HTMLButtonElement>("start").disabled = false;
  $<HTMLButtonElement>("stop").disabled = true;
};
