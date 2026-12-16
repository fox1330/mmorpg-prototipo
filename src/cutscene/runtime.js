import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { TRACKS, segment, splineAt, sampleTrack, normalizeScene } from './defaults.js';
import { createActor } from './actors.js';
import { createEmitter, fireEffect } from './effects.js';

// ---------------------------------------------------------------------------
// Execução de uma cutscene: monta os atores e, a cada quadro, põe cada trilha no tempo atual.
//   const rt = createCutsceneRuntime(env, { overlay, audio })
//   rt.load(cena, { edit })   rt.play()  rt.pause()  rt.seek(t)  rt.unload()
//   rt.begin(dtReal) → { dt, scale }   anda o relógio (câmera lenta) e devolve o dt do mundo
//   rt.update(dt)                      atores, efeitos, clima (antes dos poderes)
//   rt.late()                          câmera e tela (no lugar da câmera do jogo)
// Trilhas 'value' são função do tempo: dá para voltar e avançar à vontade. Itens 'event' disparam
// quando o tempo passa por eles; 'span' com resume (partículas, som, aura) começam e param no bloco.
// Os valores do mundo mexidos pela cena (hora, vento, cores...) voltam ao normal no unload.
// ---------------------------------------------------------------------------
const D2R = THREE.MathUtils.degToRad, R2D = THREE.MathUtils.radToDeg;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const lerpAng = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const GRADE = ['exposure', 'saturation', 'contrast', 'warmth', 'vignette', 'bloomStrength'];

