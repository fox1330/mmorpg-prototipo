import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { track } from './boss.js';
import { RAMPS } from '../powers/particles.js';

// ---------------------------------------------------------------------------
// Colosso de Magma: gigante de rocha vulcânica (~12 m) com rachaduras de lava. Agressivo.
// Ataques:
//   punch  golpe comum (alterna os braços), cone na frente
//   slam   pancada no chão com os dois punhos: dano em área (círculo avisa onde vai cair)
//   blast  carrega uma bola de magma na boca e dispara no alvo (marca no chão mostra onde)
//   grab   pega o jogador (combat/grab.js), levanta e bate ele contra o chão
//   roar   rugido (entrada e fúria): empurra quem está perto
// Animações procedurais (temporárias, como as do resto do jogo).
// ---------------------------------------------------------------------------

const P = Math.PI;
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- modelo ----------
// rocha: desloca os vértices de forma consistente (mesma posição = mesmo deslocamento, sem rachar)
function rock(geo, amt = 0.12, seed = 1) {
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const h = Math.sin(v.x * 12.9898 + v.y * 78.233 + v.z * 37.719 + seed * 4.1) * 43758.5453;
    const n = (h - Math.floor(h)) * 2 - 1;
    v.multiplyScalar(1 + n * amt);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function build() {
  const stone = new THREE.MeshStandardMaterial({ color: 0x4a3d34, roughness: 0.95, metalness: 0.05, flatShading: true });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x2c2420, roughness: 1, flatShading: true });
  const lava = new THREE.MeshStandardMaterial({ color: 0x2a0a00, emissive: 0xff5212, emissiveIntensity: 3, roughness: 0.6, flatShading: true });
  const eye = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 2.4, 0.6) });
  const horn = new THREE.MeshStandardMaterial({ color: 0x0f0c0b, roughness: 0.7, flatShading: true });

  const mk = (geo, mat, parent, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.scale.set(sx, sy, sz);
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const ball = (r, seed, amt = 0.14) => rock(new THREE.IcosahedronGeometry(r, 1), amt, seed);
  const G = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

  const root = new THREE.Group();
  root.rotation.order = 'YXZ'; // cair para frente depois de virar
  const hips = G(root, 0, 5.2, 0);
  mk(ball(1.6, 2), stone, hips, 0, 0.2, 0, 1.5, 1, 1.2);

  // pernas: pivô no quadril, joelho, pé
  const legs = {};
  for (const [s, x] of [['L', -1.55], ['R', 1.55]]) {
    const leg = G(hips, x, 0, 0);
    mk(ball(1, 3 + x), stone, leg, 0, -1.3, 0, 0.95, 1.6, 0.95);
    mk(ball(0.35, 7 + x), lava, leg, x * 0.2, -1.2, 0.75, 1, 1.6, 0.5);
    const knee = G(leg, 0, -2.6, 0);
    mk(ball(0.85, 5 + x), stone, knee, 0, -1.2, 0, 0.9, 1.5, 0.9);
    const foot = G(knee, 0, -2.25, 0.3);
    mk(ball(1, 9 + x), stoneDark, foot, 0, 0, 0.2, 1.05, 0.42, 1.45);
    legs['leg' + s] = leg; legs['knee' + s] = knee; legs['foot' + s] = foot;
  }

  // tronco (corcunda para frente)
  const torsoBase = 0.38;
  const torso = G(hips, 0, 0, 0);
  torso.rotation.x = torsoBase;
  mk(ball(1, 11), stone, torso, 0, 1.2, 0.3, 2.4, 1.9, 2.0);       // barriga
  mk(ball(1, 13), stone, torso, 0, 3.2, 0, 3.3, 2.5, 2.4);         // peito
  // rachaduras de lava no peito e nas costas
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * P * 1.6 - P * 0.8;
    mk(ball(0.3, 20 + i, 0.3), lava, torso, Math.sin(a) * 2.6, 2.4 + (i % 3) * 0.8, Math.cos(a) * 1.9, 1, 2.4, 0.35).rotation.z = a * 0.4;
  }
  mk(ball(0.7, 31, 0.25), lava, torso, 0, 3.0, 2.05, 1.6, 1.2, 0.5); // núcleo no peito
  // espinhos nas costas
  for (let i = 0; i < 6; i++) {
    const c = mk(new THREE.ConeGeometry(0.55, 2.4 - i * 0.2, 5), horn, torso, (i % 2 ? 0.9 : -0.9) * (1 - i * 0.1), 4.4 - i * 0.65, -2.0 + i * 0.05);
    c.rotation.x = -0.9;
  }
  // ombros
  mk(ball(1.5, 41), stoneDark, torso, -3.1, 4.3, 0.1, 1.1, 1, 1.1);
  mk(ball(1.5, 43), stoneDark, torso, 3.1, 4.3, 0.1, 1.1, 1, 1.1);

  // braços (pivô no ombro): braço, cotovelo, antebraço grosso, punho
  const arms = {};
  const sockets = {};
  for (const [s, x] of [['L', -3.3], ['R', 3.3]]) {
    const arm = G(torso, x, 4.2, 0.2);
    mk(ball(1, 50 + x), stone, arm, 0, -1.6, 0, 0.95, 1.8, 0.95);
    const elbow = G(arm, 0, -3.2, 0);
    mk(ball(1, 55 + x), stone, elbow, 0, -1.5, 0, 1.15, 1.75, 1.15);
    mk(ball(0.32, 57 + x, 0.3), lava, elbow, 0, -1.4, 1.05, 0.8, 2.2, 0.45);
    const hand = G(elbow, 0, -3.1, 0);
    mk(ball(1.35, 60 + x), stoneDark, hand, 0, 0, 0.1, 1.05, 1, 1.1);
    for (let f = 0; f < 3; f++) mk(ball(0.45, 62 + f + x), stone, hand, (f - 1) * 0.6, -0.85, 0.75, 1, 1.4, 1);
    arms['arm' + s] = arm; arms['elbow' + s] = elbow;
    sockets['hand' + s] = G(hand, 0, -0.9, 0.7);
  }

  // cabeça: chifres, olhos de brasa e mandíbula que abre
  const head = G(torso, 0, 5.1, 1.3);
  mk(ball(1, 71), stone, head, 0, 0.45, 0.55, 1.55, 1.25, 1.6);
  mk(ball(0.6, 73), stoneDark, head, 0, 1.0, 1.5, 2.3, 0.5, 0.8);     // testa
  for (const s of [-1, 1]) {
    const h1 = mk(new THREE.ConeGeometry(0.45, 2.6, 6), horn, head, s * 1.25, 1.2, 0.2);
    h1.rotation.set(-0.5, 0, -s * 1.0);
    mk(new THREE.SphereGeometry(0.2, 10, 8), eye, head, s * 0.55, 0.75, 2.05);
  }
  const jaw = G(head, 0, -0.05, 0.25);
  mk(ball(1, 77), stoneDark, jaw, 0, -0.45, 0.75, 1.3, 0.55, 1.25);
  for (let i = 0; i < 5; i++) {
    const t = mk(new THREE.ConeGeometry(0.16, 0.6, 4), horn, jaw, -0.8 + i * 0.4, 0.05, 1.75 - Math.abs(i - 2) * 0.15);
    t.rotation.x = 0;
  }
  const mouthGlow = mk(ball(0.5, 79, 0.2), lava, head, 0, -0.1, 1.2, 1.6, 0.5, 1.2);
  sockets.mouth = G(head, 0, -0.15, 2.2);
  sockets.footL = legs.footL; sockets.footR = legs.footR;

  const parts = { hips, torso, head, jaw, ...arms, ...legs };
  const REST = {};
  for (const [k, o] of Object.entries(parts)) REST[k] = o.rotation.clone();
  const HIPS_Y = hips.position.y;

  // aplica a pose (somada ao descanso)
  function apply(p) {
    for (const [k, o] of Object.entries(parts)) {
      const r = REST[k], v = p[k];
      if (Array.isArray(v)) o.rotation.set(r.x + v[0], r.y + v[1], r.z + v[2]);
      else if (typeof v === 'number') o.rotation.set(r.x + v, r.y, r.z);
      else o.rotation.copy(r);
    }
    hips.position.y = HIPS_Y + (p.lift || 0);
    root.rotation.x = p.fall || 0;
    root.position.y += p.sink || 0;
  }

  return { root, parts, sockets, apply, mats: { stone, lava, eye }, mouthGlow };
}

