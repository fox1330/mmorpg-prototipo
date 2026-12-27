import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { RAMPS } from '../powers/particles.js';
import { flow, mirror } from './motion.js';

// ---------------------------------------------------------------------------
// Golpes do Colosso de Magma. Cada um tem peso: recolhe (antecipação), segura, desaba, e o corpo sente o impacto.
//   punch   soco pesado                 flurry  três golpes emendados, o último com os dois punhos
//   sweep   varrida baixa com o braço (dá para pular; pega quem está atrás)
//   stomp   pisão: onda no chão que se espalha (pule!)      slam  pancada com os dois punhos (área)
//   grab    agarra, ergue e esmaga      rush    investida de ombro
//   leap    salta e cai em cima do alvo (área + onda)       boulder arranca um pedregulho e arremessa
//   blast   bola de magma pela boca (na fúria: três)        roar    rugido (entrada e fúria)
//   beam    [fúria] jato de lava que varre o chão           geyser  [fúria] crava os punhos: o chão explode sob você
//   kneel   barra de resistência quebrada: cai de joelhos
// Poses escritas para o braço direito; mirror() troca o lado. Números: painel → Bosses → Colosso → Ataque.
// ---------------------------------------------------------------------------
const P = Math.PI, rnd = (a, b) => a + Math.random() * (b - a), r2 = (v) => +v.toFixed(2);
const fwd = (st, d) => new THREE.Vector3(st.pos.x + Math.sin(st.facing) * d, 0, st.pos.z + Math.cos(st.facing) * d);
const ground = (v) => { v.y = terrainHeight(v.x, v.z); return v; };
const at3 = (v) => v.toArray().map(r2);
const M = (s, keys) => keys.map(([t, p, e]) => [t, mirror(s, p), e]);

