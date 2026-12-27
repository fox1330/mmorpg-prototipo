import * as THREE from 'three';
import { CITY, CITY_ZONES, cityK, cityDeep, pitY, mountHeight, MOUNT_GLSL, CAVE_MASK_GLSL, CAVE_HOLE_GLSL, CAVES, CAVE_CUT, CAVE_SKIN, caveAt, vault, caveWall } from './world/relief.js';
import { NOISE_PARS, NOISE_U, noiseTex } from './look/noise.js';
import { FLOWER_GLSL } from './look/fields.js';
import { surfMat } from './look/surf.js';
import { T as TE, terrainOffset, onTerrain } from './world/terrain-edits.js';

// Altura do terreno: planície com ondulações suaves + pequenos relevos (morrinhos,
// lombadas e covas) + bacias dos lagos. O vilarejo e os cercados ficam em terreno plano.
// A mesma fórmula existe em GLSL (TERRAIN_GLSL) para a grama e as folhas acompanharem o chão.
const VX = 0, VZ = 78; // centro do vilarejo (mesmo de village.js)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Cidade (retângulos planos, sem grama nem árvores soltas), montanhas e cavernas: src/world/relief.js
export { CITY, CITY_ZONES, cityK, cityDeep };

function naturalHeight(x, z) {
  const base = Math.sin(x * 0.021) * Math.cos(z * 0.017) * 1.6 + Math.sin(x * 0.063 + z * 0.047) * 0.35;
  // morrinhos arredondados espalhados
  const m = Math.max(0, Math.sin(x * 0.031 + 0.4) * Math.sin(z * 0.027 + 2.0));
  const mounds = m * m * m * 5.5;
  // lombadas e covas médias
  const rolls = Math.sin(x * 0.047 + 1.3) * Math.sin(z * 0.041 + 0.7) * 1.4
              + Math.sin((x + z) * 0.11) * Math.cos((x - z) * 0.093) * 0.45;
  // detalhe fino
  const fine = Math.sin(x * 0.23 + z * 0.17) * Math.sin(z * 0.21 - x * 0.13) * 0.12;
  const relief = mounds + rolls + fine;
  // achata no vilarejo (+ cercados) e perto do ponto inicial
  const flat = smooth(68, 90, Math.hypot(x - VX, z - VZ)) * smooth(8, 22, Math.hypot(x, z));
  return base + relief * flat + mountHeight(x, z);
}

// Lagos: x, z, raio. O nível da água é calculado pela altura do terreno em volta.
export const LAKES = [
  { x: -72, z: -22, r: 18 },
  { x: 118, z: 30, r: 21 },
  { x: 58, z: -135, r: 28 },
  { x: -150, z: 150, r: 23 },
].map((l) => {
  let sum = 0;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    sum += naturalHeight(l.x + Math.cos(a) * l.r * 1.3, l.z + Math.sin(a) * l.r * 1.3);
  }
  return { ...l, level: sum / 24 - 0.25, depth: Math.min(3.2, l.r * 0.13) };
});

