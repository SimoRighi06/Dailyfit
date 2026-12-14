// components/AvatarViewer.tsx
"use client";

import { Canvas, useFrame, useLoader } from "@react-three/fiber";
import "./avatar.css"
import {
  ContactShadows,
  Environment,
  OrbitControls,
  useAnimations,
  useGLTF,
  useProgress,
} from "@react-three/drei";
import {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react";
import * as THREE from "three";
import { applyDress, isDressable, prepareDress, type DressColors } from "@/lib/avatar-dress";
import type { AvatarConfig } from "@/lib/avatar-config";

/* ------------------------------------------------------------------ */
/*  Asset reali                                                        */
/* ------------------------------------------------------------------ */

const CDN = "https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf";
const SOLDIER_URL = `${CDN}/Soldier.glb`; // umano riggato, texture PBR, animazioni Idle/Walk/Run
const HEAD_URL = `${CDN}/LeePerrySmith/LeePerrySmith.glb`; // scansione 3D reale di un volto
const HEAD_COL = `${CDN}/LeePerrySmith/Map-COL.jpg`;
const HEAD_NRM = `${CDN}/LeePerrySmith/Infinite-Level_02_Tangent_SmoothUV.jpg`;

if (typeof window !== "undefined") useGLTF.preload(SOLDIER_URL, true, true);

type HairStyle = "short" | "long" | "curly";
type Mode = "soldier" | "scan" | "mannequin" | "custom";
type Anim = "idle" | "walk" | "run";
type Quality = "alta" | "eco";

const LIGHTS = {
  studio: { label: "STUDIO", key: "#ffffff", rim: "#b4c6e7", fill: "#fff5e6", amb: 0.75, env: "studio" },
  tramonto: { label: "TRAMONTO", key: "#ffb36b", rim: "#ff5e3a", fill: "#ffd9b0", amb: 0.55, env: "sunset" },
  notte: { label: "NOTTE", key: "#8fb7ff", rim: "#d8ff00", fill: "#3a4a7a", amb: 0.35, env: "night" },
  neon: { label: "NEON", key: "#ff4fa3", rim: "#22d3ee", fill: "#7c5cff", amb: 0.45, env: "city" },
} as const;
type LightPreset = keyof typeof LIGHTS;

const MODE_LABEL: Record<Mode, string> = {
  soldier: "FIGURA PBR",
  scan: "SCAN VOLTO",
  mannequin: "MANNEQUIN",
  custom: "CUSTOM GLB",
};

/* ------------------------------------------------------------------ */
/*  Helpers di normalizzazione (qualunque GLB entra in scena)          */
/* ------------------------------------------------------------------ */

const boxCache = new WeakMap<THREE.Object3D, THREE.Box3>();
function measure(root: THREE.Object3D) {
  let box = boxCache.get(root);
  if (!box) {
    box = new THREE.Box3().setFromObject(root);
    boxCache.set(root, box);
  }
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  return { height: Math.max(size.y, 1e-4), center, minY: box.min.y };
}

type MatRecord = {
  mat: THREE.MeshStandardMaterial;
  map: THREE.Texture | null;
  color: THREE.Color;
  roughness: number;
  metalness: number;
};
const matsCache = new WeakMap<THREE.Object3D, MatRecord[]>();
function collectMats(root: THREE.Object3D): MatRecord[] {
  let rec = matsCache.get(root);
  if (!rec) {
    rec = [];
    const list = rec;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        const sm = m as THREE.MeshStandardMaterial;
        if (sm?.isMeshStandardMaterial && !list.some((r) => r.mat === sm)) {
          list.push({ mat: sm, map: sm.map ?? null, color: sm.color.clone(), roughness: sm.roughness, metalness: sm.metalness });
        }
      });
    });
    matsCache.set(root, list);
  }
  return rec;
}

