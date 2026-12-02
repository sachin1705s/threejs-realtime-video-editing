"use client";

// The blockout city. Flat colours + clear silhouettes; windows are a tiled grey texture so
// the renderer reads "building" at a glance. Rendered at exactly 1280 × 704 (EdenLive/SANA size).
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { city, step } from "@/lib/city/game";
import {
  BLOCK_CENTERS, BUILDINGS, CARS, CELL, COLORS, EXTENT, LAMPS, LANDMARK, PARKS, PLAZA, ROAD, ROADS,
  STOPS, TREES, WALK,
} from "@/lib/city/world";

function windowTexture() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = "#5d6b7a";
  g.fillRect(14, 16, 36, 30);
  g.fillStyle = "#e9e9e9";
  g.fillRect(0, 56, 64, 8);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function dashTexture() {
  const c = document.createElement("canvas");
  c.width = 8;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = COLORS.line;
  g.fillRect(0, 0, 8, 36);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function Ground() {
  const dash = useMemo(dashTexture, []);
  const len = EXTENT * 2 + ROAD;
  useMemo(() => dash.repeat.set(1, len / 6), [dash, len]);
  const pad = CELL - ROAD;
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.01, 0]} receiveShadow>
        <planeGeometry args={[600, 600]} />
        <meshStandardMaterial color={COLORS.ground} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[len, len]} />
        <meshStandardMaterial color={COLORS.asphalt} />
      </mesh>
      {/* avenue leading to the landmark */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.005, -EXTENT - 12]} receiveShadow>
        <planeGeometry args={[ROAD, 24]} />
        <meshStandardMaterial color={COLORS.asphalt} />
      </mesh>
      {ROADS.map((r) => (
        <group key={r}>
          <mesh rotation-x={-Math.PI / 2} position={[r, 0.02, 0]}>
            <planeGeometry args={[0.25, len]} />
            <meshStandardMaterial map={dash} transparent />
          </mesh>
          <mesh rotation-x={-Math.PI / 2} rotation-z={Math.PI / 2} position={[0, 0.02, r]}>
            <planeGeometry args={[0.25, len]} />
            <meshStandardMaterial map={dash} transparent />
          </mesh>
        </group>
      ))}
      {BLOCK_CENTERS.flatMap((bx) =>
        BLOCK_CENTERS.map((bz) => {
          const key = `${bx},${bz}`;
          const park = PARKS.has(key);
          const plaza = bx === PLAZA[0] && bz === PLAZA[1];
          return (
            <group key={key} position={[bx, 0, bz]}>
              <mesh position={[0, 0.12, 0]} receiveShadow>
                <boxGeometry args={[pad, 0.24, pad]} />
                <meshStandardMaterial color={COLORS.sidewalk} />
              </mesh>
              {park && (
                <mesh rotation-x={-Math.PI / 2} position={[0, 0.25, 0]} receiveShadow>
                  <planeGeometry args={[pad - WALK * 2, pad - WALK * 2]} />
                  <meshStandardMaterial color={COLORS.park} />
                </mesh>
              )}
              {plaza && (
                <group>
                  <mesh position={[0, 0.5, 0]} castShadow>
                    <cylinderGeometry args={[5, 5.4, 0.8, 24]} />
                    <meshStandardMaterial color="#c9c4b8" />
                  </mesh>
                  <mesh position={[0, 0.92, 0]} rotation-x={-Math.PI / 2}>
                    <circleGeometry args={[4.5, 24]} />
                    <meshStandardMaterial color={COLORS.water} />
                  </mesh>
                  <mesh position={[0, 2.2, 0]} castShadow>
                    <cylinderGeometry args={[0.6, 0.9, 2.6, 12]} />
                    <meshStandardMaterial color="#c9c4b8" />
                  </mesh>
                </group>
              )}
            </group>
          );
        }),
      )}
    </group>
  );
}