// altura com o que foi mudado no editor de terreno (src/world/terrain-edits.js)
// (nas cavernas: o piso delas; a pele da montanha por cima é roofHeight)
export function terrainHeight(x, z) {
  const h = skinHeight(x, z), a = caveAt(x, z);
  if (!a) return h;
  const F = caveFloor(a.cave); if (h <= F) return h; // só corta, nunca aterra (a boca sai rente ao chão)
  if (a.d >= -CAVE_CUT) return F;
  return F + (h - F) * smooth(CAVE_CUT, CAVE_CUT + 3.5, -a.d);
}
// o terreno sem as cavernas (a superfície da montanha)
export function skinHeight(x, z) { return TE.H ? baseHeight(x, z) + terrainOffset(x, z) : baseHeight(x, z); }
// piso de uma caverna: a altura do chão na boca dela
export function caveFloor(c) { return (c.floor ??= baseHeight(c.mouth[0], c.mouth[1]) + 0.1); }
// superfície da montanha por cima de uma caverna (null = céu aberto ou longe)
export function roofHeight(x, z) {
  const a = caveAt(x, z); if (!a) return null;
  const H = a.h, F = caveFloor(a.cave), h = skinHeight(x, z);
  return h > F + H + 1 ? h : null;
}
// dentro de uma caverna coberta: { cave, d (m até a parede), h (altura do teto ali), floor } ou null
const _in = { cave: null, d: 0, h: 0, floor: 0 };
export function insideCave(x, z, y) {
  const a = caveAt(x, z); if (!a || a.d < -1.5) return null;
  const { cave, d, h: H } = a, F = caveFloor(cave);
  if (y > F + H - 0.3 || !(skinHeight(x, z) > F + H + 1)) return null;
  _in.cave = cave; _in.d = d; _in.h = vault(d, H); _in.floor = F; return _in;
}
export { caveWall };
// altura original do mundo, sem as edições
export function baseHeight(x, z) {
  let h = naturalHeight(x, z);
  for (const l of LAKES) {
    const q = Math.hypot(x - l.x, z - l.z) / l.r;
    if (q >= 1.8) continue;
    // fundo em forma de tigela; fora da água, margem subindo devagar
    const target = q < 1 ? l.level - l.depth * (1 - q * q) : l.level + (q - 1) * l.r * 0.12;
    h += (target - h) * (1 - smooth(1.1, 1.8, q));
  }
  const k = cityK(x, z);
  return k > 0 ? h + (CITY.h - h) * k : h;
}

