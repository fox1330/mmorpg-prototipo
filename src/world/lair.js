// ---------------------------------------------------------------------------
// O que há na Fortaleza do Manto Cinzento (caverna 'covil', src/world/relief.js). Só dados: o desenho de cada peça é
// caves-props.js. Medidas: a = para o lado (+x), b = para a boca (+z), a partir do centro da nave.
//   lairItems(put, light, { ceil })     THRONE lugar do trono     lairColliders(out)
// ---------------------------------------------------------------------------
import { CAVES } from './relief.js';
const C = CAVES.find((c) => c.id === 'covil'), [BOCA, NAVE, SALAO, GUERRA, ARSENAL, COFRE, ARQUIVO] = C.nodes;
export const LAIR = { boca: BOCA, nave: NAVE, salao: SALAO, guerra: GUERRA, arsenal: ARSENAL, cofre: COFRE, arquivo: ARQUIVO };
const VIO = '#a884ff', LUA = '#cfc2ff', FOGO = '#ffab5c';
const STEPS = 6, SH = 0.3; // degraus do trono
export const DAIS = { x: SALAO[0], z: SALAO[1] - 4.5, w: 17, d: 11, h: STEPS * SH };
export const THRONE = { x: DAIS.x, z: DAIS.z - 1.6, facing: 0, step: DAIS.h };
export const HALL_CENTER = { x: SALAO[0], z: SALAO[1], r: SALAO[2] };
const PILAR = [18, 8.5, -1, -10.5]; // fileiras dos pilares na nave (b)