// ---------- poses ----------
function locomotion(st, spd) {
  const ph = st.phase;
  const m = Math.min(1, spd / 3);
  const br = Math.sin(st.t * (st.enraged ? 3.2 : 1.6)) * (st.enraged ? 0.06 : 0.035);
  const s = Math.sin(ph), c = Math.cos(ph);
  return {
    legL: [s * 0.5 * m, 0, 0], legR: [-s * 0.5 * m, 0, 0],
    kneeL: Math.max(0, -c) * 0.9 * m + 0.08, kneeR: Math.max(0, c) * 0.9 * m + 0.08,
    torso: [br + Math.abs(s) * 0.05 * m, s * 0.1 * m, s * 0.05 * m],
    armL: [-s * 0.4 * m - 0.3 - br, 0, -0.18], armR: [s * 0.4 * m - 0.3 - br, 0, 0.18],
    elbowL: -0.4 - br * 2, elbowR: -0.4 - br * 2,
    head: [-0.3 - br, Math.sin(st.t * 0.4) * 0.12, 0], jaw: st.enraged ? 0.12 + Math.max(0, br) * 2 : 0.04,
    lift: -Math.abs(c) * 0.3 * m - 0.12,
  };
}

function deathPose(t, base) {
  const k = Math.min(1, t / 1.2), f = Math.min(1, Math.max(0, (t - 1.0) / 1.3));
  const fall = f * f * 1.45;
  return {
    ...base,
    kneeL: 1.3 * k, kneeR: 1.1 * k, legL: [-0.7 * k, 0, 0], legR: [-0.5 * k, 0, 0],
    torso: [0.4 * k, 0, 0.1 * k], head: [0.3 * k, 0, 0.2 * k], jaw: 0.5 * k,
    armL: [-1.2 * f, 0, -0.4], armR: [-1.4 * f, 0, 0.4], elbowL: -0.3, elbowR: -0.3,
    lift: -2.2 * k, fall, sink: t > 15 ? -(t - 15) * 3 : 0,
  };
}

