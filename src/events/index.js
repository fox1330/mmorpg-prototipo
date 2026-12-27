import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { VILLAGE } from '../village.js';

// ---------------------------------------------------------------------------
// Eventos do mapa (solo): de tempos em tempos acontece algo no mundo, com marcador (feixe de luz),
// aviso na tela, tempo limite e recompensa que cresce com o level.
//   Chuva de estrelas · Baú perdido · Fenda de essência (usar poderes dentro) · Colosso desperto (boss)
//
//   const ev = createWorldEvents({ scene, player, me, health, bosses, progress, saveProgress, isBusy })
//   ev.update(dt) · ev.onPower() (lançou um poder) · ev.start('estrelas') (painel/teste) · ev.settings
// ---------------------------------------------------------------------------
export const EVENT_DEFAULTS = {
  enabled: false,   // desligado por padrão: ligar no painel dev → Mundo → Eventos
  firstDelay: 60,   // s até o primeiro evento
  minGap: 150,      // s entre eventos (sorteado entre min e max)
  maxGap: 260,
  rewardMul: 1,
};

const TYPES = {
  estrelas: { name: 'Chuva de estrelas', icon: '🌠', minLevel: 1, time: 120, color: 0x9fd8ff,
    desc: 'Estrelas caíram por perto! Junte os fragmentos antes que apaguem.' },
  bau: { name: 'Baú perdido', icon: '🧰', minLevel: 1, time: 150, color: 0xffd36a,
    desc: 'Um mercador perdeu um baú pelo caminho. Chegue antes de alguém!' },
  fenda: { name: 'Fenda de essência', icon: '🌀', minLevel: 3, time: 100, color: 0xc07aff,
    desc: 'Uma fenda se abriu. Fique dentro dela e use 6 poderes para fechá-la.' },
  colosso: { name: 'Colosso desperto', icon: '🗿', minLevel: 12, time: 300, color: 0xff6a4a,
    desc: 'O chão treme... um Colosso despertou perto do vilarejo. Derrote-o!' },
};

