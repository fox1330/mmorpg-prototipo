// ---------------------------------------------------------------------------
// Gerador da cidade (npm run cidade): monta a cidade como objetos do mapa do editor, na área
// plana reservada no terreno (CITY em src/terrain.js), tudo dentro da pasta "Cidade/...".
//   • rodar de novo refaz só o que está em "Cidade" (o resto do mapa não é tocado);
//   • na primeira vez, o rascunho antigo (objetos sem pasta ao norte de z = 150) vai para
//     assets/map/rascunho-cidade.json e sai do mapa;
//   • depois de gerar, dá para mexer em tudo pelo editor (F4 → Mapa → Editar no mundo).
//   • lado leste (ampliação): Largo do Comércio (lojas), galpões abandonados e, fora da cidade, o
//     esconderijo dos bandidos; as posições ficam em src/world/districts.js.
// Otimizado: poucas cores (cada cor + acabamento = um material) e o jogo junta as formas paradas
// em poucas malhas; só calçadas, prédios, postes e troncos têm colisão.
// Uso: node tools/cidade.mjs [semente]
// ---------------------------------------------------------------------------
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CITY } from '../src/terrain.js';
import { normalizeMap } from '../src/map/defaults.js';
import { PROP_SIZE } from '../src/look/prop-size.js';
import { CAMP, CAMP_ROAD, SHOP_SPOTS } from '../src/world/districts.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAPF = path.join(ROOT, 'assets', 'map', 'map.json');
const BACKUP = path.join(ROOT, 'assets', 'map', 'rascunho-cidade.json');
const SEED = +(process.argv[2] || 1337);

// ---------- traçado ----------
const S = 10;             // largura das ruas (m)
const AV = 18;            // largura da avenida principal (com canteiro)
const XS = [-143, -97, -51, -5, 41, 87, 133]; // ruas no sentido norte-sul (x do eixo); -5 = avenida (133: ampliação a leste)
const ZS = [336, 382, 428, 474, 520, 566];  // ruas no sentido leste-oeste (z do eixo)
const AVX = -5;
const X1 = CITY.x1, Z1 = CITY.z1;
const SIDEWALK = 3.5;     // faixa de calçada em volta do quarteirão antes dos prédios

// ---------- cores (poucas = poucos materiais) ----------
const C = {
  asfalto: '#4a4c50', faixa: '#e4dfd2', calcada: '#b9b5ac', meioFio: '#8d8a84', grama: '#5c7a34', terra: '#7a6248',
  tronco: '#6b4a30', agua: '#2e6f8f', pedra: '#b3aea3', madeira: '#7a5334', concreto: '#a3a19b',
  toldo: ['#a8261f', '#1f4f8a', '#c8922a', '#2f6e42'],
  // pedra escura, granito, calcário e tijolo · vidro azulado
  predio: ['#4d4e52', '#5f5a54', '#7a756c', '#a59c8c', '#6e6d6c', '#8a4f3a', '#b3aa9a'],
  vidro: ['#6f90ab', '#587a94', '#86a3b5', '#4d6a80'],
  telhado: ['#7d3b2a', '#6a4433', '#4a525c'], casa: ['#c9bb9c', '#b8a27a', '#a9ad9c', '#b89f8c'],
  carro: ['#e9eaec', '#17181b', '#8d9298', '#7a1518', '#1d3452', '#c9ccd0', '#2b2d31', '#3d4a3a'],
  maquina: '#6c7278',
};

// ---------- utilidades ----------
let s = SEED;
const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const r2 = (v) => +v.toFixed(2);
const out = [];
let n = 0;
// objeto do mapa (y = altura da base acima do chão)
function add(folder, name, type, x, z, w, h, d, color, extra = {}) {
  out.push({ id: 'c' + (++n), name, type, x: r2(x), z: r2(z), y: 0, ry: 0, w: r2(w), h: r2(h), d: r2(d), color, grid: false, solid: true, shape: 'auto', look: '', folder: 'Cidade/' + folder, ...extra });
}
// peça pronta (src/look/props.js): tamanho certo × k, girada
function prop(folder, name, look, x, z, ry = 0, color = '#ffffff', { k = 1, kh = k, ...extra } = {}) {
  const [w, h, d] = PROP_SIZE[look];
  add(folder, name, ['peca-arvore', 'peca-arvore2', 'peca-poste', 'peca-postinho', 'peca-baliza', 'peca-canteiro', 'peca-lixeira', 'peca-hidrante', 'peca-semaforo', 'peca-arbusto'].includes(look) ? 'cylinder' : 'box', x, z, w * k, h * kh, d * k, color, { ry, look, ...extra });
}
const CURB = 0.22; // altura das calçadas (sobe sozinho: degrau)

