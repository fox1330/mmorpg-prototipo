import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CITY, terrainHeight } from '../terrain.js';
import { propParts } from '../look/props.js';
import { NIGHT } from '../look/facade.js';
import { loft } from '../look/body.js';
import { keepShader } from '../look/keep-shader.js';
import { RAMPS } from '../powers/particles.js';

// ---------------------------------------------------------------------------
// Vida da cidade (só navegador, só visual): trânsito que respeita os semáforos e freia para as pessoas,
// pedestres nas calçadas, pombos que levantam voo, vapor dos bueiros e poças de luz dos postes à noite.
// Tudo instanciado (cada grupo é uma chamada de desenho) e parado quando o jogador está longe da cidade.
//   const life = createCityLife({ scene, mapObjects, colliders, fx, dust })
//   life.update(dt, camera, jogador)   life.blast(centro, raio) explosão: carros quebram, pessoas correm
//   life.settings { enabled, cars, people, birds, steam }   (painel dev → Cidade viva)
// ---------------------------------------------------------------------------
const XS = [-143, -97, -51, -5, 41, 87, 133], ZS = [336, 382, 428, 474, 520, 566], AVX = -5; // ruas (tools/cidade.mjs)
const CURB = 0.22, halfX = (i) => (XS[i] === AVX ? 9 : 5), laneX = (i) => (XS[i] === AVX ? 2.5 : 1.6), LANE_Z = 1.6;
const park = (i, j) => i === 0 && (j === 3 || j === 4); // quarteirões do parque (cobrem a rua z = 520)
const rnd = (a = 0, b = 1) => a + Math.random() * (b - a), pick = (a) => a[Math.floor(Math.random() * a.length)];
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1), COL = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
const smooth = THREE.MathUtils.smoothstep;

