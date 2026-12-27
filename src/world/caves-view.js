import * as THREE from 'three';
import { CAVES, CAVE_SKIN, smooth, caveAt } from './relief.js';
import { caveFloor, skinHeight, terrainHeight, roofHeight, insideCave } from '../terrain.js';
import { caveDecor } from './caves-decor.js';
import { carveMesh } from './cave-field.js';
import { decorate } from './caves-props.js';
import { ROCK, WATER, CAVE_U } from './caves-look.js';

// ---------------------------------------------------------------------------
// Desenho das cavernas (navegador): a pele da montanha por cima, a trincheira da boca, o salão de pedra e o que há dentro.
//   const cv = createCavesView({ scene, groundMat })     cv.update(dt, pos)
//   cv.zone(pos)           "ambiente" da caverna para a câmera e a luz (interiors.js), ou null
//   cv.lamps(pos, n)       as n luzes mais perto { x, y, z, c, i } (as luzes de verdade vêm emprestadas dos lampiões)
// A luz dos cristais e lampiões está pintada nos vértices da pedra; nada aqui cria luz nova.
// ---------------------------------------------------------------------------
const EDGE = CAVE_SKIN, WHITE = new THREE.Color('#ffffff');
const FLAME = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const DUST = new THREE.PointsMaterial({ color: '#d8e6ff', size: 0.045, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
export const CAVE_VIEW = { far: 190, light: 15, hemi: 0.7, night: 1.7 /* luz a mais quando é noite lá fora */, glow: 1 };

function geoOf(pos, nor, col, idx) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); else g.computeVertexNormals(); return g;
}

