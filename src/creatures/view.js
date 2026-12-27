import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { loadModel } from '../models.js';
import { localToWorld, hitboxAt } from './sim.js';
import { SHAPES, createShape } from './shapes.js';

// ---------------------------------------------------------------------------
// Desenho das criaturas (só navegador): modelo importado, animações e efeitos.
//   loadCreatureAssets({ model, animFiles, inPlace, base }) → { template, clips, durations, names }
//     model / animFiles: nome do arquivo (em assets/creatures/models/) ou File[] (editor, antes de enviar)
//   const kit = createCreatureViewKit({ scene, fx, base, debug })  → view do sistema (index.js)
//   kit.make(def, c) → { root, update(dt), dispose() }
// Sem modelo (ou ainda carregando): um boneco simples do tamanho do corpo.
// ---------------------------------------------------------------------------
const cache = new Map(); // chave → Promise<assets>
export const modelUrl = (base, file) => `${base || ''}assets/creatures/models/${encodeURIComponent(file)}`;
const fileBase = (n) => String(n).replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');

// tira o deslocamento do osso raiz (anda no lugar: quem move é a IA)
function makeInPlace(clip, rootNames) {
  const c = clip.clone();
  for (const t of c.tracks) {
    const p = THREE.PropertyBinding.parseTrackName(t.name);
    if (p.propertyName !== 'position' || !rootNames.has(p.nodeName)) continue;
    const v = t.values, x0 = v[0], z0 = v[2];
    for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
  }
  return c;
}
function rootBoneNames(obj) {
  const s = new Set();
  obj.traverse((o) => {
    if (o.isBone && !o.parent?.isBone) { s.add(o.name); s.add(THREE.PropertyBinding.sanitizeNodeName(o.name)); }
  });
  return s;
}

/** Carrega modelo + animações extras (com cache). */
export function loadCreatureAssets({ model, animFiles = [], inPlace = true, base = '' }) {
  const key = typeof model === 'string' && animFiles.every((a) => typeof a === 'string')
    ? [base, model, ...animFiles, inPlace].join('|') : null;
  if (key && cache.has(key)) return cache.get(key);
  const src = (m) => (typeof m === 'string' ? modelUrl(base, m) : m);
  const p = (async () => {
    const m = await loadModel(src(model), { height: 1 });
    const names = new Set();
    const clips = [];
    const addClip = (clip, name) => {
      let n = name || clip.name || 'anim', i = 2;
      while (names.has(n)) n = `${name || clip.name} ${i++}`;
      names.add(n);
      const c = clip.clone(); c.name = n;
      clips.push(c);
    };
    for (const c of m.animations) addClip(c);
    for (const f of animFiles) {
      try {
        const a = await loadModel(src(f), { height: 1 });
        const label = fileBase(typeof f === 'string' ? f : (Array.isArray(f) ? f[0] : f).name);
        a.animations.forEach((c) => addClip(c, a.animations.length === 1 ? label : `${label}: ${c.name}`));
      } catch (e) { console.warn('[criaturas] animação', f, e); }
    }
    const roots = rootBoneNames(m.root);
    const final = inPlace ? clips.map((c) => { const k = makeInPlace(c, roots); k.name = c.name; return k; }) : clips;
    const durations = Object.fromEntries(final.map((c) => [c.name, +c.duration.toFixed(3)]));
    return { template: m.root, clips: final, durations, names: final.map((c) => c.name) };
  })();
  if (key) { cache.set(key, p); p.catch(() => cache.delete(key)); }
  return p;
}
export const forgetAssets = () => cache.clear();

// boneco provisório (sem modelo / carregando): cápsula com olhos, do tamanho do corpo
const phMat = new THREE.MeshStandardMaterial({ color: 0x6d7a5a, roughness: 0.8 });
const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd040 });
function placeholder(def) {
  const g = new THREE.Group();
  const r = def.body.radius, h = def.body.height;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.9, Math.max(0.01, h - r * 1.8), 4, 10), phMat);
  body.position.y = h / 2; body.castShadow = true;
  g.add(body);
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(r * 0.16, 8, 6), eyeMat);
    e.position.set(s * r * 0.35, h * 0.8, r * 0.78);
    g.add(e);
  }
  return g;
}

