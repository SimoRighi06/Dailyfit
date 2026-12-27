import type { Mask, Point } from "./tshirt-warp";

/**
 * Punti di riferimento sulle foto di felpe (maniche lunghe) e pantaloni, per adattarle ai modelli 3D di cad/wardrobe.
 * Come per le magliette: se la sagoma non è riconoscibile si usano le posizioni di un capo "tipo".
 */

type Run = [start: number, end: number];

function rowRuns({ data, width: W }: Mask, y: number): Run[] {
  const min = Math.max(2, W * 0.012);
  const runs: Run[] = [];
  let s = -1;
  for (let x = 0; x <= W; x++) {
    const on = x < W && data[y * W + x] > 0;
    if (on && s < 0) s = x;
    if (!on && s >= 0) {
      if (x - s >= min) runs.push([s, x - 1]);
      s = -1;
    }
  }
  return runs;
}

const median = (v: number[]) => v.slice().sort((a, b) => a - b)[v.length >> 1];

// Felpa stesa con le maniche lungo i fianchi. Stesso ordine dei 16 punti di tshirt-warp.ts.
const TYPICAL_SWEAT: Point[] = [
  [0.4, 0.06], [0.6, 0.06], [0.5, 0.12], [0.27, 0.12], [0.73, 0.12], [0.02, 0.86], [0.14, 0.9], [0.98, 0.86], [0.86, 0.9],
  [0.25, 0.38], [0.75, 0.38], [0.24, 0.68], [0.76, 0.68], [0.24, 0.97], [0.76, 0.97], [0.5, 0.97],
];

/** Felpe: le maniche possono essere distese o lungo i fianchi. `hood` = il cappuccio sta sopra al collo. */
export function findSweatPoints(mask: Mask, hood: boolean): Point[] {
  const { data, width: W, height: H } = mask;
  const typical = () => TYPICAL_SWEAT.map(([x, y]): Point => [x * W, y * H]);

  // busto: il tratto centrale delle righe basse, preferendo quelle in cui le maniche sono staccate
  const split: Run[] = [], whole: Run[] = [];
  for (let y = Math.round(H * 0.5); y < H * 0.93; y++) {
    const runs = rowRuns(mask, y);
    const i = runs.findIndex(([a, b]) => a <= W / 2 && b >= W / 2);
    if (i < 0) continue;
    if (i > 0 && i < runs.length - 1) split.push(runs[i]);
    whole.push(runs[i]);
  }
  if (!whole.length) return typical();
  const body = split.length > H * 0.06 ? split : whole;
  const tl = median(body.map((r) => r[0])), tr = median(body.map((r) => r[1])), tw = tr - tl;
  if (tw < W * 0.25 || tl < W * 0.06 || W - 1 - tr < W * 0.06) return typical(); // maniche non distinguibili
  const cx = (tl + tr) / 2;

  const top = (x: number) => {
    const xx = Math.min(W - 1, Math.max(0, Math.round(x)));
    for (let y = 0; y < H; y++) if (data[y * W + xx]) return y;
    return -1;
  };
  const sl: Point = [tl + 0.1 * tw, top(tl + 0.1 * tw) + 0.01 * H], sr: Point = [tr - 0.1 * tw, top(tr - 0.1 * tw) + 0.01 * H];
  const neckY = (side: -1 | 1) => (hood ? (side < 0 ? sl[1] : sr[1]) - 0.05 * tw : Math.max(0, top(cx + side * 0.19 * tw)));
  const neckL: Point = [cx - 0.19 * tw, neckY(-1)], neckR: Point = [cx + 0.19 * tw, neckY(1)];

  const sleeve = (side: -1 | 1) => {
    const from = side < 0 ? sl : sr, edge = side < 0 ? tl : tr;
    const px: Point[] = [];
    let far = 0;
    for (let y = 0; y < H; y += 2) {
      for (let x = side < 0 ? 0 : Math.round(edge) + 2; x < (side < 0 ? edge - 2 : W); x += 2) {
        if (!data[y * W + x]) continue;
        px.push([x, y]);
        far = Math.max(far, Math.hypot(x - from[0], y - from[1]));
      }
    }
    if (far < 0.45 * tw) return null; // la manica è piegata sotto o manca
    const end = px.filter(([x, y]) => Math.hypot(x - from[0], y - from[1]) > far * 0.93);
    const mx = end.reduce((s, p) => s + p[0], 0) / end.length, my = end.reduce((s, p) => s + p[1], 0) / end.length;
    const len = Math.hypot(mx - from[0], my - from[1]) || 1;
    // direzione "fuori/alto" perpendicolare alla manica
    const nx = (side * (my - from[1])) / len, ny = (-side * (mx - from[0])) / len;
    let hi = end[0], lo = end[0], max = -Infinity, min = Infinity;
    for (const p of end) {
      const k = (p[0] - mx) * nx + (p[1] - my) * ny;
      if (k > max) { max = k; hi = p; }
      if (k < min) { min = k; lo = p; }
    }
    // ascella: prima riga in cui tra manica e busto si vede lo sfondo, altrimenti dove finisce la manica accanto al busto
    let armpit = -1;
    const probe = Math.round(edge + side * 0.02 * tw);
    let inside = false; // sopra alla manica c'è sfondo: si parte da quando si entra nel tessuto
    for (let y = 0; y < H; y++) {
      const on = data[y * W + Math.min(W - 1, Math.max(0, probe))] > 0;
      if (inside && !on) { armpit = y; break; }
      inside ||= on;
    }
    // con le maniche appoggiate al busto lo sfondo si vede solo più in basso dell'ascella vera
    armpit = armpit < 0 ? from[1] + 0.42 * tw : Math.min(armpit, from[1] + 0.46 * tw);
    return { hi, lo, armpit: [edge, armpit] as Point };
  };
  const l = sleeve(-1), r = sleeve(1);
  if (!l || !r) return typical();

  let hem = H - 1;
  while (hem > 0 && !data[hem * W + Math.round(cx)]) hem--;
  const mid = ((l.armpit[1] + r.armpit[1]) / 2 + hem) / 2;
  return [
    neckL, neckR, [cx, (neckL[1] + neckR[1]) / 2 + (hood ? 0.1 : 0.14) * tw], sl, sr, l.hi, l.lo, r.hi, r.lo, l.armpit, r.armpit,
    [tl, mid], [tr, mid], [tl, hem], [tr, hem], [cx, hem],
  ];
}

