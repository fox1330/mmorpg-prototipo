import * as THREE from 'three';
import { keepShader } from './keep-shader.js';
import { NOISE_PARS, NOISE_U, noiseTex } from './noise.js';

// ---------------------------------------------------------------------------
// Superfícies com textura procedural (reboco, madeira, pedra, telha, palha, terra, calçamento...) em
// cima do material padrão do three.js. O desenho sai da posição no próprio objeto (sem UV), então vale
// para qualquer peça, inclusive as que a destruição corta e as que o jogo junta em lotes.
//   surf(material, 'pedra', { scale })   → o mesmo material
//   surfMat('madeira', 0x553322, {...})  → material novo
// ---------------------------------------------------------------------------
const KINDS = {
  // p = posição local (m), n = normal local, q = plano da face; saem: c (cor), r (rugosidade), h (altura do relevo)
  reboco: `{ vec4 a = nz(q, 5.0), b = nz(q + 3.1, 1.3); c *= 0.80 + a.r * 0.34; c = mix(c, c * vec3(0.78, 0.72, 0.62), smoothstep(0.55, 0.85, b.g) * 0.55);
    c *= 1.0 - 0.28 * (1.0 - smoothstep(0.0, 0.9, p.y)) * step(abs(n.y), 0.5); h = b.g * 0.018 + b.b * 0.006; }`,
  madeira: `{ vec2 w = abs(n.y) > 0.5 ? q.yx : q; float pl = floor(w.x / 0.19), e = abs(fract(w.x / 0.19) - 0.5) * 2.0; float r0 = h21(vec2(pl, 3.0));
    vec4 g = nz(vec2(w.x, w.y * 0.12 + r0 * 7.0), 0.8); vec4 m = nz(w + r0 * 5.0, 2.6);
    c *= (0.62 + r0 * 0.3 + g.b * 0.3 + m.r * 0.16); float gap = smoothstep(0.9, 1.0, e); c *= 1.0 - gap * 0.7; h = -gap * 0.02 + g.b * 0.006; }`,
  barril: `{ float an = atan(n.x, n.z) * 0.38; vec2 w = abs(n.y) > 0.7 ? p.xz : vec2(an, p.y); float pl = floor(w.x / 0.1), e = abs(fract(w.x / 0.1) - 0.5) * 2.0, r0 = h21(vec2(pl, 3.0)); vec4 g = nz(vec2(w.x, w.y * 0.12 + r0 * 7.0), 0.6); c *= 0.6 + r0 * 0.3 + g.b * 0.3; float gap = smoothstep(0.86, 1.0, e); c *= 1.0 - gap * 0.7; h = -gap * 0.012; }`,
  viga: `{ vec4 g = nz(q, 0.7), m = nz(q, 2.1); c *= 0.55 + g.g * 0.45 + m.r * 0.35; h = g.g * 0.014 + g.b * 0.006; }`,
  pedra: `{ vec2 u = q / vec2(0.62, 0.34); float row = floor(u.y); u.x += h21(vec2(row, 1.0)) * 5.0; float col = floor(u.x); vec2 f = fract(u); vec4 a = nz(q, 0.9), b = nz(q, 3.4);
    f += (a.rg - 0.5) * 0.14; vec2 ed = min(f, 1.0 - f) * vec2(0.62, 0.34); float j = smoothstep(0.012, 0.045, min(ed.x, ed.y)); float id = h21(vec2(col, row));
    c *= (0.62 + id * 0.42 + a.b * 0.18) * (0.75 + b.r * 0.4); c = mix(c, c * vec3(0.72, 0.86, 0.58), smoothstep(0.6, 0.8, b.g) * 0.6); c = mix(c * 0.32, c, j); h = j * 0.03 + a.g * 0.02; }`,
  bloco: `{ vec2 u = q / vec2(1.5, 0.8); float row = floor(u.y); u.x += mod(row, 2.0) * 0.5; vec2 f = fract(u); vec4 a = nz(q, 1.4), b = nz(q, 6.0); f += (a.rg - 0.5) * 0.05;
    vec2 ed = min(f, 1.0 - f) * vec2(1.5, 0.8); float j = smoothstep(0.008, 0.05, min(ed.x, ed.y)); float id = h21(vec2(floor(u.x), row) + floor(p.xz * 0.1));
    c *= (0.7 + id * 0.3 + a.b * 0.14) * (0.62 + b.r * 0.62); c = mix(c, vec3(0.16, 0.2, 0.09), smoothstep(0.56, 0.78, b.g) * (0.35 + 0.5 * clamp(n.y, 0.0, 1.0))); c = mix(c * 0.4, c, j); h = j * 0.035 + a.g * 0.035; }`,
  // rochedo de montanha: camadas e rachaduras, sem musgo (mesmas cores da encosta em terrain.js)
  rochedo: `{ vec4 a = nz(q, 4.3), b = nz(q, 17.0), d = nz(q, 1.15); float ck = (1.0 - smoothstep(0.0, 0.035, abs(b.g - 0.5))) * 0.6 + (1.0 - smoothstep(0.0, 0.04, abs(a.g - 0.5))) * 0.45; c = mix(c * vec3(0.4, 0.4, 0.42), c, clamp(b.r * 0.5 + a.r * 0.5, 0.0, 1.0)) * (0.55 + d.r * 0.36 + a.b * 0.3) * (1.0 - ck * 0.45); h = a.r * 0.14 + d.r * 0.03 - ck * 0.06; }`,
  rocha: `{ vec4 a = nz(q, 1.6), b = nz(q, 5.5); c *= 0.5 + a.r * 0.5 + b.r * 0.45; c = mix(c, vec3(0.13, 0.19, 0.06), smoothstep(0.35, 0.8, n.y + (b.g - 0.5) * 0.9) * 0.8); h = a.r * 0.12 + a.g * 0.05; }`,
  telha: `{ vec2 u = vec2(q.x / 0.3, length(vec2(p.y, 0.0)) / 0.24); if (abs(n.y) < 0.2) u.y = q.y / 0.24; float row = floor(u.y); u.x += mod(row, 2.0) * 0.5; vec2 f = fract(u); float id = h21(vec2(floor(u.x), row));
    vec4 a = nz(q, 2.8), b = nz(q, 0.6); float x = abs(f.x - 0.5) * 2.0; float lip = smoothstep(0.0, 0.22, f.y - (1.0 - sqrt(max(0.0, 1.0 - x * x))) * 0.28);
    c *= (0.6 + id * 0.45 + b.b * 0.14) * (0.68 + a.r * 0.5); c = mix(c, vec3(0.13, 0.16, 0.08), smoothstep(0.62, 0.85, a.g) * 0.5); c *= mix(0.38, 1.0, lip); h = (1.0 - f.y) * 0.05 * lip + b.g * 0.006 - x * x * 0.012; }`,
  palha: `{ vec4 a = nz(vec2(q.x, q.y * 0.18), 0.55), b = nz(q, 2.6); float ly = fract(p.y / 0.42 + (b.g - 0.5) * 0.35); c = mix(c, vec3(dot(c, vec3(0.33))) * vec3(1.1, 1.0, 0.84), smoothstep(0.35, 0.7, b.g) * 0.75); c *= (0.55 + a.b * 0.5 + a.g * 0.2) * (0.72 + b.r * 0.4) * (0.62 + 0.38 * smoothstep(0.0, 0.3, ly)); h = a.b * 0.03 + (1.0 - ly) * 0.05; }`,
  terra: `{ vec4 a = nz(q, 7.0), b = nz(q, 1.3), d = nz(q, 0.35); c *= 0.62 + a.r * 0.42 + b.r * 0.22; float s = smoothstep(0.72, 0.84, b.g * 0.6 + d.b * 0.4); c = mix(c, vec3(0.36, 0.34, 0.3), s * 0.7); r = 1.0 - smoothstep(0.62, 0.8, a.g) * 0.35; h = b.r * 0.03 + s * 0.02 + d.b * 0.006; }`,
  calcamento: `{ vec2 u = q / 0.42; vec4 a = nz(q, 6.0), b = nz(q, 0.9); u += (nz(q, 3.0).rg - 0.5) * 0.5; float row = floor(u.y); u.x += mod(row, 2.0) * 0.5 + h21(vec2(row)) * 0.3; vec2 f = fract(u) - 0.5; float id = h21(floor(u));
    float dd = pow(pow(abs(f.x) * 2.0, 4.0) + pow(abs(f.y) * 2.0, 4.0), 0.25) + (b.g - 0.5) * 0.12; float j = 1.0 - smoothstep(0.72, 0.94, dd); c *= (0.62 + id * 0.42 + b.b * 0.12) * (0.68 + a.r * 0.5);
    c = mix(vec3(0.17, 0.135, 0.09) * (0.7 + b.g * 0.6), c, j); r = mix(1.0, 0.62 + id * 0.2, j); h = j * 0.05 + b.g * 0.008; }`,
  tecido: `{ vec4 a = nz(q, 1.8), b = nz(q, 0.25); c *= 0.78 + a.r * 0.32 + b.b * 0.08; h = a.r * 0.02; }`,
  listras: `{ vec4 a = nz(q, 1.8); float s = smoothstep(0.46, 0.5, abs(fract(q.x / 0.62) - 0.5) * 2.0); c = mix(c, vec3(0.8, 0.74, 0.62), s * 0.85); c *= 0.78 + a.r * 0.32; }`,
  casca: `{ vec4 a = nz(vec2(q.x * 1.0, q.y * 0.22), 0.5), b = nz(q, 1.9); float rg = smoothstep(0.25, 0.7, a.g); c *= (0.42 + rg * 0.55) * (0.72 + b.r * 0.45); c = mix(c, vec3(0.12, 0.17, 0.07), smoothstep(0.6, 0.85, b.g) * 0.4); h = rg * 0.045; }`,
};
export const SURF_KINDS = Object.keys(KINDS);

