// ---------------------------------------------------------------------------
// Põe no mapa a Torre Áurea (fachada, recepção, elevador, corredores, apartamentos, subsolo) e os
// ambientes com interior no térreo de alguns prédios da cidade (bares e lojas), mais os NPCs deles.
//   node tools/torre.mjs            muda SÓ as peças da torre (ids "tw...") e dos interiores (ids "in...");
//                                   o resto do mapa fica como está. Pode rodar de novo: troca as antigas.
//   Antes da primeira vez guarda assets/map/map.antes-torre.json e assets/creatures/npcs.antes-torre.json.
// Alturas (y) a partir do chão da cidade. Medidas dos andares e do elevador: src/world/tower.js.
// ---------------------------------------------------------------------------
import fs from 'node:fs';
import { PIT, TOWER, HOME, floorY, FLOOR_H, TOWER_LIFT } from '../src/world/tower.js';
import { PROP_SIZE } from '../src/look/prop-size.js';

const MF = 'assets/map/map.json', NF = 'assets/creatures/npcs.json';
for (const f of [MF, NF]) { const b = f.replace('.json', '.antes-torre.json'); if (!fs.existsSync(b)) fs.copyFileSync(f, b); }
const map = JSON.parse(fs.readFileSync(MF, 'utf8'));
const out = []; let pre = 'tw', n = 0, folder = 'Cidade/Torre';
const r2 = (v) => +v.toFixed(3);
function add(name, look, x, z, y, w, h, d, o = {}) { const { sub, ...rest } = o; out.push({ id: pre + (++n), name, type: 'box', x: r2(x), z: r2(z), y: r2(y), ry: 0, w: r2(w), h: r2(h), d: r2(d), color: '#ffffff', grid: false, solid: true, look, folder: sub ? folder + '/' + sub : folder, ...rest }); }
// caixa por limites
const wall = (name, look, x0, x1, z0, z1, y0, y1, color, o = {}) => add(name, look, (x0 + x1) / 2, (z0 + z1) / 2, y0, x1 - x0, y1 - y0, z1 - z0, { color, ...o });
// peça pronta (tamanho natural × escala)
function prop(id, x, z, y, ry = 0, o = {}) { const { s = 1, sx = 1, sy = 1, sz = 1, name, ...rest } = o, S = PROP_SIZE['peca-' + id]; if (!S) throw Error('peça ' + id); add(name || id.replace('int-', '').replace(/^./, (c) => c.toUpperCase()), 'peca-' + id, x, z, y, S[0] * s * sx, S[1] * s * sy, S[2] * s * sz, { ry, ...rest }); }
// moldura de um ambiente: a = metros para dentro a partir da janela; b = direita (+) / esquerda (-) de quem olha PARA FORA; out = lado de fora (+1 = +x)
function frame(xf, zc, dir) {
  const X = (a) => xf - dir * a, Z = (b) => zc + dir * b, RY = { out: dir * 90, in: -dir * 90, R: dir > 0 ? 0 : 180, L: dir > 0 ? 180 : 0 };
  return { X, Z, RY, dir,
    box: (name, look, a0, a1, b0, b1, y0, y1, color, o) => wall(name, look, Math.min(X(a0), X(a1)), Math.max(X(a0), X(a1)), Math.min(Z(b0), Z(b1)), Math.max(Z(b0), Z(b1)), y0, y1, color, o),
    prop: (id, a, b, y, face, o = {}) => prop(id, X(a), Z(b), y, (typeof face === 'number' ? face : RY[face]) + (o.turn || 0), (({ turn, ...r }) => r)(o)) };
}
const NS = { solid: false }, STONE = '#cfc3ad', BRONZE = '#d8cbb4', PAREDE = '#d9d0c0', TETO = '#e6dfd2';

// ========================================================= TORRE: por fora
const T = TOWER, P0 = { x0: 10, x1: 30, z0: 437, z1: 465 }, K = 16, ABERTOS = { 1: ['B', 'E'], 5: ['A', 'D'], [HOME.k]: ['B'] };
wall('Pódio (andares de cima)', 'podio', P0.x0, P0.x1, P0.z0, P0.z1, 6.2, 12.2, STONE);
wall('Pódio (fundos)', 'podio', 24.9, P0.x1, P0.z0, P0.z1, 0.22, 6.2, STONE);
wall('Pódio (fundos sul)', 'podio', 22.4, 24.9, P0.z0, 449.7, 0.22, 6.2, STONE); wall('Pódio (fundos norte)', 'podio', 22.4, 24.9, 452.3, P0.z1, 0.22, 6.2, STONE);
wall('Pódio (sobre o elevador)', 'int-concreto', 22.4, 24.9, 449.7, 452.3, 2.96, 6.2, '#8f8a82');
wall('Parede sul', 'podio', 10.8, 22.4, P0.z0, 437.5, 0.22, 6.2, STONE); wall('Parede norte', 'podio', 10.8, 22.4, 464.5, P0.z1, 0.22, 6.2, STONE);
for (let z = 437; z <= 465; z += 4) { const a = Math.max(437, z - 0.45), b = Math.min(465, z + 0.45); wall('Pilar', 'pedra', 9.82, 10.8, a, b, 0.22, 6.2, STONE); wall('Base do pilar', 'pedra', 9.72, 10.8, a - (z > 437 ? 0.08 : 0), b + (z < 465 ? 0.08 : 0), 0.22, 0.75, '#8f8371', NS); }
for (let z = 437; z < 465; z += 4) if (z !== 449) { wall('Vidraça da recepção', 'vitrine', 10.2, 10.42, z + 0.45, z + 3.55, 0.3, 6.0, '#3a3026'); wall('Peitoril', 'pedra', 10.1, 10.5, z + 0.45, z + 3.55, 0.22, 0.46, '#8f8371', NS); }
wall('Cornija do pódio', 'pedra', 9.6, 30.2, 436.6, 465.4, 12.0, 12.35, '#ddd2bd');
wall('Friso', 'pedra', 9.75, 10, 437, 465, 6.1, 6.45, '#ddd2bd', NS);
wall('Bandeira da porta', 'vitrine', 10.2, 10.42, 449.45, 452.55, 3.3, 6.0, '#3a3026', NS);
wall('Verga da porta', 'int-metal', 10.12, 10.5, 449.45, 452.55, 3.1, 3.3, '#8a6a42', NS);
prop('marquise', 7.8, 451, 4.55, -90); add('TORRE ÁUREA', 'letreiro', 5.52, 451, 5.35, 0.16, 0.8, 6.2, { color: '#ffd9a0', solid: false });
wall('Tapete da entrada', 'int-carpete', 5.8, 9.7, 449.4, 452.6, 0.215, 0.235, '#5a1f22', NS);
for (const z of [443, 459]) { add('Fonte (borda)', 'pedra', 6.9, z, 0.22, 2.5, 0.5, 2.5, { type: 'cylinder', color: '#b9ae9a' }); add('Fonte (água)', 'agua', 6.9, z, 0.24, 2.2, 0.5, 2.2, { type: 'cylinder', color: '#5f93a8', solid: false }); add('Fonte (coluna)', 'pedra', 6.9, z, 0.22, 0.34, 1.15, 0.34, { type: 'cylinder', color: '#cfc3ad' }); add('Fonte (taça)', 'pedra', 6.9, z, 1.3, 1.15, 0.16, 1.15, { type: 'cylinder', color: '#cfc3ad' }); add('Fonte (água de cima)', 'agua', 6.9, z, 1.38, 1.0, 0.1, 1.0, { type: 'cylinder', color: '#7fb3c6', solid: false }); }
for (const z of [446.9, 455.1]) prop('jardineira', 9.25, z, 0.22, 90, { s: 0.85 });
// terraço do pódio (verde em volta da torre)
for (let z = 438.6; z < 465; z += 3.4) if (Math.abs(z - 451) > 9.5) prop(z % 2 > 1 ? 'arvore2' : 'jardineira', 13 + (z % 3), z, 12.35, 0, { s: z % 2 > 1 ? 0.5 : 0.9 });
for (let x = 14; x < 30; x += 3.6) for (const z of [438.4, 463.6]) prop('jardineira', x, z, 12.35, 0, { s: 0.9 });
for (let z = 438; z < 465; z += 2) prop('grade', 9.9, z, 12.35, -90, NS); for (let x = 11; x < 30; x += 2) for (const z of [436.9, 465.1]) prop('grade', x, z, 12.35, z < 451 ? 180 : 0, NS);
wall('Mureta do terraço', 'int-metal', 9.86, 9.94, 437, 465, 13.36, 13.42, '#3a2a1e'); wall('Mureta do terraço', 'int-metal', 9.9, 30, 436.86, 436.94, 13.36, 13.42, '#3a2a1e'); wall('Mureta do terraço', 'int-metal', 9.9, 30, 465.06, 465.14, 13.36, 13.42, '#3a2a1e');
for (const z of [440, 462]) prop('mesa', 11.6, z, 12.35, 20);

