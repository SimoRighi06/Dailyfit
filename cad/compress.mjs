// Comprime i modelli dell'avatar (posizioni a 16 bit, normali a 8 bit, codifica meshopt).
// Dopo aver esportato da Blender in public/avatar:  node cad/compress.mjs   (dalla radice del repo)
// poi alzare la versione in fitday-fullstack/src/lib/avatar/glb-avatar-morphs.ts. I file già compressi vengono saltati.
// Ogni nodo riceve una scala: src/lib/avatar/load-glb.ts la riapplica ai vertici, quindi il resto del codice lavora in metri.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const app = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fitday-fullstack");
const { MeshoptEncoder: encoder } = await import(pathToFileURL(createRequire(path.join(app, "package.json")).resolve("meshoptimizer")).href);
await encoder.ready;

const EXT = "EXT_meshopt_compression";
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };

function compress(file) {
  const glb = fs.readFileSync(file);
  const jsonLength = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString("utf8"));
  if (json.extensionsUsed?.includes(EXT)) return false;
  if (json.images || json.skins || json.animations || json.extensionsUsed) throw new Error(`${file}: contenuto non previsto`);
  const bin = glb.subarray(28 + jsonLength);

  const slice = (view, offset, type, count) => {
    const v = json.bufferViews[view], T = TYPES[type];
    if (v.byteStride) throw new Error(`${file}: dati intercalati non previsti`);
    const start = (v.byteOffset ?? 0) + (offset ?? 0);
    return new T(new Uint8Array(bin.subarray(start, start + count * T.BYTES_PER_ELEMENT)).buffer);
  };
  const read = (a) => {
    const k = SIZE[a.type];
    const data = a.bufferView === undefined ? new TYPES[a.componentType](a.count * k) : slice(a.bufferView, a.byteOffset, a.componentType, a.count * k);
    if (a.sparse) {
      const { count, indices, values } = a.sparse;
      const at = slice(indices.bufferView, indices.byteOffset, indices.componentType, count);
      const v = slice(values.bufferView, values.byteOffset, a.componentType, count * k);
      at.forEach((i, n) => { for (let e = 0; e < k; e++) data[i * k + e] = v[n * k + e]; });
    }
    return data;
  };

  const accessors = [], views = [], chunks = [], done = new Map();
  let packed = 0, unpacked = 0;
  const add = (key, make) => {
    if (!done.has(key)) {
      const { accessor, bytes, count, stride, mode, target } = make();
      const encoded = mode === "TRIANGLES" ? encoder.encodeIndexBuffer(bytes, count, stride) : encoder.encodeVertexBuffer(bytes, count, stride);
      const view = { buffer: 1, byteOffset: unpacked, byteLength: count * stride, target };
      if (mode !== "TRIANGLES") view.byteStride = stride;
      view.extensions = { [EXT]: { buffer: 0, byteOffset: packed, byteLength: encoded.length, byteStride: stride, count, mode } };
      const chunk = Buffer.alloc(Math.ceil(encoded.length / 4) * 4);
      chunk.set(encoded);
      chunks.push(chunk);
      packed += chunk.length;
      unpacked += Math.ceil((count * stride) / 4) * 4;
      done.set(key, accessors.push({ ...accessor, bufferView: views.push(view) - 1, count }) - 1);
    }
    return done.get(key);
  };
  const vector = (index, scale, normal) => add(`${index}/${scale}/${normal}`, () => {
    const a = json.accessors[index];
    if (a.componentType !== 5126 || a.type !== "VEC3") throw new Error(`${file}: attributo non previsto`);
    const data = read(a), T = normal ? Int8Array : Int16Array, max = normal ? 127 : 32767;
    const out = new T(a.count * 4);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < a.count; i++) for (let e = 0; e < 3; e++) {
      const v = Math.max(-max, Math.min(max, Math.round((data[i * 3 + e] / scale) * max)));
      out[i * 4 + e] = v;
      lo[e] = Math.min(lo[e], v); hi[e] = Math.max(hi[e], v);
    }
    const accessor = { componentType: normal ? 5120 : 5122, normalized: true, type: "VEC3", ...(normal ? {} : { min: lo, max: hi }) };
    return { accessor, bytes: new Uint8Array(out.buffer), count: a.count, stride: normal ? 4 : 8, mode: "ATTRIBUTES", target: 34962 };
  });
  const plain = (index) => add(`${index}`, () => {
    const a = json.accessors[index], data = read(a), stride = SIZE[a.type] * data.BYTES_PER_ELEMENT;
    if (stride % 4) throw new Error(`${file}: passo ${stride} non previsto`);
    return { accessor: { componentType: a.componentType, normalized: a.normalized, type: a.type }, bytes: new Uint8Array(data.buffer), count: a.count, stride, mode: "ATTRIBUTES", target: 34962 };
  });
  const triangles = (index) => add(`i${index}`, () => {
    const a = json.accessors[index], data = read(a);
    return { accessor: { componentType: a.componentType, type: "SCALAR" }, bytes: new Uint8Array(data.buffer), count: a.count, stride: data.BYTES_PER_ELEMENT, mode: "TRIANGLES", target: 34963 };
  });

  const scales = json.meshes.map((mesh) => {
    let scale = 0;
    for (const p of mesh.primitives) for (const t of [p.attributes, ...(p.targets ?? [])]) for (const v of read(json.accessors[t.POSITION])) scale = Math.max(scale, Math.abs(v));
    return scale;
  });
  json.meshes.forEach((mesh, m) => {
    for (const p of mesh.primitives) {
      if ((p.mode ?? 4) !== 4) throw new Error(`${file}: solo triangoli`);
      for (const name of Object.keys(p.attributes)) {
        const index = p.attributes[name];
        p.attributes[name] = name === "POSITION" ? vector(index, scales[m], false) : name === "NORMAL" ? vector(index, 1, true) : plain(index);
      }
      for (const t of p.targets ?? []) {
        if (Object.keys(t).join() !== "POSITION") throw new Error(`${file}: shape key non prevista`);
        t.POSITION = vector(t.POSITION, scales[m], false);
      }
      p.indices = triangles(p.indices);
    }
  });
  for (const node of json.nodes) {
    if (node.mesh === undefined) continue;
    if (node.scale || node.matrix || node.children) throw new Error(`${file}: nodo non previsto`);
    node.scale = [scales[node.mesh], scales[node.mesh], scales[node.mesh]];
  }
  json.accessors = accessors;
  json.bufferViews = views;
  json.buffers = [{ byteLength: packed }, { byteLength: unpacked, extensions: { [EXT]: { fallback: true } } }];
  json.extensionsUsed = json.extensionsRequired = [EXT, "KHR_mesh_quantization"];

  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(20), binHeader = Buffer.alloc(8);
  header.write("glTF", 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + text.length + packed, 8);
  header.writeUInt32LE(text.length, 12);
  header.write("JSON", 16);
  binHeader.writeUInt32LE(packed, 0);
  binHeader.write("BIN\0", 4);
  fs.writeFileSync(file, Buffer.concat([header, text, binHeader, ...chunks]));
  return true;
}

const folder = path.join(app, "public", "avatar");
for (const name of fs.readdirSync(folder).filter((f) => f.endsWith(".glb"))) {
  const file = path.join(folder, name), before = fs.statSync(file).size;
  if (compress(file)) console.log(name.padEnd(28), Math.round(before / 1024), "->", Math.round(fs.statSync(file).size / 1024), "KB");
}