export function createCutsceneRuntime(env, { overlay, audio }) {
  const { camera, powers, powerUp, dayNight, wind, clouds, gfx, shake, destruction, MP } = env;
  let scene = null, edit = false, t = 0, playing = false, frozen = false, waiting = null, ended = false;
  let actors = new Map();
  const live = new Map();      // itens 'span' em andamento: id → { stop(), update?(dt) }
  const applied = new Map();   // trilhas de estado (arma, forma): id da trilha → id do item aplicado
  const holds = [];            // poderes segurados: { t, body, id }
  const confirmed = new Set(); // falas com "esperar" já confirmadas
  const pendingWorld = [];     // criaturas de verdade para surgir no fim
  const hooks = { onEnd: null, onWorld: null };
  let quietState = true;       // aplicar arma/forma sem efeitos (pulou no tempo)
  let shakeT = 0, skipK = null;

  // ---------- valores do mundo que a cena muda (e devolve) ----------
  const saved = new Map(); // objeto → { chave: { orig, last } }
  function put(obj, key, v) {
    let m = saved.get(obj);
    if (!m) saved.set(obj, m = {});
    if (!m[key]) m[key] = { orig: obj[key] };
    m[key].last = obj[key] = v;
  }
  function restore(obj = null, key = null) {
    for (const [o, m] of saved) {
      if (obj && o !== obj) continue;
      for (const [k, r] of Object.entries(m)) {
        if (key && k !== key) continue;
        // (a hora anda sozinha um pouquinho entre um quadro e outro)
        if (o[k] === r.last || (k === 'time' && Math.abs(o[k] - r.last) < 0.2)) o[k] = r.orig; // alguém mudou no meio (painel, servidor): fica o valor novo
        delete m[k];
      }
      if (!Object.keys(m).length) saved.delete(o);
    }
  }
  let gradeKey = '';

  const tracksOf = (type) => (scene ? scene.tracks.filter((x) => x.type === type && !x.mute) : []);
  const first = (type) => scene?.tracks.find((x) => x.type === type && !x.mute && x.keys.length) || null;
  const actorTrack = (type, id) => scene.tracks.find((x) => x.type === type && x.actor === id && !x.mute && x.keys.length) || null;

  // ---------- atores ----------
  function syncActors() {
    // recria quem mudou de aparência; quem só mudou de lugar continua o mesmo
    const keep = new Map();
    for (const d of scene?.actors || []) {
      const { x, y, z, ry, scale, name, hidden, ...shape } = d;
      const key = JSON.stringify(shape);
      const old = actors.get(d.id);
      if (old && old.key === key) { old.def = d; keep.set(d.id, old); continue; }
      const a = createActor(d, env);
      a.key = key;
      keep.set(d.id, a);
    }
    for (const [id, a] of actors) if (keep.get(id) !== a) a.dispose();
    actors = keep;
    applied.clear(); quietState = true;
  }

  const baseY = (d, x, z, y) => (d.ground ? terrainHeight(x, z) : 0) + y;
  // posição do ator no tempo (função pura da trilha de movimento)
  function actorPos(d, time, out = V(), tr = actorTrack('move', d.id)) {
    if (!tr) return out.set(d.x, baseY(d, d.x, d.z, d.y), d.z);
    const g = segment(tr.keys, time), K = tr.keys;
    const f = (k) => (tr.smooth && g.a !== g.b && g.a.ease !== 'hold' ? splineAt(K, g.i, g.k, k) : g.a[k] + (g.b[k] - g.a[k]) * g.k);
    const x = f('x'), z = f('z');
    return out.set(x, baseY(d, x, z, f('y')), z);
  }
  const p1 = V(), p2 = V(), EPS = 0.02;
  function moveDir(d, tr, time) { // para onde estava andando; parado: a última direção
    actorPos(d, time - EPS, p1, tr); actorPos(d, time + EPS, p2, tr);
    if (Math.hypot(p2.x - p1.x, p2.z - p1.z) > 0.004) return Math.atan2(p2.x - p1.x, p2.z - p1.z);
    const K = tr.keys;
    const g = segment(K, time);
    for (let i = g.i; i > 0; i--) if (Math.hypot(K[i].x - K[i - 1].x, K[i].z - K[i - 1].z) > 0.01 && K[i - 1].ease !== 'hold') {
      actorPos(d, K[i].t - EPS * 2, p1, tr); actorPos(d, K[i].t - 1e-4, p2, tr);
      if (p1.distanceTo(p2) > 1e-5) return Math.atan2(p2.x - p1.x, p2.z - p1.z);
      return Math.atan2(K[i].x - K[i - 1].x, K[i].z - K[i - 1].z);
    }
    for (let i = g.i; i < K.length - 1; i++) if (Math.hypot(K[i + 1].x - K[i].x, K[i + 1].z - K[i].z) > 0.01) return Math.atan2(K[i + 1].x - K[i].x, K[i + 1].z - K[i].z);
    return D2R(d.ry);
  }
  function actorFacing(d, time, depth = 0) {
    const tr = actorTrack('move', d.id);
    if (!tr) return D2R(d.ry);
    const at = (k) => {
      if (k.face === 'actor' && k.faceTo && k.faceTo !== d.id) {
        const o = scene.actors.find((x) => x.id === k.faceTo);
        if (o) { const a = actorPos(d, time), b = actorPos(o, time); if (Math.hypot(b.x - a.x, b.z - a.z) > 0.01) return Math.atan2(b.x - a.x, b.z - a.z); }
      }
      return k.face === 'path' ? moveDir(d, tr, time) : D2R(k.ry);
    };
    const g = segment(tr.keys, time);
    return g.a === g.b ? at(g.a) : lerpAng(at(g.a), at(g.b), g.a.face === g.b.face && g.a.face === 'path' ? 0 : THREE.MathUtils.clamp(g.k, 0, 1));
  }
  function animAt(a, time) {
    const tr = actorTrack('anim', a.id);
    if (!tr) return null;
    let it = null;
    for (const k of tr.keys) if (k.t <= time && time < k.t + k.d) it = k; // o que começou por último manda
    if (!it) return null;
    const local = time - it.t, len = Math.max(0.05, a.clipLength(it.anim) || it.d);
    let u;
    if (it.loop) u = ((it.offset + local * it.speed) / len) % 1;
    else if (it.fit) u = THREE.MathUtils.clamp(it.offset / len + (local / it.d) * (1 - Math.min(0.95, it.offset / len)), 0, 1);
    else u = Math.min(1, (it.offset + local * it.speed) / len);
    const b = Math.min(0.12, it.d * 0.25);
    return { name: it.anim, u, w: Math.max(0, Math.min(1, local / b, (it.d - local) / b)) };
  }
  function actorState(a, time) {
    const d = a.def, tr = actorTrack('move', a.id), pos = actorPos(d, time, V(), tr);
    const vel = V();
    let pose = 'auto';
    if (tr) {
      const g = segment(tr.keys, time);
      pose = g.a.pose;
      if (g.a !== g.b && g.a.ease !== 'hold') {
        actorPos(d, Math.max(g.a.t, time - EPS), p1, tr); actorPos(d, Math.min(g.b.t, time + EPS), p2, tr);
        vel.copy(p2).sub(p1).divideScalar(Math.max(1e-3, Math.min(g.b.t, time + EPS) - Math.max(g.a.t, time - EPS)));
      }
    }
    if (!playing) vel.set(0, 0, 0); // parado no editor: não fica andando no lugar
    const lk = actorTrack('look', a.id), L = lk ? sampleTrack(lk, time) : null;
    return { pos, ry: actorFacing(d, time), vel, pose, anim: animAt(a, time), visible: (L ? L.visible : !d.hidden) && !a.gone,
      scale: d.scale * (L ? Math.max(0.001, L.scale) : 1), tilt: L?.tilt || 0, roll: L?.roll || 0, spin: L?.spin || 0 };
  }

  // arma e forma: vale o último item já passado
  function applyStates() {
    for (const tr of scene.tracks) {
      if (!TRACKS[tr.type].state || tr.mute) continue;
      const a = actors.get(tr.actor);
      if (!a) continue;
      let k = null;
      for (const x of tr.keys) if (x.t <= t + 1e-6) k = x;
      const key = k ? JSON.stringify(k) : '-';
      if (applied.get(tr.id) === key) continue;
      const before = applied.get(tr.id);
      applied.set(tr.id, key);
      if (tr.type === 'weapon') { if (k) a.setWeapon(k.weapon); else if (before) a.setWeapon(a.def.kind === 'player' ? env.player.model.weaponHolder?.id || 'fists' : a.def.weapon); }
      else if (tr.type === 'form') { const id = k ? (k.form === 'none' ? '' : k.form) : (a.def.kind === 'player' ? env.player.form?.id || '' : ''); if (id !== a.form) a.setForm(id, quietState || k?.quiet || !playing); }
    }
    quietState = false;
  }

  // ---------- onde (ponto do mundo ou preso num ator) ----------
  function whereAt(k, out = V()) {
    const a = k.at ? actors.get(k.at) : null;
    if (!a) return out.set(k.x, k.y, k.z);
    a.point(k.part, out);
    const f = a.body.facing;
    return out.add(V(k.x * Math.cos(f) + k.z * Math.sin(f), k.y, -k.x * Math.sin(f) + k.z * Math.cos(f)));
  }

  // ---------- eventos ----------
  function fire(tr, k) {
    if (tr.type === 'flash') { powers.fx.screenFlash(k.opacity, k.time, k.color, k.dark ? 'multiply' : 'screen'); return; }
    if (tr.type === 'fx') {
      const at = whereAt(k), to = k.kind === 'bolt' ? (k.to && actors.get(k.to) ? actors.get(k.to).point('body').add(V(0, actors.get(k.to).height * 0.6, 0)) : V(k.tx, k.ty, k.tz)) : null;
      const a = k.at ? actors.get(k.at) : null;
      if (a && (k.kind === 'fire' || k.kind === 'shock')) { // fogo e choque acompanham o ator
        const f = V().copy(at);
        follow.push({ p: f, k, left: k.time + 0.5 });
        fireEffect(powers, k, f, to);
      } else fireEffect(powers, k, at, to);
      return;
    }
    if (tr.type === 'power') return castPower(tr, k);
    if (tr.type === 'world') return worldAction(k);
  }
  const follow = [];
  function castPower(tr, k) {
    const a = actors.get(tr.actor);
    if (!a) return;
    const from = V().copy(a.body.position).setY(a.body.position.y + Math.min(2.5, a.height * 0.7));
    let aim;
    const tg = k.aim === 'actor' ? actors.get(k.target) : null;
    if (tg) aim = tg.point('body').add(V(0, tg.height * 0.5, 0));
    else if (k.aim === 'point') aim = V(k.x, k.y, k.z);
    else {
      const f = a.body.facing;
      aim = from.clone().add(V(Math.sin(f) * k.dist, 0, Math.cos(f) * k.dist));
      aim.y = Math.max(aim.y - (a.body.flying ? 0 : 1), terrainHeight(aim.x, aim.z) + 0.2);
    }
    const dir = aim.clone().sub(from);
    if (dir.lengthSq() < 1e-4) dir.set(Math.sin(a.body.facing), 0, Math.cos(a.body.facing));
    dir.normalize();
    if (k.aim !== 'forward' && Math.hypot(dir.x, dir.z) > 0.05) { const f = Math.atan2(dir.x, dir.z); a.face(f, 0.6 + Math.min(k.hold, 3)); a.body.facing = f; }
    // quem mira num ator continua mirando nele (jatos, raios contínuos)
    const aimRay = () => { const o = V().copy(a.body.position).setY(a.body.position.y + 1.4), q = tg ? tg.point('body').add(V(0, tg.height * 0.5, 0)) : aim; return { origin: o, dir: q.clone().sub(o).normalize() }; };
    try {
      powers.castRemote(k.power, { caster: a.body, casterLife: null, aim: aim.toArray(), dir: dir.toArray(), scale: { dmg: 1, size: k.size }, spare: () => true, aimRay });
      holds.push({ t: k.t + k.hold, body: a.body, id: k.power });
    } catch (e) { console.warn('[cutscene] poder', k.power, e); }
  }
  function worldAction(k) {
    if (edit) return; // prévia: não mexe no jogo de verdade
    const a = k.at ? actors.get(k.at) : null;
    if (k.action === 'spawn' || k.action === 'boss') {
      const p = a ? a.body.position : V(k.x, k.y, k.z);
      pendingWorld.push({ ...k, x: p.x, z: p.z, facing: a ? a.body.facing : 0, after: true });
    } else hooks.onWorld?.({ ...k, ...(a ? { x: a.body.position.x, z: a.body.position.z } : {}) });
  }

  // ---------- itens com duração que precisam começar e parar ----------
  function runSpans(dt) {
    const want = new Set();
    for (const tr of scene.tracks) {
      if (!TRACKS[tr.type].resume || tr.mute) continue;
      for (const k of tr.keys) {
        if (!(k.t <= t && t < k.t + k.d) || (waiting && tr.type !== 'sound' && k.t + k.d <= t + 0.01)) continue;
        want.add(k.id);
        let L = live.get(k.id);
        // mudou no editor enquanto tocava: recomeça com os valores novos
        const key = edit ? JSON.stringify(k) : '';
        if (L && L.key !== key) { L.stop(true); live.delete(k.id); L = null; }
        if (!L) {
          if (!playing) continue;
          L = startSpan(tr, k); L.key = key; live.set(k.id, L);
        }
        if (playing) L.update?.(dt);
      }
    }
    for (const [id, L] of live) if (!want.has(id)) { L.stop(false); live.delete(id); }
  }
  function startSpan(tr, k) {
    if (tr.type === 'particles') {
      const e = createEmitter(powers, k), p = V();
      return { update: (dt) => e.update(dt, whereAt(k, p), k.at ? actors.get(k.at)?.body.facing || 0 : 0), stop() {} };
    }
    if (tr.type === 'sound') {
      const h = audio.play(k.src, { volume: k.volume, pitch: k.pitch, loop: k.loop, fadeIn: k.fadeIn, fadeOut: k.fadeOut, dur: k.d, offset: Math.max(0, t - k.t), auto: false });
      return { update: () => h.setRate(speedAt(t)), stop: (cut) => h.stop(cut ? 0.05 : undefined) };
    }
    const a = actors.get(tr.actor); // powerup
    if (!a) return { stop() {} };
    powerUp.clear?.(a.body);
    powerUp.start(a.body, { element: k.element });
    return { stop(cut) { if (!powerUp.chargeOf(a.body)) return; if (cut) powerUp.cancel(a.body); else powerUp.release(a.body, { level: k.level, explode: k.explode }); } };
  }
  function stopSpans() { for (const L of live.values()) L.stop(true); live.clear(); }

  // ---------- mundo: hora, clima, cores ----------
  const speedAt = (time) => { const s = first('speed'); return s ? Math.max(0.02, sampleTrack(s, time).v) : 1; };
  let fog = 1;
  function applyWorld() {
    const T = first('time');
    if (T) put(dayNight.settings, 'time', ((sampleTrack(T, t).hour % 24) + 24) % 24); else restore(dayNight.settings, 'time');
    const W = first('weather');
    fog = 1;
    if (W) {
      const w = sampleTrack(W, t);
      if (w.storm > 0) dayNight.setStorm(w.storm);
      put(wind, 'strength', w.wind); put(wind, 'direction', w.windDir); put(wind, 'wander', false);
      put(clouds.settings, 'coverage', w.clouds);
      fog = Math.max(0.1, w.fog);
    } else { restore(wind); restore(clouds.settings); }
    const G = first('grade');
    const key = G ? JSON.stringify(sampleTrack(G, t)) : '';
    if (key !== gradeKey) {
      gradeKey = key;
      if (G) { const g = sampleTrack(G, t); for (const k of GRADE) put(gfx.settings, k, g[k]); } else restore(gfx.settings);
      gfx.apply();
    }
    // as casas não quebram numa cena, a não ser que ela peça
    const breaks = !edit && !MP && scene.tracks.some((x) => !x.mute && ((x.type === 'power' && x.keys.some((k) => k.world)) || (x.type === 'world' && x.keys.some((k) => k.action === 'destroy'))));
    if (!breaks) put(destruction.settings, 'enabled', false); else restore(destruction.settings, 'enabled');
  }
  // dano direto dos poderes nas casas: bloqueado pela mesma regra
  const damageAt = destruction.damageAt;
  destruction.damageAt = (...a) => (scene && !destruction.settings.enabled ? [] : damageAt.apply(destruction, a));

  // ---------- câmera ----------
  function keyPose(k, time, from = null) { // posição e giro de um keyframe da câmera, neste instante
    const a = k.attach ? scene.actors.find((x) => x.id === k.attach) : null;
    const pos = V(k.x, k.y, k.z);
    if (a) {
      if (k.turn) pos.applyAxisAngle(V(0, 1, 0), actorFacing(a, time));
      pos.add(actorPos(a, time));
    }
    const q = new THREE.Quaternion();
    const L = k.look ? scene.actors.find((x) => x.id === k.look) : null;
    return { pos, L, q, orient(at) {
      let yaw = D2R(k.yaw), pitch = D2R(k.pitch);
      if (L) {
        const d = actorPos(L, time).add(V(0, k.lookY, 0)).sub(at);
        if (d.lengthSq() > 1e-6) { yaw = Math.atan2(-d.x, -d.z); pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)); }
      } else if (a && k.turn) yaw += actorFacing(a, time);
      return q.setFromEuler(new THREE.Euler(pitch, yaw, D2R(k.roll), 'YXZ'));
    } };
  }
  function cameraAt(time, tr = first('camera')) {
    if (!tr || !tr.keys.length) return null;
    const g = segment(tr.keys, time), K = tr.keys;
    const A = keyPose(g.a, time), B = g.a === g.b ? A : keyPose(g.b, time);
    const pos = V();
    const kk = THREE.MathUtils.clamp(g.k, 0, 1);
    if (g.a === g.b || g.a.ease === 'hold') pos.copy(A.pos);
    else if (tr.smooth) {
      const ks = [];
      for (let i = Math.max(0, g.i - 1); i <= Math.min(K.length - 1, g.i + 2); i++) { const p = i === g.i ? A.pos : i === g.i + 1 ? B.pos : keyPose(K[i], time).pos; ks.push({ t: K[i].t, ease: K[i].ease, x: p.x, y: p.y, z: p.z }); }
      const j = g.i > 0 ? 1 : 0;
      pos.set(splineAt(ks, j, g.k, 'x'), splineAt(ks, j, g.k, 'y'), splineAt(ks, j, g.k, 'z'));
    } else pos.lerpVectors(A.pos, B.pos, g.k);
    const q = A.orient(pos).clone();
    if (B !== A && kk > 0) q.slerp(B.orient(pos), kk);
    const num = (f) => g.a[f] + (g.b[f] - g.a[f]) * (g.a.ease === 'hold' ? 0 : g.k);
    const look = A.L || B.L;
    return { pos, q, fov: THREE.MathUtils.clamp(num('fov'), 2, 150), sway: num('sway'), focus: look ? actorPos(look, time) : null };
  }
  const focus = V(), still = { pos: V(), q: new THREE.Quaternion(), fov: 50 };
  let swayT = 0;
  function applyCamera(dt) {
    const c = cameraAt(t);
    if (c) {
      camera.position.copy(c.pos); camera.quaternion.copy(c.q);
      setFov(c.fov);
      swayT += dt;
      if (c.sway > 0) {
        const a = D2R(0.5 * c.sway), s = swayT;
        camera.rotateX((Math.sin(s * 1.1) * 0.6 + Math.sin(s * 2.3 + 1) * 0.4) * a);
        camera.rotateY((Math.sin(s * 0.9 + 2) * 0.6 + Math.sin(s * 1.9) * 0.4) * a);
        camera.rotateZ(Math.sin(s * 0.7 + 4) * a * 0.5);
      }
      // a câmera não entra no chão (a não ser que o ponto esteja mesmo lá embaixo)
      const gy = terrainHeight(c.pos.x, c.pos.z) + 0.15;
      if (camera.position.y < gy) camera.position.y = gy;
    } else { camera.position.copy(still.pos); camera.quaternion.copy(still.q); setFov(still.fov); }
    // tremor das trilhas
    let amt = 0;
    for (const tr of tracksOf('shake')) for (const k of tr.keys) if (k.t <= t && t < k.t + k.d) amt += k.amount * (k.fade ? 1 - (t - k.t) / k.d : 1);
    if (amt > 0 && (playing || edit)) {
      shakeT += dt * 34;
      const a = D2R(amt * 1.1);
      camera.rotateX(Math.sin(shakeT) * a); camera.rotateY(Math.sin(shakeT * 1.37 + 1.3) * a * 0.8); camera.rotateZ(Math.sin(shakeT * 0.71 + 2.1) * a * 0.5);
    }
    camera.updateMatrixWorld();
  }
  function setFov(v) { if (Math.abs(camera.fov - v) > 1e-3) { camera.fov = v; camera.updateProjectionMatrix(); } }
  function updateFocus() { // centro da ação: sombra, folhas e poeira ficam em volta dele
    const c = cameraAt(t);
    if (c?.focus && c.focus.distanceTo(camera.position) < 60) { focus.copy(c.focus); return; }
    const d = camera.getWorldDirection(V());
    const far = THREE.MathUtils.clamp(d.y < -0.05 ? (camera.position.y - terrainHeight(camera.position.x, camera.position.z)) / -d.y : 18, 4, 25);
    focus.copy(camera.position).addScaledVector(d, far);
  }

  // ---------- tela ----------
  function applyScreen() {
    const S = first('screen'), s = S ? sampleTrack(S, t) : null;
    const items = [];
    for (const tr of tracksOf('text')) for (const k of tr.keys) if (k.t <= t && t < k.t + k.d) items.push({ k, local: waiting === k ? k.d : t - k.t });
    const inK = edit ? 1 : Math.min(1, t / 0.4 + 0.001), outK = edit ? 1 : Math.min(1, (scene.duration - t) / 0.4);
    overlay.set({ bars: s ? s.bars : scene.bars * Math.max(0, Math.min(inK, scene.next ? 1 : outK)), fade: s ? THREE.MathUtils.clamp(s.fade, 0, 1) : 0, color: s?.color || '#000000', items, waiting: !!waiting, skip: skipK });
  }

  // ---------- tempo ----------
  function cross(a, b) { // dispara os eventos em [a, b)
    const due = [];
    for (const tr of scene.tracks) {
      if (TRACKS[tr.type].mode !== 'event' || TRACKS[tr.type].state || tr.mute) continue;
      for (const k of tr.keys) if (k.t >= a && k.t < b) due.push([tr, k]);
    }
    due.sort((x, y) => x[1].t - y[1].t);
    for (const [tr, k] of due) try { fire(tr, k); } catch (e) { console.warn('[cutscene] evento', tr.type, e); }
  }
  let from = 0; // até onde os eventos já dispararam
  function begin(dtReal) {
    if (!scene) return { dt: dtReal, scale: 1 };
    if (!playing) return { dt: frozen ? 1e-5 : dtReal, scale: frozen ? 1e-3 : 1 };
    const k = speedAt(t), dt = dtReal * k;
    if (!waiting) {
      let nt = t + dt;
      if (!edit) for (const tr of tracksOf('text')) for (const x of tr.keys) { // fala que espera a pessoa
        const end = x.t + x.d - 0.001;
        if (x.wait && !confirmed.has(x.id) && t <= end && nt > end) { nt = Math.max(t, end); waiting = x; }
      }
      t = Math.min(scene.duration, nt);
    }
    return { dt, scale: k };
  }
  function update(dt) {
    if (!scene) return;
    applyWorld();
    if (playing) applyStates(); else if (edit) applyStates();
    for (const a of actors.values()) a.update(dt, actorState(a, t));
    if (playing) {
      const end = t >= scene.duration;
      const to = end ? Infinity : t + 1e-9;
      if (to > from) { cross(from, to); from = end ? Infinity : to; }
      for (let i = holds.length - 1; i >= 0; i--) if (t >= holds[i].t) { powers.releaseRemote(holds[i].body, holds[i].id); holds.splice(i, 1); }
    }
    runSpans(dt);
    for (let i = follow.length - 1; i >= 0; i--) { const f = follow[i]; whereAt(f.k, f.p); if ((f.left -= dt) <= 0) follow.splice(i, 1); }
    if (playing && t >= scene.duration && !ended) { ended = true; hooks.onEnd?.(); }
  }
  function releaseAll() { for (const h of holds) powers.releaseRemote(h.body, h.id); holds.length = 0; }

  const rt = {
    hooks,
    get scene() { return scene; }, get t() { return t; }, get playing() { return playing; }, get edit() { return edit; }, get frozen() { return frozen; },
    get waiting() { return waiting; }, get actors() { return actors; }, get focus() { return focus; }, get fog() { return fog; }, get pendingWorld() { return pendingWorld; },
    load(sc, { edit: ed = false } = {}) {
      if (scene) rt.unload();
      scene = ed ? sc : normalizeScene(sc); // no editor é o próprio objeto que está sendo editado
      edit = ed; t = 0; from = 0; playing = false; frozen = false; waiting = null; ended = false; gradeKey = '';
      confirmed.clear(); applied.clear(); pendingWorld.length = 0; quietState = true;
      still.pos.copy(camera.position); still.q.copy(camera.quaternion); still.fov = camera.fov;
      focus.copy(env.player.position);
      for (const tr of scene.tracks) if (tr.type === 'sound') for (const k of tr.keys) audio.preload(k.src);
      syncActors();
    },
    syncActors, actorPos, actorFacing, cameraAt, speedAt, whereAt,
    get hasCamera() { return !!first('camera'); },
    play() { if (!scene || playing) return; if (t >= scene.duration - 1e-3) rt.seek(0); playing = true; frozen = false; ended = false; from = t; },
    pause() { if (!playing) return; playing = false; frozen = true; releaseAll(); stopSpans(); },
    // muda o tempo: o que era evento não dispara (só no play); arma e forma vão direto para o estado certo
    seek(v) { if (!scene) return; t = THREE.MathUtils.clamp(v, 0, scene.duration); from = t; frozen = false; waiting = null; ended = false; quietState = true; stopSpans(); releaseAll(); follow.length = 0; },
    unfreeze() { frozen = false; },
    confirm() { if (!waiting) return false; confirmed.add(waiting.id); waiting = null; return true; },
    // pulou: o que muda o jogo de verdade ainda acontece
    skipRest() { if (!scene) return; for (const tr of scene.tracks) if (tr.type === 'world' && !tr.mute) for (const k of tr.keys) if (k.t >= from) { t = k.t; for (const a of actors.values()) a.update(1e-4, actorState(a, t)); worldAction(k); } t = scene.duration; from = Infinity; for (const a of actors.values()) a.update(1e-4, actorState(a, t)); },
    setSkip(k) { skipK = k; },
    begin, update, applyCamera, applyScreen, updateFocus,
    applyFog(f) { if (scene && fog !== 1) { f.near /= fog; f.far /= fog; } },
    // valores de agora (botão "valores atuais" do editor)
    capture(what) {
      if (what === 'time') return { hour: +dayNight.settings.time.toFixed(2) };
      if (what === 'weather') return { storm: +dayNight.state.storm.toFixed(2), wind: wind.strength, windDir: wind.direction, clouds: clouds.settings.coverage, fog: 1 };
      if (what === 'grade') return Object.fromEntries(GRADE.map((k) => [k, gfx.settings[k]]));
      return {};
    },
    R2D,
    unload() {
      if (!scene) return;
      releaseAll(); stopSpans(); follow.length = 0;
      for (const a of actors.values()) a.dispose();
      actors = new Map();
      restore(); gfx.apply();
      scene = null; playing = false; frozen = false; waiting = null; skipK = null; fog = 1;
    },
  };
  return rt;
}