const FLATK = new Set(['reboco', 'madeira', 'pedra', 'bloco', 'telha', 'palha', 'tecido', 'listras']);
export function surf(m, kind, { scale = 1, bump = 1, edge = false } = {}) {
  if (typeof HTMLCanvasElement !== 'undefined') noiseTex();
  const code = KINDS[kind];
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.uniforms.tNoise = NOISE_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSp; varying vec3 vSn; varying vec2 vSe;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvSn = objectNormal; vSp = position; vSe = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSp; varying vec3 vSn; varying vec2 vSe;\nfloat sfR = -1.0, sfH = 0.0;' + NOISE_PARS)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 p = vSp * ${(1 / scale).toFixed(3)}, n = normalize(vSn), an = abs(n);
        // fachada (x,z) tem prioridade sobre o topo só quando a face é mesmo em pé
        ${FLATK.has(kind) ? 'vec2 tg = normalize(vec2(-n.z, n.x) + vec2(1e-4, 0.0)); if (abs(tg.x) < abs(tg.y)) tg *= sign(tg.y); else tg *= sign(tg.x); vec2 q = an.y > 0.92 ? p.xz : vec2(dot(p.xz, tg), p.y);' : 'vec2 q = an.y > max(an.x, an.z) * 1.35 ? p.xz : an.x > an.z ? p.zy : p.xy;'}
        vec3 c = diffuseColor.rgb; float r = -1.0, h = 0.0; ${code}
        diffuseColor.rgb = c; sfR = r; sfH = h;
        ${edge ? 'diffuseColor.a *= smoothstep(0.12, 0.4, vSe.x + (nz(p.xz, 2.6).r - 0.5) * 0.7 + (nz(p.xz, 0.7).g - 0.5) * 0.35);' : ''} }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (sfR >= 0.0) roughnessFactor = sfR;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = bumpN(normal, -vViewPosition, sfH, ${bump.toFixed(2)} * (1.0 - smoothstep(18.0, 55.0, vViewPosition.z)));`);
  };
  m.customProgramCacheKey = () => `surf2|${kind}|${scale}|${bump}|${edge ? 1 : 0}`;
  keepShader(m);
  m.flatShading = m.flatShading || false;
  return m;
}
export const surfMat = (kind, color, o = {}) => {
  const { scale, bump, edge, ...rest } = o;
  return surf(new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...rest }), kind, { scale, bump, edge });
};