export function lairItems(put, light, { ceil }) {
  const N = (a, b) => [NAVE[0] + a, NAVE[1] + b];
  // ---------- terraço da boca ----------
  put('terraco', BOCA[0], BOCA[1] + 2, { ry: 0 });
  for (const s of [-1, 1]) { put('estatua', BOCA[0] + s * 8.6, BOCA[1] - 1.5, { ry: s * -0.12, s: 3.1 }); put('brasa', BOCA[0] + s * 5.4, BOCA[1] + 5.4, { ry: 0, s: 1.25 }); light(BOCA[0] + s * 5.4, 2.4, BOCA[1] + 5.4, VIO, 11, 0.9); put('mastro', BOCA[0] + s * 9.2, BOCA[1] + 6.2, { ry: s * 0.2 }); }
  // ---------- nave ----------
  for (let b = 36; b > -26; b -= 2.5) put('tapete', ...N(-(36 - b) / 62 * 4 + 2, b), { ry: Math.atan2(4, 62), s: 1.15 });
  put('emblema', ...N(0, 4), { ry: 0 });
  PILAR.forEach((b, i) => { for (const s of [-1, 1]) { const [x, z] = N(s * (i === 0 ? 10 : 12), b); put('pilar', x, z, { ry: 0, s: ceil(x, z) }); if (i < 3) { const [u, v] = N(s * 11.2, b - 4.8); put('brasa', u, v, { ry: 0 }); light(u, 2, v, i === 1 ? FOGO : VIO, 13, 1.15); } } });
  for (const b of [11, -5]) { const [x, z] = N(0, b); put('lustre', x, z, { ry: b, s: ceil(x, z) }); light(x, 8.6, z, FOGO, 19, 1.15); }
  for (const s of [-1, 1]) { for (const [a, b, r] of [[20.4, 11.5, -1.9], [22.4, -4.5, -1.45], [15.4, -18, -0.7]]) { const [x, z] = N(s * a, b); put('estandarte', x, z, { ry: s * r, s: 1.35 }); } for (const [a, b] of [[17.5, 14], [19.5, 3.5]]) { const [x, z] = N(s * a, b); put('estatua', x, z, { ry: s * -1.35, s: 2.3 }); } }
  for (const [a, b, r] of [[-17.2, -9, 0.6], [17.6, -10.4, -0.8], [16.6, 9.4, -1.2]]) put('caixotes', ...N(a, b), { ry: r });
  // ---------- salão do trono ----------
  put('escadaria', DAIS.x, DAIS.z, { ry: 0 }); put('trono', THRONE.x, THRONE.z, { ry: 0, y: DAIS.h, s: 1.35 }); light(THRONE.x, 5.4, THRONE.z + 4.5, LUA, 15, 0.95); put('monolito', THRONE.x, THRONE.z - 4.6, { ry: 0, s: 1 }); light(THRONE.x, 7, THRONE.z - 2.2, VIO, 15, 1.2);
  for (const s of [-1, 1]) { const x = DAIS.x + s * 10.6; put('brasa', DAIS.x + s * 7.2, DAIS.z + 4.1, { ry: 0, y: DAIS.h, s: 1.15 }); light(DAIS.x + s * 7.2, DAIS.h + 2.2, DAIS.z + 4.1, VIO, 12, 1.1); put('estatua', x, DAIS.z + 4.6, { ry: s * -0.9, s: 2.6 }); put('velas', DAIS.x + s * 4.4, DAIS.z - 1.5, { ry: s, y: DAIS.h }); put('estandarte', DAIS.x + s * 5.6, DAIS.z - 3.6, { ry: s * -0.25, y: DAIS.h, s: 1.3 }); }
  // ---------- sala de guerra ----------
  { const [x, z] = GUERRA; put('mesaguerra', x, z, { ry: 0.4 }); light(x, 3.2, z, FOGO, 13, 1.3); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + 0.4; put('cadeira', x + Math.sin(a) * 3.3, z + Math.cos(a) * 3.3, { ry: a + Math.PI }); } for (const a of [-2.4, -1.4, 2.7, 0.2]) { put('estante', x + Math.sin(a) * 8.7, z + Math.cos(a) * 8.7, { ry: a + Math.PI }); } put('estandarte', x - 8.6, z + 3.4, { ry: 1.9 }); put('velas', x + 3.6, z - 6.6, { ry: 1 }); light(x + 3.6, 1.6, z - 6.6, FOGO, 8, 0.8); put('lanterna', x, z, { s: ceil(x, z) }); }
  // ---------- arsenal ----------
  { const [x, z] = ARSENAL; for (const [a, r] of [[0.3, 8.6], [0.95, 8.7], [1.6, 8.8], [2.25, 8.7]]) put('armeiro', x + Math.sin(a) * r, z + Math.cos(a) * r, { ry: a + Math.PI }); put('bigorna', x - 1.5, z + 1.4, { ry: 0.7 }); put('forja', x - 2.6, z + 6.4, { ry: 2.9 }); light(x - 2.4, 2.3, z + 4.6, '#ff8a3c', 14, 1.5); for (const b of [-2.6, 0.6]) put('manequim', x + 4, z + b, { ry: -1.6 }); put('caixotes', x + 1, z - 7.6, { ry: 0.2 }); put('caixotes', x + 5.6, z - 5.6, { ry: 0.9 }); put('lanterna', x + 1, z - 2, { s: ceil(x + 1, z - 2) }); light(x + 1, 4.4, z - 2, FOGO, 12, 1); }
  // ---------- cofre e celas ----------
  { const [x, z] = COFRE; put('ouro', x - 3.6, z - 3.6, { ry: 0.4, s: 1.4 }); put('ouro', x - 0.4, z - 6, { ry: 2, s: 1 }); light(x - 2, 2.6, z - 3, '#ffd27a', 12, 1.35); put('grade', x + 1.2, z + 4.4, { ry: 0.35 }); put('caixotes', x - 6.4, z + 1.4, { ry: 1.4 }); put('lanterna', x + 2, z, { s: ceil(x + 2, z) }); light(x + 2, 3.6, z, FOGO, 10, 0.8); }
  // ---------- arquivo ----------
  { const [x, z] = ARQUIVO; for (const a of [0.9, 1.6, 2.3, 3.0, 3.7]) put('estante', x + Math.sin(a) * 7, z + Math.cos(a) * 7, { ry: a + Math.PI, s: 1.1 }); put('circulo', x, z, { ry: 0 }); light(x, 1.4, z, VIO, 12, 1.25); for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283 + 0.3; put('velas', x + Math.sin(a) * 2.7, z + Math.cos(a) * 2.7, { ry: a, s: 0.8 }); } put('mesa', x - 4.2, z + 3.4, { ry: 0.8 }); }
}
// só o que segura a pessoa (medidas no chão da caverna)
export function lairColliders(out, items) {
  const box = (o, hx, hz, h, a = 0, b = 0, e = {}) => { const S = Math.sin(o.ry), K = Math.cos(o.ry); out.push({ type: 'box', x: o.x + a * K + b * S, z: o.z - a * S + b * K, hx, hz, rot: o.ry, h, ...e }); }, cir = (o, r, h, a = 0, b = 0) => out.push({ x: o.x + a, z: o.z + b, r, h });
  for (const o of items) {
    const s = o.s;
    if (o.k === 'escadaria') for (let i = 0; i < STEPS; i++) box(o, DAIS.w / 2 - i * 0.12, DAIS.d / 2 + (STEPS - 1 - i) * 0.42, (i + 1) * SH, 0, 0);
    if (o.k === 'trono') box(o, 1.5 * s, 0.9 * s, DAIS.h + 6, 0, -1.35 * s);
    if (o.k === 'monolito') box(o, 4.6, 1, 9);
    if (o.k === 'estatua') cir(o, 0.68 * s, 2.3 * s); if (o.k === 'mesaguerra') cir(o, 2.1, 1.05); if (o.k === 'estante') box(o, 1.25 * s, 0.4, 2.8); if (o.k === 'armeiro') box(o, 1.3, 0.45, 2.2); if (o.k === 'forja') box(o, 1.7, 1.1, 2.4); if (o.k === 'bigorna') cir(o, 0.55, 0.95);
    if (o.k === 'caixotes') box(o, 1.1, 0.8, 1.2); if (o.k === 'grade') box(o, 3.6, 0.14, 3); if (o.k === 'ouro') cir(o, 1.2 * s, 0.7 * s); if (o.k === 'mesa') box(o, 1.1, 0.55, 0.95); if (o.k === 'manequim') cir(o, 0.4, 1.8);
    if (o.k === 'terraco') box(o, 11, 6.2, 0.06, 0, 0, { hh: 1.4, slab: true });
  }
}
