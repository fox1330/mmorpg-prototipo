import * as THREE from 'three';
import { kit, MATTE } from '../look/build.js';

// ---------------------------------------------------------------------------
// Trajes dos inimigos (só navegador): peças simples presas na cabeça, no tronco e nos ombros, uma malha por parte.
//   wearOutfit(model, id, T)   veste (T: cores do tipo: cloth, hood, mask, band). OUTFITS: lista para o editor.
// Traje novo: uma função em MAKE que devolve { head, torso, armL, armR } (kits de look/build.js; o que faltar fica sem).
// Medidas: cabeça com centro em y 0.11 e raio 0.108; tronco do quadril (0) ao ombro (0.5); braço com o ombro na origem.
// ---------------------------------------------------------------------------
export const OUTFITS = [['', 'Sem traje (lenço, capuz e faixa)'], ['gatuno', 'Gatuno'], ['valentao', 'Valentão'], ['mineiro', 'Mineiro'], ['capataz', 'Capataz'], ['encapuzado', 'Manto e capuz'], ['sentinela', 'Sentinela'], ['vespro', 'Voz do Manto']];
const PI = Math.PI, col = new THREE.Color(), dark = (c, k) => '#' + col.set(c).multiplyScalar(k).getHexString();
// pano em volta do corpo: perfil [[raio, y], ...] de baixo para cima; abre na frente entre -open e +open
const pano = (k, c, prof, { open = 0, t = 0.014, sz = 0.72, x = 0, y = 0, z = 0, rx = 0, folds = 0, seg = 30 } = {}) => {
  const P = prof.map(([r, q]) => new THREE.Vector2(r, q)), I = prof.map(([r, q]) => new THREE.Vector2(Math.max(0.001, r - t), q)).reverse();
  const g = new THREE.LatheGeometry([...P, ...I, P[0].clone()], seg, open, PI * 2 - open * 2);
  if (folds) { const p = g.attributes.position, top = prof.at(-1)[1], bot = prof[0][1]; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)), d = (top - p.getY(i)) / (top - bot), f = 1 + Math.sin(a * 9 + 0.6) * folds * d; p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f); } g.computeVertexNormals(); }
  k.add(g, c, x, y, z, { sz, rx }); return k;
};
const capuz = (k, c, face, eye) => {
  pano(k, c, [[0.15, -0.09], [0.138, -0.02], [0.15, 0.06], [0.155, 0.13], [0.135, 0.205], [0.085, 0.26], [0.012, 0.285]], { open: 0.72, sz: 1.06, z: -0.016, t: 0.016 });
  k.cone(c, 0.075, 0.17, 0, 0.225, -0.125, { rx: -2.15, seg: 14 });
  if (face) k.ball(face, 0.1125, 0, 0.11, 0.002); if (eye) for (const s of [-1, 1]) k.ball(eye, 0.0135, s * 0.04, 0.122, 0.106, { sy: 0.55, sx: 1.4, rz: s * 0.25 });
  return k;
};
const ombro = (k, c, r = 0.1, o = {}) => k.ball(c, r, 0, 0.012, 0, { sx: 1.05, sy: 0.82, sz: 1.1, ...o });
const cinto = (k, c, fivela) => { pano(k, c, [[0.178, -0.03], [0.182, 0.035]], { sz: 0.78 }); k.box(fivela, 0.06, 0.055, 0.02, 0, 0.003, 0.142); return k; };
const MAKE = {
  gatuno(T) {
    const c = T.cloth, h = capuz(kit(), T.hood || c), t = kit(); pano(h, T.mask || '#23211f', [[0.1, 0.0], [0.116, 0.05], [0.117, 0.1]], { sz: 1, t: 0.008 });
    pano(t, T.mask || '#23211f', [[0.2, 0.4], [0.17, 0.5], [0.1, 0.56]], { sz: 0.85, folds: 0.05 }); t.box('#5a4028', 0.045, 0.62, 0.012, 0, 0.27, 0.142, { rz: 0.62 }); t.box('#5a4028', 0.045, 0.62, 0.012, 0, 0.27, -0.142, { rz: -0.62 });
    t.box('#6b4d30', 0.09, 0.17, 0.2, -0.225, 0.02, 0); t.box('#4a3420', 0.1, 0.07, 0.21, -0.225, 0.09, 0); cinto(t, '#2c2219', '#8d8f94');
    return { head: h, torso: t };
  },
  valentao(T) {
    const h = kit(), t = kit(), g = '#d8b640', A = kit(), B = kit(); for (let i = 0; i < 7; i++) h.cone('#b8281c', 0.032, 0.12, 0, 0.215 - Math.abs(i - 2) * 0.012, 0.075 - i * 0.034, { rx: -0.25 - i * 0.16, seg: 8 }); h.torus(T.band || g, 0.1, 0.012, 0, 0.15, 0, { rx: PI / 2 });
    pano(t, '#33302f', [[0.2, 0.02], [0.205, 0.3], [0.215, 0.44], [0.14, 0.53]], { open: 0.55, sz: 0.8 }); for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2; t.ball('#8a7a5c', 0.042, Math.sin(a) * 0.17, 0.5, Math.cos(a) * 0.125, { seg: 8, seg2: 6 }); }
    for (let i = 0; i < 13; i++) { const a = -1.5 + i / 12 * 3; t.torus(g, 0.019, 0.007, Math.sin(a) * 0.12, 0.47 - Math.cos(a) * 0.13, 0.15, { ry: i % 2 ? 1 : 0.2, rz: -a }); } t.cyl(g, 0.034, 0.034, 0.012, 0, 0.315, 0.158, { rx: PI / 2 }); cinto(t, '#1d1a18', g);
    A.torus('#1c1c1e', 0.095, 0.042, -0.02, 0.0, 0, { rx: PI / 2, rz: 0.25 }); A.cyl('#c8c2b4', 0.052, 0.048, 0.12, 0, -0.5, 0); B.cyl('#c8c2b4', 0.052, 0.048, 0.12, 0, -0.5, 0); return { head: h, torso: t, armR: A, armL: B };
  },
  mineiro(T) { return minero(T, '#c9a23a', false); },
  capataz(T) { return minero(T, '#8a4a22', true); },
  encapuzado(T) {
    const h = capuz(kit(), T.hood, '#0f0d14', '#d8c4ff'), t = kit(); pano(t, T.hood, [[0.29, 0.24], [0.27, 0.36], [0.225, 0.46], [0.13, 0.56]], { sz: 0.82, folds: 0.05 });
    pano(t, T.cloth, [[0.33, -0.66], [0.27, -0.3], [0.205, 0.0], [0.195, 0.3], [0.17, 0.46]], { open: 0.42, sz: 0.86, folds: 0.09 }); cinto(t, '#2a2620', '#b9b2c8'); t.ball('#b79cff', 0.022, 0, 0.44, 0.196, { sz: 0.5 });
    return { head: h, torso: t };
  },
  sentinela(T) {
    const aco = '#6d7079', h = kit(), t = kit(), g = T.band || '#b79cff', P = () => { const a = kit(); ombro(a, aco, 0.125); a.torus(dark(aco, 0.6), 0.1, 0.014, 0, -0.03, 0, { rx: PI / 2 }); a.cyl(aco, 0.062, 0.05, 0.2, 0, -0.44, 0); return a; };
    h.ball(aco, 0.13, 0, 0.115, 0, { sy: 1.1 }); h.box('#14121a', 0.17, 0.034, 0.05, 0, 0.125, 0.108); h.box(g, 0.13, 0.013, 0.01, 0, 0.125, 0.134); h.box(dark(aco, 0.7), 0.028, 0.1, 0.03, 0, 0.055, 0.12); h.box(dark(aco, 0.7), 0.022, 0.05, 0.24, 0, 0.255, 0);
    pano(t, aco, [[0.2, 0.06], [0.215, 0.26], [0.235, 0.42], [0.14, 0.545]], { sz: 0.82 }); t.box(dark(aco, 0.65), 0.02, 0.36, 0.02, 0, 0.27, 0.176); t.torus(g, 0.045, 0.008, 0, 0.36, 0.188); t.box(g, 0.008, 0.12, 0.012, 0, 0.36, 0.19);
    pano(t, T.cloth, [[0.29, -0.5], [0.235, -0.2], [0.195, 0.03]], { open: 0.35, sz: 0.84, folds: 0.07 }); t.box(T.cloth, 0.17, 0.46, 0.014, 0, -0.2, 0.158, { rx: -0.06 }); cinto(t, '#26232c', g);
    return { head: h, torso: t, armL: P(), armR: P() };
  },
  vespro(T) {
    const h = kit(), t = kit(), pr = '#cfc8dc', g = T.band || '#b79cff', W = (s) => { const a = kit(); ombro(a, dark(T.cloth, 0.6), 0.112); for (let i = 0; i < 3; i++) a.box(g, 0.05, 0.008, 0.21 - i * 0.03, s * 0.03, 0.05 + i * 0.022, 0, { rz: s * -0.5 }); a.cyl(dark(T.cloth, 0.5), 0.056, 0.05, 0.16, 0, -0.45, 0); return a; };
    // cabelo branco: mechas para cima e para os lados, e as de trás caindo até a gola
    for (const [n, r, y, tilt, len] of [[9, 0.075, 0.215, 0.75, 0.13], [6, 0.035, 0.25, 0.35, 0.13]]) for (let i = 0; i < n; i++) { const a = (i / n) * PI * 2 + n, s = Math.sin(a), c = Math.cos(a), q = c > 0.6 ? 0.7 : 1; h.cone(i % 2 ? '#ece8f4' : '#d6d0e4', 0.036, len * q, s * r * 1.2, y, c * r * 1.2 - 0.015, { rx: c * tilt - 0.3, rz: -s * tilt, seg: 7 }); }
    for (let i = 0; i < 9; i++) { const a = PI * (0.5 + i / 8), s = Math.sin(a), c = Math.cos(a); h.cone(i % 2 ? '#ece8f4' : '#d6d0e4', 0.036, 0.24, s * 0.1, 0.055, c * 0.1 - 0.02, { rx: PI + c * 0.16, rz: s * -0.14, seg: 7 }); }
    h.ball('#ece8f4', 0.119, 0, 0.142, -0.016, { sy: 0.88 });
    h.box('#23202b', 0.012, 0.012, 0.012, 0, 0.1, 0.11); for (const s of [-1, 1]) h.ball(g, 0.015, s * 0.04, 0.115, 0.104, { sy: 0.5, sx: 1.3 });
    pano(h, '#2b2734', [[0.105, 0.0], [0.119, 0.04], [0.12, 0.085]], { sz: 1, t: 0.01 }); pano(t, dark(T.cloth, 0.55), [[0.15, 0.48], [0.165, 0.58], [0.19, 0.69]], { open: 0.75, sz: 0.95 });
    pano(t, T.cloth, [[0.4, -0.78], [0.3, -0.36], [0.205, 0.0], [0.2, 0.3], [0.17, 0.5]], { open: 0.4, sz: 0.86, folds: 0.1 }); pano(t, dark(T.cloth, 0.55), [[0.3, 0.3], [0.265, 0.4], [0.15, 0.55]], { open: 0.3, sz: 0.86, folds: 0.04 });
    for (const s of [-1, 1]) t.box(pr, 0.012, 0.42, 0.012, s * 0.07, 0.24, 0.153); t.torus(pr, 0.042, 0.008, 0, 0.4, 0.17); t.ball(g, 0.027, 0, 0.4, 0.17, { sz: 0.6 }); cinto(t, '#201d28', pr);
    return { head: h, torso: t, armL: W(-1), armR: W(1) };
  },
};
function minero(T, casco, chefe) {
  const h = kit(), t = kit(), R = {}, luz = '#ffe6a0'; h.add(new THREE.SphereGeometry(0.128, 22, 12, 0, PI * 2, 0, PI * 0.5), casco, 0, 0.135, 0, { sy: 1.02, sz: 1.08 }); h.cyl(casco, 0.158, 0.158, 0.012, 0, 0.138, 0.012, { sz: 1.1 }); h.box(dark(casco, 0.7), 0.026, 0.03, 0.2, 0, 0.258, 0);
  h.cyl('#3a3a3e', 0.034, 0.034, 0.035, 0, 0.19, 0.14, { rx: PI / 2 }); h.cyl(luz, 0.027, 0.027, 0.01, 0, 0.19, 0.161, { rx: PI / 2 });
  if (T.mask) pano(h, T.mask, [[0.1, 0.0], [0.117, 0.05], [0.118, 0.1]], { sz: 1, t: 0.01 }); for (const s of [-1, 1]) h.ball(chefe ? '#ff9a3a' : '#e8ecd8', 0.0135, s * 0.04, 0.115, 0.103, { sy: 0.6 });
  for (const s of [-1, 1]) for (const q of [-1, 1]) t.box('#4a3018', 0.032, 0.46, 0.012, s * 0.09, 0.27, q * 0.143); cinto(t, '#3a2716', '#b08a3a'); t.box('#6b4d30', 0.09, 0.1, 0.06, 0.15, -0.04, 0.1); t.cyl('#8a6a3a', 0.02, 0.02, 0.1, -0.16, -0.05, 0.11);
  if (chefe) {
    pano(t, '#4a2c1a', [[0.27, -0.42], [0.225, -0.15], [0.2, 0.05]], { sz: 0.86, open: 0, folds: 0.04 }); t.box('#5a3822', 0.27, 0.36, 0.02, 0, 0.21, 0.15); for (let i = 0; i < 4; i++) t.box('#ff8a2a', 0.13, 0.014, 0.012, 0, 0.2 + i * 0.034, 0.164); t.box('#2a1c14', 0.17, 0.018, 0.02, 0, 0.17, 0.162); t.box('#2a1c14', 0.17, 0.018, 0.02, 0, 0.335, 0.162);
    for (const k of ['armL', 'armR']) { const a = R[k] = kit(); ombro(a, casco, 0.125); for (let i = 0; i < 3; i++) a.cone(dark(casco, 0.6), 0.022, 0.07, (i - 1) * 0.055, 0.115 - Math.abs(i - 1) * 0.02, 0, { rz: (1 - i) * 0.5, seg: 7 }); a.cyl(dark(casco, 0.7), 0.06, 0.052, 0.16, 0, -0.45, 0); }
  }
  // picareta nas costas
  t.cyl('#7a5530', 0.016, 0.018, 0.86, 0, 0.2, -0.172, { rz: 0.6 }); for (const s of [-1, 1]) t.cone('#8d9298', 0.026, 0.27, -0.235 + s * 0.105, 0.545 + s * 0.075, -0.172, { rz: 0.6 - s * 1.8, seg: 7 }); t.box('#6d7278', 0.07, 0.06, 0.045, -0.238, 0.55, -0.172, { rz: 0.6 });
  return { head: h, torso: t, ...R };
}
const cache = new Map();
export function wearOutfit(model, id, T) {
  const make = MAKE[id]; if (!make || !model?.torso) return false;
  const key = [id, T.cloth, T.hood, T.mask, T.band].join(); let G = cache.get(key);
  if (!G) { G = {}; for (const [p, k] of Object.entries(make({ ...T, hood: T.hood || T.cloth }))) if (k) G[p] = k.geo(); cache.set(key, G); }
  for (const [p, geo] of Object.entries(G)) { const m = new THREE.Mesh(geo, MATTE); m.castShadow = m.receiveShadow = true; model[p].add(m); }
  if (model.back && T.weapon === 'fists') model.back.visible = false; // luta com as mãos: sem espada nas costas
  return true;
}
