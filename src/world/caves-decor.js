import { CAVES, caveAt, caveWall, vault } from './relief.js';
import { caveFloor, skinHeight, terrainHeight } from '../terrain.js';
import { lairItems, lairColliders, THRONE, HALL_CENTER } from './lair.js';

// ---------------------------------------------------------------------------
// O que há dentro das cavernas (só dados; o desenho é caves-view.js / caves-props.js). Igual no jogo e no servidor (sorteio com semente).
//   caveDecor(cave) → { items: [{ k, x, y, z, ry, s, c?, up? }], lights: [{ x, y, z, c, r, i }], feats }
//     k: cristal (up = pendurado no teto) · pedra · escora · trilho · lampiao · vagonete · minerio · cogumelos · poca · raiz e os do esconderijo (lair.js)
//     feats: estalactites, estalagmites e colunas (fazem parte da pedra: cave-field.js)
//   caveColliders() → colisores das peças grandes          THRONE = lugar do trono (lair.js)
// ---------------------------------------------------------------------------
const rng = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const COLORS = { cristais: ['#6fe0ff', '#8fb4ff', '#b48cff', '#7dffd8'], lago: ['#6fe0ff', '#7dffd8', '#8fb4ff'] };
export { THRONE, HALL_CENTER };

const cache = new Map();
export function caveDecor(c) {
  if (cache.has(c.id)) return cache.get(c.id);
  const R = rng(c.id.length * 7919 + 13), F = caveFloor(c), items = [], lights = [], feats = [], out = { items, lights, feats };
  cache.set(c.id, out);
  const put = (k, x, z, o = {}) => { items.push({ k, x, z, y: F, ry: R() * Math.PI * 2, s: 1, ...o }); return items.at(-1); };
  // ponto a d metros da parede, saindo do centro de um salão na direção a
  const wall = (n, a, d) => { let r = n[2] + 3; for (; r > 0; r -= 0.25) { const q = caveAt(n[0] + Math.sin(a) * r, n[1] + Math.cos(a) * r); if (q && q.d >= d) return { x: n[0] + Math.sin(a) * r, z: n[1] + Math.cos(a) * r, h: vault(q.d, q.h) }; } return null; };
  const doors = (i) => c.links.filter((l) => l[0] === i || l[1] === i).map((l) => { const o = c.nodes[l[0] === i ? l[1] : l[0]], n = c.nodes[i]; return [Math.atan2(o[0] - n[0], o[1] - n[1]), Math.atan2(l[2] + 1.6, n[2])]; });
  const free = (i, a) => doors(i).every(([b, w]) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) > w);
  // ---------- pedra: estalactites, estalagmites e colunas ----------
  const built = c.id === 'covil';
  c.nodes.forEach((n, i) => {
    if (n[2] < 6 || (built && i !== 1 && i !== 2)) return;
    const K = Math.round(n[2] * (built ? 1.3 : 2.4));
    for (let k = 0; k < K; k++) {
      const a = R() * 6.283, r = Math.sqrt(R()) * n[2] * 0.95, x = n[0] + Math.sin(a) * r, z = n[1] + Math.cos(a) * r, q = caveAt(x, z); if (!q || q.d < 0.9) continue;
      const h = vault(q.d, q.h), up = built || q.d > 2.6 || R() < 0.55; if (h < 2.6) continue;
      if (up) { const L = Math.min(h * (built ? 0.34 : 0.46), 1 + R() * h * 0.34); feats.push({ x, z, r: 0.28 + L * 0.13, L, up: true }); for (let e = 0; e < 2; e++) { const b = R() * 6.28, w = 0.7 + R() * 0.8; feats.push({ x: x + Math.sin(b) * w, z: z + Math.cos(b) * w, r: 0.2 + L * 0.07, L: L * (0.35 + R() * 0.3), up: true }); } }
      else if (free(i, a)) { const L = Math.min(h * 0.5, 0.9 + R() * 1.7), rr = 0.3 + L * 0.2; feats.push({ x, z, r: rr, L }); items.push({ k: 'estala', x, z, y: F, ry: 0, s: rr / 0.6, h: L }); }
    }
    // colunas inteiras, do chão ao teto, perto das paredes
    if (!built && n[2] > 8) for (let k = 0, m = 0; k < 14 && m < 3; k++) { const a = R() * 6.283; if (!free(i, a)) continue; const r = n[2] * 0.66, x = n[0] + Math.sin(a) * r, z = n[1] + Math.cos(a) * r, q = caveAt(x, z); if (!q || q.d < 2.6 || q.d > 5 || feats.some((f) => f.col && Math.hypot(f.x - x, f.z - z) < 7)) continue; const rr = 0.75 + R() * 0.45; feats.push({ x, z, r: rr, col: true }); items.push({ k: 'coluna', x, z, y: F, ry: 0, s: rr }); m++; }
  });
  c.nodes.forEach((n, i) => {
    if (n[2] < 6 || built) return;
    const hall = false, col = COLORS[c.rooms[i]?.id] || COLORS[c.id];
    for (let k = 0, N = Math.round(n[2] * (hall ? 1.1 : 1.7)); k < N; k++) {
      const a = (k / N) * Math.PI * 2 + R() * 0.3; if (!free(i, a)) continue;
      const big = R() < 0.3, p = wall(n, a, big ? 1.1 : 0.7); if (!p) continue;
      if (col && R() < (hall ? 0.35 : 0.72)) { const cc = col[Math.floor(R() * col.length)], s = big ? 1.5 + R() * 1.3 : 0.6 + R() * 0.7; put('cristal', p.x, p.z, { s, c: cc }); if (big || R() < 0.25) lights.push({ x: p.x - Math.sin(a) * 1.2, y: F + 1.2 + s * 0.6, z: p.z - Math.cos(a) * 1.2, c: cc, r: 7 + s * 2.4, i: 0.8 }); }
      else put(c.id === 'mina' && R() < 0.5 ? 'minerio' : 'pedra', p.x, p.z, { s: 0.7 + R() * (big ? 1.5 : 0.6) });
    }
    // teto: cristais pendurados
    if (col) for (let k = 0, N = Math.round(n[2] * 0.45); k < N; k++) { const a = R() * 6.28, r = Math.sqrt(R()) * n[2] * 0.72, x = n[0] + Math.sin(a) * r, z = n[1] + Math.cos(a) * r, q = caveAt(x, z); if (q && q.d > 2) put('cristal', x, z, { y: F + vault(q.d, q.h) + 0.5, up: true, s: 0.7 + R() * 1.1, c: col[Math.floor(R() * col.length)] }); }
    // cogumelos que brilham e poças
    for (let k = 0, N = Math.round(n[2] * 0.8); k < N; k++) { const a = R() * 6.283; if (!free(i, a)) continue; const p = wall(n, a, 1.0 + R() * 1.4); if (!p) continue; const cc = c.id === 'mina' ? '#ffb45a' : ['#7dffd8', '#6fe0ff'][k % 2]; put('cogumelos', p.x, p.z, { s: 0.7 + R() * 0.8, c: cc }); if (k % 3 === 0) lights.push({ x: p.x, y: F + 0.7, z: p.z, c: cc, r: 5, i: 0.55 }); }
    for (let k = 0; k < 3; k++) { const a = R() * 6.283, r = n[2] * (0.2 + R() * 0.5), x = n[0] + Math.sin(a) * r, z = n[1] + Math.cos(a) * r, q = caveAt(x, z); if (q && q.d > 2.5) put('poca', x, z, { s: 1 + R() * 1.6 }); }
  });
  if (c.id === 'mina') {
    // escoras e lampiões nos túneis, trilhos até o salão grande, vagonetes
    for (const [a, b, r] of c.links) {
      const A = c.nodes[a], B = c.nodes[b], L = Math.hypot(B[0] - A[0], B[1] - A[1]), t = Math.atan2(B[0] - A[0], B[1] - A[1]); let side = 1;
      for (let d = Math.min(A[2], 5) + 1; d < L - Math.min(B[2], 5); d += 5) { const x = A[0] + Math.sin(t) * d, z = A[1] + Math.cos(t) * d; put('escora', x, z, { ry: t, s: Math.min(1.25, r / 2.6) }); side = -side; const w = Math.min(1.9, r - 0.7); const lx = x + Math.cos(t) * side * w, lz = z - Math.sin(t) * side * w; put('lampiao', lx, lz, { ry: t + (side > 0 ? -Math.PI / 2 : Math.PI / 2), y: F + 1.9 }); lights.push({ x: x + Math.cos(t) * side * (w - 0.6), y: F + 2, z: z - Math.sin(t) * side * (w - 0.6), c: '#ffae55', r: 9, i: 1 }); }
    }
    for (const [a, b] of [[0, 1], [1, 2], [2, 4]]) { const A = c.nodes[a], B = c.nodes[b], L = Math.hypot(B[0] - A[0], B[1] - A[1]), t = Math.atan2(B[0] - A[0], B[1] - A[1]); for (let d = a ? 0 : -4; d < L - 0.5; d += 2) put('trilho', A[0] + Math.sin(t) * (d + 1), A[1] + Math.cos(t) * (d + 1), { ry: t, y: F + 0.02 }); }
    for (const [i, dx, dz, r] of [[2, 3.6, -2.6, 0.7], [4, -3, 2.4, 2.2], [1, 0.4, 0.4, 0.75]]) put('vagonete', c.nodes[i][0] + dx, c.nodes[i][1] + dz, { ry: r });
    for (const i of [2, 3, 4]) { const n = c.nodes[i]; for (let k = 0; k < 4; k++) { const a = k * 1.57 + i; if (!free(i, a)) continue; const p = wall(n, a, 0.55); if (p) { put('lampiao', p.x, p.z, { ry: a + Math.PI, y: F + 2.1 }); lights.push({ x: p.x - Math.sin(a) * 0.8, y: F + 2.2, z: p.z - Math.cos(a) * 0.8, c: '#ffae55', r: 11, i: 1 }); } } }
  }
  if (c.id === 'cristais') {
    // cristais pequenos marcando o caminho nos túneis
    c.links.forEach(([a, b, r], li) => { const A = c.nodes[a], B = c.nodes[b], L = Math.hypot(B[0] - A[0], B[1] - A[1]), t = Math.atan2(B[0] - A[0], B[1] - A[1]); let side = li % 2 ? 1 : -1;
      for (let d = A[2] * 0.7 + 1; d < L - B[2] * 0.7; d += 5.5) { side = -side; const w = r * 0.78, x = A[0] + Math.sin(t) * d + Math.cos(t) * side * w, z = A[1] + Math.cos(t) * d - Math.sin(t) * side * w, cc = COLORS.cristais[Math.floor(R() * 2)]; put('cristal', x, z, { s: 0.55 + R() * 0.3, c: cc }); lights.push({ x: x - Math.cos(t) * side * 0.7, y: F + 1.1, z: z + Math.sin(t) * side * 0.7, c: cc, r: 7, i: 0.6 }); } });
    // Lago Subterrâneo: espelho d'água raso e um cristal enorme no meio
    { const n = c.nodes[6]; put('lago', n[0], n[1], { s: n[2] * 0.62, ry: 0 }); put('cristal', n[0], n[1], { s: 3.6, c: '#6fe0ff', ry: 0 }); lights.push({ x: n[0], y: F + 4, z: n[1], c: '#6fe0ff', r: 24, i: 1.5 }); for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.283 + 0.3, r = 3 + (k % 3) * 1.5; put('cristal', n[0] + Math.sin(a) * r, n[1] + Math.cos(a) * r, { s: 0.7 + (k % 3) * 0.4, c: COLORS.lago[k % 3] }); } }
  }
  if (built) lairItems((k, x, z, o = {}) => put(k, x, z, { ry: 0, ...o, y: F + (o.y || 0) }), (x, y, z, cc, r, i) => lights.push({ x, y: F + y, z, c: cc, r, i }), { ceil: (x, z) => { const q = caveAt(x, z); return q && q.d > 0 ? vault(q.d, q.h) : 3; } });
  return out;
}
// só o que é grande segura a pessoa
export function caveColliders() {
  const out = [];
  for (const c of CAVES) {
    const F = caveFloor(c);
    for (const o of caveDecor(c).items) {
      if (o.up) continue; const r = { cristal: o.s > 1.3 ? 0.42 * o.s : 0, pedra: o.s > 1 ? 0.6 * o.s : 0, minerio: o.s > 1 ? 0.6 * o.s : 0, pilar: 1.15, brasa: 0.5, vagonete: 0.95, estala: 0.5 * o.s, coluna: 0.8 * o.s }[o.k];
      if (r) out.push({ x: o.x, z: o.z, r, h: o.y - F + (o.k === 'pilar' ? o.s : o.k === 'coluna' ? 12 : o.k === 'estala' ? o.h * 0.8 : o.k === 'cristal' ? 1.6 * o.s : 1.3) });
    }
    if (c.id === 'covil') { const L = []; lairColliders(L, caveDecor(c).items); for (const q of L) { if (q.slab) { q.h += F - terrainHeight(q.x, q.z); q.lift = 1; delete q.slab; } out.push(q); } }
    void skinHeight; void caveWall;
  }
  return out;
}
