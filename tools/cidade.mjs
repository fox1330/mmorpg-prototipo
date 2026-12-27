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
import { CAMP, CAMP_ROAD, SHOP_SPOTS } from '../src/world/districts.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAPF = path.join(ROOT, 'assets', 'map', 'map.json');
const BACKUP = path.join(ROOT, 'assets', 'map', 'rascunho-cidade.json');
const SEED = +(process.argv[2] || 1337);

// ---------- traçado ----------
const S = 10;             // largura das ruas (m)
const AV = 18;            // largura da avenida principal (com canteiro)
const XS = [-143, -97, -51, -5, 41, 87, 133]; // ruas no sentido norte-sul (x do eixo); -5 = avenida (133: ampliação a leste)
const ZS = [216, 262, 308, 354, 400, 446];  // ruas no sentido leste-oeste (z do eixo)
const AVX = -5;
const X1 = CITY.x1, Z1 = CITY.z1;
const SIDEWALK = 3.5;     // faixa de calçada em volta do quarteirão antes dos prédios

// ---------- cores (poucas = poucos materiais) ----------
const C = {
  asfalto: '#3b3d42', faixa: '#e9e4d6', calcada: '#a9a59c', meioFio: '#8d8a84', grama: '#5f8f3e', terra: '#7a6248',
  poste: '#2f3338', luz: '#ffe3a0', tronco: '#6b4a30', copa: '#4f8a3a', copa2: '#3f7a35',
  agua: '#2e6f8f', pedra: '#b8b1a3', madeira: '#8a5a36', toldo: ['#b8322c', '#2f6aa8', '#d8a830', '#3c8d4a'],
  predio: ['#d9cdb4', '#c9b79a', '#b8bcc2', '#9fa7b0', '#c98f6b', '#a8796a', '#d8d2c8', '#8d99a6'],
  telhado: ['#9c3b2a', '#7d4a33', '#4f5a66'], casa: ['#e8dcc0', '#d9c49a', '#cfd6c4', '#e0c9b8'],
  maquina: '#7c8288',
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
const CURB = 0.22; // altura das calçadas (sobe sozinho: degrau)

// ---------- ruas ----------
const W = X1 - CITY.x0, D = Z1 - CITY.z0, CX = (CITY.x0 + X1) / 2, CZ = (CITY.z0 + Z1) / 2;
add('Ruas', 'Asfalto', 'floor', CX, CZ, W, 0.06, D, C.asfalto, { y: -0.04, solid: false, look: 'asfalto' });
for (const x of XS) {
  if (x === AVX) continue;
  add('Ruas', 'Faixa (norte-sul)', 'floor', x, CZ, 0.22, 0.056, D, C.faixa, { y: -0.03, solid: false, look: 'faixa' });
}
for (const z of ZS) add('Ruas', 'Faixa (leste-oeste)', 'floor', CX, z, W, 0.056, 0.22, C.faixa, { y: -0.03, solid: false, look: 'faixa' });
// avenida: canteiro central com árvores
add('Avenida', 'Canteiro central', 'floor', AVX, CZ, 2.4, CURB, D, C.grama, { look: 'grama' });
for (let z = CITY.z0 + 8; z < Z1 - 4; z += 15) {
  if (ZS.some((zz) => Math.abs(zz - z) < 6)) continue; // não no cruzamento
  tree('Avenida', AVX, z, 0.9);
}
// estrada do vilarejo até a cidade (acompanha o relevo)
add('Entrada', 'Estrada do vilarejo', 'ground', AVX, (124 + CITY.z0) / 2 + 1, 9, 0.05, CITY.z0 - 124 + 4, '#4a4b4f', { solid: false });

// ---------- peças ----------
function tree(folder, x, z, k = 1) {
  const h = (3.2 + rnd() * 1.6) * k, r = (1.8 + rnd() * 0.9) * k;
  add(folder, 'Árvore (tronco)', 'cylinder', x, z, 0.45 * k, h, 0.45 * k, C.tronco);
  add(folder, 'Árvore (copa)', 'sphere', x, z, r * 2, r * 1.8, r * 2, rnd() < 0.5 ? C.copa : C.copa2, { y: r2(h - r * 0.5), solid: false });
}
function lamp(x, z, dir) {
  add('Postes', 'Poste', 'cylinder', x, z, 0.22, 6.2, 0.22, C.poste);
  add('Postes', 'Poste (luminária)', 'box', x + dir[0] * 0.6, z + dir[1] * 0.6, 0.5 + Math.abs(dir[0]) * 0.8, 0.22, 0.5 + Math.abs(dir[1]) * 0.8, C.luz, { y: 6.0, solid: false });
}
function bench(folder, x, z, along) {
  add(folder, 'Banco', 'box', x, z, along ? 2.2 : 0.7, 0.5, along ? 0.7 : 2.2, C.madeira, { y: CURB });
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
const centerDist = (x, z) => Math.hypot((x - (AVX + 20)) / 140, (z - 330) / 125); // 0 no centro, ~1 na borda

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
  const ix0 = x0 + SIDEWALK, ix1 = x1 - SIDEWALK, iz0 = z0 + SIDEWALK, iz1 = z1 - SIDEWALK;
  const iw = ix1 - ix0, id = iz1 - iz0;
  const nx = iw > 26 && rnd() < 0.8 ? 2 : 1, nz = id > 26 && rnd() < 0.8 ? 2 : 1;
  const gap = 1.6, lw = (iw - gap * (nx - 1)) / nx, ld = (id - gap * (nz - 1)) / nz;
  const outskirts = far > 0.85;
  for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
    const lx = ix0 + lw / 2 + a * (lw + gap), lz = iz0 + ld / 2 + b * (ld + gap);
    if (outskirts && rnd() < 0.6) { casa(lx, lz, lw, ld); continue; }
    // mais alto no centro; às vezes uma torre
    const base = 10 + (1 - Math.min(1, far)) * 34;
    let h = base * (0.6 + rnd() * 0.7);
    if (!outskirts && rnd() < 0.12) h *= 1.7;
    h = Math.round(h / 3.2) * 3.2 + 0.4;
    const w = lw * (0.82 + rnd() * 0.16), d = ld * (0.82 + rnd() * 0.16);
    const col = pick(C.predio);
    add('Prédios', 'Prédio', 'box', lx, lz, w, h, d, col, { y: CURB, look: 'janelas' });
    // recuo no topo (prédios altos) e casa de máquinas
    let top = CURB + h;
    if (h > 26 && rnd() < 0.6) {
      const h2 = Math.round((h * (0.25 + rnd() * 0.25)) / 3.2) * 3.2;
      add('Prédios', 'Prédio (andares de cima)', 'box', lx, lz, w * 0.7, h2, d * 0.7, col, { y: r2(top), look: 'janelas' });
      top += h2;
    }
    if (rnd() < 0.75) add('Prédios', 'Casa de máquinas', 'box', lx + (rnd() - 0.5) * w * 0.3, lz + (rnd() - 0.5) * d * 0.3, 3.2, 2.6, 3.2, C.maquina, { y: r2(top) });
    if (rnd() < 0.35) add('Prédios', "Caixa d'água", 'cylinder', lx - w * 0.22, lz + d * 0.22, 2.4, 2.2, 2.4, C.maquina, { y: r2(top) });
    // toldo de loja no térreo, do lado da rua mais perto
    if (h < 30 && rnd() < 0.55) {
      const side = lz < (z0 + z1) / 2 ? -1 : 1;
      add('Prédios', 'Toldo', 'box', lx, lz + side * (d / 2 + 0.7), w * 0.7, 0.15, 1.4, pick(C.toldo), { y: CURB + 3.0, solid: false });
    }
  }
  if (portalSide) portal(z0);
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
  add('Praça', 'Fonte (borda)', 'cylinder', x, z, 9, 0.7, 9, C.pedra, { y: CURB });
  add('Praça', 'Fonte (água)', 'cylinder', x, z, 8, 0.1, 8, C.agua, { y: CURB + 0.55, look: 'agua', solid: false });
  add('Praça', 'Fonte (coluna)', 'cylinder', x, z, 1.1, 2.6, 1.1, C.pedra, { y: CURB + 0.6 });
  add('Praça', 'Fonte (prato)', 'cylinder', x, z, 3.2, 0.3, 3.2, C.pedra, { y: CURB + 3.2, solid: false });
  add('Praça', 'Fonte (topo)', 'sphere', x, z, 0.9, 0.9, 0.9, C.agua, { y: CURB + 3.5, solid: false, look: 'agua' });
}
// mercado coberto: telhado sobre colunas, bancas embaixo
function mercado(x0, x1, z0, z1) {
  const x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0 - 8, d = z1 - z0 - 10;
  add('Mercado', 'Mercado (telhado)', 'box', x, z, w, 0.6, d, '#7d4a33', { y: CURB + 6, look: 'telhado' });
  for (let a = 0; a < 4; a++) for (const sz of [-1, 1]) add('Mercado', 'Coluna', 'cylinder', x - w / 2 + 1 + a * ((w - 2) / 3), z + sz * (d / 2 - 1), 0.7, 6, 0.7, C.pedra, { y: CURB });
  for (let a = 0; a < 3; a++) for (const sz of [-1, 1]) {
    const bx = x - w / 3 + a * (w / 3), bz = z + sz * d * 0.22;
    add('Mercado', 'Banca', 'box', bx, bz, 4, 1.0, 1.6, C.madeira, { y: CURB });
    add('Mercado', 'Banca (toldo)', 'box', bx, bz, 4.4, 0.12, 2.2, pick(C.toldo), { y: CURB + 2.4, solid: false });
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
  for (const sx of [-1, 1]) add('Entrada', 'Portal (pilar)', 'box', AVX + sx * (AV / 2 + 1.5), z, 2, 12, 2, C.pedra);
  add('Entrada', 'Portal (arco)', 'box', AVX, z, AV + 5, 2, 2, C.pedra, { y: 12, solid: true });
  add('Entrada', 'Portal (placa)', 'box', AVX, z - 1.05, 10, 1.4, 0.1, '#2f6aa8', { y: 12.3, solid: false });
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
  add('Comércio', nome + ' (placa)', 'box', spot.x - fx * 1.12, spot.z - fz * 1.12, alongZ ? 5 : 0.12, 0.9, alongZ ? 0.12 : 5, placa, { y: CURB + 3.4, solid: false });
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
    add('Comércio', 'Banca de rua', 'box', bx, bz, 3, 0.9, 1.4, C.madeira, { y: CURB });
    add('Comércio', 'Banca de rua (toldo)', 'box', bx, bz, 3.4, 0.12, 2, c, { y: CURB + 2.3, solid: false });
    for (const sx of [-1, 1]) add('Comércio', 'Banca de rua (vara)', 'cylinder', bx + sx * 1.5, bz - 0.8, 0.12, 2.3, 0.12, C.madeira, { y: CURB, solid: false });
    caixote('Comércio', bx + 2.2, bz + 0.3, 0.8);
  }
  // placa de boas-vindas na entrada sul
  for (const sx of [-1, 1]) add('Comércio', 'Placa do largo (poste)', 'cylinder', x + sx * 3, z0 + 2.2, 0.25, 3.6, 0.25, C.madeira, { y: CURB });
  add('Comércio', 'Placa do largo', 'box', x, z0 + 2.2, 6.6, 1.1, 0.15, '#8a3a1e', { y: CURB + 2.6, solid: false });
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
  add('Galpões', 'Carro velho', 'box', x1 - 6, z1 - 18, 2.2, 1.1, 4.4, '#5a6a4a', { y: CURB + 0.35 });
  add('Galpões', 'Carro velho (cabine)', 'box', x1 - 6, z1 - 18.4, 2, 0.9, 2.2, '#4a5a3a', { y: CURB + 1.45 });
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
const map = normalizeMap({ version: 1, folders, objects: [...objects, ...out] });
fs.writeFileSync(MAPF, JSON.stringify(map, null, 2));
const solid = out.filter((o) => o.solid).length;
console.log(`cidade: ${out.length} objetos (${solid} com colisão) · mapa agora com ${map.objects.length} objetos`);
