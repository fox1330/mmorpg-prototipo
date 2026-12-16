import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { loadCreatureAssets } from '../creatures/view.js';
import { animFor } from './defaults.js';
import { HIGH_JUMP } from '../player.js';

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

export function createPlayerSkin(character, def, { base = '', assets = null, isDead = () => false, marker: showMarker = false, grabBone: grabOverride = '' } = {}) {
  const m = character.model, look = def.look, A = def.anims;
  const holder = new THREE.Group();
  m.root.add(holder);
  let model = null, mixer = null, clips = new Map(), cur = null, curKey = '', disposed = false;
  const actions = new Map(), procMeshes = [], mats = [];
  let sock = null, off = null, handHome = null, bones = [];
  let gsock = null, goff = null, marker = null;   // ponto de agarrão (osso + ajuste)
  let curTrim = null, curMode = 'loop', curScale = 1, trimT = 0;   // início/fim da animação tocando
  let land = null, landSeen = character.landEvent?.n || 0;   // aterrissagem em andamento: { name, t, dur, sp }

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
  // ponto de agarrão: o osso vem do painel dev (grabOverride) ou do perfil do jogador (editor F4)
  function attachGrab() {
    gsock?.parent?.remove(gsock);
    gsock = goff = marker = null;
    m.skinGrab = null;
    const bG = boneByName(grabOverride || look.grabBone);
    if (!bG) return;
    // gsock compensa a escala do osso; goff é o ajuste em metros. O oponente fica preso nesse ponto.
    gsock = new THREE.Group(); goff = new THREE.Group();
    bG.add(gsock); gsock.add(goff);
    if (showMarker) {
      marker = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), new THREE.MeshBasicMaterial({ color: 0xff3a3a, depthTest: false, transparent: true, opacity: 0.9 }));
      marker.renderOrder = 999; goff.add(marker);
    }
    m.skinGrab = (out) => { placeHand(); bG.updateWorldMatrix(true, false); goff.updateWorldMatrix(true, false); return out.setFromMatrixPosition(goff.matrixWorld); };
  }
  function attachHands() {
    const bR = boneByName(look.handBoneR), bL = boneByName(look.handBoneL);
    attachGrab();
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
    if (gsock) {
      const gb = gsock.parent;
      gb.updateWorldMatrix(true, false);
      gb.getWorldScale(tmpA);
      m.root.getWorldScale(tmpB);
      gsock.scale.set(tmpB.x / (tmpA.x || 1), tmpB.y / (tmpA.y || 1), tmpB.z / (tmpA.z || 1));
      goff.position.set(look.grabX, look.grabY, look.grabZ);
    }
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
  // animação de um poder do editor: { file, clip }. O arquivo carrega na primeira vez que for usado
  const powerFiles = new Map(); // arquivo → { nome no arquivo: nome aqui } (null: carregando)
  function powerClip({ file, clip }) {
    if (!file) return clips.has(clip) ? clip : null;
    if (!powerFiles.has(file)) {
      powerFiles.set(file, null);
      loadCreatureAssets({ model: file, base }).then((a) => {
        const names = {};
        for (const c of a.clips) { const k = c.clone(); k.name = 'poder/' + file + '/' + c.name; clips.set(k.name, k); names[c.name] = k.name; }
        powerFiles.set(file, names);
      }).catch((e) => console.warn('[jogador] animação do poder', file, e?.message || e));
    }
    const names = powerFiles.get(file);
    return names ? names[clip] || Object.values(names)[0] || null : null;
  }
  const loopOf = (name) => def.loops?.[name];
  // toca (troca suave). mode: 'loop' | 'once' | 'scrub' (a posição vem de fora)
  function play(name, mode = 'loop', scale = 1, tkey = '') {
    const a = action(name);
    if (!a) return false;
    const L = loopOf(name);
    if (L !== undefined && mode !== 'scrub') mode = L ? 'loop' : 'once';
    if (mode === 'scrub' && L === true && tkey !== 'cut') mode = 'loop'; // 'cut': cutscene, o tempo é o da linha do tempo
    const key = name + '|' + mode + (tkey ? '#' + tkey : '');
    if (key !== curKey) {
      trimT = 0;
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
    // início e fim escolhidos no editor: o tempo passa a ser controlado aqui
    const tr = def.trims?.[tkey];
    curTrim = tr && tr[1] - tr[0] > 0.005 ? tr : null;
    curMode = mode; curScale = scale;
    a.timeScale = mode === 'scrub' || curTrim ? 0 : scale;
    return a;
  }

  // escolhe a animação pelo estado do corpo
  function pickAnim() {
    const ch = character, act = ch.action, tune = ch.tune;
    if (skin.force) return [skin.force, 'loop', 1, ''];
    if (skin.seek) return [skin.seek.name, 'scrub', skin.seek.u, 'cut']; // cutscene: { name, u: 0..1 }
    if (isDead()) return [A.death, 'once', 1, 'death'];
    if (land && ch.grounded && !ch.flying && !(act && act.clip)) return [land.name, 'once', land.sp, land.kind === 'jump' ? 'landJump' : 'landDive'];
    if (act && act.clip) {
      const f = animFor(def, act.clip), n = f.name || A.attack;
      if (n) return [n, 'scrub', Math.min(1, act.t / act.dur), f.name ? f.key : 'attack'];
    } else if (act && act.anim && powerClip(act.anim)) {
      // animação escolhida no editor de poderes (arquivo próprio ou animação do modelo)
      const n = powerClip(act.anim), k = 'poder:' + act.power, an = act.anim;
      if (an.mode === 'fit' && act.dur < 100) return [n, 'scrub', Math.min(1, act.t / act.dur * an.speed), k];
      return [n, an.mode === 'loop' ? 'loop' : 'once', an.speed, k];
    } else if (act && act.power && def.skills?.[act.power]) {
      // skill com animação própria: esticada para a duração da ação (poder que segura/canaliza toca uma vez)
      const n = def.skills[act.power], k = 'skill:' + act.power;
      return act.dur < 100 ? [n, 'scrub', Math.min(1, act.t / act.dur), k] : [n, 'once', 1, k];
    } else if (act && !act.levitate && act.dur < 100) {
      const n = act.roar ? A.roar || A.cast : A.cast;
      if (n) return [n, 'once', 1, act.roar && A.roar ? 'roar' : 'cast'];
    }
    // segurando para o pulo forte: a animação vai de 0 a 100% junto com a carga (cheia = fim da animação)
    // a animação é esticada ou encolhida (mais lenta ou mais rápida) para o último quadro cair exatamente na carga cheia
    const press = A.chargeFromPress !== false;
    if ((press ? ch.jumpHold > 0 : ch.jumpCharge > 0) && ch.grounded && !ch.flying && A.jumpCharge && !(act && act.clip)) {
      const u = press ? ch.jumpHold / Math.max(0.05, HIGH_JUMP.holdDelay + HIGH_JUMP.chargeTime) : ch.jumpCharge;
      return [A.jumpCharge, 'scrub', Math.min(1, u), 'jumpCharge'];
    }
    const hs = Math.hypot(ch.velocity.x, ch.velocity.z);
    if (ch.flying) { const fast = hs > ch.fly.speed * 0.6 && A.flyFast; return [fast || A.fly || A.fall || A.idle, 'loop', 1, fast ? 'flyFast' : 'fly']; }
    if (!ch.grounded) {
      if (ch.diving && A.dive) return [A.dive, 'loop', 1, 'dive'];
      const up = ch.velocity.y > 0;
      return [(up ? A.jump || A.fall : A.fall || A.jump) || A.idle, 'once', 1, up && A.jump ? 'jump' : 'fall'];
    }
    const runK = (tune.walk + tune.run) / 2;
    if (hs > runK && (A.run || A.walk)) return A.run ? [A.run, 'loop', A.runSpeed * THREE.MathUtils.clamp(hs / tune.run, 0.6, 1.6), 'run'] : [A.walk, 'loop', A.walkSpeed * hs / tune.walk, 'walk'];
    if (hs > 0.4 && (A.walk || A.run)) return A.walk ? [A.walk, 'loop', A.walkSpeed * THREE.MathUtils.clamp(hs / tune.walk, 0.5, 1.8), 'walk'] : [A.run, 'loop', A.runSpeed * 0.6, 'run'];
    return [A.idle, 'loop', 1, 'idle'];
  }

  // aterrissagem forte (queda rápida ou super pulo): toca a animação do estado, uma vez
  function startLand(kind) {
    const name = kind === 'jump' ? A.landJump : A.landDive;
    const a = name && action(name);
    if (!a) { land = null; return false; }
    const sp = Math.max(0.1, A.landSpeed || 1);
    const tr = def.trims?.[kind === 'jump' ? 'landJump' : 'landDive'], span = tr ? tr[1] - tr[0] : 1;
    land = { name, kind, t: 0, dur: a.getClip().duration * span / sp, sp };
    curKey = '';
    return true;
  }
  function stepLand(dt) {
    const ch = character, ev = ch.landEvent;
    if (ev && ev.n !== landSeen) { landSeen = ev.n; startLand(ev.kind); }
    if (!land) return;
    land.t += dt;
    const hs = Math.hypot(ch.velocity.x, ch.velocity.z);
    // acaba: no fim da animação, ao sair do chão, ou ao sair andando depois da fração configurada
    if (land.t >= land.dur || !ch.grounded || ch.flying || (A.landCancel < 1 && land.t > land.dur * A.landCancel && hs > ch.tune.walk * 0.6)) land = null;
  }

  function update(dt) {
    if (!mixer) return;
    stepLand(dt);
    const [name, mode, x, tkey] = pickAnim();
    if (!play(name, mode, x, tkey) && name !== A.idle) play(A.idle, 'loop', 1, 'idle');
    if (cur) {
      // posição no clip: golpes e skills (scrub) seguem o progresso; início/fim limitam a parte que toca
      const dur = cur.getClip().duration, a0 = curTrim ? curTrim[0] * dur : 0, b0 = curTrim ? curTrim[1] * dur : dur, span = Math.max(1e-3, b0 - a0);
      if (curMode === 'scrub') cur.time = Math.min(dur - 1e-3, a0 + THREE.MathUtils.clamp(x, 0, 1) * span);
      else if (curTrim) {
        trimT += dt * curScale;
        cur.time = Math.min(dur - 1e-3, curMode === 'loop' ? a0 + (trimT % span) : a0 + Math.min(trimT, span - 1e-3));
      }
    }
    mixer.update(dt);
    placeHand();
  }

  function dispose() {
    disposed = true;
    if (handHome && m.handR) { handHome.parent.add(m.handR); m.handR.position.copy(handHome.pos); m.handR.rotation.copy(handHome.rot); }
    sock?.parent?.remove(sock);
    gsock?.parent?.remove(gsock);
    m.skinHand = null; m.skinGrab = null;
    for (const o of procMeshes) { o.userData.base = true; delete o.userData.proc; o.visible = !character.form; }
    holder.parent?.remove(holder);
    mixer?.stopAllAction();
    for (const x of mats) x.dispose();
  }

  const skin = { update, dispose, applyLook, force: '', seek: null, lengthOf: (n) => clips.get(n)?.duration || 0, ready, restart() { curKey = ''; land = null; }, playLand: startLand, get landing() { return !!land; },
    grabPoint(out) { return m.skinGrab ? m.skinGrab(out) : null; }, setGrabBone(n) { grabOverride = n || ''; if (model) attachGrab(); }, get hasGrab() { return !!m.skinGrab; },
    get current() { return curKey; }, get clipTime() { return cur ? cur.time : 0; }, get clipDuration() { return cur ? cur.getClip().duration : 0; }, get model() { return model; }, get bones() { return bones; }, get clipNames() { return [...clips.keys()]; } };
  return skin;
}
