// ---------------------------------------------------------------------------
// Clips procedurais TEMPORÁRIOS do boneco de cápsulas (serão trocados pelas animações do
// modelo 3D). Cada clip: { keys: [[u, pose], ...] } com u de 0 a 1 (fração da duração).
// A duração real vem do golpe (moves), então o mesmo clip serve rápido ou lento.
//
// Convenções do boneco (rotação em radianos):
//   braço .x negativo = levanta para frente (-1.57 reto à frente, -3 para cima)
//   braço .z: armR positivo / armL negativo = abre para o lado; o contrário cruza o corpo
//   braço .y = gira em volta do próprio eixo (vira a lâmina da arma)
//   tronco .x positivo = inclina para frente; .y negativo = ombro do armR vai à frente
//   perna .x negativo = perna para frente;  lift = sobe/desce o tronco (m)
//   grip = giro da mão direita (onde a arma fica): [0,0,0] = lâmina para frente da mão
// Nomes dos clips = nomes que o modelo 3D deve ter quando for trocado.
// ---------------------------------------------------------------------------

//   elbowL/elbowR, kneeL/kneeR = quanto o cotovelo/joelho dobra (0 = esticado, ~2 = fechado)
//   head = giro da cabeça; lift negativo agacha (os joelhos dobram sozinhos para os pés ficarem no chão)
// As chaves são ligadas por curvas suaves (animator.js): a pose passa por elas sem parar.

// poses de guarda (o início/fim dos golpes volta para elas): punhos na altura do queixo, cotovelos
// fechados, base com joelhos soltos
const G = { armL: [-0.85, 0, 0.3], armR: [-0.7, 0, -0.32], elbowL: 2.05, elbowR: 2.2, torso: [0.1, 0.22, 0], head: [0.04, -0.18, 0],
  legL: [-0.32, 0, -0.04], legR: [0.28, 0, 0.04], kneeL: 0.04, kneeR: 0.04, lift: -0.07 };
const S = { armR: [-0.75, 0.2, 0.2], armL: [-0.35, 0, -0.15], elbowR: 0.7, elbowL: 0.5, torso: [0.05, 0.1, 0], grip: [0.35, 0, 0],
  legL: [-0.25, 0, 0], legR: [0.2, 0, 0], kneeL: 0.18, kneeR: 0.22, lift: -0.04 };
const k = (u, pose) => [u, pose];
// braço sobrescrito sem cotovelo: esticado se vai para frente (soco), meio dobrado se vai para cima
const bend = (arm, keep) => (arm[0] < -2.25 ? 0.45 : arm[0] < -1.2 ? 0.06 : keep);
const g = (over = {}) => {
  const p = { ...G, ...over };
  if (over.armL && over.elbowL == null) p.elbowL = bend(over.armL, G.elbowL);
  if (over.armR && over.elbowR == null) p.elbowR = bend(over.armR, G.elbowR);
  return p;
};
const s = (over = {}) => {
  const p = { ...S, ...over };
  if (over.armR && over.elbowR == null) p.elbowR = 0.2;
  if (over.armL && over.elbowL == null) p.elbowL = 0.35;
  return p;
};

