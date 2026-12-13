import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { createBoss, BOSS_COMMON } from './boss.js';
import { colossus } from './colossus.js';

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
    const tele = viewState.teleFor({ id: -1 }, 0); tele.set(3000, 3000, 5, 0.5);
    onStep?.();
    view.freeOrb(orb); tele.hide();
    for (const b of temp) remove(b);
    viewState.freeBoss({ id: -1 });
    nextId = 1;
  }

  return { settings, types, list, hooks, view, spawn, remove, clear, update, netState, applyNet, onEvent, lifeById, nearest, byId, warmup };
}

// ---------- kit de efeitos (avisos no chão, bola de energia, luz da boca, efeitos que andam) ----------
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
const orbGeo = new THREE.IcosahedronGeometry(1, 3);
const orbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 1.8, 0.35), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
const orbCoreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6, 3) });

function createViewKit(view) {
  const world = view.worldScene || view.fxScene;
  const teles = new Map();      // "boss:i" → { mesh, used }
  const orbs = new Map();       // boss → orb (da boca)
  const pool = [];              // bolas livres
  const live = [];              // efeitos que andam: fn(dt) → true enquanto vivo
  const mouth = new Map();      // boss → { slot, pos, used }
  let time = 0;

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

  const api = {
    tele: (c, i) => teleFor(c, i),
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
    makeOrb, freeOrb,
    addFx(fn) { live.push(fn); },
  };

  return {
    api, teleFor,
    begin() {
      for (const t of teles.values()) t.used = false;
      for (const o of orbs.values()) o.userData.used = false;
    },
    end(dt) {
      time += dt;
      // o que não foi usado neste quadro some (ataque acabou / foi interrompido)
      for (const t of teles.values()) { if (!t.used) t.mesh.visible = false; t.mesh.material.uniforms.uTime.value = time; }
      for (const o of orbs.values()) if (!o.userData.used) o.visible = false;
      for (let i = live.length - 1; i >= 0; i--) if (!live[i](dt)) live.splice(i, 1);
    },
    freeBoss(b) {
      for (const [k, t] of teles) if (k.startsWith(b.id + ':')) { world.remove(t.mesh); teles.delete(k); /* material fica: descartar = recompilar o shader depois */ }
      const o = orbs.get(b.id); if (o) { freeOrb(o); orbs.delete(b.id); }
      mouth.delete(b.id);
    },
  };
}
