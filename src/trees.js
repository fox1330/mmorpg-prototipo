import { createPropCull } from './map/prop-cull.js';
import { onTerrain } from './world/terrain-edits.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { terrainHeight, WORLD_HALF, cityK } from './terrain.js';
import { wind, GUST_GLSL } from './wind.js';
import { pineTree, leafyTree, leafMat as leafyMat, leafDepth as leafyDepth, windyWood } from './look/foliage.js';
import { surf } from './look/surf.js';

// ---------------------------------------------------------------------------
// Árvores procedurais: tronco + galhos recursivos + tufos de folhas.
// Alguns modelos-base são gerados e espalhados com InstancedMesh (poucas draw calls).
// O vento é aplicado no shader (balanço do tronco/galhos + tremida das folhas).
// ---------------------------------------------------------------------------

function makeRng(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const UP = new THREE.Vector3(0, 1, 0);

// Textura de folha desenhada em canvas (formato de folha com nervura)
export function makeLeafTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(32, 2);
  g.bezierCurveTo(58, 18, 54, 48, 32, 62);
  g.bezierCurveTo(10, 48, 6, 18, 32, 2);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.lineWidth = 2;
  g.beginPath(); g.moveTo(32, 6); g.lineTo(32, 60); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  // Sem mipmaps: com alphaTest, mipmaps fazem as folhas sumirem à distância
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}

