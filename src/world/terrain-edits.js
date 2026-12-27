// ---------------------------------------------------------------------------
// Terreno editado (editor → Mapa → ⛰ Terreno): quanto o chão sobe ou desce em cada ponto e onde a grama foi
// posta ou tirada. Arquivo puro: jogo e servidor usam igual. Os pontos são os mesmos vértices da malha do
// chão (terrain.js createGround): 2,5 em 2,5 m, então o que se vê é o que se pisa.
//   terrainOffset(x, z)      metros a somar na altura natural       grassEdit(x, z)   -1 sem grama .. 0 .. 1 com grama
//   setTerrain(dados)        troca tudo (arquivo / servidor); true se mudou       terrainData()   dados para salvar
//   normalizeTerrain(dados)  confere o que veio de fora (null = terreno original)
//   onTerrain(fn(região))    avisa quem depende do chão. região = { i0, j0, i1, j1, x0, z0, x1, z1, live }
//   edit(i, j)               o editor pinta direto em T.H e T.G e chama changed(região)
// Salvo dentro de assets/map/map.json, no campo "terrain": { step, h: ["início:cm,cm,..."], g: ["início:%,%,..."] }
// ---------------------------------------------------------------------------
export const T = { step: 2.5, n: 481, x0: -600, z0: -520, H: null, G: null, L: null, version: 0 }; // L: só no jogo, altura da rua ou calçada onde há grama posta (look/lawn.js)
const N = T.n, LEN = N * N, LIM = 60; // no máximo 60 m para cima ou para baixo
const subs = [];
const alloc = () => { if (!T.H) { T.H = new Float32Array(LEN); T.G = new Float32Array(LEN); } };
let grassTiles = new Set(); const TILE = 16; // blocos de 40 m com grama posta (a cidade só desenha grama perto deles)

const samp = (A, x, z) => {
  const fx = (x - T.x0) / T.step, fz = (z - T.z0) / T.step; if (!(fx >= 0 && fz >= 0 && fx < N - 1 && fz < N - 1)) return 0;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * N + i, a = A[k], b = A[k + 1], c = A[k + N], d = A[k + N + 1];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
export const terrainOffset = (x, z) => (T.H ? samp(T.H, x, z) : 0);
export const grassEdit = (x, z) => (T.G ? samp(T.G, x, z) : 0);
export function grassNear(x, z, r) { // há grama posta pela pessoa por perto?
  if (!grassTiles.size) return false; const s = T.step * TILE;
  for (let i = Math.floor((x - r - T.x0) / s); i <= Math.floor((x + r - T.x0) / s); i++) for (let j = Math.floor((z - r - T.z0) / s); j <= Math.floor((z + r - T.z0) / s); j++) if (grassTiles.has(i + j * 100)) return true;
  return false;
}
function tiles() { grassTiles = new Set(); if (T.G) for (let k = 0; k < LEN; k++) if (T.G[k] > 0.05) grassTiles.add(Math.floor((k % N) / TILE) + Math.floor(k / N / TILE) * 100); }

// pontos que não mudam de altura: borda do mundo e embaixo da torre principal (o saguão e o subsolo estão lá)
export function canShape(i, j) {
  const x = T.x0 + i * T.step, z = T.z0 + j * T.step;
  return Math.hypot(x, z) < 552 && !(x > 4 && x < 36 && z > 431 && z < 471);
}
export function onTerrain(fn) { subs.push(fn); return fn; }
export function region(i0, j0, i1, j1, live = false) {
  i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(N - 1, i1); j1 = Math.min(N - 1, j1);
  return { i0, j0, i1, j1, x0: T.x0 + i0 * T.step, z0: T.z0 + j0 * T.step, x1: T.x0 + i1 * T.step, z1: T.z0 + j1 * T.step, live };
}
export function changed(r) { T.version++; if (!r.live) tiles(); for (const f of subs) f(r); }
export const startEdit = () => { alloc(); return T; };

// ---------- salvar / ler ----------
function runs(A, mul) {
  const out = []; let from = -1, zeros = 0, buf = [];
  const end = () => { if (from >= 0) { buf.length -= zeros; out.push(from + ':' + buf.join(',')); } from = -1; buf = []; zeros = 0; };
  for (let k = 0; k < LEN; k++) { const v = Math.round(A[k] * mul); if (v) { if (from < 0) from = k; buf.push(v); zeros = 0; } else if (from >= 0) { buf.push(0); if (++zeros > 6) end(); } }
  end(); return out;
}
export function terrainData() {
  if (!T.H) return null;
  const h = runs(T.H, 100), g = runs(T.G, 100); return h.length || g.length ? { step: T.step, h, g } : null;
}
export function normalizeTerrain(d) {
  if (!d || typeof d !== 'object' || +d.step !== T.step) return null;
  const clean = (list, lim) => { const out = []; let total = 0;
    for (const s of Array.isArray(list) ? list : []) {
      const m = typeof s === 'string' && /^(\d{1,6}):(-?\d{1,5}(?:,-?\d{1,5})*)$/.exec(s); if (!m) continue;
      const v = m[2].split(',').map((x) => Math.max(-lim, Math.min(lim, +x))); if (+m[1] + v.length > LEN || (total += v.length) > LEN * 2) continue;
      out.push(m[1] + ':' + v.join(','));
    } return out; };
  const h = clean(d.h, LIM * 100), g = clean(d.g, 100);
  return h.length || g.length ? { step: T.step, h, g } : null;
}
export function setTerrain(data) {
  const d = normalizeTerrain(data); if (!d && !T.H) return false;
  const H = new Float32Array(LEN), G = new Float32Array(LEN);
  for (const [list, A] of [[d?.h, H], [d?.g, G]]) for (const s of list || []) { const c = s.indexOf(':'), k = +s.slice(0, c); s.slice(c + 1).split(',').forEach((v, i) => { A[k + i] = +v / 100; }); }
  alloc(); let i0 = N, j0 = N, i1 = -1, j1 = -1;
  for (let k = 0; k < LEN; k++) if (Math.abs(H[k] - T.H[k]) > 1e-4 || Math.abs(G[k] - T.G[k]) > 1e-4) { const i = k % N, j = (k / N) | 0; if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; }
  if (i1 < 0) return false;
  T.H.set(H); T.G.set(G); changed(region(i0 - 1, j0 - 1, i1 + 1, j1 + 1)); return true;
}
