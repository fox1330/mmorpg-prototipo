import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { onTerrain } from './terrain-edits.js';
import { TRAILS } from './wilds.js';
import { keepShader } from '../look/keep-shader.js';

// ---------------------------------------------------------------------------
// Trilhas de terra (wilds.js TRAILS): uma faixa só que acompanha o relevo, com a borda sumindo aos poucos.
//   createTrails({ scene })      trailMask() textura: a grama não nasce onde é trilha (grass.js)
// ---------------------------------------------------------------------------
export function createTrails({ scene, color = '#7d6243' }) {
  const pos = [], uv = [], idx = [], N = 6;
  for (const T of TRAILS) {
    const p = T.pts; let len = 0; const base = pos.length / 3;
    p.forEach(([x, z], i) => {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
      if (i) len += Math.hypot(x - p[i - 1][0], z - p[i - 1][1]);
      for (let k = 0; k <= N; k++) { const s = (k / N - 0.5) * T.w; pos.push(x + nx * s, 0, z + nz * s); uv.push(T.w / 2 - Math.abs(s), Math.min(len, 999)); }
      if (i) for (let k = 0; k < N; k++) { const q = base + i * (N + 1) + k, r = q - N - 1; idx.push(r, r + 1, q, r + 1, q + 1, q); }
    });
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const drape = () => { const P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, terrainHeight(P.getX(i), P.getZ(i)) + 0.045); P.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); };
  drape(); onTerrain((r) => { if (!r.live) drape(); });
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 1, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTe, vTw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTe = uv; vTw = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vTe, vTw;
float tH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(tH(i), tH(i+vec2(1,0)), f.x), mix(tH(i+vec2(0,1)), tH(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ float n = tN(vTw * 0.6) * 0.45 + tN(vTw * 2.1) * 0.33 + tN(vTw * 8.0) * 0.22; diffuseColor.rgb *= 0.72 + n * 0.5; float st = smoothstep(0.72, 0.8, tN(vTw * 3.3)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.39, 0.35), st * 0.5);
  diffuseColor.a *= smoothstep(0.02, 0.75, vTe.x - tN(vTw * 1.4) * 0.45) * smoothstep(0.0, 1.5, vTe.y + 0.3); }`);
  };
  mat.customProgramCacheKey = () => 'trilha1'; keepShader(mat);
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.renderOrder = 1; m.name = 'trilhas'; scene.add(m);
  return { mesh: m, mat };
}
// máscara (1 = trilha) para a grama: textura de 1 m por ponto cobrindo -512..512
let mask = null, base = null;
// terrenos do mapa ('ground') além dos 12 que a grama confere um a um: entram na mesma textura [{ x, z, hx, hz, rot }]
export function maskRects(list = []) {
  const S = 1024, a = trailMask().image.data; a.set(base);
  for (const p of list) { const c = Math.cos(p.rot || 0), s = Math.sin(p.rot || 0), R = Math.hypot(p.hx, p.hz) + 1; for (let j = Math.floor(p.z - R); j <= p.z + R; j++) for (let k = Math.floor(p.x - R); k <= p.x + R; k++) { if (Math.abs(k) > 511 || Math.abs(j) > 511) continue; const X = k + 0.5 - p.x, Z = j + 0.5 - p.z, d = Math.max(Math.abs(X * c - Z * s) - p.hx, Math.abs(X * s + Z * c) - p.hz); if (d < 0.5) { const q = (j + 512) * S + k + 512; a[q] = Math.max(a[q], 255 * Math.min(1, 0.5 - d)); } } }
  mask.needsUpdate = true;
}
export function trailMask() {
  if (mask) return mask; const S = 1024, a = new Uint8Array(S * S);
  for (const T of TRAILS) for (let i = 0; i < T.pts.length; i++) {
    const [x, z] = T.pts[i], r = T.w * 0.5 + 0.2;
    for (const [px, pz] of [[x, z], ...(T.pts[i + 1] ? [[(x + T.pts[i + 1][0]) / 2, (z + T.pts[i + 1][1]) / 2]] : [])]) for (let j = Math.floor(pz - r - 1); j <= pz + r + 1; j++) for (let k = Math.floor(px - r - 1); k <= px + r + 1; k++) { const q = (j + 512) * S + k + 512; if (q < 0 || q >= a.length) continue; a[q] = Math.max(a[q], 255 * Math.min(1, Math.max(0, r + 0.5 - Math.hypot(k + 0.5 - px, j + 0.5 - pz)))); }
  }
  base = a.slice(); mask = new THREE.DataTexture(a, S, S, THREE.RedFormat); mask.minFilter = mask.magFilter = THREE.LinearFilter; mask.unpackAlignment = 1; mask.needsUpdate = true; return mask;
}
