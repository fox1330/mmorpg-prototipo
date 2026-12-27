import * as THREE from 'three';
import { PLACES, CHESTS, CHEST_TIERS, TRIALS } from '../world/wilds.js';
import { terrainHeight } from '../terrain.js';
import { kit, MATTE } from '../look/build.js';
import { EXPLORE, chestY, medal } from './sim.js';

// ---------------------------------------------------------------------------
// Exploração na tela (só navegador): aviso de lugar descoberto, baús que abrem, largada, anéis e cronômetro das corridas.
//   const ev = createExploreView({ scene, player, done, send, canAct, shake })     done() → quests.done de quem joga
//   ev.event(aviso do sim)     ev.update(dt)     ev.marks() → sinais do mapa     ev.busy (tem corrida)
// Tudo é criado no carregamento; durante o jogo só muda posição e cor.
// ---------------------------------------------------------------------------
const css = `
#ex-place { position: fixed; left: 50%; top: 19%; transform: translate(-50%, -10px); z-index: 7; opacity: 0; pointer-events: none; text-align: center; color: #fff; transition: opacity .5s, transform .5s; text-shadow: 0 2px 14px rgba(0,0,0,.65); font: 500 14px "Segoe UI", system-ui, sans-serif; }
#ex-place.on { opacity: 1; transform: translate(-50%, 0); } #ex-place small { display: block; letter-spacing: .06em; opacity: .85; } #ex-place b { display: block; font-size: 34px; font-weight: 800; line-height: 1.15; margin: 2px 0 4px; } #ex-place em { font-style: normal; color: #ffe08a; font-weight: 700; }
#ex-place::before { content: ''; position: absolute; inset: -34px -110px; z-index: -1; background: radial-gradient(closest-side, rgba(8,10,16,.55), transparent); }
#ex-tip, #ex-run { position: fixed; left: 50%; transform: translateX(-50%); z-index: 6; display: none; border-radius: 14px; background: rgba(16,18,24,.82); color: #eef2f8; font: 600 14px "Segoe UI", system-ui, sans-serif; text-align: center; border: 1px solid rgba(255,255,255,.14); }
#ex-tip { bottom: 132px; padding: 8px 16px; } #ex-tip kbd { background: #e9eef6; color: #14161c; border-radius: 4px; padding: 1px 7px; font-weight: 700; margin-right: 6px; } #ex-tip small { display: block; opacity: .75; font-weight: 500; margin-top: 3px; }
#ex-run { top: 84px; padding: 8px 20px 9px; min-width: 210px; } #ex-run b { font-size: 26px; font-variant-numeric: tabular-nums; } #ex-run small { display: block; opacity: .8; font-weight: 500; }`;
const MED = ['', '🥉 Bronze', '🥈 Prata', '🥇 Ouro'], S = EXPLORE;
export function createExploreView({ scene, player, done, send, canAct = () => true, shake = () => {} }) {
  const st = document.createElement('style'); st.textContent = css; document.head.append(st);
  const mk = (id) => { const e = document.createElement('div'); e.id = id; document.body.append(e); return e; }, place = mk('ex-place'), tip = mk('ex-tip'), runEl = mk('ex-run');
  let placeT = -9; const queue = [], big = (a, b, c, s = 4.2) => queue.push([a, b, c, s]);
  // ---------- baús ----------
  const chests = CHESTS.map((c) => {
    const T = CHEST_TIERS[c.tier], g = new THREE.Group(), k = kit(), l = kit(), W = 1.15, H = 0.55, D = 0.72;
    k.box(T.color, W, H, D, 0, H / 2 + 0.04, 0); for (const x of [-W / 2 + 0.09, 0, W / 2 - 0.09]) k.box(T.metal, 0.09, H + 0.03, D + 0.05, x, H / 2 + 0.04, 0); k.box(T.metal, W + 0.05, 0.07, D + 0.05, 0, 0.07, 0); k.box('#140f0c', W - 0.12, 0.02, D - 0.12, 0, H + 0.045, 0);
    l.cyl(T.color, D / 2, D / 2, W, 0, 0, D / 2, { rz: Math.PI / 2, seg: 18, sy: 1, sx: 1 }); for (const x of [-W / 2 + 0.09, 0, W / 2 - 0.09]) l.cyl(T.metal, D / 2 + 0.025, D / 2 + 0.025, 0.09, x, 0, D / 2, { rz: Math.PI / 2, seg: 18 }); l.box(T.metal, 0.2, 0.24, 0.08, 0, -0.02, D + 0.02); l.box('#1a1512', 0.05, 0.09, 0.09, 0, -0.03, D + 0.03);
    const lid = new THREE.Group(); lid.position.set(0, H + 0.03, -D / 2); lid.add(l.mesh(MATTE)); g.add(k.mesh(MATTE), lid);
    const gold = kit(); for (let i = 0; i < 12; i++) gold.ball('#ffcf5a', 0.1, Math.sin(i * 2.4) * 0.4, H - 0.02 + (i % 3) * 0.03, Math.cos(i * 1.7) * 0.2, { sy: 0.6, seg: 8, seg2: 6 }); const go = gold.mesh(MATTE); go.visible = false; g.add(go);
    g.position.set(c.x, chestY(c), c.z); g.rotation.y = (c.giro * Math.PI) / 180; g.name = 'bau-' + c.id; scene.add(g); return { c, g, lid, go, k: 0, T };
  });
  // ---------- largadas e anéis ----------
  const posts = TRIALS.map((T) => {
    const [a, b] = T.pts, t = Math.atan2(b[0] - a[0], b[1] - a[1]), k = kit(); for (const s of [-1, 1]) { k.cyl('#e8e4da', 0.09, 0.12, 3.4, s * 2.3, 1.7, 0); k.ball('#ffb52e', 0.17, s * 2.3, 3.5, 0); k.cyl('#5a4636', 0.3, 0.36, 0.3, s * 2.3, 0.12, 0); }
    for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) k.box((i + j) % 2 ? '#1c1d22' : '#f4f2ec', 4.4 / 12, 0.32, 0.05, -2.2 + (i + 0.5) * 4.4 / 12, 2.82 + j * 0.32, 0);
    const m = k.mesh(MATTE); m.position.set(a[0], terrainHeight(a[0], a[1]), a[1]); m.rotation.y = t; scene.add(m); return { T, m };
  });
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb52e').multiplyScalar(1.6), toneMapped: true }), dimMat = new THREE.MeshBasicMaterial({ color: '#9fc7ff', transparent: true, opacity: 0.45, depthWrite: false }), ringGeo = new THREE.TorusGeometry(2.6, 0.13, 10, 48);
  const rings = [0, 1].map((i) => { const m = new THREE.Mesh(ringGeo, i ? dimMat : ringMat); m.visible = false; m.frustumCulled = false; scene.add(m); return m; });
  let run = null, near = null, tipKey = '', T0 = 0, pop = 0;
  const setRing = () => { rings.forEach((m, q) => { const p = run && run.T.pts[run.i + q]; m.visible = !!p; if (!p) return; const a = run.T.pts[run.i + q - 1]; m.position.set(p[0], terrainHeight(p[0], p[1]) + p[2] + 0.6, p[1]); m.rotation.y = Math.atan2(p[0] - a[0], p[1] - a[1]); }); };
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyE' || e.repeat || !near || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || !canAct()) return;
    e.stopImmediatePropagation(); if (near.quit) send({ a: 'quit' }); else send({ a: near.chest ? 'chest' : 'trial', id: near.id });
  }, true);
  const bonus = (ev) => [ev.xp ? `+${ev.xp} XP` : '', ev.money ? `+${ev.money} moedas` : '', ev.agi ? `+${ev.agi} Agilidade` : ''].filter(Boolean).join(' · ');
  return {
    settings: S, chests, posts, get busy() { return !!run; }, get near() { return near; },
    event(ev) {
      if (ev.e === 'place') { const L = PLACES.find((q) => q.id === ev.id); if (L) big('Lugar descoberto', L.name, `${L.text}<br><em>+${ev.xp} XP</em>`); }
      else if (ev.e === 'chest') { const c = CHESTS.find((q) => q.id === ev.id); shake(0.15); big(CHEST_TIERS[c.tier].name, 'Tesouro!', `<em>${bonus(ev)}</em>`, 3); }
      else if (ev.e === 'trial') { run = { T: TRIALS.find((q) => q.id === ev.id), i: 1, t: 0 }; T0 = performance.now(); setRing(); }
      else if (ev.e === 'ring' && run) { run.i = ev.i; pop = 1; setRing(); }
      else if (ev.e === 'lost') { run = null; setRing(); big('Corrida', 'Fim da tentativa', 'Volte à largada para tentar de novo', 2.4); }
      else if (ev.e === 'end') { const T = TRIALS.find((q) => q.id === ev.id); run = null; setRing(); shake(0.2); big(T.name, MED[ev.m], `${ev.s} s · <em>${bonus(ev)}</em>`); }
    },
    marks() {
      const d = done() || {}, out = [];
      for (const L of PLACES) if (!['vila', 'centro'].includes(L.id)) out.push({ x: L.x, z: L.z, kind: d['lugar:' + L.id] ? 'place' : 'unknown', name: d['lugar:' + L.id] ? L.name : '' });
      for (const T of TRIALS) if (d['corrida:' + T.id] || Math.hypot(T.pts[0][0] - player.position.x, T.pts[0][1] - player.position.z) < 160) out.push({ x: T.pts[0][0], z: T.pts[0][1], kind: 'trial', name: T.name });
      if (run) { const p = run.T.pts[run.i]; if (p) out.push({ x: p[0], z: p[1], kind: 'goal' }); }
      return out;
    },
    update(dt) {
      if (placeT > -9) { const was = placeT; placeT -= dt; if (was > 0 && placeT <= 0) place.classList.remove('on'); }
      if (placeT < -0.6 && queue.length) { const [a, b, c, s] = queue.shift(); place.innerHTML = `<small>${a}</small><b>${b}</b>${c}`; place.classList.add('on'); placeT = s; }
      const p = player.position, d = done() || {}; near = null;
      for (const c of chests) {
        const open = !!d['bau:' + c.c.id], dd = Math.hypot(c.g.position.x - p.x, c.g.position.z - p.z); c.g.visible = dd < 130; c.k += ((open ? 1 : 0) - c.k) * Math.min(1, dt * 5); c.lid.rotation.x = -c.k * 1.9; c.go.visible = open && c.k < 0.97;
        if (!open && dd < S.chestRange && Math.abs(c.g.position.y - p.y) < 3) near = { chest: true, id: c.c.id, name: c.T.name, text: 'Abrir' };
      }
      for (const q of posts) { const dd = Math.hypot(q.m.position.x - p.x, q.m.position.z - p.z); q.m.visible = dd < 220; if (!near && !run && dd < S.start) near = { id: q.T.id, name: q.T.name, text: `Ouro ${q.T.ouro} s · Prata ${q.T.prata} s${d['corrida:' + q.T.id] ? ' · melhor: ' + MED[d['corrida:' + q.T.id]] : ''}<br>Passe pelos anéis o mais rápido que puder` }; }
      if (run && !near) near = { quit: true };
      const ok = S.enabled && near && !near.quit && canAct(), key = ok ? near.id + near.text : ''; if (key !== tipKey) { tipKey = key; tip.style.display = ok ? 'block' : 'none'; if (ok) tip.innerHTML = `<kbd>E</kbd>${near.chest ? 'Abrir ' + near.name.toLowerCase() : near.name}${near.chest ? '' : `<small>${near.text}</small>`}`; }
      const on = !!run; if ((runEl.style.display === 'block') !== on) runEl.style.display = on ? 'block' : 'none';
      if (run) { const t = (performance.now() - T0) / 1000, m = medal(run.T, t); runEl.innerHTML = `<b>${t.toFixed(1)}</b><small>Anel ${run.i} de ${run.T.pts.length - 1} · ${MED[m]} · <span style="opacity:.7">E desiste</span></small>`; pop = Math.max(0, pop - dt * 3); rings[0].scale.setScalar(1 + pop * 0.35 + Math.sin(t * 4) * 0.03); }
    },
  };
}