// corpo da torre: blocos inteiros entre os andares que dá para visitar
const open = Object.keys(ABERTOS).map(Number).sort((a, b) => a - b); let k0 = 0;
for (const k of [...open, 12]) { if (k > k0) wall('Torre', 'torre', T.x0, T.x1, T.z0, T.z1, floorY(k0), floorY(k), BRONZE); k0 = k + 1; }
wall('Torre (recuo do alto)', 'torre', 14, 28, 443, 459, floorY(12), floorY(K), BRONZE);
wall('Laje do recuo', 'pedra', 11.8, 30.2, 440.8, 461.2, floorY(12), floorY(12) + 0.3, '#ddd2bd', NS);
for (const x of [14, 28]) for (const z of [443, 459]) wall('Pilar de pedra do alto', 'pedra', x - 0.45, x + 0.45, z - 0.45, z + 0.45, floorY(12) + 0.3, floorY(K) + 0.9, STONE);
wall('Coroa', 'pedra', 13.4, 28.6, 442.4, 459.6, floorY(K), floorY(K) + 0.5, '#ddd2bd');
wall('Casa de máquinas', 'torre', 18, 24, 447, 455, floorY(K) + 0.5, floorY(K) + 3.9, BRONZE); wall('Coroa (filete)', 'pedra', 17.7, 24.3, 446.7, 455.3, floorY(K) + 3.9, floorY(K) + 4.2, '#ddd2bd');
for (const [x, z, a] of [[12.9, 446, -90], [12.9, 451, -90], [12.9, 456, -90]]) prop('grade', x - 0.8, z, floorY(12) + 0.3, a, { ...NS, sx: 2.4 }); for (const z of [442, 460]) for (const x of [13, 21, 29]) prop('jardineira', x, z, floorY(12) + 0.3, 0, { s: 0.8 });
// sacadas de vidro nos andares fechados
const BAIAS = { A: [-1, 445], B: [-1, 451], C: [-1, 457], D: [1, 445], E: [1, 457] };
for (let k = 0; k < 12; k++) for (const [id, [s, z]] of Object.entries(BAIAS)) if (!(ABERTOS[k] || []).includes(id)) prop('varanda', s < 0 ? T.x0 - 0.85 : T.x1 + 0.85, z, floorY(k) - 0.26, s * 90, NS);

