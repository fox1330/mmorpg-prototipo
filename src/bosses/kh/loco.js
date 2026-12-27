import { make, put, GUARD, GUARD_SWORD } from './pose.js';

// ---------------------------------------------------------------------------
// Como o Kheigar anda: espreita (baixo e pesado), corre em duas pernas (inclinado, braços bombando) e, em
// velocidade, cai nas quatro patas e galopa (a coluna abre e fecha). A passada é medida pela velocidade
// (quem planta os pés no chão é o rig.js): o pé nunca escorrega.
//   loco(P, st, v, dt, { rage, sword, tune })   escreve a pose em P; st guarda fase e pesos
//     v = { x, z, speed, accel, turn } no espaço do corpo (m do modelo por segundo)
// st.feet = o que o rig usa para dar os passos: { f, duty, off: [L, R], hands, handOff, lift, width, cz, dir }
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2, cos = Math.cos, sin = Math.sin;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sst = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (A, B, w) => { if (w > 0) for (let i = 0; i < A.length; i++) A[i] += (B[i] - A[i]) * w; };
const W = make(), R = make(), Q = make();

export const locoState = () => ({ t: Math.random() * 20, ph: 0, move: 0, run: 0, quad: 0, fastT: 0, feet: { cycle: false } });

export function loco(P, st, v, dt, { rage = false, sword = false, tune, grounded = true } = {}) {
  const T = tune, sp = v.speed, fwd = sp > 0.1 ? v.z / sp : 1, G = sword ? GUARD_SWORD : GUARD;
  st.t += dt;
  const ease = (k, want, rate) => { st[k] += (want - st[k]) * (1 - Math.exp(-rate * dt)); };
  // quatro patas: só em corrida reta e rápida, com folga para entrar e sair
  const fast = T.gallop && grounded && fwd > 0.85 && sp > (st.quadOn ? T.gallopAt * 0.72 : T.gallopAt);
  st.fastT = fast ? st.fastT + dt : 0;
  st.quadOn = st.quadOn ? fast : st.fastT > 0.1;
  ease('move', clamp((sp - 0.25) / 0.7, 0, 1), 9); ease('run', sst(sp, 2.6, 4.4), 7); ease('quad', st.quadOn ? 1 : 0, st.quadOn ? 7 : 10);
  const q = st.quad, r = st.run, m = st.move, br = rage ? 1.7 : 1;

  // ---------- passada: tempo no chão e passos por segundo saem da velocidade ----------
  const duty = (0.62 - 0.32 * sst(sp, 0.8, 4)) * (1 - q) + 0.25 * q;
  const reach = (0.74 + 0.06 * r) * (1 - q) + 0.84 * q;                    // quanto o corpo anda com o pé no chão
  const f = Math.max((0.55 + 0.2 * sp) * (1 - q) + 1.9 * q, (sp * duty) / reach);
  st.ph = (st.ph + f * dt) % 1;
  const a = st.ph * TAU, F = st.feet;
  F.cycle = sp > 0.45; F.f = f; F.duty = duty; F.ph = st.ph;
  F.off = q > 0.5 ? [0, 0.9] : [0, 0.5]; F.hands = q > 0.45; F.handOff = [0.52, 0.42];
  F.handR = !sword; F.lift = 0.13 + 0.17 * r - 0.1 * q; F.hduty = 0.2; F.pitch = 0.5 + 0.5 * r - 0.25 * q;
  const wide = 0.2 - 0.07 * r;
  const cz = q > 0.5 ? -0.6 : 0.03 * (1 - r) - 0.06 * r; F.L = [-wide - 0.12 * q, cz]; F.R = [wide + 0.12 * q, cz];
  F.HL = [-0.2, 0.32]; F.HR = [0.2, 0.32]; F.hlift = 0.26; F.out = 0.25 * (1 - r);

  // ---------- parado: respira pesado, troca o peso, ombros e garras vivos ----------
  const t = st.t, b = sin(t * 2.1 * br), b2 = sin(t * 2.1 * br - 0.6), sway = sin(t * 0.83), sw2 = sin(t * 0.83 - 0.7), roll = sin(t * 1.27);
  put(P, G);
  P[0] += sway * 0.035; P[1] += b * 0.008 - 0.012 * Math.abs(sway); P[2] += roll * 0.012;
  P[3] += b * 0.015; P[4] += sway * 0.05; P[5] += -sway * 0.035;
  P[6] += -b * 0.045 * br; P[7] += sw2 * 0.09; P[8] += sway * 0.04;
  P[13] += b2 * 0.03 + sin(t * 1.9) * 0.02; P[14] += sin(t * 1.4) * 0.03; P[12] += sin(t * 1.1) * 0.02;
  P[16] += b2 * 0.03 + sin(t * 1.7 + 2) * 0.02; P[17] += sin(t * 1.5 + 1) * 0.03; P[15] += sin(t * 1.2 + 1) * 0.02;
  P[34] += sin(t * 1.3) * 0.2; P[35] += sin(t * 1.15 + 2) * 0.2;
  P[36] = 0.05 + Math.max(0, b) * (rage ? 0.16 : 0.05); P[44] = P[45] = b * 0.012;
  if (m < 0.01 && q < 0.01) return P;

  // ---------- espreitar / andar: joelhos dobrados, quadril rola por cima do pé que pisa, ombros contra ----------
  const mid = a - Math.PI * duty, amp = 0.5 + 0.5 * clamp(sp / 2.6, 0, 1), side = v.x / Math.max(1, sp);
  put(W, G);
  W[0] = -0.045 * cos(mid); W[1] = -0.2 + 0.115 * sst(sp, 1.2, 2.6) - 0.04 * cos(2 * mid) * amp; W[2] = 0.02 * fwd;
  W[3] = 0.3 + 0.06 * fwd; W[4] = 0.16 * cos(a) * amp * fwd + G.pel[1] * 0.4; W[5] = 0.05 * cos(mid) - side * 0.06;
  W[6] = 0.38 + 0.03 * cos(2 * mid - 0.6); W[7] = -0.3 * cos(a - 0.35) * amp * fwd + G.chest[1] * 0.4; W[8] = -0.07 * cos(mid - 0.3) - side * 0.05;
  const sR = cos(a - 0.25) * amp * fwd, sL = -sR;
  if (!sword) {
    W[12] = -0.4 - 0.03 * sL; W[13] = 0.74 + 0.1 * Math.max(0, sL) + 0.02 * cos(2 * mid); W[14] = 0.24 + 0.27 * sL;
    W[15] = 0.4 + 0.03 * sR; W[16] = 0.74 + 0.1 * Math.max(0, sR) + 0.02 * cos(2 * mid); W[17] = 0.24 + 0.27 * sR;
  } else { W[14] += 0.08 * sL; W[17] += 0.05 * sR; W[16] += 0.02 * cos(2 * mid); }
  W[36] = 0.1 + (rage ? 0.12 : 0);
  mix(P, W, m);

  // ---------- correr em duas pernas: tronco lançado para frente, voo entre os passos, braços bombando ----------
  if (r > 0.01 && q < 0.99) {
    put(R, G);
    const bob = cos(2 * mid);
    R[0] = -0.02 * cos(mid); R[1] = -0.075 - 0.045 * bob; R[2] = -0.02;
    R[3] = 0.44 + 0.1 * cos(2 * mid - 0.8); R[4] = 0.26 * cos(a); R[5] = 0.06 * cos(mid);
    R[6] = 0.3 - 0.05 * cos(2 * mid - 1.2); R[7] = -0.5 * cos(a - 0.25); R[8] = -0.12 * cos(mid - 0.3);
    const cR = cos(a - 0.15), dR = sin(a - 0.15);
    for (const [i, c, d, s] of [[12, -cR, -dR, -1], [15, cR, dR, 1]]) {
      R[i] = s * (0.36 - 0.1 * c); R[i + 1] = 0.9 + 0.24 * c + 0.05 * d + 0.03 * bob; R[i + 2] = 0.16 + 0.54 * c;
      R[i + 6] = s * 0.55; R[i + 7] = -0.35 - 0.25 * c; R[i + 8] = -0.9;
    }
    if (sword) { R[15] = 0.52; R[16] = 0.72; R[17] = -0.3 + 0.05 * cR; R[46] = 0.35; R[47] = -0.32; R[48] = -0.87; } // lâmina arrastada atrás
    R[34] = 0.3 + 0.5 * Math.max(0, -cR); R[35] = 0.3 + 0.5 * Math.max(0, cR); R[36] = 0.22 + (rage ? 0.15 : 0);
    mix(P, R, r * m);
  }

  // ---------- galope: patas de trás empurram, coluna estica, mãos agarram o chão, coluna fecha ----------
  if (q > 0.01) {
    put(Q, GUARD);
    const e = cos(a - TAU * 0.4), low = cos(a - TAU * 0.14);
    Q[0] = 0; Q[1] = -0.42 - 0.07 * low; Q[2] = -0.36 + 0.05 * e;
    Q[3] = 1.42 + 0.17 * e; Q[4] = 0.05 * sin(a); Q[5] = 0.05 * cos(a);
    Q[6] = 0.2 - 0.36 * cos(a - TAU * 0.43); Q[7] = 0.07 * sin(a + 0.8); Q[8] = 0.05 * sin(a);
    Q[9] = -1.2; Q[10] = 0; Q[11] = 0;
    // mãos: o rig planta no chão; aqui só o caminho de reserva
    Q[12] = -0.17; Q[13] = 0.13; Q[14] = 0.3; Q[15] = 0.17; Q[16] = 0.13; Q[17] = 0.3;
    Q[18] = -0.45; Q[19] = 0.1; Q[20] = -1; Q[21] = 0.45; Q[22] = 0.1; Q[23] = -1;
    Q[34] = Q[35] = 0.1; Q[36] = 0.28 + 0.12 * e; Q[37] = Q[38] = 1;
    // com a espada: três apoios, a lâmina vai deitada para trás
    if (sword) { Q[15] = 0.46; Q[16] = 0.52 + 0.05 * e; Q[17] = 0.05; Q[21] = 0.8; Q[22] = 0.6; Q[23] = -0.6; Q[38] = 0; Q[46] = 0.3; Q[47] = 0.06; Q[48] = -0.95; }
    mix(P, Q, q);
  }
  return P;
}

