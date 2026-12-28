"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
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
  /** undefined = il look si sta ancora caricando: l'avatar aspetta un momento invece di comparire svestito. */
  outfit?: Outfit;
  height?: number | string;
  /** Mostra i comandi (inquadratura, rotazione, foto). */
  toolbar?: boolean;
  /** Colore pieno al posto della camera da letto. */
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

/** I capi arrivano e cambiano dopo l'avatar: si ripassa a ogni cambio. */
function castShadows(avatar: GlbHuman) {
  avatar.root.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
}

const LOOK_WAIT_MS = 6000;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, ms)));

/** Compila gli shader senza fermare la pagina: il primo disegno di un materiale altrimenti la blocca a lungo sui telefoni. */
async function prepareObject(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, object: THREE.Object3D) {
  gl.compile(object, camera, scene);
  type Program = { isReady?: () => boolean } | undefined;
  const programs = new Set<Program>();
  object.traverse((o) => {
    if (o instanceof THREE.Mesh) for (const m of [o.material].flat()) programs.add((gl.properties.get(m) as { currentProgram?: Program }).currentProgram);
  });
  const limit = performance.now() + 4000;
  while (performance.now() < limit && [...programs].some((p) => p?.isReady && !p.isReady())) await new Promise((r) => setTimeout(r, 16));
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

/* Camera da letto dietro all'avatar: rendering di cad/rooms/build_rooms.py, fatto con la stessa inquadratura
   della vista "body", così il pavimento dell'immagine coincide con quello su cui poggia l'avatar. */
const ROOM_ASPECT = 16 / 9;
const ROOM_DEPTH = 2.9; // distanza (m) tra avatar e parete di fondo
const ROOM_HEIGHT = 3.8; // altezza (m) di parete compresa nell'immagine
const BODY_DISTANCE = 4.18;

function loadRoom(scene: THREE.Scene, sex: AvatarConfig["sex"]) {
  let alive = true;
  let room: THREE.Texture | null = null;
  const previous = scene.background;
  new THREE.TextureLoader().load(`/rooms/room-${sex}.webp?v=1`, (texture) => {
    if (!alive) { texture.dispose(); return; }
    texture.colorSpace = THREE.SRGBColorSpace;
    room = texture;
    scene.background = texture;
  }); // se l'immagine non arriva resta il colore di fondo
  return () => {
    alive = false;
    if (room && scene.background === room) scene.background = previous;
    room?.dispose();
  };
}

/** Ritaglia la stanza come `background-size: cover` e la fa seguire allo zoom e, appena, alla rotazione. */
function frameRoom(scene: THREE.Scene, camera: THREE.Camera, target: THREE.Vector3, height: number, aspect: number) {
  const room = scene.background;
  if (!(room instanceof THREE.Texture)) return;
  const x = camera.position.x - target.x, z = camera.position.z - target.z;
  const zoom = Math.min(1, (camera.position.distanceTo(target) + ROOM_DEPTH) / (BODY_DISTANCE + ROOM_DEPTH));
  const w = zoom * Math.min(1, aspect / ROOM_ASPECT), h = zoom * Math.min(1, ROOM_ASPECT / aspect);
  const cx = 0.5 + 0.05 * (x / (Math.hypot(x, z) || 1));
  const cy = 0.5 + (target.y - height * 0.47) / ROOM_HEIGHT;
  room.repeat.set(w, h);
  room.offset.set(THREE.MathUtils.clamp(cx - w / 2, 0, 1 - w), THREE.MathUtils.clamp(cy - h / 2, 0, 1 - h));
}

function Room({ sex, height, controls }: { sex: AvatarConfig["sex"]; height: number; controls: React.RefObject<ComponentRef<typeof OrbitControls> | null> }) {
  const scene = useThree((s) => s.scene);
  useEffect(() => loadRoom(scene, sex), [scene, sex]);
  useFrame(({ camera, size }) => {
    if (controls.current) frameRoom(scene, camera, controls.current.target, height, size.width / size.height);
  });
  return null;
}

function softSpot() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "rgba(0,0,0,.75)");
    gradient.addColorStop(0.5, "rgba(0,0,0,.4)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(canvas);
}

/** Ombra sul pavimento: quella della luce principale e una macchia morbida sotto ogni piede. */
function FloorShadow() {
  const spot = useMemo(() => softSpot(), []);
  useEffect(() => () => spot.dispose(), [spot]);
  return (
    <group rotation={[-Math.PI / 2, 0, 0]}>
      <mesh receiveShadow position={[0, 0, 0.001]}>
        <planeGeometry args={[5, 5]} />
        <shadowMaterial transparent opacity={0.15} depthWrite={false} />
      </mesh>
      {[-0.2, 0.2].map((x) => (
        <mesh key={x} position={[x, -0.04, 0.002]}>
          <planeGeometry args={[0.42, 0.56]} />
          <meshBasicMaterial map={spot} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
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
  const get = useThree((s) => s.get);
  const pendingConfig = useRef<AvatarConfig | null>(config);
  const appliedConfig = useRef<AvatarConfig | null>(null);
  const latestOutfit = useRef(outfit);
  useEffect(() => { latestOutfit.current = outfit; }, [outfit]);

  useEffect(() => {
    const state: { alive: boolean; avatar: GlbHuman | null } = { alive: true, avatar: null };
    const created = new GlbHuman();
    created.onChange = () => { castShadows(created); invalidate(); };
    const prepare = async (object: THREE.Object3D) => {
      if (!state.alive) return;
      const { gl, scene, camera } = get();
      await prepareObject(gl, scene, camera, object);
    };
    created.prepare = prepare;
    state.avatar = created;
    if (pendingConfig.current) created.setConfig(pendingConfig.current);
    appliedConfig.current = pendingConfig.current;
    created
      .ready()
      .then(async () => {
        // Il primo look compare già completo di foto; con una rete lenta si mostra comunque.
        const limit = performance.now() + LOOK_WAIT_MS;
        while (state.alive && !latestOutfit.current && performance.now() < limit) await pause(50);
        if (!state.alive) return;
        created.setOutfit(latestOutfit.current ?? {});
        await Promise.race([created.dressed(), pause(limit - performance.now())]);
        castShadows(created);
        await prepare(created.root);
        if (!state.alive) return;
        setAvatar(created);
      })
      .catch((e: unknown) => onError(e instanceof Error ? e.message : String(e)));
    return () => {
      state.alive = false;
      state.avatar?.dispose();
    };
  }, [invalidate, get, onError]);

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
          gl.debug.checkShaderErrors = process.env.NODE_ENV !== "production"; // il controllo aspetta la scheda grafica
        }}
        aria-label={t("stage.aria")}
      >
        <color attach="background" args={[stage]} />
        {!background && <Room sex={config.sex} height={avatarHeight} controls={controls} />}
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
        {status === "ready" && <FloorShadow />}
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