const wireSphere = new THREE.SphereGeometry(1, 14, 10);
const hitMat = new THREE.MeshBasicMaterial({ color: 0xff3020, wireframe: true, transparent: true, opacity: 0.8, depthTest: false });
const idleHitMat = new THREE.MeshBasicMaterial({ color: 0xffc040, wireframe: true, transparent: true, opacity: 0.35, depthTest: false });
const bodyMat = new THREE.MeshBasicMaterial({ color: 0x40c0ff, wireframe: true, transparent: true, opacity: 0.45, depthTest: false });

/** Monta o desenho de uma criatura (modelo, animação, depuração). c = criatura da simulação (ou do editor). */
export function createCreatureVisual(def, c, { base = '', debug = () => false, assets = null, onLoad = null } = {}) {
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  root.add(pivot);
  const shape = !def.model && SHAPES[def.look.shape] ? createShape(def.look.shape) : null; // forma pronta (shapes.js)
  let ph = shape ? shape.root : placeholder(def);
  pivot.add(ph);
  let model = null, mixer = null, durations = {}, clips = new Map();
  const actions = new Map();
  let cur = null, curKey = '', mats = [], flash = 0, lastHp = c.life?.hp ?? 0, disposed = false;

  // depuração: corpo (azul) e hitboxes do ataque (amarelo; vermelho quando acertam)
  const dbg = new THREE.Group();
  dbg.visible = false;
  root.add(dbg);
  const bodyWire = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 16, 1, true), bodyMat);
  bodyWire.renderOrder = 30;
  dbg.add(bodyWire);
  const hbMeshes = [];
  const dbgWorld = new THREE.Group(); // hitboxes ficam no mundo (posição calculada igual à simulação)
  dbgWorld.visible = false;

  const look = def.look;
  function applyLook() {
    pivot.rotation.y = THREE.MathUtils.degToRad(look.yaw);
    pivot.position.y = look.offsetY;
    if (model) model.scale.setScalar(look.height);
    if (shape) pivot.scale.setScalar(look.height / shape.h);
  }

  const ready = (assets || (def.model ? loadCreatureAssets({ model: def.model, animFiles: def.animFiles, inPlace: look.inPlace, base }) : null));
  Promise.resolve(ready).then((A) => {
    if (!A || disposed) return;
    model = cloneSkinned(A.template);
    // materiais próprios (piscar ao levar dano, cor por cima)
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
      for (const m of [].concat(o.material)) { mats.push(m); m.userData.baseColor = m.color?.clone(); m.userData.baseEm = m.emissive?.clone(); }
      o.frustumCulled = false; // animado: a caixa do modelo parado não serve
    });
    setTint(look.tint);
    pivot.remove(ph); ph = null;
    pivot.add(model);
    mixer = new THREE.AnimationMixer(model);
    clips = new Map(A.clips.map((k) => [k.name, k]));
    durations = A.durations;
    applyLook();
    onLoad?.(A);
  }).catch((e) => console.warn('[criaturas] modelo', def.model, e));

  function setTint(hex) {
    const col = hex ? new THREE.Color(hex) : null;
    for (const m of mats) if (m.color && m.userData.baseColor) { m.color.copy(m.userData.baseColor); if (col) m.color.multiply(col); }
  }
  function action(name) {
    if (!mixer || !name || !clips.has(name)) return null;
    let a = actions.get(name);
    if (!a) { a = mixer.clipAction(clips.get(name)); actions.set(name, a); }
    return a;
  }
  // a animação foi marcada no editor como loop (true) ou uma vez (false)? (undefined = automático)
  const loopOf = (name) => def.loops?.[name];
  // toca uma animação (troca suave); once = uma vez e para no fim (a marcação do editor manda)
  function play(name, { once = false, scale = 1, restart = false } = {}) {
    const a = action(name);
    const L = loopOf(name);
    if (L !== undefined) once = !L;
    const key = name + (once ? '!' : '');
    if (!a) return false;
    a.timeScale = scale;
    if (key === curKey && !restart) return true;
    a.reset();
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    a.clampWhenFinished = once;
    a.enabled = true;
    a.setEffectiveWeight(1);
    if (cur && cur !== a) a.crossFadeFrom(cur, def.anims.fade, false); else a.fadeIn(def.anims.fade);
    a.play();
    cur = a; curKey = key;
    return true;
  }

  if (shape) applyLook();
  let prevMode = '', fallT = 0;
  function animate(dt) {
    const st = c.st, A = def.anims, S = def.stats;
    const mode = st.mode;
    const enter = mode !== prevMode;
    prevMode = mode;
    pivot.rotation.x = 0;
    if (vis.force) { // editor: mostra uma animação qualquer
      if (!play(vis.force)) play(A.idle);
    } else if (mode === 'dead') {
      if (!play(A.death, { once: true }) ) { fallT = Math.min(1, fallT + dt * 2.2); pivot.rotation.x = -fallT * Math.PI / 2 * 0.95; play(A.idle); }
    } else {
      fallT = 0;
      if (mode === 'attack' && st.attack) {
        const at = st.attack, name = at.def.anim, a = action(name);
        if (a && loopOf(name)) {
          // ataque com animação em loop: repete durante a duração do ataque (velocidade do ataque)
          if (curKey !== name + '@') {
            a.reset(); a.setLoop(THREE.LoopRepeat, Infinity); a.clampWhenFinished = false; a.enabled = true; a.setEffectiveWeight(1);
            if (cur && cur !== a) a.crossFadeFrom(cur, Math.min(def.anims.fade, 0.12), false);
            a.play(); cur = a; curKey = name + '@';
          }
          a.timeScale = at.def.speed || 1;
        } else if (a) {
          if (curKey !== name + '#') {
            a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.enabled = true; a.setEffectiveWeight(1);
            if (cur && cur !== a) a.crossFadeFrom(cur, Math.min(def.anims.fade, 0.12), false);
            a.play(); cur = a; curKey = name + '#';
          }
          a.timeScale = 0;
          a.time = Math.min(a.getClip().duration - 1e-3, Math.max(0, at.t / at.dur) * a.getClip().duration);
        } else play(A.idle);
      } else if (mode === 'hurt') { if (!play(A.hurt, { once: true, restart: enter })) play(A.idle); }
      else if (mode === 'alert') { if (!play(A.alert, { once: true, restart: enter })) play(A.idle); }
      else {
        const sp = st.speed;
        const runK = (S.walkSpeed + S.runSpeed) / 2;
        if (sp > runK && (A.run || A.walk)) play(A.run || A.walk, { scale: A.run ? A.runSpeed * THREE.MathUtils.clamp(sp / S.runSpeed, 0.6, 1.6) : A.walkSpeed * sp / S.walkSpeed });
        else if (sp > 0.3 && (A.walk || A.run)) play(A.walk || A.run, { scale: A.walk ? A.walkSpeed * THREE.MathUtils.clamp(sp / S.walkSpeed, 0.5, 1.8) : A.runSpeed * 0.6 });
        else play(A.idle);
      }
    }
    // sem animação nenhuma (ou boneco provisório): balança andando, inclina atacando
    if (shape) {
      pivot.rotation.x = 0; const at = mode === 'attack' ? st.attack : null;
      shape.pose({ dt, speed: st.speed / pivot.scale.x, mode, k: at ? at.t / at.dur : 0 });
      if (flash > 0) pivot.rotation.x = -flash * 0.12;
    } else if (!mixer || !clips.size) {
      const t = performance.now() / 1000;
      pivot.position.y = look.offsetY + (st.speed > 0.3 && mode !== 'dead' ? Math.abs(Math.sin(t * (4 + st.speed))) * 0.08 : 0);
      if (mode === 'attack' && st.attack) pivot.rotation.x = Math.sin(Math.min(1, st.attack.t / st.attack.dur) * Math.PI) * 0.35;
    }
    mixer?.update(dt);
  }

  function updateDebug() {
    const on = debug();
    dbg.visible = on;
    dbgWorld.visible = on;
    if (!on) return;
    if (!dbgWorld.parent && root.parent) root.parent.add(dbgWorld);
    bodyWire.scale.set(def.body.radius, def.body.height, def.body.radius);
    bodyWire.position.y = def.body.height / 2;
    const at = c.st.attack;
    const hbs = at && at.def.kind === 'melee' ? at.def.hitboxes : [];
    const k = at ? at.t / at.dur : 0;
    while (hbMeshes.length < hbs.length) { const m = new THREE.Mesh(wireSphere, idleHitMat); m.renderOrder = 31; dbgWorld.add(m); hbMeshes.push(m); }
    hbMeshes.forEach((m, i) => {
      const h = hbs[i];
      m.visible = !!h;
      if (!h) return;
      const [x, y, z] = hitboxAt(h, Math.max(h.from, Math.min(h.to, k)));
      localToWorld(c.st.pos, c.st.facing, x, y, z, m.position);
      m.scale.setScalar(h.r);
      m.material = k >= h.from && k <= h.to ? hitMat : idleHitMat;
    });
  }

  function update(dt) {
    const st = c.st;
    root.position.copy(st.pos);
    // afunda no chão antes de sumir
    if (st.mode === 'dead') root.position.y -= Math.max(0, st.deadT - (def.stats.corpseTime - 1.2)) * def.body.height * 0.6;
    root.rotation.y = st.facing;
    animate(dt);
    // piscar ao levar dano
    const hp = c.life?.hp ?? 0;
    if (hp < lastHp - 0.01) flash = 1;
    lastHp = hp;
    if (flash > 0 || st.enraged) {
      flash = Math.max(0, flash - dt * 6);
      const rage = st.enraged ? 0.18 + 0.1 * Math.sin(performance.now() / 120) : 0;
      for (const m of mats) if (m.emissive) m.emissive.setRGB(flash * 0.9 + rage, flash * 0.15, flash * 0.1);
    }
    updateDebug();
  }

  function dispose() {
    disposed = true;
    root.parent?.remove(root);
    dbgWorld.parent?.remove(dbgWorld);
    for (const m of mats) m.dispose();
    mixer?.stopAllAction();
  }

  const vis = { root, pivot, update, dispose, applyLook, setTint, play, force: '', get model() { return model; }, get durations() { return durations; },
    get clipNames() { return [...clips.keys()]; }, get mixer() { return mixer; }, action, ready,
    restart() { curKey = ''; prevMode = ''; } };
  return vis;
}