// ---------- ataques ----------
const armOf = (side) => (side > 0 ? ['armR', 'elbowR', 'armL'] : ['armL', 'elbowL', 'armR']);
const fwd = (st, d) => new THREE.Vector3(st.pos.x + Math.sin(st.facing) * d, 0, st.pos.z + Math.cos(st.facing) * d);

const PUNCH = {
  id: 'punch', name: 'Golpe', dur: 1.7, trackUntil: 0.55,
  defaults: { enabled: true, damage: 24, range: 10, arc: 120, cooldown: 0.4, minRange: 0, maxRange: 10, weight: 3 },
  lunge: (t) => (t > 0.6 && t < 0.78 ? 7 : 0),
  pose(t, c, a) {
    const [arm, elbow, other] = armOf(a.side), s = a.side;
    return track([
      [0, {}],
      [0.58, { [arm]: [0.8, 0, 0.35 * s], [elbow]: -1.3, torso: [-0.05, 0.45 * s, 0], lift: -0.2, [other]: [-0.5, 0, 0] }],
      [0.76, { [arm]: [-1.2, 0.2 * s, 0.3 * s], [elbow]: -0.05, torso: [0.2, -0.6 * s, 0], lift: -0.4, [other]: [0.4, 0, 0] }],
      [1.05, { [arm]: [-1.1, 0.2 * s, 0.25 * s], [elbow]: -0.1, torso: [0.2, -0.5 * s, 0], lift: -0.4 }],
      [1.7, {}],
    ], t);
  },
  events: [[0.74, (c) => {
    const A = c.A, s = c.S.scale;
    c.hitCone(c.st.pos, c.st.facing, A.range * s, A.arc, A.damage, { knock: 16, up: 6, stun: 0.55 });
    const hand = c.socketPos(c.st.attack.side > 0 ? 'handR' : 'handL');
    c.fx('punch', { at: [+hand.x.toFixed(2), +terrainHeight(hand.x, hand.z).toFixed(2), +hand.z.toFixed(2)] });
  }]],
};

