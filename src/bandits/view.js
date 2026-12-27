import { sight } from '../look/sight.js';
import * as THREE from 'three';
import { HEAD_Y, HEAD_R } from '../player.js';
import { BANDIT_TYPES } from './defaults.js';
import { wearOutfit } from './outfits.js';
import { formatMoney } from '../economy/index.js';

// ---------------------------------------------------------------------------
// Visual dos bandidos (só navegador): lenço no rosto, capuz, faixa na cabeça, nome flutuando,
// título do mini chefe quando a briga começa e o aviso da recompensa.
//   const bv = createBanditView({ camera, getPos, bossHud, toast, settings, types })
//   bv.dress({ character, type })    veste (solo: o próprio sistema chama; multiplayer: mp-game)
//   bv.update(dt, list)              nomes (list: [{ character, life, T }])
//   bv.event(ev, meuId)              { k: 'bd', e: 'aggro' | 'die', ... }
// ---------------------------------------------------------------------------
export function createBanditView({ camera, getPos, bossHud = null, toast = null, settings = null, types = BANDIT_TYPES }) {
  const mats = new Map();
  const mat = (c) => {
    if (!mats.has(c)) mats.set(c, new THREE.MeshStandardMaterial({ color: new THREE.Color(c), roughness: 0.85, side: THREE.DoubleSide }));
    return mats.get(c);
  };
  const G = {
    mask: new THREE.CylinderGeometry(HEAD_R * 1.06, HEAD_R * 0.98, HEAD_R * 0.62, 20, 1, true, -Math.PI * 0.62, Math.PI * 1.24),
    band: new THREE.CylinderGeometry(HEAD_R * 1.05, HEAD_R * 1.05, HEAD_R * 0.26, 20, 1, true),
    tail: new THREE.BoxGeometry(HEAD_R * 0.28, HEAD_R * 0.9, 0.006),
    hood: new THREE.SphereGeometry(HEAD_R * 1.25, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6),
  };
  function dress({ character, type }) {
    const T = types[type] || BANDIT_TYPES[type];
    const head = character?.model?.head;
    if (!T || !head || character.banditDressed) return;
    character.banditDressed = true;
    if (T.traje && wearOutfit(character.model, T.traje, T)) return; // traje completo (outfits.js) no lugar de lenço, capuz e faixa
    const add = (g, c, y, z = 0) => { const m = new THREE.Mesh(g, mat(c)); m.position.set(0, y, z); m.castShadow = true; head.add(m); return m; };
    if (T.mask) add(G.mask, T.mask, HEAD_Y - HEAD_R * 0.42, 0.004);
    if (T.band) {
      add(G.band, T.band, HEAD_Y + HEAD_R * 0.42);
      for (const s of [-1, 1]) { const t = add(G.tail, T.band, HEAD_Y + HEAD_R * 0.05, -HEAD_R * 1.08); t.rotation.z = s * 0.35; t.position.x = s * HEAD_R * 0.18; }
    }
    if (T.hood) add(G.hood, T.hood, HEAD_Y + HEAD_R * 0.05, -HEAD_R * 0.12);
  }

  // nomes sobre a cabeça
  const css = document.createElement('style');
  css.textContent = `.bd-label { position: fixed; transform: translate(-50%, -100%); pointer-events: none; z-index: 5; font: 700 12px system-ui, sans-serif;
    color: #ffb4a4; text-shadow: 0 1px 3px #000, 0 0 2px #000; white-space: nowrap; }
    .bd-label.boss { color: #ffcf6a; font-size: 14px; }`;
  document.head.appendChild(css);
  const v = new THREE.Vector3();
  const labels = new Map();
  function update(dt, list) {
    const pos = getPos?.();
    const seen = new Set();
    for (const b of list || []) {
      const ch = b.character, L = b.life, T = b.T || types[b.type];
      if (!ch || !T) continue;
      let el = labels.get(ch);
      const d = pos ? Math.hypot(ch.position.x - pos.x, ch.position.z - pos.z) : 1e9;
      const show = (settings?.showNames ?? true) && L?.alive && ch.object.visible && d < (T.boss ? 30 : 20) && camera;
      if (!show) { if (el) el.style.display = 'none'; seen.add(ch); continue; }
      if (!el) { el = document.createElement('div'); el.className = 'bd-label' + (T.boss ? ' boss' : ''); el.textContent = T.boss ? `☠ ${T.name}` : T.name; document.body.appendChild(el); labels.set(ch, el); }
      seen.add(ch);
      v.copy(ch.position); v.y += 2.15 * (ch.model.root.scale.y || 1);
      const seesIt = sight.sees(ch, camera.position, v); v.project(camera);
      if (v.z > 1 || !seesIt) { el.style.display = 'none'; continue; }
      el.style.display = 'block';
      el.style.left = `${(v.x * 0.5 + 0.5) * innerWidth}px`;
      el.style.top = `${(-v.y * 0.5 + 0.5) * innerHeight}px`;
      el.style.opacity = String(Math.min(1, ((T.boss ? 30 : 20) - d) / 4));
    }
    for (const [ch, el] of labels) if (!seen.has(ch)) { el.remove(); labels.delete(ch); }
  }

  function event(ev, myId, typeOf = () => null) {
    if (ev.k !== 'bd') return;
    const mine = !ev.to || ev.to.includes(myId);
    if (ev.e === 'aggro' && mine) {
      const T = types[typeOf(ev.a)];
      if (T?.boss) bossHud?.title(T.name.toUpperCase(), T.title || 'Mini chefe', 3);
    } else if (ev.e === 'die' && mine && (ev.xp || ev.m)) {
      const parts = [];
      if (ev.xp) parts.push(`+${ev.xp} XP`);
      if (ev.m) parts.push(`+${formatMoney(ev.m)}`);
      toast?.(`Derrotou: ${ev.n || 'bandido'}`, parts.join(' · '));
    }
  }
  return { dress, update, event };
}