// no ar (pulo, queda): subindo estica o corpo; caindo abre as garras e junta as pernas para pousar
const UP = { hip: [0, 0, 0], pel: [0.35, 0, 0], chest: [-0.15, 0, 0], head: [-0.3, 0, 0], hL: [-0.55, 0.9, -0.25], hR: [0.55, 0.9, -0.25], eL: [-0.6, 0, -1], eR: [0.6, 0, -1],
  fL: [-0.16, 0.12, -0.5], fR: [0.18, 0.3, 0.05], tL: [1.1, 0.1], tR: [0.7, 0.1], plant: [0], look: [1], jaw: [0.3], gL: [0], gR: [0], rL: [0.3], rR: [0.3], sL: [0], sR: [0], grip: [0.6, 0, 0] };
const DOWN = { ...UP, pel: [0.5, 0, 0], chest: [0.1, 0, 0], hL: [-0.52, 1.72, 0.22], hR: [0.52, 1.72, 0.22], eL: [-1, 0, -0.3], eR: [1, 0, -0.3],
  fL: [-0.2, 0.26, 0.2], fR: [0.22, 0.18, -0.12], tL: [0.35, 0.2], tR: [0.5, 0.2], jaw: [0.75] };
export function airPose(P, vy, t, flat = 0) {
  put(P, UP); put(W, DOWN);
  const k = 1 - sst(vy, -4, 3.5), fl = sin(t * 9) * 0.03;
  mix(P, W, k);
  P[13] += fl; P[16] -= fl; P[26] += fl; P[29] -= fl; P[3] += flat;
  return P;
}
export { mix, sst, clamp };