export const CLIPS = {
  // ---------- posturas contínuas ----------
  'stance.fists': { keys: [k(0, G)] },
  'stance.sword': { keys: [k(0, S)] },

  // ---------- punhos ----------
  jab: { keys: [
    k(0, g()),
    k(0.12, g({ armL: [-0.95, 0, 0.35], elbowL: 2.25, torso: [0.12, 0.12, 0] })),
    k(0.3, g({ armL: [-1.66, 0, 0.05], torso: [0.16, 0.5, 0], legL: [-0.42, 0, -0.04], lift: -0.08 })),
    k(0.55, g({ armL: [-1.6, 0, 0.05], torso: [0.14, 0.42, 0], legL: [-0.4, 0, -0.04], lift: -0.07 })),
    k(1, g()),
  ] },
  cross: { keys: [
    k(0, g()),
    k(0.15, g({ armR: [-0.55, 0, -0.2], elbowR: 2.3, torso: [0.08, 0.4, 0], lift: -0.07 })),
    k(0.35, g({ armR: [-1.66, 0, -0.05], armL: [-1.0, 0, 0.45], elbowL: 2.2, torso: [0.2, -0.7, 0], legR: [0.5, 0.3, 0], kneeR: 0.5, legL: [-0.4, 0, 0], lift: -0.1 })),
    k(0.6, g({ armR: [-1.6, 0, -0.05], armL: [-1.0, 0, 0.45], elbowL: 2.2, torso: [0.17, -0.62, 0], legR: [0.45, 0.3, 0], kneeR: 0.45, lift: -0.09 })),
    k(1, g()),
  ] },
  hook: { keys: [
    k(0, g()),
    k(0.22, g({ armL: [-1.3, 0, -0.9], elbowL: 1.4, torso: [0.12, -0.4, 0], lift: -0.1 })),
    k(0.45, g({ armL: [-1.5, 0, 0.6], elbowL: 1.5, torso: [0.15, 0.8, 0.05], legL: [-0.35, -0.3, 0], lift: -0.1 })),
    k(0.62, g({ armL: [-1.45, 0, 0.8], elbowL: 1.55, torso: [0.12, 0.85, 0.05], lift: -0.08 })),
    k(1, g()),
  ] },
  uppercut: { keys: [
    k(0, g()),
    k(0.25, g({ armR: [-0.2, 0, 0.25], elbowR: 1.9, torso: [0.42, -0.25, 0], legL: [-0.5, 0, 0], legR: [0.4, 0, 0], lift: -0.22 })),
    k(0.5, g({ armR: [-2.7, 0, 0.1], elbowR: 0.9, torso: [-0.22, -0.5, 0], legL: [-0.1, 0, 0], head: [-0.25, 0, 0], lift: 0.0 })),
    k(0.7, g({ armR: [-2.75, 0, 0.1], elbowR: 0.7, torso: [-0.15, -0.4, 0], head: [-0.15, 0, 0], lift: -0.02 })),
    k(1, g()),
  ] },
  // carregando o soco ascendente: agachado, punho direito embaixo
  launchCharge: { keys: [
    k(0, g({ armR: [0.35, 0, 0.35], armL: [-1.7, 0, 0.5], torso: [0.55, 0.45, 0], legL: [-0.8, 0, 0], legR: [0.55, 0, 0], lift: -0.28 })),
    k(1, g({ armR: [0.35, 0, 0.35], armL: [-1.7, 0, 0.5], torso: [0.55, 0.45, 0], legL: [-0.8, 0, 0], legR: [0.55, 0, 0], lift: -0.28 })),
  ] },
  // soco ascendente: explode do agachado com o punho para o céu
  launcher: { keys: [
    k(0, g({ armR: [0.35, 0, 0.35], armL: [-1.7, 0, 0.5], torso: [0.55, 0.45, 0], legL: [-0.8, 0, 0], legR: [0.55, 0, 0], lift: -0.28 })),
    k(0.28, g({ armR: [-3.0, 0, 0.05], armL: [-0.4, 0, -0.2], torso: [-0.3, -0.6, 0], legL: [-0.9, 0, 0], legR: [0.25, 0, 0], lift: 0.12 })),
    k(0.65, g({ armR: [-2.95, 0, 0.05], armL: [-0.4, 0, -0.2], torso: [-0.25, -0.55, 0], legL: [-0.7, 0, 0], legR: [0.2, 0, 0], lift: 0.1 })),
    k(1, g()),
  ] },
  // lançado para o alto: corpo arqueado, braços e pernas soltos
  launched: { keys: [
    k(0, { torso: [-0.3, 0, 0], fall: 0.2 }),
    k(0.1, { torso: [-0.75, 0, 0.1], armL: [-0.9, 0, -1.2], armR: [-0.7, 0, 1.2], legL: [0.5, 0, -0.15], legR: [0.2, 0, 0.15], fall: 0.6 }),
    k(0.75, { torso: [-0.5, 0, -0.1], armL: [-1.6, 0, -0.9], armR: [-1.4, 0, 1.0], legL: [0.1, 0, -0.1], legR: [0.5, 0, 0.1], fall: 0.9 }),
    k(1, { torso: [0, 0, 0] }),
  ] },
  // chute voador: perna direita esticada, a outra dobrada, corpo para trás
  flyKick: { keys: [
    k(0, { legR: [-0.8, 0, 0], legL: [-0.9, 0, 0], torso: [0.2, 0.4, 0], armL: [-1.2, 0, -0.5], armR: [-0.6, 0, 0.6] }),
    k(0.25, { legR: [-1.75, 0, 0.05], kneeR: 0.05, legL: [0.4, 0, 0], kneeL: 1.9, torso: [-0.6, -0.35, 0], armL: [-1.5, 0, -0.7], elbowL: 0.6, armR: [0.5, 0, 0.8], elbowR: 0.4 }),
    k(0.75, { legR: [-1.7, 0, 0.05], kneeR: 0.1, legL: [0.35, 0, 0], kneeL: 1.8, torso: [-0.55, -0.35, 0], armL: [-1.5, 0, -0.7], elbowL: 0.6, armR: [0.5, 0, 0.8], elbowR: 0.4 }),
    k(1, { legR: [-0.4, 0, 0], legL: [0.2, 0, 0], torso: [0, 0, 0], armL: [-0.6, 0, -0.3], armR: [-0.6, 0, 0.3] }),
  ] },
  heavyPunch: { keys: [
    k(0, g()),
    k(0.42, g({ armR: [0.6, 0, 0.45], elbowR: 2.2, armL: [-1.3, 0, 0.3], elbowL: 1.2, torso: [-0.05, 0.85, 0], legR: [0.5, 0, 0], kneeR: 0.5, legL: [-0.3, 0, 0], lift: -0.16 })),
    k(0.56, g({ armR: [-1.68, 0, -0.1], armL: [-0.5, 0, -0.3], elbowL: 1.6, torso: [0.34, -0.9, 0], legL: [-0.7, 0, 0], kneeL: 0.6, legR: [0.6, 0.3, 0], kneeR: 0.4, lift: -0.2 })),
    k(0.78, g({ armR: [-1.6, 0, -0.1], armL: [-0.5, 0, -0.3], elbowL: 1.6, torso: [0.28, -0.75, 0], legL: [-0.6, 0, 0], kneeL: 0.5, legR: [0.5, 0.3, 0], lift: -0.17 })),
    k(1, g()),
  ] },
  kickFront: { keys: [
    k(0, g()),
    k(0.3, g({ legR: [-1.45, 0, 0], kneeR: 2.0, legL: [0.05, 0, 0], kneeL: 0.3, torso: [-0.05, 0, 0], lift: -0.06 })),
    k(0.45, g({ legR: [-1.7, 0, 0], kneeR: 0.05, legL: [0.12, 0, 0], kneeL: 0.25, torso: [-0.32, 0, 0], armL: [-0.9, 0, -0.4], elbowL: 1.8, armR: [-0.4, 0, 0.5], elbowR: 1.6, lift: -0.05 })),
    k(0.7, g({ legR: [-1.4, 0, 0], kneeR: 1.6, torso: [-0.2, 0, 0], armL: [-0.9, 0, -0.4], elbowL: 1.8, armR: [-0.4, 0, 0.5], elbowR: 1.6, lift: -0.05 })),
    k(1, g()),
  ] },
  roundhouse: { keys: [
    k(0, g()),
    k(0.22, g({ torso: [0, 0.9, 0], legR: [-1.0, 0, 0.6], kneeR: 2.1, kneeL: 0.35, lift: -0.08 })),
    k(0.45, g({ torso: [-0.4, -0.75, 0.3], legR: [-1.4, 0, 1.3], kneeR: 0.08, legL: [0.15, 0, 0], kneeL: 0.3, armR: [-0.4, 0, 1.3], elbowR: 0.5, armL: [-0.7, 0, -1.0], elbowL: 1.6, head: [0.1, 0.5, 0], lift: -0.06 })),
    k(0.68, g({ torso: [-0.3, -0.95, 0.2], legR: [-1.1, 0, 0.9], kneeR: 1.5, armR: [-0.4, 0, 1.2], elbowR: 0.6, armL: [-0.7, 0, -1.0], elbowL: 1.6, head: [0.1, 0.4, 0], lift: -0.06 })),
    k(1, g()),
  ] },
  dashPunch: { keys: [
    k(0, g({ torso: [0.5, 0, 0] })),
    k(0.3, g({ armR: [-0.3, 0, 0.3], torso: [0.55, 0.4, 0], legL: [-0.8, 0, 0], legR: [0.6, 0, 0], lift: -0.1 })),
    k(0.5, g({ armR: [-1.65, 0, -0.1], torso: [0.45, -0.7, 0], legL: [-0.8, 0, 0], legR: [0.7, 0, 0], lift: -0.12 })),
    k(0.75, g({ armR: [-1.6, 0, -0.1], torso: [0.35, -0.6, 0], lift: -0.08 })),
    k(1, g()),
  ] },

  // ---------- espada (1ª espada: golpes largos, segurada na mão direita) ----------
  slash1: { keys: [
    k(0, s()),
    k(0.3, s({ armR: [-2.35, 1.25, 0.95], armL: [-0.6, 0, -0.5], torso: [0, 0.75, 0], grip: [0.2, 0, 0] })),
    k(0.5, s({ armR: [-1.25, 1.3, -0.75], armL: [-0.4, 0, -0.3], torso: [0.25, -0.75, 0], legL: [-0.45, 0, 0], legR: [0.35, 0, 0], lift: -0.06, grip: [0.2, 0, 0] })),
    k(0.68, s({ armR: [-1.0, 1.2, -0.9], torso: [0.22, -0.85, 0], lift: -0.05, grip: [0.2, 0, 0] })),
    k(1, s()),
  ] },
  slash2: { keys: [
    k(0, s({ armR: [-1.0, 1.2, -0.9], torso: [0.2, -0.7, 0] })),
    k(0.3, s({ armR: [-1.4, -1.3, -0.85], torso: [0.1, -0.75, 0], grip: [0.2, 0, 0] })),
    k(0.5, s({ armR: [-1.5, -1.3, 1.0], torso: [0.22, 0.8, 0], legR: [-0.4, 0, 0], legL: [0.35, 0, 0], lift: -0.06, grip: [0.2, 0, 0] })),
    k(0.68, s({ armR: [-1.3, -1.25, 1.15], torso: [0.2, 0.85, 0], lift: -0.05, grip: [0.2, 0, 0] })),
    k(1, s()),
  ] },
  slash3: { keys: [
    k(0, s()),
    k(0.35, s({ armR: [-3.05, 0, 0.1], armL: [-2.9, 0, -0.1], torso: [-0.25, 0, 0], lift: 0.04, grip: [0.6, 0, 0] })),
    k(0.52, s({ armR: [-0.95, 0, 0], armL: [-1.0, 0, 0.1], torso: [0.45, 0, 0], legL: [-0.5, 0, 0], legR: [0.4, 0, 0], lift: -0.12, grip: [0.3, 0, 0] })),
    k(0.72, s({ armR: [-0.85, 0, 0], armL: [-0.9, 0, 0.1], torso: [0.45, 0, 0], lift: -0.12 })),
    k(1, s()),
  ] },
  thrust: { keys: [
    k(0, s()),
    k(0.35, s({ armR: [-1.1, 0, 0.45], torso: [0, 0.6, 0], legR: [0.45, 0, 0], grip: [1.5, 0, 0] })),
    k(0.52, s({ armR: [-1.62, 0, -0.1], armL: [-0.2, 0, -0.7], torso: [0.35, -0.65, 0], legL: [-0.8, 0, 0], legR: [0.6, 0, 0], lift: -0.14, grip: [1.57, 0, 0] })),
    k(0.75, s({ armR: [-1.6, 0, -0.1], torso: [0.32, -0.6, 0], legL: [-0.75, 0, 0], legR: [0.55, 0, 0], lift: -0.12, grip: [1.57, 0, 0] })),
    k(1, s()),
  ] },
  heavySlam: { keys: [
    k(0, s()),
    k(0.45, s({ armR: [-3.1, 0, 0.2], armL: [-3.0, 0, -0.2], torso: [-0.35, 0, 0], legL: [-0.2, 0, 0], lift: 0.06, grip: [0.8, 0, 0] })),
    k(0.6, s({ armR: [-0.55, 0, 0], armL: [-0.6, 0, 0.15], torso: [0.75, 0, 0], legL: [-0.7, 0, 0], legR: [0.5, 0, 0], lift: -0.28, grip: [0.4, 0, 0] })),
    k(0.82, s({ armR: [-0.5, 0, 0], armL: [-0.55, 0, 0.15], torso: [0.7, 0, 0], legL: [-0.65, 0, 0], legR: [0.5, 0, 0], lift: -0.26 })),
    k(1, s()),
  ] },
  // o giro de 360° é do corpo todo (o golpe gira o personagem); aqui só o braço aberto
  spinSlash: { keys: [
    k(0, s()),
    k(0.2, s({ armR: [-1.57, 1.5, 1.35], armL: [-1.0, 0, -1.1], torso: [0.1, 0.5, 0], lift: -0.05, grip: [0.2, 0, 0] })),
    k(0.7, s({ armR: [-1.57, 1.5, 1.35], armL: [-1.0, 0, -1.1], torso: [0.15, 0.3, 0], lift: -0.1, grip: [0.2, 0, 0] })),
    k(1, s()),
  ] },

  // ---------- esquivas ----------
  dodgeBack: { keys: [
    k(0, { torso: [0, 0, 0] }),
    k(0.25, { torso: [-0.3, 0, 0], legL: [-0.6, 0, 0], legR: [0.5, 0, 0], armL: [-0.8, 0, -0.4], armR: [-0.8, 0, 0.4], lift: -0.15 }),
    k(0.7, { torso: [-0.15, 0, 0], legL: [-0.3, 0, 0], legR: [0.3, 0, 0], armL: [-1.2, 0, 0.2], armR: [-1.2, 0, -0.2], lift: -0.08 }),
    k(1, { torso: [0, 0, 0] }),
  ] },
  dodgeFwd: { keys: [
    k(0, { torso: [0, 0, 0] }),
    k(0.25, { torso: [0.75, 0, 0], legL: [-1.1, 0, 0], legR: [0.9, 0, 0], armL: [-0.5, 0, -0.5], armR: [-0.5, 0, 0.5], lift: -0.3 }),
    k(0.7, { torso: [0.4, 0, 0], legL: [-0.6, 0, 0], legR: [0.5, 0, 0], lift: -0.15 }),
    k(1, { torso: [0, 0, 0] }),
  ] },
  dodgeLeft: { keys: [
    k(0, { torso: [0, 0, 0] }),
    k(0.25, { torso: [0.2, 0, -0.45], legL: [0, 0, -0.5], legR: [0, 0, -0.2], armL: [-0.6, 0, -0.9], armR: [-1.4, 0, -0.3], lift: -0.2 }),
    k(0.7, { torso: [0.1, 0, -0.2], legL: [0, 0, -0.25], lift: -0.1 }),
    k(1, { torso: [0, 0, 0] }),
  ] },
  dodgeRight: { keys: [
    k(0, { torso: [0, 0, 0] }),
    k(0.25, { torso: [0.2, 0, 0.45], legR: [0, 0, 0.5], legL: [0, 0, 0.2], armR: [-0.6, 0, 0.9], armL: [-1.4, 0, 0.3], lift: -0.2 }),
    k(0.7, { torso: [0.1, 0, 0.2], legR: [0, 0, 0.25], lift: -0.1 }),
    k(1, { torso: [0, 0, 0] }),
  ] },

  // ---------- reações ----------
  hitLight: { keys: [
    k(0, { torso: [0, 0, 0] }),
    k(0.12, { torso: [-0.42, 0.28, 0.12], head: [-0.45, 0.35, 0.15], armL: [-0.6, 0, -0.5], armR: [-0.6, 0, 0.5], elbowL: 0.9, elbowR: 0.9, lift: -0.06 }),
    k(0.45, { torso: [-0.15, 0.1, 0.04], head: [-0.1, 0.1, 0.03], lift: -0.04 }),
    k(1, { torso: [0, 0, 0] }),
  ] },
  hitHeavy: { keys: [
    k(0, { torso: [0, 0, 0] }),
    k(0.12, { torso: [-0.85, -0.35, 0.18], head: [-0.6, -0.3, 0.2], armL: [-2.3, 0, -0.9], armR: [-2.1, 0, 0.9], elbowL: 0.7, elbowR: 0.8, legL: [-0.55, 0, 0], legR: [0.3, 0, 0], kneeL: 0.5, lift: -0.05 }),
    k(0.55, { torso: [-0.35, -0.15, 0.08], head: [-0.15, -0.1, 0.05], armL: [-1.0, 0, -0.6], armR: [-0.8, 0, 0.6], elbowL: 1.3, elbowR: 1.3, legL: [-0.35, 0, 0], lift: -0.18 }),
    k(1, { torso: [0, 0, 0] }),
  ] },
  clash: { keys: [
    k(0, g()),
    k(0.2, { torso: [-0.45, 0, 0], armL: [-2.4, 0, -0.5], armR: [-2.4, 0, 0.5], legL: [-0.4, 0, 0], legR: [0.4, 0, 0], lift: -0.06 }),
    k(1, g()),
  ] },

  // ---------- aparar e contra-atacar ----------
  // braços cruzados na frente do rosto, corpo um pouco para trás
  parry: { keys: [
    k(0, g({ armL: [-0.95, 0, 0.4], armR: [-0.9, 0, -0.4], elbowL: 2.25, elbowR: 2.25, head: [0.15, 0, 0], torso: [-0.1, 0.05, 0], legL: [-0.1, 0, 0], legR: [0.35, 0, 0], lift: -0.05 })),
    k(0.5, g({ armL: [-0.9, 0, 0.38], armR: [-0.85, 0, -0.38], elbowL: 2.3, elbowR: 2.3, head: [0.15, 0, 0], torso: [-0.08, 0.05, 0], legR: [0.3, 0, 0], lift: -0.04 })),
    k(1, g()),
  ] },
  // guarda segurada: mesma pose do aparar, parada (laço longo)
  guard: { keys: [
    k(0, g({ armL: [-0.9, 0, 0.38], armR: [-0.85, 0, -0.38], elbowL: 2.3, elbowR: 2.3, head: [0.15, 0, 0], torso: [-0.08, 0.05, 0], legR: [0.3, 0, 0], lift: -0.04 })),
    k(1, g({ armL: [-0.9, 0, 0.38], armR: [-0.85, 0, -0.38], elbowL: 2.3, elbowR: 2.3, head: [0.15, 0, 0], torso: [-0.08, 0.05, 0], legR: [0.3, 0, 0], lift: -0.04 })),
  ] },
  // sai da guarda cruzada direto num direto forte
  counterPunch: { keys: [
    k(0, g({ armL: [-0.9, 0, 0.38], armR: [-0.85, 0, -0.38], elbowL: 2.3, elbowR: 2.3, head: [0.15, 0, 0], torso: [-0.08, 0.05, 0] })),
    k(0.25, g({ armR: [-1.65, 0, -0.05], armL: [-1.95, 0, 0.6], torso: [0.28, -0.8, 0], legL: [-0.6, 0, 0], legR: [0.5, 0, 0], lift: -0.08 })),
    k(0.55, g({ armR: [-1.6, 0, -0.05], torso: [0.25, -0.75, 0], legL: [-0.55, 0, 0], legR: [0.45, 0, 0], lift: -0.07 })),
    k(1, g()),
  ] },
  counterSlash: { keys: [
    k(0, s({ armR: [-2.0, 0.4, -0.6], torso: [-0.05, 0.3, 0] })),
    k(0.22, s({ armR: [-2.4, 0.5, 0.6], torso: [0.05, 0.6, 0], grip: [0.2, 0, 0] })),
    k(0.5, s({ armR: [-1.2, 0.3, -0.9], torso: [0.25, -0.7, 0], legL: [-0.5, 0, 0], legR: [0.4, 0, 0], lift: -0.08, grip: [0.4, 0, 0] })),
    k(1, s()),
  ] },

  // ---------- agarrar (quem segura) ----------
  grabReach: { keys: [
    k(0, g()),
    k(0.3, { armL: [-1.55, 0, 0.3], armR: [-1.55, 0, -0.3], torso: [0.3, 0, 0], legL: [-0.55, 0, 0], legR: [0.4, 0, 0], lift: -0.1 }),
    k(0.65, { armL: [-1.5, 0, 0.15], armR: [-1.5, 0, -0.15], torso: [0.25, 0, 0], legL: [-0.45, 0, 0], legR: [0.35, 0, 0], lift: -0.08 }),
    k(1, g()),
  ] },
  // segurando pela gola: braço direito esticado, o esquerdo armado para trás
  grabHold: { keys: [
    k(0, { armR: [-1.5, 0, -0.15], armL: [-1.95, 0, 0.55], torso: [0.12, -0.3, 0], legL: [-0.35, 0, 0], legR: [0.3, 0, 0], lift: -0.04 }),
    k(1, { armR: [-1.5, 0, -0.15], armL: [-1.95, 0, 0.55], torso: [0.12, -0.3, 0], legL: [-0.35, 0, 0], legR: [0.3, 0, 0], lift: -0.04 }),
  ] },
  // levantando pelo pescoço: braço direito para cima, corpo firme para trás
  neckLift: { keys: [
    k(0, { armR: [-1.5, 0, -0.15], armL: [-1.95, 0, 0.55], torso: [0.12, -0.3, 0] }),
    k(0.00004, { armR: [-2.45, 0, -0.1], armL: [-0.6, 0, 0.35], torso: [-0.18, -0.25, 0], legL: [-0.4, 0, 0], legR: [0.45, 0, 0], lift: -0.02 }),
    k(1, { armR: [-2.45, 0, -0.1], armL: [-0.6, 0, 0.35], torso: [-0.18, -0.25, 0], legL: [-0.4, 0, 0], legR: [0.45, 0, 0], lift: -0.02 }),
  ] },
  // segurando pelo pescoço (mão direita) e socando com a esquerda
  neckPunch: { keys: [
    k(0, { armR: [-2.45, 0, -0.1], armL: [-0.6, 0, 0.35], torso: [-0.18, -0.25, 0], legL: [-0.4, 0, 0], legR: [0.45, 0, 0], lift: -0.02 }),
    k(0.3, { armR: [-2.45, 0, -0.1], armL: [-0.9, 0, 0.9], torso: [-0.15, 0.05, 0], legL: [-0.4, 0, 0], legR: [0.45, 0, 0], lift: -0.02 }),
    k(0.45, { armR: [-2.45, 0, -0.1], armL: [-2.1, 0, 0.1], torso: [-0.1, -0.5, 0], legL: [-0.45, 0, 0], legR: [0.5, 0, 0], lift: -0.04 }),
    k(0.75, { armR: [-2.45, 0, -0.1], armL: [-1.4, 0, 0.3], torso: [-0.15, -0.35, 0], legL: [-0.4, 0, 0], legR: [0.45, 0, 0], lift: -0.02 }),
    k(1, { armR: [-2.45, 0, -0.1], armL: [-0.6, 0, 0.35], torso: [-0.18, -0.25, 0], legL: [-0.4, 0, 0], legR: [0.45, 0, 0], lift: -0.02 }),
  ] },
  // ergue e esmaga no chão
  grabSlam: { keys: [
    k(0, { armR: [-2.2, 0, -0.1], armL: [-1.2, 0, 0.4], torso: [-0.1, -0.25, 0] }),
    k(0.3, { armR: [-2.95, 0, -0.1], armL: [-2.7, 0, 0.3], torso: [-0.3, -0.1, 0], legL: [-0.2, 0, 0], legR: [0.3, 0, 0], lift: 0.05 }),
    k(0.5, { armR: [-0.7, 0, -0.1], armL: [-0.8, 0, 0.3], torso: [0.85, -0.1, 0], legL: [-0.85, 0, 0], legR: [0.65, 0, 0], lift: -0.32 }),
    k(0.75, { armR: [-0.75, 0, -0.1], armL: [-0.85, 0, 0.3], torso: [0.8, -0.1, 0], legL: [-0.8, 0, 0], legR: [0.6, 0, 0], lift: -0.3 }),
    k(1, g()),
  ] },
  // gira o tronco e solta para frente
  grabThrow: { keys: [
    k(0, { armR: [-1.5, 0, -0.15], armL: [-1.95, 0, 0.55], torso: [0.12, -0.3, 0] }),
    k(0.3, { armR: [-1.4, 0, 0.7], armL: [-1.2, 0, -0.2], torso: [0.05, 0.9, 0], legL: [-0.3, 0, 0], legR: [0.4, 0, 0], lift: -0.08 }),
    k(0.5, { armR: [-1.75, 0, -0.7], armL: [-0.8, 0, 0.5], torso: [0.25, -0.95, 0], legL: [-0.6, 0, 0], legR: [0.5, 0, 0], lift: -0.06 }),
    k(0.7, { armR: [-1.7, 0, -0.6], armL: [-0.9, 0, 0.5], torso: [0.2, -0.85, 0], legL: [-0.55, 0, 0], legR: [0.45, 0, 0], lift: -0.05 }),
    k(1, g()),
  ] },

  // ---------- agarrar (quem está preso; tocam em laço) ----------
  // seguro pela gola: mãos no braço de quem segura, pés arrastando
  grabbed: { keys: [
    k(0, { armL: [-1.95, 0, 0.35], armR: [-1.85, 0, -0.3], torso: [0.15, 0, 0.05], legL: [-0.25, 0, 0], legR: [0.2, 0, 0] }),
    k(0.5, { armL: [-1.8, 0, 0.3], armR: [-2.0, 0, -0.35], torso: [0.12, 0, -0.05], legL: [0.25, 0, 0], legR: [-0.2, 0, 0] }),
    k(1, { armL: [-1.95, 0, 0.35], armR: [-1.85, 0, -0.3], torso: [0.15, 0, 0.05], legL: [-0.25, 0, 0], legR: [0.2, 0, 0] }),
  ] },
  // levantado pelo pescoço: mãos no pescoço, pernas chutando o ar
  chokeHeld: { keys: [
    k(0, { armL: [-2.7, 0, 0.55], armR: [-2.65, 0, -0.55], torso: [-0.18, 0, 0.06], legL: [-0.55, 0, 0.05], legR: [0.35, 0, -0.05] }),
    k(0.5, { armL: [-2.55, 0, 0.6], armR: [-2.8, 0, -0.5], torso: [-0.12, 0, -0.06], legL: [0.35, 0, 0.05], legR: [-0.55, 0, -0.05] }),
    k(1, { armL: [-2.7, 0, 0.55], armR: [-2.65, 0, -0.55], torso: [-0.18, 0, 0.06], legL: [-0.55, 0, 0.05], legR: [0.35, 0, -0.05] }),
  ] },
  // derrubado no chão (depois de ser jogado / arremessado): tomba de costas e levanta
  knockdown: { keys: [
    k(0, { torso: [-0.3, 0, 0], fall: 0.3 }),
    k(0.15, { torso: [-0.2, 0, 0.1], armL: [-0.4, 0, -1.2], armR: [-0.4, 0, 1.2], legL: [-0.25, 0, 0.1], legR: [0.15, 0, -0.1], fall: 1.42 }),
    k(0.72, { torso: [-0.1, 0, 0.05], armL: [-0.3, 0, -1.0], armR: [-0.5, 0, 1.1], legL: [-0.4, 0, 0.1], legR: [-0.1, 0, -0.1], fall: 1.38 }),
    k(0.9, { torso: [0.6, 0, 0], armL: [-0.6, 0, -0.3], armR: [-0.6, 0, 0.3], legL: [-0.6, 0, 0], legR: [0.4, 0, 0], lift: -0.2, fall: 0.2 }),
    k(1, { torso: [0, 0, 0] }),
  ] },
};

// adiciona clips de outro módulo (ex.: uma espada nova com golpes próprios)
export function registerClips(map) { Object.assign(CLIPS, map); }