// ---------- socos ----------
// um soco: t0 = quando começa a recolher, t1 = quando acerta
const strike = (t0, t1, k = 1) => [
  [t0 + (t1 - t0) * 0.62, { arm: [1.05 * k, 0, 0.5], elbow: -1.75, oarm: [-0.95, 0, -0.35], oelbow: -1.1, torso: [-0.14, 0.72 * k, 0.1], hips: [0, 0.28, 0], head: [-0.05, -0.55, 0], lift: -0.35, push: -0.7, sway: 0.5, foot: [0.2, 0, -1.1] }],
  [t0 + (t1 - t0) * 0.8, { arm: [1.15 * k, 0, 0.55], elbow: -1.85, oarm: [-1.05, 0, -0.3], oelbow: -1.0, torso: [-0.18, 0.8 * k, 0.12], hips: [0, 0.32, 0], head: [-0.05, -0.62, 0], lift: -0.45, push: -0.85, sway: 0.6, foot: [0.2, 0, -1.1] }],
  [t1, { arm: [-1.32, 0.15, 0.12], elbow: -0.08, oarm: [0.75, 0, -0.4], oelbow: -1.2, torso: [0.3, -0.72, -0.05], hips: [0.05, -0.32, 0], head: [-0.2, 0.45, 0], lift: -1.05, push: 1.35, sway: -0.25, ofoot: [0, 0, 1.3] }, 'in'],
  [t1 + 0.16, { arm: [-1.12, 0.1, -0.3], elbow: -0.22, oarm: [0.85, 0, -0.45], oelbow: -1.3, torso: [0.4, -0.92, -0.1], hips: [0.08, -0.4, 0], head: [-0.24, 0.55, 0], lift: -1.2, push: 1.5, sway: -0.3, ofoot: [0, 0, 1.3] }, 'out'],
];
const punchHit = (side, mul = 1) => (c) => {
  const A = c.A, s = c.S.scale; c.hitCone(c.st.pos, c.st.facing, A.range * s, A.arc, A.damage * mul, { knock: 16, up: 6, stun: 0.55 });
  const h = c.socketPos((side ? side * c.st.attack.side : c.st.attack.side) > 0 ? 'handR' : 'handL'); c.fx('punch', { at: at3(ground(h)) });
};
const PUNCH = {
  id: 'punch', name: 'Soco', dur: 1.45, trackUntil: 0.5,
  defaults: { enabled: true, damage: 24, range: 10.5, arc: 110, cooldown: 0.4, minRange: 0, maxRange: 11, weight: 2.2 },
  lunge: (t) => (t > 0.54 && t < 0.76 ? 9 : 0),
  pose: (t, c, a) => flow(M(a.side, [[0, {}], ...strike(0, 0.74), [1.45, {}]]), t),
  events: [[0.72, punchHit(0)]],
};
const FLURRY = {
  id: 'flurry', name: 'Fúria de punhos (3 golpes)', dur: 3.1, hold: [2.38, 0.5], trackUntil: 1.75, turnMul: 1.1,
  defaults: { enabled: true, damage: 20, range: 10.5, arc: 110, last: 34, radius: 9, cooldown: 6, minRange: 0, maxRange: 12, weight: 2.2 },
  lunge: (t) => ((t > 0.5 && t < 0.7) || (t > 1.12 && t < 1.3) || (t > 1.85 && t < 2.0) ? 9 : 0),
  pose: (t, c, a) => flow([[0, {}], ...M(a.side, strike(0, 0.68)), ...M(-a.side, strike(0.72, 1.28)),
    [1.78, { armL: [-2.9, 0, -0.35], armR: [-2.9, 0, 0.35], elbowL: -1.1, elbowR: -1.1, torso: [-0.42, 0, 0], hips: [-0.1, 0, 0], head: [-0.25, 0, 0], lift: 0.25, push: -0.6, jaw: 0.8 }],
    [2.02, { armL: [-1.15, 0, 0.28], armR: [-1.15, 0, -0.28], elbowL: -0.2, elbowR: -0.2, torso: [0.62, 0, 0], hips: [0.15, 0, 0], head: [-0.4, 0, 0], lift: -2, push: 0.9, jaw: 0.3 }, 'in'],
    [2.4, { armL: [-1.08, 0, 0.3], armR: [-1.08, 0, -0.3], elbowL: -0.35, elbowR: -0.35, torso: [0.56, 0, 0], hips: [0.15, 0, 0], head: [-0.3, 0, 0], lift: -1.85, push: 0.8 }], [3.1, {}]], t),
  events: [[0.66, punchHit(1)], [1.26, punchHit(-1)], [2.0, (c) => {
    const A = c.A, s = c.S.scale, at = ground(fwd(c.st, 7 * s)); c.hitArea(at, A.radius * s, A.last, { falloff: 0.5, up: 10, knock: 20, stun: 0.8, height: 3.5 }); c.fx('slam', { at: at3(at), r: r2(A.radius * s) });
  }]],
  render(view, c, t) { const A = c.attackSettings.flurry, s = c.S.scale, at = fwd(c.st, 7 * s); if (t > 1.4 && t < 2.02) view.tele(c, 0).set(at.x, at.z, A.radius * s, (t - 1.4) / 0.6); },
};
const SWEEP = {
  id: 'sweep', name: 'Varrida (pule!)', dur: 1.95, trackUntil: 0.72, turnMul: 3.4, any: true, when: (c, d, ang) => (ang > 1 ? 4 : 1),
  defaults: { enabled: true, damage: 28, range: 12.5, arc: 220, height: 2.2, cooldown: 5, minRange: 0, maxRange: 12, weight: 1.6 },
  lunge: (t) => (t > 0.8 && t < 1.0 ? 5 : 0),
  pose: (t, c, a) => flow(M(a.side, [[0, {}],
    [0.62, { arm: [-0.25, 0.5, 1.35], elbow: -0.5, oarm: [-0.8, 0, -0.2], oelbow: -1.3, torso: [0.3, 1.0, 0.18], hips: [0.05, 0.42, 0], head: [-0.3, -0.75, 0], lift: -1.35, sway: 0.8, foot: [0.5, 0, -0.9] }],
    [0.76, { arm: [-0.2, 0.55, 1.45], elbow: -0.55, oarm: [-0.8, 0, -0.2], oelbow: -1.35, torso: [0.34, 1.1, 0.2], hips: [0.05, 0.46, 0], head: [-0.3, -0.8, 0], lift: -1.5, sway: 0.9, foot: [0.5, 0, -0.9] }],
    [1.0, { arm: [-0.85, 0, 0.75], elbow: -0.1, oarm: [0.5, 0, -0.7], oelbow: -0.9, torso: [0.62, -0.3, 0], hips: [0.1, -0.2, 0], head: [-0.4, 0.1, 0], lift: -2.0, sway: 0, push: 0.6 }, 'in'],
    [1.2, { arm: [-0.95, -0.5, -0.7], elbow: -0.3, oarm: [0.8, 0, -0.8], oelbow: -0.8, torso: [0.42, -1.15, -0.15], hips: [0.1, -0.5, 0], head: [-0.3, 0.7, 0], lift: -1.5, sway: -0.8, push: 0.8 }, 'out'],
    [1.95, {}]]), t),
  events: [[0.98, (c) => { const A = c.A, s = c.S.scale; c.hitCone(c.st.pos, c.st.facing, A.range * s, A.arc, A.damage, { knock: 20, up: 7, stun: 0.6, height: A.height }); c.fx('sweep', { r: r2(9 * s), f: r2(c.st.facing), s: c.st.attack.side }); }]],
};
const STOMP = {
  id: 'stomp', name: 'Pisão (onda no chão: pule!)', dur: 1.75, trackUntil: 0.6, any: true,
  defaults: { enabled: true, damage: 26, radius: 6, speed: 17, maxRadius: 26, waves: 1, cooldown: 7, minRange: 0, maxRange: 18, weight: 1.6 },
  pose: (t, c, a) => flow(M(a.side, [[0, {}],
    [0.5, { foot: [-0.2, 3.1, 1.2], torso: [-0.3, 0.2, -0.16], hips: [-0.12, 0.1, -0.08], head: [-0.05, -0.15, 0], arm: [0.7, 0, 0.5], oarm: [0.5, 0, -0.5], elbow: -0.3, oelbow: -0.3, lift: 0.1, sway: -1.2 }],
    [0.66, { foot: [-0.2, 4.1, 1.7], torso: [-0.36, 0.24, -0.18], hips: [-0.14, 0.1, -0.08], head: [0, -0.15, 0], arm: [0.85, 0, 0.6], oarm: [0.6, 0, -0.6], elbow: -0.3, oelbow: -0.3, lift: 0.18, sway: -1.25 }],
    [0.82, { foot: [0, 0, 1.4], torso: [0.42, -0.15, 0.1], hips: [0.1, -0.1, 0], head: [-0.3, 0, 0], arm: [-0.5, 0, 0.5], oarm: [0.3, 0, -0.6], elbow: -0.6, oelbow: -0.6, lift: -1.7, sway: 0.5, push: 0.7 }, 'in'],
    [1.15, { foot: [0, 0, 1.4], torso: [0.34, -0.1, 0.06], head: [-0.25, 0, 0], arm: [-0.45, 0, 0.45], oarm: [0.2, 0, -0.5], elbow: -0.5, oelbow: -0.5, lift: -1.45, sway: 0.4, push: 0.6 }], [1.75, {}]]), t),
  events: [[0.8, (c) => {
    const A = c.A, s = c.S.scale, at = ground(fwd(c.st, 2 * s)); c.hitArea(at, A.radius * s, A.damage, { falloff: 0.7, up: 8, knock: 16, stun: 0.6, height: 2.5 }); c.fx('stomp', { at: at3(at), r: r2(A.radius * s) });
    for (let i = 0, n = Math.round(A.waves) + (c.st.enraged ? 1 : 0); i < n; i++) c.wave({ x: at.x, z: at.z, speed: A.speed, max: A.maxRadius * s, damage: A.damage * 0.8, delay: i * 0.55 });
  }]],
};

// ficou muito tempo nos pés dele: pisa no lugar, rápido, e joga longe
const TRAMPLE = {
  id: 'trample', name: 'Pisoteia (quem fica nos pés)', dur: 1.3, trackUntil: 0, auto: false,
  defaults: { enabled: true, damage: 18, radius: 6.5, after: 2.6, cooldown: 5 },
  pose: (t, c, a) => STOMP.pose(Math.min(1.75, t < 0.62 ? t * 1.32 : 0.82 + (t - 0.62) * 1.37), c, a),
  events: [[0.61, (c) => { const A = c.A, s = c.S.scale, at = ground(fwd(c.st, 0.6 * s)); c.hitArea(at, A.radius * s, A.damage, { falloff: 0.3, up: 9, knock: 24, stun: 0.5, height: 3 }); c.fx('stomp', { at: at3(at), r: r2(A.radius * s) }); }]],
  render(view, c, t) { if (t < 0.61) view.tele(c, 0).set(c.st.pos.x, c.st.pos.z, c.attackSettings.trample.radius * c.S.scale, t / 0.61); },
};