// ========================================================= andares com corredor e apartamentos
const FLAT = { A: { dir: -1, z0: 441.3, z1: 447.5, D: 7.5 }, B: { dir: -1, z0: 447.7, z1: 454.3, D: 7.5 }, C: { dir: -1, z0: 454.5, z1: 460.7, D: 7.5 }, D: { dir: 1, z0: 441.3, z1: 447.5, D: 7.3 }, E: { dir: 1, z0: 454.5, z1: 460.7, D: 7.3 } };
const NUM = { A: 1, B: 2, C: 3, D: 4, E: 5 }, PORTA = { A: 446.2, B: 449.3, C: 455.8, D: 446.2, E: 455.8 };
for (const k of open) andar(k);
function andar(k) {
  const y = floorY(k), F = y + 0.06, C = y + FLOOR_H - 0.12, top = y + FLOOR_H, casa = k === HOME.k; folder = 'Cidade/Torre/' + TOWER_LIFT.stops.find((f) => Math.abs(f.y - F) < 0.02).name;
  // paredes de fora (com vãos nas varandas abertas e nas pontas do corredor)
  for (const s of [-1, 1]) { const x0 = s < 0 ? T.x0 : T.x1 - 0.3, x1 = x0 + 0.3; let z = T.z0; for (const id of s < 0 ? ['A', 'B', 'C'] : ['D', 'E']) if (ABERTOS[k].includes(id)) { const c = BAIAS[id][1]; wall('Parede de fora', 'torre', x0, x1, z, c - 2, y, top, BRONZE); wall('Verga da varanda', 'torre', x0, x1, c - 2, c + 2, y + 2.76, top, BRONZE); z = c + 2; } wall('Parede de fora', 'torre', x0, x1, z, T.z1, y, top, BRONZE); }
  for (const z of [T.z0, T.z1 - 0.3]) { wall('Parede de fora', 'torre', T.x0 + 0.3, 20, z, z + 0.3, y, top, BRONZE); wall('Parede de fora', 'torre', 22, T.x1 - 0.3, z, z + 0.3, y, top, BRONZE); wall('Janela do corredor', 'vitrine', 20, 22, z + 0.05, z + 0.25, y, top, '#3a3026'); }
  // corredor
  wall('Piso do corredor', 'int-carpete', 20, 22.2, 441.3, 460.7, y, F, casa ? '#4a2226' : '#2f3a46', NS); wall('Teto do corredor', 'int-teto', 20, 22.2, 441.3, 460.7, C, top, TETO, NS);
  for (const s of [-1, 1]) { const x0 = s < 0 ? 19.8 : 22.2, x1 = x0 + 0.2; let z = 441.3; const cuts = (s < 0 ? ['A', 'B', 'C'] : ['D', 'lift', 'E']).map((id) => (id === 'lift' ? [450.1, 451.9, 2.4] : [PORTA[id] - 0.53, PORTA[id] + 0.53, 2.38, id]));
    for (const [a, b, h, id] of cuts) { wall('Parede do corredor', 'int-parede', x0, x1, z, a, F, top, PAREDE); wall('Verga', 'int-parede', x0, x1, a, b, F + h, top, PAREDE, NS); z = b;
      if (!id) continue; const num = `${k + 4}0${NUM[id]}`, aberto = ABERTOS[k].includes(id), xc = (x0 + x1) / 2, inX = s < 0 ? x1 : x0;
      if (!aberto) { prop('int-porta', xc, (a + b) / 2, F, s < 0 ? 90 : -90, { color: '#5b3626', name: 'Porta ' + num }); wall('Fundo da porta', 'int-painel', s < 0 ? x0 : x1 - 0.06, s < 0 ? x0 + 0.06 : x1, a, b, F, F + h, '#3a2417'); }
      else { for (const zz of [a, b]) wall('Batente', 'int-painel', x0 - 0.03, x1 + 0.03, zz - 0.07, zz + 0.07, F, F + 2.45, '#3a2417', NS); wall('Batente', 'int-painel', x0 - 0.03, x1 + 0.03, a, b, F + 2.36, F + 2.45, '#3a2417', NS); }
      add(num, 'letreiro', inX + (s < 0 ? 0.02 : -0.02), b + 0.34, F + 1.62, 0.03, 0.16, 0.36, { color: aberto && casa ? '#ffd27a' : '#e8dcc0', solid: false }); }
    wall('Parede do corredor', 'int-parede', x0, x1, z, 460.7, F, top, PAREDE);
    wall('Rodapé de madeira', 'int-painel', s < 0 ? 20 : 22.16, s < 0 ? 20.04 : 22.2, 447.0, 448.7, F, F + 1.0, '#5a3a26', NS);
  }
  for (const z of [443, 448, 454, 459.2]) { prop('int-luz', 21.1, z, C - 0.1, 90, { ...NS, s: 0.62 }); }
  for (const z of [444.2, 452.6, 457.6]) prop('int-arandela', 20.08, z, F + 1.7, 90, NS); for (const z of [443.4, 448.6, 453.4]) prop('int-arandela', 22.12, z, F + 1.7, -90, NS);
  prop('int-quadro', 20.03, 443, F + 1.3, 90, { ...NS, color: '#8a9ac0' }); prop('int-quadro', 20.03, 459.3, F + 1.3, 90, { ...NS, color: '#c98a5a' }); prop('int-planta', 21.75, 441.8, F, 0, { s: 0.75 }); prop('int-planta', 20.45, 460.2, F, 40, { s: 0.75 });
  prop('int-poltrona', 20.6, 451.6, F, 90, { color: '#6a2a2a', s: 0.9 }); prop('int-poltrona', 20.6, 453, F, 90, { color: '#6a2a2a', s: 0.9 });
  cabine(y, F);
  // divisórias entre os apartamentos
  for (const [z0, z1] of [[447.5, 447.7], [454.3, 454.5]]) { wall('Divisória', 'int-parede', 22.4, 29.7, z0, z1, F, top, PAREDE); if (casa && z0 < 450) { wall('Divisória', 'int-parede', 12.3, 17.5, z0, z1, F, top, PAREDE); wall('Divisória', 'int-parede', 18.5, 19.8, z0, z1, F, top, PAREDE); wall('Verga', 'int-parede', 17.5, 18.5, z0, z1, F + 2.2, top, PAREDE, NS); } else wall('Divisória', 'int-parede', 12.3, 19.8, z0, z1, F, top, PAREDE); }
  for (const id of ABERTOS[k]) apartamento(k, id, F, C, top, casa);
}
function cabine(y, F) {
  const o = { sub: '' }; wall('Cabine: piso', 'int-marmore', 22.2, 24.8, 449.8, 452.2, y, F, '#b8a78c', o); wall('Cabine: fundo', 'int-metal', 24.7, 24.9, 449.6, 452.4, F, F + 2.9, '#a08a66', o);
  for (const z of [449.7, 452.3]) wall('Cabine: lado', 'int-metal', 22.4, 24.8, z - 0.1, z + 0.1, F, F + 2.9, '#a08a66', o); wall('Cabine: teto', 'int-teto', 22.4, 24.8, 449.8, 452.2, F + 2.6, F + 2.72, '#e8dcc6', o);
  wall('Cabine: espelho', 'int-metal', 24.66, 24.7, 450.2, 451.8, F + 0.95, F + 2.2, '#dfe6ea', NS); wall('Cabine: corrimão', 'int-metal', 24.58, 24.64, 450, 452, F + 0.85, F + 0.91, '#c9a25a', NS); prop('int-luz', 23.6, 451, F + 2.5, 90, { ...NS, s: 0.8 }); prop('int-lifte', 22.12, 451, F, -90, NS);
}
function apartamento(k, id, F, C, top, casa) {
  const A = FLAT[id], W = A.z1 - A.z0, zc = (A.z0 + A.z1) / 2, bz = BAIAS[id][1], f = frame(A.dir < 0 ? 12.3 : 29.7, zc, A.dir), D = A.D, L = -W / 2, R = W / 2, y = F - 0.06, bB = (bz - zc) * A.dir, wallC = casa ? '#cfc6b6' : k === 1 ? '#d8cdb8' : '#c6ccd0';
  f.box('Piso do apartamento', 'int-tabua', 0, D, L, R, y, F, casa ? '#a8744a' : k === 1 ? '#8a5f3e' : '#b08a5e', NS); f.box('Teto do apartamento', 'int-teto', 0, D, L, R, C, top, casa ? '#ded5c6' : TETO, NS);
  // forro das paredes de fora
  f.box('Forro', 'int-parede', 0, 0.06, L, bB - 2, F, top, wallC, NS); f.box('Forro', 'int-parede', 0, 0.06, bB + 2, R, F, top, wallC, NS); f.box('Forro', 'int-parede', 0, 0.06, bB - 2, bB + 2, F + 2.72, top, wallC, NS);
  if (id === 'A' || id === 'D') { const s = id === 'A' ? R : L, q = Math.sign(s); f.box('Forro', 'int-parede', 0, D, s - (q > 0 ? 0.06 : 0), s + (q > 0 ? 0 : 0.06), F, top, wallC, NS); }
  if (id === 'E') f.box('Forro', 'int-parede', 0, D, R - 0.06, R, F, top, wallC, NS);
  // porta de vidro: metade fechada, metade aberta (passagem para a varanda)
  f.box('Porta de vidro', 'vitrine', -0.25, -0.05, bB - 2, bB, y, F + 2.7, '#3a3026'); f.box('Porta de vidro (aberta)', 'vitrine', -0.25, -0.05, bB, bB + 2, y, F + 2.7, '#3a3026', NS); f.prop('int-portavidro', 0.02, bB, F, 'in', NS);
  // varanda
  const vw = casa ? 3.1 : 2, vd = casa ? 2.5 : 1.7; f.box('Varanda', 'pedra', -0.3 - vd, 0, bB - vw, bB + vw, y - 0.22, F - 0.01, '#b9b2a4'); if (casa) f.box('Piso da varanda', 'int-tabua', -0.2 - vd, -0.3, bB - vw + 0.08, bB + vw - 0.08, F - 0.01, F, '#7a5a3e', NS);
  f.prop('guarda', -0.3 - vd / 2, bB, F, 'out', { ...NS, sx: vw / 2, sz: vd / 1.7 });
  f.box('Corrimão', 'int-metal', -0.38 - vd + 0.12, -0.3 - vd + 0.12, bB - vw, bB + vw, F + 1.02, F + 1.08, '#3a2a1e'); for (const s of [-1, 1]) f.box('Corrimão', 'int-metal', -0.3 - vd, -0.3, bB + s * (vw - 0.04) - 0.04, bB + s * (vw - 0.04) + 0.04, F + 1.02, F + 1.08, '#3a2a1e');
  if (casa) return referencia(f, F, C, L, R, D, bB, vd, vw);
  // outros moradores: cama, sofá, cozinha, mesa
  const bed = k === 1 ? '#7a3a3a' : '#3a5a7a', sofa = k === 1 ? '#3f5a52' : '#8a6a4a', m = id === 'E' || id === 'A' ? 1 : -1; // m: lado da cama
  const lado = (b) => b * m, fc = (s) => (s * m > 0 ? 'L' : 'R');
  f.prop('int-cama', 2.0, lado(R - 1.15), F, fc(1), { color: bed }); f.prop('int-cortina', 0.25, bB - 2.3, F, 'in', { ...NS, color: '#b9a88c' }); f.prop('int-cortina', 0.25, bB + 2.3, F, 'in', { ...NS, color: '#b9a88c' });
  f.prop('int-tapete', 2.4, lado(-0.9), F, 'in', { ...NS, color: '#6a5a4a', sx: 0.8, sz: 0.8 }); f.prop('int-sofa', 3.4, lado(-1.3), F, 'out', { color: sofa, s: 0.92 }); f.prop('int-mesinha', 2.2, lado(-1.3), F, 'out', { s: 0.85 });
  f.prop('int-rack', 1.0, lado(L + 0.3), F, fc(-1), { s: 0.8 }); f.prop('int-tv', 1.0, lado(L + 0.09), F + 1.2, fc(-1), { ...NS, s: 0.8 });
  f.prop('int-cozinha', D - 1.5, lado(R - 0.36), F, fc(1), {}); f.prop('int-jantar', D - 1.9, lado(-0.1), F, 'in', { s: 0.95 }); f.prop('int-estante', 4.6, lado(L + 0.22), F, fc(-1), {}); f.prop('int-planta', 0.55, lado(L + 1.4), F, 'in', { s: 0.8 });
  f.prop('int-quadro', 2.0, lado(R - 0.04), F + 1.5, fc(1), { ...NS, color: k === 1 ? '#c9705a' : '#6a9ac0' }); f.prop('int-luz', 2.4, 0, C - 0.1, 'in', NS); f.prop('int-pendente', D - 1.9, lado(-0.1), C - 1.3, 'in', { ...NS, color: '#2a2d33' });
}
// ---------- apartamento do jogador, igual à imagem de referência ----------
function referencia(f, F, C, L, R, D, bB, vd, vw) {
  const EL = '#4a3020';
  // esquerda: beliche perto da porta, pilar, TV na parede com rack, livros, planta e lanterna
  f.prop('int-beliche', 5.75, L + 0.62, F, 'R', {}); f.box('Pilar', 'int-parede', 4.15, 4.45, L, L + 1.15, F, C, '#bfb5a4');
  f.prop('int-tv', 2.35, L + 0.07, F + 1.15, 'R', NS); f.prop('int-rack', 2.35, L + 0.3, F, 'R', {}); f.prop('int-planta', 3.8, L + 0.4, F, 'R', { s: 0.62 });
  f.prop('int-cortina', 0.24, bB - 2.05, F, 'in', { ...NS, color: '#8f8672' }); f.prop('int-cortina', 0.24, bB - 1.45, F, 'in', { ...NS, color: '#8f8672', sx: 0.6 });
  // meio: tapete, mesa de centro
  f.prop('int-tapete', 2.75, 0.15, F, 'in', { ...NS, color: '#4a4c52' }); f.prop('int-mesinha', 2.75, 0.1, F, 'R', {});
  // direita: sofá vermelho, planta no canto, bandeira da máscara
  f.prop('int-sofa', 2.75, R - 0.62, F, 'L', { color: '#861d21' }); f.prop('int-planta', 0.62, R - 0.5, F, 'in', {}); f.prop('int-bandeira', 4.75, R - 0.03, F + 1.05, 'L', NS); f.prop('int-estante', D - 0.75, R - 0.22, F, 'L', { sx: 0.85, sy: 0.95 }); f.prop('int-quadro', D - 0.05, L + 1.4, F + 1.5, 'out', { ...NS, color: '#5a7ab0' });
  // teto: luz retangular e vigas escuras
  f.prop('int-luz', 2.9, 0, C - 0.1, 'R', { ...NS, s: 1.15 }); f.prop('int-luz', 5.9, 0.5, C - 0.1, 'R', { ...NS, s: 0.7 }); for (const a of [0.2, 4.3, D - 0.1]) f.box('Viga', 'int-painel', a - 0.09, a + 0.09, L, R, C - 0.17, C, EL, NS); for (const b of [L + 0.07, R - 0.07]) f.box('Viga', 'int-painel', 0, D, b - 0.07, b + 0.07, C - 0.14, C, EL, NS);
  f.box('Rodapé', 'int-painel', 0.06, D, R - 0.03, R, F, F + 0.12, EL, NS); f.box('Rodapé', 'int-painel', 0.06, D, L, L + 0.03, F, F + 0.12, EL, NS);
  // banheiro azul (porta de correr aberta na parede da direita)
  const b0 = R + 0.2, b1 = b0 + 2.3, a0 = 4.6, a1 = 7.4, AZ = '#6f9cc4';
  f.box('Banheiro: piso', 'int-azulejo', a0, a1, b0 - 0.2, b1, F - 0.06, F, '#5a7c9a', NS); f.box('Banheiro: teto', 'int-teto', a0, a1, b0, b1, F + 2.5, F + 2.6, '#a8c8e4', NS);
  f.box('Banheiro: parede', 'int-azulejo', a0, a1, b1, b1 + 0.15, F, F + 2.6, AZ); f.box('Banheiro: parede', 'int-azulejo', a0 - 0.15, a0, b0, b1, F, F + 2.6, AZ); f.box('Banheiro: parede', 'int-azulejo', a1, a1 + 0.1, b0, b1, F, F + 2.6, AZ);
  f.prop('int-pia', 5.65, b1 - 0.3, F, 'L', {}); f.prop('int-privada', 7.0, b1 - 0.4, F, 'L', {}); f.prop('int-box', a0 + 0.55, b0 + 0.6, F, 'in', {}); f.prop('int-luz', 6, b0 + 1.1, F + 2.4, 'in', { ...NS, s: 0.5 });
  f.box('Porta de correr', 'int-painel', 6.35, 7.3, R - 0.06, R - 0.01, F, F + 2.2, '#5a3a26', NS); for (const a of [5.2, 6.4]) f.box('Batente', 'int-painel', a - 0.05, a + 0.05, R - 0.03, b0 + 0.02, F, F + 2.25, EL, NS);
  f.box('Porta de entrada (aberta)', 'int-painel', D - 1.02, D - 0.02, 2.2, 2.26, F, F + 2.34, '#5b3626', NS);
  // varanda: floreiras, cadeiras e mesinha
  for (const s of [-1, 1]) f.prop('jardineira', -vd / 2 - 0.3, bB + s * (vw - 0.42), F, 'R', { sx: 0.6, sy: 0.7, sz: 0.7 }); f.prop('int-poltrona', -vd + 0.7, bB - 1.35, F, 'out', { color: '#6a5a48', s: 0.9, turn: 20 }); f.prop('int-poltrona', -vd + 0.7, bB + 1.35, F, 'out', { color: '#6a5a48', s: 0.9, turn: -20 });
}

