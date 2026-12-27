import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { flow, solveLeg } from './motion.js';
import { COLOSSUS_ATTACKS, LAVA } from './colossus-moves.js';
import { RAMPS } from '../powers/particles.js';

// ---------------------------------------------------------------------------
// Colosso de Magma: gigante de rocha vulcânica (~12 m) com rachaduras de lava. Agressivo.
// Este arquivo: modelo, andar, morte e efeitos. Golpes: colossus-moves.js. Passos e molas: motion.js.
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

// veios de lava na própria pedra (frente, costas, braços): finos, correm pela rocha e pulsam do peito para os punhos
// uHeat brilho · uWide largura (fúria: o dobro) · uCore centro do peito no mundo · uWave raio do pulso (golpe chegando)
function veins(mat, u) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRk, vRw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRk = position * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz)) + modelMatrix[1].xyz * 0.0 + vec3(float(gl_InstanceID)); vRw = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRk, vRw; uniform float uHeat, uWide, uWave, uVt; uniform vec3 uCore;
      float rh(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float rn(vec3 p) { vec3 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(mix(rh(i), rh(i + vec3(1,0,0)), f.x), mix(rh(i + vec3(0,1,0)), rh(i + vec3(1,1,0)), f.x), f.y), mix(mix(rh(i + vec3(0,0,1)), rh(i + vec3(1,0,1)), f.x), mix(rh(i + vec3(0,1,1)), rh(i + 1.0), f.x), f.y), f.z); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 q = vRk * 0.95 + 40.0; q += (rn(q * 3.1) - 0.5) * 0.55; float a = abs(rn(q) - 0.5), b = abs(rn(q * 2.3 + 9.0) - 0.5), w = 0.0055 * uWide, gap = smoothstep(0.5, 0.68, rn(q * 0.6 + 3.0) + 0.07 * uWide);
        float d = distance(vRw, uCore), pulse = exp(-pow((d - uWave) * 0.75, 2.0)) * step(0.01, uWave), line = max(1.0 - smoothstep(w, w * 2.6, a), (1.0 - smoothstep(w * 0.6, w * 1.7, b)) * 0.7) * gap, halo = (1.0 - smoothstep(0.0, 0.07, a)) * gap;
        float beat = 0.8 + 0.2 * sin(uVt * 3.0 - d * 0.8); totalEmissiveRadiance += vec3(1.0, 0.13, 0.01) * (line * 1.9 + halo * 0.09) * uHeat * beat * (1.0 + 2.4 * pulse) + vec3(0.9, 0.12, 0.01) * pulse * halo * 0.5; }`);
  };
  mat.customProgramCacheKey = () => 'colosso-veios';
  return mat;
}

function build() {
  const vu = { uHeat: { value: 1 }, uWide: { value: 1 }, uWave: { value: 0 }, uVt: { value: 0 }, uCore: { value: new THREE.Vector3() } };
  const stone = veins(new THREE.MeshStandardMaterial({ color: 0x5a4a3f, roughness: 0.95, metalness: 0.05, flatShading: true }), vu);
  const stoneDark = veins(new THREE.MeshStandardMaterial({ color: 0x382e28, roughness: 1, flatShading: true }), vu);
  const lava = new THREE.MeshStandardMaterial({ color: 0x2a0a00, emissive: 0xff3a08, emissiveIntensity: 2, roughness: 0.6, flatShading: true });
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
  const heart = mk(ball(0.7, 31, 0.25), lava, torso, 0, 3.0, 2.05, 1.6, 1.2, 0.5); // núcleo no peito
  // placas de pedra do peito, ombros e costas: na fúria se soltam e deixam o magma à mostra
  const plates = [[0, 3.1, 2.25, 1.5], [-1.5, 3.9, 1.85, 1.15], [1.5, 3.9, 1.85, 1.15], [-1.7, 2.4, 1.95, 1.05], [1.7, 2.4, 1.95, 1.05], [0, 1.6, 2.3, 1.1], [-3.4, 5.2, 0.4, 1.2], [3.4, 5.2, 0.4, 1.2], [-1.3, 3.6, -2.3, 1.3], [1.3, 3.6, -2.3, 1.3]].map(([x, y, z, r], i) => { const o = mk(ball(1, 90 + i, 0.2), i % 2 ? stoneDark : stone, torso, x, y, z, r, r * 0.85, 0.42); o.rotation.set(-(y - 2.8) * 0.18, Math.atan2(x, Math.abs(z)) * Math.sign(z || 1) * 0.8, 0); return o; });
  const core = veins(new THREE.MeshStandardMaterial({ color: 0x160a07, roughness: 0.95, flatShading: true, emissive: 0x100200 }), { ...vu, uHeat: vu.uHot = { value: 2 }, uWide: { value: 3.4 } });
  const inner = mk(ball(1, 33, 0.22), core, torso, 0, 2.9, 1.75, 1.9, 1.35, 0.55); inner.visible = false; // núcleo aberto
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

  // aplica a pose (somada ao descanso). Canais: hips/torso/head/armL/armR [x,y,z] · elbowL/elbowR/jaw número ·
  // lift (sobe/desce o quadril) · push (frente/trás) · sway (lados) · sL/sR [x,y,z] desloca o pé · fall · sink
  // Pernas: dobram sozinhas para os pés ficarem plantados (g = passos, motion.js)
  const A = 2.6, B = Math.hypot(2.25, 0.3), OFF = Math.atan2(0.3, 2.25), ANK = 0.35, d = new THREE.Vector3(), qh = new THREE.Quaternion(), piv = new THREE.Vector3(), foot = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  function apply(p, g) {
    for (const [k, o] of Object.entries(parts)) {
      if (k.startsWith('leg') || k.startsWith('knee') || k.startsWith('foot')) continue;
      const r = REST[k], v = p[k];
      if (Array.isArray(v)) o.rotation.set(r.x + v[0], r.y + v[1], r.z + v[2]);
      else if (typeof v === 'number') o.rotation.set(r.x + v, r.y, r.z);
      else o.rotation.copy(r);
    }
    hips.position.set(p.sway || 0, HIPS_Y + (p.lift || 0), p.push || 0); qh.copy(hips.quaternion);
    for (const s of ['L', 'R']) { // pés no espaço do corpo; se a perna não alcança, o quadril desce
      const o = p['s' + s]; foot[s].fromArray(g ? g[s] : [s === 'L' ? -1.9 : 1.9, 0, 0]); if (o) { foot[s].x += o[0]; foot[s].y += o[1]; foot[s].z += o[2]; } foot[s].y += ANK;
      piv.set(s === 'L' ? -1.55 : 1.55, 0, 0).applyQuaternion(qh); const h = Math.hypot(foot[s].x - hips.position.x - piv.x, foot[s].z - hips.position.z - piv.z), top = foot[s].y + Math.sqrt(Math.max(1.5, 4.8 * 4.8 - h * h)) - piv.y;
      if (hips.position.y > top) hips.position.y = Math.max(1.6, top);
    }
    qh.invert();
    for (const s of ['L', 'R']) { d.copy(foot[s]).sub(hips.position).applyQuaternion(qh); d.x -= s === 'L' ? -1.55 : 1.55; solveLeg(d, A, B, OFF, legs, s, hips.rotation, g ? g['yaw' + s] : 0, Math.min(0.5, Math.max(0, foot[s].y - ANK) * 0.25)); }
    root.rotation.x = p.fall || 0;
    root.position.y += p.sink || 0;
  }

  // pedregulho arrancado do chão (mesma pedra com veios)
  const boulder = () => { const o = new THREE.Mesh(rock(new THREE.IcosahedronGeometry(1, 2), 0.16, 7), stone); o.castShadow = o.receiveShadow = true; return o; };
  return { root, parts, sockets, apply, mats: { stone, lava, eye }, mouthGlow, plates, inner, heart, vu, boulder };
}

// ---------- poses ----------
const clamp = THREE.MathUtils.clamp, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// parado e andando: o corpo acompanha os passos (peso na perna de apoio, ombros contra o quadril)
function locomotion(st, spd, g) {
  const rage = st.enraged ? 1 : 0, br = Math.sin(st.phase * (rage ? 4.2 : 2)) * (rage ? 0.06 : 0.04), run = clamp((spd - 4.5) / 6, 0, 1), m = clamp(spd / 3, 0, 1), s = g.stride;
  const dx = st.aim.x - st.pos.x, dz = st.aim.z - st.pos.z, look = st.mode === 'dead' ? 0 : clamp(wrap(Math.atan2(dx, dz) - st.facing), -0.9, 0.9), down = clamp(0.5 - Math.hypot(dx, dz) * 0.02, 0, 0.45);
  const lean = 0.07 * m + 0.26 * run;
  return {
    hips: [lean * 0.35, -s * 0.16, -g.sway * 0.05], torso: [br + lean + rage * 0.17, s * 0.3 + look * 0.22, -g.sway * 0.09], head: [-0.3 - rage * 0.06 - br - lean * 0.9 + down * 0.6, look * 0.6 - s * 0.14, 0], jaw: rage ? 0.16 + Math.max(0, br) * 3 : 0.05 + run * 0.3,
    armL: [-0.25 - br * 1.4 - s * (0.5 + 0.35 * run) * m, 0, -0.26 - 0.1 * rage], armR: [-0.25 - br * 1.4 + s * (0.5 + 0.35 * run) * m, 0, 0.26 + 0.1 * rage], elbowL: -0.5 - run * 0.6 - br * 2 - Math.max(0, s) * 0.3 * m, elbowR: -0.5 - run * 0.6 - br * 2 + Math.min(0, s) * 0.3 * m,
    lift: -0.55 - 0.3 * run - rage * 0.5 + g.bob * 0.22 + br * 1.2, sway: g.sway * (0.42 - 0.2 * run), push: 0.1 * m,
    sL: [0, 0, 0], sR: [0, 0, 0],
  };
}

function deathPose(t, base) {
  const p = flow([[0, {}],
    [0.35, { torso: [-0.55, 0.35, 0.12], hips: [-0.1, 0.1, 0], head: [-0.75, 0.2, 0], armL: [-0.7, 0, -1.2], armR: [-0.3, 0, 1.2], elbowL: -0.6, elbowR: -0.6, lift: -0.5, push: -1, jaw: 1.05 }, 'out'],
    [1.0, { torso: [-0.3, -0.2, -0.1], hips: [-0.05, 0, 0], head: [-0.8, -0.2, 0], armL: [-0.9, 0, -0.7], armR: [-1.1, 0, 0.6], elbowL: -1.4, elbowR: -1.4, lift: -0.9, push: -0.6, jaw: 1.1, sL: [0, 0, 0.8] }],
    [1.55, { torso: [0.45, 0, 0.12], hips: [0.1, 0, 0], head: [0.3, 0, 0.2], armL: [-0.2, 0, -0.2], armR: [-0.1, 0, 0.2], elbowL: -0.3, elbowR: -0.3, lift: -3, push: 0, jaw: 0.5, sL: [0, 0, -1.4], sR: [0, 0, -2.2] }, 'in'],
    [2.0, { torso: [0.5, 0, 0.14], hips: [0.1, 0, 0], head: [0.35, 0, 0.25], armL: [-0.25, 0, -0.2], armR: [-0.15, 0, 0.2], elbowL: -0.35, elbowR: -0.35, lift: -2.9, push: 0.1, jaw: 0.4, sL: [0, 0, -1.4], sR: [0, 0, -2.2] }],
    [2.75, { torso: [0.1, 0, 0.1], hips: [0, 0, 0], head: [-0.2, 0, 0.3], armL: [-1.5, 0, -0.7], armR: [-1.8, 0, 0.5], elbowL: -0.3, elbowR: -0.5, lift: -2.6, push: 0.2, jaw: 0.5, sL: [0, 0, -1], sR: [0, 0, -1.6] }, 'in']], t);
  const f = clamp((t - 1.95) / 0.85, 0, 1), k = clamp(t / 0.2, 0, 1), out = { ...base };
  for (const ch in p) out[ch] = Array.isArray(p[ch]) ? p[ch].map((x, i) => (base[ch]?.[i] || 0) * (1 - k) + x * k) : (base[ch] || 0) * (1 - k) + p[ch] * k;
  out.fall = f * f * f * 1.45; out.sink = t > 15 ? -(t - 15) * 3 : 0;
  return out;
}

// ---------- efeitos (navegador) ----------
function dustRing(view, at, R, n = 40, up = 4, spread = 1) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * P * 2 + rnd(-0.1, 0.1), r = R * rnd(0.5, 0.9);
    const p = new THREE.Vector3(at.x + Math.cos(a) * r, at.y + 0.4, at.z + Math.sin(a) * r);
    const sp = rnd(8, 16) * spread;
    view.fx.smoke.emit({ pos: p, vel: new THREE.Vector3(Math.cos(a) * sp, rnd(1, up), Math.sin(a) * sp), life: rnd(0.6, 1.1), size: [1.8, 5], ramp: RAMPS.smoke, alpha: 0.36, drag: 1.7, buoyancy: 0.3 });
  }
}
function rocks(view, at, n, sp = 14) {
  for (let i = 0; i < n; i++) {
    const a = rnd(0, P * 2);
    view.fx.embers.emit({ pos: new THREE.Vector3(at.x, at.y + 0.5, at.z), vel: new THREE.Vector3(Math.cos(a) * rnd(3, sp), rnd(6, 16), Math.sin(a) * rnd(3, sp)),
      life: rnd(0.8, 1.6), size: [0.25, 0.6], ramp: RAMPS.fireHot, alpha: 1, drag: 0.3, buoyancy: -14 });
  }
}
// virada da fúria: as placas do peito, ombros e costas voam e deixam o núcleo à mostra
function shed(view, boss) {
  const m = boss.model; if (!m.plates || m.inner.visible) return; m.inner.visible = true;
  const c = boss.st.pos.clone().setY(boss.st.pos.y + 7 * boss.settings.scale), world = view.worldScene || view.fxScene, parts = [];
  for (const o of m.plates) { const f = new THREE.Mesh(o.geometry, o.material); o.updateWorldMatrix(true, false); o.matrixWorld.decompose(f.position, f.quaternion, f.scale); f.castShadow = f.receiveShadow = true; o.visible = false; world.add(f); const d = f.position.clone().sub(c).setY(0).normalize(); parts.push({ f, v: d.multiplyScalar(rnd(7, 14)).setY(rnd(6, 13)), w: new THREE.Vector3(rnd(-5, 5), rnd(-5, 5), rnd(-5, 5)), rest: false }); }
  rocks(view, c, 60, 16); view.fx.light(c, 0xff4a10, 900, 45, 1.2); let t = 0;
  view.addFx((dt) => {
    t += dt; const k = t > 9 ? Math.max(0, 1 - (t - 9) / 1.5) : 1;
    for (const q of parts) { if (!q.rest) { q.v.y -= 22 * dt; q.f.position.addScaledVector(q.v, dt); q.f.rotation.x += q.w.x * dt; q.f.rotation.y += q.w.y * dt; q.f.rotation.z += q.w.z * dt; const g = terrainHeight(q.f.position.x, q.f.position.z) + 0.35; if (q.f.position.y < g) { q.f.position.y = g; if (q.v.y < -5) { q.v.y *= -0.28; q.v.x *= 0.5; q.v.z *= 0.5; q.w.multiplyScalar(0.4); dustRing(view, q.f.position, 1.2, 6, 1.5, 0.3); } else q.rest = true; } } else if (k < 1) q.f.position.y -= dt * 1.2; }
    if (t > 10.5) { for (const q of parts) world.remove(q.f); return false; } return true;
  });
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
      if (ev.e === 'enrage') { shed(view, boss); view.scorch(p.x, p.z, 9 * boss.settings.scale, 15, { dark: 0.55, max: 3, glow: 2 }); }
      if (ev.e === 'enrage') view.hud?.title('FÚRIA', `${boss.def.name} ficou furioso`, 2.2);
      break;
    }
    case 'punch': {
      const at = vec(ev.at);
      view.shake.impulse(0.6 * near(at, 50));
      dustRing(view, at, 3, 14, 2, 0.6);
      break;
    }
    case 'sweep': { // terra arrancada em leque
      const p = boss.st.pos, g0 = terrainHeight(p.x, p.z), q = view.fx.settings.quality ?? 1;
      for (let i = 0, n = 46 * q; i < n; i++) { const a = ev.f + rnd(-1.8, 1.8), r = ev.r * rnd(0.6, 1.1), t0 = a + ev.s * 1.2; view.fx.smoke.emit({ pos: new THREE.Vector3(p.x + Math.sin(a) * r, g0 + 0.5, p.z + Math.cos(a) * r), vel: new THREE.Vector3(Math.sin(t0) * rnd(6, 14), rnd(2, 6), Math.cos(t0) * rnd(6, 14)), life: rnd(0.6, 1.1), size: [1.4, 4.5], ramp: RAMPS.smoke, alpha: 0.36, drag: 2.4, buoyancy: 0.4 }); }
      view.shake.impulse(0.9 * near(p, 60)); break;
    }
    case 'stomp': {
      const at = vec(ev.at); dustRing(view, at, ev.r, 40, 4, 1); rocks(view, at, 22, 12); view.scorch(at.x, at.z, ev.r * 0.6, 15, { dark: 0.6, max: 3 }); view.shake.impulse(1.7 * near(at, 90) + 0.2); break;
    }
    case 'dig': { const at = vec(ev.at); dustRing(view, at, ev.big ? 6 : 3, ev.big ? 34 : 16, 4, ev.big ? 0.9 : 0.5); rocks(view, at, ev.big ? 26 : 12, 9); view.shake.impulse((ev.big ? 1.4 : 0.7) * near(at, 70)); break; }
    case 'jump': case 'charge': case 'skid': case 'beam': { const p = boss.st.pos.clone(); p.y = terrainHeight(p.x, p.z); dustRing(view, p, 6, 34, 3, 1); view.shake.impulse((ev.e === 'beam' ? 1.5 : 1.1) * near(p, 80)); break; }
    case 'break': { const p = boss.st.pos; view.fx.screenFlash(0.2, 0.4, '#ffd0a0'); view.shake.impulse(1.6 * near(p, 80)); rocks(view, p.clone().setY(p.y + 7), 40, 14); view.hud?.title('RESISTÊNCIA QUEBRADA', 'ataque agora!', 1.8); break; }
    case 'wave': view.wave(ev); break;
    case 'zone': view.zone(boss, ev); break;
    case 'slam': {
      const at = vec(ev.at), R = ev.r;
      view.explode(at.clone().setY(at.y + 0.5), { radius: R * 0.5, element: 'fire', power: 1.2 });
      view.fx.ring(at.clone().setY(at.y + 0.3), R * 1.1, 0.5, new THREE.Color(0.9, 0.3, 0.08));
      view.blast({ x: at.x, z: at.z, radius: R * 0.8, strength: 9, speed: 50, duration: 1.2, width: 8 });
      view.scorch(at.x, at.z, R * 0.7, 15, { dark: 0.6, max: 3, glow: 1.5 });
      dustRing(view, at, R, 60, 5, 1.4);
      rocks(view, at, 40, 18);
      view.shake.impulse(2.2 * near(at, 110) + 0.3);
      break;
    }
    case 'shot': {
      // bola de magma voando (desenho; o acerto é do servidor / simulação)
      const from = vec(ev.f), to = vec(ev.to), dur = ev.d;
      const isRock = ev.kind === 'rock' && view.takeBoulder && boss, orb = isRock ? view.takeBoulder(boss.ctx) : view.makeOrb(), spin = [rnd(3, 6), rnd(-4, 4)];
      orb.scale.setScalar((isRock ? 1.9 : 1.7) * Math.sqrt(boss?.settings.scale || 1));
      const lp = from.clone();
      view.fx.light(lp, 0xff6a20, 900, 40, dur + 0.1, lp);
      let t = 0;
      view.addFx((dt) => {
        t += dt;
        const k = Math.min(1, t / dur);
        orb.position.lerpVectors(from, to, k);
        orb.position.y += Math.sin(k * P) * from.distanceTo(to) * 0.06; // leve arco
        lp.copy(orb.position); if (isRock) { orb.rotation.x += spin[0] * dt; orb.rotation.y += spin[1] * dt; }
        for (let i = 0; i < 3; i++) view.fx.fire.emit({ pos: orb.position.clone().add(new THREE.Vector3(rnd(-0.6, 0.6), rnd(-0.6, 0.6), rnd(-0.6, 0.6))), vel: new THREE.Vector3(rnd(-1, 1), rnd(0, 2), rnd(-1, 1)), life: rnd(0.3, 0.6), size: [1.2, 3], ramp: RAMPS.fire, alpha: 0.9, drag: 1.5, buoyancy: 3 });
        if (k >= 1) { if (isRock) view.freeBoulder(orb); else view.freeOrb(orb); return false; }
        return true;
      });
      view.shake.impulse(0.4 * near(from, 60));
      break;
    }
    case 'boom': {
      const at = vec(ev.at);
      view.explode(at, { radius: ev.r, element: 'fire', power: 1.3 });
      view.scorch(at.x, at.z, ev.r * 0.8, 15, { dark: 0.6, max: 3, glow: 1.3 });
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
  const glow = st.mode === 'dead' ? Math.max(0, 3 - st.deadT * 0.25) : (st.enraged ? 3 + Math.sin(st.phase * 9) * 0.5 : 2 + Math.sin(st.phase * 2) * 0.3) + (st.attack ? 0.5 : 0);
  // veios: brilho, largura (fúria = o dobro) e o pulso que corre do peito até o punho quando ele prepara um golpe
  const vu = m.vu; if (vu) {
    const a = st.attack, on = a && st.mode !== 'dead' && a.def.id !== 'roar' && a.def.id !== 'kneel'; const k = 1 - Math.exp(-dt * 3), dead = st.mode === 'dead' ? Math.max(0, 1 - st.deadT * 0.12) : 1;
    vu.uHeat.value += ((st.enraged ? 1.35 : 0.9) * dead - vu.uHeat.value) * k; vu.uWide.value += ((st.enraged ? 1.8 : 1) - vu.uWide.value) * k; vu.uVt.value = st.phase; vu.uHot.value = (1.7 + 0.8 * Math.max(0, Math.sin(st.phase * 5)) ** 3) * dead;
    m.heart.visible = !st.enraged; // na fúria só os veios: a placa lisa lia como adesivo
    vu.uWave.value = on && a.t < 1.1 ? (0.4 + a.t * 9) * boss.settings.scale : 0; m.parts.torso.localToWorld(vu.uCore.value.set(0, 3, 0.8));
    if (!st.enraged && m.inner.visible) { m.inner.visible = false; for (const o of m.plates) o.visible = true; } else if (st.enraged && !m.inner.visible) { m.inner.visible = true; for (const o of m.plates) o.visible = false; }
  }
  m.mats.lava.emissiveIntensity += (glow - m.mats.lava.emissiveIntensity) * Math.min(1, dt * 4);
  m.mats.lava.emissive.setHex(st.enraged ? 0xff2c06 : 0xff3a08);
  st.vt = st.vt || { fell: false };
  // passos
  if (st.mode !== 'dead') for (const f of st.steps || []) {
    const foot = new THREE.Vector3(f.x, terrainHeight(f.x, f.z), f.z); view.shake.impulse(0.45 * f.k * Math.max(0, 1 - view.camera.position.distanceTo(foot) / 70)); dustRing(view, foot, 2, Math.round(9 * f.k), 1.5, 0.35 + 0.15 * f.k);
  }
  // braços pingando lava na fúria
  if (st.enraged && st.mode !== 'dead' && Math.random() < dt * 24 * (view.fx.settings.quality ?? 1)) { const p = boss.socketPos(Math.random() < 0.5 ? 'handR' : 'handL'); view.fx.fire.emit({ pos: p, vel: new THREE.Vector3(rnd(-1, 1), rnd(0, 3), rnd(-1, 1)), life: rnd(0.4, 0.8), size: [1.1 * boss.settings.scale, 0.3], ramp: LAVA, drag: 0.8, buoyancy: 1.5 }); }
  // tombou
  if (st.mode === 'dead' && st.deadT > 2.75 && !st.vt.fell) {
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
  height: 12, radius: 3, colliderRadius: 2.6, stance: { x: 1.95, z: 0.1 },
  // molas: quadril responde primeiro, depois tronco, braços e cabeça (o golpe nasce no corpo e chega na mão)
  springs: { lift: [17, 0.62], push: [15, 0.8], sway: [9, 0.85], hips: [24, 0.85], torso: [21, 0.72], armL: [19, 0.66], armR: [19, 0.66], elbowL: [17, 0.6], elbowR: [17, 0.6], head: [13, 0.62], jaw: [24, 0.6], sL: [26, 0.95], sR: [26, 0.95], fall: [60, 1], sink: [60, 1] },
  settings: { hp: 6000, speed: 4.2, turnRate: 1.9, scale: 1, xp: 10000 },
  build, locomotion, deathPose, onEvent, render,
  attacks: COLOSSUS_ATTACKS,
};
