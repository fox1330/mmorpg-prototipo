import { MOUNTS, CAVES } from './relief.js';

// ---------------------------------------------------------------------------
// Natureza e lugares para explorar (arquivo puro: jogo, servidor e tools/ usam igual).
//   FOREST          Mata Sussurrante: elipses de árvores altas (parts), com clareiras (glades)
//   TRAILS          trilhas de terra { id, w, pts: [[x, z], ...] } (desenho: trails.js; a grama some nelas)
//   PLACES          lugares que contam como descoberta: { id, name, text, x, z, r, y?: [de, até], xp }
//   CHESTS          baús: { id, x, z, y?, giro, tier 1..3 }          CHEST_TIERS o que cada tipo dá
//   TRIALS          corridas: { id, name, pts: [[x, z, altura]], ouro, prata (s), xp, agi, money }
//   wildAvoid()     círculos onde pedras e árvores soltas não nascem
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2, vigia = MOUNTS[0], corcova = MOUNTS[1];

export const FOREST = {
  id: 'mata', name: 'Mata Sussurrante', x: -325, z: 50, count: 860, gap: 6.2, seed: 5150,
  // pedaços da mata (elipses). pine: quanto dali é pinheiro (0..1)
  parts: [{ x: -334, z: 46, rx: 132, rz: 114, pine: 0.12 }, { x: -318, z: 228, rx: 130, rz: 112, pine: 0.45 }, { x: -262, z: -92, rx: 66, rz: 46, pine: 0.85 }, { x: -430, z: 300, rx: 46, rz: 56, pine: 0.9 }],
  glades: [
    { id: 'guarda', x: -236, z: 66, r: 11 }, { id: 'roda', x: -300, z: 6, r: 11 }, { id: 'guardiao', x: -374, z: 82, r: 17 },
    { id: 'teias', x: -356, z: -30, r: 12 }, { id: 'nascente', x: -302, z: 116, r: 11 },
    { id: 'anciao', x: -322, z: 236, r: 17 }, { id: 'ruinas', x: -396, z: 192, r: 15 }, { id: 'serraria', x: -246, z: 262, r: 15 },
  ],
};
export const inPart = (p, x, z, k = 1) => ((x - p.x) / (p.rx * k)) ** 2 + ((z - p.z) / (p.rz * k)) ** 2 < 1;
export const inForest = (x, z, k = 1) => FOREST.parts.some((p) => inPart(p, x, z, k));

// curva suave passando pelos pontos (Catmull-Rom), um ponto a cada ~`step` metros
export function curva(pts, step = 3) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)], n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; out.push([0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3))); }
  }
  out.push([...pts.at(-1)]); return out;
}
// subida do Pico do Vigia: vai e volta pelo lado de trás, longe das cavernas
const P = (a, r) => [vigia.x + Math.cos(a * TAU / 360) * r, vigia.z - Math.sin(a * TAU / 360) * r];
const subida = [P(-14, 172), P(4, 158), P(30, 145), P(60, 133), P(90, 122), P(118, 111), P(140, 101), P(149, 90), P(138, 79), P(115, 71), P(90, 63), P(62, 56), P(42, 49), P(36, 41), P(52, 33), P(78, 25), P(90, 14), P(90, 8.4)];
export const TRAILS = [
  { id: 'vigia', w: 3, pts: curva([[-47, 58], [-78, 24], [-112, -14], [-134, -58], [-160, -116], [-196, -172], [-205, -200], [-190, -240], [-168, -270], ...subida]) },
  { id: 'gruta', w: 3, pts: curva([[-198, -180], [-212, -190], [-227, -204]]) },
  { id: 'mata', w: 2.8, pts: curva([[-60, 62], [-90, 66], [-124, 78], [-170, 74], [-206, 66], [-236, 62], [-262, 48], [-290, 58], [-326, 66], [-360, 78]]) },
  { id: 'mata2', w: 2.2, pts: curva([[-262, 48], [-280, 28], [-300, 10], [-326, -10], [-350, -26]]) },
  { id: 'mata3', w: 2.2, pts: curva([[-290, 58], [-300, 84], [-302, 110]]) },
  { id: 'mata4', w: 2.4, pts: curva([[-302, 110], [-314, 140], [-306, 178], [-318, 212], [-322, 230]]) },
  { id: 'mata5', w: 2.2, pts: curva([[-318, 212], [-346, 204], [-372, 198], [-390, 194]]) },
  { id: 'mata6', w: 2.6, pts: curva([[-322, 230], [-296, 246], [-268, 252], [-246, 262], [-230, 292], [-226, 326], [-216, 352], [-196, 372]]) }, // sai na rua do Jardim Áureo
  { id: 'presa', w: 2.6, pts: curva([[-350, -26], [-344, -44], [-348, -54], [-357, -72], [-366, -87], [-373, -92], [-384, -90.5], [-392, -91], [-394, -96], [-390, -102], [-388, -105.5]], 2) }, // sobe até a escadaria da Fortaleza (tools/natureza.mjs)
  { id: 'mina', w: 3, pts: curva([[62, 8], [92, -26], [140, -74], [196, -124], [236, -168], [258, -194]]) },
];
const trail = (id) => TRAILS.find((t) => t.id === id).pts;