// ========================================================= recepção
folder = 'Cidade/Torre/Recepção';
{
  const F = 0.36, C = 5.9;
  wall('Piso da recepção', 'int-marmore', P0.x0, 22.4, P0.z0, P0.z1, -0.6, F, '#d9cdb8'); wall('Fundação', 'int-concreto', 22.4, P0.x1, P0.z0, P0.z1, -0.6, 0.22, '#8f8a82');
  wall('Teto da recepção', 'int-teto', 10.5, 22.4, 437.5, 464.5, C, 6.2, '#e9e0d0', NS); for (let z = 441; z <= 461; z += 4) wall('Viga da recepção', 'int-painel', 10.6, 22.3, z - 0.15, z + 0.15, C - 0.3, C, '#5a3c28', NS);
  for (const z of [449.2, 452.6]) wall('Desenho do piso', 'int-marmore', 10.6, 22.2, z, z + 0.2, F - 0.03, F + 0.02, '#8f7355', NS);
  // parede do fundo: painéis de madeira, mármore atrás do balcão
  wall('Parede do fundo', 'int-painel', 22.2, 22.4, 437.5, 450.1, F, C, '#6a4630'); wall('Parede do fundo', 'int-painel', 22.2, 22.4, 451.9, 464.5, F, C, '#6a4630'); wall('Parede do fundo', 'int-marmore', 22.2, 22.4, 450.1, 451.9, F + 2.4, C, '#cdbfa6', NS);
  wall('Forro sul', 'int-marmore', 10.8, 22.2, 437.5, 437.58, F, C, '#d6c9b2', NS); wall('Forro norte', 'int-marmore', 10.8, 22.2, 464.42, 464.5, F, C, '#d6c9b2', NS); wall('Forro da fachada', 'int-parede', 10.72, 10.8, 437.5, 464.5, C - 0.4, C, '#d6c9b2', NS);
  for (let x = 13; x < 22; x += 3) for (const [z, a] of [[437.62, 0], [464.38, 180]]) prop('int-arandela', x, z, F + 2.4, a, { ...NS, s: 1.7 });
  // balcão com painel do nome
  wall('Painel do balcão', 'int-marmore', 21.95, 22.2, 440.2, 447.8, F, 4.6, '#3a2f28'); add('TORRE ÁUREA|RECEPÇÃO', 'letreiro', 21.9, 444, 2.7, 0.08, 1.15, 5, { color: '#ffd9a0', solid: false });
  prop('int-balcao', 19.5, 444, F, -90); for (const z of [441, 447]) prop('int-planta', 21.3, z, F, 0, { s: 1.05 }); prop('int-pendente', 19.3, 442.4, 3.0, 0, { ...NS, color: '#c9a25a', s: 1.6 }); prop('int-pendente', 19.3, 444, 3.0, 0, { ...NS, color: '#c9a25a', s: 1.6 }); prop('int-pendente', 19.3, 445.6, 3.0, 0, { ...NS, color: '#c9a25a', s: 1.6 });
  prop('int-lustre', 15.5, 451, 3.5, 0, { ...NS, s: 1.15 });
  // sala de espera
  prop('int-tapete', 16.4, 459, F, 90, { ...NS, color: '#5a2a2c', sx: 1.5, sz: 1.7 }); prop('int-sofa', 16.4, 461.6, F, 180, { color: '#7a4a2e' }); prop('int-sofa', 16.4, 456.4, F, 0, { color: '#7a4a2e' }); prop('int-mesinha', 16.4, 459, F, 0, { s: 1.15 }); prop('int-poltrona', 19.1, 459, F, -90, { color: '#2f4a46' }); prop('int-poltrona', 13.7, 459, F, 90, { color: '#2f4a46' });
  for (const [x, z] of [[21.4, 463.6], [11.6, 463.6], [11.6, 438.4], [21.5, 453.4], [21.5, 448.6]]) prop('int-planta', x, z, F, x * 7, { s: 1.15 });
  prop('int-quadro', 22.17, 458.6, 1.9, -90, { ...NS, color: '#d8b27a', s: 2.4 }); prop('int-estante', 14.5, 464.2, F, 180, {}); prop('int-estante', 18.3, 464.2, F, 180, {});
  prop('int-sofa', 13.6, 439.0, F, 0, { color: '#2f3f4a', s: 0.95 }); prop('int-mesinha', 13.6, 440.6, F, 0, { s: 0.9 });
  for (const z of [443, 459]) for (const x of [13.6, 18.6]) prop('int-luz', x, z, C - 0.1, 0, { ...NS, s: 1.3 });
  cabine(0.3, F);
}
// ========================================================= subsolo (vazio, pronto para crescer)
folder = 'Cidade/Torre/Subsolo';
{
  const y = PIT.y, F = y + 0.06, C = -1.0, G = '#9a958c';
  wall('Piso do subsolo', 'int-concreto', P0.x0, P0.x1, P0.z0, P0.z1, y, F, '#7f7b75'); wall('Teto do subsolo', 'int-concreto', P0.x0, P0.x1, P0.z0, P0.z1, C, -0.61, '#6f6c68');
  wall('Parede', 'int-concreto', P0.x0, P0.x0 + 0.5, P0.z0, P0.z1, F, C, G); wall('Parede', 'int-concreto', P0.x1 - 0.5, P0.x1, P0.z0, P0.z1, F, C, G); wall('Parede', 'int-concreto', P0.x0, P0.x1, P0.z0, P0.z0 + 0.5, F, C, G); wall('Parede', 'int-concreto', P0.x0, P0.x1, P0.z1 - 0.5, P0.z1, F, C, G);
  // casa do elevador
  wall('Casa do elevador', 'int-concreto', 22.2, 22.4, 449.3, 450.1, F, C, '#a8a298'); wall('Casa do elevador', 'int-concreto', 22.2, 22.4, 451.9, 452.7, F, C, '#a8a298'); wall('Casa do elevador', 'int-concreto', 22.2, 22.4, 450.1, 451.9, F + 2.4, C, '#a8a298', NS); wall('Casa do elevador', 'int-concreto', 22.4, 25.1, 449.3, 449.6, F, C, '#a8a298'); wall('Casa do elevador', 'int-concreto', 22.4, 25.1, 452.4, 452.7, F, C, '#a8a298'); wall('Casa do elevador', 'int-concreto', 24.9, 25.1, 449.3, 452.7, F, C, '#a8a298');
  cabine(y, F);
  for (const x of [14.5, 19.5]) for (const z of [443, 451, 459]) wall('Coluna', 'int-concreto', x - 0.35, x + 0.35, z - 0.35, z + 0.35, F, C, '#b0aaa0'); for (const z of [443, 459]) wall('Coluna', 'int-concreto', 25.9, 26.6, z - 0.35, z + 0.35, F, C, '#b0aaa0');
  for (const x of [14.5, 19.5]) for (const z of [443, 451, 459]) wall('Faixa da coluna', 'int-parede', x - 0.36, x + 0.36, z - 0.36, z + 0.36, F + 0.5, F + 0.8, '#d8a62a', NS);
  for (const z of [440, 447, 455, 462]) for (const x of [13.5, 18.5, 26.5]) prop('int-tubo', x, z, C - 0.14, 0, NS); for (const x of [14, 20, 26]) prop('int-canos', x, 438.2, C - 0.55, 0, NS); for (const x of [14, 20, 26]) prop('int-canos', x, 463.8, C - 0.55, 0, NS);
  prop('int-gerador', 27.9, 462.6, F, 180); prop('int-caixotes', 12.2, 439, F, 10); prop('int-caixotes', 14.8, 438.7, F, 100); prop('int-caixotes', 28, 439, F, -30);
  // porta de aço trancada: a área que ainda vai crescer
  wall('Porta de aço', 'int-metal', 10.45, 10.62, 449.4, 452.6, F, F + 3, '#6a7076'); wall('Porta de aço (moldura)', 'int-metal', 10.45, 10.7, 449.1, 449.4, F, F + 3.3, '#d8a62a'); wall('Porta de aço (moldura)', 'int-metal', 10.45, 10.7, 452.6, 452.9, F, F + 3.3, '#d8a62a'); wall('Porta de aço (moldura)', 'int-metal', 10.45, 10.7, 449.1, 452.9, F + 3, F + 3.3, '#d8a62a'); add('SUBSOLO|ÁREA RESTRITA', 'letreiro', 10.74, 451, F + 3.42, 0.06, 0.5, 2.6, { color: '#ffb04a', solid: false });
}

