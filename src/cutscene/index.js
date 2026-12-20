import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { normalizeCutscenes } from './defaults.js';
import { createCutsceneRuntime } from './runtime.js';
import { createCutsceneOverlay } from './overlay.js';
import { createCutsceneAudio } from './sound.js';
import { summonAt } from '../summon.js';

// ---------------------------------------------------------------------------
// Cutscenes no jogo (só navegador): guarda as cenas, decide quando tocam e cuida do jogo enquanto isso.
//   const cut = createCutscenes(env)         env: sistemas do jogo (main.js monta)
//   cut.setData(dados)  cut.data             cenas salvas (assets/cutscenes/cutscenes.json)
//   cut.play('id')  cut.stop()  cut.skip()
// No laço do jogo (main.js), nesta ordem:
//   cut.begin(dt) → { dt, scale }   cut.freeze (o mundo parou?)   cut.update(dt)   cut.camera(dt)   cut.late(dt)
// Enquanto toca: o jogador de verdade fica escondido e parado, o HUD some e o teclado não chega no jogo.
// Multiplayer: a cena toca só na tela de quem disparou; as ações no jogo (criaturas, XP...) só valem no solo.
// Espaço avança a fala que espera; segurar Espaço pula a cena.
// ---------------------------------------------------------------------------
const SEEN = 'mmorpg.cutscenes';
const SKIP_HOLD = 0.9; // segundos segurando para pular