const SLAM = {
  id: 'slam', name: 'Pancada no chão', dur: 2.9, trackUntil: 0.9,
  defaults: { enabled: true, damage: 42, radius: 11, reach: 7, cooldown: 7, minRange: 0, maxRange: 15, weight: 2 },
  center: (c) => fwd(c.st, c.attackSettings.slam.reach * c.S.scale),
  pose(t) {
    return track([
      [0, {}],
      [1.05, { armL: [-2.9, 0, -0.3], armR: [-2.9, 0, 0.3], elbowL: -0.7, elbowR: -0.7, torso: [-0.35, 0, 0], head: [-0.35, 0, 0], lift: 0.5, jaw: 0.5 }],
      [1.25, { armL: [-3.15, 0, -0.2], armR: [-3.15, 0, 0.2], elbowL: -0.5, elbowR: -0.5, torso: [-0.45, 0, 0], head: [-0.2, 0, 0], lift: 0.7, jaw: 0.8 }],
      [1.42, { armL: [-1.2, 0, 0.3], armR: [-1.2, 0, -0.3], elbowL: -0.25, elbowR: -0.25, torso: [0.5, 0, 0], head: [0.35, 0, 0], lift: -1.4, jaw: 0.3 }],
      [2.0, { armL: [-1.15, 0, 0.3], armR: [-1.15, 0, -0.3], elbowL: -0.3, elbowR: -0.3, torso: [0.48, 0, 0], head: [0.2, 0, 0], lift: -1.35 }],
      [2.9, {}],
    ], t);
  },
  events: [[1.4, (c) => {
    const A = c.A, s = c.S.scale;
    const at = fwd(c.st, A.reach * s);
    at.y = terrainHeight(at.x, at.z);
    c.hitArea(at, A.radius * s, A.damage, { falloff: 0.45, up: 11, knock: 20, stun: 0.9, height: 3.5 });
    c.fx('slam', { at: at.toArray().map((v) => +v.toFixed(2)), r: +(A.radius * s).toFixed(2) });
  }]],
  render(view, c, t) {
    // aviso no chão: onde os punhos vão cair (enche até a hora do impacto)
    const A = c.attackSettings.slam, s = c.S.scale;
    const at = fwd(c.st, A.reach * s);
    if (t > 0.15 && t < 1.42) view.tele(c, 0).set(at.x, at.z, A.radius * s, (t - 0.15) / 1.25);
  },
};