// ---------- área ----------
const SLAM = {
  id: 'slam', name: 'Pancada no chão', skill: true, dur: 2.6, hold: [1.9, 0.85], trackUntil: 0.85,
  defaults: { enabled: true, damage: 42, radius: 11, reach: 7, cooldown: 8, minRange: 0, maxRange: 15, weight: 1.8 },
  pose: (t) => flow([[0, {}],
    [0.32, { armL: [0.35, 0, -0.4], armR: [0.35, 0, 0.4], elbowL: -1.2, elbowR: -1.2, torso: [0.35, 0, 0], lift: -1.5, head: [-0.3, 0, 0] }],
    [1.0, { armL: [-2.95, 0, -0.35], armR: [-2.95, 0, 0.35], elbowL: -0.8, elbowR: -0.8, torso: [-0.42, 0, 0], hips: [-0.1, 0, 0], head: [-0.4, 0, 0], lift: 0.3, push: -0.6, jaw: 0.8 }],
    [1.2, { armL: [-3.15, 0, -0.25], armR: [-3.15, 0, 0.25], elbowL: -0.7, elbowR: -0.7, torso: [-0.52, 0, 0], hips: [-0.14, 0, 0], head: [-0.3, 0, 0], lift: 0.35, push: -0.75, jaw: 1 }],
    [1.4, { armL: [-1.15, 0, 0.3], armR: [-1.15, 0, -0.3], elbowL: -0.15, elbowR: -0.15, torso: [0.66, 0, 0], hips: [0.18, 0, 0], head: [-0.35, 0, 0], lift: -2.2, push: 1, jaw: 0.3 }, 'in'],
    [1.95, { armL: [-1.08, 0, 0.32], armR: [-1.08, 0, -0.32], elbowL: -0.35, elbowR: -0.35, torso: [0.58, 0, 0], hips: [0.16, 0, 0], head: [-0.25, 0, 0], lift: -2, push: 0.9 }], [2.6, {}]], t),
  events: [[1.38, (c) => {
    const A = c.A, s = c.S.scale, at = ground(fwd(c.st, A.reach * s)); c.hitArea(at, A.radius * s, A.damage, { falloff: 0.45, up: 11, knock: 20, stun: 0.9, height: 3.5 }); c.fx('slam', { at: at3(at), r: r2(A.radius * s) });
    if (c.st.enraged) c.wave({ x: at.x, z: at.z, speed: 18, max: 26 * s, damage: A.damage * 0.5, delay: 0.1 });
  }]],
  render(view, c, t) { const A = c.attackSettings.slam, s = c.S.scale, at = fwd(c.st, A.reach * s); if (t > 0.15 && t < 1.4) view.tele(c, 0).set(at.x, at.z, A.radius * s, (t - 0.15) / 1.23); },
};
const LAND = 1.62;
const LEAP = {
  id: 'leap', name: 'Salto esmagador', skill: true, dur: 2.75, hold: [2.03, 0.95], trackUntil: 0.7, turnMul: 3, any: true,
  defaults: { enabled: true, damage: 50, radius: 10, height: 13, wave: 22, cooldown: 12, minRange: 13, maxRange: 50, weight: 2.2 },
  start(c) { const tg = c.target; if (tg) c.st.aim.copy(ground(c.lead(tg, 0.5))); },
  update(c, t) {
    const st = c.st, d = c.st.attack.data;
    if (t < 0.6 && c.target) { const p = c.lead(c.target, 0.7), k = 0.12; st.aim.x += (p.x - st.aim.x) * k; st.aim.z += (p.z - st.aim.z) * k; st.aim.y = terrainHeight(st.aim.x, st.aim.z); }
    if (t >= 0.62 && t < LAND) { d.f ||= st.pos.clone(); const u = Math.min(1, (t - 0.62) / (LAND - 0.62)); st.pos.x = d.f.x + (st.aim.x - d.f.x) * u; st.pos.z = d.f.z + (st.aim.z - d.f.z) * u; st.vel.set(0, 0, 0); st.air = 4 * c.A.height * c.S.scale * u * (1 - u); } else st.air = 0;
  },
  end(c) { c.st.air = 0; },
  pose: (t) => flow([[0, {}],
    [0.5, { armL: [0.9, 0, -0.5], armR: [0.9, 0, 0.5], elbowL: -0.6, elbowR: -0.6, torso: [0.6, 0, 0], hips: [0.2, 0, 0], head: [-0.6, 0, 0], lift: -2.4, push: -0.4 }],
    [0.68, { armL: [-2.4, 0, -0.6], armR: [-2.4, 0, 0.6], elbowL: -0.4, elbowR: -0.4, torso: [-0.2, 0, 0], head: [-0.2, 0, 0], lift: 0.4, jaw: 0.9, sL: [0, 0, -1.2], sR: [0, 0, -1.2] }, 'in'],
    [1.15, { armL: [-3.0, 0, -0.5], armR: [-3.0, 0, 0.5], elbowL: -1.1, elbowR: -1.1, torso: [-0.4, 0, 0], head: [0.2, 0, 0], lift: 0.2, jaw: 0.6, sL: [0, 2.4, 0.6], sR: [0, 1.7, -0.4] }],
    [LAND, { armL: [-1.1, 0, 0.1], armR: [-1.1, 0, -0.1], elbowL: -0.2, elbowR: -0.2, torso: [0.66, 0, 0], hips: [0.2, 0, 0], head: [-0.4, 0, 0], lift: -2.5, push: 0.6, sL: [-0.5, 0, 0.6], sR: [0.5, 0, -0.5] }, 'in'],
    [2.05, { armL: [-1.02, 0, 0.12], armR: [-1.02, 0, -0.12], elbowL: -0.4, elbowR: -0.4, torso: [0.58, 0, 0], hips: [0.16, 0, 0], head: [-0.3, 0, 0], lift: -2.2, push: 0.5, sL: [-0.5, 0, 0.6], sR: [0.5, 0, -0.5] }], [2.75, {}]], t),
  events: [[0.62, (c) => c.fx('jump', {})], [LAND, (c) => {
    const A = c.A, s = c.S.scale, at = ground(c.st.pos.clone()); c.st.air = 0; c.hitArea(at, A.radius * s, A.damage, { falloff: 0.5, up: 12, knock: 22, stun: 0.9, height: 3.5 }); c.fx('slam', { at: at3(at), r: r2(A.radius * s) });
    if (A.wave > 0) c.wave({ x: at.x, z: at.z, speed: 17, max: A.wave * s, damage: A.damage * 0.45, delay: 0.08 });
  }]],
  render(view, c, t) { if (t > 0.2 && t < LAND) view.tele(c, 0).set(c.st.aim.x, c.st.aim.z, c.attackSettings.leap.radius * c.S.scale, (t - 0.2) / (LAND - 0.2)); },
};
const RUSH = {
  id: 'rush', name: 'Investida de ombro', dur: 3.3, hold: [2.6, 0.7], trackUntil: 0.75, turnMul: 2.2,
  defaults: { enabled: true, damage: 38, speed: 19, steer: 0.7, cooldown: 9, minRange: 12, maxRange: 60, weight: 2.4 },
  update(c, t, dt) {
    const st = c.st, A = c.A, d = st.attack.data; if (t < 0.75 || t > 2.35) return;
    if (c.pinned?.()) { st.attack.t = 2.35; return; }
    const p = c.target?.character.position; if (p) { const w = Math.atan2(p.x - st.pos.x, p.z - st.pos.z), a = Math.atan2(Math.sin(w - st.facing), Math.cos(w - st.facing)), far = Math.hypot(p.x - st.pos.x, p.z - st.pos.z); if (Math.abs(a) < 1.2) st.facing += THREE.MathUtils.clamp(a, -A.steer * dt, A.steer * dt); else if (far > 5 * c.S.scale) { st.attack.t = 2.35; return; } }
    const k = Math.min(1, (t - 0.75) / 0.35), sp = A.speed * k * c.S.scale; st.vel.x = Math.sin(st.facing) * sp; st.vel.z = Math.cos(st.facing) * sp; d.run = true;
    const f = fwd(st, 2.6 * c.S.scale); d.hit ||= new Set();
    for (const v of c.targets()) { const q = v.character.position; if (d.hit.has(v.id) || !v.life.alive || v.character.heldBy || v.fighter?.iframes > 0 || q.y - st.pos.y > 7 * c.S.scale || Math.hypot(q.x - f.x, q.z - f.z) > 4 * c.S.scale) continue; d.hit.add(v.id); const nx = Math.sin(st.facing), nz = Math.cos(st.facing); c.hurt(v, A.damage, nx * 28, nz * 28, 11, 0.9); c.fx('punch', { at: at3(q) }); }
  },
  keepVel: (t) => t > 0.75 && t < 2.35,
  pose: (t, c, a) => flow(M(a.side, [[0, {}],
    [0.55, { arm: [-0.9, 0.9, 0.2], elbow: -1.9, oarm: [0.8, 0, -0.6], oelbow: -1.2, torso: [0.35, -0.5, 0.1], hips: [0.1, -0.2, 0], head: [-0.5, 0.35, 0], lift: -1.5, push: -0.9, foot: [0, 0, 0.9], ofoot: [0, 0, -1.4], jaw: 0.4 }],
    [0.72, { arm: [-0.95, 0.9, 0.2], elbow: -2.0, oarm: [0.95, 0, -0.6], oelbow: -1.3, torso: [0.42, -0.6, 0.1], hips: [0.1, -0.25, 0], head: [-0.55, 0.4, 0], lift: -1.75, push: -1.1, foot: [0, 0, 0.9], ofoot: [0, 0, -1.4], jaw: 0.5 }],
    [1.0, { arm: [-1.1, 0.7, 0.1], elbow: -1.8, oarm: [0.7, 0, -0.7], oelbow: -1.1, torso: [0.6, -0.62, 0.05], hips: [0.16, -0.2, 0], head: [-0.7, 0.45, 0], lift: -1.0, push: 0.9, jaw: 0.8 }, 'in'],
    [2.3, { arm: [-1.1, 0.7, 0.1], elbow: -1.8, oarm: [0.7, 0, -0.7], oelbow: -1.1, torso: [0.6, -0.62, 0.05], hips: [0.16, -0.2, 0], head: [-0.7, 0.45, 0], lift: -1.0, push: 0.9, jaw: 0.8 }],
    [2.6, { arm: [-0.4, 0.2, 0.8], elbow: -0.7, oarm: [-0.5, 0, -0.9], oelbow: -0.6, torso: [-0.3, 0.2, 0], hips: [-0.12, 0, 0], head: [-0.1, 0, 0], lift: -1.7, push: -0.8, foot: [0, 0, 1.2] }], [3.3, {}]]), t),
  events: [[0.75, (c) => c.fx('charge', {})], [2.35, (c) => c.fx('skid', {})]],
};

