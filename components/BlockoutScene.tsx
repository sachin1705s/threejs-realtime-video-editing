"use client";

// The draft world: flat-coloured primitives, a capsule hero and a chase camera.
// It renders into a fixed 1280 × 704 canvas, the exact frame size EdenLive generates,
// so nothing gets cropped between what you see here and what the model sees.
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { game, step } from "@/lib/game";
import {
  BRIDGE, COLORS, HILLS, HOUSES, LAMPS, ORBS, STREAM, TOWER, TREES,
} from "@/lib/world";

export const FRAME_W = 1280;
export const FRAME_H = 704;

function Ground() {
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[220, 220]} />
        <meshStandardMaterial color={COLORS.ground} />
      </mesh>
      {/* high street */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.02, -8]} receiveShadow>
        <planeGeometry args={[4.4, 64]} />
        <meshStandardMaterial color={COLORS.path} />
      </mesh>
      {/* plaza around the tower */}
      <mesh rotation-x={-Math.PI / 2} position={[TOWER.pos[0], 0.025, TOWER.pos[1]]} receiveShadow>
        <circleGeometry args={[12, 48]} />
        <meshStandardMaterial color={COLORS.path} />
      </mesh>
      {/* stream */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.04, STREAM.z]}>
        <planeGeometry args={[STREAM.length, STREAM.width]} />
        <meshStandardMaterial color={COLORS.water} roughness={0.25} metalness={0.1} />
      </mesh>
      {/* bridge */}
      <mesh position={[0, 0.35, BRIDGE.z]} castShadow receiveShadow>
        <boxGeometry args={[BRIDGE.width, 0.4, BRIDGE.length]} />
        <meshStandardMaterial color={COLORS.bridge} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (BRIDGE.width / 2 - 0.15), 0.95, BRIDGE.z]} castShadow>
          <boxGeometry args={[0.25, 0.8, BRIDGE.length]} />
          <meshStandardMaterial color={COLORS.bridge} />
        </mesh>
      ))}
    </group>
  );
}

function Houses() {
  return (
    <group>
      {HOUSES.map((h, i) => {
        const [w, hgt, d] = h.size;
        const roofR = Math.max(w, d) * 0.78;
        return (
          <group key={i} position={[h.pos[0], 0, h.pos[1]]} rotation-y={h.rot}>
            <mesh position={[0, hgt / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, hgt, d]} />
              <meshStandardMaterial color={h.wall} />
            </mesh>
            <mesh position={[0, hgt + roofR * 0.42, 0]} rotation-y={Math.PI / 4} castShadow>
              <coneGeometry args={[roofR, roofR * 0.85, 4]} />
              <meshStandardMaterial color={h.roof} flatShading />
            </mesh>
            {/* door faces the street */}
            <mesh position={[h.pos[0] < 0 ? w / 2 + 0.01 : -w / 2 - 0.01, 1, 0]} rotation-y={Math.PI / 2}>
              <planeGeometry args={[1.2, 2]} />
              <meshStandardMaterial color="#5a3720" side={THREE.DoubleSide} />
            </mesh>
            {/* windows */}
            {[-1, 1].map((s) => (
              <mesh key={s} position={[h.pos[0] < 0 ? w / 2 + 0.01 : -w / 2 - 0.01, hgt * 0.62, s * d * 0.3]} rotation-y={Math.PI / 2}>
                <planeGeometry args={[0.9, 0.9]} />
                <meshStandardMaterial color="#3b5878" side={THREE.DoubleSide} />
              </mesh>
            ))}
          </group>
        );
      })}
    </group>
  );
}

