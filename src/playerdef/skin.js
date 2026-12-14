import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { loadCreatureAssets } from '../creatures/view.js';
import { animForClip } from './defaults.js';

// ---------------------------------------------------------------------------
// Modelo importado no corpo do jogador (só navegador).
//   const skin = createPlayerSkin(character, def, { base, assets, isDead })
//   skin.update(dt)   escolhe e toca a animação do estado (depois de character.update)
//   skin.dispose()    volta ao boneco
// O boneco de cápsulas continua existindo por baixo (invisível): golpes, poderes e formas
// seguem funcionando. A arma vai para o osso da mão marcado no editor.
// ---------------------------------------------------------------------------
const D2R = THREE.MathUtils.degToRad;
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();

export function createPlayerSkin(character, def, { base = '', assets = null, isDead = () => false } = {}) {
  const m = character.model, look = def.look, A = def.anims;
  const holder = new THREE.Group();
  m.root.add(holder);
  let model = null, mixer = null, clips = new Map(), cur = null, curKey = '', disposed = false;
  const actions = new Map(), procMeshes = [], mats = [];
  let sock = null, off = null, handHome = null, bones = [];

  const ready = assets || (look.model ? loadCreatureAssets({ model: look.model, animFiles: look.animFiles, inPlace: look.inPlace, base }) : null);
  Promise.resolve(ready).then((A2) => {
    if (!A2 || disposed) return;
    model = cloneSkinned(A2.template);
    model.traverse((o) => {
      if (o.isBone) bones.push(o.name);
      if (!o.isMesh) return;
      o.material = Array.isArray(o.material) ? o.material.map((x) => x.clone()) : o.material.clone();
      for (const x of [].concat(o.material)) { mats.push(x); x.userData.baseColor = x.color?.clone(); }
      o.castShadow = true;
      o.frustumCulled = false;
      o.userData.base = true;       // as formas (tigre) escondem o corpo normal
      o.visible = !character.form;
    });
    // esconde o boneco de cápsulas (fica como esqueleto invisível)
    m.root.traverse((o) => {
      if (o.isMesh && o.userData.base && !holder.getObjectById(o.id)) { procMeshes.push(o); o.userData.base = false; o.userData.proc = true; o.visible = false; }
    });
    holder.add(model);
    mixer = new THREE.AnimationMixer(model);
    clips = new Map(A2.clips.map((k) => [k.name, k]));
    applyLook();
    attachHands();
  }).catch((e) => console.warn('[jogador] modelo', look.model, e));

  function applyLook() {
    holder.rotation.y = D2R(look.yaw);
    holder.position.y = look.offsetY;
    if (model) model.scale.setScalar(look.height);
    const col = look.tint ? new THREE.Color(look.tint) : null;
    for (const x of mats) if (x.color && x.userData.baseColor) { x.color.copy(x.userData.baseColor); if (col) x.color.multiply(col); }
  }
  const boneByName = (n) => (n && model ? model.getObjectByName(n) : null);
  function attachHands() {
    const bR = boneByName(look.handBoneR), bL = boneByName(look.handBoneL);
    m.skinHand = { R: null, L: bL || null };
    if (bR && m.handR) {
      // sock: compensa a escala do osso; off: ajuste da arma em metros
      sock = new THREE.Group(); off = new THREE.Group();
      bR.add(sock); sock.add(off);
      handHome = { parent: m.handR.parent, pos: m.handR.position.clone(), rot: m.handR.rotation.clone() };
      off.add(m.handR);
      m.handR.position.set(0, 0, 0);
      m.skinHand.R = off;
    }
  }
  function placeHand() {
    if (!sock) return;
    const bone = sock.parent;
    bone.updateWorldMatrix(true, false);
    bone.getWorldScale(tmpA);
    m.root.getWorldScale(tmpB);
    sock.scale.set(tmpB.x / (tmpA.x || 1), tmpB.y / (tmpA.y || 1), tmpB.z / (tmpA.z || 1));
    off.position.set(look.handX, look.handY, look.handZ);
    off.rotation.set(D2R(look.handRX), D2R(look.handRY), D2R(look.handRZ));
  }

  function action(name) {
    if (!mixer || !name || !clips.has(name)) return null;
    let a = actions.get(name);
    if (!a) { a = mixer.clipAction(clips.get(name)); actions.set(name, a); }
    return a;
  }
  const loopOf = (name) => def.loops?.[name];
  // toca (troca suave). mode: 'loop' | 'once' | 'scrub' (a posição vem de fora)
  function play(name, mode = 'loop', scale = 1) {
    const a = action(name);
    if (!a) return false;
    const L = loopOf(name);
    if (L !== undefined && mode !== 'scrub') mode = L ? 'loop' : 'once';
    if (mode === 'scrub' && L === true) mode = 'loop';
    const key = name + '|' + mode;
    if (key !== curKey) {
      a.reset();
      a.setLoop(mode === 'loop' ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      a.clampWhenFinished = mode !== 'loop';
      a.enabled = true;
      a.setEffectiveWeight(1);
      const fade = mode === 'scrub' ? Math.min(A.fade, 0.1) : A.fade;
      if (cur && cur !== a) a.crossFadeFrom(cur, fade, false); else a.fadeIn(fade);
      a.play();
      cur = a; curKey = key;
    }
    a.timeScale = mode === 'scrub' ? 0 : scale;
    return a;
  }

  // escolhe a animação pelo estado do corpo
  function pickAnim() {
    const ch = character, act = ch.action, tune = ch.tune;
    if (skin.force) return [skin.force, 'loop', 1];
    if (isDead()) return [A.death, 'once', 1];
    if (act && act.clip) {
      const n = animForClip(def, act.clip) || A.attack;
      if (n) return [n, 'scrub', Math.min(1, act.t / act.dur)];
    } else if (act && !act.levitate && act.dur < 100) {
      const n = act.roar ? A.roar || A.cast : A.cast;
      if (n) return [n, 'once', 1];
    }
    const hs = Math.hypot(ch.velocity.x, ch.velocity.z);
    if (ch.flying) return [(hs > ch.fly.speed * 0.6 && A.flyFast) || A.fly || A.fall || A.idle, 'loop', 1];
    if (!ch.grounded) {
      if (ch.diving && A.dive) return [A.dive, 'loop', 1];
      return [(ch.velocity.y > 0 ? A.jump || A.fall : A.fall || A.jump) || A.idle, 'once', 1];
    }
    const runK = (tune.walk + tune.run) / 2;
    if (hs > runK && (A.run || A.walk)) return A.run ? [A.run, 'loop', A.runSpeed * THREE.MathUtils.clamp(hs / tune.run, 0.6, 1.6)] : [A.walk, 'loop', A.walkSpeed * hs / tune.walk];
    if (hs > 0.4 && (A.walk || A.run)) return A.walk ? [A.walk, 'loop', A.walkSpeed * THREE.MathUtils.clamp(hs / tune.walk, 0.5, 1.8)] : [A.run, 'loop', A.runSpeed * 0.6];
    return [A.idle, 'loop', 1];
  }

  function update(dt) {
    if (!mixer) return;
    let [name, mode, x] = pickAnim();
    if (!play(name, mode, x) && name !== A.idle) { play(A.idle, 'loop', 1); mode = 'loop'; }
    if (mode === 'scrub' && cur && loopOf(name) !== true) {
      cur.time = Math.min(cur.getClip().duration - 1e-3, x * cur.getClip().duration);
    }
    mixer.update(dt);
    placeHand();
  }

  function dispose() {
    disposed = true;
    if (handHome && m.handR) { handHome.parent.add(m.handR); m.handR.position.copy(handHome.pos); m.handR.rotation.copy(handHome.rot); }
    sock?.parent?.remove(sock);
    m.skinHand = null;
    for (const o of procMeshes) { o.userData.base = true; delete o.userData.proc; o.visible = !character.form; }
    holder.parent?.remove(holder);
    mixer?.stopAllAction();
    for (const x of mats) x.dispose();
  }

  const skin = { update, dispose, applyLook, force: '', ready, restart() { curKey = ''; },
    get current() { return curKey; }, get model() { return model; }, get bones() { return bones; }, get clipNames() { return [...clips.keys()]; } };
  return skin;
}