function buildCave(c, groundMat) {
  const F = caveFloor(c), dec = caveDecor(c), group = new THREE.Group(), OP = c.openings || [[...c.mouth, 0]]; group.name = 'caverna-' + c.id;
  const LS = dec.lights.map((l) => ({ ...l, col: new THREE.Color(l.c) }));
  // claridade que vem de fora: 1 na boca, 0 no fundo
  const occ = (x, z) => { let m = 1e9; for (const o of OP) m = Math.min(m, Math.hypot(x - o[0], z - o[1]) - (o[2] || 0)); return 1 - smooth(1, 24, m); };
  const lightAt = (x, y, z, nX, nY, nZ, out) => { // luz pintada: soma dos cristais, tochas e lampiões
    let r = 0.05, g = 0.052, b = 0.064;
    for (const l of LS) { const dx = l.x - x, dy = l.y - y, dz = l.z - z, q = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.01; if (q > l.r * 2.2) continue; const lam = 0.3 + 0.7 * Math.max(0, (dx * nX + dy * nY + dz * nZ) / q), k = l.i * lam * 1.5 / (1 + (q / l.r * 2.4) ** 2) * (1 - q / (l.r * 2.2)); r += l.col.r * k; g += l.col.g * k; b += l.col.b * k; }
    const k = CAVE_VIEW.glow * (1 - 0.6 * occ(x, z)); out.push(r * k, g * k, b * k);
  };
  // ---------- pedra (cave-field.js), em pedaços de ~40 m ----------
  const R = carveMesh({ cave: c, floor: F, skin: skinHeight, cut: terrainHeight, feats: dec.feats }), CH = 40, parts = new Map();
  for (let t = 0; t < R.idx.length; t += 3) { const p = R.idx[t] * 3, key = Math.floor(R.pos[p] / CH) + ',' + Math.floor(R.pos[p + 2] / CH); let q = parts.get(key); if (!q) parts.set(key, (q = { m: new Map(), P: [], Q: [], C: [], K: [], I: [], out: 0 })); for (let e = 0; e < 3; e++) { const v = R.idx[t + e]; let n = q.m.get(v); if (n === undefined) { n = q.P.length / 3; q.m.set(v, n); const o = v * 3; q.P.push(R.pos[o], R.pos[o + 1], R.pos[o + 2]); q.Q.push(R.nor[o], R.nor[o + 1], R.nor[o + 2]); if (R.out[v]) { q.C.push(0, 0, 0); q.out++; } else lightAt(R.pos[o], R.pos[o + 1], R.pos[o + 2], R.nor[o], R.nor[o + 1], R.nor[o + 2], q.C); q.K.push(R.ao[v], R.out[v] ? 1 : occ(R.pos[o], R.pos[o + 2]), c.rock || 0); } q.I.push(n); } }
  const rocks = [];
  for (const q of parts.values()) { const g = geoOf(q.P, q.Q, q.C, q.I); g.setAttribute('aRk', new THREE.Float32BufferAttribute(q.K, 3)); g.computeBoundingSphere(); const m = new THREE.Mesh(g, ROCK); m.castShadow = m.receiveShadow = true; m.name = 'pedra'; m.userData.outer = q.out > 0; rocks.push(m); group.add(m); }
  // ---------- pele da montanha por cima (gramado, terra e neve): a mesma pintura do chão ----------
  const nx = R.nx, nz = R.nz, D = R.D, S = R.S, P = [], Q = [], I = [], vert = new Map(), H1 = (k) => skinAt[k] - F, skinAt = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (D[j * nx + i] > -90) skinAt[j * nx + i] = skinHeight(c.x0 + i * S, c.z0 + j * S);
  const v = (i, j, roof) => { const k = j * nx + i, key = k * 2 + roof; let q = vert.get(key); if (q !== undefined) return q; const x = c.x0 + i * S, z = c.z0 + j * S, f = roof ? skinHeight : terrainHeight, e = 0.7, y = f(x, z) - Math.max(0, -D[k] - 7.4) * 0.25; q = P.length / 3; P.push(x, y + 0.015, z); const a = f(x - e, z) - f(x + e, z), b = f(x, z - e) - f(x, z + e), l = Math.hypot(a, 2 * e, b); Q.push(a / l, 2 * e / l, b / l); vert.set(key, q); return q; };
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const k = j * nx + i, q = [k, k + 1, k + nx, k + nx + 1]; if (q.some((e) => D[e] < -EDGE)) continue; const roof = q.every((e) => !R.open[e] && roofHeight(c.x0 + (e % nx) * S, c.z0 + ((e / nx) | 0) * S) !== null) ? 1 : 0; if (!roof ? q.every((e) => D[e] > -5 && H1(e) > 1.3) : q.every((e) => R.W[e] > 0.62 && D[e] > -5)) continue; const a = v(i, j, roof), b = v(i + 1, j, roof), d = v(i, j + 1, roof), e = v(i + 1, j + 1, roof); I.push(a, d, b, b, d, e); }
  const skin = new THREE.Mesh(geoOf(P, Q, null, I), groundMat); skin.receiveShadow = true; skin.castShadow = true; skin.name = 'pele'; group.add(skin);
  // ---------- o que há dentro ----------
  const { group: inner, flames } = decorate({ dec, floor: F, light: lightAt, occ }); group.add(inner); group.userData = { inner, rocks };
  if (flames.length) { const im = new THREE.InstancedMesh(new THREE.ConeGeometry(0.26, 1, 9).translate(0, 0.35, 0), FLAME, flames.length * 3), col = new THREE.Color(); flames.forEach((f, i) => { for (let k = 0; k < 3; k++) im.setColorAt(i * 3 + k, col.set(f[4]).lerp(WHITE, k === 1 ? 0.55 : 0.2)); }); im.userData.at = flames; im.frustumCulled = false; inner.add(im); inner.userData.flames = im; }
  // poeira brilhando no ar
  { const n = Math.min(260, c.nodes.length * 45), a = new Float32Array(n * 3); let s = 77; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < n; i++) { const o = c.nodes[Math.floor(r() * c.nodes.length)], t = r() * 6.283, q = Math.sqrt(r()) * o[2]; a.set([o[0] + Math.sin(t) * q, F + 0.4 + r() * o[3] * 0.7, o[1] + Math.cos(t) * q], i * 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.computeBoundingSphere(); const p = new THREE.Points(g, DUST); p.name = 'poeira'; inner.add(p); inner.userData.dust = p; }
  return group;
}

