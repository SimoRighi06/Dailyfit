/**
 * Dati del corpo parametrico (public/avatar/fitday-human.dat).
 *
 * Il file nasce dalla base mesh e dai target di MakeHuman (licenza CC0, vedi public/avatar/LICENSE.txt):
 * posizioni neutre + "morph" sparsi (sesso, peso, muscoli, altezza, viso) + attributi per vertice
 * (regione del corpo, pesi della posa, maschere di labbra/sopracciglia/barba).
 * Lo script che lo genera è scripts/avatar/build_human.py.
 */

export type PartName = "body" | "tights" | "hair" | "eyeL" | "eyeR" | "lashes";

type Section = { offset: number; length: number; type: string };
type Header = {
  version: number;
  vertexCount: number;
  positions: Section;
  parts: Record<PartName, Section>;
  morphs: { name: string; scale: number; index: Section; delta: Section }[];
  joints: Record<string, number[]>;
  attributes: Record<"kind" | "limbT" | "torsoT" | "armW" | "foreW" | "neckR" | "ear" | "lips" | "brows" | "beard", Section>;
};

export type Morph = { index: Uint16Array; delta: Int16Array; scale: number };

export type HumanData = {
  count: number;
  base: Float32Array;
  parts: Record<PartName, Uint32Array>;
  morphs: Map<string, Morph>;
  joints: Record<string, number[]>;
  /** 0 tronco · 1/2 braccio sx/dx · 3/4 gamba sx/dx · 5 testa e collo */
  kind: Uint8Array;
  /** Lungo l'arto: braccio 0 spalla → 1 gomito → 2 polso; gamba 0 anca → 1 ginocchio → 2 caviglia → 3 punta. -1 se tronco. */
  limbT: Float32Array;
  /** Altezza nel tronco: 0 cavallo → 1 base del collo. */
  torsoT: Float32Array;
  armW: Float32Array;
  foreW: Float32Array;
  /** Distanza orizzontale (dm, mesh neutra) dall'asse del collo. */
  neckR: Float32Array;
  ear: Uint8Array;
  lips: Uint8Array;
  brows: Uint8Array;
  beard: Uint8Array;
};

/** Cambiare la versione ogni volta che si rigenera il file (è in cache per un anno). */
export const HUMAN_DATA_URL = "/avatar/fitday-human.dat?v=1";

let pending: Promise<HumanData> | null = null;

async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(buf, 0, 2);
  // Se un proxy/CDN ha già decompresso il file, i byte non iniziano con la firma gzip.
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buf;
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

function view(buf: ArrayBuffer, base: number, s: Section) {
  const at = base + s.offset;
  switch (s.type) {
    case "float32": return new Float32Array(buf, at, s.length);
    case "uint32": return new Uint32Array(buf, at, s.length);
    case "uint16": return new Uint16Array(buf, at, s.length);
    case "int16": return new Int16Array(buf, at, s.length);
    case "uint8": return new Uint8Array(buf, at, s.length);
    default: throw new Error(`Tipo sezione sconosciuto: ${s.type}`);
  }
}

export function parseHumanData(raw: ArrayBuffer): HumanData {
  const len = new DataView(raw).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, len))) as Header;
  if (header.version !== 1) throw new Error("Versione dati avatar non supportata");
  const base = 4 + len;
  const parts = {} as Record<PartName, Uint32Array>;
  for (const [k, s] of Object.entries(header.parts)) parts[k as PartName] = view(raw, base, s) as Uint32Array;
  const morphs = new Map<string, Morph>();
  for (const m of header.morphs) {
    morphs.set(m.name, { index: view(raw, base, m.index) as Uint16Array, delta: view(raw, base, m.delta) as Int16Array, scale: m.scale });
  }
  const a = header.attributes;
  return {
    count: header.vertexCount,
    base: view(raw, base, header.positions) as Float32Array,
    parts,
    morphs,
    joints: header.joints,
    kind: view(raw, base, a.kind) as Uint8Array,
    limbT: view(raw, base, a.limbT) as Float32Array,
    torsoT: view(raw, base, a.torsoT) as Float32Array,
    armW: view(raw, base, a.armW) as Float32Array,
    foreW: view(raw, base, a.foreW) as Float32Array,
    neckR: view(raw, base, a.neckR) as Float32Array,
    ear: view(raw, base, a.ear) as Uint8Array,
    lips: view(raw, base, a.lips) as Uint8Array,
    brows: view(raw, base, a.brows) as Uint8Array,
    beard: view(raw, base, a.beard) as Uint8Array,
  };
}

/** Scarica e decodifica i dati una sola volta per sessione (anche se più avatar sono in pagina). */
export function loadHumanData(url = HUMAN_DATA_URL): Promise<HumanData> {
  pending ??= (async () => {
    const res = await fetch(url, { cache: "force-cache" });
    if (!res.ok) throw new Error(`Avatar non disponibile (${res.status})`);
    return parseHumanData(await gunzip(await res.arrayBuffer()));
  })().catch((e) => {
    pending = null;
    throw e;
  });
  return pending;
}
