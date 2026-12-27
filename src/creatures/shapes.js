import * as THREE from 'three';
import { kit, MATTE } from '../look/build.js';

// ---------------------------------------------------------------------------
// Criaturas desenhadas por código (sem arquivo de modelo): no catálogo, look.shape = um destes nomes.
//   SHAPES                 { id: { name, make() → peças } }  (o editor mostra na lista "Forma pronta")
//   const v = createShape(id) → { root, pose({ t, speed, walk, run, mode, k, dead }), h }   frente = +z, pés em y = 0
// As malhas de cada forma são feitas uma vez só e repartidas entre todos os bichos iguais (poucos desenhos).
// ---------------------------------------------------------------------------
const GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });

// quadrúpede: medidas em metros. Corpo, pescoço, cabeça e pernas são cascas contínuas (kit().loft); a barriga clara, as
// manchas e as listras vão pintadas nos vértices.
const H = new THREE.Color(), J = new THREE.Color(), mix = (p, q, k) => '#' + H.set(p).lerp(J.set(q), Math.min(1, Math.max(0, k))).getHexString();
const grain = (p) => (Math.sin(p[0] * 71.3 + p[1] * 113.7 + p[2] * 59.1) * 43758.5453 % 1 + 1) % 1;
function quad(o) {
  const { L = 1.1, R = 0.26, leg = 0.6, lr = 0.07, chest = 1.12, hip = 1, neck = 0.35, neckA = 0.7, nw = 0.62, head = 0.17, snout = 0.2, snoutR = 0.6, ear = 'ponta', tail = 'curto', cor = '#8a6a48', barriga = '#cdb898', escuro = '#3a2c22', focinho = '#2a2220', corcova = 0, juba = '', chifre = '', presas = false, olho = '#0e0b09', brilho = '', listras = 0, pintas = 0, casco = 1.15 } = o;
  return () => {
    const y = leg + R * 0.8, b = kit(), G = kit(), hm = corcova * R;
    const pelo = (u, s, c, p) => { let q = mix(cor, escuro, Math.max(0, c - 0.45) * 0.55 + (grain(p) - 0.5) * 0.16); q = mix(q, barriga, (-c - 0.32) * 2.4); if (listras && c > -0.25 && Math.sin(p[2] * listras + Math.sin(s * 3) * 0.7) > 0.45) q = mix(q, escuro, 0.8); if (pintas && c > 0.05 && Math.sin(p[2] * 31 + p[0] * 13) * Math.sin(p[0] * 37 + p[1] * 29) > 0.62) q = mix(q, barriga, 0.75); return q; };
    b.loft([[0, y + R * 0.3, -L * 0.52, 0.01, 0.01], [0, y + R * 0.2, -L * 0.49, R * 0.45 * hip, R * 0.5 * hip], [0, y + R * 0.08, -L * 0.4, R * 0.78 * hip, R * 0.88 * hip], [0, y + R * 0.06, -L * 0.24, R * 0.86 * hip, R * 0.98 * hip], [0, y + R * 0.1, -L * 0.04, R * 0.8, R * 0.88], [0, y + R * 0.02 + hm * 0.12, L * 0.14, R * 0.86 * chest, R * 0.98 * chest + hm * 0.12], [0, y + R * 0.02 + hm * 0.24, L * 0.29, R * 0.82 * chest, R * 1.04 * chest + hm * 0.24], [0, y + R * 0.12 + hm * 0.12, L * 0.42, R * 0.62 * chest, R * 0.82 * chest], [0, y + R * 0.2, L * 0.5, R * 0.34, R * 0.45], [0, y + R * 0.22, L * 0.53, 0.01, 0.01]], pelo, { seg: 26, sub: 7 });
    const ty = y + R * 0.55, tz = -L * 0.47;
    if (tail === 'cheio') b.loft([[0, ty, tz, 0.02, 0.02], [0, ty + R * 0.1, tz - L * 0.12, R * 0.24, R * 0.24], [0, ty - R * 0.2, tz - L * 0.34, R * 0.5, R * 0.5], [0, ty - R * 0.5, tz - L * 0.56, R * 0.44, R * 0.44], [0, ty - R * 0.55, tz - L * 0.74, 0.01, 0.01]], (u, s, c, p) => (u > 0.72 ? barriga : pelo(u, s, Math.max(-0.3, c), p)));
    else if (tail === 'longo') b.loft([[0, ty, tz, R * 0.2, R * 0.2], [0, ty - R * 0.1, tz - L * 0.16, R * 0.15, R * 0.15], [0, ty - R * 0.9, tz - L * 0.34, R * 0.13, R * 0.13], [0, ty - R * 1.1, tz - L * 0.54, R * 0.13, R * 0.13], [0, ty - R * 0.6, tz - L * 0.66, R * 0.1, R * 0.1], [0, ty - R * 0.45, tz - L * 0.67, 0.01, 0.01]], (u) => (Math.sin(u * 26) > 0.2 ? cor : escuro));
    else if (tail === 'pompom') b.ball(barriga, R * 0.36, 0, ty - R * 0.05, tz - R * 0.14, { sy: 1.1 }); else b.loft([[0, ty, tz, R * 0.16, R * 0.16], [0, ty - R * 0.3, tz - R * 0.4, R * 0.12, R * 0.12], [0, ty - R * 1.0, tz - R * 0.5, 0.01, 0.01]], () => escuro);
    // cabeça (gira no pescoço)
    const h = kit(), ny = Math.sin(neckA) * neck, nz = Math.cos(neckA) * neck, hx = ny + head * 0.5, hz = nz + head * 0.35, sr = head * snoutR, tip = hz + head * 0.7 + snout;
    h.loft([[0, -R * 0.4, -R * 0.75, R * 0.3, R * 0.3], [0, -R * 0.12, -R * 0.3, R * nw * 1.2, R * nw * 1.35], [0, ny * 0.45, nz * 0.42, R * nw * 0.86, R * nw * 0.98], [0, ny * 0.95, nz * 0.8, head * 0.74, head * 0.84], [0, hx, hz, head * 0.7, head * 0.74]], juba ? (u, s, c, p) => mix(juba, escuro, (grain(p) - 0.5) * 0.6) : pelo, { seg: 22, sub: 7 });
    h.loft([[0, hx + head * 0.06, hz - head * 0.95, 0.01, 0.01], [0, hx + head * 0.08, hz - head * 0.8, head * 0.5, head * 0.52], [0, hx + head * 0.08, hz - head * 0.35, head * 0.88, head * 0.86], [0, hx + head * 0.04, hz + head * 0.15, head * 0.9, head * 0.86], [0, hx - head * 0.1, hz + head * 0.58, head * 0.68, head * 0.64], [0, hx - head * 0.24, hz + head * 0.72 + snout * 0.4, sr, sr * 0.92], [0, hx - head * 0.28, tip - sr * 0.15, sr * 0.82, sr * 0.76], [0, hx - head * 0.28, tip + sr * 0.2, 0.01, 0.01]],
      (u, s, c, p) => { const f = (p[2] - hz) / (tip - hz); let q = pelo(u, s, Math.min(c, 0.6), p); if (f > 0.35 && c < 0.1) q = mix(q, barriga, 0.5); if (f > 0.93 && c > -0.35) q = focinho; return q; }, { seg: 22, sub: 7 });
    h.ball(focinho, sr * 0.48, 0, hx - head * 0.2, tip - sr * 0.02, { sy: 0.75, sz: 0.6, seg: 12, seg2: 8 }); h.box(focinho, sr * 1.1, 0.006, snout * 0.7, 0, hx - head * 0.28 - sr * 0.42, tip - snout * 0.42);
    for (const s of [-1, 1]) {
      const ex = s * head * 0.72, ey = hx + head * 0.24, ez = hz + head * 0.42;
      if (brilho) G.ball(brilho, head * 0.15, ex, ey, ez, { sy: 0.62, sx: 0.6, rz: s * 0.4, seg: 10, seg2: 8 }); else { h.ball(olho, head * 0.16, ex, ey, ez, { sx: 0.7, seg: 12, seg2: 8 }); G.ball('#ffffff', head * 0.035, ex + s * head * 0.09, ey + head * 0.07, ez + head * 0.08, { seg: 6, seg2: 5 }); }
      // orelha: folha dobrada, por dentro mais clara
      const E = { ponta: [0.3, 0.95, 0.3, 0.05], longa: [0.24, 2.5, 0.16, -0.5], lado: [0.27, 1.0, 1.15, -0.2], redonda: [0.3, 0.5, 0.5, 0] }[ear], e0 = [s * head * 0.52, hx + head * 0.6, hz - head * 0.3], dx = Math.sin(E[2]) * s, dy = Math.cos(E[2]), at = (k, w) => [e0[0] + dx * head * E[1] * k, e0[1] + dy * head * E[1] * k, e0[2] + E[3] * head * k, head * w, head * w * 0.32];
      h.loft([at(-0.15, 0.12), at(0.12, E[0] * 0.85), at(0.45, E[0]), at(0.78, ear === 'redonda' ? E[0] * 0.95 : E[0] * 0.62), at(1, ear === 'redonda' ? 0.12 : 0.01)], (u, q, c, p) => (p[2] > e0[2] + E[3] * head * u + head * 0.03 && Math.abs(q) < 0.75 && u > 0.2 ? '#c99a8c' : mix(cor, escuro, u * 0.7)), { seg: 12, sub: 4 });
      if (presas) h.loft([[s * sr * 0.8, hx - head * 0.45, tip - snout * 0.35, 0.026, 0.026], [s * sr * 1.15, hx - head * 0.3, tip - snout * 0.2, 0.024, 0.024], [s * sr * 1.25, hx + head * 0.05, tip - snout * 0.15, 0.015, 0.015], [s * sr * 1.05, hx + head * 0.35, tip - snout * 0.2, 0.003, 0.003]], () => '#efe6d0', { seg: 8, sub: 4 });
      if (chifre) { const c = (q) => h.loft(q.map(([X, Y, Z, r]) => [s * X, hx + Y, hz + Z, r, r]), (u) => mix(chifre, '#8a7452', 0.5 - u * 0.5), { seg: 8, sub: 4 }); c([[0.06, 0.1, -0.05, 0.022], [0.13, 0.26, -0.12, 0.021], [0.28, 0.42, -0.17, 0.018], [0.33, 0.62, -0.1, 0.013], [0.27, 0.78, -0.02, 0.003]]); c([[0.1, 0.18, -0.09, 0.016], [0.13, 0.27, 0.03, 0.013], [0.12, 0.38, 0.09, 0.003]]); c([[0.27, 0.41, -0.16, 0.015], [0.27, 0.53, -0.05, 0.012], [0.22, 0.64, 0.02, 0.003]]); c([[0.31, 0.5, -0.15, 0.013], [0.41, 0.6, -0.17, 0.01], [0.44, 0.72, -0.13, 0.003]]); }
    }
    // pernas: coxa, joelho, canela e pata numa casca só
    const legG = (front) => { const l = kit(), T0 = R * (front ? 0.5 : 0.62), z = front ? 0 : 0.03, bk = front ? 0.02 : -0.09 * leg / 0.6;
      l.loft([[0, leg * 0.22, z, 0.02, 0.02], [0, leg * 0.12, z, T0 * 0.6, T0 * 0.85], [0, -leg * 0.1, z, T0 * 0.62, T0 * 0.95], [0, -leg * 0.32, z + (front ? 0 : 0.03), lr * 1.35, lr * (front ? 1.6 : 2)], [0, -leg * 0.5, z + bk * 0.7, lr * 1.08, lr * 1.2], [0, -leg * 0.6, z + bk, lr * 0.95, lr * 1.1], [0, -leg * 0.82, z + bk * 0.4, lr * 0.82, lr * 0.88], [0, -leg * 0.92, z, lr * casco * 0.9, lr * casco], [0, -leg * 0.985, z + lr * 0.35, lr * casco, lr * casco * 1.35], [0, -leg, z + lr * 0.35, 0.01, 0.01]], (u, s, c, p) => mix(mix(cor, escuro, (grain(p) - 0.5) * 0.16), escuro, (-p[1] / leg - 0.55) * 3.2), { seg: 14, sub: 5, side: [1, 0, 0] }); return l.geo(); };
    const F = legG(true), B = legG(false), w = R * 0.5;
    return { h: y + R + neck * 0.6 + head * 2, body: b.geo(), head: h.geo(), headAt: [0, y + R * 0.35, L * 0.4], glow: G.empty ? null : G.geo(), legs: [[-w * chest, leg, L * 0.3, F], [w * chest, leg, L * 0.3, F], [-w * hip, leg, -L * 0.32, B], [w * hip, leg, -L * 0.32, B]], stride: leg };
  };
}
const golem = () => {
  const b = kit(), P = '#6d6f66', E = '#55574f', M = '#5a7a34', G = kit(); // pedra, sombra, musgo
  b.ico(P, 0.85, 0, 2.15, 0, { sy: 0.95, sz: 0.72, det: 1 }); b.ico(E, 0.6, 0, 1.4, 0, { sy: 0.7, sz: 0.75 }); b.ico(M, 0.72, 0, 2.62, -0.12, { sy: 0.42, sz: 0.8 }); for (const s of [-1, 1]) { b.ico(P, 0.46, s * 0.95, 2.55, 0, { sy: 0.85 }); b.ico(M, 0.4, s * 0.95, 2.82, -0.02, { sy: 0.4 }); }
  for (const [x, z, h] of [[0.2, -0.3, 0.5], [-0.35, -0.2, 0.34], [0.5, -0.1, 0.28]]) { b.cyl('#6a4a30', 0.03, 0.05, h, x, 2.9 + h / 2, z, { rz: x * 0.6 }); b.ico('#6f9a3a', 0.2, x * 1.3, 3 + h, z); }
  const head = kit(); head.ico(E, 0.36, 0, 0.12, 0.1, { sy: 0.85 }); head.ico(M, 0.32, 0, 0.36, 0.02, { sy: 0.4 }); for (const s of [-1, 1]) G.ball('#c8ff6a', 0.065, s * 0.15, 0.14, 0.42, { seg: 8, seg2: 6 });
  const core = kit(); core.ico('#c8ff6a', 0.17, 0, 2.1, 0.6, { det: 0 });
  const arm = kit(); arm.ico(E, 0.3, 0, -0.35, 0, { sy: 1.2 }); arm.ico(P, 0.4, 0, -1.05, 0.06, { sy: 1.35 }); arm.ico(E, 0.34, 0, -1.6, 0.12); arm.ico(M, 0.3, 0, -0.7, -0.05, { sy: 0.5 });
  const leg = kit(); leg.ico(E, 0.34, 0, -0.3, 0, { sy: 1.2 }); leg.ico(P, 0.42, 0, -0.85, 0.05, { sy: 0.9, sz: 1.15 });
  const A = arm.geo(), L = leg.geo();
  return { h: 3.4, body: b.geo(), bodyGlow: core.geo(), head: head.geo(), headAt: [0, 2.85, 0.35], glow: G.geo(), legs: [[-0.45, 1.2, 0, L], [0.45, 1.2, 0, L]], arms: [[-1.12, 2.5, 0.05, A], [1.12, 2.5, 0.05, A]], stride: 1.2 };
};
const cogumelo = () => {
  const b = kit(), G = kit(), C = '#e8dcc4';
  b.cap(C, 0.24, 0.3, 0, 0.5, 0, { seg: 14 }); b.ball('#a8324a', 0.62, 0, 0.86, 0, { sy: 0.62, seg: 20 }); b.cyl('#d8c4a4', 0.6, 0.3, 0.12, 0, 0.8, 0, { seg: 20 });
  for (const [a, r, s] of [[0.3, 0.38, 0.11], [1.5, 0.42, 0.09], [2.6, 0.34, 0.12], [3.9, 0.42, 0.1], [5.2, 0.36, 0.12], [0, 0, 0.13]]) G.ball('#ffe6b0', s, Math.sin(a) * r, 0.86 + Math.sqrt(Math.max(0, 1 - (r / 0.62) ** 2)) * 0.37, Math.cos(a) * r, { sy: 0.45, seg: 10, seg2: 6 });
  for (const s of [-1, 1]) { b.ball('#1d1714', 0.045, s * 0.09, 0.56, 0.215, { sy: 1.4, seg: 8, seg2: 6 }); b.ball('#e89a8a', 0.045, s * 0.15, 0.47, 0.19, { sy: 0.6, seg: 8, seg2: 6 }); }
  const l = kit(); l.cap('#c8b490', 0.09, 0.1, 0, -0.12, 0); l.ball('#8a6a4a', 0.12, 0, -0.22, 0.05, { sy: 0.6, sz: 1.3 }); const L = l.geo();
  return { h: 1.3, body: b.geo(), bodyGlow: G.geo(), legs: [[-0.12, 0.28, 0, L], [0.12, 0.28, 0, L]], stride: 0.28, hop: 0.22 };
};
const aranha = () => {
  const b = kit(), G = kit(), C = '#33404e', D = '#232c38';
  b.ball(C, 0.4, 0, 0.72, -0.5, { sz: 1.2, sy: 0.9 }); b.ball(D, 0.28, 0, 0.62, 0.08); b.ball(D, 0.2, 0, 0.6, 0.36);
  for (const [x, y, z, s, rx, rz] of [[0, 1.12, -0.5, 1, -0.2, 0], [0.18, 1.02, -0.66, 0.75, -0.6, -0.4], [-0.18, 1.02, -0.66, 0.75, -0.6, 0.4], [0.14, 1.04, -0.32, 0.6, 0.2, -0.3], [-0.14, 1.04, -0.32, 0.6, 0.2, 0.3]]) { G.cyl('#74dcff', 0.07 * s, 0.09 * s, 0.34 * s, x, y, z, { rx, rz, seg: 6 }); G.cone('#b8f0ff', 0.07 * s, 0.2 * s, x + Math.sin(-rz) * 0.26 * s, y + 0.26 * s, z + Math.sin(rx) * 0.26 * s, { rx, rz, seg: 6 }); }
  for (const s of [-1, 1]) { for (const [x, y, z, r] of [[0.07, 0.68, 0.53, 0.04], [0.14, 0.64, 0.49, 0.03], [0.05, 0.6, 0.55, 0.026]]) G.ball('#ff5a7a', r, s * x, y, z, { seg: 7, seg2: 5 }); b.cone('#10151c', 0.045, 0.2, s * 0.08, 0.46, 0.5, { rx: Math.PI, seg: 7 }); }
  const mk = (s) => { const l = kit(); l.cap(D, 0.045, 0.5, s * 0.28, 0.16, 0, { rz: s * -1.1, seg: 7 }); l.cap(C, 0.035, 0.8, s * 0.68, -0.12, 0, { rz: s * 0.42, seg: 7 }); return l.geo(); };
  const A = mk(1), B = mk(-1), legs = []; for (let i = 0; i < 4; i++) { const z = 0.24 - i * 0.16, y = 0.55; legs.push([0.12, y, z, A, (i - 1.5) * 0.42], [-0.12, y, z, B, -(i - 1.5) * 0.42]); }
  return { h: 1.3, body: b.geo(), bodyGlow: G.geo(), legs, stride: 0.4, spider: true };
};
const morcego = () => {
  const b = kit(), G = kit(), C = '#3a3040'; b.ball(C, 0.2, 0, 0, 0, { sy: 1.2 }); b.ball(C, 0.17, 0, 0.2, 0.1); for (const s of [-1, 1]) { b.cone(C, 0.07, 0.24, s * 0.1, 0.4, 0.08, { rz: -s * 0.2, seg: 7 }); G.ball('#ffb04a', 0.03, s * 0.07, 0.23, 0.25, { seg: 7, seg2: 5 }); }
  const wing = (s) => { const w = kit(); w.cap('#2c2432', 0.025, 0.55, s * 0.32, 0.05, 0.06, { rz: s * 1.45 }); for (let i = 0; i < 4; i++) w.box('#54405a', 0.2, 0.012, 0.34 - i * 0.05, s * (0.12 + i * 0.2), 0.02 - i * 0.01, -0.08 - i * 0.01, { rz: s * 0.08 }); return w.geo(); };
  return { h: 0.7, body: b.geo(), bodyGlow: G.geo(), wings: [[-0.12, 0.08, 0, wing(-1)], [0.12, 0.08, 0, wing(1)]], legs: [], fly: 1.7, stride: 0.5 };
};
export const SHAPES = {
  veado: { name: 'Veado', make: quad({ L: 1.35, R: 0.27, leg: 0.95, lr: 0.05, neck: 0.62, neckA: 1.0, head: 0.15, snout: 0.2, ear: 'lado', tail: 'pompom', cor: '#a06f42', barriga: '#e6d6b8', escuro: '#5a3c26', chifre: '#d8c6a0', pintas: 1, nw: 0.42, casco: 1.05 }) },
  coelho: { name: 'Coelho', make: quad({ L: 0.42, R: 0.15, leg: 0.16, lr: 0.045, hip: 1.15, chest: 0.95, neck: 0.1, neckA: 0.8, head: 0.1, snout: 0.04, ear: 'longa', tail: 'pompom', cor: '#a8937a', barriga: '#f0e8da', escuro: '#7d6a54', nw: 0.7 }) },
  raposa: { name: 'Raposa', make: quad({ L: 0.78, R: 0.15, leg: 0.36, lr: 0.035, neck: 0.2, neckA: 0.65, head: 0.115, snout: 0.15, snoutR: 0.48, tail: 'cheio', cor: '#d0702a', barriga: '#f2e6d2', escuro: '#3a211a', nw: 0.7, casco: 1.2 }) },
  javali: { name: 'Javali', make: quad({ L: 1.25, R: 0.36, leg: 0.46, lr: 0.07, chest: 1.2, hip: 0.9, neck: 0.22, neckA: 0.05, head: 0.22, snout: 0.26, snoutR: 0.62, tail: 'curto', cor: '#5c4636', barriga: '#6e5644', escuro: '#33271f', corcova: 0.75, presas: true, nw: 0.92 }) },
  urso: { name: 'Urso', make: quad({ L: 1.9, R: 0.56, leg: 0.78, lr: 0.14, chest: 1.12, hip: 1.05, neck: 0.36, neckA: 0.3, head: 0.31, snout: 0.24, snoutR: 0.55, ear: 'redonda', tail: 'curto', cor: '#5e4430', barriga: '#6e5340', escuro: '#3a2a1e', corcova: 0.5, nw: 0.78, casco: 1.45 }) },
  lince: { name: 'Lince das sombras', make: quad({ L: 1.25, R: 0.24, leg: 0.62, lr: 0.06, chest: 1.1, neck: 0.26, neckA: 0.45, head: 0.18, snout: 0.09, snoutR: 0.62, tail: 'longo', cor: '#4a465c', barriga: '#7a7590', escuro: '#17151f', brilho: '#8affd0', listras: 21, nw: 0.75, casco: 1.5 }) },
  golem: { name: 'Golem de musgo', make: golem }, cogumelo: { name: 'Cogumelo saltitante', make: cogumelo }, aranha: { name: 'Aranha de cristal', make: aranha }, morcego: { name: 'Morcego', make: morcego },
};
const cache = new Map();
const partsOf = (id) => { let p = cache.get(id); if (!p) cache.set(id, (p = SHAPES[id].make())); return p; };