const BLAST = {
  id: 'blast', name: 'Bola de magma', dur: 3.4, trackUntil: 2.0, turnMul: 1.2,
  defaults: { enabled: true, damage: 48, radius: 6.5, speed: 42, cooldown: 8, minRange: 9, maxRange: 70, weight: 2, charge: 1 },
  start(c) { c.st.aimY = 0; },
  update(c, t, dt) {
    // mira segue o alvo durante a carga e trava logo antes de disparar
    const tg = c.target;
    if (!tg || t > 1.95) return;
    const p = tg.character.position;
    const k = 1 - Math.exp(-6 * dt);
    c.st.aim.x += (p.x - c.st.aim.x) * k;
    c.st.aim.z += (p.z - c.st.aim.z) * k;
    c.st.aim.y += (Math.max(p.y + 0.6, terrainHeight(p.x, p.z) + 0.4) - c.st.aim.y) * k;
  },
  pose(t) {
    return track([
      [0, {}],
      [0.55, { head: [-0.75, 0, 0], jaw: 0.4, torso: [-0.2, 0, 0], lift: 0.2, armL: [-0.2, 0, -0.6], armR: [-0.2, 0, 0.6] }],
      [1.9, { head: [-0.45, 0, 0], jaw: 0.85, torso: [-0.1, 0, 0], lift: 0.1, armL: [0.1, 0, -0.75], armR: [0.1, 0, 0.75], elbowL: -0.8, elbowR: -0.8 }],
      [2.06, { head: [0.2, 0, 0], jaw: 1.0, torso: [0.25, 0, 0], lift: -0.5, armL: [0.3, 0, -0.5], armR: [0.3, 0, 0.5] }],
      [2.6, { head: [0.05, 0, 0], jaw: 0.5, torso: [0.15, 0, 0], lift: -0.3 }],
      [3.4, {}],
    ], t);
  },
  events: [[1.98, (c) => {
    const A = c.A;
    const from = c.socketPos('mouth');
    const to = c.st.aim.clone();
    c.shoot({ from, to, speed: A.speed, radius: A.radius * Math.sqrt(c.S.scale), damage: A.damage, kind: 'magma' });
  }]],
  render(view, c, t, dt) {
    const k = THREE.MathUtils.clamp((t - 0.4) / 1.55, 0, 1);
    const on = t > 0.4 && t < 2.0;
    const orb = view.orb(c);
    orb.visible = on;
    if (on) {
      const m = c.socketPos('mouth', orb.position);
      const s = (0.4 + k * 1.9) * Math.sqrt(c.S.scale) * (1 + Math.sin(t * 40) * 0.06);
      orb.scale.setScalar(s);
      view.mouthLight(c, m, 60 + 380 * k);
      // energia sendo sugada para a boca
      if (Math.random() < 0.6 + k) {
        const a = rnd(0, P * 2), b = rnd(-1, 1), R = rnd(4, 8) * c.S.scale * 0.6;
        const p = new THREE.Vector3(m.x + Math.cos(a) * R, m.y + b * R * 0.6, m.z + Math.sin(a) * R);
        const v = m.clone().sub(p).multiplyScalar(2.2);
        view.fx.embers.emit({ pos: p, vel: v, life: 0.45, size: [0.35, 0.9], ramp: RAMPS.fireHot, alpha: 1, drag: 0, ground: false });
      }
      // marca no chão de onde vai cair
      view.tele(c, 1).set(c.st.aim.x, c.st.aim.z, c.attackSettings.blast.radius * Math.sqrt(c.S.scale), k, 0xff3a10);
    }
  },
};