const cris = CAVES[0], mina = CAVES[1], covil = CAVES[2], room = (c, i) => ({ x: c.nodes[i][0], z: c.nodes[i][1] });
export const PLACES = [
  { id: 'vila', name: 'Vilarejo', text: 'Onde tudo começa', x: 0, z: 78, r: 34, xp: 40 },
  { id: 'campo', name: 'Campo de Treinamento', text: 'Terra batida e suor', x: 46, z: 34, r: 18, xp: 60 },
  { id: 'centro', name: 'Centro da Cidade', text: 'Prédios, comércio e movimento', x: 10, z: 400, r: 34, xp: 120 },
  { id: 'torre', name: 'Centro de Treino', text: 'Paredes brancas embaixo da Torre Áurea', x: -30, z: 451, r: 32, y: [-9, -2], xp: 200 },
  { id: 'jardim', name: 'Jardim Áureo', text: 'O bairro dos casarões', x: -240, z: 474, r: 46, xp: 160 },
  { id: 'baixada', name: 'Baixada', text: 'Onde a cidade não olha', x: 246, z: 528, r: 46, xp: 160 },
  { id: 'mata', name: 'Mata Sussurrante', text: 'As árvores mais velhas da região', x: -270, z: 48, r: 30, xp: 180 },
  { id: 'roda', name: 'Roda de Cogumelos', text: 'Ninguém plantou esse círculo', x: -300, z: 6, r: 12, xp: 220 },
  { id: 'guardiao', name: 'Clareira do Guardião', text: 'A pedra aqui respira', x: -374, z: 82, r: 18, xp: 260 },
  { id: 'nascente', name: 'Nascente Velha', text: 'Água limpa e silêncio', x: -302, z: 116, r: 12, xp: 220 },
  { id: 'teias', name: 'Ninho das Teias', text: 'Pise sem fazer barulho', x: -356, z: -30, r: 13, xp: 260 },
  { id: 'cristais', name: 'Gruta dos Cristais', text: 'A montanha brilha por dentro', ...room(cris, 2), r: 15, xp: 320 },
  { id: 'lago', name: 'Lago Subterrâneo', text: 'O cristal mais velho da montanha', ...room(cris, 6), r: 16, xp: 420 },
  { id: 'fortaleza', name: 'Fortaleza do Manto', text: 'Da varanda dá para ver o sol se pôr na mata', ...room(covil, 0), r: 13, y: [30, 999], xp: 560 },
  { id: 'manto', name: 'Salão do Manto Cinzento', text: 'Alguém já esperava por você', ...room(covil, 2), r: 15, xp: 700 },
  { id: 'anciao', name: 'Carvalho Ancião', text: 'Já era velho quando a vila nasceu', x: -322, z: 236, r: 17, xp: 280 },
  { id: 'ruinas', name: 'Torre Caída', text: 'Alguém vigiava a montanha daqui', x: -396, z: 192, r: 15, xp: 280 },
  { id: 'serraria', name: 'Serraria Abandonada', text: 'Os machados ficaram, as pessoas não', x: -246, z: 262, r: 15, xp: 240 },
  { id: 'mina', name: 'Mina da Corcova', text: 'Os lampiões ainda estão acesos', ...room(mina, 2), r: 13, xp: 320 },
  { id: 'vigia', name: 'Pico do Vigia', text: 'Dá para ver o mundo inteiro daqui', x: vigia.x, z: vigia.z, r: 16, xp: 500 },
  { id: 'corcova', name: 'Corcova de Ferro', text: 'O vento canta na pedra', x: corcova.x, z: corcova.z, r: 14, y: [corcova.h * 0.7, 999], xp: 360 },
];