export function createCutscenes(env) {
  const { MP, player, me, health, npcs, tpc, camera, keybinds, keyboard, powers, creatures, bosses, kheigars, khView, werewolf, wolfLife, animals, dummy, destruction, progress, quests } = env;
  const settings = { enabled: true, volume: 1 };
  const audio = createCutsceneAudio({ base: () => env.assetBase });
  const overlay = createCutsceneOverlay({ onSkip: () => skip() });
  const rt = createCutsceneRuntime(env, { overlay, audio });
  let data = normalizeCutscenes(null);
  let mode = null;          // null | 'game' (tocando no jogo) | 'edit' (editor aberto)
  let preview = false;      // editor: ver pela câmera da cena
  let god0 = false, holdT = -1, inCam = null, yaw0 = 0, pitch0 = 0;
  const played = new Set(); // nesta partida
  const waitingList = [];   // gatilhos com atraso: { id, left }
  // net: multiplayer (net/mp-game.js) — pede ao servidor as criaturas que a cena invoca
  const hooks = { onStart: [], onEnd: [], net: null };
  // o que a tecla já faz no jogo ('' = livre): o editor avisa, porque a tecla faria as duas coisas
  const keyUse = (code) => [...(keybinds?.list?.().values() || [])].flat().find((a) => a.keys?.includes(code))?.label || '';

  const seen = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN)) || []); } catch { return new Set(); } };
  const markSeen = (id) => { try { const s = seen(); s.add(id); localStorage.setItem(SEEN, JSON.stringify([...s])); } catch { /* sem espaço */ } };

  // ---------- esconder o que não faz parte da cena ----------
  const hidden = new Map(); // objeto → estava visível
  const hide = (o) => { if (!o) return; if (!hidden.has(o)) hidden.set(o, o.visible); o.visible = false; };
  function applyHides() {
    const s = rt.scene;
    hide(player.object);
    const want = new Set([player.object]);
    const also = (o) => { if (o) { want.add(o); hide(o); } };
    if (s.hideNpcs) { also(npcs.group); also(animals?.group); }
    if (s.hideCreatures) {
      for (const c of creatures?.list || []) also(c.view?.root);
      for (const b of bosses?.list || []) also(b.model?.root || b.st?.model?.root);
      for (const ch of khView?.bodies?.keys?.() || []) also(ch.object);
      also(dummy?.character?.object); // boneco de treino
      also(env.rivalBody?.());         // adversário de treino
      also(werewolf?.state?.root);
    }
    for (const [o, v] of hidden) if (!want.has(o)) { o.visible = v; hidden.delete(o); }
  }
  function unhide() { for (const [o, v] of hidden) o.visible = v; hidden.clear(); }

  // ---------- começar e acabar ----------
  function enter() {
    npcs.closeDialog?.();
    dispatchEvent(new Event('blur')); // solta as teclas apertadas no jogo
    keybinds.enabled = false;
    god0 = health.settings.godMode;
    if (rt.scene.protect) health.settings.godMode = true;
    yaw0 = tpc.yaw; pitch0 = tpc.pitch;
    inCam = { update: () => {} };
    tpc.freeCam = inCam;
  }
  function leave() {
    unhide();
    keybinds.enabled = true;
    if (rt.scene?.protect) health.settings.godMode = god0;
    if (tpc.freeCam === inCam) { tpc.freeCam = null; tpc.yaw = yaw0; tpc.pitch = pitch0; tpc.initialized = false; } // volta direto para o jogador
    overlay.hide();
  }

  function play(id, { chain = false } = {}) {
    const s = typeof id === 'string' ? data.scenes.find((x) => x.id === id) : id;
    if (!s || mode === 'edit') return false;
    if (mode === 'game') { if (!chain) return false; leaveScene(); }
    mode = 'game';
    holdT = -1;
    rt.load(s);
    enter();
    overlay.show({ hideHud: s.hideHud });
    played.add(s.id);
    rt.play();
    for (const f of hooks.onStart) f(s);
    return true;
  }
  function leaveScene() { leave(); rt.unload(); }
  function finish() {
    const s = rt.scene;
    if (!s || mode !== 'game') return;
    // onde o jogador fica
    if (!MP) {
      let p = null, f = null;
      if (s.after === 'point') { p = { x: s.ax, z: s.az }; f = THREE.MathUtils.degToRad(s.ary); }
      else if (s.after === 'actor') { const a = [...rt.actors.values()].find((x) => x.def.kind === 'player'); if (a) { p = a.body.position; f = a.body.facing; } }
      if (p) {
        player.position.set(p.x, Math.max(p.y ?? -1e9, terrainHeight(p.x, p.z)), p.z);
        player.velocity.set(0, 0, 0); player.facing = f; player.object.position.copy(player.position); player.object.rotation.y = f;
        tpc.yaw = f + Math.PI; tpc.initialized = false;
      }
    }
    const spawn = [...rt.pendingWorld];
    const next = s.next && s.next !== s.id && data.scenes.some((x) => x.id === s.next) ? s.next : '';
    if (s.trigger.repeat === 'once') markSeen(s.id);
    leaveScene();
    mode = null;
    for (const k of spawn) worldAction(k, s.id);
    for (const f of hooks.onEnd) f(s);
    if (next) play(next);
  }
  rt.hooks.onEnd = () => { if (mode === 'game') finish(); else rt.hooks.onEditEnd?.(); };
  function skip() { if (mode !== 'game' || !rt.scene?.skippable) return; rt.skipRest(); finish(); }
  function stop() { if (mode !== 'game') return; leaveScene(); mode = null; }

  // ---------- ações no jogo de verdade (solo) ----------
  // ref de invocação (src/summon.js) do item "Ação no jogo"
  const summonRef = (k) => (k.action === 'boss' ? (k.boss === 'kheigar' ? 'game:kheigar' : 'game:boss:' + k.boss) : k.ref);
  function worldAction(k, sceneId = rt.scene?.id) {
    if (MP) {
      // multiplayer: quem invoca é o servidor (confere que a cena tem mesmo esse item)
      if ((k.action === 'spawn' || k.action === 'boss') && sceneId) hooks.net?.({ s: sceneId, k: k.id, x: k.x, z: k.z, f: k.facing || 0 });
      return;
    }
    switch (k.action) {
      case 'spawn':
      case 'boss':
        summonAt({ ref: summonRef(k), count: k.count, spread: k.spread }, { x: k.x, z: k.z }, k.facing || 0, { creatures, bosses, kheigars, werewolf, wolfLife, health });
        break;
      case 'destroy': destruction.damageAt(k.x, k.z, k.radius, 5); break;
      case 'rebuild': destruction.rebuild(); break;
      case 'heal': health.heal(me, k.amount); break;
      case 'xp': progress.actions.xp(k.amount); break;
      case 'money': progress.actions.money(k.amount); break;
      default:
    }
  }
  rt.hooks.onWorld = worldAction;

  // ---------- gatilhos ----------
  function trigger(type, test = () => true) {
    if (!settings.enabled || mode === 'edit') return;
    for (const s of data.scenes) {
      const T = s.trigger;
      if (T.type !== type || waitingList.some((w) => w.id === s.id) || (mode === 'game' && rt.scene?.id === s.id)) continue;
      if (T.repeat !== 'always' && played.has(s.id)) continue;
      if (T.repeat === 'once' && seen().has(s.id)) continue;
      if (test(T, s)) waitingList.push({ id: s.id, left: T.delay });
    }
  }
  const inside = new Set();
  let startDone = false, startWait = 1, lastTalk = npcs.talking?.name || '', doneKeys = null, questT = 0;
  health.on('death', (e) => trigger('kill', (T) => !!T.ref && (e.typeId === T.ref || e.typeId === 'creature:' + T.ref || e.typeId === 'boss:' + T.ref || e.name === T.ref)));
  addEventListener('keydown', (e) => {
    if (e.repeat || mode || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement || env.isBusy?.()) return;
    trigger('key', (T) => T.key === e.code);
  });
  function updateTriggers(dt) {
    if (!settings.enabled) return;
    // entrou no jogo (espera um pouco: modelos e dados chegando)
    if (!startDone && data.scenes.length && (startWait -= dt) <= 0) { startDone = true; trigger('start'); }
    const p = player.position;
    for (const s of data.scenes) {
      const T = s.trigger;
      if (T.type !== 'area') continue;
      const on = Math.hypot(p.x - T.x, p.z - T.z) <= T.r;
      if (on && !inside.has(s.id)) { inside.add(s.id); trigger('area', (_, x) => x === s); } else if (!on) inside.delete(s.id);
    }
    const tk = npcs.talking?.name || '';
    if (lastTalk && !tk) { const who = lastTalk; trigger('talk', (T) => T.ref === who); }
    lastTalk = tk;
    if ((questT += dt) > 0.4) {
      questT = 0;
      const d = quests?.state?.done || {};
      if (doneKeys) for (const k of Object.keys(d)) if ((d[k] || 0) > (doneKeys[k] || 0) && !quests.skipped?.has(k)) trigger('quest', (T) => T.ref === k);
      doneKeys = { ...d };
    }
    for (let i = waitingList.length - 1; i >= 0; i--) {
      const w = waitingList[i];
      if ((w.left -= dt) > 0 || env.isBusy?.() || !me.alive) continue;
      waitingList.splice(i, 1);
      if (play(w.id)) break;
    }
  }

  // ---------- teclado durante a cena ----------
  const isKey = (e) => e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE';
  addEventListener('keydown', (e) => {
    if (mode !== 'game') return;
    if (['F3', 'F5', 'F11', 'F12'].includes(e.code)) return;
    e.stopImmediatePropagation();
    if (isKey(e)) { e.preventDefault(); if (!e.repeat && !rt.confirm()) holdT = 0; }
  }, true);
  addEventListener('keyup', (e) => { if (mode === 'game' && isKey(e)) holdT = -1; }, true);
  addEventListener('mousedown', (e) => { if (mode === 'game' && !e.target.closest?.('.cs-skip')) { rt.confirm(); e.stopImmediatePropagation(); } }, true);
  addEventListener('touchstart', (e) => { if (mode === 'game' && !e.target.closest?.('.cs-skip')) rt.confirm(); }, { capture: true, passive: true });

  const neutral = { forward: 0, right: 0, run: false, jump: false, jumpHeld: false, chargeJump: false, flyToggle: false, up: 0, down: 0 };

  return {
    settings, rt, overlay, audio, hooks,
    get data() { return data; },
    setData(d) { data = normalizeCutscenes(d); },
    play, stop, skip, keyUse,
    resetSeen() { played.clear(); try { localStorage.removeItem(SEEN); } catch { /* nada */ } },
    get active() { return !!mode; }, get playing() { return mode === 'game'; },
    // valores do mundo mexidos pela cena não podem ser mandados para a sala (mp-game confere)
    get touching() { return !!rt.scene; },
    get freeze() { return !!mode && !MP && !!rt.scene?.freeze; },
    get preview() { return preview; },
    neutral,

    // ---------- laço do jogo ----------
    begin(dtReal) {
      if (!mode) { updateTriggers(dtReal); if (!mode) return { dt: dtReal, scale: 1 }; }
      if (mode === 'game' && holdT >= 0) { holdT += dtReal; if (holdT >= SKIP_HOLD) { holdT = -1; skip(); if (!mode) return { dt: dtReal, scale: 1 }; } }
      rt.setSkip(mode === 'game' && rt.scene.skippable ? Math.max(0, holdT) / SKIP_HOLD : null);
      return rt.begin(dtReal);
    },
    update(dt) { if (mode) { applyHides(); rt.update(dt); } },
    camera(dt) {
      if (!mode) return;
      if (mode === 'game' || preview) rt.applyCamera(dt);
      rt.updateFocus();
    },
    late() { if (mode === 'game' || preview) rt.applyScreen(); },
    get focus() { return mode ? rt.focus : null; },
    // a câmera da cena manda (o tremor do vento não se aplica)
    get ownsCamera() { return mode === 'game' || (mode === 'edit' && preview); },

    // ---------- editor ----------
    edit: {
      open(sceneObj) { if (mode === 'game') stop(); mode = 'edit'; rt.load(sceneObj, { edit: true }); keybinds.enabled = false; npcs.closeDialog?.(); },
      close() { if (mode !== 'edit') return; preview = false; unhide(); overlay.hide(); overlay.frame(null); rt.unload(); keybinds.enabled = true; mode = null; },
      setPreview(on, { frame = null } = {}) {
        preview = !!on;
        if (preview) { overlay.show({ hideHud: false }); overlay.frame(frame); } else { overlay.hide(); camera.fov = tpc.settings?.fov || 60; camera.updateProjectionMatrix(); }
      },
    },
  };
}
