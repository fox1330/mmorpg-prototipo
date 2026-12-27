import * as THREE from 'three';
import { NOISE_PARS, NOISE_U } from '../look/noise.js';
import { keepShader } from '../look/keep-shader.js';

// ---------------------------------------------------------------------------
// Materiais das cavernas (navegador). A luz dos cristais, tochas e braseiros está pintada nos vértices: nenhuma luz nova.
//   ROCK    pedra: textura pelos três lados (sem esticar), camadas, rachaduras, musgo perto da boca, umidade embaixo
//           atributos: color = luz pintada · aRk = (canto escuro, claridade de fora, tipo da pedra)
//   LIT     peças construídas (pilares, móveis...): color = cor da peça · aL = luz pintada · aO = claridade de fora
//   CRYSTAL cristais: borda acesa e miolo profundo      GLOW chamas e runas      WATER poças e lago
//   CAVE_U.uIn  0 = câmera/jogador na rua, 1 = dentro (o jogo já baixou a luz do céu)
// ---------------------------------------------------------------------------
export const CAVE_U = { uIn: { value: 0 } };
const OUTLIGHT = (occ) => `{ float oc = mix(${occ}, 1.0, uIn); reflectedLight.directDiffuse *= oc; reflectedLight.directSpecular *= oc; reflectedLight.indirectDiffuse *= oc * AO; reflectedLight.indirectSpecular *= oc * AO; }`;

