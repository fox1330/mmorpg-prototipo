import * as THREE from 'three';
import { tiger } from './tiger.js';
import { RAMPS } from '../powers/particles.js';
import { terrainHeight } from '../terrain.js';
import { buildModel } from '../player.js';

// ---------------------------------------------------------------------------
// Transformações do personagem (formas). Cada forma é um arquivo (ex.: tiger.js) com:
//   { id, name, icon, build(model) → { meshes, update(dt, body) }, defaults: {...}, eligible(progresso, cfg) }
// e entra em FORM_TYPES. A forma é montada nos pivôs do boneco: animações, golpes e armas seguem iguais.
//
//   const forms = createForms({ fx, shake, headless })
//   forms.set(corpo, 'tiger' | null, { quiet })   transforma / volta (quiet: sem efeitos, ex.: quem acabou de entrar)
//   forms.pick(progresso)  → id da forma que o personagem pode usar (ou null)
//   forms.update(dt)       tamanho suave, cauda etc.
//   forms.forget(corpo)    corpo saiu do jogo
// Na forma, corpo.form = { id, icon, name, stats } e progress.js (applyEffects) multiplica os
// atributos com stats: { punch, power, size, resist, run }. O tamanho do corpo vem de stats.scale.
// O mesmo código roda no servidor (headless: sem modelo nem efeitos).
// ---------------------------------------------------------------------------
export const FORM_TYPES = [tiger];
export const FORMS = Object.fromEntries(FORM_TYPES.map((f) => [f.id, f]));
const rnd = (a, b) => a + Math.random() * (b - a);