// Altura APROXIMADA (erro de poucos cm), dezenas de vezes mais barata: tabela de 2 em 2 m preenchida
// conforme é usada, com interpolação. Só para efeitos (partículas, poeira, destroços): são milhares por
// quadro. Corpos, colisões e o servidor continuam na conta exata.
const HM = 2, HR = 640, HN = (HR * 2) / HM + 1;
let hTab = null;
function hAt(i, j) {
  const k = i + j * HN;
  let v = hTab[k];
  if (v !== v) v = hTab[k] = terrainHeight(i * HM - HR, j * HM - HR); // NaN = ainda não calculado
  return v;
}
onTerrain((r) => { // terreno editado: refaz só o pedaço da tabela
  if (!hTab) return;
  const a = (v) => Math.max(0, Math.min(HN - 1, v)), i0 = a(Math.floor((r.x0 + HR) / HM) - 1), i1 = a(Math.ceil((r.x1 + HR) / HM) + 1), j0 = a(Math.floor((r.z0 + HR) / HM) - 1), j1 = a(Math.ceil((r.z1 + HR) / HM) + 1);
  for (let j = j0; j <= j1; j++) hTab.fill(NaN, i0 + j * HN, i1 + j * HN + 1);
});
// preenche a tabela nas folgas do navegador: sem isto, o primeiro poder num lugar novo pagava a conta de uma vez
export function fillTerrainIdle() {
  const idle = globalThis.requestIdleCallback; if (!idle) return;
  if (!hTab) hTab = new Float32Array(HN * HN).fill(NaN);
  let k = 0;
  const go = (dl) => { while (k < hTab.length && dl.timeRemaining() > 1) for (let n = Math.min(hTab.length, k + 200); k < n; k++) hAt(k % HN, (k / HN) | 0); if (k < hTab.length) idle(go); };
  idle(go);
}
// a mesma altura aproximada para milhares de pontos de uma vez (pos: x,y,z…; out: altura; use: quais, > 0)
export function floorBulk(pos, out, n, use) {
  if (!hTab) hTab = new Float32Array(HN * HN).fill(NaN);
  const T = hTab;
  for (let q = 0; q < n; q++) {
    if (!(use[q] > 0)) continue;
    const x = pos[q * 3], z = pos[q * 3 + 2], fx = (x + HR) / HM, fz = (z + HR) / HM;
    if (!(fx >= 0 && fz >= 0 && fx < HN - 1 && fz < HN - 1)) { out[q] = terrainHeight(x, z); continue; }
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = i + j * HN;
    const a = T[k], b = T[k + 1], c = T[k + HN], d = T[k + HN + 1], s = a + b + c + d;
    if (s !== s) { out[q] = terrainHeightFast(x, z); continue; } // canto ainda não calculado: calcula e guarda
    out[q] = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
}
export function terrainHeightFast(x, z) {
  const fx = (x + HR) / HM, fz = (z + HR) / HM;
  if (!(fx >= 0 && fz >= 0 && fx < HN - 1 && fz < HN - 1)) return terrainHeight(x, z);
  if (!hTab) hTab = new Float32Array(HN * HN).fill(NaN);
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j;
  const a = hAt(i, j), b = hAt(i + 1, j), c = hAt(i, j + 1), d = hAt(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const f = (v) => v.toFixed(3);
// edições na placa de vídeo: r = altura (m), g = grama (-1 sem .. 1 com), b = altura do piso onde a grama posta nasce. Existe sempre (zerada sem edições): o shader não muda.
// Todo material que usa TERRAIN_GLSL precisa de TERRAIN_U nos uniforms.
export const TERRAIN_U = { tTerr: { value: null } };
export let uploadTerrain = () => {}; // (região) reenvia para a placa de vídeo
if (typeof HTMLCanvasElement !== 'undefined') {
  const N = TE.n, half = new Uint16Array(N * N * 4), tex = new THREE.DataTexture(half, N, N, THREE.RGBAFormat, THREE.HalfFloatType), H = THREE.DataUtils.toHalfFloat;
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true; TERRAIN_U.tTerr.value = tex;
  const fill = (r) => { for (let j = r.j0; j <= r.j1; j++) for (let i = r.i0; i <= r.i1; i++) { const k = j * N + i; half[k * 4] = H(TE.H[k]); half[k * 4 + 1] = H(TE.G[k]); half[k * 4 + 2] = TE.L ? H(TE.L[k]) : 0; } tex.needsUpdate = true; };
  if (TE.H) fill({ i0: 0, j0: 0, i1: N - 1, j1: N - 1 });
  onTerrain(fill); uploadTerrain = (r) => { if (TE.H) fill(r); };
}
export const TERRAIN_GLSL = /* glsl */ `
uniform sampler2D tTerr;
// editor de terreno: x = altura somada, y = grama (-1 sem, 1 com), z = piso embaixo da grama posta
vec3 terrEdit(vec2 p) { return texture2D(tTerr, ((p - vec2(${f(TE.x0)}, ${f(TE.z0)})) / ${f(TE.step)} + 0.5) / ${f(TE.n)}).rgb; }
// cidade: 1 dentro, 0 longe (igual a cityK do JS)
float cityK(vec2 p) {
  float b = 1e9;
${CITY_ZONES.map((c) => `  b = min(b, length(max(max(vec2(${f(c.x0)}, ${f(c.z0)}) - p, vec2(0.0)), p - vec2(${f(c.x1)}, ${f(c.z1)}))));`).join('\n')}
  return 1.0 - smoothstep(0.0, ${f(CITY.edge)}, b);
}
${MOUNT_GLSL}
${CAVE_MASK_GLSL}
float terrainHeight(vec2 p) {
  float base = sin(p.x * 0.021) * cos(p.y * 0.017) * 1.6 + sin(p.x * 0.063 + p.y * 0.047) * 0.35;
  float m = max(0.0, sin(p.x * 0.031 + 0.4) * sin(p.y * 0.027 + 2.0));
  float mounds = m * m * m * 5.5;
  float rolls = sin(p.x * 0.047 + 1.3) * sin(p.y * 0.041 + 0.7) * 1.4
              + sin((p.x + p.y) * 0.11) * cos((p.x - p.y) * 0.093) * 0.45;
  float fine = sin(p.x * 0.23 + p.y * 0.17) * sin(p.y * 0.21 - p.x * 0.13) * 0.12;
  float flatK = smoothstep(68.0, 90.0, length(p - vec2(${VX.toFixed(1)}, ${VZ.toFixed(1)}))) * smoothstep(8.0, 22.0, length(p));
  float h = base + (mounds + rolls + fine) * flatK + mountHeight(p);
  float q, tgt;
${LAKES.map((l) => `  q = length(p - vec2(${f(l.x)}, ${f(l.z)})) / ${f(l.r)};
  if (q < 1.8) {
    tgt = q < 1.0 ? ${f(l.level)} - ${f(l.depth)} * (1.0 - q * q) : ${f(l.level)} + (q - 1.0) * ${f(l.r * 0.12)};
    h += (tgt - h) * (1.0 - smoothstep(1.1, 1.8, q));
  }`).join('\n')}
  h += (${f(CITY.h)} - h) * cityK(p);
  return h + terrEdit(p).x;
}
// 0 dentro da água dos lagos e das cavernas, 1 fora (a grama some)
float lakeMask(vec2 p) {
  float m = caveMask(p) * (1.0 - smoothstep(11.0, 26.0, mountHeight(p) + sin(p.x * 0.21) * sin(p.y * 0.17) * 5.0)); // na rocha não nasce flor
${LAKES.map((l) => `  m = min(m, smoothstep(0.9, 1.0, length(p - vec2(${f(l.x)}, ${f(l.z)})) / ${f(l.r)}));`).join('\n')}
  return m;
}
`;

export const WORLD_HALF = 480; // limite jogável (metros a partir do centro)
// chão para quem está na altura y: no subsolo da torre o chão é o piso de lá (o resto do mundo: o terreno)
export function groundAt(x, z, y) {
  if (y < CITY.h - 1) { const p = pitY(x, z); if (p !== null) return CITY.h + p; }
  // em cima da montanha, com uma caverna embaixo: pisa na pele da montanha
  const a = caveAt(x, z);
  if (a && y > caveFloor(a.cave) + a.h - 0.3) { const r = roofHeight(x, z); if (r !== null) return r; }
  return terrainHeight(x, z);
}
export const WORLD_ZMAX = 596; // ao norte vai mais longe: a cidade fica lá (z de CITY)

// a malha do chão por cima de uma caverna segue a montanha (o piso da caverna é outra malha: caves-view.js)
const groundY = (x, z) => roofHeight(x, z) ?? terrainHeight(x, z);
export function createGround() {
  const size = 1200;
  // seg = quadrados por lado. 480 → 2,5 m por quadrado (o chão acompanha os relevos sem a grama flutuar);
  // menos é mais leve (PCs fracos), com o chão um pouco menos fiel ao relevo
  const groundGeo = (seg) => {
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2).translate(0, 0, 80); // um pouco para o norte (cidade)
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, groundY(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    return geo;
  };
  // menos detalhe = a mesma malha pulando vértices (só troca a lista de triângulos: não refaz nem reenvia o chão)
  const FULL = 480, geo = groundGeo(FULL), levels = new Map([[FULL, geo.index]]);
  let curSeg = FULL;
  const gridIndex = (seg) => {
    const k = FULL / seg, N = FULL + 1, ix = new Uint32Array(seg * seg * 6); let n = 0;
    for (let y = 0; y < seg; y++) for (let x = 0; x < seg; x++) {
      const a = (y * N + x) * k, b = a + k * N, c = b + k, d = a + k;
      ix[n++] = a; ix[n++] = b; ix[n++] = d; ix[n++] = b; ix[n++] = c; ix[n++] = d;
    }
    return new THREE.BufferAttribute(ix, 1);
  };
  // com o chão pouco detalhado (qualidade baixa/automática) os quadrados grandes cortavam por cima das pedras e dos
  // caminhos da vila, que sumiam: ali a malha desce um pouquinho, conforme o tamanho do quadrado (no shader)
  const uCell = { value: size / FULL };

  if (typeof HTMLCanvasElement !== 'undefined') noiseTex();
  // skin = a mesma pintura para a pele da montanha por cima das cavernas (o chão comum tem um buraco ali)
  const paint = (skin) => { const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }), uSkin = { value: skin ? 1 : 0 };
  // relva pintada: tons de verde, terra aparecendo, barranco nas encostas, e o azul dos campos floridos ao longe
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = NOISE_U; sh.uniforms.uCell = uCell; sh.uniforms.uSkin = uSkin; sh.uniforms.tTerr = TERRAIN_U.tTerr;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGw; varying vec3 vGn; uniform float uCell;').replace('#include <begin_vertex>', `#include <begin_vertex>
transformed.y -= (0.03 + uCell * uCell * 0.00035) * (1.0 - smoothstep(48.0 + uCell, 60.0 + uCell * 2.0, distance(position.xz, vec2(${VX.toFixed(3)}, ${VZ.toFixed(3)}))));` + '\nvGw = (modelMatrix * vec4(position, 1.0)).xyz; vGn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGw; varying vec3 vGn; uniform float uSkin; float gH = 0.0, gM = 0.0, gMh = 0.0;' + NOISE_PARS + TERRAIN_GLSL + CAVE_HOLE_GLSL + FLOWER_GLSL)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uSkin < 0.5 && caveHole(vGw.xz) > 0.5) discard;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec2 p = vGw.xz; vec4 a = nz(p, 1.7), b = nz(p, 13.0), d = nz(p, 71.0); float dist = vViewPosition.z;
  vec3 c = mix(vec3(0.075, 0.125, 0.028), vec3(0.17, 0.215, 0.062), b.r * 0.55 + d.r * 0.55); c = mix(c, vec3(0.24, 0.22, 0.09), smoothstep(0.6, 0.85, d.g) * 0.5); c *= 0.62 + a.b * 0.42 + a.r * 0.32;
  float ge = terrEdit(p).y; vec3 lawn = c;
  vec3 soil = vec3(0.17, 0.12, 0.07) * (0.6 + a.r * 0.6 + a.b * 0.2); float sl = 1.0 - normalize(vGn).y;
  c = mix(c, soil, smoothstep(0.66, 0.8, b.g * 0.65 + a.g * 0.35) * (1.0 - smoothstep(20.0, 60.0, dist)) * 0.8); c = mix(c, soil * 1.15, smoothstep(0.045, 0.13, sl + (a.g - 0.5) * 0.03));
  { float alt = smoothstep(4.5, 15.0, vGw.y + (b.r - 0.5) * 7.0); // montanha: rocha nas encostas, campo seco e neve no alto
    if (alt > 0.001) { vec3 N3 = abs(normalize(vGn)), w3 = N3 * N3 * N3; w3 /= w3.x + w3.y + w3.z; vec3 q3 = vGw; // pintura pelos três lados: não estica no paredão
      #define TR(s) (nz(q3.zy, s) * w3.x + nz(q3.xz, s) * w3.y + nz(q3.xy, s) * w3.z)
      vec4 r1 = TR(4.3), r2 = TR(17.0), r3 = TR(61.0), r0 = TR(1.15);
      float ly = q3.y * 0.21 + (r3.r - 0.5) * 5.0 + (r2.r - 0.5) * 1.6, bd = abs(fract(ly) - 0.5) * 2.0, li = h21(vec2(floor(ly), 5.0)), ck = (1.0 - smoothstep(0.0, 0.035, abs(r2.g - 0.5))) * 0.5 * smoothstep(0.45, 0.6, r3.b) + (1.0 - smoothstep(0.0, 0.03, abs(r1.g - 0.5))) * 0.3 * smoothstep(0.5, 0.62, r2.b);
      float steep = smoothstep(0.1, 0.3, sl + (r2.g - 0.5) * 0.22);
      vec3 rock = mix(vec3(0.115, 0.108, 0.108), vec3(0.36, 0.325, 0.28), clamp(r2.r * 0.5 + r1.r * 0.35 + (li - 0.5) * 0.45 + (r3.r - 0.5) * 0.4, 0.0, 1.0)) * (0.6 + r0.r * 0.34 + r1.b * 0.26);
      rock *= (1.0 - ck * 0.5) * (1.0 - smoothstep(0.84, 1.0, bd) * 0.42) * mix(0.72, 1.12, smoothstep(0.25, 0.75, r3.g * 0.5 + r2.b * 0.5));
      vec3 tuft = mix(vec3(0.105, 0.125, 0.045), vec3(0.24, 0.205, 0.105), r2.r) * (0.55 + r1.b * 0.7); // relva seca nos degraus
      vec3 mt = mix(tuft, rock, max(steep, smoothstep(0.52, 0.66, r1.r * 0.4 + r2.b * 0.6) * 0.8)); c = mix(c, mt, alt);
      c = mix(c, vec3(0.6, 0.655, 0.74) * (0.86 + r1.r * 0.2), smoothstep(78.0, 100.0, vGw.y + (r3.r - 0.5) * 46.0 + (r2.r - 0.5) * 16.0) * (1.0 - smoothstep(0.32, 0.52, sl + (r1.g - 0.5) * 0.14)));
      gM = alt; gMh = r2.r * 0.75 + r1.r * 0.24 + r0.r * 0.05 - ck * 0.2 - smoothstep(0.84, 1.0, bd) * 0.16; } }
  c = mix(c, lawn, clamp(ge, 0.0, 1.0)); c = mix(c, soil * 1.2, clamp(-ge, 0.0, 1.0)); // grama posta ou tirada no editor
  float fl = (1.0 - clamp(-ge, 0.0, 1.0)) * flowerField(p) * smoothstep(20.0, 60.0, dist) * (1.0 - smoothstep(0.03, 0.09, sl)) * (0.45 + 0.75 * smoothstep(0.35, 0.65, b.b * 0.4 + b.r * 0.6));
  c = mix(c, vec3(0.15, 0.17, 0.42), clamp(fl * 0.62, 0.0, 0.7)); gH = a.g * 0.04 + a.b * 0.02; diffuseColor.rgb = c; }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bumpN(normal, -vViewPosition, gH, 1.0 - smoothstep(14.0, 45.0, vViewPosition.z)); if (gM > 0.001) normal = bumpN(normal, -vViewPosition, gMh, gM * (1.0 - smoothstep(90.0, 420.0, vViewPosition.z)));');
  };
  mat.customProgramCacheKey = () => 'chao10'; return mat; }, mat = paint(false);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true; mesh.userData.skinMat = paint(true);

  // Anel de chão em baixa resolução até o pé das montanhas: visto do alto (voando)
  // o mundo não termina numa borda quadrada. Fica 0,3 m abaixo para o chão principal ganhar onde se sobrepõem.
  const RINGS = 48, SEGS = 192, R0 = 560, R1 = 3600;
  const rp = [], ri = [];
  for (let i = 0; i <= RINGS; i++) {
    const r = R0 + (R1 - R0) * Math.pow(i / RINGS, 1.6);
    for (let j = 0; j <= SEGS; j++) {
      const a = (j / SEGS) * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      rp.push(x, terrainHeight(x, z) - 0.3 - Math.max(0, r - 1100) * 0.02, z);
    }
  }
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < SEGS; j++) {
    const a = i * (SEGS + 1) + j, b = a + SEGS + 1;
    ri.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  rg.setIndex(ri);
  rg.computeVertexNormals();
  const outer = new THREE.Mesh(rg, mat);
  outer.receiveShadow = true;
  mesh.add(outer);
  // terreno editado: só as fileiras mudadas (altura e normal de cada vértice)
  onTerrain((r) => {
    const N = FULL + 1, P = geo.attributes.position, Q = geo.attributes.normal, p = P.array, q = Q.array, cell = size / FULL, i0 = Math.max(0, r.i0 - 1), i1 = Math.min(FULL, r.i1 + 1), j0 = Math.max(0, r.j0 - 1), j1 = Math.min(FULL, r.j1 + 1);
    for (let j = r.j0; j <= r.j1; j++) for (let i = r.i0; i <= r.i1; i++) { const k = (j * N + i) * 3; p[k + 1] = groundY(p[k], p[k + 2]); }
    const y = (i, j) => p[(Math.min(FULL, Math.max(0, j)) * N + Math.min(FULL, Math.max(0, i))) * 3 + 1];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = (j * N + i) * 3, a = y(i - 1, j) - y(i + 1, j), b = y(i, j - 1) - y(i, j + 1), l = Math.hypot(a, 2 * cell, b); q[k] = a / l; q[k + 1] = 2 * cell / l; q[k + 2] = b / l; }
    for (const A of [P, Q]) { A.clearUpdateRanges(); A.addUpdateRange(j0 * N * 3, (j1 - j0 + 1) * N * 3); A.needsUpdate = true; }
  });
  // troca o detalhe do chão (graphics.js: terrainDetail)
  mesh.userData.setDetail = (seg) => {
    // só divisores de 480 (4, 3, 2 ou 1 vértices por passo)
    seg = [120, 160, 240, 480].reduce((a, b) => (Math.abs(b - seg) < Math.abs(a - seg) ? b : a));
    if (seg === curSeg) return;
    curSeg = seg;
    if (!levels.has(seg)) levels.set(seg, gridIndex(seg));
    geo.setIndex(levels.get(seg)); uCell.value = size / seg;
  };
  return mesh;
}

// pedra: esfera facetada por planos sorteados (lascas), achatada
export function rockGeometry(r, seed) {
  let s = seed * 7919 + 13; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; rnd(); rnd();
  const g0 = new THREE.IcosahedronGeometry(1, 5), p = g0.attributes.position, v = new THREE.Vector3(), P = [];
  for (let i = 0; i < 16; i++) { const y = rnd() * 2 - 1, a = rnd() * 6.283, q = Math.sqrt(1 - y * y); P.push([new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q), 0.62 + rnd() * 0.3]); }
  const sx = 0.85 + rnd() * 0.4, sy = 0.62 + rnd() * 0.3, sz = 0.85 + rnd() * 0.4;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); let k = 1; for (const [n, d] of P) { const c = v.dot(n); if (c > 0.01) k = Math.min(k, d / c); }
    k *= 1 + Math.sin(v.x * 9 + seed) * Math.sin(v.y * 8) * Math.sin(v.z * 10) * 0.035; p.setXYZ(i, v.x * k * r * sx, v.y * k * r * sy, v.z * k * r * sz);
  }
  g0.computeVertexNormals(); return g0;
}

// Pedras espalhadas (dão referência de movimento e têm colisão simples).
export function createRocks(count = 60, avoid = []) {
  const group = new THREE.Group();
  const colliders = [];
  const mat = surfMat('rocha', 0x9a958a, { scale: 1.2 });
  let seed = 1337;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  for (let i = 0; i < count; i++) {
    const x = (rnd() - 0.5) * WORLD_HALF * 1.6;
    const z = (rnd() - 0.5) * WORLD_HALF * 1.6;
    if (Math.hypot(x, z) < 12) continue; // área livre no spawn
    if (avoid.some((a) => Math.hypot(a.x - x, a.z - z) < a.r + 3)) continue;
    const r = 0.6 + rnd() * 1.8;
    for (let k = 0; k < 324; k++) rnd(); // mantém a sequência do sorteio (posições das pedras não mudam)
    const geo = rockGeometry(r, i + 1);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, terrainHeight(x, z) + r * 0.15, z);
    m.userData.r = r;
    m.rotation.y = rnd() * Math.PI * 2;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    colliders.push({ x, z, r: r * 0.95, h: r * 0.8 });
  }
  // terreno editado: as pedras acompanham o chão
  onTerrain((r) => { if (!r.live) for (const m of group.children) if (m.position.x > r.x0 && m.position.x < r.x1 && m.position.z > r.z0 && m.position.z < r.z1) { m.position.y = terrainHeight(m.position.x, m.position.z) + m.userData.r * 0.15; m.updateMatrix(); } });
  return { group, colliders };
}