// ========================================================= bares e lojas no térreo de prédios que já existem
pre = 'in'; n = 0;
const byId = new Map(map.objects.map((o) => [o.id, o])), BASE = 0.22, TOPO = 4.2, tirar = [];
function ambiente(id, dir, nome, letreiro, corLetra, S) {
  const o = byId.get(id); if (!o) { console.log('sem o prédio', id, '- pulei', nome); return; }
  const top = o.y + o.h; o.y = TOPO; o.h = r2(top - TOPO); // o prédio sobe; o térreo passa a ser de verdade
  folder = 'Cidade/Interiores/' + nome;
  const xf = o.x + dir * o.w / 2, W = o.d, D = Math.min(10, o.w - 4), f = frame(xf, o.z, dir), L = -W / 2, R = W / 2, F = 0.3, C = 3.85, c = o.color;
  f.box('Térreo (fundos)', 'janelas', D, o.w, L, R, BASE, TOPO, c); f.box('Parede do lado', 'janelas', 0.5, D, L, L + 0.4, BASE, TOPO, c); f.box('Parede do lado', 'janelas', 0.5, D, R - 0.4, R, BASE, TOPO, c);
  const l = L + 0.4, r = R - 0.4, porta = S.porta ?? 0;
  // fachada: pilares, vidro, faixa do letreiro; a porta é o vão livre
  const col = S.fachada || '#2a211c'; for (const [a, b] of [[L, L + 0.7], [R - 0.7, R], [porta - 1.15, porta - 0.85], [porta + 0.85, porta + 1.15]]) f.box('Pilar da fachada', 'int-painel', -0.06, 0.5, a, b, BASE, 3.2, col); f.box('Faixa do letreiro', 'int-painel', -0.12, 0.5, L, R, 3.2, TOPO, col);
  for (const [a, b] of [[L + 0.7, porta - 1.15], [porta + 1.15, R - 0.7]]) if (b - a > 0.4) { f.box('Vitrine', 'vitrine', 0.12, 0.34, a, b, 0.7, 3.2, '#3a3026'); f.box('Peitoril', 'int-painel', -0.02, 0.46, a, b, BASE, 0.75, col); }
  f.box('Bandeira da porta', 'vitrine', 0.12, 0.34, porta - 0.85, porta + 0.85, 2.7, 3.2, '#3a3026', NS); f.box('Porta (aberta)', 'int-painel', 0.5, 1.35, porta + 0.86, porta + 0.92, F, 2.68, col, NS);
  add(letreiro, 'letreiro', f.X(-0.16), o.z, 3.34, 0.1, 0.72, Math.min(W * 0.62, letreiro.length * 0.42 + 1.6), { color: corLetra, solid: false });
  f.box('Piso', S.piso[0], 0, D, l, r, BASE, F, S.piso[1]); f.box('Teto', 'int-teto', 0.5, D, l, r, C, TOPO, S.teto || TETO, NS);
  const [pl, pc] = S.parede; f.box('Parede de dentro', pl, 0.5, D, l, l + 0.08, F, C, pc, NS); f.box('Parede de dentro', pl, 0.5, D, r - 0.08, r, F, C, pc, NS); f.box('Parede de dentro', pl, D - 0.08, D, l, r, F, C, S.fundo || pc, NS);
  S.monta(f, { F, C, l: l + 0.08, r: r - 0.08, D: D - 0.08, W, porta });
  // tira o que estava grudado nesta fachada no térreo (toldos, placas, mesas na frente da porta)
  for (const q of map.objects) { if (q === o || !/Detalhes|Prédios|Mobiliário/.test(q.folder) || (q.y || 0) >= TOPO) continue; const a = (f.X(0) - q.x) * dir, b = (q.z - o.z) * dir; if (a < 0.4 && a > -2.4 && Math.abs(b) < R + 0.6 && (/Toldo|Placa|Ar|Vaso|Vasos|Pich/i.test(q.name + q.folder) || Math.abs(b - porta) < 2.2)) tirar.push(q.id); }
  return { f, o, F };
}
const npc = [];
const gente = (id, name, f, a, b, face, o) => npc.push({ id, name, mode: 'fixed', firm: true, x: r2(f ? f.X(a) : a), z: r2(f ? f.Z(b) : b), facing: r2(((typeof face === 'number' ? face : f.RY[face]) * Math.PI) / 180), skin: '#d9a87a', cloth: '#2a2d34', pants: '#1e2028', hair: '#2a1c12', ...o });
const bebidas = (f, F, C, l, r, a, cor, neon) => { f.prop('int-garrafas', a, l + 2.6, F, 'out', { color: cor }); f.prop('int-garrafas', a, l + 6.7, F, 'out', { color: cor }); for (const b of [l + 2.6, l + 6.7]) f.prop('int-bar', a - 1.75, b, F, 'out', { color: neon }); for (let i = 0; i < 8; i++) f.prop('int-banqueta', a - 2.6, l + 1.0 + i * 1.05, F, 'in', { color: i % 2 ? '#7a2326' : '#5a1f22' }); for (const b of [l + 1.4, l + 3.3, l + 5.5, l + 7.6]) f.prop('int-pendente', a - 1.75, b, C - 1.3, 'in', { ...NS, color: cor }); };