// ---------- ruas ----------
const W = X1 - CITY.x0, D = Z1 - CITY.z0, CX = (CITY.x0 + X1) / 2, CZ = (CITY.z0 + Z1) / 2;
add('Ruas', 'Asfalto', 'floor', CX, CZ, W, 0.06, D, C.asfalto, { y: -0.04, solid: false, look: 'asfalto' });
for (const x of XS) {
  if (x === AVX) continue;
  add('Ruas', 'Faixa (norte-sul)', 'floor', x, CZ, 0.22, 0.056, D, C.faixa, { y: -0.03, solid: false, look: 'faixa' });
}
for (const z of ZS) add('Ruas', 'Faixa (leste-oeste)', 'floor', CX, z, W, 0.056, 0.22, C.faixa, { y: -0.03, solid: false, look: 'faixa' });
// avenida: linha dupla no meio, faixas tracejadas, faixas de pedestres e semáforos nos cruzamentos
for (const dx of [-0.2, 0.2]) add('Avenida', 'Linha dupla', 'floor', AVX + dx, CZ, 0.14, 0.056, D, '#d9a93a', { y: -0.03, solid: false, look: 'pintura' });
for (const dx of [-4.6, 4.6]) add('Avenida', 'Faixa da avenida', 'floor', AVX + dx, CZ, 0.16, 0.056, D, C.faixa, { y: -0.03, solid: false, look: 'faixa' });
for (const z of ZS) {
  for (const s of [-1, 1]) {
    if (z + s * 7 > CITY.z0 && z + s * 7 < Z1) add('Avenida', 'Faixa de pedestres', 'floor', AVX, z + s * 7, AV - 1, 0.058, 3, C.faixa, { y: -0.03, solid: false, look: 'zebra' });
    add('Avenida', 'Faixa de pedestres', 'floor', AVX + s * (AV / 2 + 2), z, 3, 0.058, S - 1, C.faixa, { y: -0.03, solid: false, look: 'zebra2' });
  }
}
// estrada do vilarejo até a cidade (acompanha o relevo)
add('Entrada', 'Estrada do vilarejo', 'ground', AVX, (124 + CITY.z0) / 2 + 1, 9, 0.05, CITY.z0 - 124 + 4, '#4a4b4f', { solid: false });

// ---------- peças ----------
function tree(folder, x, z, k = 1) {
  const a = rnd(), b = rnd(), c = rnd();
  prop(folder, 'Árvore', c < 0.6 ? 'peca-arvore' : 'peca-arvore2', x, z, Math.round(b * 360), pick2(b, ['#ffffff', '#f2ffe0', '#ffeec4', '#e4f4e0']), { k: r2((0.82 + a * 0.3) * k) });
}
function pick2(t, a) { return a[Math.floor(t * a.length) % a.length]; }
function lamp(x, z, dir) {
  prop('Postes', 'Lampião', 'peca-postinho', x, z, 0, '#ffffff', { y: CURB });
}
function bench(folder, x, z, along) {
  prop(folder, 'Banco', 'peca-banco', x, z, along ? 0 : 90, '#ffffff', { y: CURB });
}

// ---------- quarteirões ----------
// limites (x0..x1, z0..z1) de cada quarteirão, já descontando metade da rua
const xb = [], zb = [];
for (let i = 0; i < XS.length; i++) {
  const half = (x) => (x === AVX ? AV : S) / 2;
  const a = XS[i] + half(XS[i]), b = i + 1 < XS.length ? XS[i + 1] - half(XS[i + 1]) : X1 - 1;
  xb.push([a, b]);
}
for (let j = 0; j < ZS.length - 1; j++) zb.push([ZS[j] + S / 2, ZS[j + 1] - S / 2]);
zb.push([ZS[ZS.length - 1] + S / 2, Z1 - 1]); // faixa de cima (estreita): vira cinturão verde

// tipos especiais: [i, j]
const SPECIAL = { '2,2': 'praca', '0,3': 'parque', '0,4': 'parque', '4,0': 'mercado', '3,0': 'portal', '5,0': 'comercio', '6,2': 'beco' };
const centerDist = (x, z) => Math.hypot((x - (AVX + 20)) / 140, (z - 450) / 125); // 0 no centro, ~1 na borda

for (let i = 0; i < xb.length; i++) {
  for (let j = 0; j < zb.length; j++) {
    const [x0, x1] = xb[i], [z0, z1] = zb[j];
    const bw = x1 - x0, bd = z1 - z0, bx = (x0 + x1) / 2, bz = (z0 + z1) / 2;
    if (bw < 8 || bd < 6) continue;
    const kind = j === zb.length - 1 ? 'verde' : SPECIAL[`${i},${j}`] || 'predios';
    const parkTop = kind === 'parque' && j === 4; // segundo quarteirão do parque (sem rua entre eles: o parque cobre a rua)
    if (kind === 'parque' && !parkTop) {
      // o parque junta os quarteirões (0,3) e (0,4) e a rua entre eles
      const pz0 = z0, pz1 = zb[4][1];
      parque(x0, x1, pz0, pz1);
      continue;
    }
    if (parkTop) continue;
    // calçada (o quarteirão todo, um pouco alto)
    add('Quarteirões', 'Calçada', 'floor', bx, bz, bw, CURB, bd, C.calcada, { look: 'calcada' });
    // postes nos cantos, virados para a rua
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lamp(bx + sx * (bw / 2 - 0.8), bz + sz * (bd / 2 - 0.8), [sx, 0]);
    if (kind !== 'verde') mobilia(x0, x1, z0, z1, i, j);
    if (kind === 'verde') { verde(x0, x1, z0, z1); continue; }
    if (kind === 'praca') { praca(x0, x1, z0, z1); continue; }
    if (kind === 'mercado') { mercado(x0, x1, z0, z1); continue; }
    if (kind === 'comercio') {
      // gera (e descarta) os prédios que ficavam aqui, para o sorteio dos outros quarteirões não mudar
      const keep = out.length, keepN = n;
      predios(x0, x1, z0, z1, centerDist(bx, bz), false);
      out.length = keep; n = keepN;
      const seq = s; comercio(x0, x1, z0, z1); s = seq;
      continue;
    }
    if (kind === 'beco') { beco(x0, x1, z0, z1); continue; }
    predios(x0, x1, z0, z1, centerDist(bx, bz), kind === 'portal');
  }
}

