import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { terrainHeight, rockGeometry, LAKES } from '../terrain.js';
import { inForest } from './wilds.js';
import { createScatter } from './scatter.js';
import { surf, surfMat } from '../look/surf.js';
import { crownGeo, leafyTree, rngOf, leafMat, leafDepth, windyWood } from '../look/foliage.js';
import { keepShader } from '../look/keep-shader.js';
import { wind, GUST_GLSL } from '../wind.js';

// ---------------------------------------------------------------------------
// Campo aberto: moitas floridas, capim alto e pedras; margem dos lagos (taboas, seixos, vitórias-régias); plantações da
// estrada (trigo, milho, girassol), pomar, parreiral e o moinho. Tudo instanciado e só o que aparece é desenhado.
// Casa, celeiro, cercas e postes do sítio são peças do mapa: tools/campo-vida.mjs.
//   const w = createMeadow({ trees, avoid })   → { group, colliders, update(camera, foco, raio), all() }
// ---------------------------------------------------------------------------
export const FARM = {
  // canteiros: retângulo [x0, x1, z0, z1]. kind: 'trigo' | 'milho' | 'girassol' | 'pomar' | 'parreira'. gap = passo entre fileiras (m)
  fields: [
    { kind: 'trigo', x0: 8, x1: 58, z0: 270, z1: 312, gap: 1.5 },
    { kind: 'girassol', x0: 64, x1: 90, z0: 270, z1: 312, gap: 1.5 },
    { kind: 'milho', x0: 96, x1: 128, z0: 270, z1: 312, gap: 1.6 },
    { kind: 'parreira', x0: -62, x1: -18, z0: 270, z1: 312, gap: 3.4 },
    { kind: 'pomar', x0: -112, x1: -70, z0: 268, z1: 312, gap: 6.4 },
  ],
  mill: { x: 40, z: 224, h: 11, r: 3.1, blades: 7.4, turn: 0.45, facing: 160 }, // moinho: turn = giro das pás (rad/s com vento 1)
};
export const MEADOW = { bushes: 420, tall: 520, stones: 190, reeds: 300, pads: 26 };