let A = ambiente('c463', 1, 'Bar Lua Baixa', 'BAR LUA BAIXA', '#ffb45a', { porta: -4.2, fachada: '#2f1d14', piso: ['int-tabua', '#6a4630'], teto: '#5a4636', parede: ['int-tijolo', '#9a5a42'], fundo: '#7a4634', monta(f, { F, C, l, r, D }) {
  bebidas(f, F, C, l, r, D - 0.25, '#ffb45a', '#ffa040'); for (let a = 2; a < D; a += 2.4) f.box('Viga', 'int-painel', a - 0.1, a + 0.1, l, r, C - 0.2, C, '#3a2417', NS);
  for (const [a, b] of [[1.7, r - 1.3], [3.7, r - 1.3], [1.7, 1.4], [1.7, -1.4], [3.9, 1.4]]) { f.prop('int-mesabar', a, b, F, 'in', {}); f.prop('int-pendente', a, b, C - 1.3, 'in', { ...NS, color: '#6a3a1f' }); }
  f.prop('int-sinuca', 5.2, r - 1.6, F, 'R', { color: '#1f5a3a' }); f.prop('int-luz', 5.2, r - 1.6, C - 0.9, 'R', { ...NS, s: 1.1 }); f.prop('int-jukebox', 7.6, r - 0.35, F, 'L', {}); f.prop('int-quadro', 3.4, r - 0.04, 1.7, 'L', { ...NS, color: '#b8683a' }); f.prop('int-quadro', 1.8, r - 0.04, 1.7, 'L', { ...NS, color: '#5a7a4a' }); f.prop('int-neon', 5.4, r - 0.06, 1.75, 'L', { ...NS, color: '#ff5a3a' }); f.prop('int-planta', 0.95, r - 0.5, F, 'in', { s: 0.9 });
} });
if (A) { gente('bar_lua1', 'Tonico do Bar', A.f, 8.95, -2.6, 'out', { cloth: '#5a2a22', apron: true, build: 'big', shop: 'bar', lines: ['Entra, senta, respira. A primeira história é por conta da casa.', 'Dizem que na Torre Áurea tem um subsolo que nem o porteiro conhece direito.', 'Se quebrarem minha janela de novo com essas bolas de fogo, eu cobro!'] });
  gente('bar_lua2', 'Velho Anselmo', A.f, 6.4, -3.9, 'in', { hair: '#b8b2a8', cloth: '#6a5a40', pants: '#3a3024', lines: ['Eu lembro quando isso aqui era tudo mato até o vilarejo.', 'O vilarejo ficou longe, né? Antes eu ia a pé. Hoje, só de coragem.'] }); gente('bar_lua3', 'Ritinha', A.f, 3.6, 3.6, 'L', { hair: '#7a2f1f', cloth: '#7a2f4a', skirt: true, lines: ['Quer jogar sinuca? Eu ganho até de olho fechado.', 'A música da jukebox é velha, mas o bar também é.'] }); }