function Buildings() {
  const tex = useMemo(windowTexture, []);
  const items = useMemo(
    () =>
      BUILDINGS.map((b) => {
        const [w, h, d] = b.size;
        const geo = new THREE.BoxGeometry(w, h, d);
        // Scale UVs per face so windows tile at a fixed real-world size (≈4 m × 3.2 m).
        const uv = geo.attributes.uv as THREE.BufferAttribute;
        for (let f = 0; f < 6; f++) {
          const horiz = f === 0 || f === 1 ? d : w;
          const vert = f === 2 || f === 3 ? d : h;
          const sx = f === 2 || f === 3 ? 0.0001 : horiz / 4;
          const sy = f === 2 || f === 3 ? 0.0001 : vert / 3.2;
          for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
        }
        uv.needsUpdate = true;
        return { b, geo };
      }),
    [],
  );
  return (
    <group>
      {items.map(({ b, geo }, i) => (
        <group key={i} position={[b.pos[0], 0, b.pos[1]]}>
          <mesh geometry={geo} position={[0, b.size[1] / 2 + 0.24, 0]} castShadow receiveShadow>
            <meshStandardMaterial color={b.color} map={tex} />
          </mesh>
          <mesh position={[0, b.size[1] + 0.45, 0]} castShadow>
            <boxGeometry args={[b.size[0] * 0.92, 0.5, b.size[2] * 0.92]} />
            <meshStandardMaterial color={b.roof} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Landmark() {
  const tex = useMemo(windowTexture, []);
  const { pos, w, d, h } = LANDMARK;
  return (
    <group position={[pos[0], 0, pos[1]]}>
      <mesh position={[0, h * 0.3, 0]} castShadow>
        <boxGeometry args={[w, h * 0.6, d]} />
        <meshStandardMaterial color={COLORS.landmark} map={tex} />
      </mesh>
      <mesh position={[0, h * 0.6 + h * 0.15, 0]} castShadow>
        <boxGeometry args={[w * 0.72, h * 0.3, d * 0.72]} />
        <meshStandardMaterial color={COLORS.landmark} map={tex} />
      </mesh>
      <mesh position={[0, h * 0.9 + h * 0.06, 0]} castShadow>
        <boxGeometry args={[w * 0.45, h * 0.12, d * 0.45]} />
        <meshStandardMaterial color={COLORS.landmarkCrown} />
      </mesh>
      <mesh position={[0, h * 1.02 + 6, 0]}>
        <coneGeometry args={[1, 14, 8]} />
        <meshStandardMaterial color={COLORS.landmarkCrown} />
      </mesh>
    </group>
  );
}

function Instanced({ points, children, y = 0, scale = 1 }: { points: [number, number][]; children: React.ReactNode; y?: number; scale?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    points.forEach((p, i) => {
      m.compose(new THREE.Vector3(p[0], y, p[1]), new THREE.Quaternion(), new THREE.Vector3(scale, scale, scale));
      ref.current!.setMatrixAt(i, m);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
  }, [points, y, scale]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, points.length]} castShadow>
      {children}
    </instancedMesh>
  );
}

function Props() {
  return (
    <group>
      <Instanced points={LAMPS} y={2.3}>
        <cylinderGeometry args={[0.08, 0.11, 4.2, 6]} />
        <meshStandardMaterial color={COLORS.lampPost} />
      </Instanced>
      <Instanced points={LAMPS} y={4.5}>
        <sphereGeometry args={[0.32, 10, 8]} />
        <meshStandardMaterial color={COLORS.lampGlow} emissive={COLORS.lampGlow} emissiveIntensity={0.8} />
      </Instanced>
      <Instanced points={TREES} y={1.2}>
        <cylinderGeometry args={[0.2, 0.28, 2, 6]} />
        <meshStandardMaterial color={COLORS.trunk} />
      </Instanced>
      <Instanced points={TREES} y={3.3}>
        <icosahedronGeometry args={[1.7, 0]} />
        <meshStandardMaterial color={COLORS.canopy} flatShading />
      </Instanced>
    </group>
  );
}

function Skyline() {
  const boxes = useMemo(() => {
    const out: { p: [number, number]; s: [number, number, number] }[] = [];
    let seed = 3;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2;
      const dist = 175 + r() * 60;
      out.push({ p: [Math.sin(a) * dist, Math.cos(a) * dist], s: [12 + r() * 16, 20 + r() * 70, 12 + r() * 16] });
    }
    return out;
  }, []);
  return (
    <group>
      {boxes.map((b, i) => (
        <mesh key={i} position={[b.p[0], b.s[1] / 2, b.p[1]]}>
          <boxGeometry args={b.s} />
          <meshStandardMaterial color="#8d9aab" />
        </mesh>
      ))}
    </group>
  );
}

function Cars() {
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    refs.current.forEach((g, i) => {
      if (!g) return;
      const p = city.carPos[i];
      g.position.set(p[0], 0, p[1]);
      g.rotation.y = city.carYaw[i];
    });
  });
  return (
    <group>
      {CARS.map((c, i) => {
        const len = c.kind === "bus" ? 9 : 4.2;
        const hgt = c.kind === "bus" ? 2.8 : 1.0;
        return (
          <group key={i} ref={(g) => { refs.current[i] = g; }}>
            <mesh position={[0, 0.35 + hgt / 2, 0]} castShadow>
              <boxGeometry args={[1.9, hgt, len]} />
              <meshStandardMaterial color={c.color} />
            </mesh>
            {c.kind !== "bus" && (
              <mesh position={[0, 0.35 + hgt + 0.35, -0.3]} castShadow>
                <boxGeometry args={[1.6, 0.7, 2.1]} />
                <meshStandardMaterial color="#2a3340" />
              </mesh>
            )}
            {c.kind === "bus" && (
              <mesh position={[0, 0.35 + hgt * 0.65, 0]}>
                <boxGeometry args={[1.95, 0.7, len * 0.9]} />
                <meshStandardMaterial color="#2a3340" />
              </mesh>
            )}
            {[-1, 1].map((sx) =>
              [-1, 1].map((sz) => (
                <mesh key={`${sx}${sz}`} position={[sx * 0.95, 0.35, sz * len * 0.32]} rotation-z={Math.PI / 2}>
                  <cylinderGeometry args={[0.35, 0.35, 0.3, 10]} />
                  <meshStandardMaterial color="#141414" />
                </mesh>
              )),
            )}
          </group>
        );
      })}
    </group>
  );
}

function Beacon() {
  const ref = useRef<THREE.Group>(null);
  const icon = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const s = STOPS[city.stop % STOPS.length];
    if (ref.current) ref.current.position.set(s.side[0], 0, s.side[1]);
    if (icon.current) {
      icon.current.position.y = 3 + Math.sin(city.time * 3) * 0.3;
      icon.current.rotation.y = city.time * 1.8;
    }
  });
  return (
    <group ref={ref}>
      <mesh position={[0, 9, 0]}>
        <cylinderGeometry args={[1.1, 1.1, 18, 20, 1, true]} />
        <meshStandardMaterial color={COLORS.beacon} emissive={COLORS.beacon} emissiveIntensity={0.7} transparent opacity={0.35} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.3, 0]}>
        <ringGeometry args={[1.6, 2.2, 32]} />
        <meshStandardMaterial color={COLORS.beacon} emissive={COLORS.beacon} emissiveIntensity={0.8} />
      </mesh>
      <mesh ref={icon} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={COLORS.parcel} />
      </mesh>
    </group>
  );
}