// ---------- agarrão ----------
const GRAB_HIT = 4.4, GRAB_MISS = 2.0;
const GRAB = {
  id: 'grab', name: 'Agarrão', dur: GRAB_HIT, trackUntil: 0.72, turnMul: 2, grab: true,
  defaults: { enabled: true, damage: 60, reach: 4, splash: 18, missDamage: 20, cooldown: 10, minRange: 0, maxRange: 12, weight: 1.6 },
  lunge: (t) => (t > 0.64 && t < 0.94 ? 13 : 0),
  pose(t, c, a) {
    const reach = [[0, {}],
      [0.6, { armR: [0.7, 0, 0.8], elbowR: -1.4, armL: [-0.7, 0, -0.3], elbowL: -1, torso: [-0.05, 0.62, 0], hips: [0, 0.25, 0], lift: -0.7, push: -0.6, head: [-0.1, -0.5, 0] }],
      [0.94, { armR: [-1.3, -0.1, -0.05], elbowR: 0, armL: [0.6, 0, -0.5], elbowL: -1, torso: [0.62, -0.4, 0], hips: [0.15, -0.2, 0], lift: -2, push: 1.2, head: [-0.2, 0.3, 0], jaw: 0.5, sL: [0, 0, 1.2] }, 'in'],
      [1.12, { armR: [-1.15, -0.1, -0.35], elbowR: -0.3, armL: [0.65, 0, -0.5], elbowL: -1, torso: [0.64, -0.55, 0], hips: [0.15, -0.25, 0], lift: -2.05, push: 1.2, head: [-0.2, 0.35, 0], jaw: 0.4, sL: [0, 0, 1.2] }, 'out']];
    if (a.dur < 3) return flow([...reach, [GRAB_MISS, {}]], t); // errou
    const p = flow([...reach,
      [1.75, { armR: [-2.5, 0, 0.35], elbowR: -0.95, armL: [-0.4, 0, -0.9], elbowL: -1.2, torso: [-0.24, 0.2, 0], lift: 0.1, head: [-0.55, -0.15, 0], jaw: 0.9 }],
      [2.35, { armR: [-2.7, 0, 0.42], elbowR: -1.1, armL: [-0.5, 0, -1], elbowL: -1.3, torso: [-0.3, 0.25, 0], lift: 0.15, head: [-0.62, -0.2, 0], jaw: 1.05 }],
      [2.68, { armR: [-3.15, 0, 0.35], elbowR: -0.8, armL: [-1, 0, -0.8], elbowL: -1, torso: [-0.52, 0.35, 0], hips: [-0.12, 0.1, 0], lift: 0.35, push: -0.7, head: [-0.3, -0.2, 0], jaw: 0.7 }],
      [2.92, { armR: [-1.2, 0, -0.45], elbowR: 0, armL: [0.7, 0, -0.7], elbowL: -0.9, torso: [0.7, -0.25, 0], hips: [0.18, -0.1, 0], lift: -2.2, push: 1.1, head: [-0.3, 0.2, 0], jaw: 0.3 }, 'in'],
      [3.5, { armR: [-1.1, 0, -0.45], elbowR: -0.2, armL: [0.6, 0, -0.7], elbowL: -0.9, torso: [0.62, -0.22, 0], hips: [0.16, -0.1, 0], lift: -2, push: 1, head: [-0.25, 0.2, 0] }], [GRAB_HIT, {}]], t);
    if (t > 1.7 && t < 2.6 && p.armR) { const k = Math.sin(t * 34) * 0.14; p.armR = [p.armR[0] + k, p.armR[1], p.armR[2] + k * 0.5]; } // sacode quem está na mão
    return p;
  },
  events: [[0.98, (c) => {
    const A = c.A, s = c.S.scale, hand = c.socketPos('handR'); let got = null, bd = Infinity;
    for (const t of c.targets()) {
      const p = t.character.position; if (!t.life.alive || t.character.heldBy) continue;
      const sx = hand.x - c.st.pos.x, sz = hand.z - c.st.pos.z, su = THREE.MathUtils.clamp(((p.x - c.st.pos.x) * sx + (p.z - c.st.pos.z) * sz) / (sx * sx + sz * sz || 1), 0.3, 1); // vale o caminho todo do braço
      const d = Math.hypot(p.x - c.st.pos.x - sx * su, p.z - c.st.pos.z - sz * su); if (d > A.reach * s || p.y - hand.y > 4 * s || hand.y - p.y > 3.5 * s) continue;
      if (t.fighter?.iframes > 0) { c.fx('evade', { t: t.id }); continue; }
      if (d < bd) { bd = d; got = t; }
    }
    if (got && c.grabber.take(got.character, { life: got.life, fighter: got.fighter })) { c.st.attack.data.got = got; c.fx('grab', { t: got.id }); } else {
      const at = ground(hand.clone()); c.hitArea(at, 3.8 * s, A.missDamage, { up: 6, knock: 12, stun: 0.5 }); c.fx('grabMiss', { at: at3(at) }); c.endAt(GRAB_MISS);
    }
  }], [2.9, (c) => {
    const got = c.st.attack.data.got; if (!got) return;
    const A = c.A, s = c.S.scale, at = ground(c.socketPos('handR').clone()); c.grabber.drop({ x: 0, y: -30, z: 0 }); got.character.position.y = at.y + 0.05; c.fx('drop', { t: got.id });
    if (got.life.alive) c.hurt(got, A.damage, Math.sin(c.st.facing) * 8, Math.cos(c.st.facing) * 8, 7, 1.4); // quem estava na mão: dano cheio
    c.hitArea(at, 6 * s, A.splash, { up: 7, knock: 14, stun: 0.6, exclude: got }); c.fx('gslam', { at: at3(at) });
  }]],
};

