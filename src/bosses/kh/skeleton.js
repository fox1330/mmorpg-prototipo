import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tigerGeos, tigerFeet, ARM_X, LEG_X } from '../../forms/tiger-body.js';

// ---------------------------------------------------------------------------
// Esqueleto extra do Kheigar: em cima do corpo de tigre (forms/tiger.js) ele ganha cintura, pescoço, tornozelos e
// mandíbula que dobram de verdade. Os pivôs do boneco continuam os mesmos (golpes, armas e poderes não mudam).
//   const J = buildJoints(model)   →  { chest, neck, jaw, ankleL, ankleR, sash: [..] }   (null se o corpo ainda não existe)
// O tronco vira uma malha com 3 ossos (quadril, peito, pescoço). A cabeça é cortada na linha da boca.
// ---------------------------------------------------------------------------
export const CHEST_Y = 0.2, NECK_Y = 0.6, HEAD_Y = 0.665, ANKLE_Y = -0.425, HEAD_S = 1.1;
const sst = THREE.MathUtils.smoothstep;
let GEO = null;

function skinnedTorso(g0) {
  const g = g0.clone(), p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const y = p.getY(i), x = Math.abs(p.getX(i));
    const c = sst(y, 0.04, 0.36), k = sst(y, 0.585, 0.73) * (1 - sst(x, 0.1, 0.19));
    si.set([0, 1, 2, 0], i * 4); sw.set([1 - c, c * (1 - k), c * k, 0], i * 4);
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g;
}

// corta a cabeça na linha da boca: [crânio, mandíbula]
const HINGE = [0.076, 0.03]; // y, z da dobra (perto da orelha), no espaço da cabeça
const mouthY = (x, z) => 0.0655 + 0.02 * Math.min(1, Math.abs(x) / 0.05) ** 2 + 0.05 * Math.max(0, 0.06 - z);
function splitHead(g0) {
  const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position, up = [], lo = [];
  for (let i = 0; i < p.count; i += 3) {
    let y = 0, z = 0, m = 0;
    for (let j = 0; j < 3; j++) { y += p.getY(i + j) / 3; z += p.getZ(i + j) / 3; m += mouthY(p.getX(i + j), p.getZ(i + j)) / 3; }
    (y < m && z > 0.042 && y > -0.02 ? lo : up).push(i);
  }
  const pick = (l) => {
    const o = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) {
      const s = a.itemSize, arr = new Float32Array(l.length * 3 * s);
      l.forEach((t, k) => { for (let j = 0; j < 3 * s; j++) arr[k * 3 * s + j] = a.array[t * s + j]; });
      o.setAttribute(name, new THREE.BufferAttribute(arr, s));
    }
    return o;
  };
  const jaw = pick(lo); jaw.translate(0, -HINGE[0], -HINGE[1]);
  return [pick(up), jaw];
}
const fang = (x, y, z, len, r, down) => { const c = new THREE.ConeGeometry(r, len, 7); c.translate(0, len / 2, 0); if (down) c.rotateX(Math.PI); c.translate(x, y, z); c.deleteAttribute('uv'); return c; };

function geos() {
  if (GEO) return GEO;
  const T = tigerGeos(), [skull, jaw] = splitHead(T.head), [hy, hz] = HINGE;
  // dentro da boca: céu (crânio) e língua (mandíbula)
  const roof = new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.043, 0.02, 0.075).translate(0, 0.066, 0.095);
  const roofIn = new THREE.SphereGeometry(1, 18, 12).scale(0.044, 0.024, 0.062).translate(0, 0.07, 0.082);
  const floor = new THREE.SphereGeometry(1, 18, 12).scale(0.037, 0.02, 0.062).translate(0, 0.05 - hy, 0.082 - hz);
  const tongue = new THREE.SphereGeometry(1, 16, 10).scale(0.021, 0.012, 0.048).translate(0, 0.064 - hy, 0.09 - hz);
  roof.dispose();
  GEO = { torso: skinnedTorso(T.torso), skull, jaw, roof: roofIn, floor, tongue,
    top: mergeGeometries([fang(0.024, 0.072, 0.138, 0.034, 0.0062, true), fang(-0.024, 0.072, 0.138, 0.034, 0.0062, true),
      ...[-0.012, 0, 0.012].map((x) => fang(x, 0.07, 0.15, 0.011, 0.0042, true)), ...[0.035, -0.035].map((x) => fang(x, 0.076, 0.112, 0.014, 0.0045, true))]),
    low: mergeGeometries([fang(0.019, 0.055 - hy, 0.134 - hz, 0.027, 0.0056, false), fang(-0.019, 0.055 - hy, 0.134 - hz, 0.027, 0.0056, false),
      ...[-0.0075, 0.0075].map((x) => fang(x, 0.057 - hy, 0.139 - hz, 0.009, 0.0036, false))]),
    feet: tigerFeet() };
  return GEO;
}
const GUM = new THREE.MeshStandardMaterial({ color: 0x3a0806, roughness: 0.55, emissive: 0xff3a06, emissiveIntensity: 0.25 });
const TONGUE = new THREE.MeshStandardMaterial({ color: 0x8c2a1c, roughness: 0.5 });
const TOOTH = new THREE.MeshStandardMaterial({ color: 0xe9dcc0, roughness: 0.35 });
export const MOUTH = GUM; // a boca acende no sopro de fogo

