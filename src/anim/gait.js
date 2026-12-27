// ---------------------------------------------------------------------------
// Locomoção do boneco (jogador, NPCs, bonecos de treino, atores): andar, correr, parado, pulo e
// aterrissagem, com joelhos e cotovelos. Tudo procedural e barato (só senos e lerps).
//
//   gait(model, estado, dt, { speed, runSpeed, grounded, vy, turn, accel, settle })
//       → escreve as rotações de pernas/braços/tronco/cabeça e o "quanto dobrar" de joelhos e
//         cotovelos em model.want (estado = objeto qualquer guardado no personagem)
//   finishRig(model)  → no fim do quadro: quadril acompanha o tronco, joelhos dobram para os pés
//         continuarem no chão quando o tronco desce (IK de 2 ossos) e cotovelos recebem o pedido.
//         Pode ser chamado mais de uma vez no mesmo quadro (desfaz o que fez antes).
//   finishAllRigs()   → finishRig em todos os bonecos vivos (main.js chama antes de desenhar)
//
// Convenções (radianos): perna/braço .x negativo = para frente; joelho dobra para trás e cotovelo
// para frente (want.kneeL/elbowL = quanto dobra, 0 = esticado).
// ---------------------------------------------------------------------------
export const GAIT = {
  cadence: 1.0,     // passos por segundo (x)
  stride: 1.0,      // amplitude das pernas (x)
  armSwing: 1.0,    // balanço dos braços (x)
  bounce: 1.0,      // sobe e desce do corpo (x)
  lean: 1.0,        // inclinação ao correr, acelerar e fazer curva (x)
  twist: 1.0,       // giro dos ombros contra o quadril (x)
  knees: 1.0,       // dobra dos joelhos (x)
  landing: 1.0,     // agachada ao aterrissar (x)
  idle: 1.0,        // respiração e troca de peso parado (x)
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const L = (o, k, v, a) => { o[k] += (v - o[k]) * a; };

export function wantOf(m) {
  return m.want || (m.want = { kneeL: 0, kneeR: 0, elbowL: 0.15, elbowR: 0.15, lockE: 0 });
}

export function gait(m, g, dt, { speed = 0, runSpeed = 6, grounded = true, vy = 0, turn = 0, accel = 0, settle = 0 } = {}) {
  unfinishRig(m); // anima em cima das pernas sem a correção do quadro anterior
  const W = wantOf(m), S = GAIT;
  const hip = m.hipY ?? 0.92;
  const now = performance.now() * 0.001;
  g.t = (g.t ?? Math.random() * 100) + dt;
  g.phase ??= 0; g.amt ??= 0; g.run ??= 0; g.land ??= 0; g.lean ??= 0; g.bank ??= 0; g.air ??= 0; g.vyPrev ??= 0;

  // aterrissagem: quanto mais rápido caía, mais agacha (e volta com mola)
  if (grounded && g.air > 0.12 && g.vyPrev < -3) g.land = Math.min(1, g.land + clamp((-g.vyPrev - 3) / 14, 0.25, 1));
  g.air = grounded ? 0 : g.air + dt;
  g.vyPrev = vy;
  g.land = Math.max(0, g.land - dt * 2.6);

  const ka = 1 - Math.exp(-8 * dt);
  g.amt += (clamp(speed / 1.4, 0, 1) - g.amt) * ka;                       // anda (0..1)
  g.run += (sstep(speed, runSpeed * 0.45, runSpeed * 0.85) - g.run) * ka; // corre (0..1)
  g.lean += (clamp(accel * 0.025, -0.18, 0.3) - g.lean) * (1 - Math.exp(-5 * dt));
  g.bank += (clamp(-turn * 0.05 * (0.3 + g.run), -0.28, 0.28) - g.bank) * (1 - Math.exp(-6 * dt));
  const a = g.amt, r = g.run;
  const k = 1 - Math.exp(-22 * dt); // segue o alvo rápido (só tira os trancos)
  W.lockE = 0;

  if (grounded) {
    // passos por segundo: ~1,8 andando, ~3 correndo
    const cad = (1.55 + Math.min(speed, 9) * 0.2) * S.cadence;
    g.phase += dt * Math.PI * cad * (0.25 + 0.75 * a);
    const p = g.phase, sp = Math.sin(p), cp = Math.cos(p);
    const A = (0.32 + 0.5 * r) * a * S.stride;
    // coxas: uma vai, a outra volta
    L(m.legL.rotation, 'x', -A * sp, k);
    L(m.legR.rotation, 'x', A * sp, k);
    L(m.legL.rotation, 'z', -0.02, k); L(m.legR.rotation, 'z', 0.02, k);
    // joelho: dobra muito quando a perna vem para frente (no ar), pouco quando pisa
    const swingL = Math.max(0, cp), swingR = Math.max(0, -cp);
    const KS = (0.75 + 0.75 * r) * a * S.knees, KP = (0.08 + 0.08 * r) * a * S.knees;
    W.kneeL = KS * swingL * swingL + KP * (1 - swingL) + 0.04;
    W.kneeR = KS * swingR * swingR + KP * (1 - swingR) + 0.04;
    // braços contra as pernas; correndo, cotovelos a 90°
    const B = (0.28 + 0.55 * r) * a * S.armSwing;
    L(m.armL.rotation, 'x', B * sp - 0.08 * r, k);
    L(m.armR.rotation, 'x', -B * sp - 0.08 * r, k);
    L(m.armL.rotation, 'z', -0.07 - 0.08 * r - 0.03 * (1 - a), k);
    L(m.armR.rotation, 'z', 0.07 + 0.08 * r + 0.03 * (1 - a), k);
    W.elbowL = 0.18 + 0.12 * a + 1.25 * r + Math.max(0, -sp) * 0.25 * a;
    W.elbowR = 0.18 + 0.12 * a + 1.25 * r + Math.max(0, sp) * 0.25 * a;
    // tronco: inclina ao correr e acelerar, gira os ombros contra o quadril, deita na curva
    const breath = Math.sin(g.t * 1.7) * 0.012 * (1 - a) * S.idle;
    L(m.torso.rotation, 'x', (0.03 + 0.2 * r * a + g.lean + g.land * 0.35) * S.lean + breath, k);
    L(m.torso.rotation, 'y', -0.13 * sp * a * (0.6 + 0.6 * r) * S.twist, k);
    const shift = Math.sin(g.t * 0.45) * 0.022 * (1 - a) * S.idle; // troca o peso de perna parado
    L(m.torso.rotation, 'z', g.bank * S.lean + 0.03 * cp * a * (1 - r) + shift, k);
    // sobe e desce: andando o corpo é mais alto no meio do passo; correndo afunda ao pisar
    const bob = (0.014 * (1 - r) * (Math.cos(2 * p) - 1) - 0.028 * r * Math.abs(cp)) * a * S.bounce; // nunca acima do quadril (o pé sairia do chão)
    const sink = 0.008 * a + 0.025 * r + g.land * 0.22 * S.landing + settle;
    m.torso.position.y = hip - 0.004 - sink + bob + Math.sin(g.t * 1.7) * 0.004 * (1 - a) * S.idle;
    // parado: braços soltos balançando de leve
    if (a < 0.5) {
      const idl = (1 - a * 2) * S.idle;
      m.armL.rotation.x += Math.sin(g.t * 1.1) * 0.025 * idl;
      m.armR.rotation.x += Math.sin(g.t * 1.1 + 1.3) * 0.025 * idl;
    }
    if (g.land > 0) { // braços abrem para equilibrar
      m.armL.rotation.z -= g.land * 0.35; m.armR.rotation.z += g.land * 0.35;
      m.armL.rotation.x -= g.land * 0.3; m.armR.rotation.x -= g.land * 0.3;
    }
  } else {
    // no ar: subindo encolhe as pernas; caindo estica para pousar e abre os braços
    const up = sstep(vy, -2, 4), ki = 1 - Math.exp(-9 * dt);
    const flail = Math.sin(g.t * 7) * 0.08 * (1 - up);
    L(m.legL.rotation, 'x', -0.75 * up - 0.3 * (1 - up), ki);
    L(m.legR.rotation, 'x', 0.15 * up + 0.05 * (1 - up), ki);
    W.kneeL = 1.25 * up + 0.35 * (1 - up);
    W.kneeR = 0.7 * up + 0.5 * (1 - up);
    L(m.armL.rotation, 'x', -0.5 * up - 0.25 * (1 - up) + flail, ki);
    L(m.armR.rotation, 'x', -0.35 * up - 0.25 * (1 - up) - flail, ki);
    L(m.armL.rotation, 'z', -0.25 - 0.45 * (1 - up), ki);
    L(m.armR.rotation, 'z', 0.25 + 0.45 * (1 - up), ki);
    W.elbowL = 0.6 * up + 0.3; W.elbowR = 0.6 * up + 0.3;
    L(m.torso.rotation, 'x', 0.12 * up - 0.06 * (1 - up), ki);
    L(m.torso.rotation, 'y', 0, ki);
    L(m.torso.rotation, 'z', g.bank * 0.5, ki);
    m.torso.position.y = hip - 0.04 * up;
  }
  // cabeça compensa o tronco (o olhar fica no horizonte) e às vezes olha em volta parado
  const look = (1 - a) * Math.sin(g.t * 0.23) * Math.sin(g.t * 0.71) * 0.35 * S.idle;
  const kh = 1 - Math.exp(-8 * dt);
  L(m.head.rotation, 'x', -m.torso.rotation.x * 0.6, kh);
  L(m.head.rotation, 'y', -m.torso.rotation.y * 0.75 + look, kh);
  L(m.head.rotation, 'z', -m.torso.rotation.z * 0.5, kh);
}

// tira a correção das pernas do quadro anterior (antes de animar de novo em cima delas)
export function unfinishRig(m) {
  const f = m._fin;
  if (!f) return;
  if (m.legL.rotation.x === f.L.w) m.legL.rotation.x = f.L.pre;
  if (m.legR.rotation.x === f.R.w) m.legR.rotation.x = f.R.pre;
  f.L.w = f.R.w = NaN;
}

// ---------- fim do quadro: quadril, joelhos (IK) e cotovelos ----------
export function finishRig(m) {
  if (!m.kneeL) return;
  const W = wantOf(m), hip = m.hipY ?? 0.92;
  const f = m._fin || (m._fin = { L: { w: NaN, pre: 0 }, R: { w: NaN, pre: 0 } });
  const ty = m.torso.position.y;
  const LT = m.thighLen, LS = m.shinLen, LEN = LT + LS;
  // o tronco desceu c: cada pé fica onde a perna esticada pisaria e o joelho dobra para alcançar
  const c = Math.max(0, hip - ty);
  for (const sd of ['L', 'R']) {
    const leg = sd === 'L' ? m.legL : m.legR, knee = sd === 'L' ? m.kneeL : m.kneeR, o = f[sd];
    if (leg.rotation.x === o.w) leg.rotation.x = o.pre; // desfaz a correção anterior (ninguém mexeu)
    o.pre = leg.rotation.x;
    leg.position.y = Math.min(ty, hip + 0.25);
    const th = o.pre, fy = LEN * Math.cos(th) - c, fz = LEN * Math.sin(th);
    const D = clamp(Math.hypot(fy, fz), LEN * 0.42, LEN);
    const cosB = clamp((LT * LT + LS * LS - D * D) / (2 * LT * LS), -1, 1);
    const bend = Math.PI - Math.acos(cosB);
    const alpha = Math.acos(clamp((LT * LT + D * D - LS * LS) / (2 * LT * D), -1, 1));
    leg.rotation.x = Math.atan2(fz, fy) - alpha;
    o.w = leg.rotation.x;
    knee.rotation.x = clamp((sd === 'L' ? W.kneeL : W.kneeR) + bend, 0, 2.6);
  }
  // cotovelos: com o braço erguido à frente (poderes, apontar) estica, a não ser que o golpe peça
  for (const s of ['L', 'R']) {
    const arm = s === 'L' ? m.armL : m.armR, el = s === 'L' ? m.elbowL : m.elbowR;
    let e = s === 'L' ? W.elbowL : W.elbowR;
    const raise = sstep(-arm.rotation.x, 0.9, 1.5) * (1 - W.lockE);
    e *= 1 - raise * 0.85;
    el.rotation.x = -clamp(e, 0, 2.5);
  }
}

// bonecos vivos (referência fraca: o que sai do jogo some sozinho)
const RIGS = new Set();
export function registerRig(m) { RIGS.add(new WeakRef(m)); }
export function finishAllRigs() {
  for (const ref of RIGS) {
    const m = ref.deref();
    if (!m) { RIGS.delete(ref); continue; }
    if (m.root.parent && m.root.visible) finishRig(m);
  }
}