export function createShape(id) {
  const P = partsOf(id), root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const add = (g, mat, parent, at) => { const m = new THREE.Mesh(g, mat); if (at) m.position.set(at[0], at[1], at[2]); m.castShadow = mat === MATTE; m.receiveShadow = mat === MATTE; parent.add(m); return m; };
  const baseY = P.fly || 0; body.position.y = baseY; add(P.body, MATTE, body); if (P.bodyGlow) add(P.bodyGlow, GLOW, body);
  let head = null; if (P.head) { head = new THREE.Group(); head.position.set(...P.headAt); body.add(head); add(P.head, MATTE, head); if (P.glow) add(P.glow, GLOW, head); }
  const legs = P.legs.map((l) => { const m = add(l[3], MATTE, P.arms || P.hop ? body : root, l); if (l[4]) m.rotation.y = l[4]; m.userData.y = l[1]; m.userData.yaw = l[4] || 0; return m; });
  const arms = (P.arms || []).map((l) => add(l[3], MATTE, body, l)), wings = (P.wings || []).map((l) => add(l[3], MATTE, body, l));
  let ph = Math.random() * 6.28, fall = 0;
  return {
    root, h: P.h,
    // mode: 'idle' | 'attack' | 'hurt' | 'dead' ...; k = andamento do ataque (0..1)
    pose({ dt, speed = 0, mode = 'idle', k = 0 }) {
      const mv = Math.min(1, speed / 0.6), rate = P.spider ? 9 + speed * 2 : Math.min(17, 2.2 + (speed / Math.max(0.2, P.stride)) * 2.1); ph += dt * (mv > 0 ? rate : 1.6);
      const run = Math.min(1, Math.max(0, (speed - 3.2) / 3)), dead = mode === 'dead'; fall = dead ? Math.min(1, fall + dt * 2.4) : 0;
      const sw = mv * (0.42 + run * 0.4), br = Math.sin(ph * (mv ? 0.5 : 1)) * 0.012, atk = mode === 'attack' ? Math.sin(Math.min(1, Math.max(0, k)) * Math.PI) : 0, wind = mode === 'attack' && k < 0.35 ? k / 0.35 : 0;
      body.position.y = baseY + (P.fly ? Math.sin(ph * 0.35) * 0.14 : br + Math.abs(Math.sin(ph)) * 0.05 * mv * P.stride + run * Math.abs(Math.sin(ph)) * 0.08) + (P.hop ? Math.abs(Math.sin(ph * 0.7)) * P.hop * mv : 0);
      body.rotation.x = (P.arms ? atk * 0.4 - wind * 0.25 : -atk * 0.16 + run * Math.sin(ph) * 0.09) + (mode === 'hurt' ? -0.16 : 0); body.position.z = P.arms ? 0 : atk * 0.25;
      if (head) { head.rotation.x = mv * Math.sin(ph * (P.arms ? 1 : 2)) * 0.05 + (mv ? 0.05 : Math.max(0, Math.sin(ph * 0.23)) * (P.arms ? 0.1 : 0.45)) + atk * 0.35 - wind * 0.4; head.rotation.y = mv ? 0 : Math.sin(ph * 0.31) * 0.35; }
      legs.forEach((l, i) => { const diag = P.legs.length === 4 ? (i === 0 || i === 3 ? 0 : Math.PI) + run * (i > 1 ? 0.9 : 0) : P.spider ? (i + (i >> 1)) * Math.PI : i * Math.PI, s = Math.sin(ph + diag); if (P.spider) { l.rotation.y = l.userData.yaw + s * 0.22 * mv; l.position.y = l.userData.y + Math.max(0, Math.cos(ph + diag)) * 0.1 * mv; l.rotation.z = (l.position.x > 0 ? 1 : -1) * atk * (i < 2 ? 0.8 : 0); } else l.rotation.x = s * sw - (P.legs.length === 4 && i < 2 ? atk * 0.7 : 0); });
      arms.forEach((a, i) => { a.rotation.x = -Math.sin(ph + i * Math.PI) * sw * 0.8 - (wind * 2.6 + (mode === 'attack' && k >= 0.35 ? Math.max(0, 1 - (k - 0.35) * 5) * 2.6 - Math.min(1, Math.max(0, (k - 0.55) * 4)) * 0.4 * (1 - k) : 0)); a.rotation.z = (i ? 1 : -1) * (0.08 + Math.sin(ph * 0.5) * 0.03); });
      wings.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * (Math.sin(ph * 0.9 + performance.now() * 0.022) * 0.75 + 0.1); });
      root.rotation.z = P.legs.length === 4 || P.spider ? fall * 1.45 : 0; root.rotation.x = P.legs.length === 2 ? -fall * 1.45 : 0; root.position.y = fall ? (P.legs.length === 4 ? 0.12 * fall : P.fly ? -P.fly * fall : 0.2 * fall) : 0;
    },
  };
}
