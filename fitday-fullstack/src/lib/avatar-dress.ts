import * as THREE from "three";

/**
 * "Veste" il modello Avaturn (public/model.glb) con i colori dei capi del guardaroba.
 *
 * Il modello ha due mesh di abbigliamento:
 *   - avaturn_look_*   → maglia + pantaloni in un'unica mesh/texture
 *   - avaturn_shoes_*  → scarpe
 * Per separare maglia e pantaloni ogni vertice riceve un attributo `aSlot` (0 = sopra, 1 = sotto),
 * calcolato dall'altezza e, nella fascia della cintura, dal colore della texture originale
 * (camicia chiara, jeans blu). Lo shader sostituisce il colore del tessuto con quello del capo
 * mantenendo pieghe e ombre della texture (luminanza normalizzata).
 */

export type DressColors = { top?: string | null; bottom?: string | null; shoes?: string | null };

type DressUniforms = {
  uTop: { value: THREE.Color };
  uBottom: { value: THREE.Color };
  uTopOn: { value: number };
  uBottomOn: { value: number };
  uMeanTop: { value: number };
  uMeanBottom: { value: number };
};

export type DressHandle = { look?: DressUniforms; shoes?: DressUniforms };

const cache = new WeakMap<THREE.Object3D, DressHandle>();

const WAIST_LOW = 0.97; // sotto: sicuramente pantaloni
const WAIST_HIGH = 1.1; // sopra: sicuramente maglia

function srgbToLinear(c: number) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function readTexture(map: THREE.Texture | null): { data: Uint8ClampedArray; w: number; h: number } | null {
  const img = map?.image as CanvasImageSource & { width: number; height: number } | undefined;
  if (!img || !img.width || !img.height) return null;
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0);
  return { data: ctx.getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height };
}

function makeUniforms(): DressUniforms {
  return {
    uTop: { value: new THREE.Color("#ffffff") },
    uBottom: { value: new THREE.Color("#ffffff") },
    uTopOn: { value: 0 },
    uBottomOn: { value: 0 },
    uMeanTop: { value: 0.5 },
    uMeanBottom: { value: 0.5 },
  };
}

function patchMaterial(material: THREE.MeshStandardMaterial, u: DressUniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aSlot;\nvarying float vSlot;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSlot = aSlot;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying float vSlot;
uniform vec3 uTop; uniform vec3 uBottom;
uniform float uTopOn; uniform float uBottomOn;
uniform float uMeanTop; uniform float uMeanBottom;`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
#ifdef USE_MAP
{
  float isBottom = step(0.5, vSlot);
  float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float mean = mix(uMeanTop, uMeanBottom, isBottom);
  vec3 garment = mix(uTop, uBottom, isBottom);
  float on = mix(uTopOn, uBottomOn, isBottom);
  vec3 dressed = garment * clamp(lum / max(mean, 0.01), 0.3, 1.7);
  diffuseColor.rgb = mix(diffuseColor.rgb, dressed, on);
}
#endif`,
      );
  };
  material.customProgramCacheKey = () => "fitday-dress";
  material.needsUpdate = true;
}

/** Prepara (una sola volta per scena) le mesh vestibili e restituisce le uniform da aggiornare. */
export function prepareDress(scene: THREE.Object3D): DressHandle {
  const cached = cache.get(scene);
  if (cached) return cached;
  const handle: DressHandle = {};

  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const name = mesh.name.toLowerCase();
    const isLook = name.includes("look");
    const isShoes = name.includes("shoes");
    if (!isLook && !isShoes) return;
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
    if (!material?.isMeshStandardMaterial) return;

    const geo = mesh.geometry;
    const pos = geo.getAttribute("position");
    const uv = geo.getAttribute("uv");
    const tex = readTexture(material.map);
    const slots = new Float32Array(pos.count);
    const sum = [0, 0];
    const count = [0, 0];

    for (let i = 0; i < pos.count; i++) {
      let lum = 0.5;
      let bluish = false;
      if (tex && uv) {
        const x = Math.min(tex.w - 1, Math.max(0, Math.floor(uv.getX(i) * tex.w)));
        const y = Math.min(tex.h - 1, Math.max(0, Math.floor(uv.getY(i) * tex.h)));
        const o4 = (y * tex.w + x) * 4;
        const r = tex.data[o4], g = tex.data[o4 + 1], b = tex.data[o4 + 2];
        bluish = b - r > 25;
        lum = 0.2126 * srgbToLinear(r / 255) + 0.7152 * srgbToLinear(g / 255) + 0.0722 * srgbToLinear(b / 255);
      }
      let slot = 0;
      if (isLook) {
        const h = pos.getY(i);
        slot = h < WAIST_LOW ? 1 : h > WAIST_HIGH ? 0 : bluish ? 1 : 0;
      }
      slots[i] = slot;
      sum[slot] += lum;
      count[slot]++;
    }
    geo.setAttribute("aSlot", new THREE.BufferAttribute(slots, 1));

    const u = makeUniforms();
    u.uMeanTop.value = count[0] ? sum[0] / count[0] : 0.5;
    u.uMeanBottom.value = count[1] ? sum[1] / count[1] : 0.5;
    patchMaterial(material, u);
    if (isLook) handle.look = u;
    else handle.shoes = u;
  });

  cache.set(scene, handle);
  return handle;
}

export function applyDress(handle: DressHandle, colors: DressColors) {
  const set = (u: DressUniforms | undefined, which: "top" | "bottom", color: string | null | undefined) => {
    if (!u) return;
    const on = which === "top" ? u.uTopOn : u.uBottomOn;
    const target = which === "top" ? u.uTop : u.uBottom;
    if (color) { target.value.set(color); on.value = 1; } else on.value = 0;
  };
  set(handle.look, "top", colors.top);
  set(handle.look, "bottom", colors.bottom);
  set(handle.shoes, "top", colors.shoes);
}

/** I materiali vestiti non devono ricevere la tinta globale del viewer. */
export function isDressable(material: THREE.Material, handle: DressHandle) {
  return material.customProgramCacheKey?.() === "fitday-dress" && Boolean(handle.look || handle.shoes);
}