export function buildJoints(m) {
  const T = tigerGeos(), G = geos(), find = (geo) => { let r = null; m.root.traverse((o) => { if (o.isMesh && o.geometry === geo && o.userData.form === 'tiger') r = o; }); return r; };
  const torsoMesh = find(T.torso), headMesh = find(T.head);
  if (!torsoMesh || !headMesh) return null;
  const grp = (parent, x, y, z) => { const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); return o; };
  const mk = (parent, geo, mat) => { const o = new THREE.Mesh(geo, mat); o.castShadow = true; o.receiveShadow = true; o.userData.form = 'tiger'; parent.add(o); return o; };
  const chest = grp(m.torso, 0, CHEST_Y, 0), neck = grp(chest, 0, NECK_Y - CHEST_Y, 0);
  for (const o of [m.armL, m.armR]) { chest.add(o); o.position.y -= CHEST_Y; }
  if (m.back) { chest.add(m.back); m.back.position.y -= CHEST_Y; }
  neck.add(m.head); m.head.position.y -= NECK_Y;
  // tronco com ossos (some o rígido)
  const skin = new THREE.SkinnedMesh(G.torso, torsoMesh.material);
  skin.castShadow = skin.receiveShadow = true; skin.frustumCulled = false; skin.userData = { ...torsoMesh.userData };
  const inv = [0, -CHEST_Y, -NECK_Y].map((y) => new THREE.Matrix4().makeTranslation(0, y, 0));
  m.torso.add(skin); skin.bind(new THREE.Skeleton([m.torso, chest, neck], inv), new THREE.Matrix4());
  m.torso.remove(torsoMesh);
  // cabeça: crânio, mandíbula, boca e dentes
  const H = headMesh.parent, jaw = grp(H, 0, HINGE[0], HINGE[1]);
  headMesh.geometry = G.skull; mk(jaw, G.jaw, headMesh.material);
  mk(H, G.roof, GUM); mk(jaw, G.floor, GUM); mk(jaw, G.tongue, TONGUE); mk(H, G.top, TOOTH); mk(jaw, G.low, TOOTH);
  // tornozelos: canela e pata separadas
  const ankle = ['L', 'R'].map((s, i) => {
    const K = m['knee' + s], x = (i ? 1 : -1) * LEG_X;
    const f = K.children.find((o) => o.geometry === T.foot[i]), t = K.children.find((o) => o.geometry === T.toes[i]);
    const A = grp(K, x, ANKLE_Y, 0); f.geometry = G.feet.shank[i];
    mk(A, G.feet.paw[i], f.material); A.add(t); t.geometry = G.feet.toes[i]; return A;
  });
  // pano da frente (as dobras são criadas em forms/tiger.js)
  const sash = T.sash.map((g) => find(g)?.parent).filter(Boolean);
  const foreR = find(T.fore[1]), clawR = find(T.hand[1]); let closed = false;
  const grip = (on) => { if (on === closed || !foreR) return; closed = on; foreR.geometry = on ? T.fist : T.fore[1]; if (clawR) clawR.visible = !on; };
  return { grip, chest, neck, jaw, ankleL: ankle[0], ankleR: ankle[1], sash, skin };
}
export { ARM_X, LEG_X };