// prédios num quarteirão: divide em lotes (2×2, 2×1 ou 1×1)
function predios(x0, x1, z0, z1, far, portalSide) {
  const ix0 = x0 + (Math.abs(x0 - AVX) < 10 ? 5.6 : SIDEWALK), ix1 = x1 - (Math.abs(x1 - AVX) < 10 ? 5.6 : SIDEWALK), iz0 = z0 + SIDEWALK, iz1 = z1 - SIDEWALK;
  const iw = ix1 - ix0, id = iz1 - iz0;
  const nx = iw > 26 && rnd() < 0.8 ? 2 : 1, nz = id > 26 && rnd() < 0.8 ? 2 : 1;
  const gap = 1.6, lw = (iw - gap * (nx - 1)) / nx, ld = (id - gap * (nz - 1)) / nz;
  const outskirts = far > 0.85;
  for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
    let lx = ix0 + lw / 2 + a * (lw + gap); const lz = iz0 + ld / 2 + b * (ld + gap);
    if (outskirts && rnd() < 0.6) { casa(lx, lz, lw, ld); continue; }
    // mais alto no centro; às vezes uma torre
    const base = 10 + (1 - Math.min(1, far)) * 34;
    let h = base * (0.6 + rnd() * 0.7);
    if (!outskirts && rnd() < 0.12) h *= 1.7;
    h = Math.round(h / 3.2) * 3.2 + 0.4;
    // na avenida os prédios encostam no alinhamento e são mais altos
    const west = Math.abs(x0 - AVX) < 10 && a === 0, east = Math.abs(x1 - AVX) < 10 && a === nx - 1, onAv = west || east;
    const w = lw * (0.86 + rnd() * 0.12), d = ld * (0.9 + rnd() * 0.1);
    if (onAv) { h = Math.max(h, 19.6 + Math.round(rnd() * 5) * 3.2); lx += (west ? -1 : 1) * (lw - w) / 2; }
    const glass = !outskirts && rnd() < (h > 34 ? 0.72 : 0.22), look = glass ? 'vidro' : 'janelas';
    const col = pick(glass ? C.vidro : C.predio);
    add('Prédios', 'Prédio', 'box', lx, lz, w, h, d, col, { y: CURB, look });
    // coroamento saliente (dá acabamento no topo)
    if (!glass) add('Prédios', 'Cornija', 'box', lx, lz, w + 0.9, 0.7, d + 0.9, col, { y: r2(CURB + h), look: 'pedra' });
    // recuo no topo (prédios altos) e casa de máquinas
    let top = CURB + h + (glass ? 0 : 0.7);
    if (h > 26 && rnd() < 0.6) {
      const h2 = Math.round((h * (0.25 + rnd() * 0.25)) / 3.2) * 3.2;
      add('Prédios', 'Prédio (andares de cima)', 'box', lx, lz, w * 0.7, h2, d * 0.7, col, { y: r2(top), look });
      top += h2;
    }
    if (rnd() < 0.75) add('Prédios', 'Casa de máquinas', 'box', lx + (rnd() - 0.5) * w * 0.3, lz + (rnd() - 0.5) * d * 0.3, 3.2, 2.6, 3.2, C.maquina, { y: r2(top), look: 'concreto' });
    if (rnd() < 0.35) add('Prédios', "Caixa d'água", 'cylinder', lx - w * 0.22, lz + d * 0.22, 2.4, 2.2, 2.4, C.maquina, { y: r2(top), look: 'metal' });
    // marquise/toldo da loja no térreo, do lado da rua mais perto
    if (h < 40 && rnd() < 0.6) {
      const side = lz < (z0 + z1) / 2 ? -1 : 1;
      add('Prédios', 'Toldo', 'box', lx, lz + side * (d / 2 + 0.7), w * 0.7, 0.16, 1.5, rnd() < 0.5 ? '#1c1d21' : pick(C.toldo), { y: CURB + 3.32, solid: false });
    }
  }
  if (portalSide) portal(z0);
}
// ---------- mobiliário das calçadas e carros estacionados ----------
function mobilia(x0, x1, z0, z1, i, j) {
  const seq = s, F = 'Mobiliário';
  for (const [ex, dir] of [[x0, 1], [x1, -1]]) {
    const av = Math.abs(ex - AVX) < 10;
    if (av) {
      // avenida: poste com estandarte e árvore se revezando, jardineiras, balizadores nas esquinas
      const cx = ex + dir * 1.15, stop = (j === 1 && dir > 0) || (j === 3 && dir < 0);
      let k = 0;
      for (let z = z0 + 3.2; z < z1 - 2; z += 5.4, k++) {
        if (k % 2 === 0) prop('Postes', 'Poste com estandarte', 'peca-poste', cx, z, 0, '#ffffff', { y: CURB });
        else tree('Árvores', cx, z, 0.86);
        if (k % 2 === 0 && z + 2.7 < z1 - 4 && !(stop && k === 2)) prop(F, 'Jardineira', 'peca-jardineira', ex + dir * 1.0, z + 1.75, 90, '#ffffff', { y: CURB, k: 0.8 });
      }
      for (const [bz, d2] of [[z0 + 0.6, 1], [z1 - 0.6, -1]]) for (let q = 0; q < 4; q++) prop(F, 'Balizador', 'peca-baliza', ex + dir * (0.5 + q * 1.3), bz, 0, '#ffffff', { y: CURB });
      if (stop) prop(F, 'Ponto de ônibus', 'peca-ponto', ex + dir * 1.5, z0 + 17.8, dir > 0 ? -90 : 90, '#ffffff', { y: CURB });
      prop(F, 'Lixeira', 'peca-lixeira', ex + dir * 1.0, z1 - 3.4, 0, '#ffffff', { y: CURB });
      prop(F, 'Hidrante', 'peca-hidrante', ex + dir * 0.7, z0 + 9.9, 0, '#ffffff', { y: CURB });
      prop(F, 'Semáforo', 'peca-semaforo', ex + dir * 0.6, dir > 0 ? z0 + 1.6 : z1 - 1.6, dir > 0 ? 180 : 0, '#ffffff', { y: CURB });
      // carros encostados no meio-fio
      const px = ex - dir * 1.25;
      for (let z = z0 + 7; z < z1 - 5; z += 6.1) if (rnd() < 0.62 && !(stop && Math.abs(z - z0 - 17.8) < 6)) carro(px, z, dir > 0 ? 180 : 0);
    } else {
      for (let z = z0 + 8; z < z1 - 6; z += 9.5) if (rnd() < 0.5) tree('Árvores', ex + dir * 1.1, z, 0.72);
      for (let z = z0 + 5; z < z1 - 4; z += 6.3) if (rnd() < 0.3) carro(ex - dir * 1.2, z, dir > 0 ? 180 : 0);
    }
  }
  for (const [ez, dir] of [[z0, 1], [z1, -1]]) {
    for (let x = x0 + 9; x < x1 - 8; x += 10) if (rnd() < 0.4) tree('Árvores', x, ez + dir * 1.1, 0.7);
    for (let x = x0 + 6; x < x1 - 5; x += 6.3) if (rnd() < 0.26) carro(x, ez - dir * 1.2, dir > 0 ? 90 : -90);
  }
  s = seq; // o sorteio dos prédios não muda
}
function carro(x, z, ry, y = 0) {
  const t = rnd(), look = t < 0.56 ? 'peca-carro' : t < 0.9 ? 'peca-suv' : 'peca-taxi';
  prop('Carros', look === 'peca-taxi' ? 'Táxi' : 'Carro', look, x + (rnd() - 0.5) * 0.12, z + (rnd() - 0.5) * 0.5, ry, look === 'peca-taxi' ? '#e0a21c' : pick(C.carro), { y });
}
// casa baixa com telhado de duas águas (duas rampas)
function casa(x, z, lw, ld) {
  const w = Math.min(lw * 0.8, 12), d = Math.min(ld * 0.8, 10), h = 3.4 + rnd() * 1.4;
  add('Casas', 'Casa', 'box', x, z, w, h, d, pick(C.casa), { y: CURB, look: 'janelas' });
  const roof = pick(C.telhado), rh = 1.8;
  add('Casas', 'Telhado', 'ramp', x, z - d / 4, w + 0.6, rh, d / 2 + 0.3, roof, { y: r2(CURB + h), ry: 0, look: 'telhado', solid: true });
  add('Casas', 'Telhado', 'ramp', x, z + d / 4, w + 0.6, rh, d / 2 + 0.3, roof, { y: r2(CURB + h), ry: 180, look: 'telhado', solid: true });
  if (rnd() < 0.5) tree('Árvores', x + lw * 0.42, z + ld * 0.38, 0.7);
}
// cinturão verde (faixa do norte)
function verde(x0, x1, z0, z1) {
  add('Árvores', 'Gramado', 'floor', (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 - 2, 0.1, z1 - z0 - 2, C.grama, { y: CURB, look: 'grama', solid: false });
  for (let x = x0 + 4; x < x1 - 3; x += 9 + rnd() * 4) tree('Árvores', x, (z0 + z1) / 2 + (rnd() - 0.5) * 2);
}
// praça central: fonte, canteiros, bancos e árvores
function praca(x0, x1, z0, z1) {
  const x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    add('Praça', 'Canteiro', 'floor', x + sx * w * 0.27, z + sz * d * 0.27, w * 0.3, 0.12, d * 0.3, C.grama, { y: CURB, look: 'grama', solid: false });
    tree('Praça', x + sx * w * 0.3, z + sz * d * 0.3);
    bench('Praça', x + sx * w * 0.12, z + sz * d * 0.27, false);
  }
  for (const [sx, sz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) prop('Praça', 'Canteiro redondo', 'peca-canteiro', x + sx * w * 0.36, z + sz * d * 0.36, 0, '#ffffff', { y: CURB });
  add('Praça', 'Fonte (borda)', 'cylinder', x, z, 9, 0.7, 9, C.pedra, { y: CURB, look: 'pedra' });
  add('Praça', 'Fonte (água)', 'cylinder', x, z, 8, 0.1, 8, C.agua, { y: CURB + 0.55, look: 'agua', solid: false });
  add('Praça', 'Fonte (coluna)', 'cylinder', x, z, 1.1, 2.6, 1.1, C.pedra, { y: CURB + 0.6, look: 'pedra' });
  add('Praça', 'Fonte (prato)', 'cylinder', x, z, 3.2, 0.3, 3.2, C.pedra, { y: CURB + 3.2, solid: false, look: 'pedra' });
  add('Praça', 'Fonte (topo)', 'sphere', x, z, 0.9, 0.9, 0.9, C.agua, { y: CURB + 3.5, solid: false, look: 'agua' });
}
// mercado coberto: telhado sobre colunas, bancas embaixo
function mercado(x0, x1, z0, z1) {
  const x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0 - 8, d = z1 - z0 - 10;
  add('Mercado', 'Mercado (telhado)', 'box', x, z, w, 0.6, d, '#7d4a33', { y: CURB + 6, look: 'telhado' });
  for (let a = 0; a < 4; a++) for (const sz of [-1, 1]) add('Mercado', 'Coluna', 'cylinder', x - w / 2 + 1 + a * ((w - 2) / 3), z + sz * (d / 2 - 1), 0.7, 6, 0.7, C.pedra, { y: CURB, look: 'pedra' });
  for (let a = 0; a < 3; a++) for (const sz of [-1, 1]) {
    const bx = x - w / 3 + a * (w / 3), bz = z + sz * d * 0.22;
    prop('Mercado', 'Banca de feira', 'peca-banca', bx, bz, sz < 0 ? 180 : 0, pick(C.toldo), { y: CURB, k: 1.1, kh: 1 });
  }
}
// parque: gramado, lago, caminhos, árvores e um coreto
function parque(x0, x1, z0, z1) {
  const x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  add('Parque', 'Gramado', 'floor', x, z, w, CURB, d, C.grama, { look: 'grama' });
  add('Parque', 'Caminho', 'floor', x, z, 3, 0.05, d - 2, C.terra, { y: CURB, solid: false });
  add('Parque', 'Caminho', 'floor', x, z, w - 2, 0.05, 3, C.terra, { y: CURB, solid: false });
  const lx = x - w * 0.22, lz = z + d * 0.22;
  add('Parque', 'Lago (borda)', 'cylinder', lx, lz, 16, 0.35, 16, C.pedra, { y: CURB });
  add('Parque', 'Lago', 'cylinder', lx, lz, 15, 0.1, 15, C.agua, { y: CURB + 0.28, look: 'agua', solid: false });
  // coreto
  const kx = x + w * 0.22, kz = z - d * 0.22;
  add('Parque', 'Coreto (piso)', 'cylinder', kx, kz, 8, 0.5, 8, C.pedra, { y: CURB });
  for (let a = 0; a < 6; a++) { const t = (a / 6) * Math.PI * 2; add('Parque', 'Coreto (coluna)', 'cylinder', kx + Math.cos(t) * 3.4, kz + Math.sin(t) * 3.4, 0.35, 3.2, 0.35, '#e8e4d8', { y: CURB + 0.5 }); }
  add('Parque', 'Coreto (teto)', 'cylinder', kx, kz, 9, 0.4, 9, '#9c3b2a', { y: CURB + 3.7, look: 'telhado' });
  for (let k = 0; k < 18; k++) {
    const tx = x0 + 3 + rnd() * (w - 6), tz = z0 + 3 + rnd() * (d - 6);
    if (Math.abs(tx - x) < 3 || Math.abs(tz - z) < 3 || Math.hypot(tx - lx, tz - lz) < 10 || Math.hypot(tx - kx, tz - kz) < 7) continue;
    tree('Parque', tx, tz);
  }
  for (const [bx, bz] of [[x + 3, z + 8], [x - 3, z - 8], [x + 8, z + 3], [x - 8, z - 3]]) bench('Parque', bx, bz, Math.abs(bz - z) < 4);
}
// portal na entrada da avenida
function portal() {
  const z = CITY.z0 - 4; // fora da primeira rua, para não fechar o cruzamento
  for (const sx of [-1, 1]) add('Entrada', 'Portal (pilar)', 'box', AVX + sx * (AV / 2 + 1.5), z, 2, 12, 2, '#6e6d6c', { look: 'pedra' });
  add('Entrada', 'Portal (arco)', 'box', AVX, z, AV + 5, 2, 2, '#6e6d6c', { y: 12, solid: true, look: 'pedra' });
  add('Entrada', 'Cidade de Áurea', 'box', AVX, z - 1.05, 13, 1.5, 0.12, '#f3d9a0', { y: 12.25, solid: false, look: 'letreiro' });
}

// ---------- ampliação a leste: Largo do Comércio, galpões abandonados e esconderijo dos bandidos ----------
// (as posições ficam em src/world/districts.js: os vendedores e os bandidos usam as mesmas)
const deg = (r) => r2((r * 180) / Math.PI);
function caixote(folder, x, z, k = 1, y = CURB) { add(folder, 'Caixote', 'box', x, z, 0.9 * k, 0.8 * k, 0.9 * k, C.madeira, { y, ry: Math.round(rnd() * 40 - 20) }); }
function barril(folder, x, z, y = CURB, cor = '#6e4a2c') { add(folder, 'Barril', 'cylinder', x, z, 0.8, 1.1, 0.8, cor, { y }); }
// loja com balcão: o vendedor fica no ponto (spot), o prédio atrás dele e o balcão na frente
function loja(spot, nome, cor, toldo, placa) {
  const fx = Math.round(Math.sin(spot.facing)), fz = Math.round(Math.cos(spot.facing));
  const alongZ = fz !== 0; // frente virada para +z/-z: a loja se estende em x
  const W = 10, D = 6, H = 4.6;
  const bx = spot.x - fx * (1.2 + D / 2), bz = spot.z - fz * (1.2 + D / 2);
  add('Comércio', nome, 'box', bx, bz, alongZ ? W : D, H, alongZ ? D : W, cor, { y: CURB, look: 'janelas' });
  add('Comércio', nome + ' (telhado)', 'box', bx, bz, (alongZ ? W : D) + 0.6, 0.4, (alongZ ? D : W) + 0.6, '#7d4a33', { y: CURB + H, look: 'telhado' });
  // balcão
  add('Comércio', nome + ' (balcão)', 'box', spot.x + fx * 1.0, spot.z + fz * 1.0, alongZ ? 4.2 : 0.8, 1.05, alongZ ? 0.8 : 4.2, C.madeira, { y: CURB });
  add('Comércio', nome + ' (tampo)', 'box', spot.x + fx * 1.0, spot.z + fz * 1.0, alongZ ? 4.5 : 1.0, 0.08, alongZ ? 1.0 : 4.5, '#5a3a22', { y: CURB + 1.05, solid: false });
  // laterais da banca (do prédio até o balcão)
  for (const s of [-1, 1]) {
    const ox = alongZ ? s * 2.3 : 0, oz = alongZ ? 0 : s * 2.3;
    add('Comércio', nome + ' (lateral)', 'box', spot.x + ox - fx * 0.1, spot.z + oz - fz * 0.1, alongZ ? 0.25 : 2.4, 2.9, alongZ ? 2.4 : 0.25, C.madeira, { y: CURB });
  }
  // toldo listrado (duas cores) e placa na fachada
  add('Comércio', nome + ' (toldo)', 'box', spot.x + fx * 0.6, spot.z + fz * 0.6, alongZ ? 5.2 : 3.2, 0.14, alongZ ? 3.2 : 5.2, toldo, { y: CURB + 3.0, solid: false });
  add('Comércio', nome + ' (faixa do toldo)', 'box', spot.x + fx * 2.15, spot.z + fz * 2.15, alongZ ? 5.2 : 0.14, 0.5, alongZ ? 0.14 : 5.2, '#f2ead8', { y: CURB + 2.6, solid: false });
  add('Comércio', nome, 'box', spot.x - fx * 1.12, spot.z - fz * 1.12, alongZ ? 5 : 0.12, 0.9, alongZ ? 0.12 : 5, '#f6dca4', { y: CURB + 3.4, solid: false, look: 'letreiro' });
  // mercadoria no tampo e caixotes do lado
  for (let k = -1; k <= 1; k++) {
    const ox = alongZ ? k * 1.3 : 0, oz = alongZ ? 0 : k * 1.3;
    add('Comércio', nome + ' (mercadoria)', 'sphere', spot.x + fx * 1.0 + ox, spot.z + fz * 1.0 + oz, 0.45, 0.35, 0.45, pick(['#e0a040', '#c84a3a', '#8bbf4a', '#f0d890', '#a0522d']), { y: CURB + 1.12, solid: false });
  }
  caixote('Comércio', spot.x + fx * 1.4 + (alongZ ? 3.2 : 0), spot.z + fz * 1.4 + (alongZ ? 0 : 3.2), 0.9);
  barril('Comércio', spot.x + fx * 1.4 - (alongZ ? 3.1 : 0), spot.z + fz * 1.4 - (alongZ ? 0 : 3.1));
}
function comercio(x0, x1, z0, z1) {
  const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
  loja(SHOP_SPOTS.padaria, 'Padaria', '#e2c79a', '#c8502e', '#8a3a1e');
  loja(SHOP_SPOTS.boticario, 'Boticário', '#b9c7c0', '#3f7a6a', '#2f4f6a');
  loja(SHOP_SPOTS.quitanda, 'Quitanda', '#d9cf9a', '#4f8a3a', '#6a4a1e');
  // centro do largo: árvore com banco redondo
  add('Comércio', 'Canteiro', 'cylinder', x - 4, z - 2, 5, 0.45, 5, C.pedra, { y: CURB });
  add('Comércio', 'Canteiro (terra)', 'cylinder', x - 4, z - 2, 4.4, 0.08, 4.4, C.grama, { y: CURB + 0.42, look: 'grama', solid: false });
  tree('Comércio', x - 4, z - 2, 0.85);
  // bancas de rua (toldo sobre caixotes)
  for (const [bx, bz, c] of [[x - 10, z - 9, C.toldo[0]], [x + 1, z - 11, C.toldo[2]]]) {
    prop('Comércio', 'Banca de rua', 'peca-banca', bx, bz, 0, c, { y: CURB });
    caixote('Comércio', bx + 2.2, bz + 0.3, 0.8);
  }
  // placa de boas-vindas na entrada sul
  for (const sx of [-1, 1]) add('Comércio', 'Placa do largo (poste)', 'cylinder', x + sx * 3, z0 + 2.2, 0.25, 3.6, 0.25, C.madeira, { y: CURB });
  add('Comércio', 'Largo do Comércio', 'box', x, z0 + 2.2, 6.6, 1.1, 0.15, '#f6dca4', { y: CURB + 2.6, solid: false, look: 'letreiro' });
  for (const [bx, bz] of [[x + 6, z - 4], [x - 12, z + 4]]) bench('Comércio', bx, bz, true);
}
// galpões abandonados: muro quebrado, entulho, tambores com fogo
function beco(x0, x1, z0, z1) {
  const sujo = ['#6d6a62', '#5d5850', '#77705f'];
  function galpao(x, z, w, d, h) {
    const c = pick(sujo);
    add('Galpões', 'Galpão', 'box', x, z, w, h, d, c, { y: CURB });
    add('Galpões', 'Galpão (telhado)', 'ramp', x, z - d / 4, w + 0.5, 1.6, d / 2 + 0.3, '#6a4a32', { y: r2(CURB + h), look: 'telhado' });
    add('Galpões', 'Galpão (telhado)', 'ramp', x, z + d / 4, w + 0.5, 1.6, d / 2 + 0.3, '#6a4a32', { y: r2(CURB + h), ry: 180, look: 'telhado' });
    add('Galpões', 'Galpão (portão)', 'box', x, z - d / 2 - 0.02, w * 0.4, h * 0.6, 0.1, '#3a3632', { y: CURB, solid: false });
  }
  galpao(x0 + 9, z1 - 9, 13, 10, 6.5);
  galpao(x1 - 8, z0 + 17, 11, 14, 5.6);
  // muro baixo pichado, com buracos (entrada pela rua do sul)
  const muro = (x, z, w, d) => add('Galpões', 'Muro', 'box', x, z, w, 2.1, d, '#8f877a', { y: CURB });
  muro(x0 + 7, z0 + 2.4, 12, 0.4); muro(x1 - 9, z0 + 2.4, 14, 0.4);
  muro(x0 + 2.4, z0 + 10, 0.4, 12);
  add('Galpões', 'Pichação', 'box', x0 + 7, z0 + 2.18, 5, 1, 0.05, '#c03a6a', { y: CURB + 0.6, solid: false });
  // entulho e caixotes no pátio
  for (let k = 0; k < 9; k++) caixote('Galpões', x0 + 8 + rnd() * 20, z0 + 8 + rnd() * 16, 0.7 + rnd() * 0.6);
  for (let k = 0; k < 5; k++) barril('Galpões', x0 + 6 + rnd() * 24, z0 + 6 + rnd() * 22, CURB, pick(['#4a5a6a', '#6e4a2c', '#7a2e22']));
  // tambores com fogo (onde os bandidos se esquentam)
  for (const [tx, tz] of [[x0 + 16, z0 + 14], [x1 - 14, z1 - 8]]) {
    add('Galpões', 'Tambor com fogo', 'cylinder', tx, tz, 0.9, 1.1, 0.9, '#3a3a3a', { y: CURB });
    add('Galpões', 'Fogo do tambor', 'sphere', tx, tz, 0.8, 0.7, 0.8, '#ff7a1a', { y: CURB + 1.0, solid: false });
  }
  // carro velho (caixas)
  prop('Galpões', 'Carro velho', 'peca-carro', x1 - 6, z1 - 18, 8, '#6a5a44', { y: CURB - 0.12 });
}
// esconderijo dos bandidos: paliçada com entrada a oeste, barracas, fogueira, torre de vigia
function esconderijo() {
  const { x, z, r } = CAMP, F = 'Esconderijo';
  const addC = (name, type, px, pz, w, h, d, color, extra = {}) => out.push({ id: 'c' + (++n), name, type, x: r2(px), z: r2(pz), y: 0, ry: 0, w: r2(w), h: r2(h), d: r2(d), color, grid: false, solid: true, shape: 'auto', look: '', folder: 'Cidade/' + F, ...extra });
  // trilha da rua da cidade até a entrada
  addC('Trilha do esconderijo', 'ground', (CAMP_ROAD.x0 + CAMP_ROAD.x1) / 2, CAMP_ROAD.z, CAMP_ROAD.x1 - CAMP_ROAD.x0 + 6, 0.05, 5, '#6b5a44', { solid: false });
  addC('Chão batido', 'ground', x, z, r * 2 - 2, 0.05, r * 2 - 2, '#6e5e48', { solid: false });
  // paliçada: tábuas em volta, sem a parte da entrada (oeste, virada para a cidade)
  const seg = 3.2, N = Math.round((2 * Math.PI * r) / seg);
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2;
    if (Math.abs(Math.atan2(Math.sin(a - Math.PI), Math.cos(a - Math.PI))) < 0.2) continue; // portão
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    addC('Paliçada', 'box', px, pz, seg + 0.05, 2.8 + rnd() * 0.5, 0.45, '#6a4a2c', { ry: deg(-(a + Math.PI / 2)) });
    addC('Paliçada (estaca)', 'cylinder', x + Math.cos(a + Math.PI / N) * r, z + Math.sin(a + Math.PI / N) * r, 0.42, 3.6, 0.42, '#5a3d24');
  }
  // portão: dois postes altos com uma caveira de enfeite
  for (const s of [-1, 1]) addC('Portão (poste)', 'cylinder', x - r, z + s * 5.4, 0.6, 5, 0.6, '#4a3220');
  addC('Portão (viga)', 'box', x - r, z, 0.4, 0.5, 11.4, '#4a3220', { y: 4.6, solid: false });
  addC('Portão (caveira)', 'sphere', x - r - 0.2, z, 0.6, 0.6, 0.6, '#e8e2d0', { y: 3.9, solid: false });
  // fogueira no centro
  for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2; addC('Fogueira (pedra)', 'sphere', x + Math.cos(a) * 1.2, z + Math.sin(a) * 1.2, 0.55, 0.4, 0.55, '#77726a', { solid: false }); }
  for (const a of [0.3, 1.9]) addC('Fogueira (lenha)', 'box', x, z, 1.7, 0.25, 0.28, '#4a3220', { y: 0.1, ry: deg(a), solid: false });
  addC('Fogueira (fogo)', 'sphere', x, z, 1.2, 1.3, 1.2, '#ff7a1a', { y: 0.2, solid: false });
  addC('Fogueira (brasa)', 'sphere', x, z, 0.7, 0.9, 0.7, '#ffd23a', { y: 0.3, solid: false });
  for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2 + 0.4; addC('Tronco (banco)', 'box', x + Math.cos(a) * 4, z + Math.sin(a) * 4, 2, 0.45, 0.5, '#5a3d24', { ry: deg(-(a + Math.PI / 2)) }); }
  // barracas (duas rampas cada) em volta; a do chefe é maior, ao fundo (leste)
  const lona = ['#8a7a5a', '#6b5a3e', '#7a5a3a', '#5e6a4a'];
  const barraca = (bx, bz, w, d, h, cor) => {
    addC('Barraca', 'ramp', bx, bz - d / 4, w, h, d / 2, cor, {});
    addC('Barraca', 'ramp', bx, bz + d / 4, w, h, d / 2, cor, { ry: 180 });
  };
  for (const [a, rr] of [[0.9, 14], [1.7, 15], [-0.9, 14], [-1.8, 15], [2.5, 13], [-2.5, 13]]) barraca(x + Math.cos(a) * rr, z + Math.sin(a) * rr, 4, 4, 2.3, pick(lona));
  barraca(x + 15, z, 7, 7, 3.4, '#5a2620');
  addC('Bandeira do chefe (mastro)', 'cylinder', x + 15, z - 4.6, 0.18, 6, 0.18, '#3a2818');
  addC('Bandeira do chefe', 'box', x + 15.9, z - 4.6, 1.8, 1.1, 0.06, '#1e1e1e', { y: 4.6, solid: false });
  // torre de vigia (nordeste)
  const tx = x + 9, tz = z + 15;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) addC('Torre (poste)', 'cylinder', tx + sx * 1.3, tz + sz * 1.3, 0.3, 5.4, 0.3, '#5a3d24');
  addC('Torre (piso)', 'box', tx, tz, 3.2, 0.25, 3.2, '#6a4a2c', { y: 5.2 });
  for (const s of [-1, 1]) {
    addC('Torre (grade)', 'box', tx + s * 1.5, tz, 0.12, 0.9, 3.2, '#6a4a2c', { y: 5.45, solid: false });
    addC('Torre (grade)', 'box', tx, tz + s * 1.5, 3.2, 0.9, 0.12, '#6a4a2c', { y: 5.45, solid: false });
  }
  addC('Torre (telhado)', 'ramp', tx, tz - 0.9, 3.8, 1.1, 1.9, '#5a2620', { y: 7.2 });
  addC('Torre (telhado)', 'ramp', tx, tz + 0.9, 3.8, 1.1, 1.9, '#5a2620', { y: 7.2, ry: 180 });
  // saque: caixotes, barris e uma carroça
  for (let k = 0; k < 10; k++) { const a = rnd() * Math.PI * 2, rr = 7 + rnd() * 12; caixote(F, x + Math.cos(a) * rr, z + Math.sin(a) * rr, 0.7 + rnd() * 0.5, 0); }
  for (let k = 0; k < 6; k++) { const a = rnd() * Math.PI * 2, rr = 8 + rnd() * 12; barril(F, x + Math.cos(a) * rr, z + Math.sin(a) * rr, 0); }
  addC('Carroça', 'box', x - 8, z - 13, 4, 1.1, 2, '#6a4a2c', { y: 0.6, ry: 20 });
  addC('Carroça (baú)', 'box', x - 8, z - 13, 1.6, 0.9, 1.1, '#8a6a2a', { y: 1.7, ry: 20 });
}
esconderijo();
viaduto();
letreiros();

