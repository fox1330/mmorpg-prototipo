// ---------------------------------------------------------------------------
// Poses do Kheigar: uma pose é um vetor de números (canais). Tudo no espaço do corpo: x+ = lado do armR,
// y = altura a partir do chão, z+ = frente. Em metros do modelo (antes do tamanho dele).
//   hip  quadril [x, y (0 = em pé), z]      pel / chest / head  giros [x, y, z] (rad; x+ inclina para frente,
//   y+ gira o ombro R para trás, z+ deita para o lado L); chest e head somam ao de baixo
//   hL hR  onde a mão fica       eL eR  para onde o cotovelo aponta      rL rR  giro do antebraço
//   fL fR  onde o pé pisa [x, altura do pé, z]     tL tR  [ponta do pé para baixo+, virado para fora+]
//   jaw  boca aberta (0..1)   gL gR  1 = a mão fica presa ao chão (não segue o peito)
//   plant 1 = pés presos no mundo (dão passos), 0 = pés seguem a pose (no ar)   look  quanto encara o alvo
//   aim  para onde a lâmina aponta [x, y, z] no espaço do corpo (o rig gira a mão)   grip  giro antigo da arma   sL sR  ombro sobe
// Clip: { dur?, canal: [[u, ...valores], ...] } cada canal com os seus próprios tempos: é assim que o quadril
// começa o golpe, o peito vem atrás e a mão chega por último (sem todo mundo parar junto em cada quadro-chave).
// ---------------------------------------------------------------------------
export const CH = { hip: [0, 3], pel: [3, 3], chest: [6, 3], head: [9, 3], hL: [12, 3], hR: [15, 3], eL: [18, 3], eR: [21, 3],
  fL: [24, 3], fR: [27, 3], tL: [30, 2], tR: [32, 2], rL: [34, 1], rR: [35, 1], jaw: [36, 1], gL: [37, 1], gR: [38, 1],
  plant: [39, 1], look: [40, 1], grip: [41, 3], sL: [44, 1], sR: [45, 1], aim: [46, 3] };
export const N = 49;
export const make = () => new Float64Array(N);

// guarda: baixo, corcunda, garras abertas na frente, um pé atrás
export const GUARD = {
  hip: [0, -0.17, -0.02], pel: [0.2, 0.22, 0], chest: [0.36, 0.1, 0], head: [-0.2, -0.2, 0],
  hL: [-0.38, 1.0, 0.44], hR: [0.44, 0.9, 0.28], eL: [-0.9, -0.35, -0.5], eR: [0.9, -0.35, -0.6],
  fL: [-0.2, 0, 0.27], fR: [0.24, 0, -0.24], tL: [0, 0.2], tR: [0, 0.6], rL: [0.5], rR: [0.5], jaw: [0.05], gL: [0], gR: [0],
  plant: [1], look: [1], grip: [0.35, 0, 0], sL: [0], sR: [0], aim: [0.55, -0.3, -0.78],
};
// guarda com a espada: lâmina atrás e para baixo, ombro esquerdo na frente
export const GUARD_SWORD = { ...GUARD,
  hip: [0.02, -0.15, -0.04], pel: [0.16, 0.42, 0], chest: [0.26, 0.28, 0], head: [-0.15, -0.55, 0],
  hL: [-0.34, 1.02, 0.42], hR: [0.5, 0.78, -0.12], eR: [0.8, 0.2, -0.8], rR: [0.2], grip: [0.9, 0.2, 0],
  fL: [-0.2, 0, 0.3], fR: [0.26, 0, -0.3], tR: [0, 0.8],
};

export function put(P, pose) { for (const k in pose) { const c = CH[k], v = pose[k]; if (c) for (let i = 0; i < c[1]; i++) P[c[0] + i] = v[i]; } return P; }

// curva entre as chaves: cúbica monótona (passa pelas chaves com velocidade contínua, sem passar do ponto)
const slope = (a, b, c, ta, tb, tc) => { const p = (b - a) / (tb - ta), q = (c - b) / (tc - tb); return p * q <= 0 ? 0 : 2 / (1 / p + 1 / q); };
function curve(keys, i, u) { // i: índice do valor na chave (1..)
  const n = keys.length;
  if (u <= keys[0][0]) return keys[0][i];
  if (u >= keys[n - 1][0]) return keys[n - 1][i];
  let k = 0; while (u > keys[k + 1][0]) k++;
  const A = keys[k], B = keys[k + 1], h = B[0] - A[0], s = (u - A[0]) / h;
  const m1 = k > 0 ? slope(keys[k - 1][i], A[i], B[i], keys[k - 1][0], A[0], B[0]) * h : 0;
  const m2 = k < n - 2 ? slope(A[i], B[i], keys[k + 2][i], A[0], B[0], keys[k + 2][0]) * h : 0;
  const s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * A[i] + (s3 - 2 * s2 + s) * m1 + (3 * s2 - 2 * s3) * B[i] + (s3 - s2) * m2;
}
// escreve em P os canais do clip no tempo u (o que o clip não tem fica como está)
export function sample(P, clip, u) {
  for (const k in clip) { const c = CH[k]; if (c) for (let i = 0; i < c[1]; i++) P[c[0] + i] = curve(clip[k], i + 1, u); }
  return P;
}

// espelha um clip (o golpe com a outra mão)
const FLIP = { hip: [-1, 1, 1], pel: [1, -1, -1], chest: [1, -1, -1], head: [1, -1, -1], hL: [-1, 1, 1], hR: [-1, 1, 1], eL: [-1, 1, 1], eR: [-1, 1, 1],
  fL: [-1, 1, 1], fR: [-1, 1, 1], tL: [1, 1], tR: [1, 1], rL: [1], rR: [1], jaw: [1], gL: [1], gR: [1], plant: [1], look: [1], sL: [1], sR: [1], aim: [-1, 1, 1] };
const SWAP = { hL: 'hR', hR: 'hL', eL: 'eR', eR: 'eL', fL: 'fR', fR: 'fL', tL: 'tR', tR: 'tL', rL: 'rR', rR: 'rL', gL: 'gR', gR: 'gL', sL: 'sR', sR: 'sL' };
export function mirror(clip) {
  const o = {};
  for (const k in clip) { const f = FLIP[k]; if (!f) continue; o[SWAP[k] || k] = clip[k].map(([u, ...v]) => [u, ...v.map((x, i) => x * f[i])]); }
  return o;
}
