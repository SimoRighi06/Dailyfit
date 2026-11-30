"use client";

import { ContactShadows, Environment, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { Component, Suspense, useEffect, useRef, type ComponentRef, type ReactNode, type RefObject } from "react";
import * as THREE from "three";
import { LIGHTS } from "../lib/presets";
import type { AvatarConfig, SceneConfig } from "../lib/types";
import { HumanModel } from "./human-model";

const DUST = (() => {
  const count = 110;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = Math.sin(i * 12.9898) * 43758.5453;
    const b = Math.sin(i * 78.233) * 12543.123;
    const c = Math.sin(i * 39.425) * 7823.771;
    arr[i * 3] = ((a - Math.floor(a)) - 0.5) * 4.4;
    arr[i * 3 + 1] = (b - Math.floor(b)) * 2.6 - 1.0;
    arr[i * 3 + 2] = ((c - Math.floor(c)) - 0.5) * 4.4;
  }
  return arr;
})();

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function SafeEnv({ preset }: { preset: "studio" | "sunset" | "night" | "city" }) {
  return (
    <Boundary fallback={null}>
      <Suspense fallback={null}>
        <Environment preset={preset} />
      </Suspense>
    </Boundary>
  );
}

function Dust() {
  const ref = useRef<THREE.Points>(null);
  useFrame((state) => {
    if (ref.current) {
      const t = state.clock.getElapsedTime();
      ref.current.rotation.y = t * 0.02;
      ref.current.position.y = Math.sin(t * 0.2) * 0.06;
    }
  });
  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[DUST, 3]} />
      </bufferGeometry>
      <pointsMaterial size={0.02} color="#d8ff00" transparent opacity={0.3} sizeAttenuation depthWrite={false} />
    </points>
  );
}

function PerfHud({ hudRef }: { hudRef: RefObject<HTMLSpanElement | null> }) {
  const acc = useRef({ t: 0, f: 0 });
  useFrame((state, delta) => {
    const a = acc.current;
    a.t += delta;
    a.f += 1;
    if (a.t >= 0.5) {
      const fps = Math.round(a.f / a.t);
      const tri = state.gl.info.render.triangles;
      if (hudRef.current) hudRef.current.textContent = `${fps} FPS · ${(tri / 1000).toFixed(1)}K TRI`;
      a.t = 0;
      a.f = 0;
    }
  });
  return null;
}

export function AvatarViewerCanvas({
  avatar,
  scene,
  height,
  onGl,
  hudRef,
  onToggleRotate,
}: {
  avatar: AvatarConfig;
  scene: SceneConfig;
  height?: number | string;
  onGl?: (gl: THREE.WebGLRenderer) => void;
  hudRef?: RefObject<HTMLSpanElement | null>;
  onToggleRotate?: () => void;
}) {
  const orbit = useRef<ComponentRef<typeof OrbitControls>>(null);
  const preset = LIGHTS[scene.lightPreset];

  useEffect(() => {
    const controls = orbit.current;
    if (!controls) return;
    const direction = controls.object.position.clone().sub(controls.target).normalize();
    controls.object.position.copy(controls.target.clone().add(direction.multiplyScalar(scene.dist)));
    controls.update();
  }, [scene.dist]);

  return (
    <div className="fd-viewer" style={{ height: height ?? "clamp(420px, 62vh, 640px)" }} onDoubleClick={onToggleRotate}>
      <Boundary
        fallback={
          <div className="fd-viewer-fallback">
            <span className="fd-viewer-fallback-mark">FD</span>
            <p>WebGL non disponibile su questo dispositivo.</p>
            <p className="fd-viewer-fallback-sub">Il fitting room richiede un browser con accelerazione grafica.</p>
          </div>
        }
      >
        <Canvas
          shadows={scene.quality === "alta"}
          dpr={scene.quality === "alta" ? [1, 2] : [1, 1.25]}
          camera={{ position: [0, 0.35, 4.2], fov: 35 }}
          gl={{ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" }}
          onCreated={({ gl }) => {
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            gl.toneMappingExposure = 1.05;
            onGl?.(gl);
          }}
        >
          <color attach="background" args={[scene.bg]} />
          <fog attach="fog" args={[scene.bg, 7, 13]} />

          <ambientLight intensity={preset.amb * (scene.light / 2.2)} />
          <directionalLight
            position={[4, 7, 4]}
            intensity={scene.light}
            color={preset.key}
            castShadow
            shadow-mapSize-width={2048}
            shadow-mapSize-height={2048}
            shadow-camera-far={20}
            shadow-camera-left={-3}
            shadow-camera-right={3}
            shadow-camera-top={4}
            shadow-camera-bottom={-2}
          />
          <directionalLight position={[-4, 4, -3]} intensity={0.8} color={preset.rim} />
          <pointLight position={[0, 2.4, 3]} intensity={0.9} color={preset.fill} />
          <SafeEnv key={scene.lightPreset} preset={preset.env} />

          <HumanModel config={avatar} wireframe={scene.wireframe} />

          {/* pedana da studio */}
          <mesh position={[0, -1.078, 0]} receiveShadow>
            <cylinderGeometry args={[0.8, 0.84, 0.055, 64]} />
            <meshStandardMaterial color="#1b1b20" roughness={0.4} metalness={0.3} wireframe={scene.wireframe} />
          </mesh>
          <mesh position={[0, -1.05, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.8, 0.008, 10, 96]} />
            <meshStandardMaterial color="#0a0a0a" emissive="#d8ff00" emissiveIntensity={1.3} wireframe={scene.wireframe} />
          </mesh>

          {scene.guides && (
            <polarGridHelper args={[1.5, 12, 6, 64, 0x3a3a45, 0x26262e]} position={[0, -1.045, 0]} />
          )}

          <ContactShadows
            key={`${avatar.height.toFixed(2)}-${avatar.build.toFixed(2)}-${avatar.fit.toFixed(2)}-${avatar.hairStyle}-${scene.wireframe}-${scene.quality}`}
            position={[0, -1.048, 0]}
            opacity={0.55}
            scale={4}
            blur={2.4}
            far={2.2}
            resolution={512}
            frames={1}
          />

          <Dust />
          {hudRef && <PerfHud hudRef={hudRef} />}

          <OrbitControls
            ref={orbit}
            target={[0, -0.12, 0]}
            enablePan={false}
            enableDamping
            dampingFactor={0.08}
            autoRotate={scene.autoRotate}
            autoRotateSpeed={scene.speed}
            minPolarAngle={Math.PI / 3}
            maxPolarAngle={Math.PI / 1.7}
            minDistance={2.2}
            maxDistance={6.5}
          />
        </Canvas>
      </Boundary>

      {hudRef && (
        <span className="fd-hud" ref={hudRef}>
          — FPS
        </span>
      )}
      <span className="fd-hint">Trascina per ruotare · rotella per zoom · doppio clic = auto-rotazione</span>
    </div>
  );
}