// ---------- à distância ----------
const aimAt = (c, dt, rate = 6, lead = 0) => { const tg = c.target; if (!tg) return; const p = lead ? c.lead(tg, lead) : tg.character.position, k = 1 - Math.exp(-rate * dt), a = c.st.aim; a.x += (p.x - a.x) * k; a.z += (p.z - a.z) * k; a.y += (Math.max(p.y + 0.6, terrainHeight(p.x, p.z) + 0.4) - a.y) * k; };
const shot = (kind, from) => (c) => { const A = c.A; c.shoot({ from: c.socketPos(from), to: c.st.aim.clone(), speed: A.speed, radius: A.radius * Math.sqrt(c.S.scale), damage: A.damage, kind }); };
const BOULDER = {
  id: 'boulder', name: 'Pedregulho', dur: 2.35, trackUntil: 1.35, turnMul: 1.6,
  defaults: { enabled: true, damage: 34, radius: 5.5, speed: 48, cooldown: 6, minRange: 13, maxRange: 80, weight: 2 },
  update(c, t, dt) { if (t < 1.36) aimAt(c, dt, 7, 0.35); },
  pose: (t, c, a) => flow(M(a.side, [[0, {}],
    [0.42, { arm: [-0.75, 0, 0.1], elbow: -0.15, oarm: [0.5, 0, -0.6], oelbow: -0.8, torso: [0.78, -0.3, 0.1], hips: [0.2, -0.1, 0], head: [-0.7, 0.2, 0], lift: -2.3, push: 0.5, foot: [0.2, 0, -0.8] }],
    [0.62, { arm: [-0.85, 0, 0], elbow: -0.45, oarm: [0.5, 0, -0.7], oelbow: -0.9, torso: [0.74, -0.25, 0.1], hips: [0.2, -0.1, 0], head: [-0.7, 0.2, 0], lift: -2.35, push: 0.4, foot: [0.2, 0, -0.8] }],
    [1.12, { arm: [-2.9, 0, 0.5], elbow: -1.35, oarm: [-1.1, 0, -0.4], oelbow: -0.5, torso: [-0.4, 0.7, 0.1], hips: [-0.1, 0.3, 0], head: [-0.1, -0.6, 0], lift: -0.3, push: -1, sway: 0.7, foot: [0.2, 0, -1.3], jaw: 0.5 }],
    [1.26, { arm: [-3.0, 0, 0.55], elbow: -1.5, oarm: [-1.2, 0, -0.4], oelbow: -0.45, torso: [-0.46, 0.78, 0.1], hips: [-0.1, 0.34, 0], head: [-0.1, -0.65, 0], lift: -0.35, push: -1.1, sway: 0.8, foot: [0.2, 0, -1.3], jaw: 0.6 }],
    [1.46, { arm: [-1.6, 0, 0.1], elbow: -0.05, oarm: [0.8, 0, -0.5], oelbow: -1.1, torso: [0.45, -0.7, 0], hips: [0.12, -0.3, 0], head: [-0.3, 0.5, 0], lift: -1.1, push: 1.3, sway: -0.4, ofoot: [0, 0, 1.2], jaw: 0.9 }, 'in'],
    [1.66, { arm: [-0.7, 0, -0.5], elbow: -0.2, oarm: [0.9, 0, -0.6], oelbow: -1.1, torso: [0.6, -0.95, 0], hips: [0.14, -0.4, 0], head: [-0.4, 0.6, 0], lift: -1.4, push: 1.4, sway: -0.4, ofoot: [0, 0, 1.2] }, 'out'], [2.35, {}]]), t),
  events: [[0.52, (c) => c.fx('dig', { at: at3(ground(c.socketPos(c.st.attack.side > 0 ? 'handR' : 'handL'))) })], [1.42, (c) => shot('rock', c.st.attack.side > 0 ? 'handR' : 'handL')(c)]],
  render(view, c, t) { if (t < 0.5 || t > 1.42) return; const o = view.boulder(c), k = 0.35 + 0.65 * Math.min(1, (t - 0.5) / 0.25); o.visible = true; o.rotation.set(t * 0.7, t * 0.4, 0);
    if (t < 1.2 && Math.random() < 0.6) view.fx.smoke.emit({ pos: o.position.clone().add(new THREE.Vector3(rnd(-1.4, 1.4), -1, rnd(-1.4, 1.4))), vel: new THREE.Vector3(rnd(-1, 1), -3, rnd(-1, 1)), life: rnd(0.5, 0.9), size: [0.5, 1.8], ramp: RAMPS.smoke, alpha: 0.5, drag: 0.6, buoyancy: -9 }); // torrões caindo
    c.socketPos(c.st.attack.side > 0 ? 'handR' : 'handL', o.position); o.position.y += 0.6 * c.S.scale; o.scale.setScalar(1.9 * k * Math.sqrt(c.S.scale)); view.tele(c, 1).set(c.st.aim.x, c.st.aim.z, c.attackSettings.boulder.radius * Math.sqrt(c.S.scale), (t - 0.5) / 0.92, 0xff7a30); },
};
const BLAST = {
  id: 'blast', name: 'Bola de magma', skill: true, dur: 3.1, trackUntil: 2.0, turnMul: 1.2,
  defaults: { enabled: true, damage: 44, radius: 6.5, speed: 46, cooldown: 10, minRange: 10, maxRange: 80, weight: 1.8, extra: 2 },
  update(c, t, dt) { if (t < 1.62) aimAt(c, dt, 6); else if (c.st.enraged && t < 2.4) aimAt(c, dt, 9, 0.35); },
  pose(t) {
    const j = t > 0.5 && t < 1.6 ? Math.sin(t * 46) * 0.018 * t : 0;
    return flow([[0, {}],
      [0.5, { head: [-0.75, 0, 0], jaw: 0.4, torso: [-0.3, 0, 0], hips: [-0.08, 0, 0], lift: -0.1, push: -0.5, armL: [0.2, 0, -0.7], armR: [0.2, 0, 0.7], elbowL: -0.9, elbowR: -0.9 }],
      [1.5, { head: [-0.6 + j, 0, 0], jaw: 0.95, torso: [-0.44 + j, 0, 0], hips: [-0.12, 0, 0], lift: -0.35, push: -0.9, armL: [0.5, 0, -0.95], armR: [0.5, 0, 0.95], elbowL: -1.2, elbowR: -1.2 }],
      [1.68, { head: [0.12, 0, 0], jaw: 1.1, torso: [0.36, 0, 0], hips: [0.1, 0, 0], lift: -1.2, push: 0.9, armL: [0.75, 0, -0.7], armR: [0.75, 0, 0.7], elbowL: -0.5, elbowR: -0.5 }, 'in'],
      [2.4, { head: [0, 0, 0], jaw: 0.9, torso: [0.3, 0, 0], hips: [0.08, 0, 0], lift: -1, push: 0.7, armL: [0.6, 0, -0.65], armR: [0.6, 0, 0.65], elbowL: -0.6, elbowR: -0.6 }], [3.1, {}]], t);
  },
  events: [[1.62, shot('magma', 'mouth')], [2.0, (c) => { if (c.st.enraged && c.A.extra >= 1) shot('magma', 'mouth')(c); }], [2.36, (c) => { if (c.st.enraged && c.A.extra >= 2) shot('magma', 'mouth')(c); }]],
  render(view, c, t) {
    if (t < 0.4 || t > 1.64) return; const k = THREE.MathUtils.clamp((t - 0.4) / 1.2, 0, 1), orb = view.orb(c), m = c.socketPos('mouth', orb.position); orb.visible = true;
    orb.scale.setScalar((0.3 + k * 1.3) * Math.sqrt(c.S.scale) * (1 + Math.sin(t * 40) * 0.06)); view.mouthLight(c, m, 60 + 380 * k);
    if (Math.random() < 0.6 + k) { const a = rnd(0, P * 2), b = rnd(-1, 1), R = rnd(4, 8) * c.S.scale * 0.6, p = new THREE.Vector3(m.x + Math.cos(a) * R, m.y + b * R * 0.6, m.z + Math.sin(a) * R); view.fx.embers.emit({ pos: p, vel: m.clone().sub(p).multiplyScalar(2.2), life: 0.45, size: [0.35, 0.9], ramp: RAMPS.fireHot, alpha: 1, drag: 0, ground: false }); }
    view.tele(c, 1).set(c.st.aim.x, c.st.aim.z, c.attackSettings.blast.radius * Math.sqrt(c.S.scale), k, 0xff3a10);
  },
};

