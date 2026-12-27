/**
 * Adatta la foto di una maglietta stesa al modello 3D.
 *  - findTshirtPoints: trova sulla sagoma scontornata collo, spalle, maniche, ascelle, fianchi e orlo;
 *  - createWarp: thin plate spline che porta ogni punto del modello nel punto corrispondente della foto.
 * I punti sono sempre 16 e nello stesso ordine di cad/tshirt/blender_export.py: collo sx, dx, davanti;
 * spalle; polsino sx alto, basso; polsino dx alto, basso; ascelle; fianchi; orlo sx, dx, centro.
 */

export type Point = [number, number];
export type Mask = { data: Uint8Array; width: number; height: number };

// Maglietta "tipo" (frazioni del riquadro), usata se la sagoma non è riconoscibile (piegata, di lato…).
const TYPICAL: Point[] = [
  [0.39, 0.03], [0.6, 0.03], [0.5, 0.12], [0.22, 0.11], [0.77, 0.11], [0, 0.22], [0.09, 0.42], [1, 0.21], [0.93, 0.39],
  [0.17, 0.38], [0.82, 0.36], [0.14, 0.66], [0.85, 0.66], [0.13, 0.98], [0.87, 0.98], [0.5, 0.98],
];

const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];

/** Punti di riferimento in pixel della foto (origine in alto a sinistra). */
export function findTshirtPoints({ data, width: W, height: H }: Mask): Point[] {
  const typical = () => TYPICAL.map(([x, y]): Point => [x * W, y * H]);
  const left = new Int32Array(H).fill(-1);
  const right = new Int32Array(H).fill(-1);
  const top = new Int32Array(W).fill(-1);
  const bottom = new Int32Array(W).fill(-1);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!data[y * W + x]) continue;
      if (left[y] < 0) left[y] = x;
      right[y] = x;
      if (top[x] < 0) top[x] = y;
      bottom[x] = y;
    }
  }

  // busto: larghezza nella parte bassa, sotto le maniche
  const ls: number[] = [], rs: number[] = [];
  for (let y = Math.round(H * 0.68); y < H * 0.88; y++) if (left[y] >= 0) { ls.push(left[y]); rs.push(right[y]); }
  if (!ls.length) return typical();
  const tl = median(ls), tr = median(rs), tw = tr - tl;
  if (tw < W * 0.4 || tl < W * 0.05 || W - 1 - tr < W * 0.05) return typical(); // niente maniche distese
  const cx = (tl + tr) / 2;

  // scollo: i due punti più alti ai lati del centro
  const peak = (from: number, to: number): Point | null => {
    let best: Point | null = null;
    for (let x = Math.round(from); x <= to; x++) if (top[x] >= 0 && (!best || top[x] < best[1])) best = [x, top[x]];
    return best;
  };
  const neckL = peak(cx - 0.3 * tw, cx - 0.09 * tw);
  const neckR = peak(cx + 0.09 * tw, cx + 0.3 * tw);
  if (!neckL || !neckR) return typical();
  const neckF: Point = [cx, (neckL[1] + neckR[1]) / 2 + 0.42 * (neckR[0] - neckL[0])];

  const shoulder = (x: number): Point => {
    const xx = Math.round(x);
    return [xx, Math.max(0, top[xx]) + 0.01 * H];
  };

  // fondo delle maniche: colonne fuori dal busto, seguite dall'alto finché c'è tessuto. Le colonne che arrivano
  // oltre il limite non sono maniche (il busto che si allarga verso l'orlo).
  const limit = Math.round(H * 0.65);
  const runEnd = (x: number) => {
    let y = top[x];
    if (y < 0 || y >= limit) return -1;
    while (y + 1 < limit && data[(y + 1) * W + x]) y++;
    return y + 1 < limit ? y : -1;
  };

  /** side = -1 manica sinistra, 1 destra. */
  const sleeve = (side: -1 | 1) => {
    const edge = side < 0 ? tl : tr;
    let hi: Point | null = null, lo: Point | null = null, hiScore = Infinity, loScore = -Infinity;
    for (let x = 0; x < W; x++) {
      const out = (x - edge) * side; // quanto sporge oltre il busto
      const end = out < 0.02 * tw ? -1 : runEnd(x);
      if (end < 0) continue;
      const inward = side < 0 ? x : W - 1 - x; // distanza dal bordo esterno
      const high = inward + 0.5 * top[x];
      if (high < hiScore) { hiScore = high; hi = [x, top[x]]; }
      const low = end - inward;
      if (low > loScore) { loScore = low; lo = [x, end]; }
    }
    if (!hi || !lo) return null;
    // ascella: dove finisce la manica accanto al busto; la sua x è il fianco subito sotto la manica
    const under = runEnd(Math.round(edge + side * 0.015 * tw));
    const row = Math.min(H - 1, Math.round(lo[1] + 0.02 * H));
    const flank = side < 0 ? left[row] : right[row];
    return under >= 0 && flank >= 0 ? { hi, lo, armpit: [flank, under] as Point } : null;
  };
  const l = sleeve(-1), r = sleeve(1);
  if (!l || !r) return typical();

  const columns: number[] = [];
  for (let x = Math.round(tl + 0.15 * tw); x < tr - 0.15 * tw; x++) if (bottom[x] >= 0) columns.push(bottom[x]);
  if (!columns.length) return typical();
  const hemY = median(columns);
  const hemRow = Math.max(0, Math.round(hemY - 0.03 * H));
  const midY = Math.round(((l.armpit[1] + r.armpit[1]) / 2 + hemY) / 2);
  if (left[hemRow] < 0 || left[midY] < 0) return typical();

  return [
    neckL, neckR, neckF, shoulder(tl + 0.11 * tw), shoulder(tr - 0.11 * tw),
    l.hi, l.lo, r.hi, r.lo, l.armpit, r.armpit,
    [left[midY], midY], [right[midY], midY],
    [left[hemRow], hemY], [right[hemRow], hemY], [cx, hemY],
  ];
}

