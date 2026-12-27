"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Camera, Pause, Play, ScanFace, UserRound } from "lucide-react";
import type { AvatarConfig } from "@/lib/avatar-config";
import { GlbHuman } from "@/lib/avatar/glb-human";
import type { Outfit } from "@/lib/avatar/outfit-types";
import { useI18n } from "@/lib/i18n";
import "./fitday-avatar.css";
import { useTheme } from "@/lib/theme";

type View = "body" | "face";

export type FitdayAvatarProps = {
  config: AvatarConfig;
  outfit?: Outfit;
  height?: number | string;
  /** Mostra i comandi (inquadratura, rotazione, foto). */
  toolbar?: boolean;
  background?: string;
  /** Riceve una funzione che restituisce un'immagine JPEG (data URL) della vista attuale. */
  onCapture?: (capture: () => string | null) => void;
};

/* Le funzioni seguenti modificano oggetti three.js (scena, camera, avatar): stanno fuori dai componenti
   perché il compilatore React tratta come immutabili i valori restituiti dagli hook. */

function installEnvironment(gl: THREE.WebGLRenderer, scene: THREE.Scene) {
  const pmrem = new THREE.PMREMGenerator(gl);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.75;
  return () => {
    scene.environment = null;
    env.dispose();
    pmrem.dispose();
  };
}

function sway(avatar: GlbHuman, t: number) {
  avatar.root.rotation.y = Math.sin(t * 0.35) * 0.035;
}

type Goal = { target: THREE.Vector3; dist: number; lift: number; moving: boolean; snap: boolean };

function setGoal(goal: Goal, camera: THREE.Camera, view: View, height: number) {
  const fov = THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov ?? 30);
  if (view === "face") {
    goal.target.set(0, height * 0.9, 0);
    goal.dist = 0.32 / Math.tan(fov / 2);
    goal.lift = 0.02;
  } else {
    // un po' più in basso del centro: i piedi restano sopra la barra dei comandi
    goal.target.set(0, height * 0.47, 0);
    goal.dist = (height * 0.56 + 0.14) / Math.tan(fov / 2);
    goal.lift = 0.12;
  }
  goal.moving = true;
}

/** Avvicina dolcemente camera e punto inquadrato all'obiettivo. La prima volta ci va subito; poi la velocità non dipende dai fotogrammi al secondo. */
function stepCamera(goal: Goal, camera: THREE.Camera, controls: ComponentRef<typeof OrbitControls>, delta: number) {
  if (!goal.moving) return;
  const k = goal.snap ? 1 : 1 - Math.exp(-7.7 * delta);
  goal.snap = false;
  controls.target.lerp(goal.target, k);
  const dir = camera.position.clone().sub(controls.target);
  const len = dir.length();
  const next = len + (goal.dist - len) * k;
  camera.position.copy(controls.target).add(dir.normalize().multiplyScalar(next));
  camera.position.y += (goal.target.y + goal.lift - camera.position.y) * k;
  controls.update();
  if (controls.target.distanceTo(goal.target) < 0.002 && Math.abs(next - goal.dist) < 0.002) goal.moving = false;
}

/** Luce da studio generata localmente (nessuna HDR da scaricare). */
function StudioEnvironment() {
  const { gl, scene } = useThree();
  useEffect(() => installEnvironment(gl, scene), [gl, scene]);
  return null;
}

function Human({
  config,
  outfit,
  onAvatar,
  onError,
}: {
  config: AvatarConfig;
  outfit?: Outfit;
  onAvatar: (a: GlbHuman) => void;
  onError: (message: string) => void;
}) {
  const [avatar, setAvatar] = useState<GlbHuman | null>(null);
  const invalidate = useThree((s) => s.invalidate);
  const pendingConfig = useRef<AvatarConfig | null>(config);
  const appliedConfig = useRef<AvatarConfig | null>(null);

  useEffect(() => {
    const state: { alive: boolean; avatar: GlbHuman | null } = { alive: true, avatar: null };
    const created = new GlbHuman();
    created.onChange = () => invalidate();
    state.avatar = created;
    if (pendingConfig.current) created.setConfig(pendingConfig.current);
    appliedConfig.current = pendingConfig.current;
    created
      .ready()
      .then(() => {
        if (!state.alive) return;
        setAvatar(created);
      })
      .catch((e: unknown) => onError(e instanceof Error ? e.message : String(e)));
    return () => {
      state.alive = false;
      state.avatar?.dispose();
    };
  }, [invalidate, onError]);

  // La configurazione arriva anche 60 volte al secondo dagli slider: si applica al massimo una volta per frame.
  useEffect(() => { pendingConfig.current = config; }, [config]);

  useEffect(() => {
    if (!avatar) return;
    onAvatar(avatar);
  }, [avatar, onAvatar]);

  useEffect(() => {
    avatar?.setOutfit(outfit ?? {});
  }, [avatar, outfit]);

  useFrame((state) => {
    if (!avatar) return;
    const next = pendingConfig.current;
    if (next && next !== appliedConfig.current) {
      avatar.setConfig(next);
      appliedConfig.current = next;
    }
    // lieve oscillazione: l'avatar non sembra una statua
    sway(avatar, state.clock.getElapsedTime());
  });

  return avatar ? <primitive object={avatar.root} /> : null;
}