// ---------- só na fúria ----------
const B0 = 1.05, B1 = 3.3;
const beamEnd = (c, out) => { const st = c.st, m = c.socketPos('mouth'), d = THREE.MathUtils.clamp(Math.hypot(st.aim.x - st.pos.x, st.aim.z - st.pos.z), 16 * c.S.scale, 48 * c.S.scale); out.copy(ground(fwd(st, d))); return m; };
const BEAM = {
  id: 'beam', name: 'Jato de lava (fúria)', skill: true, dur: 4.1, trackUntil: B1, turnMul: 0.36, phase: 2,
  defaults: { enabled: true, damage: 9, width: 2.4, tick: 0.2, hits: 4, cooldown: 16, minRange: 8, maxRange: 48, weight: 2.4 },
  update(c, t, dt) {
    if (t < B1) aimAt(c, dt, 2.2); if (t < B0 || t > B1) return; const d = c.st.attack.data; if ((d.k = (d.k || 0) - dt) > 0) return; d.k = c.A.tick;
    const e = new THREE.Vector3(), m = beamEnd(c, e), ax = e.clone().sub(m), l2 = ax.lengthSq(), w = c.A.width * c.S.scale;
    for (const v of c.targets()) { if (!v.life.alive || v.character.heldBy || v.fighter?.iframes > 0) continue; const q = v.character.position.clone(); q.y += 1; const u = THREE.MathUtils.clamp(q.clone().sub(m).dot(ax) / l2, 0, 1), n = m.clone().addScaledVector(ax, u); if (n.distanceTo(q) > w + 0.4) continue; d.n ||= {}; if ((d.n[v.id] = (d.n[v.id] || 0) + 1) > c.A.hits) continue; /* limite de toques: dá para escapar */ const nx = q.x - n.x, nz = q.z - n.z, h = Math.hypot(nx, nz) || 1; c.hurt(v, c.A.damage, nx / h * 11, nz / h * 11, 3, 0.15); }
  },
  pose(t) {
    const j = t > B0 && t < B1 ? Math.sin(t * 60) * 0.02 : 0;
    return flow([[0, {}],
      [0.55, { head: [-0.8, 0, 0], jaw: 0.6, torso: [-0.4, 0, 0], hips: [-0.1, 0, 0], lift: -0.3, push: -0.7, armL: [0.4, 0, -0.9], armR: [0.4, 0, 0.9], elbowL: -1, elbowR: -1 }],
      [0.92, { head: [-0.85, 0, 0], jaw: 0.8, torso: [-0.5, 0, 0], hips: [-0.12, 0, 0], lift: -0.35, push: -0.9, armL: [0.5, 0, -1], armR: [0.5, 0, 1], elbowL: -1.1, elbowR: -1.1 }],
      [B0 + 0.06, { head: [0.05 + j, 0, 0], jaw: 1.15, torso: [0.12 + j, 0, 0], hips: [0.05, 0, 0], lift: -1.1, push: 0.8, armL: [-0.55, 0, -0.75], armR: [-0.55, 0, 0.75], elbowL: -0.35, elbowR: -0.35, sL: [-0.6, 0, 0.6], sR: [0.6, 0, -0.6] }, 'in'],
      [B1, { head: [0 + j, 0, 0], jaw: 1.1, torso: [0.1 + j, 0, 0], hips: [0.05, 0, 0], lift: -1.0, push: 0.4, armL: [-0.6, 0, -0.8], armR: [-0.6, 0, 0.8], elbowL: -0.4, elbowR: -0.4, sL: [-0.6, 0, 0.6], sR: [0.6, 0, -0.6] }], [4.1, {}]], t);
  },
  events: [[B0, (c) => c.fx('beam', {})]],
  render(view, c, t, dt) {
    const s = c.S.scale, m = c.socketPos('mouth');
    if (t > 0.2 && t < B0) { const o = view.orb(c); o.visible = true; o.position.copy(m); o.scale.setScalar((0.15 + (t - 0.2) * 0.75) * s); view.mouthLight(c, m, 200); }
    if (t < B0 || t > B1) return; const e = new THREE.Vector3(); beamEnd(c, e); const ax = e.clone().sub(m), L = ax.length(), dir = ax.clone().divideScalar(L), q = view.fx.settings.quality ?? 1;
    const o = view.orb(c); o.visible = true; o.position.copy(m); o.scale.setScalar((0.42 + Math.sin(t * 50) * 0.05) * s); view.mouthLight(c, m, 420); { const d = c.st.attack.data; if ((d.fl = (d.fl || 0) - dt) <= 0) { d.fl = 0.09; view.fx.flash(e.clone().setY(e.y + 0.4), 1.3 * s, new THREE.Color(2.2, 0.8, 0.15), 0.12); } } view.beam(c, m, e, 0.95 * s * Math.min(1, (t - B0) / 0.12, (B1 - t) / 0.15 + 0.05));
    for (let i = 0, n = 170 * dt * q; i < n; i++) { const u = Math.random(); view.fx.fire.emit({ pos: m.clone().addScaledVector(ax, u).add(new THREE.Vector3(rnd(-0.4, 0.4), rnd(-0.4, 0.4), rnd(-0.4, 0.4))), vel: dir.clone().multiplyScalar(rnd(34, 48)), life: rnd(0.12, 0.26), size: [rnd(0.9, 1.5) * s, rnd(1.4, 2.2) * s], ramp: LAVA, drag: 0, buoyancy: 0 }); }
    for (let i = 0, n = 70 * dt * q; i < n; i++) { const a = rnd(0, P * 2), v = rnd(3, 11); view.fx.embers.emit({ pos: e.clone().setY(e.y + 0.3), vel: new THREE.Vector3(Math.cos(a) * v, rnd(5, 14), Math.sin(a) * v), life: rnd(0.5, 1.1), size: [0.4, 0.1], ramp: RAMPS.ember, drag: 0.3, buoyancy: -16 }); if (i % 3 === 0) view.fx.fire.emit({ pos: e.clone(), vel: new THREE.Vector3(Math.cos(a) * 3, rnd(3, 9), Math.sin(a) * 3), life: rnd(0.4, 0.8), size: [1.6 * s, 0.5], ramp: LAVA, drag: 0.8, buoyancy: 2 }); }
    const d = c.st.attack.data; if ((d.sc = (d.sc || 0) - dt) <= 0) { d.sc = 0.16; view.scorch(e.x, e.z, 2.2 * s, 14, { dark: 0.6, max: 4, glow: 2.6 }); } view.shake.impulse(dt * 1.6 * Math.max(0, 1 - view.camera.position.distanceTo(c.st.pos) / 80));
  },
};
const GEYSER = {
  id: 'geyser', name: 'Gêiseres (fúria)', skill: true, dur: 3.6, trackUntil: 0.5, phase: 2, any: true,
  defaults: { enabled: true, damage: 30, radius: 4, delay: 0.95, count: 5, cooldown: 14, minRange: 0, maxRange: 70, weight: 2.2 },
  pose(t) {
    const pump = (a, b) => (t > a && t < b ? Math.sin((t - a) / (b - a) * P) : 0), k = pump(1.05, 1.35) + pump(1.6, 1.9) + pump(2.15, 2.45), T = t > 0.75 && t < 2.8 ? Math.sin(t * 48) * 0.015 : 0;
    return flow([[0, {}], [0.45, { armL: [-2.6, 0, -0.5], armR: [-2.6, 0, 0.5], elbowL: -1.2, elbowR: -1.2, torso: [-0.45, 0, 0], head: [-0.4, 0, 0], lift: 0.2, push: -0.6, jaw: 0.9 }],
      [0.68, { armL: [-0.85, 0, -0.1], armR: [-0.85, 0, 0.1], elbowL: -0.1, elbowR: -0.1, torso: [0.8, 0, 0], hips: [0.2, 0, 0], head: [-0.8, 0, 0], lift: -2.6, push: 0.7, jaw: 0.3 }, 'in'],
      [2.85, { armL: [-0.85 + k * 0.1, 0, -0.1], armR: [-0.85 + k * 0.1, 0, 0.1], elbowL: -0.25 - k * 0.3, elbowR: -0.25 - k * 0.3, torso: [0.76 + T + k * 0.08, 0, 0], hips: [0.2, 0, 0], head: [-0.85 + T, 0, 0], lift: -2.5 - k * 0.25, push: 0.7, jaw: 0.4 + k * 0.5 }], [3.6, {}]], t);
  },
  events: [[0.66, (c) => c.fx('dig', { at: at3(ground(fwd(c.st, 6 * c.S.scale))), big: 1 })], ...[0.95, 1.5, 2.05].map((t0, w) => [t0, (c) => {
    const A = c.A, s = Math.sqrt(c.S.scale), n = Math.round(A.count);
    for (const v of c.targets()) { const d = v.life.alive ? Math.hypot(v.character.position.x - c.st.pos.x, v.character.position.z - c.st.pos.z) : 1e9; if (d > c.S.aggroRange) continue; const p = c.lead(v, A.delay * 0.7); c.zone({ x: p.x, z: p.z, r: A.radius * s, delay: A.delay, damage: A.damage }); const a0 = rnd(0, P * 2); for (let i = 1; i < n; i++) { const a = a0 + i * P * 2 / (n - 1), R = (A.radius * 1.9 + w * 1.4) * s; c.zone({ x: p.x + Math.cos(a) * R, z: p.z + Math.sin(a) * R, r: A.radius * 0.8 * s, delay: A.delay + 0.12 * i, damage: A.damage }); } }
  }])],
};

