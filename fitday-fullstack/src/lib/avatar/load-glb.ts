import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/** Riporta un attributo compresso a numeri normali, moltiplicati per la scala del nodo. Ciclo diretto: sono centinaia di migliaia di valori. */
function toFloat(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, scale: number) {
  const interleaved = a instanceof THREE.InterleavedBufferAttribute;
  const source = interleaved ? a.data.array : a.array;
  const step = interleaved ? a.data.stride : a.itemSize;
  const unit = scale * (a.normalized ? THREE.MathUtils.denormalize(1, source as Int16Array) : 1);
  const out = new Float32Array(a.count * 3);
  for (let i = 0, from = interleaved ? a.offset : 0, to = 0; i < a.count; i++, from += step, to += 3) {
    out[to] = source[from] * unit;
    out[to + 1] = source[from + 1] * unit;
    out[to + 2] = source[from + 2] * unit;
  }
  return new THREE.BufferAttribute(out, 3);
}

/** I modelli sono compressi (cad/compress.mjs): qui tornano in metri, con i nodi senza scala, come li esporta Blender. */
export function expandScene(scene: THREE.Object3D) {
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    // Più materiali = un gruppo con la scala e una mesh per materiale.
    const scale = mesh.scale.x * (mesh.parent && mesh.parent !== scene ? mesh.parent.scale.x : 1);
    const g = mesh.geometry;
    g.setAttribute("position", toFloat(g.getAttribute("position"), scale));
    if (g.hasAttribute("normal")) g.setAttribute("normal", toFloat(g.getAttribute("normal"), 1));
    if (g.morphAttributes.position) g.morphAttributes.position = g.morphAttributes.position.map((a) => toFloat(a, scale) as typeof a);
    // Il caricatore li ha già ricavati dal file: ricalcolarli con tutte le shape key blocca i telefoni.
    g.boundingBox?.min.multiplyScalar(scale);
    g.boundingBox?.max.multiplyScalar(scale);
    if (g.boundingSphere) {
      g.boundingSphere.center.multiplyScalar(scale);
      g.boundingSphere.radius *= scale;
    }
  });
  scene.traverse((o) => o.scale.setScalar(1));
  return scene;
}

export async function loadGlb(url: string): Promise<THREE.Object3D> {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  return expandScene(scene);
}