class ModelBoundary extends Component<
  { fallback: ReactNode; onError: (message: string) => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    this.props.onError(error instanceof Error ? error.message : "Errore di caricamento del modello");
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/* ------------------------------------------------------------------ */
/*  Figura umana reale (Soldier / GLB custom)                          */
/* ------------------------------------------------------------------ */

function RealisticFigure({
  url,
  targetHeight,
  rotateY,
  anim,
  playing,
  textures,
  wire,
  tint,
  tintStrength,
  bodyWidth,
  bodyHeight,
  dress,
  onReady,
}: {
  url: string;
  targetHeight: number;
  rotateY: number;
  anim: Anim;
  playing: boolean;
  textures: boolean;
  wire: boolean;
  tint: string;
  tintStrength: number;
  bodyWidth: number;
  bodyHeight: number;
  dress?: DressColors;
  onReady: () => void;
}) {
  const root = useRef<THREE.Group>(null);
  const { scene, animations } = useGLTF(url, true, true);
  const dressHandle = useMemo(() => prepareDress(scene), [scene]);
  useEffect(() => {
    applyDress(dressHandle, dress ?? {});
  }, [dressHandle, dress]);
  const { actions, names } = useAnimations(animations, root);
  const norm = useMemo(() => measure(scene), [scene]);
  const mats = useMemo(() => collectMats(scene), [scene]);

  useEffect(() => {
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;
      }
    });
  }, [scene]);

  useEffect(() => {
    onReady();
  }, [onReady]);

  const clipName = useMemo(
    () => names.find((n) => n.toLowerCase() === anim) ?? names.find((n) => n.toLowerCase() === "idle") ?? names[0],
    [names, anim],
  );

  useEffect(() => {
    const action = clipName ? actions[clipName] : null;
    if (!action) return;
    action.reset().fadeIn(0.35).play();
    return () => {
      action.fadeOut(0.35);
    };
  }, [actions, clipName]);

  useEffect(() => {
    const action = clipName ? actions[clipName] : null;
    // eslint-disable-next-line react-hooks/immutability
    if (action) action.paused = !playing;
  }, [actions, clipName, playing]);

  useEffect(() => {
    const tintColor = new THREE.Color(tint);
    mats.forEach((r) => {
      const dressed = isDressable(r.mat, dressHandle);
      if (textures) {
        r.mat.map = r.map;
        r.mat.color.copy(r.color).lerp(tintColor, dressed ? 0 : tintStrength);
        r.mat.roughness = r.roughness;
        r.mat.metalness = r.metalness;
      } else {
        r.mat.map = null;
        r.mat.color.set("#b8b2a6");
        r.mat.roughness = 0.92;
        r.mat.metalness = 0;
      }
      r.mat.wireframe = wire;
      r.mat.needsUpdate = true;
    });
  }, [mats, textures, wire, tint, tintStrength, dressHandle]);

  useEffect(
    () => () => {
      mats.forEach((r) => {
        r.mat.map = r.map;
        r.mat.color.copy(r.color);
        r.mat.roughness = r.roughness;
        r.mat.metalness = r.metalness;
        r.mat.wireframe = false;
        r.mat.needsUpdate = true;
      });
    },
    [mats],
  );

  const s = targetHeight / norm.height;
  return (
    <group ref={root}>
      <group
        scale={[s * bodyWidth, s * bodyHeight, s * bodyWidth]}
        position={[
          -norm.center.x * s * bodyWidth,
          -norm.minY * s * bodyHeight - 1.05,
          -norm.center.z * s * bodyWidth,
        ]}
        rotation={[0, rotateY, 0]}
      >
        <primitive object={scene} />
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/*  Scansione fotorealistica del volto (Lee Perry-Smith)               */
/* ------------------------------------------------------------------ */

function ScanHead({
  textures,
  wire,
  tint,
  tintStrength,
  bodyWidth,
  bodyHeight,
  onReady,
}: {
  textures: boolean;
  wire: boolean;
  tint: string;
  tintStrength: number;
  bodyWidth: number;
  bodyHeight: number;
  onReady: () => void;
}) {
  const root = useRef<THREE.Group>(null);
  const { scene } = useGLTF(HEAD_URL);
  const [loadedColTex, loadedNrmTex] = useLoader(THREE.TextureLoader, [HEAD_COL, HEAD_NRM]);

  const [colTex, nrmTex] = useMemo(() => {
    const col = loadedColTex.clone();
    col.colorSpace = THREE.SRGBColorSpace;
    col.anisotropy = 8;
    col.needsUpdate = true;

    const nrm = loadedNrmTex.clone();
    nrm.colorSpace = THREE.NoColorSpace;
    nrm.needsUpdate = true;

    return [col, nrm] as const;
  }, [loadedColTex, loadedNrmTex]);

  useEffect(() => {
    return () => {
      colTex.dispose();
      nrmTex.dispose();
    };
  }, [colTex, nrmTex]);

  const material = useMemo(() => {
    const tintColor = new THREE.Color("#ffffff").lerp(new THREE.Color(tint), tintStrength);

    return new THREE.MeshPhysicalMaterial({
      map: textures ? colTex : null,
      normalMap: nrmTex,
      normalScale: new THREE.Vector2(0.9, 0.9),
      color: textures ? tintColor : new THREE.Color("#b8b2a6"),
      roughness: textures ? 0.5 : 0.92,
      clearcoat: 0.12,
      clearcoatRoughness: 0.55,
      sheen: 0.3,
      sheenColor: new THREE.Color("#ffd9c2"),
      sheenRoughness: 0.6,
      wireframe: wire,
    });
  }, [colTex, nrmTex, textures, wire, tint, tintStrength]);

  useEffect(() => {
    return () => material.dispose();
  }, [material]);

  useEffect(() => {
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.material = material;
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
  }, [scene, material]);

  useEffect(() => {
    onReady();
  }, [onReady]);

  useFrame((state) => {
    if (root.current) root.current.rotation.y = Math.sin(state.clock.getElapsedTime() * 0.25) * 0.09;
  });

  const norm = useMemo(() => measure(scene), [scene]);
  const s = 1.35 / norm.height;

  return (
    <group ref={root}>
      <group
        scale={[s * bodyWidth, s * bodyHeight, s * bodyWidth]}
        position={[
          -norm.center.x * s * bodyWidth,
          -norm.minY * s * bodyHeight - 0.55,
          -norm.center.z * s * bodyWidth,
        ]}
      >
        <primitive object={scene} />
      </group>
      <mesh position={[0, -0.8, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.36, 0.42, 0.5, 48]} />
        <meshPhysicalMaterial color="#17171a" roughness={0.35} metalness={0.25} clearcoat={0.4} wireframe={wire} />
      </mesh>
      <mesh position={[0, -0.545, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.37, 0.01, 12, 64]} />
        <meshStandardMaterial color="#0a0a0a" emissive="#d8ff00" emissiveIntensity={1.4} wireframe={wire} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/*  HUD performance reale                                              */
/* ------------------------------------------------------------------ */

function PerfHud({ hudRef }: { hudRef: React.RefObject<HTMLSpanElement | null> }) {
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

function SafeEnv({ preset }: { preset: (typeof LIGHTS)[LightPreset]["env"] }) {
  return (
    <ModelBoundary fallback={null} onError={() => {}}>
      <Suspense fallback={null}>
        <Environment preset={preset} />
      </Suspense>
    </ModelBoundary>
  );
}

/* ------------------------------------------------------------------ */
/*  Fallback mannequin (offline / modalità stilizzata)                 */
/* ------------------------------------------------------------------ */

function GarmentMaterial({
  color,
  photo,
  wireframe,
  roughness,
  metalness = 0,
  clearcoat = 0,
}: {
  color: string;
  photo?: string | null;
  wireframe: boolean;
  roughness: number;
  metalness?: number;
  clearcoat?: number;
}) {
  const [loaded, setLoaded] = useState<{ url: string; texture: THREE.Texture } | null>(null);

  useEffect(() => {
    if (!photo) return;
    let active = true;
    let texture: THREE.Texture | null = null;
    new THREE.TextureLoader().load(
      photo,
      (loadedTexture) => {
        if (!active) {
          loadedTexture.dispose();
          return;
        }
        texture = loadedTexture;
        loadedTexture.colorSpace = THREE.SRGBColorSpace;
        loadedTexture.needsUpdate = true;
        setLoaded({ url: photo, texture: loadedTexture });
      },
      undefined,
      (error) => {
        if (active) console.error("Unable to load avatar garment photo:", photo, error);
      },
    );
    return () => {
      active = false;
      texture?.dispose();
    };
  }, [photo]);

  const map = loaded && loaded.url === photo ? loaded.texture : null;

  return (
    <meshPhysicalMaterial
      color={map ? "#ffffff" : color}
      map={map}
      roughness={roughness}
      metalness={metalness}
      clearcoat={clearcoat}
      wireframe={wireframe}
    />
  );
}

function AvatarModel({
  topColor,
  bottomColor,
  shoeColor,
  topPhoto,
  bottomPhoto,
  shoePhoto,
  wireframe,
  skinColor,
  hairColor,
  hairStyle,
  bodyWidth,
  bodyHeight,
}: {
  topColor: string;
  bottomColor: string;
  shoeColor: string;
  topPhoto?: string | null;
  bottomPhoto?: string | null;
  shoePhoto?: string | null;
  wireframe: boolean;
  skinColor: string;
  hairColor: string;
  hairStyle: HairStyle;
  bodyWidth: number;
  bodyHeight: number;
}) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (groupRef.current) {
      const t = state.clock.getElapsedTime();
      groupRef.current.position.y = -1.05 + Math.sin(t * 1.5) * 0.01;
      groupRef.current.rotation.y = Math.sin(t * 0.3) * 0.05;
    }
  });

  return (
    <group ref={groupRef} position={[0, -1.05, 0]} scale={[bodyWidth, bodyHeight, bodyWidth]}>
      <mesh position={[0, 2.08, 0]} castShadow>
        <sphereGeometry args={[0.19, 48, 40]} />
        <meshPhysicalMaterial color={skinColor} roughness={0.62} clearcoat={0.08} wireframe={wireframe} />
      </mesh>

      <mesh position={[0, 2.12, -0.005]} castShadow>
        <sphereGeometry args={[0.195, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.64]} />
        <meshPhysicalMaterial color={hairColor} roughness={0.78} wireframe={wireframe} />
      </mesh>
      {hairStyle === "long" && (
        <>
          <mesh position={[-0.15, 1.99, -0.045]} castShadow>
            <capsuleGeometry args={[0.065, 0.24, 8, 16]} />
            <meshPhysicalMaterial color={hairColor} roughness={0.78} wireframe={wireframe} />
          </mesh>
          <mesh position={[0.15, 1.99, -0.045]} castShadow>
            <capsuleGeometry args={[0.065, 0.24, 8, 16]} />
            <meshPhysicalMaterial color={hairColor} roughness={0.78} wireframe={wireframe} />
          </mesh>
        </>
      )}
      {hairStyle === "curly" &&
        [-0.13, -0.065, 0, 0.065, 0.13].map((x) => (
          <mesh key={x} position={[x, 2.24 - Math.abs(x) * 0.2, 0.025]} castShadow>
            <sphereGeometry args={[0.075, 16, 16]} />
            <meshPhysicalMaterial color={hairColor} roughness={0.78} wireframe={wireframe} />
          </mesh>
        ))}

      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 0.19, 2.08, 0]} castShadow>
            <sphereGeometry args={[0.04, 20, 16]} />
            <meshPhysicalMaterial color={skinColor} roughness={0.62} wireframe={wireframe} />
          </mesh>
          <mesh position={[side * 0.068, 2.11, 0.168]} castShadow>
            <sphereGeometry args={[0.028, 20, 16]} />
            <meshPhysicalMaterial color="#f4eee7" roughness={0.28} wireframe={wireframe} />
          </mesh>
          <mesh position={[side * 0.068, 2.11, 0.192]} castShadow>
            <sphereGeometry args={[0.014, 16, 12]} />
            <meshPhysicalMaterial color="#70503c" roughness={0.3} wireframe={wireframe} />
          </mesh>
          <mesh position={[side * 0.068, 2.11, 0.203]} castShadow>
            <sphereGeometry args={[0.007, 12, 10]} />
            <meshPhysicalMaterial color="#211a17" roughness={0.25} wireframe={wireframe} />
          </mesh>
          <mesh position={[side * 0.068, 2.15, 0.166]} rotation={[0, 0, side * -0.12]} castShadow>
            <capsuleGeometry args={[0.009, 0.045, 4, 8]} />
            <meshPhysicalMaterial color={hairColor} roughness={0.8} wireframe={wireframe} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 2.055, 0.188]} scale={[0.035, 0.05, 0.035]} castShadow>
        <sphereGeometry args={[1, 20, 16]} />
        <meshPhysicalMaterial color={skinColor} roughness={0.62} wireframe={wireframe} />
      </mesh>
      <mesh position={[0, 1.995, 0.17]} scale={[0.045, 0.009, 0.01]} castShadow>
        <sphereGeometry args={[1, 20, 12]} />
        <meshPhysicalMaterial color="#874f4b" roughness={0.7} wireframe={wireframe} />
      </mesh>

      <mesh position={[0, 1.86, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.08, 0.15, 20]} />
        <meshPhysicalMaterial color={skinColor} roughness={0.62} wireframe={wireframe} />
      </mesh>

      <mesh position={[0, 1.43, 0]} castShadow>
        <capsuleGeometry args={[0.29, 0.55, 16, 32]} />
        <GarmentMaterial color={topColor} photo={topPhoto} roughness={0.85} metalness={0.02} wireframe={wireframe} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 0.36, 1.47, 0]} rotation={[0, 0, side * 0.24]} castShadow>
          <capsuleGeometry args={[0.105, 0.44, 12, 24]} />
          <GarmentMaterial color={topColor} photo={topPhoto} roughness={0.85} wireframe={wireframe} />
        </mesh>
      ))}

      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 0.38, 0.87, 0]} castShadow>
            <capsuleGeometry args={[0.075, 0.55, 12, 24]} />
            <meshPhysicalMaterial color={skinColor} roughness={0.62} wireframe={wireframe} />
          </mesh>
          <mesh position={[side * 0.38, 0.52, 0.05]} castShadow>
            <sphereGeometry args={[0.06, 20, 16]} />
            <meshPhysicalMaterial color={skinColor} roughness={0.62} wireframe={wireframe} />
          </mesh>
          {[-1, 0, 1].map((finger) => (
            <mesh
              key={finger}
              position={[side * 0.38 + finger * 0.022, 0.455, 0.075]}
              rotation={[0, 0, finger * -0.12]}
              castShadow
            >
              <capsuleGeometry args={[0.012, 0.055, 4, 8]} />
              <meshPhysicalMaterial color={skinColor} roughness={0.62} wireframe={wireframe} />
            </mesh>
          ))}
        </group>
      ))}

      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 0.145, 0.49, 0]} castShadow>
            <capsuleGeometry args={[0.135, 0.71, 16, 32]} />
            <GarmentMaterial color={bottomColor} photo={bottomPhoto} roughness={0.9} metalness={0.01} wireframe={wireframe} />
          </mesh>
          <mesh position={[side * 0.15, -0.02, 0.07]} castShadow>
            <boxGeometry args={[0.23, 0.13, 0.4]} />
            <GarmentMaterial color={shoeColor} photo={shoePhoto} roughness={0.7} metalness={0.04} clearcoat={0.25} wireframe={wireframe} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/*  Defaults & opzioni                                                 */