function Tower() {
  return (
    <group position={[TOWER.pos[0], 0, TOWER.pos[1]]}>
      <mesh position={[0, TOWER.height / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[TOWER.radius, TOWER.radius * 1.12, TOWER.height, 12]} />
        <meshStandardMaterial color={COLORS.towerWall} flatShading />
      </mesh>
      <mesh position={[0, TOWER.height + 0.4, 0]} castShadow>
        <cylinderGeometry args={[TOWER.radius * 1.2, TOWER.radius * 1.2, 0.8, 12]} />
        <meshStandardMaterial color={COLORS.towerWall} flatShading />
      </mesh>
      <mesh position={[0, TOWER.height + 3.6, 0]} castShadow>
        <coneGeometry args={[TOWER.radius * 1.25, 5.6, 12]} />
        <meshStandardMaterial color={COLORS.towerRoof} flatShading />
      </mesh>
      <mesh position={[0, 1.4, TOWER.radius * 1.06]}>
        <planeGeometry args={[1.6, 2.8]} />
        <meshStandardMaterial color="#40281a" />
      </mesh>
    </group>
  );
}

function Trees() {
  return (
    <group>
      {TREES.map((t, i) => (
        <group key={i} position={[t.pos[0], 0, t.pos[1]]} scale={t.scale}>
          <mesh position={[0, 0.8, 0]} castShadow>
            <cylinderGeometry args={[0.18, 0.26, 1.6, 6]} />
            <meshStandardMaterial color={COLORS.trunk} />
          </mesh>
          {t.kind === "pine" ? (
            <mesh position={[0, 2.9, 0]} castShadow>
              <coneGeometry args={[1.25, 3.4, 7]} />
              <meshStandardMaterial color={COLORS.pine} flatShading />
            </mesh>
          ) : (
            <mesh position={[0, 2.5, 0]} castShadow>
              <icosahedronGeometry args={[1.3, 0]} />
              <meshStandardMaterial color={COLORS.round} flatShading />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

function Lamps() {
  return (
    <group>
      {LAMPS.map((p, i) => (
        <group key={i} position={[p[0], 0, p[1]]}>
          <mesh position={[0, 1.6, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.1, 3.2, 6]} />
            <meshStandardMaterial color={COLORS.lampPost} />
          </mesh>
          <mesh position={[0, 3.3, 0]}>
            <sphereGeometry args={[0.28, 12, 10]} />
            <meshStandardMaterial color={COLORS.lampGlow} emissive={COLORS.lampGlow} emissiveIntensity={0.9} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Hills() {
  return (
    <group>
      {HILLS.map((h, i) => (
        <mesh key={i} position={[h.pos[0], -h.r * 0.55, h.pos[1]]}>
          <icosahedronGeometry args={[h.r, 1]} />
          <meshStandardMaterial color={COLORS.hill} flatShading />
        </mesh>
      ))}
    </group>
  );
}

function Orbs() {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(() => {
    refs.current.forEach((m, i) => {
      if (!m) return;
      m.visible = !game.collected[i];
      m.position.y = 1.4 + Math.sin(game.time * 2 + i) * 0.18;
      m.rotation.y = game.time * 1.5 + i;
    });
  });
  return (
    <group>
      {ORBS.map((o, i) => (
        <mesh key={i} ref={(m) => { refs.current[i] = m; }} position={[o[0], 1.4, o[1]]} castShadow>
          <octahedronGeometry args={[0.45, 0]} />
          <meshStandardMaterial color={COLORS.orb} emissive={COLORS.orb} emissiveIntensity={0.6} flatShading />
        </mesh>
      ))}
    </group>
  );
}

const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
const tmp = new THREE.Vector3();

function Hero() {
  const body = useRef<THREE.Group>(null);
  const { camera } = useThree();
  const snapped = useRef(false);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    step(dt);
    const g = body.current;
    if (!g) return;
    const bob = game.moving ? Math.abs(Math.sin(game.time * 9)) * 0.12 : 0;
    g.position.set(game.x, bob, game.z);
    g.rotation.y = game.yaw;
    g.rotation.z = game.moving ? Math.sin(game.time * 9) * 0.04 : 0;

    // Chase camera: behind and above the hero, looking a little ahead of it.
    const back = 6.4;
    tmp.set(game.x - Math.sin(game.yaw) * back, 3.1, game.z - Math.cos(game.yaw) * back);
    const look = new THREE.Vector3(game.x + Math.sin(game.yaw) * 4, 1.3, game.z + Math.cos(game.yaw) * 4);
    if (!snapped.current || game.frozen) {
      camPos.copy(tmp);
      camLook.copy(look);
      snapped.current = true;
    } else {
      const k = 1 - Math.exp(-dt * 5);
      camPos.lerp(tmp, k);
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
      {/* backpack, so the hero's facing reads from behind */}
      <mesh position={[0, 1.25, -0.42]} castShadow>
        <boxGeometry args={[0.55, 0.65, 0.28]} />
        <meshStandardMaterial color={COLORS.pack} />
      </mesh>
    </group>
  );
}

function Lights() {
  const sun = useRef<THREE.DirectionalLight>(null);
  useFrame(() => {
    // Keep the shadow camera centred on the hero.
    if (!sun.current) return;
    sun.current.position.set(game.x + 18, 28, game.z + 12);
    sun.current.target.position.set(game.x, 0, game.z);
    sun.current.target.updateMatrixWorld();
  });
  return (
    <>
      <hemisphereLight args={["#e8f4ff", "#5a6b3a", 0.9]} />
      <directionalLight
        ref={sun}
        intensity={1.9}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-40}
        shadow-camera-right={40}
        shadow-camera-top={40}
        shadow-camera-bottom={-40}
        shadow-bias={-0.0005}
      />
    </>
  );
}

/** A framed screen across the high street: any model's live video, as a texture in the scene. */
function Screen({ texture }: { texture: THREE.Texture }) {
  const w = 8.4;
  const h = (w * 704) / 1280;
  return (
    <group position={[0, h / 2 + 0.9, 9]}>
      <mesh position={[0, 0, -0.12]} castShadow>
        <boxGeometry args={[w + 0.6, h + 0.6, 0.2]} />
        <meshStandardMaterial color="#2a2522" />
      </mesh>
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * (w / 2 + 0.3), -(h / 2 + 0.9) / 2 - 0.15, -0.12]} castShadow>
          <boxGeometry args={[0.3, h / 2 + 1.2, 0.3]} />
          <meshStandardMaterial color="#2a2522" />
        </mesh>
      ))}
      {/* faces +Z, toward the hero walking down the street */}
      <mesh position={[0, 0, 0.01]}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  );
}

function Exposer({ onCanvas }: { onCanvas: (c: HTMLCanvasElement) => void }) {
  const { gl } = useThree();
  useEffect(() => onCanvas(gl.domElement), [gl, onCanvas]);
  return null;
}

export default function BlockoutScene({
  onCanvas,
  screen = null,
}: {
  onCanvas: (c: HTMLCanvasElement) => void;
  /** Optional model video shown on a screen inside the scene (Model → Scene). */
  screen?: THREE.Texture | null;
}) {
  const fog = useMemo(() => new THREE.Fog(COLORS.sky, 40, 110), []);
  return (
    <Canvas
      shadows
      dpr={1}
      // Measure layout size, not the CSS-transformed size, so the drawing buffer stays 1280 × 704
      // even while the canvas is scaled down into the inset.
      resize={{ offsetSize: true }}
      gl={{ preserveDrawingBuffer: true, antialias: true }}
      camera={{ fov: 62, near: 0.1, far: 300 }}
      style={{ width: FRAME_W, height: FRAME_H }}
      onCreated={({ scene }) => {
        scene.background = new THREE.Color(COLORS.sky);
        scene.fog = fog;
      }}
    >
      <Exposer onCanvas={onCanvas} />
      <Lights />
      <Ground />
      <Houses />
      <Tower />
      <Trees />
      <Lamps />
      <Hills />
      <Orbs />
      <Hero />
      {screen && <Screen texture={screen} />}
    </Canvas>
  );
}
