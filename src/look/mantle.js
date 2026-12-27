import * as THREE from 'three';
import { kit, MATTE } from './build.js';

// ---------------------------------------------------------------------------
// Pessoa sentada, toda coberta por um manto pesado (NPC com `manto: '#cor'`): só o vão escuro do capuz e dois olhos fracos.
//   const g = buildMantle('#8b8792')  → grupo no tamanho do corpo (pés em y = 0, frente +z, assento a 1 m)     g.userData.breathe(t)
// ---------------------------------------------------------------------------
const GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });
// de cima para baixo: [y, centro z, meia-largura, meia-profundidade, dobras]
const PROFILE = [[2.36, -0.66, 0.015, 0.015, 0], [2.33, -0.65, 0.1, 0.12, 0], [2.24, -0.62, 0.175, 0.2, 0.01], [2.1, -0.6, 0.2, 0.225, 0.015], [1.95, -0.6, 0.195, 0.21, 0.03], [1.84, -0.62, 0.21, 0.19, 0.05], [1.74, -0.63, 0.36, 0.23, 0.05], [1.6, -0.62, 0.44, 0.27, 0.06], [1.4, -0.58, 0.45, 0.31, 0.08],
  [1.2, -0.5, 0.46, 0.4, 0.08], [1.08, -0.38, 0.5, 0.54, 0.07], [0.98, -0.28, 0.5, 0.6, 0.08], [0.84, -0.22, 0.48, 0.57, 0.12], [0.6, -0.14, 0.5, 0.53, 0.13], [0.3, -0.06, 0.55, 0.53, 0.16], [0.05, 0, 0.66, 0.6, 0.18], [0.02, 0.02, 0.76, 0.72, 0.2]];
export function buildMantle(color = '#8b8792', { N = 72, sub = 4 } = {}) { // N, sub: detalhe das dobras (menos para estátuas)
  const pos = [], col = [], idx = [], C = new THREE.Color(color), rows = [];
  for (let i = 0; i < PROFILE.length - 1; i++) for (let s = 0; s < sub; s++) { const t = s / sub, k = t * t * (3 - 2 * t); rows.push(PROFILE[i].map((v, q) => v + (PROFILE[i + 1][q] - v) * (q === 0 ? t : k))); } rows.push(PROFILE.at(-1));
  rows.forEach(([y, cz, rx, rz, f], r) => {
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), front = Math.max(0, c);
      // dobras: três ondas que descem tortas, mais fundas embaixo; joelhos marcados na frente
      const w = Math.sin(a * 9 + y * 1.6) * 0.5 + Math.sin(a * 15 - y * 2.7 + 1) * 0.3 + Math.sin(a * 5 + 2.2) * 0.35, knee = y < 1.12 && y > 0.1 ? Math.max(0, Math.cos((Math.abs(s) - 0.36) * 5)) * front * 0.09 * Math.min(1, y * 1.6) : 0, k = 1 + f * w + knee;
      const hood = y > 1.93 && y < 2.27 ? Math.max(0, c - 0.66) * 1.0 * Math.sin(((y - 1.93) / 0.34) * Math.PI) : 0; // o capuz entra na altura do rosto
      pos.push(s * rx * k, y + (y < 0.1 ? Math.max(0, w) * 0.03 : 0), cz + c * rz * k * (1 - hood)); const sh = 0.66 + w * f * 3.4 + Math.min(0.2, y * 0.09) - hood * 1.2; col.push(C.r * sh, C.g * sh, C.b * sh);
      if (r && i < N) { const q = r * (N + 1) + i, u = q - N - 1; idx.push(u, q, u + 1, u + 1, q, q + 1); }
    }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const cloth = new THREE.Mesh(g, MATTE), k = kit(), e = kit(), out = new THREE.Group(); cloth.castShadow = cloth.receiveShadow = true;
  k.ball('#070609', 0.145, 0, 2.09, -0.505, { sy: 1.15, sz: 0.62, seg: 20, seg2: 16 }); k.torus('#' + C.clone().multiplyScalar(0.8).getHexString(), 0.152, 0.03, 0, 2.09, -0.445, { sy: 1.2, seg: 32, rx: -0.12 });
  k.cyl('#3a3742', 0.075, 0.075, 0.03, 0, 1.79, -0.4, { rx: Math.PI / 2 - 0.3 }); // fecho do manto
  for (const s of [-1, 1]) e.ball('#cbb8ff', 0.013, s * 0.05, 2.11, -0.417, { sy: 0.55, seg: 8, seg2: 6 }); e.torus('#cbb8ff', 0.045, 0.007, 0, 1.79, -0.383, { rx: -0.3, seg: 20 });
  out.add(cloth, k.mesh(MATTE), e.mesh(GLOW, false)); out.userData.breathe = (t) => { cloth.scale.set(1 + Math.sin(t * 0.9) * 0.006, 1 + Math.sin(t * 0.9) * 0.004, 1 + Math.sin(t * 0.9) * 0.008); }; return out;
}
