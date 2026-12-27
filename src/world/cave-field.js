// ---------------------------------------------------------------------------
// Forma da pedra das cavernas: um volume "cheio/vazio" virado malha (surface nets), com paredes tortas, saliências,
// degraus de rocha, estalactites, estalagmites, colunas e a boca aberta na encosta. Só contas (sem three.js).
//   const m = carveMesh({ cave, floor, skin(x, z), cut(x, z), feats, step, rough })
//     → { pos, nor, idx, ao, out }   ao: 0 (canto) .. 1 (aberto)   out: 1 = parte de fora (encosta em volta da boca)
//   feats: [{ x, z, r, L, up }] cones de pedra (up = pendurado)   { x, z, r, col: true } coluna inteira
// ---------------------------------------------------------------------------
import { caveAt, smooth } from './relief.js';

// ruído 3D suave (-1..1), barato e sempre igual
const TB = new Float32Array(4096); { let s = 90210; for (let i = 0; i < 4096; i++) { s = (s * 16807) % 2147483647; TB[i] = (s / 2147483647) * 2 - 1; } }
const hh = (x, y, z) => TB[(x * 73 + y * 1931 + z * 419) & 4095];
export function n3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let u = x - i, v = y - j, w = z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(hh(i, j, k), hh(i + 1, j, k), u), l(hh(i, j + 1, k), hh(i + 1, j + 1, k), u), v), l(l(hh(i, j, k + 1), hh(i + 1, j, k + 1), u), l(hh(i, j + 1, k + 1), hh(i + 1, j + 1, k + 1), u), v), w);
}
const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };

export function carveMesh({ cave: c, floor: F, skin, cut, feats = [], step: S = 0.75, rough = 1 }) {
  const nx = Math.ceil((c.x1 - c.x0) / S) + 1, nz = Math.ceil((c.z1 - c.z0) / S) + 1, N = nx * nz, B = 2;
  const D = new Float32Array(N).fill(-99), H = new Float32Array(N), SK = new Float32Array(N), CT = new Float32Array(N), W = new Float32Array(N), top = new Float32Array(N).fill(-99), open = new Uint8Array(N);
  let hi = F;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = c.x0 + i * S, z = c.z0 + j * S, a = caveAt(x, z); if (!a || a.cave !== c) continue; const k = j * nx + i;
    D[k] = a.d; H[k] = a.h; SK[k] = skin(x, z); CT[k] = cut(x, z);
  }
  // W: quão perto da boca (a pedra aparece por fora). open: coluna a céu aberto (trincheira)
  const mark = new Float32Array(N).fill(-99), q = [];
  for (let k = 0; k < N; k++) if (D[k] > -9 && SK[k] > F + 0.2 && !(SK[k] > F + H[k] + 1)) { open[k] = 1; if (D[k] > -1) { mark[k] = 0; q.push(k); } }
  for (let h = 0; h < q.length; h++) { const k = q[h], m = mark[k] + S; if (m > 9) continue; for (const e of [k - 1, k + 1, k - nx, k + nx]) if (e >= 0 && e < N && D[e] > -10 && (mark[e] < 0 || mark[e] > m + 0.01)) { mark[e] = m; q.push(e); } }
  for (let k = 0; k < N; k++) W[k] = mark[k] >= 0 ? 1 - smooth(3, 8, mark[k]) : 0;
  for (let k = 0; k < N; k++) {
    if (D[k] < -9) continue; const cov = !open[k] && SK[k] > F + H[k] + 1;
    if (cov && D[k] > -3.2) top[k] = Math.max(F + H[k] + 3, W[k] > 0 ? SK[k] + 3 : -99); else if (W[k] > 0 || (open[k] && D[k] > -8)) top[k] = SK[k] + 3;
  }
  // encosta íngreme: a coluna vizinha pode ser bem mais alta; cada coluna vai até o topo da maior em volta (senão sobra buraco)
  { const t0 = top.slice(); for (let j = 2; j < nz - 2; j++) for (let i = 2; i < nx - 2; i++) { const k = j * nx + i; if (t0[k] < -90) continue; for (let b = -2; b < 3; b++) for (let a = -2; a < 3; a++) { const e = t0[k + b * nx + a]; if (e > top[k]) top[k] = e; } if (top[k] > hi) hi = top[k]; } }
  const y0 = F - B * S - 0.31, ny = Math.ceil((hi - y0) / S) + 1, V = new Float32Array(N * ny).fill(NaN);
  // cones perto de cada coluna
  const near = new Map(); feats.forEach((f, n) => { const R = f.r * 1.5 + 0.9, i0 = Math.floor((f.x - R - c.x0) / S), i1 = Math.ceil((f.x + R - c.x0) / S), j0 = Math.floor((f.z - R - c.z0) / S), j1 = Math.ceil((f.z + R - c.z0) / S); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * nx + i; let l = near.get(k); if (!l) near.set(k, (l = [])); l.push(n); } });
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; if (top[k] < -90) continue; const x = c.x0 + i * S, z = c.z0 + j * S, d = D[k], h = H[k], Dm = Math.max(2.4, h * 0.62), sk = SK[k], g = sk - (F + h + 1), w = W[k], fs = near.get(k);
    const e = Math.max(0, 1 - d / Dm), eq = Math.pow(e, 2.2), n2 = n3(x * 0.35, 3.3, z * 0.35), rub = Math.max(0, 1.5 - Math.max(d, 0.2)) * 0.22 * (0.6 + n3(x * 1.1, 9.1, z * 1.1));
    const fl = F + 0.02 + n3(x * 0.8, 1.7, z * 0.8) * 0.035 + (d > 0 ? rub : 0), cutUp = smooth(0.25, 1.4, sk - F), bulge = -1.3 + smooth(0, 0.5, w) * (1.9 + n2 * 0.7 + (c.openings ? n3(x * 0.16, 5.5, z * 0.3) * 1.6 : 0));
    for (let y = 0; y < ny; y++) {
      const Y = y0 + y * S; if (Y > top[k]) break; const yy = Y - F; let s;
      const lo = smooth(1.2, 4.2, yy), a = n3(x * 0.17, Y * 0.2, z * 0.17), b = n3(x * 0.46 + 7, Y * 0.5, z * 0.46), t = Y * 0.62 + a * 1.4, st = Math.abs(t - Math.floor(t) - 0.5) * 2; // degraus da rocha
      const amp = (a * 0.85 + b * 0.55 + (st - 0.5) * 0.7) * rough;
      { // vazio do salão, com a parede torta (embaixo só recua: não entra no espaço de andar)
        const p = Math.max(0, yy) / h, qv = eq + Math.pow(p, 1.667); let v = (1 - Math.sqrt(qv)) * Math.min(Dm, h);
        v -= amp * (0.3 + 0.85 * lo) - (1 - lo) * 0.38; s = -v;
        if (fs) for (const n of fs) { const f = feats[n], dist = Math.hypot(x - f.x, z - f.z) + n3(x * 1.7, Y * 0.9, z * 1.7) * 0.16; let q1;
          if (f.col) { const m = Math.abs(yy / h - 0.5) * 2; q1 = f.r * (0.55 + 0.75 * m * m) - dist; } else { const u = f.up ? (h * 0.985 - yy) / f.L : yy / f.L; q1 = u > 1 ? -Math.hypot(dist, (u - 1) * f.L) : f.r * Math.pow(1 - Math.max(-0.4, u), 0.85) * (1 + 0.13 * Math.sin(Y * 5)) - dist; }
          s = smax(s, q1, 0.55); }
      }
      if (d > -9) { // onde o céu está aberto: o terreno cortado; por cima do salão: a pele da montanha
        s = Math.min(s, sk + bulge - Y, g * 0.75 + b * 0.55 + n2 * 0.4);
        const oc = CT[k] + (d > -1.4 ? (yy > 2 ? 0 : fl - F - 0.02) : (n2 * 0.5 + b * 0.55 + 0.15) * smooth(1.4, 3, -d)) - (1 - cutUp) * 0.6 - smooth(5.5, 8.5, -d) * 1.3 - Y;
        if (open[k] || !(sk > F + h + 1)) s = Math.max(s, oc);
      }
      s = Math.max(s, fl - Y); if (sk < F + 0.25 && d > -9) s = Math.min(s, sk - 0.5 - Y);
      V[k * ny + y] = s;
    }
  }
  // ---------- malha ----------
  const P = [], I = [], vid = new Map(), cs = [0, ny, nx * ny, nx * ny + ny]; // canto (dx, dz)
  const cellV = (k, y) => {
    const id = k * ny + y; let r = vid.get(id); if (r !== undefined) return r; r = -1;
    const v = [V[id], V[id + ny], V[id + nx * ny], V[id + nx * ny + ny], V[id + 1], V[id + ny + 1], V[id + nx * ny + 1], V[id + nx * ny + ny + 1]]; let ok = true; for (const q1 of v) if (q1 !== q1) ok = false;
    if (ok) { let sx = 0, sy = 0, sz = 0, n = 0; for (const [a, b, ax] of ED) { const p = v[a], q1 = v[b]; if ((p > 0) === (q1 > 0)) continue; const t = p / (p - q1); sx += (a & 1) + (ax === 0 ? t : 0); sz += ((a >> 1) & 1) + (ax === 2 ? t : 0); sy += (a >> 2) + (ax === 1 ? t : 0); n++; }
      if (n) { const i = k % nx, j = (k / nx) | 0; r = P.length / 3; P.push(c.x0 + (i + sx / n) * S, y0 + (y + sy / n) * S, c.z0 + (j + sz / n) * S); } }
    vid.set(id, r); return r;
  };
  void cs;
  const quad = (a, b, d, e, flip) => { if (a < 0 || b < 0 || d < 0 || e < 0) return; if (flip) { const t = b; b = e; e = t; } const q1 = (u, v) => (P[u * 3] - P[v * 3]) ** 2 + (P[u * 3 + 1] - P[v * 3 + 1]) ** 2 + (P[u * 3 + 2] - P[v * 3 + 2]) ** 2; if (q1(a, d) < q1(b, e)) I.push(a, b, d, a, d, e); else I.push(a, b, e, b, d, e); };
  const skinTop = (k, Y) => W[k] <= 0 && Y > SK[k] - 1.9; // pele escondida embaixo da grama: não desenha
  for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i; if (top[k] < -90) continue; for (let y = 1; y < ny - 1; y++) {
    const s = V[k * ny + y]; if (s !== s) break; const Y = y0 + y * S; if (skinTop(k, Y)) break;
    const sx = V[(k + 1) * ny + y], sy = V[k * ny + y + 1], sz = V[(k + nx) * ny + y];
    if (sx === sx && (s > 0) !== (sx > 0)) quad(cellV(k - nx, y - 1), cellV(k, y - 1), cellV(k, y), cellV(k - nx, y), s > 0); // aresta x: (y, z)
    if (sy === sy && (s > 0) !== (sy > 0)) quad(cellV(k - nx - 1, y), cellV(k - nx, y), cellV(k, y), cellV(k - 1, y), s > 0);  // aresta y: (x, z)
    if (sz === sz && (s > 0) !== (sz > 0)) quad(cellV(k - 1, y - 1), cellV(k, y - 1), cellV(k, y), cellV(k - 1, y), s < 0);  // aresta z: (x, y)
  } }
  // normais, cantos escuros
  const nv = P.length / 3, Q = new Float32Array(nv * 3); for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, d = I[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2], X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx; for (const e of [a, b, d]) { Q[e] += X; Q[e + 1] += Y; Q[e + 2] += Z; } }
  const at = (x, y, z) => { const i = Math.round((x - c.x0) / S), j = Math.round((z - c.z0) / S), k = Math.round((y - y0) / S); if (i < 0 || j < 0 || k < 0 || i >= nx || j >= nz || k >= ny) return -2; const v = V[(j * nx + i) * ny + k]; return v === v ? v : -2; };
  const ao = new Float32Array(nv), out = new Float32Array(nv);
  for (let n = 0; n < nv; n++) { const l = Math.hypot(Q[n * 3], Q[n * 3 + 1], Q[n * 3 + 2]) || 1, a = (Q[n * 3] /= l), b = (Q[n * 3 + 1] /= l), d = (Q[n * 3 + 2] /= l), x = P[n * 3], y = P[n * 3 + 1], z = P[n * 3 + 2]; let s = 0; for (const [r, w] of [[1.1, 0.5], [2.3, 0.5]]) s += Math.max(0, Math.min(1, -at(x + a * r, y + b * r, z + d * r) / (r * 0.8))) * w; ao[n] = 0.25 + 0.75 * s;
    const k = Math.min(nz - 1, Math.max(0, Math.round((z - c.z0) / S))) * nx + Math.min(nx - 1, Math.max(0, Math.round((x - c.x0) / S))); out[n] = open[k] || (W[k] > 0 && y > F + H[k] * 0.9) ? 1 : 0; }
  return { pos: P, nor: Q, idx: I, ao, out, D, open, W, nx, nz, S };
}
const ED = [[0, 1, 0], [2, 3, 0], [4, 5, 0], [6, 7, 0], [0, 2, 2], [1, 3, 2], [4, 6, 2], [5, 7, 2], [0, 4, 1], [1, 5, 1], [2, 6, 1], [3, 7, 1]];