/* ------------------------------------------------------------------ */

const DEFAULTS = {
  rotate: true,
  speed: 0.8,
  dist: 4.2,
  light: 2.4,
  lightPreset: "studio" as LightPreset,
  quality: "alta" as Quality,
  textures: true,
  wire: false,
  bg: "#f2f2ee",
  skin: "#c99372",
  hair: "#4a392f",
  hairStyle: "short" as HairStyle,
  bodyWidth: 1,
  bodyHeight: 1,
  tintStrength: 0,
  anim: "idle" as Anim,
  playing: true,
};

const BGS = [
  { v: "#f2f2ee", l: "PAPER" },
  { v: "#ffffff", l: "WHITE" },
  { v: "#0b0b0b", l: "INK" },
  { v: "#d8ff00", l: "VOLT" },
  { v: "#1a1a1a", l: "DARK" },
];

const SKIN_TONES = [
  { v: "#f1c7a5", l: "CHIARA" },
  { v: "#c99372", l: "MEDIA" },
  { v: "#9b6548", l: "OLIVASTRA" },
  { v: "#603b2c", l: "SCURA" },
];

const HAIR_COLORS = [
  { v: "#211a17", l: "NERO" },
  { v: "#4a392f", l: "CASTANO" },
  { v: "#b88145", l: "BIONDO" },
  { v: "#b94f3b", l: "ROSSO" },
];