// ---------- pedestre: boneco liviano (as pernas e os braços andam no shader) ----------
// aZ = (zona de cor: 0 pele 1 roupa 2 calça 3 cabelo 4 sapato, junta, tom)
function personGeo(woman) {
  const out = [];
  const put = (g, zone, joint, tone = 1) => {
    g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = zone; a[i * 3 + 1] = joint; a[i * 3 + 2] = tone; }
    g.setAttribute('aZ', new THREE.BufferAttribute(a, 3)); out.push(g);
  };
  const L = (r, seg = 9, o = {}) => loft(r, seg, { sub: 2, ...o });
  if (woman) {
    put(L([{ y: 0.52, x: 0.2, z: 0.17 }, { y: 0.72, x: 0.172, z: 0.142 }, { y: 0.92, x: 0.15, z: 0.115 }, { y: 1.06, x: 0.112, z: 0.088 }], 12, { bot: false }), 2, 0);
    put(L([{ y: 1.02, x: 0.118, z: 0.092 }, { y: 1.1, x: 0.118, z: 0.092 }, { y: 1.26, x: 0.148, zf: 0.118, zb: 0.092 }, { y: 1.38, x: 0.156, z: 0.092 }, { y: 1.45, x: 0.09, z: 0.066 }], 11), 1, 0);
    put(new THREE.SphereGeometry(0.118, 12, 9).scale(1, 1.05, 1.02).translate(0, 1.628, -0.022), 3, 9); put(L([{ y: 1.27, x: 0.1, z: 0.035, cz: -0.1 }, { y: 1.42, x: 0.118, z: 0.05, cz: -0.085 }, { y: 1.62, x: 0.112, z: 0.07, cz: -0.055 }], 9), 3, 9);
    put(new THREE.BoxGeometry(0.09, 0.17, 0.24).translate(0.2, 0.95, 0.02), 4, 0, 1.6); put(new THREE.BoxGeometry(0.014, 0.52, 0.02).rotateZ(0.45).translate(0.08, 1.22, 0.1), 4, 0, 1.6);
  } else {
    put(L([{ y: 0.84, x: 0.142, z: 0.105 }, { y: 0.98, x: 0.146, z: 0.108 }], 9), 2, 0);
    put(L([{ y: 0.88, x: 0.158, z: 0.118 }, { y: 1.02, x: 0.152, z: 0.112 }, { y: 1.22, x: 0.172, z: 0.12 }, { y: 1.38, x: 0.19, z: 0.112 }, { y: 1.47, x: 0.1, z: 0.074 }], 12), 1, 0);
    put(L([{ y: 1.44, x: 0.062, z: 0.06, h: 1 }, { y: 1.5, x: 0.07, z: 0.066, h: 1 }], 8), 1, 0, 0.7);
    put(new THREE.SphereGeometry(0.117, 12, 8, 0, Math.PI * 2, 0, 1.75).scale(1, 1.04, 1.06).rotateX(-0.32).translate(0, 1.632, -0.012), 3, 9); for (let i = 0; i < 5; i++) put(new THREE.ConeGeometry(0.035, 0.09, 5).rotateX(1.1 + (i % 2) * 0.2).translate((i - 2) * 0.036, 1.705, 0.075), 3, 9, 1.1);
  }
  put(L([{ y: 1.42, x: 0.046, z: 0.046 }, { y: 1.53, x: 0.042, z: 0.042 }], 8), 0, 0, 0.9);
  put(L([{ y: 1.5, x: 0.036, z: 0.04, cz: 0.026 }, { y: 1.53, x: 0.062, z: 0.066, cz: 0.012 }, { y: 1.6, x: 0.086, z: 0.092 }, { y: 1.67, x: 0.088, z: 0.096, cz: -0.004 }, { y: 1.73, x: 0.052, z: 0.06, cz: -0.012 }], 14), 0, 9);
  const w = woman ? 0.17 : 0.205;
  for (const s of [-1, 1]) {
    const j = s < 0 ? 0 : 1, x = s * 0.08;
    put(L([{ y: 0.44, x: woman ? 0.045 : 0.062, z: woman ? 0.047 : 0.066, cx: x }, { y: 0.7, x: 0.072, z: 0.08, cx: x }, { y: 0.92, x: 0.08, z: 0.088, cx: x }], 8), woman ? 0 : 2, 1 + j);
    put(L([{ y: 0.07, x: woman ? 0.03 : 0.052, z: woman ? 0.032 : 0.058, cx: x }, { y: 0.3, x: woman ? 0.045 : 0.056, z: woman ? 0.05 : 0.062, cx: x }, { y: 0.47, x: woman ? 0.045 : 0.062, z: 0.05, cx: x }], 8), woman ? 0 : 2, 3 + j);
    put(L([{ y: 0, x: 0.045, zf: 0.17, zb: 0.075, cx: x }, { y: 0.05, x: 0.048, zf: 0.165, zb: 0.075, cx: x }, { y: 0.11, x: 0.04, zf: 0.05, zb: 0.055, cx: x }], 10), 4, 3 + j);
    put(L([{ y: 1.12, x: 0.042, z: 0.045, cx: s * w }, { y: 1.3, x: 0.05, z: 0.054, cx: s * w }, { y: 1.42, x: 0.052, z: 0.056, cx: s * (w - 0.02) }], 8), 1, 5 + j);
    put(L([{ y: 0.9, x: 0.034, z: 0.037, cx: s * w }, { y: 1.13, x: 0.042, z: 0.045, cx: s * w }], 8), 1, 7 + j, 0.96); put(new THREE.SphereGeometry(0.042, 8, 6).scale(0.65, 1.35, 1).translate(s * w, 0.855, 0.008), 0, 7 + j);
  }
  return mergeGeometries(out);
}
const WALK = /* glsl */ `
attribute vec3 aZ; attribute vec4 iA; // iA: fase do passo, força do passo, pose do braço, inclinação
void cyRot(inout vec3 p, inout vec3 n, float y, float z, float a) { float c = cos(a), s = sin(a); p.y -= y; p.z -= z; p.yz = vec2(p.y * c - p.z * s, p.y * s + p.z * c); p.y += y; p.z += z; n.yz = vec2(n.y * c - n.z * s, n.y * s + n.z * c); }
void cyPose(inout vec3 p, inout vec3 n) {
  float j = aZ.y, ph = iA.x, w = iA.y, sd = mod(j, 2.0) > 0.5 ? 1.0 : -1.0, sw = sin(ph) * sd;
  if (j > 2.5 && j < 4.5) cyRot(p, n, 0.47, 0.0, max(0.0, sin(ph + 1.2) * sd) * 1.05 * w * 1.0);
  if (j > 0.5 && j < 4.5) cyRot(p, n, 0.92, 0.0, -sw * 0.52 * w - 0.04 * w);
  float up = j > 5.5 && j < 6.5 || j > 7.5 && j < 8.5 ? iA.z : 0.0;
  if (j > 6.5 && j < 8.5) cyRot(p, n, 1.13, 0.0, -0.22 - 0.45 * w - up * 1.75);
  if (j > 4.5 && j < 8.5) cyRot(p, n, 1.42, 0.0, sw * 0.5 * w * (1.0 - up) - up * 0.55);
  if (j > 8.5) cyRot(p, n, 1.5, 0.0, up * 0.35);
  if (j < 0.5 || j > 4.5) cyRot(p, n, 0.92, 0.0, iA.w);
  p.y += abs(cos(ph)) * 0.035 * w - 0.02 * w;
}`;
function personMat() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }), d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 iSkin, iCloth, iPants, iHair; varying vec3 vPc, vPp; varying float vPh;' + WALK)
      .replace('#include <beginnormal_vertex>', 'vec3 cyP = position, objectNormal = normal; cyPose(cyP, objectNormal);\nvPp = position; vPh = aZ.y > 8.5 && aZ.x < 0.5 ? 1.0 : 0.0; vPc = (aZ.x < 0.5 ? iSkin : aZ.x < 1.5 ? iCloth : aZ.x < 2.5 ? iPants : aZ.x < 3.5 ? iHair : vec3(0.035, 0.03, 0.028)) * aZ.z;')
      .replace('#include <begin_vertex>', 'vec3 transformed = cyP;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPc, vPp; varying float vPh;')
      .replace('#include <color_fragment>', `diffuseColor.rgb = vPc;
      if (vPh > 0.5 && vPp.z > 0.03) { vec2 e = vec2(abs(vPp.x) - 0.036, vPp.y - 1.612); float o = length(e / vec2(0.0165, 0.0195)), b = step(abs(e.y - 0.034 - e.x * 0.12), 0.0045) * step(abs(e.x), 0.021);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.022, 0.02), max(1.0 - smoothstep(0.8, 1.0, o), b)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9), 1.0 - smoothstep(0.004, 0.006, length(e - vec2(0.004, 0.007))));
        diffuseColor.rgb *= 1.0 - 0.45 * step(abs(vPp.y - 1.553), 0.0028) * step(abs(vPp.x), 0.017); }`);
  };
  m.customProgramCacheKey = () => 'pedestre1';
  d.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + WALK).replace('#include <begin_vertex>', 'vec3 transformed = position, cyN = vec3(0.0, 1.0, 0.0); cyPose(transformed, cyN);'); };
  d.customProgramCacheKey = () => 'pedestre1d';
  return [keepShader(m), d];
}

