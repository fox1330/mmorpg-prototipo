import * as THREE from 'three';
import { keepShader } from './keep-shader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { wind, GUST_GLSL } from '../wind.js';

// ---------------------------------------------------------------------------
// Folhagem frondosa: placas com ramos de folhas pintados (textura única, com transparência), normais
// apontando para fora da copa (luz macia, volume de verdade) e luz do sol atravessando as folhas.
//   leafMat() / leafDepth()              materiais compartilhados (balançam com o vento)
//   crownGeo(rng, [{x,y,z,r,ry}], n, s)  copa: n placas espalhadas na casca das bolhas
// Atributos: position, normal, uv, color (tom + sombra de dentro) — quem usa instancia ou junta.
// ---------------------------------------------------------------------------
export function rngOf(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

let tex = null;
export function leafTexture() {
  if (tex) return tex;
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), rnd = rngOf(77);
  // 2×2 ramos diferentes
  for (let q = 0; q < 4; q++) {
    const ox = (q % 2) * 256, oy = (q >> 1) * 256;
    g.save(); g.beginPath(); g.rect(ox + 1, oy + 1, 254, 254); g.clip(); g.translate(ox + 128, oy + 128);
    const L = [];
    for (let i = 0; i < 150; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 104; L.push([Math.cos(a) * r, Math.sin(a) * r, a + (rnd() - 0.5) * 1.8, 12 + rnd() * 9, i / 150]); }
    for (const [x, y, a, s, k] of L) {
      const l = 24 + k * 44 + rnd() * 16, h = 78 + rnd() * 34;
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = `hsl(${h} ${30 + rnd() * 16}% ${l}%)`; g.beginPath(); g.moveTo(-s, 0); g.quadraticCurveTo(0, -s * 0.62, s, 0); g.quadraticCurveTo(0, s * 0.62, -s, 0); g.fill();
      g.strokeStyle = `hsla(${h} 30% ${l + 16}% / .5)`; g.lineWidth = 1; g.beginPath(); g.moveTo(-s, 0); g.lineTo(s, 0); g.stroke();
      g.restore();
    }
    g.restore();
  }
  tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

const HEAD = `#include <common>
uniform float uWindTime, uWindStrength; uniform vec2 uWindDir;\n${GUST_GLSL}`;
const SWAY = `#include <begin_vertex>
{
  #ifdef USE_INSTANCING
    vec3 wb = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, wp0 = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
    vec3 ax = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    mat3 im = mat3(instanceMatrix[0].xyz / (ax.x * ax.x), instanceMatrix[1].xyz / (ax.y * ax.y), instanceMatrix[2].xyz / (ax.z * ax.z));
  #else
    vec3 wb = vec3(0.0, modelMatrix[3].y, 0.0), wp0 = (modelMatrix * vec4(position, 1.0)).xyz; mat3 im = mat3(1.0);
  #endif
  float hg = clamp((wp0.y - wb.y) * 0.16, 0.0, 1.4); hg *= hg; vec2 wd = normalize(uWindDir);
  float ph = wb.x * 0.13 + wb.z * 0.09, w1 = sin(uWindTime * 1.5 + ph) * 0.5 + sin(uWindTime * 2.7 + ph * 1.7) * 0.2 + 0.4;
  vec2 gst = gustOffset(wb.xz, uWindTime * 2.0), mv = wd * uWindStrength * w1 * 0.16 * hg + gst * 0.14 * hg; mv *= min(1.0, 1.6 / max(length(mv), 1e-3));
  vec3 mvw = vec3(mv.x, -length(mv) * 0.25, mv.y);
  FL
  transformed += mvw * im;
}`;
function windy(m, leaf) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, wind.uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', HEAD).replace('#include <begin_vertex>', SWAY.replace('FL', leaf ? `float lp = dot(floor(position * 1.7), vec3(7.3, 5.1, 9.7)); mvw += vec3(sin(uWindTime * 4.1 + lp), sin(uWindTime * 5.3 + lp * 1.3) * 0.6, cos(uWindTime * 3.7 + lp)) * 0.022 * (0.4 + uWindStrength + length(gst) * 0.6);` : ''));
    if (!leaf || m.isMeshDepthMaterial) return;
    sh.fragmentShader = sh.fragmentShader.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n// de longe a transparência afina a copa: compensa para ela não sumir\ndiffuseColor.a = clamp((diffuseColor.a - 0.42) / max(fwidth(diffuseColor.a), 0.12) + 0.5, 0.0, 1.0);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{ vec3 Ld = directionalLights[0].direction, V = normalize(vViewPosition); float bk = pow(max(dot(-V, Ld), 0.0), 3.0), wr = 0.5 + 0.5 * dot(normal, Ld);
  reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.05, 1.1, 0.45) * directionalLights[0].color * (0.05 * wr + 0.22 * bk); }