const WHITE = new THREE.Color(1, 1, 1);
export function createTrees({ count = 140, templates = 4, avoid = [], forest = null } = {}) {
  const woods = createPropCull();
  const group = new THREE.Group();
  const colliders = [];

  // servidor (sem tela): só posições e colisores
  const draw = typeof HTMLCanvasElement !== 'undefined';
  const barkMat = draw && surf(windyWood(new THREE.MeshStandardMaterial({ color: 0x8a7460, roughness: 0.95 })), 'casca');
  const barkDepth = draw && windyWood(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
  const leafMat = draw && leafyMat(), leafDepth = draw && leafyDepth();
  const KIND = [{ H: 9, R: 3.1 }, { H: 7.4, R: 2.7, trunk: 2.2, hue: 0.1 }, { H: 11, R: 3.4, trunk: 3.4, r0: 0.26, cards: 230 }, { H: 8, R: 3.3, trunk: 2.1, hue: 0.22, cards: 210 }];

  // Posições: bosques (clusters) + árvores isoladas
  const rng = makeRng(98765);
  const spots = [];
  const tryAdd = (x, z) => {
    if (Math.abs(x) > WORLD_HALF - 5 || Math.abs(z) > WORLD_HALF - 5) return;
    if (Math.hypot(x, z) < 14) return; // spawn livre
    if (cityK(x, z) > 0) return; // cidade (terrain.js CITY)
    for (const s of spots) if (Math.hypot(s.x - x, s.z - z) < 4.5) return;
    for (const a of avoid) if (Math.hypot(a.x - x, a.z - z) < a.r + 3) return;
    spots.push({ x, z });
  };
  const groves = 14;
  for (let gi = 0; gi < groves && spots.length < count; gi++) {
    const gx = (rng() - 0.5) * WORLD_HALF * 1.4;
    const gz = (rng() - 0.5) * WORLD_HALF * 1.4;
    const n = 5 + Math.floor(rng() * 6);
    for (let i = 0; i < n; i++) tryAdd(gx + (rng() - 0.5) * 30, gz + (rng() - 0.5) * 30);
  }
  // algumas perto do spawn para já serem vistas
  for (let i = 0; i < 8; i++) { const a = rng() * Math.PI * 2, r = 18 + rng() * 25; tryAdd(Math.cos(a) * r, Math.sin(a) * r); }
  let guard = 0;
  while (spots.length < count && guard++ < 5000) tryAdd((rng() - 0.5) * WORLD_HALF * 1.8, (rng() - 0.5) * WORLD_HALF * 1.8);

  // Distribui as posições entre os modelos-base
  const perTemplate = Array.from({ length: templates }, () => []);
  spots.forEach((s, i) => perTemplate[i % templates].push(s));

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const p = new THREE.Vector3();

  for (let t = 0; t < templates; t++) {
    const T = draw ? leafyTree(1000 + t * 7919, KIND[t % KIND.length]) : null, woodGeo = T?.wood, leafGeo = T?.leaf;
    const list = perTemplate[t];
    const wood = draw && new THREE.InstancedMesh(woodGeo, barkMat, list.length), leaf = draw && new THREE.InstancedMesh(leafGeo, leafMat, list.length);
    if (draw) { wood.customDepthMaterial = barkDepth; leaf.customDepthMaterial = leafDepth; }
    list.forEach((s, i) => {
      const s0 = 0.85 + rng() * 0.5;
      sc.set(s0, s0 * (0.9 + rng() * 0.2), s0);
      // a direção do vento é calculada no espaço do mundo, então girar a instância é seguro
      q.setFromAxisAngle(UP, rng() * Math.PI * 2);
      p.set(s.x, terrainHeight(s.x, s.z), s.z);
      m.compose(p, q, sc);
      if (draw) { wood.setMatrixAt(i, m); leaf.setMatrixAt(i, m); }
      colliders.push({ x: s.x, z: s.z, r: 0.3 * s0, h: 10 * s0 });
    });
    if (draw) for (const mesh of [wood, leaf]) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      mesh.frustumCulled = false; // instâncias espalhadas pelo mapa todo
      group.add(mesh);
    }
  }
  // floresta (src/world/wilds.js): árvores altas e juntas, divididas em pedaços para a câmera só desenhar o que vê
  if (forest) {
    const fr = makeRng(forest.seed), F = [], near = new Map(), key = (x, z) => Math.floor(x / 12) + ',' + Math.floor(z / 12);
    const put = (s) => { const k = key(s.x, s.z); if (!near.has(k)) near.set(k, []); near.get(k).push(s); };
    for (const s of spots) put({ ...s, r: 0 }); const big = [];
    for (const a of avoid) if (forest.parts.some((p) => Math.hypot(a.x - p.x, a.z - p.z) < Math.max(p.rx, p.rz) + (a.r || 0) + 5)) big.push(a);
    const area = forest.parts.map((p) => p.rx * p.rz), all = area.reduce((a, b) => a + b, 0);
    for (let g = 0; g < forest.count * 30 && F.length < forest.count; g++) {
      let w = fr() * all, pi = 0; while (pi < area.length - 1 && (w -= area[pi]) > 0) pi++; const pt = forest.parts[pi];
      const a = fr() * Math.PI * 2, r = Math.sqrt(fr()), x = pt.x + Math.cos(a) * r * pt.rx, z = pt.z + Math.sin(a) * r * pt.rz, gap = forest.gap * (0.8 + fr() * 0.6 + r * r * 0.4);
      if (big.some((q) => Math.hypot(q.x - x, q.z - z) < (q.r || 0) + 1.2)) continue; let bad = false;
      for (let i = -1; i < 2 && !bad; i++) for (let j = -1; j < 2 && !bad; j++) for (const s of near.get(key(x + i * 12, z + j * 12)) || []) if (Math.hypot(s.x - x, s.z - z) < gap) { bad = true; break; }
      if (bad) continue; if (Math.abs(x) > WORLD_HALF - 3 || cityK(x, z) > 0.02 || terrainHeight(x, z) > 26) continue; const s = { x, z, k: fr() < pt.pine ? 3 : Math.floor(fr() * 3), s: 0.85 + fr() * 0.45, ry: fr() * 6.283, h: 0.92 + fr() * 0.22 }; F.push(s); put(s);
    }
    const TK = [{ H: 15, R: 4, trunk: 5.6, r0: 0.42, cards: 250, size: 1.05, hue: 0.06 }, { H: 18, R: 4.4, trunk: 7.4, r0: 0.52, cards: 270, size: 1.15 }, { H: 11.5, R: 3.8, trunk: 3.8, r0: 0.32, cards: 220, size: 0.95, hue: 0.16 }, { H: 20, R: 3.5, r0: 0.36, cards: 250, pine: true }];
    const NEAR = 95; // daqui para longe: a mesma árvore com menos placas (maiores)
    TK.forEach((kd, k) => {
      const make = (o) => (kd.pine ? pineTree(4200 + k * 977, o) : leafyTree(4200 + k * 977, o)), T = draw ? make(kd) : null;
      const L = F.filter((s) => s.k === k); for (const s of L) colliders.push({ x: s.x, z: s.z, r: kd.r0 * 1.35 * s.s, h: kd.H * s.s });
      if (!draw || !L.length) return;
      const F2 = make({ ...kd, cards: Math.round(kd.cards * 0.3), size: (kd.size || 0.85) * 1.72 }), MS = L.map((s) => new THREE.Matrix4().compose(p.set(s.x, terrainHeight(s.x, s.z), s.z), q.setFromAxisAngle(UP, s.ry), sc.set(s.s, s.s * s.h, s.s))), W = L.map(() => WHITE);
      for (const [Q, reach, from] of [[T, NEAR, 0], [F2, 1e5, NEAR]]) {
      const meshes = [[Q.wood, barkMat, barkDepth], [Q.leaf, leafMat, leafDepth]].map(([geo, mt, dm]) => { const mesh = new THREE.InstancedMesh(geo, mt, L.length); mesh.customDepthMaterial = dm; mesh.castShadow = !from; mesh.receiveShadow = true; return mesh; });
      // só as árvores na tela (ou na sombra perto do jogador) vão para a placa de vídeo: map/prop-cull.js
      const K = woods.kind(meshes, MS, W, reach, from);
      for (const mesh of meshes) { mesh.instanceColor = null; mesh.userData.culled = K; group.add(mesh); }
      }
    });
  }
  // terreno editado: as árvores acompanham o chão
  if (draw) onTerrain((r) => { if (r.live) return; for (const { userData: { culled: K } } of group.children) if (K) for (let i = 0; i < K.n; i++) { const x = K.M[i * 16 + 12], z = K.M[i * 16 + 14]; if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) { const y = terrainHeight(x, z); K.S[i * 4 + 1] += y - K.M[i * 16 + 13]; K.M[i * 16 + 13] = y; K.dirty = true; } } for (const mesh of group.children) { if (mesh.userData.culled) continue; let hit = false; for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); const x = m.elements[12], z = m.elements[14]; if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) { m.elements[13] = terrainHeight(x, z); mesh.setMatrixAt(i, m); hit = true; } } if (hit) mesh.instanceMatrix.needsUpdate = true; } });
  return { group, colliders, cull: woods.update, all: woods.all };
}
