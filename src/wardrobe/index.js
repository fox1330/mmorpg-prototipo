import * as THREE from 'three';
import { CLOTHES, COLORS, WARDROBE, buyClothes, wearClothes, ownedWear, normalizeWear, ownsClothes, cleanClothes, CLOTHES_IDS, isFree } from './items.js';
import { createWardrobeUI } from './ui.js';
import { createThumbs } from './thumbs.js';
import { createStands } from './stands.js';
import { freshColors } from './dress.js';
import { updateCloths } from './cloth.js';
import { cameraClear, nearby, inside, solidAt } from '../collision.js';

// ---------------------------------------------------------------------------
// Roupas no jogo (navegador): loja do Ateliê Noar, guarda-roupa (tecla N), manequins e o pano que balança.
//   const wardrobe = createWardrobe({ MP, char, progress, saveProgress, player, playerLooks, tpc, ... })
//   wardrobe.open('loja', vendedor) / open('armario')
//   wardrobe.actions = { buy(id), wear({ r, c }) }   online: mp-game troca por pedidos ao servidor
//   wardrobe.onResult({ ok, msg })                   resposta da compra
//   por quadro: update(dt) · beforeCamera(dt) / afterCamera() em volta de tpc.update · late(dt) depois das poses
// char(): personagem do jogador; char().wear é o que aparece no corpo (e vai para as cenas e o retrato).
// ---------------------------------------------------------------------------
export function createWardrobe({ MP, char, progress, saveProgress, player, playerLooks, tpc, camera, renderer, scene, colliders, mapObjects, me, keybinds, portrait = () => {}, toast = () => {}, canOpen = () => true, busy = () => false }) {
  const api = { get isOpen() { return ui.isOpen; } }, thumbs = createThumbs(renderer, char), stands = createStands({ scene, mapObjects, camera });
  let preview = null, key = '', shown = 'uniforme|', turn = null, spin = 0, vel = 0, face = 0, camYaw = 0, t = 0, back = 0, saved = null, colorT = 0, colT = 5; const seen = { ...COLORS };
  const actions = {
    buy(id) { const r = buyClothes(progress.state, id); if (r.ok) saveProgress(); api.onResult(r); },
    wear(w) { const r = wearClothes(progress.state, w); if (r.ok) saveProgress(); api.onResult(r); },
  };
  const ui = createWardrobeUI({ getState: () => progress.state, thumbs, on: {
    pick(id, slot) { const w = ownedWear(progress.state); preview = slot === 'c' ? normalizeWear({ r: CLOTHES[id]?.onlyWith && w.r === 'uniforme' ? CLOTHES[id].onlyWith : w.r, c: id }) : { r: id, c: CLOTHES[id]?.gives?.[0] || w.c }; preview = normalizeWear(preview); vel = 0; turn = slot === 'c' ? Math.PI * 0.82 : -0.35; },
    act(id, slot) { if (id && !ownsClothes(progress.state, id)) api.actions.buy(id); else api.actions.wear(slot === 'c' ? { c: id } : { r: id }); },
    close: () => close(), spin: (dx) => { turn = null; spin += dx * 0.011; vel = dx * 0.35; },
  } });

  // quanto de chão livre há numa direção (balcão, poltrona e parede contam)
  function clear(p, y) {
    const sx = Math.sin(y), sz = Math.cos(y);
    for (let d = 0.5; d < 3.5; d += 0.2) for (const s of [-0.35, 0, 0.35]) { const x = p.x + sx * d + sz * s, z = p.z + sz * d - sx * s; for (const c of nearby(colliders, x, z, 0.3)) if (inside(c, x, z, 0.05) && solidAt(c, p.y + 0.55, 0)) return d; }
    return 3.5 * cameraClear(colliders, a0.set(p.x, p.y + 1.2, p.z), b0.set(p.x + sx * 3.5, p.y + 1.2, p.z + sz * 3.5));
  }
  const a0 = new THREE.Vector3(), b0 = new THREE.Vector3();
  function open(mode = 'armario', who = '') {
    if (!WARDROBE.enabled) return toast('A loja de roupas está fechada.', false);
    if (ui.isOpen || !me.alive) return;
    if (player.form) return toast('Volte ao normal para trocar de roupa.', false);
    if (!player.grounded || player.heldBy) return toast('Pare no chão para trocar de roupa.', false);
    document.exitPointerLock?.();
    // o lado com mais espaço livre: é de lá que a câmera olha
    const p = player.position; let best = -1;
    for (let i = 0; i < 16; i++) { const y = player.facing + i / 16 * Math.PI * 2; const s = clear(p, y) * 0.5 + Math.cos(y - player.facing) * 0.2; if (s > best) { best = s; face = y; } }
    camYaw = back > 0 && saved ? camYaw : tpc.yaw; saved = saved || { yaw: tpc.yaw, pitch: tpc.pitch }; back = 0; spin = turn = -0.35; vel = 0; preview = ownedWear(progress.state); ui.open(mode, who);
  }
  function close() { if (!ui.isOpen) return; ui.close(); preview = null; back = 0.45; }
  if (keybinds) {
    keybinds.define('ui.closet', { keys: ['KeyN'], label: 'Guarda-roupa', group: 'Interface', hint: 'trocar de roupa e de capa' });
    keybinds.on('ui.closet', () => { if (ui.isOpen || !canOpen()) return; if (!WARDROBE.anywhere) return toast('Troque de roupa no Ateliê Noar, na avenida da cidade.', false); open('armario'); });
  }
  // o que aparece no corpo
  function sync() {
    const c = char(); if (!c) return; const w = preview || ownedWear(progress.state), k = w.r + '|' + w.c;
    if (k !== key) { key = k; c.wear = w; playerLooks.refresh(player); }
    if (!preview && k !== shown) { shown = k; portrait(); } // retrato do canto: só o que ficou no corpo
  }
  const N = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  Object.assign(api, {
    actions, ui, open, close, stands, thumbs,
    onResult(r) { if (!r) return; if (ui.isOpen) { if (r.ok) { preview = null; if (r.msg) { turn = null; vel = 21.4; } } ui.say(r.msg, !!r.ok); ui.rebuild(); } else if (r.msg) toast(r.msg, !!r.ok); },
    colorsChanged(id) { freshColors(id); clearTimeout(colorT); colorT = setTimeout(() => { key = ''; for (const s of stands.list.values()) s.key = ''; stands.sync(); thumbs.clear(); playerLooks.refreshAll(); ui.rebuild(); }, 150); },
    update(dt) {
      if (ui.isOpen) { if (!me.alive || player.form || busy()) close(); else ui.refresh(); }
      if ((colT -= dt) < 0) { colT = 1; for (const k in COLORS) if (COLORS[k] !== seen[k]) { seen[k] = COLORS[k]; api.colorsChanged(k.split('.')[0]); } } // painel daqui ou de quem hospeda a sala
      sync(); stands.update(dt);
    },
    // provador: a câmera fica parada na frente e quem gira é o personagem
    beforeCamera(dt) {
      if (!ui.isOpen && back <= 0) return;
      if (!ui.isOpen) back -= dt;
      const a = ui.area(), f = Math.tan(tpc.baseFov * Math.PI / 360), k = 1 - Math.exp(-7 * dt), want = ui.isOpen ? face : saved.yaw;
      camYaw += N(want - camYaw) * (back <= 0 && !ui.isOpen ? 1 : k);
      const dist = ui.isOpen ? Math.min(6, Math.max(2.25 / (a.h * 2 * f), 1.75 / (a.w * 2 * f * camera.aspect), 2.6)) : tpc.targetDistance;
      api.hold = { offY: tpc.pivot.offY, offX: tpc.pivot.offX, offZ: tpc.pivot.offZ, mode: tpc.pivot.mode, dist: tpc.targetDistance, lock: tpc.lock, sh: tpc.settings.shoulder, extra: tpc.extraDistance };
      const u = ui.isOpen ? 1 : 0; tpc.yaw = camYaw; tpc.pitch += ((ui.isOpen ? 0.07 : saved.pitch) - tpc.pitch) * k; tpc.lock = null;
      if (u) { Object.assign(tpc.pivot, { mode: 'body', offX: 0, offZ: 0, offY: 0.98 }); tpc.settings.shoulder = 0; tpc.targetDistance = dist; tpc.extraDistance = 0; }
      api.vx = (api.vx || 0) + ((u ? (1 - a.w) / 2 : 0) - (api.vx || 0)) * k; api.vy = (api.vy || 0) + ((u ? (1 - a.h) / 2 : 0) - (api.vy || 0)) * k;
    },
    afterCamera() {
      const o = api.hold; if (!o) return; api.hold = null;
      Object.assign(tpc.pivot, { offY: o.offY, offX: o.offX, offZ: o.offZ, mode: o.mode }); tpc.targetDistance = o.dist; tpc.lock = o.lock; tpc.settings.shoulder = o.sh; tpc.extraDistance = o.extra;
      if (!ui.isOpen && back <= 0) { tpc.yaw = saved.yaw; tpc.pitch = saved.pitch; saved = null; api.vx = api.vy = 0; camera.clearViewOffset(); return; }
      const W = innerWidth, H = innerHeight; camera.setViewOffset(W, H, api.vx * W, api.vy * H, W, H); // o personagem fica no meio da parte livre da tela
    },
    // depois das poses do quadro: corpo virado para a câmera, brisa do provador e os panos
    late(dt) {
      const cl = player.model.dressed?.cloths || []; let br = null;
      if (ui.isOpen) {
        t += dt; if (turn !== null) spin += Math.atan2(Math.sin(turn - spin), Math.cos(turn - spin)) * (1 - Math.exp(-5 * dt)); else if (Math.abs(vel) > 0.01) { spin += vel * dt; vel *= Math.exp(-3.4 * dt); }
        const y = face + spin; player.object.rotation.y = y; player.object.updateMatrixWorld(true);
        const s = 2.5 + Math.sin(t * 0.9) * 0.9 + Math.sin(t * 2.3) * 0.5, q = Math.sin(t * 0.6) * 1.1; br = { x: -Math.sin(y) * s + Math.cos(y) * q, y: 0.2, z: -Math.cos(y) * s - Math.sin(y) * q };
      }
      const back = player.model.back; if (back) back.visible = !ui.isOpen; // no provador a arma guardada não cobre a roupa
      for (const c of cl) c.breeze = br;
      updateCloths(dt, camera, (m) => (m.owner?.grounded === false ? -1e9 : m.root.position.y + 0.015));
    },
    // carregamento: miniaturas e materiais prontos (nada compila jogando)
    warmup(compile) { const w = char()?.wear; thumbs.all(); if (char()) char().wear = w; stands.showAll(true); compile?.(); },
    panelActions: {
      give(id) { if (!isFree(id)) { progress.state.clothes = cleanClothes([...(progress.state.clothes || []), id, ...(CLOTHES[id].gives || [])]); saveProgress(); } },
      giveAll() { for (const id of CLOTHES_IDS) api.panelActions.give(id); },
      take() { progress.state.clothes = []; progress.state.wear = null; saveProgress(); },
      goto() { player.position.set(12.4, 0.85, 504.65); player.velocity.set(0, 0, 0); },
    },
  });
  if (MP) api.mp = true;
  return api;
}
