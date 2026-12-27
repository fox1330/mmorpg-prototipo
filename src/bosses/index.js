import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { createBoss, BOSS_COMMON } from './boss.js';
import { colossus } from './colossus.js';
import { LAVA } from './colossus-moves.js';

// ---------------------------------------------------------------------------
// Sistema de bosses: registra os tipos, invoca, atualiza, manda pela rede e desenha os efeitos.
// Boss novo = um arquivo como colossus.js + uma linha em BOSS_TYPES.
//
//   const bosses = createBossSystem({ scene, colliders, health, targets, emit, view, remote, headless })
//     targets() → [{ id, life, fighter, character }]  quem o boss pode atacar
//     emit(ev)  → eventos (servidor: vão para os navegadores; solo: viram efeitos na hora)
//     view      → navegador: { fx, explode, blast, scorch, shake, camera, fxScene, worldScene, hud }
//     remote    → multiplayer no navegador: não simula, só recebe (applyNet/onEvent)
//   bosses.spawn('colossus', { x, z }, facing) · bosses.clear() · bosses.update(dt)
//   bosses.netState() / applyNet(A, B, k, dt) · bosses.onEvent(ev) · bosses.lifeById('B1')
//   bosses.types[id] = { def, settings, attacks }  (configurações do painel; iguais para todos do tipo)
// ---------------------------------------------------------------------------
export const BOSS_TYPES = [colossus];