function CameraRig({ view, height, controls }: { view: View; height: number; controls: React.RefObject<ComponentRef<typeof OrbitControls> | null> }) {
  const camera = useThree((st) => st.camera);
  const goal = useRef<Goal>({ target: new THREE.Vector3(), dist: 4, lift: 0.12, moving: true, snap: true });

  useEffect(() => {
    setGoal(goal.current, camera, view, height);
  }, [view, height, camera]);

  useFrame((_, delta) => {
    if (controls.current) stepCamera(goal.current, camera, controls.current, delta);
  });

  return null;
}

export function FitdayAvatar({ config, outfit, height = 520, toolbar = true, background, onCapture }: FitdayAvatarProps) {
  const theme = useTheme();
  const stage = background ?? (theme === "dark" ? "#1b1b19" : "#efeee9");
  const { t } = useI18n();
  const [view, setView] = useState<View>("body");
  const [rotate, setRotate] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const avatarHeight = config.heightCm / 100;
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const glRef = useRef<THREE.WebGLRenderer | null>(null);

  const handlers = useMemo(
    () => ({
      onAvatar: () => setStatus("ready"),
      onError: (message: string) => {
        console.warn("[avatar]", message);
        setStatus("error");
      },
    }),
    [],
  );

  const capture = useMemo(
    () => () => {
      const gl = glRef.current;
      return gl ? gl.domElement.toDataURL("image/jpeg", 0.9) : null;
    },
    [],
  );
  useEffect(() => { onCapture?.(capture); }, [onCapture, capture]);

  const download = () => {
    const url = capture();
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = `fitday-avatar-${Date.now()}.jpg`;
    a.click();
  };

  return (
    <div className="fa-wrap" style={{ height }}>
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 1.1, 4.4], fov: 30, near: 0.05, far: 40 }}
        gl={{ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          glRef.current = gl;
          gl.toneMapping = THREE.NeutralToneMapping;
          gl.toneMappingExposure = 1.0;
        }}
        aria-label={t("stage.aria")}
      >
        <color attach="background" args={[stage]} />
        <StudioEnvironment />
        <hemisphereLight args={["#ffffff", "#b9b2a6", 0.35]} />
        <directionalLight
          position={[2.2, 4.2, 3]}
          intensity={2.1}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-left={-1.2}
          shadow-camera-right={1.2}
          shadow-camera-top={2.4}
          shadow-camera-bottom={-0.2}
          shadow-bias={-0.0004}
          shadow-normalBias={0.02}
        />
        <directionalLight position={[-3, 3, -2.5]} intensity={0.9} color="#d8e4ff" />
        <Human config={config} outfit={outfit} onAvatar={handlers.onAvatar} onError={handlers.onError} />
        <ContactShadows position={[0, 0.001, 0]} opacity={0.42} scale={3} blur={2.6} far={1.6} resolution={512} frames={1} />
        <CameraRig view={view} height={avatarHeight} controls={controls} />
        <OrbitControls
          ref={controls}
          enablePan={false}
          enableDamping
          dampingFactor={0.08}
          autoRotate={rotate}
          autoRotateSpeed={1.2}
          minPolarAngle={Math.PI / 4}
          maxPolarAngle={Math.PI / 1.85}
          minDistance={0.5}
          maxDistance={7}
        />
      </Canvas>

      {status === "loading" && (
        <div className="fa-overlay" role="status" aria-live="polite">
          <div className="fa-ring" />
          <span>{t("stage.loading")}</span>
        </div>
      )}
      {status === "error" && (
        <div className="fa-overlay" role="alert">
          <span>{t("stage.error")}</span>
        </div>
      )}

      {toolbar && status === "ready" && (
        <div className="fa-toolbar" role="toolbar" aria-label={t("stage.aria")}>
          <button type="button" className={view === "body" ? "is-on" : ""} aria-pressed={view === "body"} onClick={() => setView("body")}>
            <UserRound size={14} /> <span>{t("stage.body")}</span>
          </button>
          <button type="button" className={view === "face" ? "is-on" : ""} aria-pressed={view === "face"} onClick={() => setView("face")}>
            <ScanFace size={14} /> <span>{t("stage.face")}</span>
          </button>
          <button type="button" aria-pressed={rotate} onClick={() => setRotate((r) => !r)} title={t("stage.rotate")}>
            {rotate ? <Pause size={14} /> : <Play size={14} />} <span>{t("stage.rotate")}</span>
          </button>
          <button type="button" onClick={download} title={t("stage.photo")}>
            <Camera size={14} /> <span>{t("stage.photo")}</span>
          </button>
        </div>
      )}
    </div>
  );
}

export default FitdayAvatar;
