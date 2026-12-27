import * as THREE from 'three';
import { rockGeometry } from '../terrain.js';
import { MOUNTS } from './relief.js';
import { createScatter } from './scatter.js';
import { FOREST } from './wilds.js';
import { surf, surfMat } from '../look/surf.js';
import { crownGeo, leafyTree, rngOf, leafMat, leafDepth, windyWood } from '../look/foliage.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------------------
// Chão da mata e encostas: samambaias, moitas, troncos caídos com musgo, pedras cobertas e rochedos das montanhas.
// Tudo instanciado e só o que aparece na tela é desenhado (prop-cull). Igual no jogo e no servidor (sorteio com semente).
//   const w = createWoodland({ trees: [{x, z, r}], avoid })   → { group, colliders, update(camera, focus, raio), all() }
// ---------------------------------------------------------------------------
export function fernGeo(seed) { // roda de folhas compridas arqueadas
  const r = rngOf(seed), pos = [], nor = [], uv = [], col = [], idx = [], N = 10, S = 4;
  for (let i = 0; i < N; i++) { const a = (i / N) * 6.283 + r() * 0.5, L = 0.75 + r() * 0.45, H = 0.4 + r() * 0.25, s = Math.sin(a), c = Math.cos(a), b = pos.length / 3, w = 0.17 + r() * 0.05;
    for (let k = 0; k <= S; k++) { const t = k / S, d = L * t, y = 0.03 + H * Math.sin(t * 2.3) * 1.15 - t * t * 0.18, q = w * (1 - t * t * 0.75) * (k ? 1 : 0.5), g = 0.36 + t * 0.62; for (const e of [-1, 1]) { pos.push(s * d + c * q * e, y - Math.abs(e) * 0.03, c * d - s * q * e); nor.push(s * 0.35, 0.9, c * 0.35); uv.push(0.02 + t * 0.44 + (i % 2) * 0.5, 0.14 + (e + 1) * 0.11); col.push(0.72 * g, 0.98 * g, 0.55 * g); } if (k) { const v = b + k * 2; idx.push(v - 2, v - 1, v, v - 1, v + 1, v); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}
function logGeo(seed) { const r = rngOf(seed), L = [], cyl = (a, b, h, x, y, z, rx, rz) => { const g = new THREE.CylinderGeometry(a, b, h, 11, 3).rotateX(rx).rotateZ(rz).translate(x, y, z); g.deleteAttribute('uv'); L.push(g); }; cyl(0.32, 0.42, 5.2, 0, 0.3, 0, 0, Math.PI / 2); cyl(0.07, 0.12, 1, -1, 0.75, 0.1, 0.5, 0.3); cyl(0.05, 0.1, 0.8, 0.9, 0.55, -0.35, -0.9, -0.2); void r; return mergeGeometries(L); }

export function createWoodland({ trees = [], avoid = [] } = {}) {
  const { draw, pc, group, colliders, R, spots, mat4, kind } = createScatter({ trees, avoid, seed: 31337 });
  const area = FOREST.parts.map((p) => p.rx * p.rz), all = area.reduce((a, b) => a + b, 0);
  const wood = () => { let w = R() * all, i = 0; while (i < area.length - 1 && (w -= area[i]) > 0) i++; const p = FOREST.parts[i], a = R() * 6.283, r = Math.sqrt(R()); return [p.x + Math.cos(a) * r * p.rx, p.z + Math.sin(a) * r * p.rz]; };
  const hill = () => { const m = MOUNTS[Math.floor(R() * MOUNTS.length)], a = R() * 6.283, r = m.r * (0.2 + 0.78 * Math.sqrt(R())); return [m.x + Math.cos(a) * r, m.z + Math.sin(a) * r]; };

  // samambaias e moitas
  const ferns = spots(1500, 0.55, wood); for (let k = 0; k < 2; k++) kind(draw && fernGeo(91 + k * 7), draw && leafMat(), draw && leafDepth(), ferns.filter((_, i) => i % 2 === k).map((o) => mat4(o, 0.85 + o.k * 0.9)), 62, false);
  const bush = spots(330, 0.9, wood); if (draw) { const r = rngOf(5); kind(crownGeo(r, [{ x: 0, y: 0.45, z: 0, r: 0.75 }, { x: 0.55, y: 0.34, z: 0.2, r: 0.5 }, { x: -0.4, y: 0.3, z: -0.4, r: 0.52 }], 46, 0.46, { hue: 0.03, dark: 0.26 }), leafMat(), leafDepth(), bush.map((o) => mat4(o, 0.8 + o.k * 0.8)), 105, true); }
  // troncos caídos e pedras com musgo
  const logs = spots(64, 2.6, wood); kind(draw && logGeo(3), draw && surf(new THREE.MeshStandardMaterial({ color: 0x7a6650, roughness: 0.95 }), 'casca'), null, logs.map((o) => mat4(o, 0.8 + o.k * 0.55)), 120);
  for (const o of logs) { const s = 0.8 + o.k * 0.55; for (const d of [-1.7, 0, 1.7]) colliders.push({ x: o.x + Math.cos(o.ry) * d * s, z: o.z - Math.sin(o.ry) * d * s, r: 0.45 * s, h: 0.68 * s }); }
  const rockMat = draw && surfMat('rocha', 0x8c887e, { scale: 1.4 }), stones = spots(210, 1.1, wood), cliffMat = draw && surfMat('rochedo', 0xa39a8e, { scale: 1 }), cliffs = spots(260, 3.2, hill, 8);
  for (let k = 0; k < 3; k++) {
    const g = draw && rockGeometry(1, 40 + k * 9);
    const a = stones.filter((_, i) => i % 3 === k), b = cliffs.filter((_, i) => i % 3 === k), sz = (o) => 0.45 + o.k * o.k * 1.1, bz = (o) => 1.3 + o.k ** 3 * 5.2;
    kind(g, rockMat, null, a.map((o) => mat4(o, sz(o), sz(o) * 0.1)), 130); kind(g, cliffMat, null, b.map((o) => mat4(o, bz(o), -bz(o) * 0.2, bz(o) * (0.62 + ((o.k * 7) % 1) * 0.5), 0.85)), 520, true);
    for (const o of a) if (sz(o) > 0.6) colliders.push({ x: o.x, z: o.z, r: sz(o) * 0.85, h: sz(o) * 0.75 }); for (const o of b) colliders.push({ x: o.x, z: o.z, r: bz(o) * 0.8, h: bz(o) * 0.5 });
  }
  { // Carvalho Ancião: uma árvore só, enorme, no meio da clareira
    const o = { ...FOREST.glades.find((g) => g.id === 'anciao'), ry: 0.6 }; if (draw) { const t = leafyTree(8101, { H: 25, R: 10.5, trunk: 7.5, r0: 1.35, cards: 1150, size: 1.5, hue: 0.06 }), M1 = [mat4(o, 1, 0, 1, 0)]; kind(t.wood, windyWood(surf(new THREE.MeshStandardMaterial({ color: 0x6f5a44, roughness: 0.95 }), 'casca')), null, M1, 1e5); kind(t.leaf, leafMat(), leafDepth(), M1, 1e5); }
    colliders.push({ x: o.x, z: o.z, r: 2.1, h: 12 }); }
  return { group, colliders, update: pc.update, all: pc.all };
}