A = ambiente('c221', 1, 'Neon 88', 'NEON 88', '#ff5ab0', { porta: 0, fachada: '#15131c', piso: ['int-marmore', '#4a4658'], teto: '#2a2636', parede: ['int-painel', '#3a2f52'], fundo: '#2a2340', monta(f, { F, C, l, r, D }) {
  bebidas(f, F, C, l, r, D - 0.25, '#ff5ab0', '#ff4ab0'); f.prop('int-neon', D - 0.05, r - 1.7, 1.4, 'out', { ...NS, color: '#ff4ab0', s: 1.35 }); f.prop('int-neon', 4.5, l + 0.05, 1.6, 'R', { ...NS, color: '#4ac8ff' }); f.prop('int-neon', 4.5, r - 0.05, 1.6, 'L', { ...NS, color: '#b04aff' });
  for (const s of [-1, 1]) { f.box('Filete de luz', 'int-parede', 0.6, D, s < 0 ? l : r - 0.05, s < 0 ? l + 0.05 : r, C - 0.25, C - 0.18, s < 0 ? '#5ad0ff' : '#ff6ac0', NS); for (const a of [2.1, 4.9]) { f.prop('int-sofa', a, s * (r - 0.55), F, s < 0 ? 'R' : 'L', { color: s < 0 ? '#2f3a7a' : '#7a2a5a', s: 0.95 }); f.prop('int-mesinha', a, s * (r - 1.85), F, 'L', { s: 0.85 }); } }
  for (const [a, b] of [[2.6, 1.9], [2.6, -1.9]]) f.prop('int-mesabar', a, b, F, 'in', {}); for (const b of [-3, 0, 3]) f.prop('int-luz', 3.4, b, C - 0.1, 'in', { ...NS, s: 0.7 }); for (const b of [l + 0.55, r - 0.55]) f.prop('int-planta', 0.95, b, F, 'in', { s: 0.9 });
} });
if (A) { gente('bar_neon1', 'Mika', A.f, 8.95, -2.6, 'out', { hair: '#d84a9a', cloth: '#1f1f2a', shop: 'bar', lines: ['Bem-vindo ao Neon 88! Aqui a noite não acaba.', 'Pede um energético: você volta para a briga novinho em folha.', 'A praça é logo ali em frente. Senta com vista, é de graça.'] }); gente('bar_neon2', 'DJ Pardal', A.f, 4.9, 3.0, 'R', { hat: 'cap', cloth: '#2f3a7a', lines: ['Tô esperando a caixa de som chegar. Enquanto isso, imagina a batida.', 'Quando a luz do prédio cai, a festa vira à luz de poder mesmo.'] }); }

A = ambiente('c361', 1, 'Mercado 24h', 'MERCADO 24H', '#7affc0', { porta: 3.4, fachada: '#1f3a34', piso: ['int-azulejo', '#d8d8d2'], teto: '#f2f2ee', parede: ['int-parede', '#dfe4e0'], monta(f, { F, C, l, r, D }) {
  for (const b of [l + 1.7, l + 4.2, l + 6.7, l + 9.2]) f.prop('int-geladeira', D - 0.38, b, F, 'out', { color: '#7affd0' }); for (const a of [3.0, 6.0]) for (const b of [-3.6, -1.1]) f.prop('int-gondola', a, b, F, 'R', { color: '#2f9a6a' }); f.prop('int-gondola', 5.6, 1.5, F, 'R', { color: '#2f9a6a' });
  f.prop('int-caixa', 2.6, r - 1.6, F, 'L', { color: '#2f7a5a' }); f.prop('int-gondola', 6.4, r - 0.55, F, 'L', { color: '#d8902a' }); f.prop('int-gondola', 4.4, l + 0.5, F, 'R', { color: '#d8902a' }); for (const a of [2.4, 5, 7.6]) for (const b of [-4, 0, 4]) f.prop('int-tubo', a, b, C - 0.13, 'in', NS); f.prop('int-planta', 0.95, l + 0.5, F, 'in', { s: 0.8 });
} });
if (A) gente('loja_mercado', 'Jussara', A.f, 2.6, 4.55, 'L', { cloth: '#2f7a5a', apron: true, hair: '#1f1410', shop: 'mercado', lines: ['Aberto vinte e quatro horas, sete dias por semana. Eu também, pelo jeito.', 'Energético fica na geladeira do fundo, mas eu pego aqui no balcão.'] });

