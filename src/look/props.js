import * as THREE from 'three';
import { keepShader } from './keep-shader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE_PARS, NOISE_U, noiseTex } from './noise.js';
import { leafMat, leafDepth, leafyTree, crownGeo, rngOf } from './foliage.js';
import { NIGHT } from './facade.js';
import { surfMat } from './surf.js';
import { rockGeometry, terrainHeight } from '../terrain.js';

// ---------------------------------------------------------------------------
// Peças prontas dos objetos do mapa (look "peca-..."): árvore, poste com estandarte, carro, ponto de
// ônibus, balizador, jardineira... O objeto continua uma caixa/cilindro simples para colisão e
// destruição; só o DESENHO muda. Cada peça é instanciada (uma chamada de desenho por parte e região).
//   propParts('peca-carro') → [{ geo, mat, depth?, cast? }]   PROP_SIZE['peca-carro'] = [w, h, d]
// Cores por vértice; aPm = (rugosidade, metal, brilho, recebe a cor do objeto).
// ---------------------------------------------------------------------------
export { PROP_SIZE } from './prop-size.js';
let M = null, GL = null;
export function propMat() {
  if (M) return M;
  noiseTex();
  M = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6 }); M.userData.shared = true;
  M.onBeforeCompile = (sh) => {
    sh.uniforms.uMapNight = NIGHT; sh.uniforms.tNoise = NOISE_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aPm; varying vec4 vPm; varying vec3 vPp; varying float vCity;')
      .replace('#include <color_vertex>', `vPm = aPm; vPp = position; vec4 pw = vec4(position, 1.0);
#ifdef USE_INSTANCING
  pw = instanceMatrix * pw;
#endif
#ifdef USE_INSTANCING
  // brilho negativo = vidro de janela: à noite, umas acendem e outras não (sorteio pela posição da peça)
  if (aPm.z < 0.0) { vec2 hp = floor(instanceMatrix[3].xz * 3.0) + floor(instanceMatrix[3].y * 2.0); float hh = fract(sin(dot(mod(hp, 89.0), vec2(12.9898, 78.233))) * 43758.5453); vPm.z = hh < 0.46 ? 10.0 - aPm.z * (0.55 + fract(hh * 37.0) * 0.6) : 0.0; }
#endif
vPm.z = max(vPm.z, 0.0);
vCity = step(325.0, (modelMatrix * pw).z); vColor = vec3(1.0); vColor *= color;
#ifdef USE_INSTANCING_COLOR
  float pOff = step(5.0, instanceColor.x); vColor.xyz *= mix(vec3(1.0), instanceColor.xyz - vec3(10.0 * pOff, 0.0, 0.0), aPm.w); vPm.z *= 1.0 - pOff; // vermelho + 10 = peça sem luz (prédio danificado)
#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vPm; varying vec3 vPp; varying float vCity; uniform float uMapNight;' + NOISE_PARS)
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec4 pn = nz(vPp.xy + vPp.z, 1.7); diffuseColor.rgb *= mix(1.0, 0.76 + pn.r * 0.36 + pn.b * 0.1, vPm.x);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(vPm.x + (pn.g - 0.5) * 0.2 * vPm.x, 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vPm.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += (vPm.z > 5.0 ? mix(vec3(1.0, 0.56, 0.22), vec3(1.0, 0.74, 0.42), fract(vPm.z * 7.0)) * (vPm.z - 10.0) * smoothstep(0.25, 0.8, uMapNight) : vColor * vPm.z * mix(0.55, 3.2, uMapNight)) + diffuseColor.rgb * vec3(1.0, 0.78, 0.54) * (0.32 * uMapNight * vCity); // claridade da rua à noite');
  };
  M.customProgramCacheKey = () => 'prop7';
  keepShader(M);
  return M;
}
export function glassMat() { return (GL ||= Object.assign(new THREE.MeshStandardMaterial({ color: 0x9fc0d0, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }), { userData: { shared: true } })); }

// ---------- montagem ----------
export const colorOf = (h) => C(h);
const C = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
export class Kit {
  constructor() { this.g = []; }
  // cor, [rugosidade, metal, brilho, tinta]
  add(geo, col, pm = [0.6, 0, 0, 0], x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    let g = geo.index ? geo.toNonIndexed() : geo; if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))); g.translate(x, y, z);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const n = g.attributes.position.count, c = new Float32Array(n * 3), p = new Float32Array(n * 4), k = Array.isArray(col) ? col : C(col);
    for (let i = 0; i < n; i++) { c.set(k, i * 3); p.set(pm, i * 4); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aPm', new THREE.BufferAttribute(p, 4)); this.g.push(g); return this;
  }
  box(w, h, d, col, pm, x, y, z, rx, ry, rz) { return this.add(new THREE.BoxGeometry(w, h, d), col, pm, x, y + h / 2, z, rx, ry, rz); }
  cyl(r0, r1, h, col, pm, x, y, z, n = 12) { return this.add(new THREE.CylinderGeometry(r1, r0, h, n).translate(0, h / 2, 0), col, pm, x, y, z); }
  done() { return mergeGeometries(this.g); }
}
export const IRON = [0.42, 0.55, 0, 0], STONE = [0.85, 0, 0, 0], WOOD = [0.75, 0, 0, 0], BLK = '#15161a', GOLD = '#b98a3a';
// perfil de lado (z, y) com cantos macios, largura w e chanfro b
function slab(pts, w, b = 0.06, curve = 3, rc = 0) {
  const s = new THREE.Shape(), P = pts.map(([z, y]) => new THREE.Vector2(z, y)), n = P.length;
  // rc: arredonda os cantos da silhueta
  P.forEach((p, i) => { if (!rc) { i ? s.lineTo(p.x, p.y) : s.moveTo(p.x, p.y); return; }
    const a = P[(i + n - 1) % n], c = P[(i + 1) % n], la = p.distanceTo(a), lc = p.distanceTo(c), ra = Math.min(rc, la * 0.45), rb = Math.min(rc, lc * 0.45);
    const A = p.clone().lerp(a, ra / la), B = p.clone().lerp(c, rb / lc); i ? s.lineTo(A.x, A.y) : s.moveTo(A.x, A.y); s.quadraticCurveTo(p.x, p.y, B.x, B.y); });
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: curve, steps: 1, curveSegments: 5 });
  g.translate(0, 0, -(w - b * 2) / 2); g.rotateY(-Math.PI / 2); return g;
}
function car(kind) {
  const k = new Kit(), PAINT = [0.22, 0.35, 0, 1], GLASS = [0.05, 0.85, 0, 0], suv = kind === 'suv', w = suv ? 1.98 : 1.86, W = '#ffffff';
  const H = suv ? 0.95 : 0.8, L = suv ? 2.36 : 2.22, y0 = suv ? 0.36 : 0.27, rf = suv ? 1.78 : 1.4;
  k.add(slab([[-L, y0], [L, y0], [L + 0.02, y0 + 0.24], [L - 0.1, H - 0.1], [L - 0.95, H + 0.02], [L - 1.25, H + 0.05], [-L + 0.55, H + 0.08], [-L + 0.04, H], [-L - 0.02, y0 + 0.25]], w, 0.13, 4, 0.3), W, PAINT);
  // cabine: vidro escuro com teto pintado e colunas
  const zf = L - 1.3, zr = suv ? -L + 0.16 : -L + 0.72, tf = zf - (suv ? 0.72 : 0.86), tr = zr + (suv ? 0.22 : 0.72);
  k.add(slab([[zf, H], [tf, rf - 0.04], [tr, rf - 0.04], [zr, H]], w * 0.86, 0.1, 4, 0.34), '#33424d', [0.06, 0.7, 0, 0]);
  k.add(slab([[tf + 0.05, rf - 0.08], [tf - 0.08, rf], [tr + 0.1, rf], [tr - 0.05, rf - 0.08]], w * 0.82, 0.05, 3, 0.1), W, PAINT);
  for (const s of [-1, 1]) {
    k.box(0.03, rf - H - 0.06, 0.07, '#0c0d0f', [0.4, 0.2, 0, 0], s * w * 0.418, H, (tf + tr) / 2 + 0.05);
    k.box(0.03, 0.05, (zf - zr) * 0.92, '#c9ccd0', [0.2, 0.9, 0, 0], s * w * 0.44, H - 0.0, (zf + zr) / 2);
    k.box(0.02, 0.03, 0.18, '#d8dade', [0.2, 0.9, 0, 0], s * w * 0.502, H - 0.16, 0.12).box(0.02, 0.03, 0.18, '#d8dade', [0.2, 0.9, 0, 0], s * w * 0.502, H - 0.16, -0.75);
    k.box(0.2, 0.13, 0.12, W, PAINT, s * (w * 0.5 + 0.06), H + 0.04, zf - 0.32);
    for (const z of [L - 0.78, -L + 0.82]) {
      const R = suv ? 0.39 : 0.335; k.add(new THREE.CylinderGeometry(R + 0.05, R + 0.05, 0.05, 22).rotateZ(Math.PI / 2), '#08090a', [0.9, 0, 0, 0], s * (w * 0.5 - 0.035), R + 0.02, z);
      k.add(new THREE.CylinderGeometry(R, R, 0.24, 22).rotateZ(Math.PI / 2), '#121315', [0.9, 0, 0, 0], s * (w * 0.5 - 0.09), R, z);
      k.add(new THREE.CylinderGeometry(R * 0.66, R * 0.62, 0.05, 14).rotateZ(-s * Math.PI / 2), '#a9adb4', [0.25, 0.9, 0, 0], s * (w * 0.5 + 0.02), R, z);
      for (let i = 0; i < 5; i++) k.add(new THREE.BoxGeometry(0.03, R * 0.62, 0.05).translate(0, R * 0.3, 0).rotateX(i / 5 * 6.283), '#3a3d42', [0.4, 0.7, 0, 0], s * (w * 0.5 + 0.045), R, z);
    }
    k.box(0.42, 0.13, 0.07, '#fff4dc', [0.1, 0.2, 0.9, 0], s * (w * 0.34), H - 0.3, L - 0.02); k.box(0.44, 0.12, 0.06, '#c01818', [0.2, 0.1, 0.8, 0], s * (w * 0.34), H - 0.2, -L + 0.0);
  }
  k.box(w * 0.44, 0.2, 0.05, '#0b0c0e', [0.4, 0.4, 0, 0], 0, y0 + 0.16, L + 0.01).box(0.5, 0.12, 0.03, '#d9dde0', [0.4, 0, 0, 0], 0, y0 + 0.16, -L - 0.03).box(w * 0.9, 0.12, L * 1.9, '#0a0b0c', [0.9, 0, 0, 0], 0, y0 - 0.08, 0);
  if (kind === 'taxi') k.box(0.62, 0.16, 0.24, '#ffd76a', [0.4, 0, 0.9, 0], 0, rf, -0.1);
  return k.done();
}
function crest(k, x, y, z, s, side) { // brasão branco: anel, estrela de 4 pontas e filete
  const st = new THREE.Shape(); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + Math.PI / 2, r = i % 2 ? 0.1 : 0.34; i ? st.lineTo(Math.cos(a) * r * s, Math.sin(a) * r * s) : st.moveTo(Math.cos(a) * r * s, Math.sin(a) * r * s); }
  const pm = [0.8, 0, 0.12, 0]; k.add(new THREE.RingGeometry(0.26 * s, 0.3 * s, 28), '#f1ece0', pm, x, y, z, 0, side); k.add(new THREE.ShapeGeometry(st), '#f1ece0', pm, x, y, z, 0, side);
}
function banner(k, x, y, w, h, col, tint = 0) {
  const g = new THREE.PlaneGeometry(w, h, 1, 8); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = 0.5 - p.getY(i) / h; if (t > 0.99) p.setY(i, p.getY(i) + (Math.abs(p.getX(i)) > 0.01 ? h * 0.08 : 0)); p.setZ(i, Math.sin(t * 5) * 0.025); }
  g.computeVertexNormals(); const b = g.clone(); b.rotateY(Math.PI);
  k.add(g, col, [0.9, 0, 0, tint], x, y - h / 2, 0.012).add(b, col, [0.9, 0, 0, tint], x, y - h / 2, -0.012);
  crest(k, x, y - h * 0.42, 0.06, w * 1.05, 0); crest(k, x, y - h * 0.42, -0.06, w * 1.05, Math.PI);
  k.box(w * 0.7, 0.02, 0.01, '#d9b46a', [0.5, 0.5, 0, 0], x, y - h * 0.12, 0.05).box(w * 0.7, 0.02, 0.01, '#d9b46a', [0.5, 0.5, 0, 0], x, y - h * 0.12, -0.05);
}
function lantern(k, x, y, s = 1) {
  k.cyl(0.05 * s, 0.13 * s, 0.1 * s, BLK, IRON, x, y, 0, 8).cyl(0.12 * s, 0.2 * s, 0.42 * s, '#ffd9a0', [0.4, 0, 1, 0], x, y + 0.1 * s, 0, 8);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.785; k.add(new THREE.CylinderGeometry(0.014 * s, 0.014 * s, 0.44 * s, 5), BLK, IRON, x + Math.cos(a) * 0.17 * s, y + 0.31 * s, Math.sin(a) * 0.17 * s, Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18); }
  k.cyl(0.25 * s, 0.07 * s, 0.17 * s, BLK, IRON, x, y + 0.52 * s, 0, 8).add(new THREE.ConeGeometry(0.035 * s, 0.18 * s, 6), GOLD, [0.3, 0.9, 0, 0], x, y + 0.77 * s, 0);
}
function wood(g, col = '#6b5644') { const k = new Kit(); k.add(g, col, [0.95, 0, 0, 0]); return k.done(); }

let BLOCO = null, ROCHA = null;
const blocoMat = () => (BLOCO ||= Object.assign(surfMat('bloco', 0xffffff, {}), { userData: { shared: true } })), rochaMat = () => (ROCHA ||= Object.assign(surfMat('rocha', 0xffffff, { scale: 1.2 }), { userData: { shared: true } }));
const only = (g) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; };
// arco de aqueduto: vão redondo, aduelas salientes e tabuleiro com beiral; quebrado = só um lado
function arch(broken) {
  const s = new THREE.Shape(), R = 3.05; s.moveTo(-4, 0); s.lineTo(-R, 0); s.absarc(0, 0, R, Math.PI, broken ? 1.75 : 0, true);
  if (broken) { s.lineTo(0.1, 3.6); s.lineTo(-0.5, 3.8); s.lineTo(-0.9, 3.4); s.lineTo(-1.5, 4); s.lineTo(-4, 4); } else { s.lineTo(4, 0); s.lineTo(4, 4); s.lineTo(-4, 4); }
  s.closePath(); const g = [only(new THREE.ExtrudeGeometry(s, { depth: 1.8, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -0.9))];
  const N = 15; for (let i = 0; i < N; i++) { const a = Math.PI - (i + 0.5) / N * Math.PI; if (broken && a < 1.8) break; g.push(only(new THREE.BoxGeometry(0.58, 0.62, 2.02).rotateZ(a - Math.PI / 2).translate(Math.cos(a) * (R + 0.28), Math.sin(a) * (R + 0.28), 0))); }
  const L = broken ? 2.6 : 8; g.push(only(new THREE.BoxGeometry(L, 0.3, 2.3).translate(-4 + L / 2, 3.7, 0)));
  if (!broken) for (const z of [-0.95, 0.95]) g.push(only(new THREE.BoxGeometry(8, 0.5, 0.3).translate(0, 4.05, z)));
  return mergeGeometries(g);
}
export const MAKE = { // (peças de interior: src/look/props-int.js)
  'peca-arco': () => [{ geo: arch(false), mat: blocoMat() }], 'peca-arco2': () => [{ geo: arch(true), mat: blocoMat() }],
  'peca-pedra': () => [{ geo: rockGeometry(1.25, 9).translate(0, 0.62, 0), mat: rochaMat() }],
  'peca-coluna': () => { const g = [only(new THREE.BoxGeometry(1.3, 0.4, 1.3).translate(0, 0.2, 0)), only(new THREE.CylinderGeometry(0.52, 0.58, 0.3, 18).translate(0, 0.55, 0))]; for (let i = 0; i < 3; i++) g.push(only(new THREE.CylinderGeometry(0.42 - i * 0.012, 0.44 - i * 0.012, 1.08, 16).translate((i - 1) * 0.03, 1.24 + i * 1.09, (i % 2) * 0.03))); g.push(only(new THREE.CylinderGeometry(0.28, 0.4, 0.5, 9).rotateZ(0.35).translate(-0.05, 3.95, 0))); return [{ geo: mergeGeometries(g), mat: blocoMat() }]; },
  // pobre: mastro de madeira com pano da cor do objeto
  'peca-estandarte': () => { const k = new Kit(); k.cyl(0.07, 0.05, 4.4, '#4a3423', WOOD, 0, 0, 0, 7).add(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6).rotateZ(Math.PI / 2), '#4a3423', WOOD, 0.42, 4.1, 0); banner(k, 0.5, 4.06, 0.78, 1.95, '#ffffff', 1); return [{ geo: k.done(), mat: propMat() }]; },
  'peca-lenha': () => { const k = new Kit(), r = rngOf(3); for (let j = 0; j < 4; j++) for (let i = 0; i < 7 - j; i++) { const R = 0.12 + r() * 0.02, x = (i - (6 - j) / 2) * 0.27, y = 0.13 + j * 0.23; k.add(new THREE.CylinderGeometry(R, R, 0.78, 8, 1, true).rotateX(Math.PI / 2), '#5b432f', WOOD, x, y, 0); for (const z of [-0.39, 0.39]) k.add(new THREE.CircleGeometry(R, 8).rotateY(z < 0 ? Math.PI : 0), '#b08a5c', WOOD, x, y, z); } return [{ geo: k.done(), mat: propMat() }]; },
  'peca-carroca': () => { const k = new Kit(), D = '#5b3f28', E = '#7a5838'; k.box(1.3, 0.09, 2.3, E, WOOD, 0, 0.72, 0.2); for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) k.box(0.05, 0.15, 2.3, i % 2 ? E : D, WOOD, s * 0.66, 0.8 + i * 0.17, 0.2); for (const z of [-0.85, 0.2, 1.25]) k.box(0.07, 0.62, 0.07, D, WOOD, s * 0.71, 0.74, z); k.box(0.09, 0.09, 2, D, WOOD, s * 0.42, 0.62, -1.7, 0.18);
      k.add(new THREE.TorusGeometry(0.55, 0.055, 6, 22).rotateY(Math.PI / 2), D, WOOD, s * 0.84, 0.6, 0.3).add(new THREE.CylinderGeometry(0.1, 0.1, 0.2, 10).rotateZ(Math.PI / 2), D, WOOD, s * 0.84, 0.6, 0.3); for (let i = 0; i < 4; i++) k.add(new THREE.BoxGeometry(0.05, 1.08, 0.06).rotateX(i * Math.PI / 4), E, WOOD, s * 0.84, 0.6, 0.3); }
    k.add(new THREE.SphereGeometry(0.62, 14, 8, 0, 6.3, 0, 1.6).scale(0.95, 0.75, 1.65), '#b8984a', [1, 0, 0, 0], 0, 0.8, 0.2); return [{ geo: k.done(), mat: propMat() }]; },
  'peca-arvore': () => tree(101, {}), 'peca-arvore2': () => tree(202, { H: 7, R: 2.4, trunk: 2.3, hue: 0.12 }),
  'peca-poste': () => { const k = new Kit();
    k.cyl(0.2, 0.17, 0.16, BLK, IRON, 0, 0, 0, 8).cyl(0.15, 0.1, 0.7, BLK, IRON, 0, 0.16, 0, 8).cyl(0.13, 0.13, 0.07, GOLD, [0.35, 0.85, 0, 0], 0, 0.86, 0, 10).cyl(0.07, 0.05, 4.5, BLK, IRON, 0, 0.9, 0, 10).cyl(0.085, 0.085, 0.06, BLK, IRON, 0, 3.0, 0, 10);
    k.add(new THREE.CylinderGeometry(0.028, 0.028, 1.9, 8).rotateZ(Math.PI / 2), BLK, IRON, 0, 5.35, 0);
    for (const s of [-1, 1]) { k.add(new THREE.TorusGeometry(0.3, 0.02, 5, 14, Math.PI / 2), BLK, IRON, s * 0.34, 5.05, 0, 0, s > 0 ? Math.PI : 0, 0); lantern(k, s * 0.86, 5.36); }
    k.cyl(0.05, 0.03, 0.35, BLK, IRON, 0, 5.35, 0, 8).add(new THREE.SphereGeometry(0.06, 10, 8), GOLD, [0.3, 0.9, 0, 0], 0, 5.75, 0);
    for (const s of [-1, 1]) { k.add(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 6).rotateZ(Math.PI / 2), BLK, IRON, s * 0.4, 4.6, 0).add(new THREE.CylinderGeometry(0.014, 0.014, 0.72, 6).rotateZ(Math.PI / 2), BLK, IRON, s * 0.4, 3.06, 0); banner(k, s * 0.44, 4.58, 0.54, 1.5, '#101218'); }
    return [{ geo: k.done(), mat: propMat() }]; },
  'peca-postinho': () => { const k = new Kit(); k.cyl(0.14, 0.09, 0.5, BLK, IRON, 0, 0, 0, 8).cyl(0.05, 0.04, 2.9, BLK, IRON, 0, 0.5, 0, 8); lantern(k, 0, 3.4, 1); return [{ geo: k.done(), mat: propMat() }]; },
  'peca-carro': () => [{ geo: car('sedan'), mat: propMat() }], 'peca-suv': () => [{ geo: car('suv'), mat: propMat() }], 'peca-taxi': () => [{ geo: car('taxi'), mat: propMat() }],
  'peca-onibus': () => { const k = new Kit(), P = [0.3, 0.2, 0, 1], G = [0.05, 0.85, 0, 0];
    k.add(slab([[-5, 0.4], [5, 0.4], [5, 2.7], [4.8, 3.05], [-4.9, 3.05], [-5, 2.8]], 2.5, 0.12), '#ffffff', P).box(2.54, 0.95, 9.2, '#12171c', G, 0, 1.45, -0.1).box(2.1, 1.35, 0.1, '#12171c', G, 0, 1.3, 4.99).box(1.7, 0.3, 0.08, '#ffb24a', [0.4, 0, 0.8, 0], 0, 2.68, 4.98).box(2.56, 0.12, 9.6, '#c9a24a', [0.3, 0.6, 0, 0], 0, 1.05, 0);
    for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) k.box(0.03, 0.96, 0.1, '#eceef0', P, s * 1.27, 1.45, -4 + i * 1.6); for (const z of [3.1, -2.9]) k.add(new THREE.CylinderGeometry(0.48, 0.48, 0.3, 20).rotateZ(Math.PI / 2), '#101113', [0.9, 0, 0, 0], s * 1.13, 0.48, z).add(new THREE.CylinderGeometry(0.28, 0.28, 0.32, 12).rotateZ(Math.PI / 2), '#9a9ea5', [0.3, 0.9, 0, 0], s * 1.13, 0.48, z); k.box(0.4, 0.16, 0.06, '#fff2d6', [0.2, 0, 0.9, 0], s * 0.85, 0.7, 5).box(0.3, 0.2, 0.05, '#c01818', [0.2, 0, 0.8, 0], s * 0.95, 0.8, -5); }
    return [{ geo: k.done(), mat: propMat() }]; },
  'peca-ponto': () => { const k = new Kit(), g = new Kit(), F = '#1b1d21';
    for (const x of [-2.15, 0, 2.15]) k.box(0.08, 2.5, 0.08, F, IRON, x, 0, -0.6); for (const x of [-2.15, 2.15]) k.box(0.08, 2.5, 0.08, F, IRON, x, 0, 0.35);
    k.box(4.6, 0.1, 1.6, F, IRON, 0, 2.5, 0).box(4.5, 0.03, 1.5, '#ffe6bd', [0.5, 0, 0.5, 0], 0, 2.475, 0).box(4.6, 0.26, 0.05, '#23262b', IRON, 0, 2.54, 0.8).box(3.2, 0.06, 0.42, '#7a5334', WOOD, -0.4, 0.46, -0.3).box(3.2, 0.3, 0.05, '#7a5334', WOOD, -0.4, 0.62, -0.52);
    for (const x of [-1.8, 1]) k.box(0.06, 0.46, 0.36, F, IRON, x, 0, -0.3); k.box(0.1, 1.9, 1.02, F, IRON, 2.17, 0.35, -0.12).box(0.12, 1.66, 0.84, '#dfe9ff', [0.3, 0, 0.45, 0], 2.17, 0.47, -0.12).box(0.13, 0.7, 0.84, '#23508a', [0.3, 0, 0.35, 0], 2.17, 0.5, -0.12);
    g.box(4.2, 1.95, 0.02, '#ffffff', [0, 0, 0, 0], 0, 0.4, -0.6).box(0.02, 1.95, 0.9, '#ffffff', [0, 0, 0, 0], -2.15, 0.4, -0.12); return [{ geo: k.done(), mat: propMat() }, { geo: g.done(), mat: glassMat(), cast: false }]; },
  'peca-baliza': () => { const k = new Kit(); k.cyl(0.12, 0.1, 0.1, BLK, IRON, 0, 0, 0).cyl(0.075, 0.065, 0.68, BLK, IRON, 0, 0.1, 0).cyl(0.08, 0.08, 0.05, '#cfd2d6', [0.3, 0.8, 0, 0], 0, 0.62, 0).add(new THREE.SphereGeometry(0.085, 12, 9), BLK, IRON, 0, 0.82, 0); return [{ geo: k.done(), mat: propMat() }]; },
  'peca-jardineira': () => { const k = new Kit(); k.box(2.6, 0.5, 0.9, '#8f8c86', STONE, 0, 0, 0).box(2.7, 0.08, 1, '#a5a19a', STONE, 0, 0.48, 0).box(2.4, 0.04, 0.7, '#2a2118', STONE, 0, 0.54, 0); return [{ geo: k.done(), mat: propMat() }, bush(31, [[-0.85, 0.72, 0, 0.42], [0, 0.78, 0, 0.46], [0.85, 0.72, 0, 0.42]], 80, 0.26, true)].flat(); },
  'peca-canteiro': () => { const k = new Kit(); k.cyl(1.3, 1.25, 0.45, '#8f8c86', STONE, 0, 0, 0, 28).cyl(1.12, 1.12, 0.03, '#2a2118', STONE, 0, 0.45, 0, 24); return [{ geo: k.done(), mat: propMat() }, bush(47, [[-0.45, 0.6, 0.3, 0.5], [0.45, 0.6, 0.3, 0.5], [0, 0.65, -0.45, 0.52]], 90, 0.26, true)].flat(); },
  'peca-arbusto': () => bush(91, [[-0.35, 0.42, 0.1, 0.52], [0.35, 0.45, -0.1, 0.55], [0, 0.62, 0.15, 0.5]], 90, 0.34, false),
  'peca-banco': () => { const k = new Kit(); for (const x of [-0.8, 0.8]) k.box(0.07, 0.44, 0.5, BLK, IRON, x, 0, 0).box(0.06, 0.5, 0.06, BLK, IRON, x, 0.42, -0.27, -0.16); for (let i = 0; i < 4; i++) k.box(2, 0.05, 0.11, '#6e4a2e', WOOD, 0, 0.44, 0.2 - i * 0.135); for (let i = 0; i < 3; i++) k.box(2, 0.1, 0.045, '#6e4a2e', WOOD, 0, 0.56 + i * 0.13, -0.25 - i * 0.022); return [{ geo: k.done(), mat: propMat() }]; },
  'peca-lixeira': () => { const k = new Kit(); k.cyl(0.24, 0.28, 0.82, '#1f2a26', IRON, 0, 0.05, 0, 14).cyl(0.31, 0.31, 0.06, GOLD, [0.35, 0.8, 0, 0], 0, 0.85, 0, 14).cyl(0.3, 0.1, 0.12, '#1f2a26', IRON, 0, 0.91, 0, 14); return [{ geo: k.done(), mat: propMat() }]; },
  'peca-semaforo': () => { const k = new Kit(); k.cyl(0.14, 0.12, 0.3, BLK, IRON, 0, 0, 0).cyl(0.07, 0.055, 5, BLK, IRON, 0, 0.3, 0); k.add(new THREE.CylinderGeometry(0.04, 0.05, 3.2, 8).rotateZ(Math.PI / 2), BLK, IRON, 1.6, 5.2, 0);
    for (const [x, y] of [[3.0, 4.72], [0, 3.3]]) { k.box(0.34, 0.98, 0.26, '#141518', [0.5, 0.3, 0, 0], x, y - 0.4, x ? 0 : 0.16); [['#3a100c', 0.42, 0], ['#3a2c0c', 0.12, 0], ['#0c3a20', -0.18, 0]].forEach(([c, dy, gl]) => k.add(new THREE.CylinderGeometry(0.1, 0.1, 0.04, 14).rotateX(Math.PI / 2), c, [0.4, 0, gl, 0], x, y + dy - 0.03, x ? 0.14 : 0.3)); } return [{ geo: k.done(), mat: propMat() }]; },
  'peca-hidrante': () => { const k = new Kit(), P = [0.4, 0.2, 0, 0], R = '#b3261e'; k.cyl(0.17, 0.17, 0.07, R, P, 0, 0, 0).cyl(0.12, 0.12, 0.55, R, P, 0, 0.07, 0).cyl(0.15, 0.15, 0.06, R, P, 0, 0.6, 0).add(new THREE.SphereGeometry(0.13, 12, 8, 0, 6.3, 0, 1.57), R, P, 0, 0.66, 0); k.add(new THREE.CylinderGeometry(0.06, 0.06, 0.42, 10).rotateZ(Math.PI / 2), '#c9ccd0', [0.3, 0.8, 0, 0], 0, 0.45, 0); return [{ geo: k.done(), mat: propMat() }]; },
  // banca de feira: madeira, toldo listrado na cor do objeto, caixas de fruta
  'peca-banca': () => { const k = new Kit(), rnd = rngOf(5); for (const x of [-1.6, 1.6]) { k.box(0.1, 2.5, 0.1, '#5b3d26', WOOD, x, 0, -0.95).box(0.1, 2.1, 0.1, '#5b3d26', WOOD, x, 0, 0.95); } k.box(3.3, 0.08, 1.5, '#7a5334', WOOD, 0, 0.86, 0.15).box(3.3, 0.7, 0.06, '#6a4529', WOOD, 0, 0.14, 0.86);
    const N = 11, wv = 3.6 / N; for (let i = 0; i < N; i++) { const x = -1.8 + (i + 0.5) * wv, c = i % 2 ? '#efe6d2' : '#ffffff', t = i % 2 ? 0 : 1; k.add(new THREE.BoxGeometry(wv, 0.035, 2.5), c, [0.9, 0, 0, t], x, 2.42, 0.1, 0.2).add(new THREE.CylinderGeometry(wv / 2, wv / 2, 0.03, 10, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2).scale(1, 1.3, 1), c, [0.9, 0, 0, t], x, 2.17, 1.33); }
    const F = ['#d8482e', '#e8a02e', '#8fb53a', '#c9382e', '#f0cf5a', '#6f8f3a']; for (let b = 0; b < 4; b++) { const x = -1.2 + b * 0.8; k.box(0.7, 0.16, 0.9, '#8a6238', WOOD, x, 0.94, 0.2, 0.14); for (let i = 0; i < 16; i++) k.add(new THREE.IcosahedronGeometry(0.085, 1), F[(b * 2 + (i % 5 === 0 ? 1 : 0)) % 6], [0.5, 0, 0, 0], x - 0.24 + (i % 4) * 0.16, 1.17 - ((i / 4) | 0) * -0.02 + rnd() * 0.02, -0.08 + ((i / 4) | 0) * 0.19); } return [{ geo: k.done(), mat: propMat() }]; },
  'peca-bueiro': () => { const k = new Kit(); k.cyl(0.42, 0.42, 0.012, '#1d1f22', [0.5, 0.6, 0, 0], 0, 0, 0, 26); for (const r of [0.39, 0.25, 0.12]) k.add(new THREE.TorusGeometry(r, 0.012, 4, 26).rotateX(Math.PI / 2), '#34373b', [0.4, 0.7, 0, 0], 0, 0.012, 0); for (let i = 0; i < 8; i++) k.add(new THREE.BoxGeometry(0.26, 0.012, 0.02).translate(0.25, 0.012, 0).rotateY(i * 0.785), '#34373b', [0.4, 0.7, 0, 0]); return [{ geo: k.done(), mat: propMat() }]; },
  // ---------- detalhes da cidade (tools/cidade-detalhes.mjs). As de parede: costas em z = -d/2, frente para +z ----------
  'peca-ar': () => { const k = new Kit(); k.box(0.86, 0.58, 0.34, '#c9ccca', [0.6, 0.2, 0, 0], 0, 0.1, 0.02).box(0.9, 0.04, 0.38, '#a9adab', [0.6, 0.3, 0, 0], 0, 0.67, 0.02);
    k.add(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 18).rotateX(Math.PI / 2), '#1c1e20', [0.8, 0.2, 0, 0], -0.14, 0.39, 0.2).add(new THREE.TorusGeometry(0.22, 0.014, 5, 20), '#8d9290', IRON, -0.14, 0.39, 0.215); for (let i = 0; i < 3; i++) k.add(new THREE.BoxGeometry(0.43, 0.014, 0.012).rotateZ(i * 1.047), '#8d9290', IRON, -0.14, 0.39, 0.222);
    for (let i = 0; i < 5; i++) k.box(0.2, 0.02, 0.02, '#7d8280', IRON, 0.27, 0.2 + i * 0.08, 0.19); for (const s of [-1, 1]) k.box(0.04, 0.05, 0.4, '#3a3c40', IRON, s * 0.33, 0.05, 0.0).box(0.04, 0.3, 0.04, '#3a3c40', IRON, s * 0.33, -0.2, -0.17); k.cyl(0.02, 0.02, 0.9, '#2c2e31', IRON, 0.4, -0.75, -0.16, 6); return [{ geo: k.done(), mat: propMat() }]; },
  // escada de incêndio: um andar (3,2 m): patamar com guarda-corpo e lance até o de cima
  'peca-escada': () => { const k = new Kit(), F = '#1e2024', w = 4.2, d = 1.15; for (let i = 0; i < 9; i++) k.box(w, 0.035, 0.07, F, IRON, 0, 0, -d / 2 + 0.07 + i * 0.125); for (const s of [-1, 1]) k.box(0.06, 0.08, d, F, IRON, s * w / 2, -0.05, 0); k.box(w, 0.09, 0.05, F, IRON, 0, -0.06, d / 2);
    for (const y of [0.55, 1.05]) { k.box(w, 0.035, 0.035, F, IRON, 0, y, d / 2); for (const s of [-1, 1]) k.box(0.035, 0.035, d, F, IRON, s * w / 2, y, 0); } for (let i = 0; i <= 14; i++) k.box(0.02, 1.05, 0.02, F, IRON, -w / 2 + i * w / 14, 0, d / 2); for (const s of [-1, 1]) for (const z of [-0.3, 0.1]) k.box(0.02, 1.05, 0.02, F, IRON, s * w / 2, 0, z);
    for (const s of [-1, 1]) k.add(new THREE.BoxGeometry(0.05, 1.3, 0.05).rotateX(0.75), F, IRON, s * (w / 2 - 0.3), -0.45, -0.1);
    const N = 11, x0 = -1.5, x1 = 1.45, H = 3.2, L = Math.hypot(x1 - x0, H), A = Math.atan2(H, x1 - x0); for (const z of [-0.36, 0.1]) k.add(new THREE.BoxGeometry(L, 0.12, 0.035).rotateZ(A), F, IRON, (x0 + x1) / 2, H / 2, z).add(new THREE.BoxGeometry(L, 0.03, 0.03).rotateZ(A), F, IRON, (x0 + x1) / 2, H / 2 + 0.85, z); for (let i = 1; i < N; i++) k.box(0.22, 0.025, 0.46, F, IRON, x0 + (x1 - x0) * i / N, H * i / N, -0.13);
    return [{ geo: k.done(), mat: propMat() }]; },
  // sacada de ferro com floreira
  'peca-sacada': () => { const k = new Kit(), F = '#191a1d'; k.box(2.7, 0.14, 0.8, '#a19c92', STONE, 0, 0, 0).box(2.5, 0.12, 0.6, '#8d887f', STONE, 0, -0.12, -0.06); for (const s of [-1, 1]) k.add(new THREE.BoxGeometry(0.16, 0.3, 0.5), '#a19c92', STONE, s * 1.0, -0.2, -0.12); for (let i = 0; i <= 16; i++) k.box(0.022, 0.85, 0.022, F, IRON, -1.3 + i * 0.1625, 0.14, 0.36); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.box(0.022, 0.85, 0.022, F, IRON, s * 1.3, 0.14, 0.3 - i * 0.2);
    k.box(2.66, 0.05, 0.06, F, IRON, 0, 0.98, 0.36); for (const s of [-1, 1]) k.box(0.05, 0.05, 0.75, F, IRON, s * 1.3, 0.98, 0); k.box(2.1, 0.2, 0.22, '#6d4a34', WOOD, 0, 0.5, 0.5); return [{ geo: k.done(), mat: propMat() }, bush(63, [[-0.7, 0.72, 0.5, 0.22], [0, 0.74, 0.5, 0.24], [0.7, 0.72, 0.5, 0.22]], 60, 0.18, true)]; },
  // toldo listrado curvo (cor do objeto)
  'peca-toldo': () => { const k = new Kit(), W = 4.4, N = 14, wv = W / N, R = 1.25; for (let i = 0; i < N; i++) { const c = i % 2 ? '#efe7d6' : '#ffffff', t = i % 2 ? 0 : 1, x = -W / 2 + (i + 0.5) * wv; for (let a = 0; a < 4; a++) { const a0 = a / 4 * 1.25, a1 = (a + 1) / 4 * 1.25, y0 = R * Math.cos(a0), z0 = R * Math.sin(a0), y1 = R * Math.cos(a1), z1 = R * Math.sin(a1), L = Math.hypot(y1 - y0, z1 - z0) + 0.01; k.add(new THREE.BoxGeometry(wv, 0.02, L).rotateX(Math.atan2(y0 - y1, z1 - z0)), c, [0.9, 0, 0, t], x, (y0 + y1) / 2 - 0.35, (z0 + z1) / 2 - 0.62); }
      k.add(new THREE.CylinderGeometry(wv / 2, wv / 2, 0.02, 8, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2).scale(1, 1.2, 1), c, [0.9, 0, 0, t], x, 0.05, 0.57); }
    for (const s of [-1, 1]) k.add(new THREE.CylinderGeometry(0.015, 0.015, 1.25, 6).rotateX(Math.PI / 2 - 0.1), BLK, IRON, s * (W / 2 - 0.05), 0.0, -0.04); return [{ geo: k.done(), mat: propMat() }]; },
  // placas saindo da parede: cruz de farmácia, xícara e letreiro alto (a cor do objeto é a cor acesa)
  'peca-placa': () => { const k = new Kit(); k.box(0.05, 0.05, 0.95, BLK, IRON, 0, 0.95, -0.05); for (const s of [-1, 1]) { k.box(0.02, 0.62, 0.2, '#ffffff', [0.4, 0, 0.9, 1], s * 0.07, 0.16, 0.12).box(0.02, 0.2, 0.62, '#ffffff', [0.4, 0, 0.9, 1], s * 0.07, 0.37, 0.12); } k.box(0.12, 0.7, 0.27, '#121416', IRON, 0, 0.12, 0.12).box(0.12, 0.27, 0.7, '#121416', IRON, 0, 0.335, 0.12); return [{ geo: k.done(), mat: propMat() }]; },
  'peca-placa2': () => { const k = new Kit(); k.box(0.05, 0.05, 1.0, BLK, IRON, 0, 1.0, -0.05).add(new THREE.CylinderGeometry(0.42, 0.42, 0.09, 26).rotateZ(Math.PI / 2), '#17191c', IRON, 0, 0.5, 0.08); for (const s of [-1, 1]) { k.add(new THREE.TorusGeometry(0.39, 0.018, 6, 28).rotateY(Math.PI / 2), '#ffffff', [0.4, 0, 0.9, 1], s * 0.05, 0.5, 0.08).box(0.02, 0.2, 0.26, '#fff2dc', [0.4, 0, 0.8, 0], s * 0.055, 0.34, 0.06).add(new THREE.TorusGeometry(0.065, 0.018, 6, 14).rotateY(Math.PI / 2), '#fff2dc', [0.4, 0, 0.8, 0], s * 0.055, 0.45, 0.21); for (const z of [-0.02, 0.06, 0.14]) k.box(0.016, 0.12, 0.018, '#fff2dc', [0.4, 0, 0.7, 0], s * 0.055, 0.6, z); }
    for (const z of [-0.12, 0.28]) k.box(0.015, 0.14, 0.015, BLK, IRON, 0, 0.88, z); return [{ geo: k.done(), mat: propMat() }]; },
  'peca-placa3': () => { const k = new Kit(); for (const y of [0.35, 3.0]) k.box(0.05, 0.05, 1.0, BLK, IRON, 0, y, -0.05); k.box(0.16, 3.4, 0.62, '#15171b', IRON, 0, 0, 0.17); for (const s of [-1, 1]) { k.box(0.02, 3.24, 0.03, '#ffffff', [0.4, 0, 0.9, 1], s * 0.085, 0.08, 0.43).box(0.02, 3.24, 0.03, '#ffffff', [0.4, 0, 0.9, 1], s * 0.085, 0.08, -0.09); const L = [[1, 1, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [0, 1, 1, 1], [1, 1, 1, 1]]; L.forEach((q, i) => { const y = 2.6 - i * 0.56; if (q[0]) k.box(0.02, 0.06, 0.28, '#ffe9c4', [0.4, 0, 0.9, 0], s * 0.085, y + 0.34, 0.17); if (q[1]) k.box(0.02, 0.06, 0.28, '#ffe9c4', [0.4, 0, 0.9, 0], s * 0.085, y + 0.17, 0.17); if (q[2]) k.box(0.02, 0.4, 0.06, '#ffe9c4', [0.4, 0, 0.9, 0], s * 0.085, y, 0.06); if (q[3]) k.box(0.02, 0.4, 0.06, '#ffe9c4', [0.4, 0, 0.9, 0], s * 0.085, y, 0.28); }); } return [{ geo: k.done(), mat: propMat() }]; },
  // mesa de café com guarda-sol (cor do objeto) e cadeiras
  'peca-mesa': () => { const k = new Kit(), F = '#24262a'; k.cyl(0.26, 0.22, 0.04, F, IRON, 0, 0, 0, 16).cyl(0.03, 0.03, 2.4, '#d8d4ca', [0.5, 0.3, 0, 0], 0, 0.04, 0, 8).cyl(0.42, 0.42, 0.035, '#8a6238', WOOD, 0, 0.73, 0, 22); for (let i = 0; i < 8; i++) { const g = new THREE.ConeGeometry(1.25, 0.5, 1, 1, true, i * Math.PI / 4, Math.PI / 4); k.add(g, i % 2 ? '#efe7d6' : '#ffffff', [0.9, 0, 0, i % 2 ? 0 : 1], 0, 2.45, 0).add(new THREE.CylinderGeometry(1.25, 1.27, 0.14, 1, 1, true, i * Math.PI / 4, Math.PI / 4), i % 2 ? '#efe7d6' : '#ffffff', [0.9, 0, 0, i % 2 ? 0 : 1], 0, 2.13, 0); }
    k.cyl(0.05, 0.045, 0.09, '#f2efe8', [0.3, 0, 0, 0], 0.16, 0.765, 0.1, 10).cyl(0.09, 0.09, 0.01, '#f2efe8', [0.3, 0, 0, 0], 0.16, 0.765, 0.1, 12).cyl(0.03, 0.05, 0.12, '#b34a3a', [0.6, 0, 0, 0], -0.14, 0.765, -0.06, 8);
    for (const [a, r] of [[0.5, 0.82], [2.7, 0.85], [4.4, 0.88]]) { const c = new Kit(); c.box(0.4, 0.035, 0.4, '#7a5334', WOOD, 0, 0.45, 0).box(0.38, 0.28, 0.03, '#7a5334', WOOD, 0, 0.64, 0.2); for (const x of [-0.17, 0.17]) c.box(0.03, 0.45, 0.03, F, IRON, x, 0, -0.17).box(0.03, 0.92, 0.03, F, IRON, x, 0, 0.19); const g = c.done(); g.rotateY(Math.PI / 2 - a); g.translate(Math.cos(a) * r, 0, Math.sin(a) * r); k.g.push(g); } return [{ geo: k.done(), mat: propMat() }]; },
  'peca-bicicletas': () => { const k = new Kit(), cs = ['#2f6f8a', '#a8322a', '#d8a63a']; for (let i = 0; i < 4; i++) k.add(new THREE.TorusGeometry(0.3, 0.025, 6, 14, Math.PI).rotateY(Math.PI / 2), '#8d9298', [0.3, 0.8, 0, 0], -1.05 + i * 0.7, 0.42, -0.35).box(0.05, 0.42, 0.05, '#8d9298', [0.3, 0.8, 0, 0], -1.05 + i * 0.7, 0, -0.65).box(0.05, 0.42, 0.05, '#8d9298', [0.3, 0.8, 0, 0], -1.05 + i * 0.7, 0, -0.05);
    cs.forEach((c, i) => { const x = -0.7 + i * 0.7 + 0.06, P = [0.3, 0.4, 0, 0], bar = (z0, y0, z1, y1, r = 0.018, col = c) => { const L = Math.hypot(z1 - z0, y1 - y0); k.add(new THREE.CylinderGeometry(r, r, L, 6).rotateX(Math.atan2(z1 - z0, y1 - y0)), col, P, x, (y0 + y1) / 2, (z0 + z1) / 2); };
      for (const z of [-0.5, 0.52]) { k.add(new THREE.TorusGeometry(0.32, 0.022, 6, 22).rotateY(Math.PI / 2), '#141517', [0.9, 0, 0, 0], x, 0.34, z); for (let a = 0; a < 4; a++) k.add(new THREE.BoxGeometry(0.006, 0.6, 0.006).rotateX(a * 0.785), '#b9bdc2', IRON, x, 0.34, z); } bar(-0.5, 0.34, -0.16, 0.36); bar(-0.16, 0.36, -0.28, 0.86); bar(-0.16, 0.36, 0.38, 0.78); bar(-0.26, 0.76, 0.38, 0.8); bar(-0.5, 0.34, -0.26, 0.76); bar(0.52, 0.34, 0.36, 0.95); k.box(0.09, 0.05, 0.24, '#241b16', WOOD, x, 0.87, -0.3).add(new THREE.CylinderGeometry(0.014, 0.014, 0.5, 6).rotateZ(Math.PI / 2), '#24262a', IRON, x, 0.97, 0.34); }); return [{ geo: k.done(), mat: propMat() }]; },
  'peca-jornal': () => { const k = new Kit(), rnd = rngOf(9), G = '#23473a', g2 = '#1b382e'; k.box(3, 2.35, 1.7, G, [0.5, 0.2, 0, 0], 0, 0, -0.15).box(3.5, 0.12, 2.5, g2, [0.5, 0.2, 0, 0], 0, 2.35, 0.1).box(3.1, 0.3, 1.9, G, [0.5, 0.2, 0, 0], 0, 2.47, -0.1).box(3.2, 0.06, 2.0, GOLD, [0.35, 0.8, 0, 0], 0, 2.77, -0.1).box(2.6, 1.35, 0.06, '#ffdca0', [0.6, 0, 0.35, 0], 0, 0.85, 0.7).box(2.8, 0.08, 0.6, '#6e4a2e', WOOD, 0, 0.8, 0.95);
    const M2 = ['#c8412f', '#e8b83a', '#2f6fa8', '#efe9dc', '#4f8a4a', '#7a4a8a', '#e07a3a']; for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) k.box(0.22, 0.27, 0.02, M2[Math.floor(rnd() * 7)], [0.6, 0, 0.12, 0], -1.12 + i * 0.28, 0.93 + r * 0.31, 0.75); for (let i = 0; i < 6; i++) k.box(0.36, 0.06 + rnd() * 0.12, 0.28, i % 2 ? '#efe9dc' : '#d8d2c2', [0.9, 0, 0, 0], -1.1 + i * 0.44, 0.88, 1.0); for (const s of [-1, 1]) for (let r = 0; r < 3; r++) for (let i = 0; i < 3; i++) k.box(0.02, 0.3, 0.22, M2[Math.floor(rnd() * 7)], [0.6, 0, 0.06, 0], s * 1.52, 0.75 + r * 0.42, -0.6 + i * 0.35); return [{ geo: k.done(), mat: propMat() }]; },
  'peca-correio': () => { const k = new Kit(), P = [0.4, 0.3, 0, 0], B = '#1f4f8a'; k.box(0.5, 0.95, 0.46, B, P, 0, 0.12, 0).add(new THREE.CylinderGeometry(0.25, 0.25, 0.46, 18, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).rotateY(Math.PI), B, P, 0, 1.07, 0).box(0.36, 0.05, 0.03, '#0d1b2e', P, 0, 1.0, 0.235).box(0.3, 0.2, 0.02, '#efe9dc', [0.7, 0, 0, 0], 0, 0.62, 0.235); for (const x of [-0.19, 0.19]) for (const z of [-0.17, 0.17]) k.box(0.07, 0.14, 0.07, '#15171b', IRON, x, 0, z); return [{ geo: k.done(), mat: propMat() }]; },
  'peca-vaso': () => { const k = new Kit(); k.cyl(0.21, 0.29, 0.52, '#7c4a35', [0.8, 0, 0, 0], 0, 0, 0, 14).cyl(0.31, 0.31, 0.07, '#8a563f', [0.8, 0, 0, 0], 0, 0.5, 0, 14).cyl(0.26, 0.26, 0.01, '#2a2118', STONE, 0, 0.57, 0, 12); return [{ geo: k.done(), mat: propMat() }, bush(77, [[0, 0.85, 0, 0.36], [0, 1.2, 0, 0.27], [0, 1.48, 0, 0.17]], 60, 0.2, false)]; },
  'peca-sacos': () => { const k = new Kit(), rnd = rngOf(21); for (let i = 0; i < 6; i++) { const r = 0.26 + rnd() * 0.12, g = new THREE.IcosahedronGeometry(r, 2), p = g.attributes.position; for (let j = 0; j < p.count; j++) { const a = Math.atan2(p.getZ(j), p.getX(j)), w = 1 + 0.07 * Math.sin(a * 7 + i) * (1 - Math.abs(p.getY(j)) / r); p.setXYZ(j, p.getX(j) * w, p.getY(j) * 0.85 + (p.getY(j) > r * 0.8 ? 0.06 : 0), p.getZ(j) * w); } g.computeVertexNormals(); k.add(g, i % 3 ? '#15171a' : '#22301f', [0.35, 0.1, 0, 0], (i % 3 - 1) * 0.5 + rnd() * 0.15, r * 0.8, (i > 2 ? -0.3 : 0.2) + rnd() * 0.1); }
    k.box(0.55, 0.4, 0.45, '#a47c4c', WOOD, 0.95, 0, -0.1, 0, 0.3).box(0.45, 0.3, 0.4, '#96703f', WOOD, 0.98, 0.4, -0.08, 0, -0.2); return [{ geo: k.done(), mat: propMat() }]; },
  // painel no telhado (a cor do objeto é a cor do anúncio)
  'peca-outdoor': () => { const k = new Kit(), F = '#2a2c30'; for (const x of [-3.4, -1.1, 1.1, 3.4]) { k.box(0.14, 5.4, 0.14, F, IRON, x, 0, -0.3).add(new THREE.BoxGeometry(0.1, 3.4, 0.1).rotateX(-0.6), F, IRON, x, 1.4, -1.2); } k.box(8.4, 3.6, 0.22, '#17191d', IRON, 0, 1.7, 0).box(8.0, 3.2, 0.05, '#ffffff', [0.5, 0, 0.5, 1], 0, 1.9, 0.13).box(8.4, 0.1, 0.7, F, IRON, 0, 1.6, 0.3); k.add(new THREE.CircleGeometry(1.15, 32), '#fff6e2', [0.5, 0, 0.6, 0], -2.2, 3.5, 0.17); const st = new THREE.Shape(); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + Math.PI / 2, r = i % 2 ? 0.27 : 0.95; i ? st.lineTo(Math.cos(a) * r, Math.sin(a) * r) : st.moveTo(Math.cos(a) * r, Math.sin(a) * r); } k.add(new THREE.ShapeGeometry(st), '#23262b', [0.5, 0, 0, 0], -2.2, 3.5, 0.19);
    for (const [y, w, h] of [[4.0, 4.0, 0.5], [3.25, 3.2, 0.26], [2.75, 3.6, 0.26], [2.25, 1.8, 0.3]]) k.box(w, h, 0.02, '#fff6e2', [0.5, 0, 0.6, 0], -0.6 + w / 2, y, 0.17); for (const x of [-2.8, 0, 2.8]) k.box(0.3, 0.12, 0.2, '#ffe9c4', [0.4, 0, 1, 0], x, 1.75, 0.62); return [{ geo: k.done(), mat: propMat() }]; },
};
function tree(seed, o) { const t = leafyTree(seed, o); return [{ geo: wood(t.wood), mat: propMat() }, { geo: t.leaf, mat: leafMat(), depth: leafDepth() }]; }
export function bush(seed, b, n, s, flowers) {
  const rnd = rngOf(seed), out = [{ geo: crownGeo(rnd, b.map(([x, y, z, r]) => ({ x, y, z, r })), n, s, { dark: 0.4 }), mat: leafMat(), depth: leafDepth() }];
  if (flowers) { const k = new Kit(), cs = ['#f2efe8', '#d86a8a', '#8a6ad8']; for (let i = 0; i < 26; i++) { const [x, y, z, r] = b[i % b.length], u = rnd() * 6.283, v = 0.2 + rnd() * 0.75, q = Math.sqrt(1 - v * v); k.add(new THREE.OctahedronGeometry(0.045), cs[i % 3], [0.8, 0, 0.03, 0], x + Math.cos(u) * q * r, y + v * r * 0.9, z + Math.sin(u) * q * r); } out.push({ geo: k.done(), mat: propMat(), cast: false }); }
  return out;
}
// lista solta de peças (vila): [{ look, x, z, y?, ry, k, color }] → grupo com as instâncias
export function instanceProps(list) {
  const root = new THREE.Group(), by = new Map(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), U = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  for (const p of list) { if (!by.has(p.look)) by.set(p.look, []); by.get(p.look).push(p); }
  for (const [id, L] of by) for (const part of propParts(id) || []) {
    const im = new THREE.InstancedMesh(part.geo, part.mat, L.length); im.castShadow = part.cast !== false; im.receiveShadow = true; if (part.depth) im.customDepthMaterial = part.depth;
    L.forEach((p, i) => { m.compose(new THREE.Vector3(p.x, terrainHeight(p.x, p.z) + (p.y || 0), p.z), q.setFromAxisAngle(U, p.ry || 0), new THREE.Vector3(1, 1, 1).multiplyScalar(p.k || 1)); im.setMatrixAt(i, m); im.setColorAt(i, c.set(p.color || '#ffffff')); });
    im.computeBoundingSphere(); root.add(im);
  }
  return root;
}
const cache = new Map();
export function propParts(id) { let p = cache.get(id); if (!p && MAKE[id]) cache.set(id, (p = MAKE[id]().flat())); return p || null; }
