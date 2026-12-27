import * as THREE from 'three';
import { groundAt } from '../../terrain.js';
import { buildJoints, CHEST_Y, NECK_Y, HEAD_Y, ANKLE_Y, ARM_X, LEG_X } from './skeleton.js';
import { N, make, put, sample, GUARD, GUARD_SWORD } from './pose.js';
import { loco, locoState, airPose, sst, clamp } from './loco.js';
import { KH_CLIPS, POWER_POSE } from './clips.js';

// ---------------------------------------------------------------------------
// Corpo vivo do Kheigar (só desenho, no navegador). No fim de cada quadro lê o que ele está fazendo (golpe,
// corrida, pulo, rugido...) e monta a pose completa por cima da animação comum do boneco:
//   1. a pose que ele quer (clips.js nos golpes, loco.js andando)
//   2. troca de um movimento para outro com inércia: continua de onde (e com a velocidade que) estava
//   3. peso: tronco com mola, tranco ao apanhar, deita ao acelerar, olhos no alvo
//   4. pés e mãos plantados no chão de verdade (dão passos quando ficam longe) e membros por IK
// No começo do quadro seguinte restore() devolve o boneco à pose comum: golpes, poderes, agarrões e o servidor
// não sabem que esta camada existe.
//   const rig = createRig(corpo, { target, enraged, settings })   ·   rig.restore()   ·   rig.update(dt)
// ---------------------------------------------------------------------------
export const RIG_TUNE = { enabled: true, gallop: true, gallopAt: 4.6, weight: 1, look: 1, flinch: 1, sash: 1 };

const V = THREE.Vector3, Qt = THREE.Quaternion, E = THREE.Euler;
const TAU = Math.PI * 2, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const HIP = 0.92, LT = 0.44, LS = -ANKLE_Y, LA = 0.3, LF = 0.32, SOLE = 0.053, BALL = 0.1;
const smoother = (x) => x * x * x * (x * (x * 6 - 15) + 10);
const tmpE = new E(), X = new V(1, 0, 0), UPV = new V(0, 1, 0);
const qE = (o, x, y, z) => o.setFromEuler(tmpE.set(x, y, z, 'XYZ'));

// ---------- osso duplo (perna e braço): devolve o giro de cima e quanto a junta dobra ----------
const D = new V(), Pp = new V(), El = new V(), Ux = new V(), Uy = new V(), Uz = new V(), M4 = new THREE.Matrix4(), S2 = new V();
function limbIK(S, T, pole, a, b, off, sign, out) { // sign +1 joelho (dobra para trás), -1 cotovelo (dobra para frente)
  S2.copy(S);
  for (let it = 0; it < 2; it++) {
    D.subVectors(T, S2); let d = D.length() || 1e-4; D.multiplyScalar(1 / d);
    d = clamp(d, Math.abs(a - b) + 0.12, (a + b) * 0.999);
    Pp.copy(pole).addScaledVector(D, -pole.dot(D)); if (Pp.lengthSq() < 1e-6) Pp.set(0, 0, sign).addScaledVector(D, -sign * D.z); Pp.normalize();
    const c = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), s = Math.sqrt(1 - c * c);
    El.copy(D).multiplyScalar(c * a).addScaledVector(Pp, s * a);
    Uy.copy(El).multiplyScalar(-1 / a);                                            // eixo do osso (o membro aponta para -y)
    Uz.copy(Pp).multiplyScalar(sign).addScaledVector(Uy, -sign * Pp.dot(Uy)).normalize();
    Ux.crossVectors(Uy, Uz);
    out.bend = Math.PI - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
    if (off && !it) S2.copy(S).addScaledVector(Ux, off); // a carne fica um pouco para fora da junta
  }
  out.q.setFromRotationMatrix(M4.makeBasis(Ux, Uy, Uz));
  return out;
}