// pega, levanta e bate no chão. Se errar, a mão bate no chão vazio e o ataque acaba mais cedo.
const GRAB_HIT = 4.7, GRAB_MISS = 2.1;
const GRAB = {
  id: 'grab', name: 'Agarrão', dur: GRAB_HIT, trackUntil: 0.8, turnMul: 2, grab: true,
  defaults: { enabled: true, damage: 60, reach: 4, splash: 18, missDamage: 20, cooldown: 10, minRange: 0, maxRange: 11, weight: 2 },
  lunge: (t) => (t > 0.72 && t < 1.0 ? 11 : 0),
  pose(t, c, a) {
    const reach = [
      [0, {}],
      [0.7, { armR: [0.65, 0, 0.55], elbowR: -1.1, torso: [0, -0.55, 0], lift: -0.2, head: [-0.1, -0.3, 0] }],
      [0.98, { armR: [-1.2, -0.2, -0.2], elbowR: 0, torso: [0.4, -0.2, 0], lift: -0.6, head: [0.25, 0, 0], jaw: 0.4 }],
      [1.15, { armR: [-1.15, -0.2, -0.2], elbowR: -0.2, torso: [0.4, -0.2, 0], lift: -0.6, head: [0.25, 0, 0], jaw: 0.3 }],
    ];
    if (a.dur < 3) return track([...reach, [GRAB_MISS, {}]], t); // errou
    const p = track([
      ...reach,
      [1.9, { armR: [-2.6, 0, 0.35], elbowR: -0.95, torso: [-0.2, 0.15, 0], lift: 0.15, head: [-0.55, 0.15, 0], jaw: 0.9 }],
      [2.5, { armR: [-2.85, 0, 0.4], elbowR: -1.05, torso: [-0.25, 0.1, 0], lift: 0.2, head: [-0.6, 0.1, 0], jaw: 1.0 }],
      [2.78, { armR: [-3.05, 0, 0.25], elbowR: -0.6, torso: [-0.4, 0, 0], lift: 0.4, head: [-0.4, 0, 0], jaw: 0.6 }],
      [3.0, { armR: [-1.2, 0, -0.6], elbowR: 0, torso: [0.5, 0.2, 0], lift: -1.0, head: [0.35, 0, 0], jaw: 0.2 }],
      [3.6, { armR: [-1.15, 0, -0.6], elbowR: -0.1, torso: [0.48, 0.2, 0], lift: -0.95, head: [0.2, 0, 0] }],
      [GRAB_HIT, {}],
    ], t);
    // sacode quem está na mão
    if (t > 1.9 && t < 2.75 && p.armR) { const k = Math.sin(t * 34) * 0.12; p.armR = [p.armR[0] + k, p.armR[1], p.armR[2] + k * 0.5]; }
    return p;
  },
  events: [
    [1.02, (c) => {
      const A = c.A, s = c.S.scale;
      const hand = c.socketPos('handR');
      let got = null, bd = Infinity;
      for (const t of c.targets()) {
        const p = t.character.position;
        if (!t.life.alive || t.character.heldBy) continue;
        const d = Math.hypot(p.x - hand.x, p.z - hand.z);
        if (d > A.reach * s || p.y - hand.y > 4 * s || hand.y - p.y > 3.5 * s) continue;
        if (t.fighter?.iframes > 0) { c.fx('evade', { t: t.id }); continue; }
        if (d < bd) { bd = d; got = t; }
      }
      if (got && c.grabber.take(got.character, { life: got.life, fighter: got.fighter })) {
        c.st.attack.data.got = got;
        c.fx('grab', { t: got.id });
      } else {
        // errou: a mão bate no chão
        const at = hand.clone(); at.y = terrainHeight(at.x, at.z);
        c.hitArea(at, 3.8 * s, A.missDamage, { up: 6, knock: 12, stun: 0.5 });
        c.fx('grabMiss', { at: at.toArray().map((v) => +v.toFixed(2)) });
        c.endAt(GRAB_MISS);
      }
    }],
    [2.98, (c) => {
      const got = c.st.attack.data.got;
      if (!got) return;
      const A = c.A, s = c.S.scale;
      const hand = c.socketPos('handR');
      const at = hand.clone(); at.y = terrainHeight(at.x, at.z);
      c.grabber.drop({ x: 0, y: -30, z: 0 });
      got.character.position.y = at.y + 0.05;
      c.fx('drop', { t: got.id });
      // quem estava na mão: dano cheio (não dá para esquivar preso)
      if (got.life.alive) c.hurt(got, A.damage, Math.sin(c.st.facing) * 8, Math.cos(c.st.facing) * 8, 7, 1.4);
      // quem estava perto: onda do impacto
      c.hitArea(at, 6 * s, A.splash, { up: 7, knock: 14, stun: 0.6, exclude: got });
      c.fx('gslam', { at: at.toArray().map((v) => +v.toFixed(2)) });
    }],
  ],
};

const ROAR = {
  id: 'roar', name: 'Rugido', dur: 2.6, trackUntil: 0.4, auto: false,
  defaults: { enabled: true, radius: 16, push: 14, cooldown: 0, minRange: 0, maxRange: 0, weight: 0 },
  pose(t) {
    const j = t > 0.6 && t < 2.1 ? Math.sin(t * 50) * 0.03 : 0;
    return track([
      [0, {}],
      [0.6, { torso: [-0.4 + j, 0, 0], head: [-0.75 + j, 0, 0], jaw: 1.05, armL: [-0.5, 0, -1.0], armR: [-0.5, 0, 1.0], elbowL: -0.7, elbowR: -0.7, lift: 0.3 }],
      [2.0, { torso: [-0.35 + j, 0, 0], head: [-0.7 + j, 0, 0], jaw: 1.0, armL: [-0.55, 0, -1.05], armR: [-0.55, 0, 1.05], elbowL: -0.8, elbowR: -0.8, lift: 0.25 }],
      [2.6, {}],
    ], t);
  },
  events: [[0.62, (c) => {
    const A = c.A, s = c.S.scale;
    c.hitArea(c.st.pos, A.radius * s, 0, { falloff: 0.3, up: 4, knock: A.push, stun: 0.35, height: 8 });
    c.fx('roar', { r: +(A.radius * s).toFixed(1) });
  }]],
};