#endif`);
  };
  m.customProgramCacheKey = () => 'foliage2|' + (leaf ? 1 : 0);
  keepShader(m);
  return m;
}
let LM = null, LD = null;
export function leafMat() {
  if (LM) return LM;
  LM = windy(new THREE.MeshStandardMaterial({ map: leafTexture(), vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.78, envMapIntensity: 0.6 }), true);
  LM.userData.shared = true;
  return LM;
}
export function leafDepth() {
  if (LD) return LD;
  LD = windy(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTexture(), alphaTest: 0.45, side: THREE.DoubleSide }), true);
  return LD;
}
export const windyWood = (m) => windy(m, false);

// copa: placas nas "bolhas"; dentro/embaixo mais escuro, em cima mais claro e amarelado
export function crownGeo(rnd, blobs, count, size, { hue = 0, flat = 1, dark = 0.34, tone = 1 } = {}) {
  const pos = [], nor = [], uv = [], col = [], idx = [], wts = blobs.map((b) => b.w ?? b.r * b.r), sum = wts.reduce((a, b) => a + b, 0);
  const n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), o = new THREE.Vector3(), cc = new THREE.Color();
  let cx = 0, cy = 0, cz = 0, y0 = 1e9, y1 = -1e9; for (const q of blobs) { cx += q.x / blobs.length; cy += q.y / blobs.length; cz += q.z / blobs.length; y0 = Math.min(y0, q.y - q.r); y1 = Math.max(y1, q.y + q.r); }
  for (let i = 0; i < count; i++) {
    let t = rnd() * sum, k = 0; while (k < blobs.length - 1 && (t -= wts[k]) > 0) k++;
    const B = blobs[k], u = rnd() * 6.283, v = 2 * rnd() - 1, sq = Math.sqrt(1 - v * v), rr = B.r * (0.55 + 0.45 * Math.sqrt(rnd()));
    n.set(sq * Math.cos(u), v, sq * Math.sin(u)); o.set(B.x + n.x * rr, B.y + n.y * rr * (B.ry ?? 0.85), B.z + n.z * rr);
    // placa meio de frente para fora, com giro sorteado
    a.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(1.5 * flat).add(n).normalize();
    b.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(a).normalize(); c.crossVectors(a, b);
    const s = size * (B.s ?? 1) * (0.75 + rnd() * 0.55), q = pos.length / 3, tu = rnd() < 0.5 ? 0 : 0.5, tv = rnd() < 0.5 ? 0 : 0.5;
    // normal: mistura da bolha com a copa toda
    const N = new THREE.Vector3(o.x - cx, (o.y - cy) * 1.1 + 0.4, o.z - cz).normalize().multiplyScalar(0.55).addScaledVector(n, 0.75); N.y += 0.22; N.normalize();
    const h = (o.y - y0) / Math.max(0.1, y1 - y0), edge = rr / B.r, sh = (dark + (1 - dark) * Math.min(1, h * 0.75 + edge * 0.4)) * (0.8 + rnd() * 0.35);
    cc.setRGB(0.8 + hue * 0.8 + h * 0.1, 0.92, 0.78 - h * 0.1 - hue * 0.3).multiplyScalar(sh * tone);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(o.x + (b.x * x + c.x * y) * s, o.y + (b.y * x + c.y * y) * s, o.z + (b.z * x + c.z * y) * s);
      nor.push(N.x, N.y, N.z); uv.push(tu + (x + 1) * 0.25, tv + (y + 1) * 0.25); col.push(cc.r, cc.g, cc.b);
    }
    idx.push(q, q + 1, q + 2, q, q + 2, q + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}