// viaduto cruzando a avenida (em cima da rua de z = 400): pilares, tabuleiro, muretas e carros
function viaduto() {
  const z = 400, y = 13, F = 'Viaduto', seq = s;
  for (let x = CITY.x0 + 11.5, k = 0; x < X1; x += 23, k++) {
    add(F, 'Tabuleiro', 'box', x, z, 23, 1.3, 11, C.concreto, { y, look: 'concreto' });
    for (const sz of [-1, 1]) add(F, 'Mureta', 'box', x, z + sz * 5.35, 23, 1, 0.3, C.concreto, { y: y + 1.3, look: 'concreto' });
    if (Math.abs(x + 11.5 - AVX) > 10) {
      add(F, 'Pilar', 'box', x + 11.5, z, 1.6, y - 1.2, 3.2, C.concreto, { look: 'concreto' });
      add(F, 'Travessa', 'box', x + 11.5, z, 2, 1.2, 9.6, C.concreto, { y: y - 1.2, look: 'concreto' });
    }
    if (rnd() < 0.7) carro(x + (rnd() - 0.5) * 12, z + (rnd() < 0.5 ? 2.4 : -2.4), rnd() < 0.5 ? 90 : -90, y + 1.3);
  }
  s = seq;
}
// letreiros grandes na fachada da avenida: acha o prédio que fica na frente do ponto e encosta nele
function letreiros() {
  const nomes = [[1, 1, 'Áurea|Tecnologia', '#e9f2ff', 12], [1, -1, 'Galeria Imperial', '#ffd694', 11], [3, 1, 'Hotel Solário', '#ffd694', 10], [3, -1, 'Banco do Norte', '#e9f2ff', 10], [0, -1, 'Casa Lume', '#ffd694', 9], [2, 1, 'Teatro Aurora', '#ffcf86', 11], [4, 1, 'Clínica Vértice', '#dff0ff', 9]];
  for (const [j, side, nome, cor, w] of nomes) {
    const cz = (zb[j][0] + zb[j][1]) / 2;
    let best = null;
    for (const o of out) {
      if (o.name !== 'Prédio' || Math.sign(o.x - AVX) !== side || Math.abs(o.z - cz) > 23) continue;
      const face = Math.abs(o.x - AVX) - o.w / 2; if (face > 20) continue;
      if (!best || Math.abs(o.z - cz + 6) < Math.abs(best.o.z - cz + 6)) best = { o, face };
    }
    if (!best) continue;
    const L = Math.min(w, best.o.d * 0.8), h = nome.includes('|') ? 1.9 : 1.25;
    add('Letreiros', nome, 'box', AVX + side * (best.face - 0.12), best.o.z, 0.24, h, L, cor, { y: 4.5, solid: false, look: 'letreiro' });
  }
}