const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();

function Hero() {
  const body = useRef<THREE.Group>(null);
  const { camera } = useThree();
  const snapped = useRef(false);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    step(dt);
    const g = body.current;
    if (!g) return;
    const bob = city.moving ? Math.abs(Math.sin(city.time * 10)) * 0.14 : 0;
    g.position.set(city.x, 0.24 + bob, city.z);
    g.rotation.y = city.yaw;
    g.rotation.x = city.moving ? 0.08 : 0;
    const back = 7.2;
    const want = new THREE.Vector3(city.x - Math.sin(city.yaw) * back, 3.6, city.z - Math.cos(city.yaw) * back);
    const look = new THREE.Vector3(city.x + Math.sin(city.yaw) * 5, 1.6, city.z + Math.cos(city.yaw) * 5);
    if (!snapped.current || city.frozen) {
      camPos.copy(want);
      camLook.copy(look);
      snapped.current = true;
    } else {
      const k = 1 - Math.exp(-dt * 5);
      camPos.lerp(want, k);
      camLook.lerp(look, k);
    }
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  });
  return (
    <group ref={body}>
      <mesh position={[0, 1.05, 0]} castShadow>
        <capsuleGeometry args={[0.42, 1.1, 6, 14]} />
        <meshStandardMaterial color={COLORS.player} />
      </mesh>
      {/* the parcel being carried */}
      <mesh position={[0, 1.3, -0.5]} castShadow>
        <boxGeometry args={[0.7, 0.6, 0.45]} />
        <meshStandardMaterial color={COLORS.parcel} />
      </mesh>
    </group>
  );
}

function Lights() {
  const sun = useRef<THREE.DirectionalLight>(null);
  useFrame(() => {
    if (!sun.current) return;
    sun.current.position.set(city.x + 30, 60, city.z + 20);
    sun.current.target.position.set(city.x, 0, city.z);
    sun.current.target.updateMatrixWorld();
  });
  return (
    <>
      <hemisphereLight args={["#eaf4ff", "#59606b", 0.95]} />
      <directionalLight
        ref={sun}
        intensity={1.8}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-60}
        shadow-camera-right={60}
        shadow-camera-top={60}
        shadow-camera-bottom={-60}
        shadow-camera-far={200}
        shadow-bias={-0.0005}
      />
    </>
  );
}

function Exposer({ onCanvas }: { onCanvas: (c: HTMLCanvasElement) => void }) {
  const { gl } = useThree();
  useEffect(() => onCanvas(gl.domElement), [gl, onCanvas]);
  return null;
}

export default function CityScene({ onCanvas, paused = false }: { onCanvas: (c: HTMLCanvasElement) => void; paused?: boolean }) {
  const fog = useMemo(() => new THREE.Fog(COLORS.sky, 70, 240), []);
  return (
    <Canvas
      shadows
      dpr={1}
      frameloop={paused ? "never" : "always"}
      resize={{ offsetSize: true }}
      gl={{ preserveDrawingBuffer: true, antialias: true }}
      camera={{ fov: 65, near: 0.1, far: 500 }}
      style={{ width: 1280, height: 704 }}
      onCreated={({ scene }) => {
        scene.background = new THREE.Color(COLORS.sky);
        scene.fog = fog;
      }}
    >
      <Exposer onCanvas={onCanvas} />
      <Lights />
      <Ground />
      <Buildings />
      <Landmark />
      <Props />
      <Skyline />
      <Cars />
      <Beacon />
      <Hero />
    </Canvas>
  );
}