/** Kit do sistema de criaturas no jogo: cria os desenhos e cuida dos efeitos (projéteis, explosões). */
export function createCreatureViewKit({ scene, fx = null, shake = null, base = () => '', debug = () => false, onBossTitle = null }) {
  const shots = new Map(); // "c:n" → { mesh, dir, sp, left }
  const orbGeo = new THREE.IcosahedronGeometry(1, 2);
  const make = (def, c) => {
    const v = createCreatureVisual(def, c, { base: base(), debug });
    scene.add(v.root);
    return v;
  };
  function onEvent(ev, c) {
    if (ev.e === 'shot') {
      const col = new THREE.Color(ev.col || '#ff7a30');
      const mesh = new THREE.Mesh(orbGeo, new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(3), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      mesh.position.fromArray(ev.f);
      mesh.scale.setScalar(ev.r || 0.5);
      scene.add(mesh);
      shots.set(ev.c + ':' + ev.n, { mesh, dir: new THREE.Vector3().fromArray(ev.d), sp: ev.sp, left: ev.rg, col });
    } else if (ev.e === 'boom') {
      const s = shots.get(ev.c + ':' + ev.n);
      if (s) { scene.remove(s.mesh); s.mesh.material.dispose(); shots.delete(ev.c + ':' + ev.n); }
      const at = new THREE.Vector3().fromArray(ev.at);
      const col = new THREE.Color(ev.col || '#ff7a30');
      fx?.ring?.(at, Math.max(1, ev.r || 1) * 1.4, 0.4, col);
      fx?.light?.(at, col.getHex(), 6, 12, 0.25);
      shake?.impulse?.(0.25);
    } else if (ev.e === 'title' && c) {
      onBossTitle?.(c.def.boss.title || c.def.name, c);
    } else if (ev.e === 'enrage' && c) {
      shake?.impulse?.(0.6);
    }
  }
  function update(dt) {
    for (const [k, s] of shots) {
      const step = s.sp * dt;
      s.mesh.position.addScaledVector(s.dir, step);
      s.left -= step;
      if (s.left < -2) { scene.remove(s.mesh); s.mesh.material.dispose(); shots.delete(k); }
    }
  }
  return { make, onEvent, update };
}