// ---------- gravar ----------
const raw = JSON.parse(fs.readFileSync(MAPF, 'utf8'));
let objects = (raw.objects || []).filter((o) => !(o.folder || '').startsWith('Cidade'));
if (!fs.existsSync(BACKUP)) {
  const draft = objects.filter((o) => !o.folder && o.z > 150);
  if (draft.length) {
    fs.writeFileSync(BACKUP, JSON.stringify({ version: 1, objects: draft.map((o) => ({ ...o, folder: 'Rascunho da cidade' })) }, null, 2));
    console.log(`rascunho antigo: ${draft.length} objetos guardados em assets/map/rascunho-cidade.json`);
    const ids = new Set(draft.map((o) => o.id));
    objects = objects.filter((o) => !ids.has(o.id));
  }
}
// ids sem conflito com os que já existem
const used = new Set(objects.map((o) => o.id));
for (const o of out) { while (used.has(o.id)) o.id += 'x'; used.add(o.id); }
const folders = (raw.folders || []).filter((f) => !f.startsWith('Cidade'));
const map = normalizeMap({ version: 1, folders, objects: [...objects, ...out], terrain: raw.terrain });
fs.writeFileSync(MAPF, JSON.stringify(map, null, 2));
const solid = out.filter((o) => o.solid).length;
console.log(`cidade: ${out.length} objetos (${solid} com colisão) · mapa agora com ${map.objects.length} objetos`);