A = ambiente('c365', 1, 'Livraria Página Viva', 'PÁGINA VIVA|LIVRARIA E CAFÉ', '#ffe2b0', { porta: 0, fachada: '#1f2f3f', piso: ['int-tabua', '#9a6a44'], parede: ['int-parede', '#c9bda4'], monta(f, { F, C, l, r, D }) {
  for (let i = 0; i < 8; i++) f.prop('int-estante', D - 0.2, l + 0.9 + i * 1.42, F, 'out', { sy: 1.12 }); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) f.prop('int-estante', 3.2 + i * 1.4, s * (r - 0.2), F, s < 0 ? 'R' : 'L', { sy: 1.12 });
  for (const [a, b] of [[2.4, -2.6], [2.4, 2.6], [4.4, 0]]) f.prop('int-expositor', a, b, F, 'in', {}); f.prop('int-tapete', 6.6, 2.6, F, 'in', { ...NS, color: '#6a3a3a' }); f.prop('int-poltrona', 6.2, 1.5, F, 'R', { color: '#3f5a52' }); f.prop('int-poltrona', 6.2, 3.9, F, 'L', { color: '#3f5a52' }); f.prop('int-mesinha', 6.2, 2.7, F, 'in', { s: 0.7 });
  f.prop('int-caixa', 6.3, -2.9, F, 'out', { color: '#5a3a26' }); for (const [a, b] of [[2.4, -2.6], [2.4, 2.6], [4.4, 0], [6.3, -2.9], [6.3, 2.7]]) f.prop('int-pendente', a, b, C - 1.3, 'in', { ...NS, color: '#c9a25a' }); f.prop('int-planta', 1.0, l + 0.55, F, 'in', {}); f.prop('int-planta', 1.0, r - 0.55, F, 'in', {}); f.prop('int-quadro', 1.9, r - 0.04, 1.6, 'L', { ...NS, color: '#6a9a8a' });
} });
if (A) gente('loja_livros', 'Seu Horácio', A.f, 7.2, -2.9, 'out', { hair: '#cfc8bc', cloth: '#3f4a5a', build: 'thin', lines: ['Livro bom é o que a gente relê. Livro ótimo é o que a gente empresta e não volta.', 'Tem um livro sobre as fundações da Torre Áurea. As últimas páginas foram arrancadas.', 'Silêncio, por favor. Nada de bolas de fogo aqui dentro.'] });

A = ambiente('c686', -1, 'Ateliê Noar', 'ATELIÊ NOAR', '#f2e6d0', { porta: 0, fachada: '#3a2f2a', piso: ['int-marmore', '#e6ddd0'], teto: '#f2ece2', parede: ['int-parede', '#e2d8ca'], monta(f, { F, C, l, r, D }) {
  for (const s of [-1, 1]) for (const a of [3, 5.2, 7.4]) f.prop('int-arara', a, s * (r - 0.75), F, s < 0 ? 'R' : 'L', {}); for (const [b, c] of [[-4.6, '#8a2f3a'], [-3.4, '#1f2430'], [-2.2, '#c9a25a'], [2.2, '#3f5a4a'], [3.4, '#e8e0d0'], [4.6, '#5a3a6a']]) f.prop('int-manequim', 1.0, b, F, 'out', { color: c });
  f.prop('int-tapete', 4.6, 0, F, 'in', { ...NS, color: '#b8a68c' }); f.prop('int-poltrona', 4.6, -1.1, F, 'R', { color: '#a8655a' }); f.prop('int-poltrona', 4.6, 1.1, F, 'L', { color: '#a8655a' }); f.prop('int-mesinha', 4.6, 0, F, 'in', { s: 0.75 }); f.prop('int-caixa', 7.9, 0, F, 'out', { color: '#3a2f2a' }); f.box('Painel do caixa', 'int-painel', D - 0.14, D - 0.02, -2.4, 2.4, F, C, '#6a4630', NS); f.prop('int-lustre', 4.6, 0, 1.95, 'in', { ...NS, s: 0.78 });
  for (const b of [-4, 4]) for (const a of [3, 6.4]) f.prop('int-luz', a, b, C - 0.1, 'in', { ...NS, s: 0.8 }); for (const s of [-1, 1]) f.box('Espelho', 'int-metal', 8.6, 9.4, s < 0 ? l + 0.02 : r - 0.06, s < 0 ? l + 0.06 : r - 0.02, F + 0.2, F + 2.2, '#dfe6ea', NS); f.prop('int-planta', D - 0.6, l + 0.6, F, 'in', {}); f.prop('int-planta', D - 0.6, r - 0.6, F, 'in', {});
} });
if (A) gente('loja_moda', 'Noar', A.f, 8.75, 0, 'out', { shop: 'atelie', hair: '#15131a', cloth: '#e8e0d0', pants: '#23262c', build: 'thin', lines: ['Olha esse caimento. Olha! Agora olha a sua capa, toda chamuscada.', 'Costurei o uniforme das recepcionistas da Torre Áurea. O dourado é linha de verdade.'] });

// gente da torre
gente('torre_rec1', 'Helena', null, 20.7, 442.6, -90, { hair: '#5a2f1c', cloth: '#1f2a44', skirt: true, build: 'thin', lines: ['Bem-vindo à Torre Áurea! O elevador fica logo atrás, à direita do balcão.', 'O seu apartamento é o 1502, no 15º andar. A vista da varanda é a melhor da cidade.', 'Entre no elevador e aperte E para escolher o andar.'] });
gente('torre_rec2', 'Beatriz', null, 20.7, 445.4, -90, { hair: '#1c1512', cloth: '#1f2a44', skirt: true, skin: '#b07a52', lines: ['Boa noite! Ou bom dia. Aqui dentro a gente perde a noção.', 'O subsolo ainda está em obras. Por favor, não mexa na porta de aço.', 'Correspondência do 1502? Só contas, sinto muito.'] });
gente('torre_porteiro', 'Seu Valdir', null, 8.9, 448.2, -90, { hat: 'cap', cloth: '#5a1f22', pants: '#1e2028', build: 'big', lines: ['Boa! Pode entrar, a casa é sua. Literalmente, no 1502.', 'Se for treinar poder, treina lá na rua. A última vez apagou o prédio inteiro.'] });

// ========================================================= grava
const some = new Set(['c614', 'c615', 'c616', 'c617', 'c618', 'c619', 'c630', 'c642', 'c643', 'c644', 'c645', 'c646', 'c647', 'cd343', 'cd344', 'cd345', 'cd346', 'cd347', ...tirar]);
for (const o of map.objects) if (o.id === 'c1468' && Math.abs(o.z - 443.35) < 1) { o.z = 405; o.x = 9.42; } // letreiro do teatro vai para o prédio de vidro ao lado
map.objects = map.objects.filter((o) => !some.has(o.id) && !/^(tw|in)\d+$/.test(o.id)).concat(out);
if (!map.objects.some((o) => o.id === TOWER_LIFT.id)) map.objects.push(TOWER_LIFT); // elevador da torre (editável no editor)
if (map.objects.length > 5900) throw Error('objetos demais: ' + map.objects.length);
fs.writeFileSync(MF, JSON.stringify(map, null, 1));
const N = JSON.parse(fs.readFileSync(NF, 'utf8')), ids = new Set(npc.map((x) => x.id)); N.npcs = N.npcs.filter((x) => !ids.has(x.id)).concat(npc); fs.writeFileSync(NF, JSON.stringify(N, null, 2));
console.log('peças novas', out.length, '· tiradas da fachada', tirar.length, tirar.join(' '), '· total', map.objects.length, '· NPCs', N.npcs.length);