// pinheiro alto: tronco reto e saias de ramos caídos, cada vez menores
export function pineTree(seed, { H = 19, R = 3.3, r0 = 0.34, cards = 250, size = 0.85, base = 3.2, hue = -0.12 } = {}) {
  const rnd = rngOf(seed), wood = [], blobs = [], g = new THREE.CylinderGeometry(r0 * 0.1, r0, H * 0.9, 8, 4).translate(0, H * 0.45 - 0.3, 0); g.deleteAttribute('uv'); wood.push(g); const b = new THREE.CylinderGeometry(r0, r0 * 1.7, 0.7, 9, 1).translate(0, 0.05, 0); b.deleteAttribute('uv'); wood.push(b);
  const N = 9; for (let i = 0; i < N; i++) { const t = i / (N - 1), y = base + (H - base - 0.8) * Math.pow(t, 0.92), r = R * (1 - t) * (0.92 + rnd() * 0.16) + 0.34; blobs.push({ x: (rnd() - 0.5) * 0.3, y, z: (rnd() - 0.5) * 0.3, r, ry: 0.34 + 0.4 * t, w: 0.5 + r * r * 0.5, s: 0.42 + 0.5 * (1 - t) }); if (i < 5) for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283 + i, L = r * 0.8, q = new THREE.CylinderGeometry(0.02, 0.06, L, 4).translate(0, L / 2, 0).rotateZ(-1.75).rotateY(a).translate(0, y + 0.1, 0); q.deleteAttribute('uv'); wood.push(q); } }
  return { wood: mergeGeometries(wood), leaf: crownGeo(rnd, blobs, cards, size, { hue, dark: 0.24, flat: 0.8, tone: 0.72 }) };
}

// árvore frondosa inteira: tronco com raízes e galhos até as bolhas da copa. Altura total ~H
export function leafyTree(seed, { H = 8.5, R = 2.9, trunk = 2.6, r0 = 0.2, cards = 190, size = 0.78, hue = 0 } = {}) {
  const rnd = rngOf(seed), wood = [], blobs = [], UP = new THREE.Vector3(0, 1, 0);
  const seg = (a, b, ra, rb, n = 7) => { const d = b.clone().sub(a), L = d.length(), g = new THREE.CylinderGeometry(rb, ra, L, n, 3).translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())); g.translate(a.x, a.y, a.z); g.deleteAttribute('uv'); wood.push(g); };
  const top = new THREE.Vector3((rnd() - 0.5) * 0.4, trunk, (rnd() - 0.5) * 0.4), mid = top.clone().multiplyScalar(0.5).add(new THREE.Vector3((rnd() - 0.5) * 0.12, 0, (rnd() - 0.5) * 0.12));
  seg(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, 0.28, 0), r0 * 1.9, r0 * 1.12, 9); seg(new THREE.Vector3(0, 0.2, 0), mid, r0 * 1.15, r0 * 0.92, 9); seg(mid, top, r0 * 0.92, r0 * 0.8, 9);
  const N = 6; const crownY = trunk + (H - trunk) * 0.42;
  for (let i = 0; i < N; i++) {
    const a = i / N * 6.283 + rnd() * 0.7, d = R * (0.45 + rnd() * 0.22), e = new THREE.Vector3(Math.cos(a) * d, crownY + (rnd() - 0.42) * (H - trunk) * 0.3, Math.sin(a) * d);
    const k = top.clone().lerp(e, 0.5); k.y += 0.25; seg(top.clone().multiplyScalar(0.86 + rnd() * 0.12), k, r0 * 0.55, r0 * 0.36, 6); seg(k, e, r0 * 0.36, r0 * 0.12, 5);
    blobs.push({ x: e.x, y: e.y, z: e.z, r: R * (0.48 + rnd() * 0.14) });
  }
  const ct = new THREE.Vector3(top.x, crownY + (H - trunk) * 0.2, top.z); seg(top, ct, r0 * 0.7, r0 * 0.2, 6);
  blobs.push({ x: ct.x, y: H - R * 0.62, z: ct.z, r: R * 0.6 }, { x: ct.x, y: crownY + 0.1, z: ct.z, r: R * 0.66 });
  return { wood: mergeGeometries(wood), leaf: crownGeo(rnd, blobs, cards, size, { hue }) };
}
