import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { loadCreatureAssets } from '../creatures/view.js';
import { SLOT_FALLBACK, SLOT_ONCE } from './defaults.js';

// ---------------------------------------------------------------------------
// Modelo importado num NPC ou criatura do jogo (só navegador). Mesma ideia do jogador
// (playerdef/skin.js): o corpo antigo continua existindo por baixo, invisível — física,
// golpes e colisões não mudam; só o desenho troca.
//   const skin = createModelSkin(parent, look, { base, hideRoot, assets })
//   skin.update(dt, 'walk', { speed })  toca a animação do estado (troca suave)
//   skin.applyLook()                    altura/giro/cor mudaram (editor)
//   skin.dispose()                      volta ao corpo antigo
// parent: onde o modelo fica (anda e gira junto). hideRoot: o corpo antigo a esconder.
// A altura é em metros de verdade (desconta a escala do parent).
// ---------------------------------------------------------------------------
const D2R = THREE.MathUtils.degToRad;
const tmp = new THREE.Vector3();

export function createModelSkin(parent, look, { base = '', hideRoot = parent, assets = null } = {}) {
  const holder = new THREE.Group();
  holder.name = 'model-skin';
  parent.add(holder);
  let model = null, mixer = null, clips = new Map(), cur = null, curName = '', disposed = false, scanT = 0;
  const actions = new Map(), mats = [], hidden = [], own = new Set(), bones = [];
  const baseUrl = typeof base === 'function' ? base() : base;

  const ready = (assets || loadCreatureAssets({ model: look.model, animFiles: look.animFiles, inPlace: look.inPlace, base: baseUrl }))
    .then((A) => {
      if (disposed) return null;
      model = cloneSkinned(A.template);
      model.traverse((o) => {
        own.add(o);
        if (o.isBone) bones.push(o.name);
        if (!o.isMesh) return;
        o.material = Array.isArray(o.material) ? o.material.map((x) => x.clone()) : o.material.clone();
        for (const x of [].concat(o.material)) { mats.push(x); x.userData.baseColor = x.color?.clone(); }
        o.castShadow = true;
        o.frustumCulled = false;
      });
      holder.add(model);
      mixer = new THREE.AnimationMixer(model);
      clips = new Map(A.clips.map((k) => [k.name, k]));
      applyLook();
      hideOld();
      return A;
    })
    .catch((e) => { console.warn('[modelo]', look.model, e?.message || e); return null; });

  // esconde o corpo antigo (de novo de tempos em tempos: chapéus, formas e efeitos montados depois)
  function hideOld() {
    if (!hideRoot || !model) return;
    hideRoot.traverse((o) => {
      if (!o.isMesh || own.has(o) || !o.visible || o.userData.keepVisible) return;
      o.visible = false; hidden.push(o);
    });
  }
  function applyLook() {
    holder.rotation.y = D2R(look.yaw || 0);
    if (!model) return;
    parent.updateWorldMatrix(true, false);
    parent.getWorldScale(tmp);
    const ps = Math.abs(tmp.y) || 1;
    holder.position.y = (look.offsetY || 0) / ps;
    model.scale.setScalar((look.height || 1) / ps);
    const col = look.tint ? new THREE.Color(look.tint) : null;
    for (const x of mats) if (x.color && x.userData.baseColor) { x.color.copy(x.userData.baseColor); if (col) x.color.multiply(col); }
  }

  // animação do estado (ou a do estado parecido, se não escolheram)
  function clipFor(slot, seen = new Set()) {
    if (!slot || seen.has(slot)) return '';
    seen.add(slot);
    const n = look.anims?.[slot];
    if (n && clips.has(n)) return n;
    for (const f of SLOT_FALLBACK[slot] || []) { const r = clipFor(f, seen); if (r) return r; }
    // parado sem escolha: a primeira animação do modelo (como o "✨ adivinhar")
    return slot === 'idle' ? (clips.keys().next().value || '') : clipFor('idle', seen);
  }
  function action(name) {
    let a = actions.get(name);
    if (!a) { a = mixer.clipAction(clips.get(name)); actions.set(name, a); }
    return a;
  }
  let curSlot = '';
  function update(dt, slot = 'idle', { speed = 1 } = {}) {
    if (!mixer) return;
    scanT -= dt;
    if (scanT <= 0) { scanT = 0.5; hideOld(); applyLook(); }
    const name = clipFor(slot);
    const once = SLOT_ONCE.has(slot);
    if (name && (name !== curName || (once !== SLOT_ONCE.has(curSlot)))) {
      const a = action(name);
      a.reset();
      a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      a.clampWhenFinished = once;
      a.enabled = true;
      a.setEffectiveWeight(1);
      const fade = look.fade ?? 0.2;
      if (cur && cur !== a) a.crossFadeFrom(cur, fade, false); else a.fadeIn(fade);
      a.play();
      cur = a; curName = name;
    }
    curSlot = slot;
    if (cur) cur.timeScale = (look.speeds?.[slot] ?? 1) * speed;
    mixer.update(dt);
  }
  // pausa/mostra uma animação pelo nome (pré-visualização do editor)
  function preview(name, dt) {
    if (!mixer || !clips.has(name)) return;
    if (name !== curName) { const a = action(name); a.reset(); a.setLoop(THREE.LoopRepeat, Infinity); if (cur && cur !== a) a.crossFadeFrom(cur, 0.15, false); a.play(); cur = a; curName = name; curSlot = ''; }
    mixer.update(dt);
  }
  function dispose() {
    disposed = true;
    mixer?.stopAllAction();
    holder.parent?.remove(holder);
    for (const o of hidden) o.visible = true;
    hidden.length = 0;
    for (const x of mats) x.dispose?.();
  }
  return { ready, update, preview, applyLook, dispose, holder, get loaded() { return !!model; }, get names() { return [...clips.keys()]; }, bones, look };
}

// estado de um lutador (corpo de Player: Kheigar) → animação
export function fighterSlot(ch, alive = true) {
  if (!alive) return 'death';
  const act = ch.action;
  if (act && !act.dodge) return 'attack';
  if (!ch.grounded) return 'jump';
  const hs = Math.hypot(ch.velocity.x, ch.velocity.z);
  return hs > (ch.tune?.walk || 4.5) * 1.15 ? 'run' : hs > 0.3 ? 'walk' : 'idle';
}

// Troca de modelo em lugares com vários corpos: liga/desliga conforme o look muda.
//   const s = skinSlot(); s.sync(parent, look, opts) → skin ou null
export function skinSlot() {
  let skin = null, key = '', last = null, lastParent = null;
  return {
    sync(parent, look, opts = {}) {
      if (look === last && parent === lastParent) return skin; // nada mudou
      last = look;
      if (parent !== lastParent) { skin?.dispose(); skin = null; key = ''; lastParent = parent; }
      const want = look && look.useModel && look.model ? [look.model, ...(look.animFiles || []), look.inPlace].join('|') : '';
      if (want !== key) { skin?.dispose(); skin = null; key = want; if (want) skin = createModelSkin(parent, look, opts); }
      else if (skin) { Object.assign(skin.look, look); skin.applyLook(); }
      return skin;
    },
    get skin() { return skin; },
    dispose() { skin?.dispose(); skin = null; key = ''; last = lastParent = null; },
  };
}