// ---------- efeitos (navegador) ----------
function dustRing(view, at, R, n = 40, up = 4, spread = 1) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * P * 2 + rnd(-0.1, 0.1), r = R * rnd(0.2, 0.6);
    const p = new THREE.Vector3(at.x + Math.cos(a) * r, at.y + 0.4, at.z + Math.sin(a) * r);
    const sp = rnd(8, 16) * spread;
    view.fx.smoke.emit({ pos: p, vel: new THREE.Vector3(Math.cos(a) * sp, rnd(1, up), Math.sin(a) * sp), life: rnd(1.4, 2.6), size: [2.2, 6.5], ramp: RAMPS.smoke, alpha: 0.75, drag: 2.2, buoyancy: 0.6 });
  }
}
function rocks(view, at, n, sp = 14) {
  for (let i = 0; i < n; i++) {
    const a = rnd(0, P * 2);
    view.fx.embers.emit({ pos: new THREE.Vector3(at.x, at.y + 0.5, at.z), vel: new THREE.Vector3(Math.cos(a) * rnd(3, sp), rnd(6, 16), Math.sin(a) * rnd(3, sp)),
      life: rnd(0.8, 1.6), size: [0.25, 0.6], ramp: RAMPS.fireHot, alpha: 1, drag: 0.3, buoyancy: -14 });
  }
}
const vec = (a) => new THREE.Vector3(a[0], a[1], a[2]);

function onEvent(view, ev, boss) {
  const near = (p, R) => Math.max(0, 1 - view.camera.position.distanceTo(p) / R); // tremor pela distância
  switch (ev.e) {
    case 'spawn': view.hud?.title(boss.def.title, boss.def.subtitle); break;
    case 'roar': case 'enrage': {
      const p = boss.st.pos;
      view.shake.impulse(1.6 * near(p, 90) + 0.2);
      view.blast({ x: p.x, z: p.z, radius: 10, strength: 7, speed: 40, duration: 1.6, width: 10 });
      view.fx.screenFlash(ev.e === 'enrage' ? 0.35 : 0.18, 0.6, '#ff7a40');
      dustRing(view, p.clone(), 10, 34, 3, 1.3);
      if (ev.e === 'enrage') view.hud?.title('FÚRIA', `${boss.def.name} ficou furioso`, 2.2);
      break;
    }
    case 'punch': {
      const at = vec(ev.at);
      view.shake.impulse(0.6 * near(at, 50));
      dustRing(view, at, 3, 14, 2, 0.6);
      break;
    }
    case 'slam': {
      const at = vec(ev.at), R = ev.r;
      view.explode(at.clone().setY(at.y + 0.5), { radius: R * 0.5, element: 'fire', power: 1.2 });
      view.fx.ring(at.clone().setY(at.y + 0.3), R * 1.1, 0.6, new THREE.Color(2.4, 0.9, 0.3));
      view.blast({ x: at.x, z: at.z, radius: R * 0.8, strength: 9, speed: 50, duration: 1.2, width: 8 });
      view.scorch(at.x, at.z, R * 0.7);
      dustRing(view, at, R, 60, 5, 1.4);
      rocks(view, at, 40, 18);
      view.shake.impulse(2.2 * near(at, 110) + 0.3);
      break;
    }
    case 'shot': {
      // bola de magma voando (desenho; o acerto é do servidor / simulação)
      const from = vec(ev.f), to = vec(ev.to), dur = ev.d;
      const orb = view.makeOrb();
      orb.scale.setScalar(2.2 * Math.sqrt(boss?.settings.scale || 1));
      const lp = from.clone();
      view.fx.light(lp, 0xff6a20, 900, 40, dur + 0.1, lp);
      let t = 0;
      view.addFx((dt) => {
        t += dt;
        const k = Math.min(1, t / dur);
        orb.position.lerpVectors(from, to, k);
        orb.position.y += Math.sin(k * P) * from.distanceTo(to) * 0.06; // leve arco
        lp.copy(orb.position);
        for (let i = 0; i < 3; i++) view.fx.fire.emit({ pos: orb.position.clone().add(new THREE.Vector3(rnd(-0.6, 0.6), rnd(-0.6, 0.6), rnd(-0.6, 0.6))), vel: new THREE.Vector3(rnd(-1, 1), rnd(0, 2), rnd(-1, 1)), life: rnd(0.3, 0.6), size: [1.2, 3], ramp: RAMPS.fire, alpha: 0.9, drag: 1.5, buoyancy: 3 });
        if (k >= 1) { view.freeOrb(orb); return false; }
        return true;
      });
      view.shake.impulse(0.4 * near(from, 60));
      break;
    }
    case 'boom': {
      const at = vec(ev.at);
      view.explode(at, { radius: ev.r, element: 'fire', power: 1.3 });
      view.scorch(at.x, at.z, ev.r * 0.8);
      view.shake.impulse(1.4 * near(at, 90));
      break;
    }
    case 'grab': view.shake.impulse(0.5); break;
    case 'grabMiss': {
      const at = vec(ev.at);
      dustRing(view, at, 4, 22, 3, 0.8);
      view.shake.impulse(0.8 * near(at, 60));
      break;
    }
    case 'gslam': {
      const at = vec(ev.at);
      view.explode(at.clone().setY(at.y + 0.3), { radius: 4, element: 'neutral', power: 1 });
      view.fx.ring(at.clone().setY(at.y + 0.3), 9, 0.5, new THREE.Color(1.8, 1.2, 0.8));
      dustRing(view, at, 6, 40, 4, 1);
      rocks(view, at, 20, 12);
      view.shake.impulse(2.0 * near(at, 80) + 0.4);
      break;
    }
    case 'die': {
      view.fx.screenFlash(0.3, 0.8, '#ffb070');
      const got = ev.xp && ev.to?.includes(view.myId?.() ?? 'me');
      view.hud?.title('DERROTADO', got ? `${boss.def.name}  ·  +${ev.xp.toLocaleString('pt-BR')} XP` : boss.def.name, got ? 4 : 3);
      break;
    }
  }
}