export const ROCK = new THREE.MeshStandardMaterial({ roughness: 0.95, vertexColors: true, shadowSide: THREE.DoubleSide });
ROCK.onBeforeCompile = (sh) => {
  sh.uniforms.tNoise = NOISE_U; sh.uniforms.uIn = CAVE_U.uIn;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aRk; varying vec3 vRw, vRn, vRk;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRw = (modelMatrix * vec4(position, 1.0)).xyz; vRn = normal; vRk = aRk;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vRw, vRn, vRk; uniform float uIn; vec3 rGlow = vec3(0.0); float rH = 0.0, rR = 0.95, AO = 1.0;${NOISE_PARS}
vec4 tri(vec3 p, vec3 w, float s) { return nz(p.zy, s) * w.x + nz(p.xz, s) * w.y + nz(p.xy, s) * w.z; }`)
    .replace('#include <color_fragment>', `{ vec3 n = normalize(vRn), w = pow(abs(n), vec3(5.0)); w /= w.x + w.y + w.z; vec3 p = vRw;
  vec4 a = tri(p, w, 2.6), b = tri(p * vec3(1.0, 1.35, 1.0), w, 9.5), d = tri(p, w, 0.62);
  float st = p.y * 0.62 + (b.r - 0.5) * 2.6 + (a.r - 0.5) * 0.5, band = abs(fract(st) - 0.5) * 2.0, id = h21(vec2(floor(st), 3.0));   // camadas
  float crack = (1.0 - smoothstep(0.0, 0.03, abs(b.g - 0.5))) * 0.7 + (1.0 - smoothstep(0.0, 0.025, abs(a.g - 0.48))) * 0.35;
  vec3 A = vRk.z < 0.5 ? vec3(0.23, 0.245, 0.275) : vRk.z < 1.5 ? vec3(0.34, 0.265, 0.2) : vec3(0.2, 0.185, 0.215), B = vRk.z < 0.5 ? vec3(0.42, 0.42, 0.42) : vRk.z < 1.5 ? vec3(0.47, 0.385, 0.29) : vec3(0.35, 0.33, 0.37);
  vec3 c = mix(A, B, clamp(b.r * 0.55 + a.r * 0.35 + (id - 0.5) * 0.5, 0.0, 1.0)) * (0.55 + a.b * 0.35 + d.r * 0.4);
  c *= 1.0 - smoothstep(0.86, 1.0, band) * 0.35; c *= 1.0 - crack * 0.55; c = mix(c, vec3(0.62, 0.6, 0.56) * (0.6 + a.b * 0.5), smoothstep(0.7, 0.8, b.b * 0.5 + a.g * 0.5) * 0.35);   // veios claros
  float up = smoothstep(0.62, 0.88, n.y + (a.g - 0.5) * 0.25);
  vec3 dirt = (vRk.z < 1.5 && vRk.z > 0.5 ? vec3(0.25, 0.185, 0.125) : vec3(0.19, 0.175, 0.16)) * (0.55 + a.r * 0.45 + d.b * 0.45); float peb = smoothstep(0.66, 0.74, nz(p.xz, 1.1).g); dirt = mix(dirt, B * (0.6 + d.r * 0.5), peb * 0.55);
  c = mix(c, dirt, up * (1.0 - vRk.y * 0.25)); c = mix(c, vec3(0.13, 0.19, 0.055) * (0.55 + a.b * 0.9), smoothstep(0.2, 0.75, n.y + (b.g - 0.5) * 1.3) * vRk.y * (1.0 - up * 0.6) * (vRk.z > 1.5 ? 0.35 : 0.85));   // musgo onde o céu alcança
  float wet = smoothstep(0.5, 0.68, b.b * 0.35 + b.r * 0.65) * (1.0 - vRk.y); c *= 1.0 - wet * 0.35; rR = mix(0.95, 0.34, wet * (0.6 + d.b * 0.4));
  { // por fora: a mesma rocha da encosta (terrain.js)
    float o = smoothstep(0.9, 1.0, vRk.y) * smoothstep(1.5, 1.6, vRk.z); if (o > 0.0) { vec4 r1 = tri(p, w, 4.3), r2 = tri(p, w, 17.0), r3 = tri(p, w, 61.0), r0 = tri(p, w, 1.15); float ly = p.y * 0.21 + (r3.r - 0.5) * 5.0 + (r2.r - 0.5) * 1.6, bd = abs(fract(ly) - 0.5) * 2.0, li = h21(vec2(floor(ly), 5.0)), ck = (1.0 - smoothstep(0.0, 0.035, abs(r2.g - 0.5))) * 0.5 * smoothstep(0.45, 0.6, r3.b) + (1.0 - smoothstep(0.0, 0.03, abs(r1.g - 0.5))) * 0.3 * smoothstep(0.5, 0.62, r2.b);
      vec3 k = mix(vec3(0.115, 0.108, 0.108), vec3(0.36, 0.325, 0.28), clamp(r2.r * 0.5 + r1.r * 0.35 + (li - 0.5) * 0.45 + (r3.r - 0.5) * 0.4, 0.0, 1.0)) * (0.6 + r0.r * 0.34 + r1.b * 0.26); k *= (1.0 - ck * 0.5) * (1.0 - smoothstep(0.84, 1.0, bd) * 0.42) * mix(0.72, 1.12, smoothstep(0.25, 0.75, r3.g * 0.5 + r2.b * 0.5)); c = mix(c, k, o); } }
  rH = a.b * 0.03 + a.r * 0.05 + b.r * 0.06 - crack * 0.05 - smoothstep(0.86, 1.0, band) * 0.05 + peb * up * 0.02; AO = vRk.x; rGlow = c * vColor * mix(0.35, 1.0, vRk.x) * (0.75 + rH * 3.2); diffuseColor.rgb = c; }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = rR;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += rGlow;')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bumpN(normal, -vViewPosition, rH, 1.0 - smoothstep(16.0, 55.0, vViewPosition.z));')
    .replace('#include <aomap_fragment>', OUTLIGHT('vRk.y'));
};
ROCK.customProgramCacheKey = () => 'caverna3'; keepShader(ROCK);