// ---------- cenas ----------
const ROAR = {
  id: 'roar', name: 'Rugido', skill: true, dur: 2.8, trackUntil: 0.5, auto: false,
  defaults: { enabled: true, radius: 16, push: 14, cooldown: 0, minRange: 0, maxRange: 0, weight: 0 },
  pose(t) {
    const j = t > 0.85 && t < 2.2 ? Math.sin(t * 50) * 0.03 : 0;
    return flow([[0, {}],
      [0.55, { torso: [0.62, 0, 0], hips: [0.15, 0, 0], head: [0.25, 0, 0], jaw: 0, armL: [-0.7, 0, 0.35], armR: [-0.7, 0, -0.35], elbowL: -1.7, elbowR: -1.7, lift: -2.1, push: -0.2 }],
      [0.85, { torso: [-0.5 + j, 0, 0], hips: [-0.12, 0, 0], head: [-0.8 + j, 0, 0], jaw: 1.1, armL: [-0.35, 0, -1.25], armR: [-0.35, 0, 1.25], elbowL: -0.6, elbowR: -0.6, lift: 0.15, push: 0.3, sL: [-0.4, 0, 0], sR: [0.4, 0, 0] }, 'in'],
      [2.15, { torso: [-0.42 + j, 0.1, 0], hips: [-0.1, 0, 0], head: [-0.72 + j, 0.12, 0], jaw: 1.05, armL: [-0.45, 0, -1.3], armR: [-0.45, 0, 1.3], elbowL: -0.8, elbowR: -0.8, lift: 0, push: 0.3, sL: [-0.4, 0, 0], sR: [0.4, 0, 0] }], [2.8, {}]], t);
  },
  events: [[0.84, (c) => { const A = c.A, s = c.S.scale; c.hitArea(c.st.pos, A.radius * s, 0, { falloff: 0.3, up: 4, knock: A.push, stun: 0.35, height: 8 }); c.fx('roar', { r: r2(A.radius * s) }); }]],
};
const KNEEL = {
  id: 'kneel', name: 'De joelhos (barra quebrada)', dur: 2.9, trackUntil: 0, auto: false,
  defaults: { enabled: true, cooldown: 0 },
  start(c) { c.st.attack.dur = Math.max(1.2, c.S.breakRest || 1.2); },
  pose(t, c, a) {
    const D = a.dur, b = Math.sin(t * 5) * 0.04;
    return flow([[0, {}], [0.22, { torso: [-0.35, 0.3, 0.1], head: [-0.5, 0.2, 0], armL: [-0.5, 0, -1], armR: [0.2, 0, 0.9], elbowL: -0.5, elbowR: -0.5, lift: -0.4, push: -0.9, jaw: 0.8 }, 'out'],
      [0.62, { torso: [0.55, -0.1, 0.1], hips: [0.1, 0, 0], head: [0.3, 0, 0.1], armL: [-0.9, 0, 0.1], armR: [-0.35, 0, 0.25], elbowL: -0.1, elbowR: -0.7, lift: -3.0, push: -0.2, jaw: 0.4, sR: [0.2, 0, -2.2] }, 'in'],
      [D - 0.6, { torso: [0.5 + b, -0.1, 0.1], hips: [0.1, 0, 0], head: [0.2 - b, 0, 0.1], armL: [-0.85, 0, 0.1], armR: [-0.4, 0, 0.25], elbowL: -0.15, elbowR: -0.8, lift: -2.9 - b, push: -0.2, jaw: 0.5, sR: [0.2, 0, -2.2] }], [D, {}]], t);
  },
  events: [[0.6, (c) => c.fx('dig', { at: at3(ground(c.st.pos.clone())), big: 1 })]],
};
// lava: mais funda que o fogo dos poderes (as chamas somadas não viram um borrão branco)
export const LAVA = [new THREE.Color(1.3, 0.42, 0.06), new THREE.Color(0.75, 0.14, 0.012), new THREE.Color(0.2, 0.02, 0.002)];
export const COLOSSUS_ATTACKS = [PUNCH, SLAM, BLAST, GRAB, ROAR, FLURRY, SWEEP, STOMP, TRAMPLE, LEAP, RUSH, BOULDER, BEAM, GEYSER, KNEEL];