/** Pantaloni: vita sx, dx, centro; fianchi sx, dx; cavallo; ginocchio e fondo di ogni gamba (esterno, interno). */
export function findPantsPoints(mask: Mask): Point[] {
  const { width: W, height: H } = mask;
  const rows = Array.from({ length: H }, (_, y) => rowRuns(mask, y));
  // cavallo: prima riga da cui le gambe restano separate
  let crotch = -1, apart = 0, legs = 0;
  for (let y = H - 1; y > H * 0.15; y--) {
    const r = rows[y];
    if (r.length >= 2 && r[0][1] < W * 0.62 && r[r.length - 1][0] > W * 0.38) { apart = y; legs++; }
    else if (legs > H * 0.12 && apart - y > H * 0.03) break;
  }
  if (legs > H * 0.12) crotch = apart;
  const at = (y: number) => {
    const yy = Math.min(H - 1, Math.max(0, Math.round(y)));
    for (let d = 0; d < H * 0.1; d++) for (const k of [yy - d, yy + d]) if (rows[k]?.length) return rows[k];
    return [[0, W - 1]] as Run[];
  };
  const waistY = 0.012 * H, waist = at(waistY);
  const wl = waist[0][0], wr = waist[waist.length - 1][1];
  const cy = crotch > 0 ? crotch : 0.36 * H;
  const hip = at(cy * 0.7);
  const gap = crotch > 0 && at(cy + 0.02 * H).length >= 2 ? at(cy + 0.02 * H) : null;
  const cx = gap ? (gap[0][1] + gap[gap.length - 1][0]) / 2 : (hip[0][0] + hip[hip.length - 1][1]) / 2;
  const leg = (y: number): Point[] => {
    const r = at(y);
    const split = r.length >= 2;
    return [[r[0][0], y], [split ? r[0][1] : cx, y], [r[r.length - 1][1], y], [split ? r[r.length - 1][0] : cx, y]];
  };
  return [
    [wl, waistY], [wr, waistY], [(wl + wr) / 2, waistY], [hip[0][0], cy * 0.7], [hip[hip.length - 1][1], cy * 0.7], [cx, cy],
    ...leg((cy + 0.985 * H) / 2), ...leg(0.985 * H),
  ];
}

/** Gli stessi punti di findPantsPoints sul modello 3D ([x, altezza]); `hem` = altezza a cui finisce la gamba. */
export function pantsModelPoints(pos: ArrayLike<number>, hem: number): Point[] {
  const n = pos.length / 3;
  let hi = -Infinity, lo = Infinity;
  for (let i = 0; i < n; i++) { hi = Math.max(hi, pos[i * 3 + 1]); lo = Math.min(lo, pos[i * 3 + 1]); }
  const bottom = Math.max(hem, lo) + 0.008;
  const span = (z: number) => {
    let out = 0, inner = Infinity;
    for (let i = 0; i < n; i++) {
      if (Math.abs(pos[i * 3 + 1] - z) > 0.014) continue;
      const x = Math.abs(pos[i * 3]);
      out = Math.max(out, x);
      inner = Math.min(inner, x);
    }
    return { out, inner };
  };
  // cavallo: la quota più bassa in cui il tessuto arriva al centro
  let crotch = hi;
  for (let i = 0; i < n; i++) if (Math.abs(pos[i * 3]) < 0.008) crotch = Math.min(crotch, pos[i * 3 + 1]);
  const w = span(hi - 0.008).out, hipZ = hi - (hi - crotch) * 0.7, h = span(hipZ).out;
  const leg = (z: number): Point[] => {
    const { out, inner } = span(z);
    return [[-out, z], [-inner, z], [out, z], [inner, z]];
  };
  return [[-w, hi], [w, hi], [0, hi], [-h, hipZ], [h, hipZ], [0, crotch], ...leg((crotch + bottom) / 2), ...leg(bottom)];
}