export function createRig(ch, { target = () => null, enraged = () => false, alive = () => true, hp = () => 1, settings = RIG_TUNE, ground: floor = groundAt } = {}) {
  const m = ch.model, S = settings;
  let J = null, base = null, applied = false, first = true;
  const T = make(), O = make(), prev = make(), vel = make(), off = make(), offV = make(), A = make();
  const st = locoState();
  let key = null, half = 0.08, lastAct = null, lastT = 0, time = 0, airT = 0;
  const pos = new V(), last = new V(), vw = new V(), vS = new V(), accS = new V(), vPrev = new V();
  let yaw = 0, yawV = 0;
  const lim = () => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, sw: null, fx: 0, fy: 0, fz: 0, fyaw: 0, t: 0, dur: 0, lift: 0.1, on: false, fo: new V(), g: 0 });
  const limbs = { L: lim(), R: lim(), HL: lim(), HR: lim() };
  // molas do tronco: [valor, velocidade]
  const spr = Array.from({ length: 9 }, () => [0, 0]);
  const fl = { p: 0, v: 0, r: 0, rv: 0, y: 0, yv: 0 }; // tranco ao apanhar
  let hpPrev = null, drop = 0, lookY = 0, lookP = 0;
  const sash = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  const pelQ = new Qt(), cheQ = new Qt(), cQ = new Qt(), q1 = new Qt(), q2 = new Qt(), q3 = new Qt(), inv = new Qt();
  const hipP = new V(), cheP = new V(), v1 = new V(), v2 = new V(), v3 = new V(), ik = { q: new Qt(), bend: 0 };
  const hands = { L: new V(), R: new V() }, pole = new V();
  const authC = new Qt(), authP = new V(), foreQ = new Qt(), aim = new V(), aimLast = new V(), edge = new V(0, 1, 0), mat = new THREE.Matrix4(), sheath = [0, 0];
  const BLADE_L = 1.37, blade = { on: false, drag: false, hand: new V() };
  const events = { step: null }; // (x, y, z, força, 'foot' | 'hand') pisada: poeira e tremor

  const nodes = () => [m.torso, m.head, m.armL, m.armR, m.elbowL, m.elbowR, m.legL, m.legR, m.kneeL, m.kneeR, m.handR, J.chest, J.neck, J.jaw, J.ankleL, J.ankleR].filter(Boolean);
  function save() {
    base ||= nodes().map((o) => ({ o, p: new V(), x: 0, y: 0, z: 0 }));
    for (const b of base) { b.p.copy(b.o.position); b.x = b.o.rotation.x; b.y = b.o.rotation.y; b.z = b.o.rotation.z; }
    base.ry = ch.object.rotation.y; base.rx = ch.object.rotation.x;
  }
  function restore() {
    if (!applied) return;
    applied = false;
    for (const b of base) { b.o.position.copy(b.p); b.o.rotation.set(b.x, b.y, b.z); }
    ch.object.rotation.y = base.ry; ch.object.rotation.x = base.rx;
  }

  // ---------- pose comum do boneco → canais (poderes e golpes sem animação própria) ----------
  function fromBase(P) {
    put(P, GUARD);
    const tr = m.torso.rotation; qE(q1, tr.x, tr.y, tr.z);
    P[1] = m.torso.position.y - HIP; P[0] = 0; P[2] = 0; P[3] = tr.x * 0.5; P[4] = tr.y * 0.5; P[5] = tr.z * 0.5; P[6] = tr.x * 0.5; P[7] = tr.y * 0.5; P[8] = tr.z * 0.5;
    P[9] = m.head.rotation.x; P[10] = m.head.rotation.y; P[11] = m.head.rotation.z; P[40] = 0.35;
    ['L', 'R'].forEach((s, i) => {
      const g = i ? 1 : -1, arm = m['arm' + s], el = m['elbow' + s];
      q2.copy(q1).multiply(arm.quaternion);
      v1.set(g * 0.2, 0.54, 0).applyQuaternion(q1); v1.y += m.torso.position.y;
      v1.add(v2.set(g * ARM_X, -LA, 0).applyQuaternion(q2));
      q3.copy(q2).multiply(el.quaternion); v1.add(v2.set(0, -LF, 0).applyQuaternion(q3));
      P[12 + i * 3] = v1.x; P[13 + i * 3] = v1.y; P[14 + i * 3] = v1.z;
      v2.set(g * 0.25, 0, -1).applyQuaternion(q2); P[18 + i * 3] = v2.x; P[19 + i * 3] = v2.y; P[20 + i * 3] = v2.z;
      const leg = m['leg' + s], kn = m['knee' + s];
      v1.set(g * 0.088 + g * LEG_X, leg.position.y, 0).add(v2.set(0, -LT, 0).applyQuaternion(leg.quaternion));
      q3.copy(leg.quaternion).multiply(kn.quaternion); v1.add(v2.set(0, -LS, 0).applyQuaternion(q3));
      P[24 + i * 3] = v1.x + g * 0.05; P[25 + i * 3] = Math.max(0, v1.y - SOLE); P[26 + i * 3] = v1.z;
    });
    if (m.handR) { P[41] = m.handR.rotation.x; P[42] = m.handR.rotation.y; P[43] = m.handR.rotation.z; }
    P[39] = ch.grounded ? 1 : 0;
    return P;
  }

  // ---------- o que ele está fazendo agora ----------
  function source(dt, v) {
    const act = ch.action?.clip ? ch.action : ch.action || ch.netClip || null;
    const sword = ch.model.weaponHolder?.armed && !ch.model.weaponHolder.stowed;
    const G = sword ? GUARD_SWORD : GUARD;
    let name = null, t = 0, dur = 1;
    if (act) { name = act.kh || act.clip || (act.power && POWER_POSE[act.power]) || null; t = act.t; dur = act.dur; if (!name && act.roar) name = 'khRoar'; }
    if (!alive()) { name = 'khDeath'; t = act?.kh === 'khDeath' ? act.t : (st.deadT = (st.deadT || 0) + dt); dur = 3.6; } else st.deadT = 0;
    const same = act === lastAct || (act && lastAct && !ch.action && act.clip === lastAct.clip && t >= lastT - 0.05);
    if (!same) st.id = (st.id || 0) + 1;
    lastAct = act; lastT = t;
    if (ch.weighT > 0.02 && alive()) { put(T, GUARD); sample(T, KH_CLIPS.khCrush, (time * 0.35) % 1); return ['crush', 0.09]; }
    if (name && KH_CLIPS[name]) {
      const c = KH_CLIPS[name];
      if (c.over) loco(T, st, v, dt, { rage: enraged(), sword, tune: S, grounded: ch.grounded }); else { put(T, G); st.feet.cycle = false; st.feet.hands = false; }
      let u = c.sec ? Math.min(1, t / c.sec) : clamp(t / dur, 0, 1);
      if (name === 'khPalm' && ch.palmWindup) { const w = clamp(ch.palmWindup / dur, 0.1, 0.8); u = u < w ? u / w * 0.375 : 0.375 + (u - w) / (1 - w) * 0.625; } // a palma bate quando a onda sai
      sample(T, c, u);
      if (c.shake) { const k = c.shake(t / dur); T[6] += Math.sin(time * 71) * 0.03 * k; T[7] += Math.sin(time * 57) * 0.035 * k; T[36] += Math.sin(time * 63) * 0.05 * k; T[13] += Math.sin(time * 66) * 0.012 * k; T[16] += Math.sin(time * 61) * 0.012 * k; }
      return [name + st.id, c.half ?? 0.05];
    }
    if (act || ch.heldBy) { fromBase(T); st.feet.cycle = false; st.feet.hands = false; return ['base' + st.id, 0.06]; }
    if (!ch.grounded && airT > 0.07) { airPose(T, vS.y / (m.root.scale.y || 1), time, ch.diving ? 0.5 : 0); st.feet.cycle = false; st.feet.hands = false; return ['air', 0.09]; }
    loco(T, st, v, dt, { rage: enraged(), sword, tune: S, grounded: ch.grounded });
    return [sword ? 'loco-s' : 'loco', 0.1];
  }

  // ---------- pés e mãos no chão ----------
  const ground = (x, z) => floor(x, z, pos.y + 0.6);
  function toWorld(x, z, o) { const c = Math.cos(yaw), s = Math.sin(yaw), k = m.root.scale.x; o.x = pos.x + (x * c + z * s) * k; o.z = pos.z + (-x * s + z * c) * k; return o; }
  const W2 = { x: 0, z: 0 };
  function land(L, name) { L.sw = null; L.y = 0; L.g = ground(L.x, L.z); events.step?.(L.x, L.g, L.z, Math.min(1, Math.hypot(vS.x, vS.z) / 14 + 0.12), name[0] === 'H' ? 'hand' : 'foot'); }
  const HF = { f: 1, duty: 0.2, out: 0, pitch: 0 };
  // passada contínua (andando, correndo, galopando): solta e planta pelo relógio da passada
  function cycleLimb(L, name, F0, ph, neutral, lift) {
    const s = m.root.scale.x, F = name[0] === 'H' ? HF : F0; if (F === HF) { HF.f = F0.f; HF.duty = F0.hduty; } ph = ((ph % 1) + 1) % 1;
    if (ph < F.duty) {
      if (L.sw || !L.on) { if (!L.on) { toWorld(neutral[0] , neutral[1], W2); L.x = W2.x; L.z = W2.z; L.g = ground(L.x, L.z); L.on = true; } else { L.x = L.tx ?? L.x; L.z = L.tz ?? L.z; land(L, name); } L.yaw = yaw + L.out * F.out; }
      const u = ph / F.duty; // calcanhar toca, apoia, sai pela ponta
      L.pitch = -0.28 * (1 - sst(u, 0, 0.2)) + F.pitch * sst(u, 0.62, 1); L.y = 0;
      return;
    }
    const u = (ph - F.duty) / (1 - F.duty);
    if (L.sw !== 'c') { L.sw = 'c'; L.fx = L.x; L.fz = L.z; L.fp = L.pitch; L.fyaw = L.yaw; L.u0 = Math.min(u, 0.9); L.g0 = L.g; }
    const k = clamp((u - L.u0) / (1 - L.u0), 0, 1), left = ((1 - u) * (1 - F.duty)) / F.f, half = (F.duty / F.f) * 0.5;
    toWorld(neutral[0], neutral[1], W2); // onde ele vai pisar: na frente do quadril, no meio do apoio que vem
    L.tx = W2.x + vS.x * (left + half); L.tz = W2.z + vS.z * (left + half);
    const e = smoother(clamp(k * 1.08, 0, 1));
    L.x = L.fx + (L.tx - L.fx) * e; L.z = L.fz + (L.tz - L.fz) * e;
    L.g = L.g0 + (ground(L.tx, L.tz) - L.g0) * e;
    L.y = lift * s * Math.pow(Math.sin(Math.PI * Math.pow(k, 0.8)), 1.1);
    L.pitch = k < 0.3 ? L.fp + (F.pitch * 1.25 - L.fp) * (k / 0.3) : F.pitch * 1.25 * (1 - sst(k, 0.3, 0.8)) - 0.28 * sst(k, 0.55, 1);
    L.yaw = L.fyaw + wrap(yaw + L.out * F.out - L.fyaw) * e;
  }
  // parado ou golpeando: pé preso no mundo; quando a pose quer outro lugar, dá um passo
  function plantLimb(L, name, x, z, h, pitch, out, other, dt, quick) {
    const s = m.root.scale.x;
    toWorld(x, z, W2); const wy = yaw + L.out * out;
    if (!L.on) { L.x = W2.x; L.z = W2.z; L.g = ground(L.x, L.z); L.on = true; L.yaw = wy; }
    const ex = W2.x - L.x, ez = W2.z - L.z, err = Math.hypot(ex, ez) / s, ey = Math.abs(wrap(wy - L.yaw));
    if (!L.sw && (err > (quick ? 0.09 : 0.2) || ey > (quick ? 0.35 : 0.55) || h > 0.03) && (!other.sw || err > 0.42)) {
      L.sw = 'p'; L.t = 0; L.dur = clamp(0.15 + err * 0.12, 0.15, quick ? 0.22 : 0.3); L.fx = L.x; L.fz = L.z; L.fyaw = L.yaw; L.fp = L.pitch; L.g0 = L.g; L.lift = clamp(0.04 + err * 0.12, 0.04, 0.16);
    }
    if (L.sw === 'c') { L.sw = 'p'; L.t = 0; L.dur = 0.13; L.fx = L.x; L.fz = L.z; L.fyaw = L.yaw; L.fp = L.pitch; L.g0 = L.g; L.lift = 0.03; }
    if (L.sw) {
      L.t += dt; const k = Math.min(1, L.t / L.dur), e = smoother(k), left = L.dur - L.t;
      const tx = W2.x + vS.x * Math.max(0, left), tz = W2.z + vS.z * Math.max(0, left);
      L.x = L.fx + (tx - L.fx) * e; L.z = L.fz + (tz - L.fz) * e; L.yaw = L.fyaw + wrap(wy - L.fyaw) * e;
      L.g = L.g0 + (ground(tx, tz) - L.g0) * e;
      L.y = Math.max(h * s * e, L.lift * s * Math.sin(Math.PI * k)); L.pitch = L.fp * (1 - e) + (pitch + 0.45 * Math.sin(Math.PI * k)) * Math.min(1, k * 3);
      if (k >= 1 && h <= 0.03) { land(L, name); L.pitch = pitch; }
    } else { L.pitch += (pitch - L.pitch) * (1 - Math.exp(-18 * dt)); L.y = 0; }
  }
  // no ar: segue a pose
  function freeLimb(L, x, y, z, pitch, out, dt) {
    toWorld(x, z, W2); L.x = W2.x; L.z = W2.z; L.g = pos.y; L.y = y * m.root.scale.x; L.pitch = pitch; L.yaw = yaw + L.out * out; L.sw = 'f'; L.on = true;
  }
  limbs.L.out = -1; limbs.R.out = 1; limbs.HL.out = 0; limbs.HR.out = 0;
  // mundo → corpo
  function toBody(x, y, z, o) { const k = 1 / m.root.scale.x, dx = x - pos.x, dz = z - pos.z, c = Math.cos(yaw), s = Math.sin(yaw); return o.set((dx * c - dz * s) * k, (y - pos.y) * k, (dx * s + dz * c) * k); }

  const spring = (s, want, f, z, dt) => { const w = TAU * f; s[1] += (w * w * (want - s[0]) - 2 * z * w * s[1]) * dt; s[0] += s[1] * dt; return s[0]; };

  function update(dt) {
    if (!S.enabled || m.skinHand || !m.root.parent) return;
    if (!J) { J = buildJoints(m); if (!J) return; }
    save(); applied = true;
    dt = Math.min(dt, 0.05); time += dt;
    const s = m.root.scale.x || 1;
    pos.copy(ch.object.position); ch.object.rotation.x = 0;
    if (first) { last.copy(pos); yaw = ch.object.rotation.y; }
    // velocidade de verdade (vale igual no solo e no multiplayer)
    if (dt > 1e-5) { vw.subVectors(pos, last).multiplyScalar(1 / dt); if (vw.length() > 120) { vw.set(0, 0, 0); for (const k in limbs) limbs[k].on = false; } }
    last.copy(pos);
    if (dt > 1e-5) {
      vS.lerp(vw, 1 - Math.exp(-22 * dt));
      v1.subVectors(vS, vPrev).multiplyScalar(1 / dt); vPrev.copy(vS); accS.lerp(v1, 1 - Math.exp(-10 * dt));
    }
    airT = ch.grounded ? 0 : airT + dt;
    // o corpo gira com um tiquinho de atraso (massa)
    const dy = wrap(ch.object.rotation.y - yaw); yawV = dt > 1e-5 ? dy * (1 - Math.exp(-30 * dt)) / dt : 0; yaw += dy * (1 - Math.exp(-30 * dt));
    ch.object.rotation.y = yaw;
    const c = Math.cos(yaw), n = Math.sin(yaw), v = { x: (vS.x * c - vS.z * n) / s, z: (vS.x * n + vS.z * c) / s, speed: Math.hypot(vS.x, vS.z) / s };
    const ax = (accS.x * c - accS.z * n) / s, az = (accS.x * n + accS.z * c) / s;

    // 1 e 2: pose nova + inércia da troca
    const [k, h] = source(dt, v);
    if (first) { O.set(T); prev.set(T); off.fill(0); offV.fill(0); key = k; first = false; }
    if (k !== key) { key = k; half = h; for (let i = 0; i < N; i++) { off[i] = O[i] - T[i]; offV[i] = clamp(vel[i], -9, 9); } }
    const y = 2.7725887 / Math.max(half, 0.01) / 2, ed = Math.exp(-y * dt); // amortecimento crítico pela meia-vida
    for (let i = 0; i < N; i++) {
      const j1 = offV[i] + off[i] * y; off[i] = ed * (off[i] + j1 * dt); offV[i] = ed * (offV[i] - j1 * y * dt);
      O[i] = T[i] + off[i]; if (dt > 1e-5) vel[i] = (O[i] - prev[i]) / dt; prev[i] = O[i];
    }
    A.set(O);

    // 3: peso. Tronco com mola (passa um pouco do ponto e volta), tranco, inclinação ao acelerar
    const wt = S.weight, F = st.feet, moving = F.cycle && key.startsWith('loco');
    if (moving) { A[3] += clamp(az * 0.012, -0.22, 0.2) * wt * (1 - st.quad); A[5] += clamp(ax * 0.012 - yawV * 0.03 * Math.min(1, v.speed / 4), -0.28, 0.28) * wt; }
    const life = hp(); if (hpPrev != null && life < hpPrev - 1e-6 && alive()) { const p = clamp((hpPrev - life) * 26, 0.25, 1) * S.flinch, sd = Math.random() < 0.5 ? -1 : 1; fl.v -= 3.2 * p; fl.rv += sd * 3.4 * p; fl.yv -= 0.7 * p; }
    hpPrev = life;
    for (const [p, q, w, z] of [['p', 'v', 15, 0.42], ['r', 'rv', 13, 0.4], ['y', 'yv', 14, 0.6]]) { fl[q] += (-w * w * fl[p] - 2 * z * w * fl[q]) * dt; fl[p] += fl[q] * dt; }
    A[6] += fl.p; A[7] += fl.r; A[5] += fl.r * 0.25; A[9] += fl.p * 0.8; A[1] += fl.y;
    const sub = Math.max(1, Math.ceil(dt / 0.009));
    for (let i = 0; i < 9; i++) { const w = A[3 + i]; for (let j = 0; j < sub; j++) spring(spr[i], w, i < 3 ? 9 : i < 6 ? 7.5 : 6, 0.62, dt / sub); A[3 + i] = w + (spr[i][0] - w) * wt * (i < 3 ? 0.75 : 1); }

    // 4a: pés
    const plant = A[39] > 0.5 && (ch.grounded || airT < 0.08);
    if (moving && plant) {
      cycleLimb(limbs.L, 'L', F, F.ph + F.off[0], F.L, F.lift); cycleLimb(limbs.R, 'R', F, F.ph + F.off[1], F.R, F.lift);
    } else for (const [nm, i, t, o] of [['L', 24, 30, 'R'], ['R', 27, 32, 'L']]) {
      if (plant) plantLimb(limbs[nm], nm, A[i], A[i + 2], A[i + 1], A[t], A[t + 1], limbs[o], dt, !key.startsWith('loco'));
      else freeLimb(limbs[nm], A[i], A[i + 1], A[i + 2], A[t], A[t + 1], dt);
    }
    const quadHands = moving && F.hands && ch.grounded;
    if (quadHands) { cycleLimb(limbs.HL, 'HL', F, F.ph + F.handOff[0], F.HL, F.hlift); if (F.handR) cycleLimb(limbs.HR, 'HR', F, F.ph + F.handOff[1], F.HR, F.hlift); else { limbs.HR.on = false; limbs.HR.sw = null; } }
    else { limbs.HL.on = limbs.HR.on = false; limbs.HL.sw = limbs.HR.sw = null; }

    // 4b: tronco
    const pelvis = () => {
      qE(pelQ, A[3], A[4], A[5]); hipP.set(A[0], HIP + A[1] - drop, A[2]);
      qE(cheQ, A[6], A[7], A[8]); cQ.copy(pelQ).multiply(cheQ); cheP.set(0, CHEST_Y, 0).applyQuaternion(pelQ).add(hipP);
    };
    pelvis();
    // se um pé plantado não alcança, o quadril desce até alcançar (nunca flutua nem estica)
    let need = -1;
    const LEG = (LT + LS) * 0.985, foot = {};
    for (const [nm, g] of [['L', -1], ['R', 1]]) {
      const L = limbs[nm], p = Math.max(0, L.pitch);
      toBody(L.x, L.g + L.y, L.z, foot[nm] = new V());
      const f = L.yaw - yaw, back = BALL * (1 - Math.cos(p)) + SOLE * Math.sin(p), up = SOLE * Math.cos(p) + BALL * Math.sin(p) + (L.pitch < 0 ? 0.04 * Math.sin(-L.pitch) : 0);
      foot[nm].x += Math.sin(f) * back; foot[nm].z += Math.cos(f) * back; foot[nm].y += up;
      v1.set(g * (0.088 + LEG_X), 0, 0).applyQuaternion(pelQ).add(hipP);
      const hx = Math.hypot(v1.x - foot[nm].x, v1.z - foot[nm].z), top = foot[nm].y + Math.sqrt(Math.max(0.05, LEG * LEG - hx * hx));
      if (L.sw !== 'f') need = Math.max(need, (v1.y - top) * (L.sw ? 0.5 : 1));
    }
    drop += (clamp(drop + need, 0, 0.34) - drop) * (1 - Math.exp(-(need > 0 ? 26 : 9) * dt));
    pelvis();
    m.torso.position.copy(hipP); m.torso.quaternion.copy(pelQ); J.chest.quaternion.copy(cheQ);

    // 4c: pernas
    for (const [nm, g] of [['L', -1], ['R', 1]]) {
      const L = limbs[nm], leg = m['leg' + nm], kn = m['knee' + nm], an = J['ankle' + nm], f = L.yaw - yaw;
      leg.position.set(g * 0.088, 0, 0).applyQuaternion(pelQ).add(hipP);
      pole.set(Math.sin(f) * 0.8 + g * (0.18 + 0.85 * st.quad), 0.25 - 0.45 * st.quad, Math.cos(f)); pole.normalize();
      limbIK(leg.position, foot[nm], pole, LT, LS, g * LEG_X, 1, ik);
      leg.quaternion.copy(ik.q); kn.rotation.set(ik.bend, 0, 0);
      q1.copy(ik.q).multiply(kn.quaternion).invert(); // canela no corpo → pé
      q2.setFromAxisAngle(UPV, f); q3.setFromAxisAngle(X, L.pitch); an.quaternion.copy(q1).multiply(q2).multiply(q3);
    }

    // 4d: braços. A mão acompanha o peito (molas, tranco) a não ser que esteja presa ao chão
    qE(authC, O[3], O[4], O[5]).multiply(qE(q3, O[6], O[7], O[8])); authP.set(0, CHEST_Y, 0).applyQuaternion(qE(q2, O[3], O[4], O[5])).add(v3.set(O[0], HIP + O[1], O[2]));
    inv.copy(cQ).invert();
    ['L', 'R'].forEach((nm, i) => {
      const g = i ? 1 : -1, arm = m['arm' + nm], el = m['elbow' + nm], H = hands[nm].set(A[12 + i * 3], A[13 + i * 3], A[14 + i * 3]);
      v1.copy(H).sub(authP).applyQuaternion(q1.copy(authC).invert()).applyQuaternion(cQ).add(cheP);
      H.lerp(v1, 1 - A[37 + i]);
      if (quadHands && (!i || F.handR)) { const L = limbs['H' + nm]; toBody(L.x, L.g + L.y, L.z, v1); v1.y += 0.115; H.lerp(v1, st.quad); }
      else if (A[37 + i] > 0.5) { toWorld(H.x, H.z, W2); H.y = Math.max(H.y, (ground(W2.x, W2.z) - pos.y) / s + 0.1); }
      arm.position.set(g * 0.2, 0.54 - CHEST_Y + A[44 + i], 0);
      v2.copy(arm.position).applyQuaternion(cQ).add(cheP);
      pole.set(A[18 + i * 3], A[19 + i * 3], A[20 + i * 3]).normalize();
      limbIK(v2, H, pole, LA, LF, g * ARM_X, -1, ik);
      arm.quaternion.copy(inv).multiply(ik.q);
      el.quaternion.setFromAxisAngle(X, -ik.bend).multiply(q3.setFromAxisAngle(UPV, g * A[34 + i]));
      if (i) foreQ.copy(ik.q).multiply(el.quaternion);
    });
    // a lâmina aponta para onde o golpe manda (canal aim), com o gume virado para o movimento
    blade.on = false;
    const wh = m.weaponHolder;
    if (J.grip) J.grip(!!(wh?.armed && !wh.stowed)); // fecha os dedos no cabo
    if (m.handR && wh?.armed && !wh.stowed) {
      const L = BLADE_L, H = hands.R;
      aim.set(A[46], A[47], A[48]); if (aim.lengthSq() < 0.02) aim.set(0.6, -0.3, -0.7); aim.normalize();
      blade.hand.copy(H).applyQuaternion(q1.identity());
      // nunca entra no chão: levanta a ponta até encostar (e solta faísca)
      toWorld(H.x + aim.x * L, H.z + aim.z * L, W2); const low = (ground(W2.x, W2.z) - pos.y) / s + 0.05 - H.y;
      blade.drag = false;
      if (aim.y * L < low) { blade.drag = true; const ny = clamp(low / L, -0.95, 0.95), h = Math.hypot(aim.x, aim.z) || 1, w = Math.sqrt(1 - ny * ny) / h; aim.x *= w; aim.z *= w; aim.y = ny; }
      if (dt > 1e-5) { v1.subVectors(aim, aimLast).multiplyScalar(1 / dt); aimLast.copy(aim); if (v1.lengthSq() > 9) edge.lerp(v1.normalize().negate(), 1 - Math.exp(-30 * dt)); else edge.lerp(v1.set(0, 1, 0), 1 - Math.exp(-5 * dt)); }
      v2.copy(edge).addScaledVector(aim, -edge.dot(aim)); if (v2.lengthSq() < 0.01) v2.set(0, 0, -1).addScaledVector(aim, aim.z); v2.normalize();
      v3.crossVectors(v2, aim); mat.makeBasis(v3, v2, aim); q2.setFromRotationMatrix(mat);
      m.handR.quaternion.copy(foreQ.invert()).multiply(q2); blade.on = true;
    } else if (m.handR) m.handR.rotation.set(A[41], A[42], A[43]);
    // arma nas costas: balança e se afasta das pernas quando ele se inclina para trás
    if (m.back) {
      const lean = A[3] + A[6], want = clamp(-(lean - 0.12) * 0.75, 0, 0.55) + clamp(az * 0.006, -0.1, 0.12);
      for (let j = 0; j < sub; j++) spring(sheath, want, 6, 0.5, dt / sub);
      m.back.rotation.x = sheath[0]; m.back.position.z = -Math.max(0, sheath[0]) * 0.22;
      { const u = m.back.userData; if (u.z0 == null) { u.z0 = m.back.rotation.z; u.w = 0; } u.w += ((alive() ? 0 : 0.5) - u.w) * (1 - Math.exp(-4 * dt)); m.back.rotation.z = u.z0 + u.w; } // caindo morto: a espada abre para o lado
    }

    // 4e: cabeça encara o alvo (o pescoço faz metade)
    const tg = target();
    if (tg && S.look > 0) {
      toBody(tg.x, tg.y + 1.2, tg.z, v1); v1.sub(v2.set(0, NECK_Y - CHEST_Y, 0).applyQuaternion(cQ).add(cheP));
      const k2 = 1 - Math.exp(-11 * dt);
      lookY += wrap(clamp(Math.atan2(v1.x, v1.z), -1.35, 1.35) - lookY) * k2; lookP += (clamp(-Math.atan2(v1.y, Math.hypot(v1.x, v1.z)), -0.8, 0.6) - lookP) * k2;
    } else { lookY *= Math.exp(-4 * dt); lookP *= Math.exp(-4 * dt); }
    qE(q1, A[9], A[10], A[11]);
    q2.setFromAxisAngle(UPV, lookY).multiply(q3.setFromAxisAngle(X, lookP)); q2.premultiply(inv); // olhar no espaço do peito
    if (q2.w < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w);
    q1.slerp(q2, clamp(A[40], 0, 1) * 0.85 * S.look);
    const ang = 2 * Math.acos(clamp(Math.abs(q1.w), 0, 1)); if (ang > 1.45) q1.slerp(q3.identity(), 1 - 1.45 / ang);
    J.neck.quaternion.identity().slerp(q1, 0.5); m.head.quaternion.copy(J.neck.quaternion).invert().multiply(q1);
    J.jaw.rotation.set(clamp(A[36], 0, 1.1) * 0.62, 0, 0);

    // pano da cintura: pende para baixo de verdade e atrasa com o movimento
    if (J.sash.length && S.sash) {
      q1.copy(pelQ).invert(); v1.set(-vS.x * 0.05 - accS.x * 0.012, -1, -vS.z * 0.05 - accS.z * 0.012).applyAxisAngle(UPV, -yaw).applyQuaternion(q1);
      const legF = Math.max(0, ...['L', 'R'].map((nm) => -Math.atan2(v2.set(0, -1, 0).applyQuaternion(m['leg' + nm].quaternion).applyQuaternion(q1).z * -1, -v2.y)));
      let px = 0, pz = 0;
      J.sash.forEach((o, i) => {
        const w = sash[i], wantX = Math.max(-2.2, Math.min(0.1, Math.atan2(-v1.z, -v1.y), i ? 9 : -legF * 0.85)) - px, wantZ = clamp(Math.atan2(v1.x, -v1.y), -0.7, 0.7) - pz;
        for (let j = 0; j < sub; j++) { w[1] += ((wantX - w[0]) * (190 - i * 50) - w[1] * (9 - i * 1.5)) * dt / sub; w[0] += w[1] * dt / sub; w[3] += ((wantZ - w[2]) * (170 - i * 45) - w[3] * 8) * dt / sub; w[2] += w[3] * dt / sub; }
        o.rotation.set(w[0], 0, w[2]); px += w[0]; pz += w[2];
      });
    }
  }

  return { restore, update, events, state: st, limbs, get joints() { return J; }, get pose() { return A; }, get key() { return key; }, get blade() { return blade; }, reset() { first = true; drop = 0; } };
}