export const CHEST_TIERS = {
  1: { name: 'Baú de madeira', xp: 150, money: 60, color: '#8a5a30', metal: '#8f8f96' },
  2: { name: 'Baú reforçado', xp: 350, money: 160, color: '#5a3a24', metal: '#d0a040' },
  3: { name: 'Baú antigo', xp: 800, money: 420, color: '#3c3648', metal: '#b79cff' },
};
export const CHESTS = [
  { id: 'mata1', x: -303.5, z: 1.5, giro: 30, tier: 1 }, { id: 'nascente', x: -307, z: 121, giro: 140, tier: 1 }, { id: 'teias', x: -362, z: -36, giro: 45, tier: 2 }, { id: 'guardiao', x: -386, z: 87, giro: 100, tier: 3 },
  { id: 'cristais', x: cris.nodes[2][0] - 8, z: cris.nodes[2][1] + 5, giro: 120, tier: 2 }, { id: 'lago', x: cris.nodes[6][0] + 9, z: cris.nodes[6][1] - 8, giro: -50, tier: 2 }, { id: 'manto', x: covil.nodes[5][0] - 5.4, z: covil.nodes[5][1] - 1.6, giro: 70, tier: 3 },
  { id: 'ruinas', x: -403, z: 199, giro: 130, tier: 2 }, { id: 'serraria', x: -238, z: 272, giro: 200, tier: 1 },
  { id: 'mina1', x: mina.nodes[3][0] + 3, z: mina.nodes[3][1] + 2, giro: -130, tier: 2 }, { id: 'mina2', x: mina.nodes[4][0] + 6, z: mina.nodes[4][1] - 6, giro: -40, tier: 3 },
  { id: 'vigia', x: vigia.x - 8.4, z: vigia.z + 3, giro: 120, tier: 2 }, { id: 'baixada', x: 312, z: 571, giro: 200, tier: 1 }, { id: 'jardim', x: -323.5, z: 384, giro: 45, tier: 1 }, { id: 'campo', x: 128, z: -4, giro: 10, tier: 1 },
];

// anéis de corrida ao longo de uma trilha (um a cada n pontos)
const aneis = (pts, de, ate, n) => { const L = pts.slice(de, ate), out = []; for (let i = 0; i < L.length; i += n) out.push([+L[i][0].toFixed(1), +L[i][1].toFixed(1), 1.6]); return out; };
const near = (pts, x, z) => pts.reduce((b, p, i) => (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(pts[b][0] - x, pts[b][1] - z) ? i : b), 0);
const tv = trail('vigia'), tm = trail('mata');
export const TRIALS = [
  { id: 'mata', name: 'Corrida da Mata', pts: aneis(tm, near(tm, -206, 66), tm.length, 6), ouro: 30, prata: 45, xp: 260, agi: 12, money: 60 },
  { id: 'vigia', name: 'Subida do Vigia', pts: aneis(tv, near(tv, ...subida[0]), tv.length, 11), ouro: 75, prata: 110, xp: 600, agi: 26, money: 140 },
  { id: 'jardim', name: 'Volta do Jardim', pts: [[-172, 470], [-205, 470], [-231, 460.5], [-262, 470], [-290, 452], [-290, 410], [-290, 452], [-286, 478], [-245.6, 491], [-205, 478], [-172, 478]].map(([x, z]) => [x, z, 1.6]), ouro: 40, prata: 58, xp: 300, agi: 14, money: 90 },
  { id: 'estrada', name: 'Tiro da Estrada', pts: [130, 158, 186, 214, 242, 270, 298, 322].map((z, i) => [-5 + (i % 2 ? 2.5 : -2.5), z, 1.6]), ouro: 22, prata: 32, xp: 220, agi: 10, money: 50 },
];

export function wildAvoid() {
  const out = []; for (const t of TRAILS) t.pts.forEach(([x, z], i) => { if (i % 2 === 0) out.push({ x, z, r: t.w * 0.5 + 0.8 }); });
  for (const c of CHESTS) out.push({ x: c.x, z: c.z, r: 1.5 }); for (const g of FOREST.glades) out.push({ x: g.x, z: g.z, r: g.r });
  for (const m of MOUNTS) out.push({ x: m.x, z: m.z, r: m.top + 4 }); return out;
}