export const LIT = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.05, vertexColors: true });
LIT.onBeforeCompile = (sh) => {
  sh.uniforms.tNoise = NOISE_U; sh.uniforms.uIn = CAVE_U.uIn;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aL; attribute float aO; varying vec3 vLw, vLn, vL; varying float vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLw = (modelMatrix * vec4(position, 1.0)).xyz; vLn = normal; vL = aL; vO = aO;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vLw, vLn, vL; varying float vO; uniform float uIn; vec3 lG = vec3(0.0); float lH = 0.0, AO = 1.0;${NOISE_PARS}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 n = abs(normalize(vLn)); vec2 q = n.y > max(n.x, n.z) ? vLw.xz : n.x > n.z ? vLw.zy : vLw.xy; vec4 a = nz(q, 1.6), b = nz(q, 6.0);
  float cr = 1.0 - smoothstep(0.0, 0.02, abs(b.g - 0.47)); diffuseColor.rgb *= (0.62 + a.r * 0.45 + a.b * 0.22) * (1.0 - cr * 0.3) * mix(1.0, 0.72 + b.r * 0.5, 0.8); lH = a.b * 0.012 + a.r * 0.014 - cr * 0.012; lG = diffuseColor.rgb * vL; }`)
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lG;')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bumpN(normal, -vViewPosition, lH, 1.0 - smoothstep(10.0, 32.0, vViewPosition.z));')
    .replace('#include <aomap_fragment>', OUTLIGHT('vO'));
};
LIT.customProgramCacheKey = () => 'caverna-peca1'; keepShader(LIT);

export const CRYSTAL = new THREE.MeshStandardMaterial({ roughness: 0.12, metalness: 0, vertexColors: true, flatShading: true });
CRYSTAL.onBeforeCompile = (sh) => {
  sh.uniforms.tNoise = NOISE_U;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCw = (modelMatrix * vec4(position, 1.0)).xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCw;' + NOISE_PARS)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec3 V = normalize(vViewPosition); float f = 1.0 - abs(dot(normal, V)); vec4 a = nz(vCw.xy + vCw.zx * 0.7 + V.xy * 0.35, 1.3), b = nz(vCw.zy - V.zy * 0.5, 0.5);   // o desenho de dentro anda com o olhar: parece fundo
  vec3 c = vColor; totalEmissiveRadiance += c * (0.3 + a.r * 0.75) * (0.55 + 0.45 * b.b) + mix(c, vec3(1.0), 0.45) * (f * f * 0.75 + smoothstep(0.72, 0.8, a.g) * 0.35); diffuseColor.rgb *= 0.35; }`);
};
CRYSTAL.customProgramCacheKey = () => 'caverna-cristal1'; keepShader(CRYSTAL);

export const GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });
export const WATER = new THREE.MeshStandardMaterial({ color: '#0b2a33', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.82 });
WATER.onBeforeCompile = (sh) => {
  sh.uniforms.tNoise = NOISE_U; sh.uniforms.uT = (WATER.userData.uT = { value: 0 });
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWw; varying vec2 vWu;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWw = (modelMatrix * vec4(position, 1.0)).xyz; vWu = uv;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWw; varying vec2 vWu; uniform float uT;' + NOISE_PARS)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ vec4 a = nz(vWw.xz + vec2(uT * 0.12, uT * 0.05), 2.2), b = nz(vWw.xz - vec2(uT * 0.07, -uT * 0.1), 1.1); normal = normalize(normal + (viewMatrix * vec4(a.r - 0.5, 0.0, b.r - 0.5, 0.0)).xyz * 0.16); }')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float e = length(vWu - 0.5) * 2.0; diffuseColor.a *= 1.0 - smoothstep(0.82, 1.0, e + (nz(vWw.xz, 1.7).g - 0.5) * 0.3); totalEmissiveRadiance += vec3(0.02, 0.12, 0.15) * (0.5 + nz(vWw.xz + uT * 0.1, 3.0).r); }');
};
WATER.customProgramCacheKey = () => 'caverna-agua1'; keepShader(WATER);