// efeitos contínuos: brilho da lava (fúria), passos que tremem o chão, queda ao morrer
function render(view, boss, dt) {
  const st = boss.st, m = boss.model;
  const glow = st.mode === 'dead' ? Math.max(0, 3 - st.deadT * 0.25) : st.enraged ? 6 + Math.sin(st.t * 9) * 1.5 : 3 + Math.sin(st.t * 2) * 0.4;
  m.mats.lava.emissiveIntensity += (glow - m.mats.lava.emissiveIntensity) * Math.min(1, dt * 4);
  m.mats.lava.emissive.setHex(st.enraged ? 0xff3008 : 0xff5212);
  st.vt = st.vt || { last: Math.sin(st.phase), fell: false };
  // passos
  const s = Math.sin(st.phase);
  const moving = Math.hypot(st.vel.x, st.vel.z) > 0.8 && st.mode !== 'dead';
  if (moving && Math.sign(s) !== Math.sign(st.vt.last)) {
    const foot = boss.socketPos(s > 0 ? 'footR' : 'footL');
    foot.y = terrainHeight(foot.x, foot.z);
    view.shake.impulse(0.35 * Math.max(0, 1 - view.camera.position.distanceTo(foot) / 70));
    dustRing(view, foot, 2, 8, 1.5, 0.4);
  }
  st.vt.last = s;
  // tombou
  if (st.mode === 'dead' && st.deadT > 2.3 && !st.vt.fell) {
    st.vt.fell = true;
    const at = new THREE.Vector3(st.pos.x + Math.sin(st.facing) * 8 * boss.settings.scale, 0, st.pos.z + Math.cos(st.facing) * 8 * boss.settings.scale);
    at.y = terrainHeight(at.x, at.z);
    dustRing(view, at, 12, 70, 5, 1.5);
    view.shake.impulse(2 * Math.max(0, 1 - view.camera.position.distanceTo(at) / 120) + 0.3);
  }
  if (st.mode !== 'dead') st.vt.fell = false;
}

export const colossus = {
  id: 'colossus', name: 'Colosso de Magma', title: 'COLOSSO DE MAGMA', subtitle: 'o gigante desperta',
  height: 12, radius: 3, colliderRadius: 2.6,
  settings: { hp: 6000, speed: 3.4, scale: 1, xp: 10000 },
  build, locomotion, deathPose, onEvent, render,
  attacks: [PUNCH, SLAM, BLAST, GRAB, ROAR],
};