const TINT_SWATCHES = ["#d8ff00", "#ff4fa3", "#4f7cff", "#ffb347", "#ff5e5e", "#3ddc84"];

const URL_RE = /^(https?:\/\/.+\.(glb|gltf)(\?.*)?|blob:.+)$/i;

/** Per il GLB personale la statura e il peso diventano moltiplicatori di scala (come nel vecchio editor). */
function legacyHeight(a?: AvatarConfig) {
  if (!a) return 1;
  const base = a.sex === "female" ? 165 : 178;
  return Math.min(1.12, Math.max(0.88, a.heightCm / base));
}
function legacyBuild(a?: AvatarConfig) {
  if (!a) return 1;
  const base = a.sex === "female" ? 60 : 75;
  return Math.min(1.18, Math.max(0.88, Math.sqrt(a.weightKg / base / (legacyHeight(a) ** 2))));
}

/* ------------------------------------------------------------------ */
/*  Viewer                                                             */
/* ------------------------------------------------------------------ */

export function AvatarViewer({
  topColor = "#1c1c1c",
  bottomColor = "#2e2e2e",
  shoeColor = "#d8ff00",
  topPhoto,
  bottomPhoto,
  shoePhoto,
  height = 350,
  background,
  controls = false,
  modelUrl,
  dress: dressProp,
  avatar,
}: {
  /** Personalizzazione dell'utente: pelle, capelli, altezza, corporatura. */
  avatar?: AvatarConfig;
  /** Colori dei capi indossati sul modello GLB (maglia, pantaloni, scarpe). null = lascia il capo originale. */
  dress?: DressColors;
  topColor?: string;
  bottomColor?: string;
  shoeColor?: string;
  topPhoto?: string | null;
  bottomPhoto?: string | null;
  shoePhoto?: string | null;
  height?: number | string;
  /** Colore di sfondo della scena (default chiaro). */
  background?: string;
  controls?: boolean;
  modelUrl?: string | null;
}) {
  const dress = useMemo<DressColors | undefined>(
    () =>
      avatar
        ? {
            ...dressProp,
            // Modello GLB personale: si mantengono i colori del file se l'utente non li ha mai cambiati.
            skin: avatar.keepModelColors ? null : avatar.skin,
            hair: avatar.keepModelColors ? null : avatar.hairColor,
            hairVisible: avatar.hairStyle !== "bald",
          }
        : dressProp,
    [dressProp, avatar],
  );
  const [rotate, setRotate] = useState(DEFAULTS.rotate);
  const [speed, setSpeed] = useState(DEFAULTS.speed);
  const [dist, setDist] = useState(DEFAULTS.dist);
  const [light, setLight] = useState(DEFAULTS.light);
  const [lightPreset, setLightPreset] = useState<LightPreset>(DEFAULTS.lightPreset);
  const [quality, setQuality] = useState<Quality>(DEFAULTS.quality);
  const [textures, setTextures] = useState(DEFAULTS.textures);
  const [wire, setWire] = useState(DEFAULTS.wire);
  const [bg, setBg] = useState(background ?? DEFAULTS.bg);
  const [skin, setSkin] = useState(DEFAULTS.skin);
  const [hair, setHair] = useState(DEFAULTS.hair);
  const [hairStyle, setHairStyle] = useState<HairStyle>(DEFAULTS.hairStyle);
  const [bodyWidth, setBodyWidth] = useState(DEFAULTS.bodyWidth);
  const [bodyHeight, setBodyHeight] = useState(DEFAULTS.bodyHeight);
  const [tint, setTint] = useState(topColor);
  const [tintStrength, setTintStrength] = useState(DEFAULTS.tintStrength);
  const [anim, setAnim] = useState<Anim>(DEFAULTS.anim);
  const [playing, setPlaying] = useState(DEFAULTS.playing);
  const [mode, setMode] = useState<Mode>(modelUrl ? "custom" : "soldier");
  const [customUrl, setCustomUrl] = useState<string | null>(modelUrl ?? null);
  const [urlDraft, setUrlDraft] = useState(modelUrl ?? "");
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const orbit = useRef<ComponentRef<typeof OrbitControls>>(null);
  const glRef = useRef<THREE.WebGLRenderer | null>(null);
  const hudRef = useRef<HTMLSpanElement | null>(null);
  const blobRef = useRef<string | null>(null);
  const { progress } = useProgress();

  const activeUrl =
    mode === "soldier" ? SOLDIER_URL : mode === "custom" ? customUrl : mode === "scan" ? HEAD_URL : null;
  const showMannequin = mode === "mannequin" || status === "error" || (mode === "custom" && !customUrl);
  const preset = LIGHTS[lightPreset];

  const onReady = useCallback(() => setStatus("ready"), []);
  const onError = useCallback((message: string) => {
    setStatus("error");
    setErrMsg(message);
  }, []);

  /* watchdog: se la rete non risponde, fallback senza bloccare la scena */
  useEffect(() => {
    if (mode === "mannequin" || (mode === "custom" && !customUrl)) return;
    const t = window.setTimeout(() => setStatus((s) => (s === "loading" ? "error" : s)), 15000);
    return () => window.clearTimeout(t);
  }, [mode, activeUrl, customUrl, attempt]);

  useEffect(() => {
    const c = orbit.current;
    if (!c) return;
    const direction = c.object.position.clone().sub(c.target).normalize();
    c.object.position.copy(c.target.clone().add(direction.multiplyScalar(dist)));
    c.update();
  }, [dist]);

  useEffect(
    () => () => {
      if (blobRef.current) URL.revokeObjectURL(blobRef.current);
    },
    [],
  );

  const changeMode = (v: Mode) => {
    setMode(v);
    setDist(v === "scan" ? 3.4 : 4.2);
    setStatus(v === "mannequin" ? "ready" : "loading");
    setErrMsg(null);
  };

  const retry = () => {
    setAttempt((a) => a + 1);
    setStatus("loading");
    setErrMsg(null);
  };

  const loadCustom = (url: string, label?: string) => {
    if (blobRef.current && blobRef.current !== url) {
      URL.revokeObjectURL(blobRef.current);
      blobRef.current = null;
    }
    if (url.startsWith("blob:")) blobRef.current = url;
    setCustomUrl(url);
    setUrlDraft(label ?? url);
    setMode("custom");
    setDist(4.2);
    setStatus("loading");
    setAttempt((a) => a + 1);
    setErrMsg(null);
  };

  const reset = () => {
    setRotate(DEFAULTS.rotate);
    setSpeed(DEFAULTS.speed);
    setDist(DEFAULTS.dist);
    setLight(DEFAULTS.light);
    setLightPreset(DEFAULTS.lightPreset);
    setQuality(DEFAULTS.quality);
    setTextures(DEFAULTS.textures);
    setWire(DEFAULTS.wire);
    setBg(background ?? DEFAULTS.bg);
    setSkin(DEFAULTS.skin);
    setHair(DEFAULTS.hair);
    setHairStyle(DEFAULTS.hairStyle);
    setBodyWidth(DEFAULTS.bodyWidth);
    setBodyHeight(DEFAULTS.bodyHeight);
    setTint(topColor);
    setTintStrength(DEFAULTS.tintStrength);
    setAnim(DEFAULTS.anim);
    setPlaying(DEFAULTS.playing);
    setCustomUrl(modelUrl ?? null);
    setUrlDraft(modelUrl ?? "");
    setMode(modelUrl ? "custom" : "soldier");
    setStatus("loading");
    setErrMsg(null);
    setAttempt((a) => a + 1);
    orbit.current?.reset();
  };

  const randomize = () => {
    const pick = <T,>(arr: readonly T[]) => arr[Math.floor(Math.random() * arr.length)];
    setBg(pick(BGS).v);
    setLightPreset(pick(Object.keys(LIGHTS) as LightPreset[]));
    setTint(pick(TINT_SWATCHES));
    setTintStrength(0.3 + Math.random() * 0.4);
    setAnim(pick(["idle", "walk", "run"] as Anim[]));
    setBodyWidth(0.9 + Math.random() * 0.25);
    setBodyHeight(0.92 + Math.random() * 0.16);
    setHairStyle(pick(["short", "long", "curly"] as HairStyle[]));
    setSpeed(0.4 + Math.random() * 1.6);
    setRotate(true);
    setPlaying(true);
  };

  const exportPng = () => {
    const gl = glRef.current;
    if (!gl) return;
    const a = document.createElement("a");
    a.href = gl.domElement.toDataURL("image/png");
    a.download = `avatar-${mode}-${Date.now()}.png`;
    a.click();
  };

  const urlValid = URL_RE.test(urlDraft.trim());
  const animDisabled = mode === "scan" || mode === "mannequin" || status === "error";

  return (
    <div className="avatar-wrap">
      <div className="avatar-canvas" style={{ height }}>
        <Canvas
          shadows={quality === "alta"}
          dpr={quality === "alta" ? [1, 2] : [1, 1.25]}
          camera={{ position: [0, 0.85, 4.2], fov: 37 }}
          gl={{ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" }}
          onCreated={({ gl }) => {
            glRef.current = gl;
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            gl.toneMappingExposure = 1.05;
          }}
        >
          <color attach="background" args={[bg]} />
          <fog attach="fog" args={[bg, 7, 13]} />
          <ambientLight intensity={preset.amb * (light / 2.4)} />
          <directionalLight
            position={[5, 8, 5]}
            intensity={light}
            color={preset.key}
            castShadow
            shadow-mapSize-width={2048}
            shadow-mapSize-height={2048}
            shadow-camera-far={20}
            shadow-camera-left={-5}
            shadow-camera-right={5}
            shadow-camera-top={5}
            shadow-camera-bottom={-5}
          />
          <directionalLight position={[-3, 4, -3]} intensity={0.7} color={preset.rim} />
          <pointLight position={[0, 3, 3]} intensity={0.9} color={preset.fill} />
          <SafeEnv key={lightPreset} preset={preset.env} />

          {!showMannequin && (
            <ModelBoundary key={`${mode}-${activeUrl}-${attempt}`} fallback={null} onError={onError}>
              <Suspense fallback={null}>
                {mode === "soldier" && (
                  <RealisticFigure
                    url={SOLDIER_URL}
                    targetHeight={1.85}
                    rotateY={Math.PI}
                    anim={anim}
                    playing={playing}
                    textures={textures}
                    wire={wire}
                    tint={tint}
                    tintStrength={tintStrength}
                    bodyWidth={bodyWidth}
                    bodyHeight={bodyHeight}
                    onReady={onReady}
                  />
                )}
                {mode === "custom" && customUrl && (
                  <RealisticFigure
                    url={customUrl}
                    targetHeight={1.8}
                    rotateY={0}
                    anim={anim}
                    playing={playing}
                    textures={textures}
                    wire={wire}
                    tint={tint}
                    tintStrength={tintStrength}
                    bodyWidth={bodyWidth * legacyBuild(avatar)}
                    bodyHeight={bodyHeight * legacyHeight(avatar)}
                    dress={dress}
                    onReady={onReady}
                  />
                )}
                {mode === "scan" && (
                  <ScanHead
                    textures={textures}
                    wire={wire}
                    tint={tint}
                    tintStrength={tintStrength}
                    bodyWidth={bodyWidth}
                    bodyHeight={bodyHeight}
                    onReady={onReady}
                  />
                )}
              </Suspense>
            </ModelBoundary>
          )}

          {showMannequin && (
            <AvatarModel
              topColor={topColor}
              bottomColor={bottomColor}
              shoeColor={shoeColor}
              topPhoto={textures ? topPhoto : null}
              bottomPhoto={textures ? bottomPhoto : null}
              shoePhoto={textures ? shoePhoto : null}
              wireframe={wire}
              skinColor={skin}
              hairColor={hair}
              hairStyle={hairStyle}
              bodyWidth={bodyWidth}
              bodyHeight={bodyHeight}
            />
          )}

          <ContactShadows
            key={`${mode}-${anim}-${wire}-${bodyWidth.toFixed(2)}-${bodyHeight.toFixed(2)}-${attempt}`}
            position={[0, -1.07, 0]}
            opacity={0.5}
            scale={5}
            blur={2.4}
            far={2.2}
            resolution={512}
            frames={1}
          />
          <PerfHud hudRef={hudRef} />
          <OrbitControls
            ref={orbit}
            enablePan={false}
            enableDamping
            dampingFactor={0.08}
            autoRotate={controls ? rotate : false}
            autoRotateSpeed={speed}
            minPolarAngle={Math.PI / 3}
            maxPolarAngle={Math.PI / 1.7}
            minDistance={2.4}
            maxDistance={6.5}
          />
        </Canvas>

        {status === "loading" && mode !== "mannequin" && (
          <div className="av-overlay" role="status" aria-live="polite">
            <div className="av-ring" />
            <div className="av-pct">{progress > 0 ? `${Math.round(progress)}%` : "…"}</div>
            <div className="av-oload">CARICAMENTO MODELLO REALE</div>
          </div>
        )}

        {status === "error" && (
          <div className="av-chip av-chip-error" title={errMsg ?? undefined}>
            <span>MODELLO NON RAGGIUNGIBILE · FALLBACK ATTIVO</span>
            {controls && (
              <button type="button" className="av-retry" onClick={retry}>
                RIPROVA
              </button>
            )}
          </div>
        )}

        {controls && (
          <>
            <div className="av-chip av-chip-mode">{MODE_LABEL[mode]}</div>
            <span className="av-hud" ref={hudRef}>
              — FPS
            </span>
          </>
        )}
      </div>

      {controls && (
        <div className="viewer-controls">
          <label className="vc-item">
            <span>MODELLO</span>
            <select aria-label="Modello avatar" value={mode} onChange={(e) => changeMode(e.target.value as Mode)}>
              <option value="soldier">FIGURA PBR</option>
              <option value="scan">SCAN VOLTO</option>
              <option value="mannequin">MANNEQUIN</option>
              <option value="custom" disabled={!customUrl}>
                CUSTOM GLB
              </option>
            </select>
          </label>

          <label className="vc-item">
            <span>ANIMAZIONE</span>
            <select
              aria-label="Animazione"
              value={anim}
              disabled={animDisabled}
              onChange={(e) => setAnim(e.target.value as Anim)}
            >
              <option value="idle">IDLE</option>
              <option value="walk">WALK</option>
              <option value="run">RUN</option>
            </select>
          </label>

          <label className="vc-item">
            <span>PLAY</span>
            <button
              type="button"
              className={`vc-toggle ${playing ? "on" : ""}`}
              disabled={animDisabled}
              onClick={() => setPlaying((v) => !v)}
              aria-pressed={playing}
            >
              {playing ? "ON" : "OFF"}
            </button>
          </label>

          <label className="vc-item">
            <span>QUALITÀ</span>
            <select aria-label="Qualità rendering" value={quality} onChange={(e) => setQuality(e.target.value as Quality)}>
              <option value="alta">ALTA</option>
              <option value="eco">ECO</option>
            </select>
          </label>

          <label className="vc-item">
            <span>PRESET LUCE</span>
            <select
              aria-label="Preset illuminazione"
              value={lightPreset}
              onChange={(e) => setLightPreset(e.target.value as LightPreset)}
            >
              {(Object.keys(LIGHTS) as LightPreset[]).map((k) => (
                <option key={k} value={k}>
                  {LIGHTS[k].label}
                </option>
              ))}
            </select>
          </label>

          <label className="vc-item">
            <span>LUCE {light.toFixed(1)}</span>
            <input
              aria-label="Intensità luce"
              type="range"
              min={0.5}
              max={3.5}
              step={0.1}
              value={light}
              onChange={(e) => setLight(Number(e.target.value))}
            />
          </label>

          <label className="vc-item">
            <span>ROTAZIONE</span>
            <button
              type="button"
              className={`vc-toggle ${rotate ? "on" : ""}`}
              onClick={() => setRotate((v) => !v)}
              aria-pressed={rotate}
            >
              {rotate ? "ON" : "OFF"}
            </button>
          </label>

          <label className="vc-item">
            <span>VELOCITÀ {speed.toFixed(1)}</span>
            <input
              aria-label="Velocità rotazione"
              type="range"
              min={0.2}
              max={3}
              step={0.1}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
            />
          </label>

          <label className="vc-item">
            <span>DISTANZA {dist.toFixed(1)}</span>
            <input
              aria-label="Distanza camera"
              type="range"
              min={2.4}
              max={6.5}
              step={0.1}
              value={dist}
              onChange={(e) => setDist(Number(e.target.value))}
            />
          </label>

          <label className="vc-item">
            <span>ALTEZZA {bodyHeight.toFixed(2)}</span>
            <input
              aria-label="Altezza avatar"
              type="range"
              min={0.88}
              max={1.12}
              step={0.01}
              value={bodyHeight}
              onChange={(e) => setBodyHeight(Number(e.target.value))}
            />
          </label>

          <label className="vc-item">
            <span>FISICITÀ {bodyWidth.toFixed(2)}</span>
            <input
              aria-label="Fisicità avatar"
              type="range"
              min={0.82}
              max={1.2}
              step={0.01}
              value={bodyWidth}
              onChange={(e) => setBodyWidth(Number(e.target.value))}
            />
          </label>

          {mode !== "mannequin" && (
            <>
              <label className="vc-item">
                <span>TINTA OUTFIT</span>
                <input aria-label="Tinta outfit" type="color" value={tint} onChange={(e) => setTint(e.target.value)} />
              </label>
              <label className="vc-item">
                <span>INTENSITÀ {tintStrength.toFixed(2)}</span>
                <input
                  aria-label="Intensità tinta"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={tintStrength}
                  onChange={(e) => setTintStrength(Number(e.target.value))}
                />
              </label>
            </>
          )}

          {mode === "mannequin" && (
            <>
              <label className="vc-item">
                <span>PELLE</span>
                <select aria-label="Tonalità della pelle" value={skin} onChange={(e) => setSkin(e.target.value)}>
                  {SKIN_TONES.map((t) => (
                    <option key={t.v} value={t.v}>
                      {t.l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="vc-item">
                <span>CAPELLI</span>
                <select aria-label="Stile dei capelli" value={hairStyle} onChange={(e) => setHairStyle(e.target.value as HairStyle)}>
                  <option value="short">CORTI</option>
                  <option value="long">LUNGHI</option>
                  <option value="curly">RICCI</option>
                </select>
              </label>
              <label className="vc-item">
                <span>COLORE CAPELLI</span>
                <select aria-label="Colore dei capelli" value={hair} onChange={(e) => setHair(e.target.value)}>
                  {HAIR_COLORS.map((t) => (
                    <option key={t.v} value={t.v}>
                      {t.l}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}

          <label className="vc-item">
            <span>TEXTURE</span>
            <button
              type="button"
              className={`vc-toggle ${textures ? "on" : ""}`}
              onClick={() => setTextures((v) => !v)}
              aria-pressed={textures}
            >
              {textures ? "PBR" : "CLAY"}
            </button>
          </label>

          <label className="vc-item">
            <span>WIREFRAME</span>
            <button
              type="button"
              className={`vc-toggle ${wire ? "on" : ""}`}
              onClick={() => setWire((v) => !v)}
              aria-pressed={wire}
            >
              {wire ? "ON" : "OFF"}
            </button>
          </label>

          <label className="vc-item">
            <span>SFONDO</span>
            <select aria-label="Sfondo avatar" value={bg} onChange={(e) => setBg(e.target.value)}>
              {BGS.map((b) => (
                <option key={b.v} value={b.v}>
                  {b.l}
                </option>
              ))}
            </select>
          </label>

          <div className="vc-item vc-url">
            <span>GLB URL</span>
            <input
              aria-label="URL modello GLB"
              type="text"
              placeholder="https://models.readyplayer.me/….glb"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && urlValid) loadCustom(urlDraft.trim());
              }}
            />
            <button type="button" className="vc-btn" disabled={!urlValid} onClick={() => loadCustom(urlDraft.trim())}>
              CARICA
            </button>
          </div>

          <label className="vc-item vc-file">
            <span>DA FILE</span>
            <span className="vc-filebtn">
              SFOGLIA .GLB…
              <input
                type="file"
                accept=".glb,model/gltf-binary"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) loadCustom(URL.createObjectURL(f), f.name);
                  e.target.value = "";
                }}
              />
            </span>
          </label>

          <div className="vc-hint">
            Per un avatar fotorealistico identico a una persona vera: genera un GLB con Ready Player Me o Avaturn (da
            selfie) e incollalo qui, oppure passa la prop <code>modelUrl</code>.
          </div>

          <div className="vc-actions">
            <button type="button" className="btn btn-primary vc-reset" onClick={reset}>
              RESET
            </button>
            <button type="button" className="vc-btn vc-random" onClick={randomize}>
              RANDOM
            </button>
            <button type="button" className="vc-btn vc-export" onClick={exportPng}>
              ESPORTA PNG
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default AvatarViewer;