export function createCavesView({ scene, groundMat }) {
  const list = CAVES.map((c) => { const g = buildCave(c, groundMat); scene.add(g); return { c, g, x: (c.x0 + c.x1) / 2, z: (c.z0 + c.z1) / 2, r: Math.hypot(c.x1 - c.x0, c.z1 - c.z0) / 2, dec: caveDecor(c) }; });
  for (const q of list) for (const l of q.dec.lights) l.col = new THREE.Color(l.c);
  const M = new THREE.Matrix4(), near = []; let t = 0;
  return {
    list, settings: CAVE_VIEW,
    // k: 0 = jogador na rua, 1 = lá dentro (interiors.js)
    setInside(k) { CAVE_U.uIn.value = k; },
    update(dt, pos) {
      t += dt; if (WATER.userData.uT) WATER.userData.uT.value = t;
      for (const q of list) {
        const { inner, rocks } = q.g.userData, open = q.c.openings ? 150 : 0; inner.visible = Math.hypot(pos.x - q.x, pos.z - q.z) - q.r < CAVE_VIEW.far * 0.35 + open;
        for (const m of rocks) { const s = m.geometry.boundingSphere; m.visible = Math.hypot(pos.x - s.center.x, pos.z - s.center.z) - s.radius < (m.userData.outer ? 900 : 60 + open); }
        if (!inner.visible) continue; const d = inner.userData.dust; d.position.set(Math.sin(t * 0.13) * 1.2, Math.sin(t * 0.21) * 0.5, Math.cos(t * 0.11) * 1.2);
        const f = inner.userData.flames; if (f) { f.userData.at.forEach(([x, y, z, sz = 1], i) => { for (let k = 0; k < 3; k++) { const a = t * (5 + k) + i * 2 + k * 2.1, h = (0.95 + Math.sin(a) * 0.28 - k * 0.16) * sz, w = (1.15 - k * 0.2) * sz; M.makeScale(w, h, w).setPosition(x + (Math.sin(a * 0.7) * 0.07 + (k - 1) * 0.16) * sz, y - 0.25 * sz, z + Math.cos(a * 0.9) * 0.1 * sz); f.setMatrixAt(i * 3 + k, M); } }); f.instanceMatrix.needsUpdate = true; }
      }
    },
    zone(p) { const a = insideCave(p.x, p.z, p.y); if (!a || a.d < 0.2) return null; const q = list.find((e) => e.c === a.cave), hall = a.cave.rooms && Object.entries(a.cave.rooms).find(([i]) => { const n = a.cave.nodes[i]; return Math.hypot(p.x - n[0], p.z - n[1]) < n[2] + 1; });
      return { id: 'cave:' + (hall ? hall[1].id : a.cave.id), name: hall ? hall[1].name : a.cave.name, cave: q, h: 6, y: a.floor, maxDist: 5.2 }; },
    lamps(p, q, n = 5) { near.length = 0; for (const l of q.dec.lights) near.push([Math.hypot(l.x - p.x, l.z - p.z), l]); near.sort((a, b) => a[0] - b[0]); return near.slice(0, n).map(([d, l]) => ({ l, k: Math.max(0, 1 - d / 26) ** 1.5 * l.i })); },
    // quanto o sol já não chega (0 na boca, 1 no fundo)
    deep(p) { const a = caveAt(p.x, p.z); if (!a) return 0; let d = 1e9; for (const m of a.cave.openings || [a.cave.mouth]) d = Math.min(d, Math.hypot(p.x - m[0], p.z - m[1]) - (m[2] || 0)); return smooth(9, 26, d); },
    // câmera: anda de a até b e para antes da pedra
    clear(a, b) { const n = 14; for (let i = 1; i <= n; i++) { const k = i / n, x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, z = a.z + (b.z - a.z) * k, q = insideCave(x, z, y); const out = q ? q.d < 0.35 || y > q.floor + q.h - 0.35 : skinHeight(x, z) > y && caveAt(x, z) && y > terrainHeight(x, z) + 0.2 && skinHeight(x, z) > caveFloor(caveAt(x, z).cave) + caveAt(x, z).h + 1; if (out) return Math.max(0.08, (i - 1) / n); } return 1; },
  };
}