// ---------- pombo ----------
function birdGeo() {
  const g = [], put = (q, wing, c) => { q = q.index ? q.toNonIndexed() : q; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); const n = q.attributes.position.count, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = wing * Math.abs(q.attributes.position.getX(i)); a[i * 2 + 1] = c; } q.setAttribute('aW', new THREE.BufferAttribute(a, 2)); g.push(q); };
  put(new THREE.SphereGeometry(0.07, 9, 7).scale(0.85, 0.85, 1.7).rotateX(-0.25).translate(0, 0.13, 0), 0, 0.5); put(new THREE.SphereGeometry(0.036, 8, 6).translate(0, 0.225, 0.11), 0, 0.28); put(new THREE.ConeGeometry(0.012, 0.04, 5).rotateX(Math.PI / 2).translate(0, 0.222, 0.155), 0, 0.1);
  put(new THREE.BoxGeometry(0.07, 0.012, 0.13).rotateX(0.2).translate(0, 0.1, -0.16), 0, 0.22); for (const s of [-1, 1]) { put(new THREE.BoxGeometry(0.006, 0.07, 0.006).translate(s * 0.025, 0.035, 0.01), 0, 0.9); const w = new THREE.BoxGeometry(0.26, 0.01, 0.12, 3, 1, 1), p = w.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getX(i) + 0.13) / 0.26; p.setXYZ(i, s * (0.04 + t * 0.26), 0.15 + p.getY(i), p.getZ(i) * (1 - t * 0.55) - t * 0.05); } w.computeVertexNormals(); put(w, s, 0.36); }
  return mergeGeometries(g);
}
function birdMat() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aW, iF; varying float vBc;').replace('#include <begin_vertex>', `vec3 transformed = position; vBc = aW.y; float w = abs(aW.x);
    if (w > 0.001) { float s = sign(aW.x); if (iF.y < 0.5) { transformed.x = s * (0.055 + (w - 0.04) * 0.08); transformed.y = 0.15 - (w - 0.04) * 0.12; transformed.z = position.z * 0.8 - (w - 0.04) * 0.55 + 0.02; } else transformed.y += sin(iF.x) * (w - 0.04) * 1.1; } if (vBc > 0.8 && iF.y > 0.5) transformed.y += 0.05;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBc;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vBc > 0.8 ? vec3(0.75, 0.25, 0.2) : vec3(vBc) * vec3(0.92, 0.97, 1.05);'); };
  m.customProgramCacheKey = () => 'pombo1';
  return keepShader(m);
}
// luz do poste no chão: clareia o que já está desenhado (o piso continua aparecendo)
function poolMat() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, uniforms: { uN: NIGHT },
    vertexShader: 'varying vec2 vU; varying vec3 vC; void main() { vU = uv * 2.0 - 1.0; vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uN; varying vec2 vU; varying vec3 vC; void main() { float r = length(vU); float k = max(0.0, 1.0 - r); gl_FragColor = vec4(vC * (k * k * (0.55 + 1.6 * k * k)) * uN, 1.0); }' });
}

