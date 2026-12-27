import * as THREE from 'three';
import { terrainHeight, skinHeight, cityK, WORLD_HALF } from '../terrain.js';
import { caveAt } from './relief.js';
import { rngOf } from '../look/foliage.js';
import { createPropCull } from '../map/prop-cull.js';

// ---------------------------------------------------------------------------
// Espalha coisas pelo terreno (mata: woodland.js; campo, lagos e plantações: meadow.js). Igual no jogo e no servidor.
//   const s = createScatter({ trees: [{x,z,r}], avoid: [{x,z,r}], seed })
//   s.spots(n, raio, () => [x, z])    → até n lugares livres [{ x, z, r, ry, k }] (k = sorteio 0..1)
//   s.mat4(lugar, escala, y, escalaY, inclinar)   → matriz assentada no chão
//   s.kind(geo, material, sombraMat, matrizes, alcance, sombra, cores, de)   desenho em lote, só o que aparece (de = a partir de x m: versão simples de longe)
//   s.group · s.colliders (quem usa preenche) · s.pc.update(...) · s.pc.all() · s.draw (falso no servidor)
// ---------------------------------------------------------------------------
const UP = new THREE.Vector3(0, 1, 0), WHITE = new THREE.Color('#ffffff');
export function createScatter({ trees = [], avoid = [], seed = 1 } = {}) {
  const draw = typeof HTMLCanvasElement !== 'undefined', pc = createPropCull(), group = new THREE.Group(), colliders = [], R = rngOf(seed), cell = new Map(), key = (x, z) => Math.floor(x / 10) + ',' + Math.floor(z / 10);
  const put = (o) => { const k = key(o.x, o.z); if (!cell.has(k)) cell.set(k, []); cell.get(k).push(o); };
  for (const t of trees) put({ x: t.x, z: t.z, r: t.r || 0.4 }); for (const a of avoid) if (a.r < 9) put(a); const big = avoid.filter((a) => a.r >= 9);
  const free = (x, z, r) => { if (Math.abs(x) > WORLD_HALF - 2 || Math.abs(z) > WORLD_HALF - 2 || cityK(x, z) > 0.02) return false; for (const a of big) if (Math.hypot(a.x - x, a.z - z) < a.r + r) return false; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const o of cell.get(key(x + i * 10, z + j * 10)) || []) if (Math.hypot(o.x - x, o.z - z) < o.r + r) return false; return true; };
  const spots = (n, r, where, tries = 14) => { const out = []; for (let g = 0; g < n * tries && out.length < n; g++) { const [x, z] = where(), c = caveAt(x, z); if (!free(x, z, r) || (c && c.d > -4)) continue; const o = { x, z, r, ry: R() * 6.283, k: R() }; out.push(o); put(o); } return out; };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), T = new THREE.Quaternion(), P = new THREE.Vector3(), Z = new THREE.Vector3(), N = new THREE.Vector3();
  const mat4 = (o, s, y = 0, sy = s, lean = 1) => { const e = 1, h = terrainHeight(o.x, o.z); N.set(skinHeight(o.x - e, o.z) - skinHeight(o.x + e, o.z), 2 * e, skinHeight(o.x, o.z - e) - skinHeight(o.x, o.z + e)).normalize().lerp(UP, 1 - lean).normalize(); return new THREE.Matrix4().compose(P.set(o.x, h + y, o.z), Q.setFromAxisAngle(UP, o.ry).premultiply(T.setFromUnitVectors(UP, N)), Z.set(s, sy, s)); };
  const kind = (geo, mat, dm, list, reach, shadow = true, tint = null, from = 0) => { if (!draw || !list.length) return; const m = new THREE.InstancedMesh(geo, mat, list.length); if (dm) m.customDepthMaterial = dm; m.castShadow = shadow; m.receiveShadow = true; const K = pc.kind([m], list, list.map((_, i) => tint?.[i] || WHITE), reach, from); if (!tint) m.instanceColor = null; m.userData.culled = K; group.add(m); };
  void M;
  return { draw, pc, group, colliders, R, put, free, spots, mat4, kind };
}