const col3 = (h) => new THREE.Color(h);
// folhas finas (triângulos) com cor por vértice: [x, z, altura, largura, giro, curva, cor de baixo, cor de cima]
function blades(list) {
  const pos = [], nor = [], col = [], a = new THREE.Color(), b = new THREE.Color(), c = new THREE.Color();
  for (const [x, z, h, w, r, bend, c0, c1, y0 = 0] of list) {
    a.set(c0); b.set(c1); const s = Math.sin(r), q = Math.cos(r), P = [];
    for (let i = 0; i <= 2; i++) { const t = i / 2, ww = w * (i === 2 ? 0.12 : 1 - t * 0.35), o = bend * t * t; for (const e of [-1, 1]) P.push([x + q * ww * e + s * o, y0 + h * t, z - s * ww * e + q * o, t]); }
    for (const [i, j, k] of [[0, 1, 2], [2, 1, 3], [2, 3, 4], [4, 3, 5]]) for (const v of [P[i], P[j], P[k]]) { pos.push(v[0], v[1], v[2]); nor.push(s * 0.5, 0.8, q * 0.5); c.copy(a).lerp(b, v[3]); col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
// malha comum pintada de uma cor (para juntar com as folhas)
function paint(g, color) { const o = g.index ? g.toNonIndexed() : g, c = col3(color), n = o.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } o.setAttribute('color', new THREE.BufferAttribute(a, 3)); o.deleteAttribute('uv'); return o; }
const join = (...g) => mergeGeometries(g.flat());

const GEO = {
  trigo() { const r = rngOf(12), L = [], ears = []; for (let i = 0; i < 46; i++) { const x = (r() - 0.5) * 1.6, z = (r() - 0.5) * 1.6, h = 0.72 + r() * 0.3, a = r() * 6.28, b = 0.05 + r() * 0.12; L.push([x, z, h, 0.017, a, b, '#7d6a2c', '#c9a548']); L.push([x + 0.04, z, h * 0.62, 0.02, a + 1.4, 0.2, '#77702f', '#b39a45']); const g = new THREE.ConeGeometry(0.034, 0.2, 4).rotateX(0.3).rotateY(a).translate(x + Math.sin(a) * b, h + 0.06, z + Math.cos(a) * b); ears.push(paint(g, i % 3 ? '#dcb95c' : '#c99f45')); } return join(blades(L), ears); },
  // de longe: poucas hastes largas com a mesma cor
  trigoLonge() { const r = rngOf(12), L = []; for (let i = 0; i < 30; i++) L.push([(r() - 0.5) * 1.6, (r() - 0.5) * 1.6, 0.88 + r() * 0.28, 0.055, r() * 6.28, 0.08 + r() * 0.12, '#8a7430', i % 3 ? '#dcb95c' : '#c99f45']); return blades(L); },
  milho() { const r = rngOf(31), L = [], o = []; for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.52 + (r() - 0.5) * 0.12, z = (r() - 0.5) * 0.3, H = 1.9 + r() * 0.5; o.push(paint(new THREE.CylinderGeometry(0.018, 0.03, H, 5).translate(x, H / 2, z), '#6f8a3a')); for (let k = 0; k < 8; k++) L.push([x, z, 0.36 + r() * 0.2, 0.05, k * 2.4 + r(), 0.62, '#3f6a22', '#7f9e42', 0.25 + k * H * 0.095]); for (let k = 0; k < 5; k++) L.push([x, z, 0.34, 0.012, k * 1.3, 0.14, '#a98f4e', '#d8bf77', H - 0.05]); o.push(paint(new THREE.CapsuleGeometry(0.045, 0.16, 2, 6).rotateZ(0.35).translate(x + 0.07, H * 0.5, z), '#c9b354')); } return join(blades(L), o); },
  girassol() { const r = rngOf(52), L = [], o = []; for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.5 + (r() - 0.5) * 0.16, z = (r() - 0.5) * 0.5, H = 1.35 + r() * 0.45; o.push(paint(new THREE.CylinderGeometry(0.018, 0.028, H, 5).translate(x, H / 2, z), '#5f7a30')); for (let k = 0; k < 6; k++) L.push([x, z, 0.12 + r() * 0.1, 0.1, k * 2.4, 0.36, '#35591f', '#5f8233', 0.3 + k * H * 0.12]);
    const T = (g) => g.rotateX(-0.45).translate(x, H + 0.02, z - 0.05); o.push(paint(T(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 12).rotateX(Math.PI / 2)), '#4a2f18')); for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.283, p = new THREE.ConeGeometry(0.045, 0.17, 3).scale(1, 1, 0.3).translate(0, 0.17, 0).rotateZ(a); o.push(paint(T(p), k % 2 ? '#f0b41c' : '#e39a12')); } } return join(blades(L), o); },
  capim() { const r = rngOf(73), L = []; for (let i = 0; i < 34; i++) { const a = r() * 6.28, q = r() * 0.28; L.push([Math.sin(a) * q, Math.cos(a) * q, 0.6 + r() * 0.65, 0.02, a, 0.2 + r() * 0.4, '#4d5a22', r() < 0.4 ? '#c2ab66' : '#93963f']); } return blades(L); },
  taboa() { const r = rngOf(88), L = [], o = []; for (let i = 0; i < 26; i++) { const a = r() * 6.28, q = r() * 0.55; L.push([Math.sin(a) * q, Math.cos(a) * q, 1.1 + r() * 0.8, 0.026, r() * 6.28, 0.12 + r() * 0.3, '#3c5520', '#87983f', -0.5]); } for (let i = 0; i < 6; i++) { const x = (r() - 0.5) * 0.8, z = (r() - 0.5) * 0.8, H = 1.3 + r() * 0.5; o.push(paint(new THREE.CylinderGeometry(0.01, 0.014, H + 0.5, 4).translate(x, H / 2 - 0.25, z), '#7c8740')); o.push(paint(new THREE.CapsuleGeometry(0.042, 0.2, 2, 7).translate(x, H - 0.08, z), '#5a3419')); } return join(blades(L), o); },
  regia() { const r = rngOf(19), o = []; for (let i = 0; i < 7; i++) { const s = 0.24 + r() * 0.24, a = r() * 6.28, q = i ? 0.45 + r() * 0.7 : 0, x = Math.sin(a) * q, z = Math.cos(a) * q; o.push(paint(new THREE.CircleGeometry(s, 16, 0.25, 5.8).rotateX(-Math.PI / 2).rotateY(r() * 6).translate(x, 0.012 + i * 0.004, z), ['#4d7a34', '#5d8a3b', '#6b8f42'][i % 3])); } for (let k = 0; k < 14; k++) { const a = (k / 7) * 6.283 + (k > 6 ? 0.4 : 0), up = k > 6 ? 0.35 : 0.85; o.push(paint(new THREE.ConeGeometry(0.045, 0.19, 4).scale(1, 1, 0.4).translate(0, 0.1, 0).rotateX(up).rotateY(a).translate(0, 0.05, 0), k > 6 ? '#f7d3e2' : '#e79dbd')); } return join(o); },
  parreira() { const o = []; for (const x of [-1.2, 1.2]) o.push(paint(new THREE.CylinderGeometry(0.045, 0.06, 1.75, 6).translate(x, 0.8, 0), '#6b5238')); for (const y of [0.8, 1.25, 1.6]) o.push(paint(new THREE.BoxGeometry(2.6, 0.012, 0.012).translate(0, y, 0), '#8d8d88')); for (const x of [-0.6, 0.6]) o.push(paint(new THREE.CylinderGeometry(0.03, 0.055, 1.1, 5).rotateZ(x * 0.18).translate(x, 0.5, 0), '#513a26')); const r = rngOf(61); for (let i = 0; i < 9; i++) { const x = (r() - 0.5) * 2.3, s = r() < 0.5 ? -1 : 1; o.push(paint(new THREE.IcosahedronGeometry(0.09, 0).scale(0.8, 1.5, 0.8).translate(x, 0.78 + r() * 0.4, s * 0.24), i % 2 ? '#4a1f4f' : '#5c2a63')); } return join(o); },
};
// folhagem com cor por vértice que ondula com o vento (trigal, taboas, capim)
let CROP = null;
function cropMat() {
  if (CROP) return CROP;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85, envMapIntensity: 0.5 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, wind.uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform float uWindTime, uWindStrength; uniform vec2 uWindDir;\n${GUST_GLSL}`).replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
{ vec3 w = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz; float hh = max(position.y, 0.0); hh = min(hh * hh * 0.45, 1.2); vec2 wd = normalize(uWindDir); float ph = dot(w.xz, wd) * 0.42;
  float s = sin(ph - uWindTime * 2.1) * 0.5 + sin(ph * 2.3 - uWindTime * 3.4 + w.x * 0.3) * 0.22 + 0.35; vec2 mv = wd * uWindStrength * s * 0.17 * hh + gustOffset(w.xz, uWindTime * 2.0) * 0.2 * hh; mv *= min(1.0, 0.9 / max(length(mv), 1e-3));
  mat3 im = mat3(instanceMatrix); vec3 a2 = vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2])); transformed += (vec3(mv.x, -length(mv) * 0.3, mv.y) * im) / a2; }
#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;');
  };
  m.customProgramCacheKey = () => 'plantacao1'; keepShader(m); return (CROP = m);
}

export function createMeadow({ trees = [], avoid = [] } = {}) {
  const S = createScatter({ trees, avoid, seed: 5150 }), { draw, R, group, colliders, spots, mat4, kind, put } = S, tone = (o, a = 0.82, b = 0.34) => new THREE.Color().setScalar(a + ((o.k * 13) % 1) * b);
  const inFarm = (x, z, m = 2) => FARM.fields.some((f) => x > f.x0 - m && x < f.x1 + m && z > f.z0 - m && z < f.z1 + m);
  const barMat = draw && surf(new THREE.MeshStandardMaterial({ color: 0x7d6650, roughness: 0.95 }), 'casca');

  // ---------- plantações ----------
  for (const f of FARM.fields) {
    const g = f.gap, L = [], w = f.x1 - f.x0, d = f.z1 - f.z0;
    if (f.kind === 'pomar') { for (let i = 0; i < Math.floor(w / g); i++) for (let j = 0; j < Math.floor(d / g); j++) { const x = f.x0 + (i + 0.5) * g + (R() - 0.5) * 0.5, z = f.z0 + (j + 0.5) * g + (R() - 0.5) * 0.5; if (S.free(x, z, 1.6)) L.push({ x, z, r: 0.3, ry: R() * 6.283, k: R() }); }
      for (const o of L) { put({ x: o.x, z: o.z, r: 1.4 }); colliders.push({ x: o.x, z: o.z, r: 0.28, h: 4 }); } if (!draw) continue;
      const t = leafyTree(6611, { H: 4.6, R: 1.9, trunk: 1.3, r0: 0.15, cards: 120, size: 0.6, hue: -0.02 }), r = rngOf(9), fr = []; for (let i = 0; i < 40; i++) { const a = r() * 6.283, v = r() * 1.5 - 0.65, q = Math.sqrt(1 - Math.min(0.95, v * v)); fr.push(paint(new THREE.IcosahedronGeometry(0.085, 1).translate(Math.sin(a) * q * 1.85, 3 + v * 1.25, Math.cos(a) * q * 1.85), i % 4 ? '#c8321f' : '#d9792a')); }
      const M = L.map((o) => mat4(o, 0.85 + o.k * 0.35, 0, undefined, 0.2)); kind(t.wood, windyWood(barMat), null, M, 330); kind(t.leaf, leafMat(), leafDepth(), M, 330); kind(mergeGeometries(fr), cropMat(), null, M, 75, false); continue; }
    const nx = f.kind === 'parreira' ? 2.4 : g, face = f.kind === 'girassol' ? 0 : f.kind === 'parreira' ? 0 : null;
    for (let z = f.z0 + g / 2; z < f.z1; z += g) for (let x = f.x0 + nx / 2; x < f.x1; x += nx) { const o = { x: x + (face === null ? (R() - 0.5) * 0.3 : 0), z: z + (face === null ? (R() - 0.5) * 0.3 : 0), r: 0.4, k: R(), ry: face === null ? Math.floor(R() * 4) * 1.5708 : 0 }; if (f.kind === 'milho') o.ry = R() < 0.5 ? 0 : Math.PI; if (S.free(o.x, o.z, 0.35)) L.push(o); }
    if (!draw) continue; const sc = (o) => (f.kind === 'parreira' ? 1 : 0.92 + o.k * 0.2), M = L.map((o) => mat4(o, sc(o))), C = L.map((o) => tone(o));
    if (f.kind === 'trigo') { kind(GEO.trigo(), cropMat(), null, M, 26, false, C); kind(GEO.trigoLonge(), cropMat(), null, M, 130, false, C, 26); }
    else kind(GEO[f.kind](), cropMat(), null, M, 120, true, C);
    if (f.kind === 'parreira') { const r = rngOf(3); kind(crownGeo(r, [-0.95, -0.32, 0.32, 0.95].map((x) => ({ x, y: 1.32, z: 0, r: 0.42, ry: 0.95 })), 40, 0.3, { hue: 0.08, dark: 0.35 }), leafMat(), leafDepth(), M, 240); }
  }
  // ---------- moinho (torre de pedra caiada, pás girando) ----------
  const mill = FARM.mill, pas = draw ? new THREE.Group() : null; colliders.push({ x: mill.x, z: mill.z, r: mill.r + 0.2, h: mill.h + 2 }); put({ x: mill.x, z: mill.z, r: 8 });
  if (draw) {
    const y = terrainHeight(mill.x, mill.z) - 0.6, G = new THREE.Group(), white = surfMat('rocha', 0xe4dccb, { scale: 2.2 }), wood = surf(new THREE.MeshStandardMaterial({ color: 0x5c4029, roughness: 0.85 }), 'casca'), roof = new THREE.MeshStandardMaterial({ color: 0x6d3a28, roughness: 0.8 }), sail = new THREE.MeshStandardMaterial({ color: 0xe9dfc8, roughness: 0.95, side: THREE.DoubleSide });
    const add = (g, m, to = G) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    G.position.set(mill.x, y, mill.z); G.rotation.y = (mill.facing * Math.PI) / 180;
    add(new THREE.CylinderGeometry(mill.r * 0.7, mill.r, mill.h, 20, 6).translate(0, mill.h / 2, 0), white); add(new THREE.CylinderGeometry(mill.r * 1.08, mill.r * 1.16, 1.1, 20).translate(0, 0.55, 0), surfMat('rocha', 0x8c877b, { scale: 1.4 })); add(new THREE.ConeGeometry(mill.r * 0.92, 2.7, 20).translate(0, mill.h + 1.35, 0), roof);
    const W = []; const box = (w, h, d, x, yy, z) => W.push(new THREE.BoxGeometry(w, h, d).translate(x, yy, z)); box(1.5, 2.3, 0.3, 0, 1.75, mill.r * 0.96); for (const [yy, a] of [[4.6, 0], [7.4, 0], [6, 1.9], [6, -1.9]]) W.push(new THREE.BoxGeometry(0.9, 1.15, 0.3).translate(0, yy, mill.r * (1 - 0.3 * (yy / mill.h)) - 0.02).rotateY(a)); W.push(new THREE.TorusGeometry(mill.r * 0.76, 0.12, 6, 24).rotateX(Math.PI / 2).translate(0, mill.h, 0)); W.push(new THREE.CylinderGeometry(0.16, 0.16, 1.6, 8).rotateX(Math.PI / 2).translate(0, mill.h - 0.5, mill.r * 0.7 + 0.5));
    add(mergeGeometries(W.map((g) => (g.index ? g.toNonIndexed() : g))), wood);
    const B = [], C = [], L = mill.blades; for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, t = (g) => g.rotateY(0.22).rotateZ(a); B.push(t(new THREE.BoxGeometry(0.16, L, 0.14).translate(0, L / 2, 0))); for (let k = 0; k < 8; k++) B.push(t(new THREE.BoxGeometry(1.5, 0.06, 0.06).translate(0.65, 1.3 + k * ((L - 1.5) / 7), 0))); B.push(t(new THREE.BoxGeometry(0.07, L - 1.4, 0.07).translate(1.36, L / 2 + 0.6, 0))); C.push(t(new THREE.PlaneGeometry(1.25, L - 1.6).translate(0.68, L / 2 + 0.6, 0.05))); } B.push(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 12).rotateX(Math.PI / 2));
    add(mergeGeometries(B), wood, pas); add(mergeGeometries(C), sail, pas); pas.position.set(0, mill.h - 0.5, mill.r * 0.7 + 1.35); G.add(pas); group.add(G);
  }

  // ---------- margem dos lagos ----------
  { const reeds = [], peb = [], pads = [];
    for (const l of LAKES) { const shore = (a) => { for (let r = l.r * 0.55; r < l.r * 1.45; r += 0.25) if (terrainHeight(l.x + Math.cos(a) * r, l.z + Math.sin(a) * r) > l.level) return r; return null; }, n = Math.round((MEADOW.reeds / LAKES.length) * (l.r / 22)), ph = R() * 6;
      for (let i = 0; i < n * 2.2; i++) { const a = R() * 6.283, q = shore(a); if (!q) continue; const den = 0.5 + 0.5 * Math.sin(a * 3 + ph) + 0.35 * Math.sin(a * 7 + ph * 2); const at = (r) => ({ x: l.x + Math.cos(a) * r, z: l.z + Math.sin(a) * r, r: 0.5, k: R(), ry: R() * 6.283 });
        if (den > 0.72 && reeds.length < MEADOW.reeds) reeds.push(at(q - 0.2 - R() * 1.5)); else if (R() < 0.5) peb.push(at(q + (R() - 0.35) * 1.5)); if (den < 0.3 && pads.length < MEADOW.pads * 2 && R() < 0.4) pads.push({ ...at(q - 2 - R() * 3.5), y: l.level }); } }
    if (draw) { kind(GEO.taboa(), cropMat(), null, reeds.map((o) => mat4(o, 0.8 + o.k * 0.5, 0.25, undefined, 0)), 170, true, reeds.map((o) => tone(o))); for (let k = 0; k < 2; k++) kind(rockGeometry(1, 71 + k), surfMat('rocha', 0x8f8b80, { scale: 1.2 }), null, peb.filter((_, i) => i % 2 === k).map((o) => mat4(o, 0.2 + o.k ** 3 * 0.75, -0.05, 0.14 + o.k ** 3 * 0.45)), 150);
      kind(GEO.regia(), cropMat(), null, pads.map((o) => new THREE.Matrix4().makeRotationY(o.ry).scale(new THREE.Vector3(1, 1, 1).multiplyScalar(0.9 + o.k * 0.7)).setPosition(o.x, o.y + 0.03, o.z)), 120, false); } }

  // ---------- campo ----------
  const gc = []; for (let i = 0; i < 64; i++) gc.push([(R() - 0.5) * 900, -440 + R() * 760, 9 + R() * 20]);
  const open = (o) => { const [x, z] = o; return !inFarm(x, z) && !inForest(x, z, 0.95) && terrainHeight(x, z) < 9; };
  const field = () => { for (let t = 0; t < 12; t++) { const c = gc[Math.floor(R() * gc.length)], a = R() * 6.283, r = c[2] * Math.sqrt(R()), p = [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]; if (open(p)) return p; } return [9999, 9999]; };
  const bush = spots(MEADOW.bushes, 0.9, field), tall = spots(MEADOW.tall, 0.5, field), st = spots(MEADOW.stones, 0.8, field);
  if (draw) {
    const r = rngOf(15), form = [[{ x: 0, y: 0.5, z: 0, r: 0.72 }, { x: 0.6, y: 0.36, z: 0.25, r: 0.5 }, { x: -0.5, y: 0.34, z: -0.3, r: 0.52 }], [{ x: 0, y: 0.75, z: 0, r: 0.62 }, { x: 0.25, y: 1.25, z: 0.1, r: 0.46 }, { x: -0.3, y: 0.5, z: 0.2, r: 0.5 }]], PET = [['#e58fb4', '#f3c3d6'], ['#f1d567', '#fff0b0']];
    for (let k = 0; k < 2; k++) { const L = bush.filter((_, i) => i % 2 === k), M = L.map((o) => mat4(o, 0.8 + o.k * 1.1)); kind(crownGeo(r, form[k], 58, 0.34, { hue: k * 0.12, dark: 0.26 }), leafMat(), leafDepth(), M, 210);
      const fl = []; for (let i = 0; i < 38; i++) { const b = form[k][i % 3], a = r() * 6.283, v = r() * 1.1 - 0.15, q = Math.sqrt(Math.max(0.05, 1 - v * v)), R1 = b.r * 1.02; for (let j = 0; j < 2; j++) fl.push(paint(new THREE.ConeGeometry(0.062, 0.05, 5).rotateX(j * 1.2).rotateY(a).translate(b.x + Math.sin(a) * q * R1, b.y + v * R1 * 0.9, b.z + Math.cos(a) * q * R1), PET[k][(i + j) % 2])); } kind(mergeGeometries(fl), cropMat(), null, M.filter((_, i) => i % 3 !== 1), 70, false); }
    kind(GEO.capim(), cropMat(), null, tall.map((o) => mat4(o, 0.8 + o.k * 0.6)), 95, false, tall.map((o) => tone(o)));
    for (let k = 0; k < 2; k++) kind(rockGeometry(1, 23 + k * 5), surfMat('rocha', 0x9a958a, { scale: 1.4 }), null, st.filter((_, i) => i % 2 === k).map((o) => mat4(o, 0.22 + o.k ** 2 * 0.75, -0.04)), 170);
  }
  for (const o of st) { const s = 0.22 + o.k ** 2 * 0.75; if (s > 0.55) colliders.push({ x: o.x, z: o.z, r: s * 0.85, h: s * 0.75 }); }
  let last = 0;
  return { group, colliders, all: S.pc.all, update(...a) { S.pc.update(...a); if (pas) { const t = performance.now(), dt = Math.min(0.1, (t - last) / 1000); last = t; pas.rotation.z += dt * mill.turn * Math.min(2.5, wind.uniforms.uWindStrength.value); } } };
}