export function createWorldEvents({ scene, player, me, health, bosses = null, progress, saveProgress = () => {}, isBusy = () => false }) {
  const settings = { ...EVENT_DEFAULTS };
  let timer = settings.firstDelay;
  let cur = null;

  // ---------- tela ----------
  const css = document.createElement('style');
  css.textContent = `
    #wev { position: fixed; right: 18px; top: 210px; z-index: 6; width: 250px; padding: 9px 12px; border-radius: 11px; display: none;
      background: rgba(16,14,22,.72); border: 1px solid rgba(255,210,140,.35); color: #f3ead8; font: 600 12px system-ui, sans-serif; text-shadow: 0 1px 2px #000; pointer-events: none; }
    #wev b { display: block; font: 800 14px Georgia, serif; color: #ffe2a0; margin-bottom: 3px; }
    #wev .t { float: right; color: #ffd36a; font-weight: 800; }
    #wevban { position: fixed; left: 50%; top: 12%; transform: translateX(-50%); z-index: 8; pointer-events: none; text-align: center; opacity: 0; transition: opacity .5s;
      font: 800 26px Georgia, serif; color: #ffe7a8; text-shadow: 0 0 14px rgba(255,170,60,.7), 0 2px 4px #000; }
    #wevban small { display: block; font: 600 14px system-ui, sans-serif; color: #f3ead8; margin-top: 4px; }
    #wevban.on { opacity: 1; }`;
  document.head.appendChild(css);
  const box = document.createElement('div'); box.id = 'wev'; document.body.appendChild(box);
  const ban = document.createElement('div'); ban.id = 'wevban'; document.body.appendChild(ban);
  let banT = 0;
  function banner(title, sub) {
    ban.innerHTML = ''; ban.append(title);
    const s = document.createElement('small'); s.textContent = sub; ban.append(s);
    ban.classList.add('on'); banT = 4;
  }

  // ---------- marcadores ----------
  const beamGeo = new THREE.CylinderGeometry(0.6, 1.4, 60, 12, 1, true);
  beamGeo.translate(0, 30, 0);
  function marker(x, z, color, { beam = true, size = 0.8 } = {}) {
    const g = new THREE.Group();
    const y = terrainHeight(x, z);
    g.position.set(x, y, z);
    if (beam) {
      const m = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      g.add(m);
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(size), new THREE.MeshBasicMaterial({ color }));
    gem.position.y = 1.3; g.add(gem);
    // sem PointLight: uma luz a mais na cena recompila todos os shaders (trava de segundos); a pedra e o feixe já brilham
    g.userData.gem = gem;
    scene.add(g);
    return g;
  }
  function freeMarker(g) {
    scene.remove(g);
    g.traverse((o) => { if (o.material) o.material.dispose(); if (o.geometry && o.geometry !== beamGeo) o.geometry.dispose(); });
  }
  // ponto livre ao redor do jogador (fora dos lagos fundos: só confere que o chão não está muito baixo)
  function around(min, max) {
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2, r = min + Math.random() * (max - min);
      const x = player.position.x + Math.cos(a) * r, z = player.position.z + Math.sin(a) * r;
      if (Math.abs(x) < 380 && Math.abs(z) < 380 && terrainHeight(x, z) > -0.5) return { x, z };
    }
    return { x: player.position.x + min, z: player.position.z };
  }

  const lvl = () => progress.state.level || 1;
  function give({ xp = 0, money = 0, points = 0, essence = false }, label) {
    const m = settings.rewardMul;
    if (xp) progress.actions.xp(Math.round(xp * m));
    if (money) progress.actions.money(Math.round(money * m));
    if (points) { progress.state.points += points; saveProgress(); }
    if (essence && me.alive) me.essence = me.maxEssence || me.essence;
    const parts = [xp && `+${Math.round(xp * m)} xp`, money && `+${Math.round(money * m)} moedas`, points && `+${points} ponto${points > 1 ? 's' : ''}`].filter(Boolean);
    banner(label, parts.join(' · '));
  }

  // ---------- começar ----------
  function start(id) {
    if (cur) end(false);
    const T = TYPES[id];
    if (!T) return false;
    cur = { id, T, left: T.time, marks: [], n: 0 };
    if (id === 'estrelas') {
      for (let i = 0; i < 6; i++) { const p = around(18, 60); cur.marks.push(marker(p.x, p.z, T.color, { size: 0.5 })); }
      cur.need = cur.marks.length;
    } else if (id === 'bau') {
      const p = around(70, 130); cur.marks.push(marker(p.x, p.z, T.color, { size: 0.9 }));
    } else if (id === 'fenda') {
      const p = around(35, 70); const g = marker(p.x, p.z, T.color, { size: 1.4 });
      const ring = new THREE.Mesh(new THREE.RingGeometry(7.4, 8, 48), new THREE.MeshBasicMaterial({ color: T.color, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.15; g.add(ring);
      cur.marks.push(g); cur.need = 6;
    } else if (id === 'colosso') {
      if (!bosses) { cur = null; return false; }
      const a = Math.random() * Math.PI * 2;
      const x = VILLAGE.x + Math.cos(a) * 95, z = VILLAGE.z + Math.sin(a) * 95;
      const b = bosses.spawn('colossus', { x, z }, a + Math.PI);
      if (!b) { cur = null; return false; }
      cur.boss = b; cur.marks.push(marker(x, z, T.color, { size: 0.01 }));
    }
    banner(`${T.icon} ${T.name}`, T.desc);
    return true;
  }

  function end(ok) {
    if (!cur) return;
    for (const g of cur.marks) if (g) freeMarker(g);
    if (!ok) {
      if (cur.boss && bosses?.list.includes(cur.boss)) bosses.remove(cur.boss);
      banner(`${cur.T.icon} ${cur.T.name}`, 'O evento acabou.');
    }
    cur = null;
    box.style.display = 'none';
    timer = settings.minGap + Math.random() * (settings.maxGap - settings.minGap);
  }

  function pick() {
    const ids = Object.keys(TYPES).filter((k) => lvl() >= TYPES[k].minLevel && (k !== 'colosso' || (bosses && !bosses.list.length)));
    // colosso é raro
    const pool = ids.flatMap((k) => (k === 'colosso' ? [k] : [k, k, k]));
    return pool[(Math.random() * pool.length) | 0];
  }

  // mortes: colosso do evento
  health.on?.('death', (e) => {
    if (!cur || cur.id !== 'colosso' || e !== cur.boss?.life) return;
    const d = Math.hypot(e.pos.x - player.position.x, e.pos.z - player.position.z);
    if (d < 120) { const L = lvl(); end(true); give({ xp: 0, money: 120 * L, points: 3, essence: true }, '🗿 Colosso derrotado!'); }
  });

  function onPower() {
    if (!cur || cur.id !== 'fenda') return;
    const g = cur.marks[0];
    if (Math.hypot(g.position.x - player.position.x, g.position.z - player.position.z) > 8) return;
    cur.n++;
    if (cur.n >= cur.need) { const L = lvl(); end(true); give({ xp: 60 * L + 80, money: 10 * L, points: 1, essence: true }, '🌀 Fenda fechada!'); }
  }

  const dirName = (dx, dz) => ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'][(Math.round(((Math.atan2(dx, -dz) * 180) / Math.PI + 360) / 45) % 8)];
  let t = 0;
  function update(dt) {
    t += dt;
    if (banT > 0 && (banT -= dt) <= 0) ban.classList.remove('on');
    if (!settings.enabled) { if (cur) end(false); return; }
    if (!cur) {
      if (isBusy()) return;
      if ((timer -= dt) <= 0) { const id = pick(); if (!id || !start(id)) timer = 30; }
      return;
    }
    cur.left -= dt;
    for (const g of cur.marks) if (g?.userData.gem) { g.userData.gem.rotation.y += dt * 2; g.userData.gem.position.y = 1.3 + Math.sin(t * 2.5) * 0.25; }
    const P = player.position;
    // pegar
    if (cur.id === 'estrelas') {
      cur.marks.forEach((g, i) => {
        if (!g || Math.hypot(g.position.x - P.x, g.position.z - P.z) > 2.2) return;
        freeMarker(g); cur.marks[i] = null; cur.n++;
        progress.actions.xp(Math.round((15 + 6 * lvl()) * settings.rewardMul));
        if (me.alive) me.essence = Math.min(me.maxEssence || me.essence, (me.essence || 0) + 15);
      });
      if (cur.n >= cur.need) { end(true); give({ xp: 40 * lvl(), money: 15 * lvl() }, '🌠 Todas as estrelas!'); return; }
    } else if (cur.id === 'bau') {
      const g = cur.marks[0];
      if (Math.hypot(g.position.x - P.x, g.position.z - P.z) < 2.5) { end(true); give({ xp: 30 * lvl(), money: 40 * lvl() + 30 }, '🧰 Baú aberto!'); return; }
    } else if (cur.id === 'colosso' && cur.boss && !bosses.list.includes(cur.boss)) { end(false); return; }
    if (cur.left <= 0) { end(false); return; }
    // quadro
    const live = cur.marks.filter(Boolean);
    let near = null, nd = Infinity;
    for (const g of live) { const d = Math.hypot(g.position.x - P.x, g.position.z - P.z); if (d < nd) { nd = d; near = g; } }
    if (cur.boss) { near = { position: cur.boss.st?.pos || near?.position }; nd = near.position ? Math.hypot(near.position.x - P.x, near.position.z - P.z) : nd; }
    const where = near?.position ? `${Math.round(nd)} m ao ${dirName(near.position.x - P.x, near.position.z - P.z)}` : '';
    const prog = cur.id === 'estrelas' ? `Fragmentos: ${cur.n}/${cur.need}` : cur.id === 'fenda' ? `Poderes dentro da fenda: ${cur.n}/${cur.need}` : cur.id === 'colosso' ? 'Derrote o Colosso' : 'Chegue ao baú';
    box.style.display = 'block';
    box.innerHTML = `<b>${cur.T.icon} ${cur.T.name}<span class="t">${Math.ceil(cur.left)}s</span></b>${prog}<br>${where}`;
  }

  return { settings, update, onPower, start, end: () => end(false), get current() { return cur; }, types: TYPES };
}