/** Risolve A·x = b (eliminazione di Gauss con pivot); `b` ha due colonne. */
function solve(a: number[][], b: number[][]) {
  const n = a.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    [b[c], b[p]] = [b[p], b[c]];
    const d = a[c][c] || 1e-9;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c] / d;
      if (!f) continue;
      for (let k = c; k < n; k++) a[r][k] -= f * a[c][k];
      b[r][0] -= f * b[c][0];
      b[r][1] -= f * b[c][1];
    }
  }
  return b.map((row, i): Point => [row[0] / (a[i][i] || 1e-9), row[1] / (a[i][i] || 1e-9)]);
}

const kernel = (r: number) => (r > 0 ? r * r * Math.log(r) : 0);

/** Thin plate spline (un po' ammorbidita) da `from` a `to`. */
export function createWarp(from: Point[], to: Point[]): (x: number, y: number) => Point {
  const n = from.length;
  const a = Array.from({ length: n + 3 }, () => new Array<number>(n + 3).fill(0));
  const b = Array.from({ length: n + 3 }, () => [0, 0]);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) a[i][j] = kernel(Math.hypot(from[i][0] - from[j][0], from[i][1] - from[j][1]));
    a[i][i] = -2e-4;
    [a[i][n], a[i][n + 1], a[i][n + 2]] = [1, from[i][0], from[i][1]];
    [a[n][i], a[n + 1][i], a[n + 2][i]] = [1, from[i][0], from[i][1]];
    b[i] = [to[i][0], to[i][1]];
  }
  const coef = solve(a, b);
  return (x, y) => {
    let u = coef[n][0] + coef[n + 1][0] * x + coef[n + 2][0] * y;
    let v = coef[n][1] + coef[n + 1][1] * x + coef[n + 2][1] * y;
    for (let i = 0; i < n; i++) {
      const k = kernel(Math.hypot(x - from[i][0], y - from[i][1]));
      u += coef[i][0] * k;
      v += coef[i][1] * k;
    }
    return [u, v];
  };
}