export function createBossSystem({ scene, colliders, health, targets = () => [], emit = () => {}, view = null, remote = false, headless = false }) {
  const settings = {
    enabled: true,
    cameraPull: 6,      // câmera se afasta perto de um boss (m) para caber a luta
    hudRange: 90,       // barra de vida aparece a essa distância
  };
  const types = {};
  for (const def of BOSS_TYPES) {
    types[def.id] = {
      def,
      settings: { ...BOSS_COMMON, ...def.settings },
      attacks: Object.fromEntries(def.attacks.map((a) => [a.id, { ...a.defaults }])),
    };
  }
  const list = [];
  let nextId = 1;
  const hooks = { onEvent: [], onReward: [] }; // onReward(targetId, xp, boss): quem simula dá o XP

  // eventos: na simulação local (solo) viram efeitos aqui mesmo
  const send = (ev) => { if (ev.e === 'die' && !remote) reward(ev); emit(ev); if (!remote) onEvent(ev); };

  // recompensa: todo alvo vivo perto do boss na hora da morte ganha o XP dele
  function reward(ev) {
    const b = byId(ev.b);
    const xp = Math.max(0, Math.round(b?.settings.xp || 0));
    if (!b || !xp) return;
    const R = b.settings.xpRange;
    ev.xp = xp; ev.to = [];
    for (const t of targets()) {
      if (!t.life?.alive || t.character.position.distanceTo(b.st.pos) > R) continue;
      ev.to.push(t.id);
      for (const f of hooks.onReward) f(t.id, xp, b);
    }
  }

  function spawn(typeId, pos, facing = 0, id = null, { quiet = false } = {}) {
    const T = types[typeId];
    if (!T) return null;
    const bid = id ?? nextId++;
    if (id != null) nextId = Math.max(nextId, id + 1);
    const b = createBoss(T.def, { id: bid, scene, colliders, health, emit: send, targets, settings: T.settings, attackSettings: T.attacks,
      position: pos, facing, headless, remote });
    b.type = typeId;
    b.ctx.view = view;
    list.push(b);
    if (!remote && !quiet) send({ k: 'boss', b: bid, e: 'spawn' });
    return b;
  }
  function remove(b) {
    const i = list.indexOf(b);
    if (i >= 0) list.splice(i, 1);
    b.dispose();
    if (view) freeView(b);
  }
  function clear() { for (const b of [...list]) remove(b); }
  const byId = (id) => list.find((b) => b.id === id) || null;

  // ---------- passo ----------
  function update(dt) {
    for (const b of [...list]) {
      if (!remote) b.update(dt);
      if (b.gone && !remote) { remove(b); continue; }
      // segurança (navegador no multiplayer): quem está na mão de um boss que não está agarrando cai
      if (remote && b.grabber.holding && (!b.st.attack || !b.st.attack.def.grab || !b.grabber.holding.life?.alive)) b.grabber.drop();
    }
    if (view) renderView(dt);
  }

  // ---------- rede ----------
  const TYPE_IDS = BOSS_TYPES.map((d) => d.id);
  function netState() { return list.map((b) => [b.id, TYPE_IDS.indexOf(b.type), ...b.netState()]); }
  function applyNet(A, B, k, dt) {
    if (!B) return;
    const seen = new Set();
    for (const nb of B) {
      const [id, ti] = nb;
      seen.add(id);
      let b = byId(id);
      if (!b) b = spawn(TYPE_IDS[ti], { x: nb[2], z: nb[4] }, nb[5], id);
      if (!b) continue;
      const na = A?.find((x) => x[0] === id) || nb;
      b.applyNet(na.slice(2), nb.slice(2), k, dt);
      // vida (vem junto)
      const hp = nb[16], mh = nb[17];
      if (hp > 0 && !b.life.alive) health.revive(b.life);
      if (b.life.alive) { if (hp <= 0) health.kill(b.life, 'fall'); else health.setHp(b.life, hp, mh); }
    }
    for (const b of [...list]) if (!seen.has(b.id)) remove(b);
  }

  function onEvent(ev) {
    const b = byId(ev.b);
    if (view && b) b.def.onEvent?.(view, ev, b);
    for (const f of hooks.onEvent) f(ev, b);
  }

  function lifeById(netId) {
    const id = +String(netId).slice(1);
    return byId(id)?.life || null;
  }
  // boss vivo mais perto (barra de vida, câmera)
  function nearest(pos, range = Infinity) {
    let best = null, bd = range;
    for (const b of list) {
      if (!b.life.alive) continue;
      const d = Math.hypot(b.st.pos.x - pos.x, b.st.pos.z - pos.z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  // ---------- efeitos do navegador ----------
  let viewState = null;
  if (view) viewState = createViewKit(view);
  function freeView(b) { viewState?.freeBoss(b); }
  function renderView(dt) {
    viewState.begin();
    for (const b of list) {
      b.def.render?.(view, b, dt);
      const a = b.st.attack;
      if (a && a.def.render && b.st.mode !== 'dead') a.def.render(view, b.ctx, a.t, dt);
    }
    viewState.end(dt);
  }
  if (view) Object.assign(view, viewState.api);

  // aquece os shaders: um de cada tipo bem longe, desenha uma vez e some
  function warmup(onStep) {
    if (!view) return;
    const temp = BOSS_TYPES.map((d, i) => spawn(d.id, { x: 3000 + i * 40, z: 3000 }, 0, null, { quiet: true }));
    for (const b of temp) b.applyPose(0.016);
    const orb = view.makeOrb(); orb.position.set(3000, terrainHeight(3000, 3000) + 5, 3000);
    const tele = viewState.teleFor({ id: -1 }, 0); tele.set(3000, 3000, 5, 0.5); const cold = view.warmWave(); view.beam({ id: -1 }, new THREE.Vector3(3000, 5, 3000), new THREE.Vector3(3010, 0, 3000), 1);
    onStep?.(); cold();
    view.freeOrb(orb); tele.hide();
    for (const b of temp) remove(b);
    viewState.freeBoss({ id: -1 });
    nextId = 1;
  }

  return { settings, types, list, hooks, view, spawn, remove, clear, update, netState, applyNet, onEvent, lifeById, nearest, byId, warmup };
}

// ---------- kit de efeitos (avisos no chão, bola de energia, luz da boca, efeitos que andam) ----------
const EARTH = [new THREE.Color(0.42, 0.35, 0.27), new THREE.Color(0.3, 0.25, 0.2), new THREE.Color(0.2, 0.17, 0.14)];
const P2 = Math.PI / 2;
const teleGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
function teleMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0xff4020) }, uK: { value: 0 }, uTime: { value: 0 } },
    transparent: true, depthWrite: false, depthTest: false, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uK, uTime; varying vec2 vUv;
      void main(){
        float r = length(vUv);
        if (r > 1.0) discard;
        float edge = smoothstep(0.92, 0.985, r) * (1.0 - smoothstep(0.985, 1.0, r));
        float fill = step(r, uK) * 0.22 + smoothstep(uK - 0.03, uK, r) * step(r, uK) * 0.6; // enche até o impacto
        float pulse = 0.75 + 0.25 * sin(uTime * 14.0);
        float a = (edge * 0.9 + fill + 0.08) * pulse;
        gl_FragColor = vec4(uColor * (1.2 + edge), a);
      }`,
  });
}
// onda no chão: muralha baixa de terra e brasa que cresce
const waveGeo = new THREE.CylinderGeometry(1, 1, 1, 72, 1, true).translate(0, 0.5, 0);
const waveMaterial = () => new THREE.ShaderMaterial({
  uniforms: { uA: { value: 1 }, uTime: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform float uA, uTime; varying vec2 vU;
    void main(){
      float a = vU.x * 6.28318, n = 0.5 + 0.22 * sin(a * 23.0 + uTime * 7.0) + 0.16 * sin(a * 57.0 - uTime * 11.0) + 0.12 * sin(a * 9.0), top = 0.45 + 0.55 * n, h = vU.y / top;
      if (h > 1.0) discard;
      vec3 c = mix(vec3(1.7, 0.5, 0.08), vec3(0.16, 0.11, 0.08), smoothstep(0.05, 0.6, h));
      gl_FragColor = vec4(c, (1.0 - h * h) * 0.85 * uA);
    }`,
});
// jato de lava: cilindro com lava correndo (z = da boca até o chão)
const beamGeo = new THREE.CylinderGeometry(1, 0.55, 1, 20, 12, true).rotateX(P2).translate(0, 0, 0.5);
const beamMaterial = () => new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uLen: { value: 20 }, uGey: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  vertexShader: `uniform float uTime, uLen, uGey; varying vec3 vP; varying vec3 vN, vV;
    void main(){ vP = position; float w = mix(1.0, 0.8 + 1.1 * pow(1.0 - position.z, 5.0) + 0.9 * pow(max(position.z, 0.0), 4.0), uGey) * (1.0 + 0.16 * sin(position.z * uLen * 0.9 - uTime * 26.0) + 0.09 * sin(position.z * uLen * 2.3 - uTime * 41.0 + atan(position.y, position.x) * 3.0));
      vec4 p = modelMatrix * vec4(position.xy * w, position.z, 1.0); vN = normalize(mat3(modelMatrix) * vec3(position.xy, 0.0)); vV = cameraPosition - p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
  fragmentShader: /* glsl */ `uniform float uTime, uLen, uGey; varying vec3 vP; varying vec3 vN, vV;
    void main(){
      float a = atan(vP.y, vP.x), z = vP.z * uLen, f = abs(dot(normalize(vN), normalize(vV + 1e-4)));
      float n = 0.5 + 0.25 * sin(z * 1.1 - uTime * 34.0 + sin(a * 2.0) * 2.0) + 0.25 * sin(z * 2.7 - uTime * 52.0 + a * 3.0);
      float e = f + (n - 0.5) * 0.95 + 0.24 * sin(a * 5.0 + z * 3.3 - uTime * 30.0) + 0.12 * sin(a * 9.0 - z * 5.1 + uTime * 37.0); e -= uGey * smoothstep(0.5, 1.0, vP.z) * (0.75 + 0.6 * sin(a * 4.0 + uTime * 9.0)); // beirada rasgada, não um cone liso
      vec3 c = mix(vec3(0.8, 0.05, 0.0), vec3(2.0, 0.5, 0.04), clamp(e * 0.9, 0.0, 1.0)); c += vec3(1.0, 0.7, 0.25) * smoothstep(0.8, 1.15, e);
      gl_FragColor = vec4(c, smoothstep(0.12, 0.4, e) * 0.95);
    }`,
});
const orbGeo = new THREE.IcosahedronGeometry(1, 3);
const orbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.34, 0.03), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
const orbCoreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.75, 0.1) });

function createViewKit(view) {
  const world = view.worldScene || view.fxScene;
  const teles = new Map();      // "boss:i" → { mesh, used }
  const orbs = new Map();       // boss → orb (da boca)
  const pool = [];              // bolas livres
  const live = [];              // efeitos que andam: fn(dt) → true enquanto vivo
  const mouth = new Map();      // boss → { slot, pos, used }
  let time = 0;
  const rocksHeld = new Map(), rocksFree = [];
  const newRock = (c) => { const m = c.model?.boulder?.() || new THREE.Mesh(orbGeo, orbMat); m.visible = false; return m; };
  const beams = new Map(), waves = [], slots = new Set(); // ondas livres · avisos em uso
  function newWave() { const m = new THREE.Mesh(waveGeo.clone(), waveMaterial()); m.frustumCulled = false; m.renderOrder = 6; return m; }

  function makeOrb() {
    let o = pool.pop();
    if (!o) {
      o = new THREE.Group();
      o.add(new THREE.Mesh(orbGeo, orbMat));
      const core = new THREE.Mesh(orbGeo, orbCoreMat); core.scale.setScalar(0.55); o.add(core);
      o.frustumCulled = false;
    }
    o.visible = true;
    view.fxScene.add(o);
    return o;
  }
  function freeOrb(o) { o.visible = false; view.fxScene.remove(o); pool.push(o); }

  function teleFor(c, i) {
    const key = c.id + ':' + i;
    let t = teles.get(key);
    if (!t) {
      const mesh = new THREE.Mesh(teleGeo, teleMaterial());
      mesh.renderOrder = 20; mesh.frustumCulled = false; mesh.visible = false;
      world.add(mesh);
      t = { mesh, used: false,
        set(x, z, r, k, color = 0xff4020) {
          t.used = true;
          mesh.visible = true;
          mesh.position.set(x, terrainHeight(x, z) + 0.25, z);
          mesh.scale.set(r, 1, r);
          mesh.material.uniforms.uK.value = Math.max(0, Math.min(1, k));
          mesh.material.uniforms.uColor.value.setHex(color);
        },
        hide() { mesh.visible = false; t.used = false; },
      };
      teles.set(key, t);
    }
    return t;
  }

  // coluna de lava do gêiser: sobe de uma vez, fica meio segundo jorrando e afina (o mesmo material do jato)
  const cols = [], newCol = () => { const m = new THREE.Mesh(beamGeo, beamMaterial()); m.frustumCulled = false; m.renderOrder = 7; m.rotation.x = -P2; m.material.uniforms.uGey.value = 1; return m; };
  function column(x, y, z, r) {
    const m = cols.pop() || newCol(), H = (8.5 + r * 0.5) * (0.8 + Math.random() * 0.4), off = Math.random() * 9; let t = 0; world.add(m); m.visible = true; m.position.set(x, y - 0.3, z);
    live.push((dt) => {
      t += dt; if (t > 0.8) { m.visible = false; world.remove(m); cols.push(m); return false; }
      const up = 1 - (1 - Math.min(1, t / 0.14)) ** 2, fade = Math.min(1, (0.8 - t) / 0.3), h = H * up * (0.55 + 0.45 * fade), w = r * 0.42 * (0.35 + 0.65 * fade) * (1 + Math.sin(t * 45 + off) * 0.06);
      m.scale.set(w, w, h); m.material.uniforms.uLen.value = h; m.material.uniforms.uTime.value = time + off;
      if (t < 0.55) for (let i = 0, n = dt * 90 * (view.fx.settings.quality ?? 1); i < n; i++) { const a = Math.random() * 6.283, c = Math.cos(a), s = Math.sin(a), k = Math.random(); view.fx.fire.emit({ pos: new THREE.Vector3(x + c * r * 0.3, y + k * h, z + s * r * 0.3), vel: new THREE.Vector3(c * 2.5, 12 + Math.random() * 14, s * 2.5), life: 0.25 + Math.random() * 0.35, size: [r * 0.4, r * 0.7], ramp: LAVA, drag: 1, buoyancy: -8 }); }
      return true;
    });
  }

  const api = {
    tele: (c, i) => teleFor(c, i),
    // jato (boca → chão), só enquanto for chamado a cada quadro
    beam(c, from, to, r) {
      let b = beams.get(c.id); if (!b) { b = new THREE.Mesh(beamGeo, beamMaterial()); b.frustumCulled = false; b.renderOrder = 7; world.add(b); beams.set(c.id, b); }
      b.userData.used = true; b.visible = true; b.position.copy(from); b.lookAt(to); const L = from.distanceTo(to); b.scale.set(r, r, L); b.material.uniforms.uLen.value = L; b.material.uniforms.uTime.value = time; return b;
    },
    // pedregulho na mão (e voando): pedra com veios de lava, reaproveitada
    boulder(c) { let o = rocksHeld.get(c.id); if (!o) { o = rocksFree.pop() || newRock(c); rocksHeld.set(c.id, o); } if (!o.parent) world.add(o); o.userData.used = true; return o; },
    takeBoulder(c) { const o = rocksHeld.get(c.id) || rocksFree.pop() || newRock(c); rocksHeld.delete(c.id); o.userData.used = false; o.visible = true; if (!o.parent) world.add(o); return o; },
    freeBoulder(o) { o.visible = false; rocksFree.push(o); },
    orb(c) {
      let o = orbs.get(c.id);
      if (!o) { o = makeOrb(); orbs.set(c.id, o); }
      o.userData.used = true;
      return o;
    },
    mouthLight(c, pos, intensity) {
      if (!pos || !view.fx.light) return;
      let m = mouth.get(c.id);
      if (!m) { m = { pos: new THREE.Vector3(), slot: null }; mouth.set(c.id, m); }
      m.pos.copy(pos);
      if (!m.slot || m.slot.follow !== m.pos || !m.slot.busy) m.slot = view.fx.light(pos, 0xff6a20, intensity, 35, 0.3, m.pos);
      if (m.slot) { m.slot.t = 0; m.slot.peak = intensity; }
    },
    // onda no chão (evento 'wave'): anel que cresce acompanhando o terreno
    wave({ x, z, sp, mx, d = 0 }) {
      let t = -d; const m = waves.pop() || newWave(), P = m.geometry.attributes.position, q = view.fx.settings.quality ?? 1; world.add(m); m.visible = false; m.position.set(x, 0, z);
      live.push((dt) => {
        t += dt; if (t < 0) return true; const R = t * sp, k = R / mx; if (k >= 1) { m.visible = false; world.remove(m); waves.push(m); return false; }
        const h = 1.7 * Math.min(1, R / 3) * (1 - 0.35 * k), n = P.count / 2; m.scale.set(R, 1, R); m.visible = R > 0.5; m.material.uniforms.uA.value = Math.min(1, (1 - k) * 3); m.material.uniforms.uTime.value += dt;
        for (let i = 0; i < n; i++) { const y = terrainHeight(x + P.getX(i) * R, z + P.getZ(i) * R); P.setY(i, y + h); P.setY(i + n, y - 0.2); } P.needsUpdate = true;
        for (let i = 0, N = dt * (40 + R * 5) * q; i < N; i++) { const a = Math.random() * 6.283, c = Math.cos(a), s = Math.sin(a), px = x + c * R, pz = z + s * R; view.fx.smoke.emit({ pos: new THREE.Vector3(px, terrainHeight(px, pz) + 0.4, pz), vel: new THREE.Vector3(c * sp * 0.4, 1.5 + Math.random() * 3, s * sp * 0.4), life: 0.5 + Math.random() * 0.6, size: [0.7, 2.6], ramp: EARTH, alpha: 0.5, drag: 2, buoyancy: 0.2 }); }
        return true;
      });
    },
    // ponto que vai explodir (evento 'zone'): aviso que enche, depois coluna de lava
    zone(boss, { x, z, r, d }) {
      let t = 0, slot = 0; while (slots.has(slot)) slot++; slots.add(slot); const tele = teleFor({ id: 'zona' }, slot);
      live.push((dt) => {
        t += dt; if (t < d) { tele.set(x, z, r, t / d, 0xff5a18); return true; }
        tele.hide(); slots.delete(slot); const y = terrainHeight(x, z), q = view.fx.settings.quality ?? 1;
        for (let i = 0, n = 64 * q; i < n; i++) { const a = Math.random() * 6.283, k = Math.random(), c = Math.cos(a) * r * 0.5 * k, s = Math.sin(a) * r * 0.5 * k; view.fx.fire.emit({ pos: new THREE.Vector3(x + c, y + Math.random(), z + s), vel: new THREE.Vector3(c * 1.2, 14 + Math.random() * 26 * (1 - k * 0.55), s * 1.2), life: 0.45 + Math.random() * 0.5, size: [r * 0.75, r * 0.3], ramp: LAVA, drag: 0.8, buoyancy: 1, turbulence: 1.2 }); }
        for (let i = 0, n = 26 * q; i < n; i++) { const a = Math.random() * 6.283, v = 2 + Math.random() * 7; view.fx.embers.emit({ pos: new THREE.Vector3(x, y + 0.5, z), vel: new THREE.Vector3(Math.cos(a) * v, 8 + Math.random() * 14, Math.sin(a) * v), life: 0.7 + Math.random() * 0.8, size: [0.35, 0.1], ramp: LAVA, drag: 0.3, buoyancy: -16 }); }
        column(x, y, z, r);
        view.scorch(x, z, r * 0.8, 14, { dark: 0.55, max: 3, glow: 1.6 }); view.fx.light(new THREE.Vector3(x, y + 2, z), 0xff5a18, 260, 26, 0.5); view.shake.impulse(0.7 * Math.max(0, 1 - Math.hypot(view.camera.position.x - x, view.camera.position.z - z) / 60));
        return false;
      });
    },
    warmWave() { const m = newWave(); m.position.set(3000, 0, 3000); m.scale.set(3, 1, 3); world.add(m); return () => { world.remove(m); waves.push(m); }; },
    makeOrb, freeOrb,
    addFx(fn) { live.push(fn); },
  };

  return {
    api, teleFor,
    begin() {
      for (const t of teles.values()) t.used = false;
      for (const o of orbs.values()) o.userData.used = false;
      for (const o of beams.values()) o.userData.used = false; for (const o of rocksHeld.values()) o.userData.used = false;
    },
    end(dt) {
      time += dt;
      // o que não foi usado neste quadro some (ataque acabou / foi interrompido)
      for (const t of teles.values()) { if (!t.used) t.mesh.visible = false; t.mesh.material.uniforms.uTime.value = time; }
      for (const o of orbs.values()) if (!o.userData.used) o.visible = false;
      for (const o of beams.values()) if (!o.userData.used) o.visible = false; for (const o of rocksHeld.values()) if (!o.userData.used) o.visible = false;
      for (let i = live.length - 1; i >= 0; i--) if (!live[i](dt)) live.splice(i, 1);
    },
    freeBoss(b) {
      for (const [k, t] of teles) if (k.startsWith(b.id + ':')) { world.remove(t.mesh); teles.delete(k); /* material fica: descartar = recompilar o shader depois */ }
      const o = orbs.get(b.id); if (o) { freeOrb(o); orbs.delete(b.id); } const ro = rocksHeld.get(b.id); if (ro) { ro.visible = false; rocksFree.push(ro); rocksHeld.delete(b.id); }
      mouth.delete(b.id); const j = beams.get(b.id); if (j) { world.remove(j); beams.delete(b.id); }
    },
  };
}