export function createCityLife({ scene, mapObjects, colliders, fx = null, dust = null }) {
  const settings = { enabled: true, cars: 22, people: 44, birds: 30, steam: true };
  const root = new THREE.Group(); root.name = 'vida-da-cidade'; scene.add(root);
  const Y0 = terrainHeight(12, 405), MAX = { cars: 40, people: 80, birds: 48 };
  const sphere = new THREE.Sphere(new THREE.Vector3((CITY.x0 + CITY.x1) / 2, Y0, (CITY.z0 + CITY.z1) / 2), 215);
  const inst = (geo, mat, n, { cast = true, depth = null, color = false } = {}) => {
    const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = cast; m.receiveShadow = cast; if (depth) m.customDepthMaterial = depth; m.boundingSphere = sphere; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.matrixAutoUpdate = false;
    if (color) for (let i = 0; i < n; i++) m.setColorAt(i, COL.set(0xffffff)); root.add(m); return m;
  };
  let time = 0, lightT = 0, bodies = [], bodyT = 0;

  // ---------- semáforos: ciclo único (norte-sul e leste-oeste se revezam) ----------
  const CYCLE = 26; // s
  const nsState = () => { const t = lightT % CYCLE; return t < 11 ? 2 : t < 13 ? 1 : 0; }, ewState = () => { const t = (lightT + CYCLE / 2) % CYCLE; return t < 11 ? 2 : t < 13 ? 1 : 0; };
  let lampsAt = [], lamps = null, pools = null, poolN = 0, seen = null, checkT = 0, shown = -1;
  const DISC = new THREE.CylinderGeometry(0.105, 0.105, 0.05, 14).rotateX(Math.PI / 2), DISCM = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const poolGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  // olha os postes e semáforos do mapa (e quais ainda estão de pé)
  function readMap() {
    const objs = mapObjects.data?.objects || mapObjects.data || [];
    if (seen !== objs) { seen = objs; lampsAt = objs.filter((o) => o.look === 'peca-semaforo').map((o) => ({ o })); pools && root.remove(pools); lamps && root.remove(lamps);
      const L = objs.filter((o) => (o.look === 'peca-postinho' || o.look === 'peca-poste' || o.look === 'peca-poste-fios')); poolN = L.length; pools = inst(poolGeo, POOL, Math.max(1, poolN + MAX.cars), { cast: false, color: true }); pools.renderOrder = 2; pools.userData.list = L;
      lamps = inst(DISC, DISCM, Math.max(1, lampsAt.length * 2), { cast: false, color: true }); shown = -1; }
    let k = 0;
    for (const o of pools.userData.list) { const fio = o.look === 'peca-poste-fios', ro = fio ? ((o.ry || 0) * Math.PI) / 180 : 0, big = fio || o.look === 'peca-poste', gone = mapObjects.groupOf?.(o.id)?.userData.gone, r = gone ? 0 : big ? 7.5 : 5.6; M4.compose(P.set(o.x + (fio ? Math.sin(ro) * 1.9 : 0), terrainHeight(o.x, o.z) + (fio ? 0.12 : CURB + 0.03), o.z + (fio ? Math.cos(ro) * 1.9 : 0)), Q.identity(), S1.set(r, 1, r)); pools.setMatrixAt(k, M4); pools.setColorAt(k++, COL.setRGB(8.5, 5.3, 2.8)); }
    S1.set(1, 1, 1); pools.count = poolN + MAX.cars; pools.instanceMatrix.needsUpdate = true; pools.instanceColor.needsUpdate = true;
    k = 0;
    for (const { o } of lampsAt) { const a = THREE.MathUtils.degToRad(o.ry), gone = mapObjects.groupOf?.(o.id)?.userData.gone, st = nsState(), dy = [0.42, 0.12, -0.18][st === 2 ? 2 : st === 1 ? 1 : 0] - 0.03; COL.setRGB(...(st === 2 ? [0.3, 4.2, 1.5] : st === 1 ? [4.5, 2.4, 0.3] : [5, 0.35, 0.2]));
      for (const [x, y, z] of [[3, 4.72, 0.16], [0, 3.3, 0.32]]) { M4.compose(P.set(o.x + Math.cos(a) * x + Math.sin(a) * z, terrainHeight(o.x, o.z) + o.y + y + dy, o.z - Math.sin(a) * x + Math.cos(a) * z), Q.setFromAxisAngle(UP, a), S1.setScalar(gone ? 0 : 1)); lamps.setMatrixAt(k, M4); lamps.setColorAt(k++, COL); } }
    S1.set(1, 1, 1); if (lampsAt.length) { lamps.instanceMatrix.needsUpdate = true; lamps.instanceColor.needsUpdate = true; } lamps.count = k; shown = nsState();
  }
  const POOL = poolMat();

  // ---------- trânsito ----------
  const KIND = [{ id: 'peca-carro', len: 4.5, w: 0.52 }, { id: 'peca-suv', len: 4.8, w: 0.3 }, { id: 'peca-taxi', len: 4.5, w: 0.13 }, { id: 'peca-onibus', len: 10, w: 0.05 }];
  for (const k of KIND) { const part = propParts(k.id)[0]; k.mesh = inst(part.geo, part.mat, MAX.cars, { color: true }); }
  const PAINT = ['#e9eaec', '#17181b', '#8d9298', '#7a1518', '#1d3452', '#c9ccd0', '#2b2d31', '#3d4a3a', '#a8441f', '#2f5a68'].map((c) => new THREE.Color(c));
  const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // norte, leste, sul, oeste (x, z)
  const okEdge = (i, j, d) => { const [dx, dz] = DIRS[d], a = i + dx, b = j + dz; return a >= 0 && b >= 0 && a < XS.length && b < ZS.length && !(ZS[j] === 520 && Math.min(i, a) === 0 && dx !== 0) && !(ZS[b] === 566 && dx !== 0 && ZS[j] === 566 && false); };
  // pontos de entrada e saída de um cruzamento, na mão certa (direita)
  const inR = (i, j, d) => (DIRS[d][0] ? halfX(i) : 5), side = (i, j, d) => { const [dx, dz] = DIRS[d], o = dz ? laneX(i) : LANE_Z; return [-dz * o, dx * o]; };
  const pt = (i, j, d, r) => { const [sx, sz] = side(i, j, d); return [XS[i] + DIRS[d][0] * r + sx, ZS[j] + DIRS[d][1] * r + sz]; };
  const cars = [];
  function route(c) { // do cruzamento atual até o próximo
    const [dx, dz] = DIRS[c.d], ni = c.i + dx, nj = c.j + dz, a = pt(c.i, c.j, c.d, inR(c.i, c.j, c.d)), b = pt(ni, nj, c.d, -inR(ni, nj, c.d));
    c.seg = { line: true, a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]) }; c.i = ni; c.j = nj; c.s = 0;
    // parada antes da faixa de pedestres
    const x = dz ? (XS[ni] === AVX ? 3.6 : 1) : XS[ni] === AVX ? 3.8 : 1; c.stop = c.seg.len - x - c.k.len / 2;
  }
  function turn(c) {
    const opts = [c.d, c.d, (c.d + 1) % 4, (c.d + 3) % 4].filter((d) => okEdge(c.i, c.j, d)), d = opts.length ? pick(opts) : (c.d + 2) % 4;
    const a = pt(c.i, c.j, c.d, -inR(c.i, c.j, c.d)), b = pt(c.i, c.j, d, inR(c.i, c.j, d)), m = d === c.d ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : (d + 2) % 4 === c.d ? [XS[c.i] + DIRS[c.d][0] * 5, ZS[c.j] + DIRS[c.d][1] * 5] : DIRS[c.d][0] ? [b[0], a[1]] : [a[0], b[1]];
    c.seg = { a, b, m, len: Math.max(2, (Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(m[0] - a[0], m[1] - a[1]) + Math.hypot(b[0] - m[0], b[1] - m[1])) / 2), slow: d !== c.d }; c.d = d; c.s = 0;
  }
  function place(c) {
    const g = c.seg, t = Math.min(1, c.s / g.len); let x, z, dx, dz;
    if (g.line) { x = g.a[0] + (g.b[0] - g.a[0]) * t; z = g.a[1] + (g.b[1] - g.a[1]) * t; dx = g.b[0] - g.a[0]; dz = g.b[1] - g.a[1]; }
    else { const u = 1 - t; x = u * u * g.a[0] + 2 * u * t * g.m[0] + t * t * g.b[0]; z = u * u * g.a[1] + 2 * u * t * g.m[1] + t * t * g.b[1]; dx = 2 * u * (g.m[0] - g.a[0]) + 2 * t * (g.b[0] - g.m[0]); dz = 2 * u * (g.m[1] - g.a[1]) + 2 * t * (g.b[1] - g.m[1]); }
    const l = Math.hypot(dx, dz) || 1; c.fx = dx / l; c.fz = dz / l; c.x = x - c.fz * c.lat; c.z = z + c.fx * c.lat;
    c.yaw = Math.atan2(c.fx, c.fz);
  }
  function newCar(c = {}) {
    for (let k = 0; k < 40; k++) {
      c.i = Math.floor(rnd(0, XS.length)); c.j = Math.floor(rnd(0, ZS.length)); c.d = Math.floor(rnd(0, 4)); if (Math.random() < 0.4) { c.i = 3; c.d = Math.random() < 0.5 ? 0 : 2; }
      if (!okEdge(c.i, c.j, c.d)) continue;
      let r = Math.random(); c.k = KIND.find((q) => (r -= q.w) < 0) || KIND[0]; if (c.k.id === 'peca-onibus' && (c.i !== 3 || DIRS[c.d][0])) c.k = KIND[0];
      c.color = c.k.id === 'peca-taxi' ? new THREE.Color('#e0a21c') : c.k.id === 'peca-onibus' ? new THREE.Color('#2f6b58') : pick(PAINT); c.lat = 0; c.v = 0; c.wait = 0; c.ghost = 0; c.dead = 0; c.pitch = 0; c.max = rnd(0.85, 1.15);
      route(c); c.s = rnd(0, Math.max(1, c.stop)); place(c);
      if (!cars.some((o) => o !== c && !o.dead && Math.hypot(o.x - c.x, o.z - c.z) < 11)) break;
    }
    return c;
  }
  // colisores dos carros perto do jogador (dá para subir em cima)
  const boxes = Array.from({ length: 6 }, () => { const o = { x: 1e6, z: 0, r: 1.05, h: 1.25, dyn: true, car: true }; colliders.push(o); return o; });
  // qualidade menor = menos gente e menos carros
  const amount = (n, max) => Math.max(0, Math.min(max, Math.round(n * Math.min(1, fx?.settings?.quality ?? 1))));
  function stepCars(dt, me) {
    const N = amount(settings.cars, MAX.cars); while (cars.length < N) cars.push(newCar({})); if (cars.length > N) cars.length = N;
    const ns = nsState(), ew = ewState();
    for (const c of cars) {
      if (c.dead > 0) { c.dead -= dt; if (c.dead <= 0) newCar(c); continue; }
      c.ghost = Math.max(0, c.ghost - dt);
      const av = XS[c.i] === AVX && !DIRS[c.d][0]; let want = (av ? 9.5 : 6.8) * c.max * (c.seg.slow ? 0.6 : 1), lat = 0;
      if (c.seg.line) {
        const left = c.stop - c.s, st = DIRS[c.d][1] ? ns : ew;
        if (left > -0.6 && left < 16 && (st === 0 || (st === 1 && left > 4))) want = Math.min(want, Math.max(0, left - 0.2) * 1.1);
        if (c.seg.len - c.s < 12) want = Math.min(want, 6.5);
      }
      if (!c.ghost) {
        for (const o of cars) { if (o === c || o.dead) continue; const dx = o.x - c.x, dz = o.z - c.z; if (dx * dx + dz * dz > 420) continue; const f = dx * c.fx + dz * c.fz, l = -dx * c.fz + dz * c.fx, gap = f - (c.k.len + o.k.len) / 2; if (f > 0.5 && Math.abs(l) < 1.9 + (Math.abs(c.fx * o.fx + c.fz * o.fz) < 0.6 ? 0.9 : 0)) want = Math.min(want, Math.max(0, gap - 1.6) * 1.2); }
        for (const b of bodies) { const dx = b.x - c.x, dz = b.z - c.z; if (dx * dx + dz * dz > 300) continue; const f = dx * c.fx + dz * c.fz - c.k.len / 2, l = -dx * c.fz + dz * c.fx; if (f < -1 || f > 13 || Math.abs(l) > 2.1) continue;
          lat = l > 0 ? Math.max(-1.5, l - 2.1) : Math.min(1.5, l + 2.1); if (Math.abs(l) < 1.35) want = Math.min(want, Math.max(0, f - 1.6) * 1.1); else want = Math.min(want, 3.2); }
      }
      const v0 = c.v; c.v += THREE.MathUtils.clamp(want - c.v, -11 * dt, 3.2 * dt); if (c.v < 0.02) c.v = 0;
      c.pitch += (THREE.MathUtils.clamp((v0 - c.v) / Math.max(dt, 1e-3), -4, 9) * 0.004 - c.pitch) * Math.min(1, dt * 7);
      c.wait = c.v < 0.25 && !(c.seg.line && Math.abs(c.stop - c.s) < 1.2) ? c.wait + dt : 0; if (c.wait > 5) { c.wait = 0; c.ghost = 2.5; } // preso: segue assim mesmo
      c.lat += (lat - c.lat) * Math.min(1, dt * (0.4 + c.v * 0.35)); c.s += c.v * dt;
      if (c.s >= c.seg.len) { const over = c.s - c.seg.len; c.seg.line ? turn(c) : route(c); c.s = over; }
      place(c);
    }
    for (const k of KIND) k.n = 0; let p = 0;
    for (const c of cars) {
      if (c.dead > 0) continue;
      Q.setFromEuler(E.set(c.pitch, c.yaw, 0, 'YXZ')); M4.compose(P.set(c.x, Y0 + 0.02, c.z), Q, S1); c.k.mesh.setMatrixAt(c.k.n, M4); c.k.mesh.setColorAt(c.k.n++, c.color);
      if (p < MAX.cars) { const q = c.k.len / 2 + 4.2; Q.setFromAxisAngle(UP, c.yaw); M4.compose(P.set(c.x + c.fx * q, Y0 + 0.05, c.z + c.fz * q), Q, S1.set(2.6, 1, 6)); pools.setMatrixAt(poolN + p, M4); pools.setColorAt(poolN + p++, COL.setRGB(10, 8.8, 7)); S1.set(1, 1, 1); }
    }
    for (; p < MAX.cars; p++) pools.setMatrixAt(poolN + p, M4.makeScale(0, 0, 0)); pools.instanceMatrix.needsUpdate = true; pools.instanceColor.needsUpdate = true;
    for (const k of KIND) { k.mesh.count = k.n; k.mesh.instanceMatrix.needsUpdate = true; k.mesh.instanceColor.needsUpdate = true; }
    const near = cars.filter((c) => !c.dead && Math.abs(c.x - me.x) + Math.abs(c.z - me.z) < 30).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z)).slice(0, 3);
    boxes.forEach((b, i) => { const c = near[i >> 1]; if (!c) { b.x = 1e6; return; } const o = (i & 1 ? 1 : -1) * c.k.len * 0.24; b.x = c.x + c.fx * o; b.z = c.z + c.fz * o; b.h = c.k.id === 'peca-onibus' ? 3 : 1.25; });
  }

  // ---------- pedestres ----------
  const [PM, PD] = personMat();
  const attr = (g, name, n, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  const crowd = [false, true].map((w) => { const g = personGeo(w), m = inst(g, PM, MAX.people, { depth: PD }); return { m, a: attr(g, 'iA', MAX.people, 4), skin: attr(g, 'iSkin', MAX.people, 3), cloth: attr(g, 'iCloth', MAX.people, 3), pants: attr(g, 'iPants', MAX.people, 3), hair: attr(g, 'iHair', MAX.people, 3), n: 0 }; });
  const K = (l) => l.map((c) => new THREE.Color(c)), SKIN = K(['#f0c9a4', '#e2b08a', '#c98f68', '#9a6a48', '#6d4630', '#f3d3b6']), CLOTH = K(['#24303f', '#7c2f2a', '#b9a88c', '#3d5a49', '#e6e0d2', '#4a4550', '#2f6278', '#c07f35', '#8a8f96', '#1b1c20', '#a35a6e', '#5b6f3c']), PANTS = K(['#23262c', '#2f3b52', '#4a4034', '#5d5f63', '#7a6a52', '#191a1d', '#3b2a35']), HAIR = K(['#17130f', '#3a2416', '#6b4326', '#a87a3d', '#8a8580', '#7a2a1a', '#22283a']);
  // voltas nas calçadas: cada quarteirão é um retângulo
  const loops = [];
  for (let i = 0; i < XS.length; i++) for (let j = 0; j < ZS.length - 1; j++) {
    const x0 = XS[i] + halfX(i), x1 = i + 1 < XS.length ? XS[i + 1] - halfX(i + 1) : CITY.x1 - 1, z0 = ZS[j] + 5, z1 = ZS[j + 1] - 5; if (x1 - x0 < 14 || park(i, j)) continue;
    const a = x0 + (XS[i] === AVX ? 3.1 : 2.35), b = x1 - (XS[i + 1] === AVX ? 3.1 : 2.35), c = z0 + 2.35, d = z1 - 2.35; loops.push({ x0: a, x1: b, z0: c, z1: d, len: 2 * (b - a + d - c), w: 1 / (1 + Math.hypot((a + b) / 2 - AVX, (c + d) / 2 - 440) / 60) });
  }
  const loopSum = loops.reduce((s, l) => s + l.w, 0), pickLoop = () => { let r = Math.random() * loopSum; return loops.find((l) => (r -= l.w) < 0) || loops[0]; };
  function onLoop(l, s, out) { s = ((s % l.len) + l.len) % l.len; const w = l.x1 - l.x0, d = l.z1 - l.z0; if (s < w) return out.set(l.x0 + s, 0, l.z0); s -= w; if (s < d) return out.set(l.x1, 0, l.z0 + s); s -= d; if (s < w) return out.set(l.x1 - s, 0, l.z1); return out.set(l.x0, 0, l.z1 - (s - w)); }
  const people = [], A = new THREE.Vector3(), B = new THREE.Vector3();
  function newPerson(p = {}) {
    Object.assign(p, { l: pickLoop(), s: 0, dir: Math.random() < 0.5 ? 1 : -1, sp: rnd(1.05, 1.65), off: rnd(-0.55, 0.75), ph: rnd(0, 6), woman: Math.random() < 0.5, k: rnd(0.93, 1.07), skin: pick(SKIN), cloth: pick(CLOTH), pants: pick(PANTS), hair: pick(HAIR), amp: 1, up: 0, phone: Math.random() < 0.22, pause: rnd(6, 40), stop: 0, flee: 0, fly: null, lean: 0, yaw: 0, x: 0, z: 0, y: Y0 + CURB });
    p.s = rnd(0, p.l.len); onLoop(p.l, p.s, A); p.x = A.x; p.z = A.z; return p;
  }
  function stepPeople(dt, cam) {
    const N = amount(settings.people, MAX.people); while (people.length < N) people.push(newPerson()); if (people.length > N) people.length = N;
    for (const c of crowd) c.n = 0;
    for (const p of people) {
      let lx = 0;
      if (p.fly) { // jogado pela explosão: voa, cai, levanta e corre
        const f = p.fly; f.t += dt; if (p.y > Y0 + CURB || f.vy > 0) { f.vy -= 18 * dt; p.x += f.vx * dt; p.z += f.vz * dt; p.y = Math.max(Y0 + CURB, p.y + f.vy * dt); f.land = f.t; } lx = -Math.PI / 2 * smooth(f.t, 0, 0.35) * (1 - smooth(f.t - f.land, 2, 2.8)); p.amp *= 0.9;
        if (f.t - f.land > 2.9) { p.fly = null; p.flee = 9; p.jx = p.x; p.jz = p.z; p.back = 1; }
      } else {
        p.flee = Math.max(0, p.flee - dt); if (!p.flee) { p.pause -= dt; if (p.stop > 0) p.stop -= dt; else if (p.pause < 0) { p.pause = rnd(12, 50); p.stop = rnd(2.5, 9); } } else p.stop = 0;
        let v = p.stop > 0 ? 0 : p.flee ? 5.4 : p.sp;
        if (!p.flee && v) for (const b of bodies) { const dx = b.x - p.x, dz = b.z - p.z; if (dx * dx + dz * dz < 1.1) { v = 0; break; } }
        p.s += v * dt * p.dir; onLoop(p.l, p.s, A); onLoop(p.l, p.s + p.dir * 1.1, B); const dx = B.x - A.x, dz = B.z - A.z, l = Math.hypot(dx, dz) || 1, want = Math.atan2(dx, dz);
        let tx = A.x - dz / l * p.off * p.dir, tz = A.z + dx / l * p.off * p.dir; if (p.back > 0) { p.back = Math.max(0, p.back - dt / 1.6); const q = smooth(p.back, 0, 1); tx += (p.jx - tx) * q; tz += (p.jz - tz) * q; }
        const q = Math.min(1, dt * 6); p.x += (tx - p.x) * (p.back > 0 ? 1 : q); p.z += (tz - p.z) * (p.back > 0 ? 1 : q);
        let da = want - p.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); p.yaw += da * Math.min(1, dt * 7);
        p.amp += ((v ? (p.flee ? 1.55 : 1) : 0) - p.amp) * Math.min(1, dt * 6); p.ph += dt * (p.flee ? 11 : 3.5 + p.sp * 2.2) * (v ? 1 : 0); p.up += ((p.phone && !p.flee ? 1 : 0) - p.up) * Math.min(1, dt * 4); p.lean += ((p.flee ? 0.22 : 0.03) - p.lean) * Math.min(1, dt * 4);
      }
      const ex = p.x - cam.x, ez = p.z - cam.z; if (ex * ex + ez * ez > 105 * 105) continue;
      const c = crowd[p.woman ? 1 : 0], i = c.n++; Q.setFromEuler(E.set(lx, p.yaw, 0, 'YXZ')); M4.compose(P.set(p.x, p.y + (lx ? 0.12 * -lx : 0), p.z), Q, S1.setScalar(p.k)); c.m.setMatrixAt(i, M4); c.a.setXYZW(i, p.ph, p.amp, p.up, p.lean); c.skin.setXYZ(i, p.skin.r, p.skin.g, p.skin.b); c.cloth.setXYZ(i, p.cloth.r, p.cloth.g, p.cloth.b); c.pants.setXYZ(i, p.pants.r, p.pants.g, p.pants.b); c.hair.setXYZ(i, p.hair.r, p.hair.g, p.hair.b);
    }
    S1.set(1, 1, 1);
    for (const c of crowd) { c.m.count = c.n; c.m.instanceMatrix.needsUpdate = true; for (const k of ['a', 'skin', 'cloth', 'pants', 'hair']) c[k].needsUpdate = true; }
  }

  // ---------- pombos: bandos que ciscam e levantam voo quando alguém chega ----------
  const bg = birdGeo(), birdM = inst(bg, birdMat(), MAX.birds), iF = attr(bg, 'iF', MAX.birds, 2), birds = [], SPOTS = [[-28,442],[-36,460],[-18,450],[6.8,420],[-16.4,400],[6.8,466],[104,352],[64,366],[-16.4,506],[112,360],[30,388]];
  const flocks = Array.from({ length: 6 }, (_, i) => ({ at: SPOTS[i], busy: 0 }));
  function newBird(i) { const f = flocks[i % flocks.length]; return { f, x: f.at[0] + rnd(-2.2, 2.2), z: f.at[1] + rnd(-2.2, 2.2), y: 0, yaw: rnd(0, 6), t: rnd(0, 3), fly: null, k: rnd(0.9, 1.15) }; }
  function takeOff(f, from) { if (f.busy > 0) return; f.busy = 7; const free = SPOTS.filter((s) => !flocks.some((o) => o.at === s) && Math.hypot(s[0] - from.x, s[1] - from.z) > 14); f.at = pick(free.length ? free : SPOTS); for (const b of birds) if (b.f === f) b.fly = { t: -rnd(0, 0.35), d: rnd(4.2, 6), x0: b.x, z0: b.z, x1: f.at[0] + rnd(-2.2, 2.2), z1: f.at[1] + rnd(-2.2, 2.2), h: rnd(9, 15), c: rnd(-9, 9) }; }
  function stepBirds(dt) {
    const N = amount(settings.birds, MAX.birds); while (birds.length < N) birds.push(newBird(birds.length)); if (birds.length > N) birds.length = N;
    for (const f of flocks) { f.busy -= dt; if (f.busy > 0) continue; for (const b of bodies) if (b.fast && Math.hypot(b.x - f.at[0], b.z - f.at[1]) < 4.6) { takeOff(f, b); break; } }
    birds.forEach((b, i) => {
      b.t -= dt; let y = 0, pitch = 0, flap = 0;
      if (b.fly) { const f = b.fly; f.t += dt; const t = Math.min(1, Math.max(0, f.t / f.d)), e = t * t * (3 - 2 * t), px = b.x, pz = b.z, dx = f.x1 - f.x0, dz = f.z1 - f.z0, l = Math.hypot(dx, dz) || 1, arc = Math.sin(t * Math.PI); b.x = f.x0 + dx * e - dz / l * arc * f.c; b.z = f.z0 + dz * e + dx / l * arc * f.c; y = Math.pow(arc, 0.7) * f.h; if (Math.hypot(b.x - px, b.z - pz) > 1e-4) b.yaw = Math.atan2(b.x - px, b.z - pz); pitch = -0.5 * Math.cos(t * Math.PI) * (t > 0 && t < 1 ? 1 : 0); flap = f.t > 0 ? 1 : 0; b.y = y; if (t >= 1) { b.fly = null; b.y = 0; } }
      else { if (b.t < 0) { b.t = rnd(0.6, 3.2); b.act = Math.random(); if (b.act > 0.55) b.yaw += rnd(-1.4, 1.4); } if (b.act > 0.55 && b.t > 0.4 && Math.hypot(b.x - b.f.at[0] + Math.sin(b.yaw), b.z - b.f.at[1] + Math.cos(b.yaw)) < 3.4) { b.x += Math.sin(b.yaw) * 0.35 * dt; b.z += Math.cos(b.yaw) * 0.35 * dt; } else if (b.act < 0.4) pitch = 0.55 * Math.abs(Math.sin(b.t * 7)); }
      Q.setFromEuler(E.set(pitch, b.yaw, 0, 'YXZ')); M4.compose(P.set(b.x, Y0 + CURB + y, b.z), Q, S1.setScalar(b.k * 1.15)); birdM.setMatrixAt(i, M4); iF.setXY(i, time * 26 + i * 1.7, flap);
    });
    S1.set(1, 1, 1); birdM.count = birds.length; birdM.instanceMatrix.needsUpdate = true; iF.needsUpdate = true;
  }

  // ---------- bueiros com vapor ----------
  const HOLES = [[-7.6,388],[-1.4,416],[-8.2,442],[38.6,405],[-2,481],[-49.2,420],[85,366],[20,426.2],[-30,383.8],[60,384]];
  { const g = propParts('peca-bueiro')?.[0]; if (g) { const m = inst(g.geo, g.mat, HOLES.length, { color: true }); HOLES.forEach(([x, z], i) => m.setMatrixAt(i, M4.makeTranslation(x, Y0 + 0.022, z))); m.castShadow = false; } }
  let steamT = 0; const SV = new THREE.Vector3(), SP = new THREE.Vector3();
  function stepSteam(dt, cam) {
    if (!settings.steam || !fx) return; steamT -= dt; if (steamT > 0) return; steamT = 0.11; const q = fx.settings?.quality ?? 1;
    for (let i = 0; i < 6; i++) { const [x, z] = HOLES[i]; if (Math.hypot(x - cam.x, z - cam.z) > 60 || Math.random() > 0.55 * Math.min(1, q)) continue; fx.smoke.emit({ pos: SP.set(x + rnd(-0.2, 0.2), Y0 + 0.08, z + rnd(-0.2, 0.2)), vel: SV.set(rnd(-0.12, 0.12), rnd(0.5, 1), rnd(-0.12, 0.12)), life: rnd(1.6, 3), size: [0.35, rnd(1.3, 2.1)], ramp: RAMPS.steam, alpha: 0.11, drag: 0.3, buoyancy: 0.25, turbulence: 0.5 }); }
  }

  // ---------- explosões ----------
  let blastT = 0;
  function blast(c, r) {
    if (!settings.enabled || !root.visible || !(r > 0.6) || c.z < CITY.z0 - 40) return;
    for (const k of cars) { if (k.dead) continue; const d = Math.hypot(k.x - c.x, k.z - c.z); if (d < r + 1.6 && Math.abs(c.y - Y0) < r + 2.5) { k.dead = rnd(12, 22); wreck(k); } }
    if (time - blastT < 0.12) return; blastT = time;
    for (const p of people) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d < r + 1.5 && !p.fly && Math.abs(c.y - Y0) < r + 3) p.fly = { t: 0, land: 0, vx: dx / (d || 1) * rnd(5, 9), vz: dz / (d || 1) * rnd(5, 9), vy: rnd(5, 8) }; else if (d < r + 38 && !p.fly) { if (!p.flee) { onLoop(p.l, p.s + 2, A); onLoop(p.l, p.s - 2, B); p.dir = Math.hypot(A.x - c.x, A.z - c.z) > Math.hypot(B.x - c.x, B.z - c.z) ? 1 : -1; } p.flee = rnd(6, 11); } }
    for (const f of flocks) if (Math.hypot(f.at[0] - c.x, f.at[1] - c.z) < r + 45) takeOff(f, c);
  }
  function wreck(k) { // carro atingido: some numa bola de fogo pequena com poeira
    const q = Math.min(1, fx?.settings?.quality ?? 1); SP.set(k.x, Y0 + 0.9, k.z); dust?.burst?.(SP.clone(), new THREE.Vector3(3, 2, 3), 0.7); if (!fx) return; fx.flash(SP.clone(), 2.6, new THREE.Color(5, 2.4, 0.7), 0.25);
    for (let i = 0; i < 26 * q; i++) fx.fire.emit({ pos: SP.clone().add(P.set(rnd(-1, 1), rnd(-0.4, 0.6), rnd(-1.4, 1.4))), vel: new THREE.Vector3(rnd(-3, 3), rnd(2, 7), rnd(-3, 3)), life: rnd(0.4, 0.9), size: [rnd(0.6, 1.2), 0.3], ramp: RAMPS.fire, drag: 1.4, buoyancy: 3, turbulence: 1 });
    for (let i = 0; i < 40 * q; i++) fx.embers.emit({ pos: SP.clone(), vel: new THREE.Vector3(rnd(-9, 9), rnd(3, 13), rnd(-9, 9)), life: rnd(0.6, 1.5), size: [0.13, 0.03], ramp: RAMPS.ember, drag: 0.6, buoyancy: -6 });
  }

  // ---------- passo ----------
  function update(dt, camera, me) {
    const cx = camera.position.x, cz = camera.position.z, far = Math.max(CITY.x0 - cx, 0, cx - CITY.x1, CITY.z0 - cz, cz - CITY.z1); // m até a borda da cidade
    root.visible = settings.enabled && far < 140;
    if (!root.visible) { if (boxes[0].x < 1e5) for (const b of boxes) b.x = 1e6; return; }
    dt = Math.min(dt, 0.1); time += dt; lightT += dt;
    checkT -= dt; if (checkT <= 0 || shown !== nsState()) { checkT = 1; readMap(); }
    bodyT -= dt; if (bodyT <= 0) { bodyT = 0.15; bodies = colliders.filter((c) => (c.dyn || c.npc) && !c.car && c.x < 1e5 && c.z > CITY.z0 - 10); for (const b of bodies) { b.fast = Math.hypot(b.x - (b._lx ?? b.x), b.z - (b._lz ?? b.z)) > 0.12; b._lx = b.x; b._lz = b.z; } }
    if (far < 90 || !cars.length) stepCars(dt, me); if (far < 40 || !people.length) { stepPeople(dt, camera.position); stepBirds(dt); stepSteam(dt, camera.position); }
  }
  readMap();
  return { settings, root, update, blast, cars, people, birds, flocks };
}