export function createForms({ fx = null, shake = null, headless = false } = {}) {
  const settings = {
    enabled: true,
    doubleTap: 0.35,   // apertar duas vezes o Power Up dentro desse tempo (s) volta ao normal
    effects: 1,        // efeitos da transformação (x)
    ...Object.fromEntries(FORM_TYPES.map((f) => [f.id, { ...f.defaults }])),
  };
  const hooks = { onChange: [] }; // f(corpo, id, anterior)
  const bodies = new Map();       // corpo → { id, cur, pop, built: { forma: { meshes, update } } }
  const stateOf = (body) => {
    let s = bodies.get(body);
    if (!s) { s = { id: null, cur: 1, pop: 0, built: {}, baseR: body.selfCollider?.r, baseH: body.selfCollider?.h }; bodies.set(body, s); }
    return s;
  };
  // body.sizeMul: corpo maior que o normal na forma (ex.: boss Kheigar)
  const scaleOf = (id, body = null) => (id ? Math.max(0.3, settings[id].scale) : 1) * (body?.sizeMul || 1);

  function pick(progressState) {
    if (!settings.enabled) return null;
    const f = FORM_TYPES.find((d) => d.eligible(progressState, settings[d.id]));
    return f ? f.id : null;
  }

  function applyScale(body, s, k) {
    if (body.model?.root) body.model.root.scale.setScalar(k);
    if (body.selfCollider && s.baseR) { body.selfCollider.r = s.baseR * k; body.selfCollider.h = s.baseH * k; }
  }

  function set(body, id, { quiet = false } = {}) {
    id = id && FORMS[id] ? id : null;
    const s = stateOf(body), prev = s.id;
    if (prev === id) return false;
    s.id = id;
    const d = id ? FORMS[id] : null;
    body.form = d ? { id, name: d.name, icon: d.icon, get stats() { return settings[id]; } } : null;
    if (!headless && body.model) {
      if (id && !s.built[id]) s.built[id] = d.build(body.model);
      body.model.root.traverse((o) => {
        if (!o.isMesh) return;
        if (o.userData.base) o.visible = !id;
        else if (o.userData.form) o.visible = o.userData.form === id;
      });
      body.model.weaponHolder?.refit?.(); // corpo maior ou menor: a arma guardada encosta de novo
    }
    if (headless || quiet || !fx) { s.cur = scaleOf(id, body); s.pop = 0; applyScale(body, s, s.cur); }
    else { s.pop = 1; burst(body, id); if (id) roarPose(body); }
    for (const f of hooks.onChange) f(body, id, prev);
    return true;
  }

  function forget(body) {
    bodies.delete(body);
  }

  // ---------- efeitos (navegador) ----------
  function burst(body, id) {
    const p = body.position, q = (fx.settings?.quality ?? 1) * settings.effects;
    if (q <= 0) return;
    const c = new THREE.Vector3(p.x, p.y + 1.2, p.z);
    const g = terrainHeight(p.x, p.z);
    if (id) {
      shake?.(2.2 * settings.effects, c);
      fx.flash(c, 6, new THREE.Color(3.2, 1.7, 0.5), 0.45);
      fx.light(c, 0xff9a40, 700, 30, 1.0);
      fx.ring(new THREE.Vector3(p.x, g + 0.2, p.z), 9, 0.8, new THREE.Color(2.2, 1.0, 0.3));
      fx.shell?.(c, 6, 0.9, new THREE.Color(1.6, 0.8, 0.25), { reach: 0.6 });
      for (let i = 0; i < 160 * q; i++) {
        const a = rnd(0, Math.PI * 2), r = rnd(0.2, 0.8);
        fx.embers.emit({ pos: new THREE.Vector3(p.x + Math.cos(a) * r, p.y + rnd(0, 2.2), p.z + Math.sin(a) * r),
          vel: new THREE.Vector3(Math.cos(a) * rnd(2, 9), rnd(3, 16), Math.sin(a) * rnd(2, 9)), life: rnd(0.6, 1.6), size: [0.16, 0.04], ramp: RAMPS.ember, drag: 0.8, buoyancy: 2 });
      }
    } else {
      shake?.(0.6 * settings.effects, c);
      fx.flash(c, 3, new THREE.Color(2.2, 1.6, 1.1), 0.3);
    }
    for (let i = 0; i < (id ? 70 : 45) * q; i++) {
      const a = rnd(0, Math.PI * 2), sp = rnd(3, id ? 14 : 6);
      fx.smoke.emit({ pos: new THREE.Vector3(p.x + Math.cos(a) * 0.5, g + rnd(0.1, 1.8), p.z + Math.sin(a) * 0.5),
        vel: new THREE.Vector3(Math.cos(a) * sp, rnd(0.5, 3), Math.sin(a) * sp), life: rnd(0.8, 1.8), size: [rnd(0.8, 1.4), rnd(2.5, 4.5)],
        ramp: RAMPS.steam, alpha: 0.16, drag: 1.4, buoyancy: 0.6, turbulence: 1.5 });
    }
  }

  // rugido ao transformar: peito para fora, braços abertos e flexionados, cabeça para cima
  function roarPose(body) {
    if (!body.playAction) return;
    body.playAction({
      dur: 1.25, blendIn: 0.12, blendOut: 0.35, roar: true,
      pose(m, t, w) {
        const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
        const k = THREE.MathUtils.smoothstep(t, 0.05, 0.35), j = (Math.random() - 0.5) * 0.04 * k;
        L(m.torso.rotation, 'x', -0.28 * k + j);
        L(m.head.rotation, 'x', -0.45 * k);
        L(m.armL.rotation, 'x', -0.35 * k); L(m.armR.rotation, 'x', -0.35 * k);
        L(m.armL.rotation, 'z', -1.05 * k + j); L(m.armR.rotation, 'z', 1.05 * k - j);
        L(m.legL.rotation, 'x', 0.25 * k); L(m.legR.rotation, 'x', -0.25 * k);
      },
    });
  }

  // ---------- passo ----------
  function update(dt) {
    for (const [body, s] of bodies) {
      // cresce/encolhe suave, com um "pulo" de tamanho na hora da troca
      const want = scaleOf(s.id, body);
      s.cur += (want - s.cur) * (1 - Math.exp(-5 * dt));
      s.pop = Math.max(0, s.pop - dt / 0.5);
      const k = s.cur * (1 + Math.sin(s.pop * Math.PI) * 0.1 * (s.id ? 1 : -0.5));
      applyScale(body, s, k);
      if (s.id) s.built[s.id]?.update(dt, body);
      if (!s.id && Math.abs(s.cur - 1) < 1e-3 && s.pop <= 0) { applyScale(body, s, 1); if (headless) bodies.delete(body); }
    }
  }

  // aquecimento dos shaders: monta as formas num boneco longe do mundo e compila
  function warmup(scene, compile) {
    if (headless || !scene) return;
    const m = buildModel();
    for (const f of FORM_TYPES) f.build(m);
    m.root.position.set(-3000, -50, 3000);
    scene.add(m.root);
    compile?.();
    scene.remove(m.root);
  }

  return { settings, hooks, types: FORMS, set, pick, forget, update, warmup, formOf: (body) => body.form?.id || null };
}
