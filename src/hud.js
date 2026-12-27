import { sight } from './look/sight.js';
import { options } from './settings/options.js';
import * as THREE from 'three';

// ---------------------------------------------------------------------------
// HUD de vida:
//  - quadro do jogador (canto superior esquerdo): vida (verde, barra maior) e essência
//  - barra de resistência (âmbar, embaixo; combat/poise.js): quebrou = vermelha até voltar
//  - barras flutuando sobre seres que levaram dano (somem depois de alguns segundos)
//  - números de dano subindo
//  - tela vermelha ao levar dano e aviso de morte com contagem
// Tudo em DOM com pool de elementos (nada é criado a cada frame).
// ---------------------------------------------------------------------------
export function createHUD({ health, camera, me }) {
  const settings = {
    visible: true,
    enemyBars: true,
    barTime: 5,          // segundos que a barra fica visível depois do dano
    barDistance: 70,     // distância máxima para mostrar barras (m)
    damageNumbers: true,
    hurtFlash: true,
    showValues: true,    // números dentro das barras
  };

  const css = document.createElement('style');
  css.textContent = `
    #vitals { position: fixed; left: 18px; top: 16px; z-index: 6; pointer-events: none; font-family: system-ui, sans-serif; color: #eef3ea; width: 300px; }
    #vitals .nm { font: 700 13px system-ui, sans-serif; letter-spacing: .3px; margin: 0 0 6px 2px; text-shadow: 0 1px 3px rgba(0,0,0,.7); display: flex; justify-content: space-between; }
    #vitals .nm small { font-weight: 600; opacity: .75; }
    .vbar { position: relative; border-radius: 7px; background: rgba(8,12,10,.55); box-shadow: inset 0 0 0 1px rgba(255,255,255,.1), 0 2px 8px rgba(0,0,0,.35); overflow: hidden; }
    .vbar .lag { position: absolute; inset: 0 auto 0 0; background: rgba(255,240,200,.55); transition: width .5s ease .25s; }
    .vbar .fill { position: absolute; inset: 0 auto 0 0; transition: width .12s ease-out; }
    .vbar .val { position: absolute; inset: 0; display: grid; place-items: center; font: 700 11px system-ui, sans-serif; text-shadow: 0 1px 2px rgba(0,0,0,.85); color: #fff; }
    #vitals .hp { height: 20px; }
    #vitals .hp .fill { background: linear-gradient(180deg, #8ef07a 0%, #3fbf4a 55%, #2a9a36 100%); box-shadow: inset 0 1px 0 rgba(255,255,255,.35); }
    #vitals .hp.low .fill { background: linear-gradient(180deg, #ffd36a, #e09a2a); }
    #vitals .hp.crit .fill { background: linear-gradient(180deg, #ff7a6a, #d23a2a); animation: hpPulse .6s infinite alternate; }
    @keyframes hpPulse { to { filter: brightness(1.35); } }
    #vitals .es { height: 10px; width: 78%; margin-top: 5px; }
    #vitals .es .fill { background: linear-gradient(180deg, #a8e4ff 0%, #4aa6f0 55%, #3a6fe0 100%); box-shadow: inset 0 1px 0 rgba(255,255,255,.35); }
    #vitals .es.deny { animation: esDeny .35s; }
    @keyframes esDeny { 0%,100% { transform: none; } 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
    #vitals .es .val { font-size: 9px; }
    .rs { height: 7px !important; margin-top: 5px; }
    #vitals .rs { width: 64%; }
    .rs .fill { background: linear-gradient(180deg, #ffe9a8 0%, #e8b13c 55%, #b9791c 100%); box-shadow: inset 0 1px 0 rgba(255,255,255,.4); }
    .rs.broken { box-shadow: inset 0 0 0 1px rgba(255,90,60,.9), 0 0 10px rgba(255,70,40,.55); animation: rsBroken .5s infinite alternate; }
    @keyframes rsBroken { from { background: rgba(120,20,10,.75); } to { background: rgba(200,50,25,.75); } }
    .rs.snap { transform: scaleY(1.6); }
    .ebar .rs, #bossbar .rs { height: 3px !important; margin-top: 1px; }
    #vitals .hp.deny { animation: esDeny .35s; }
    #vitals .hint { margin: 6px 0 0 2px; font: 600 12px system-ui, sans-serif; color: #ffb4a0; text-shadow: 0 1px 3px #000; opacity: 0; transition: opacity .25s; }
    #vitals .hint.on { opacity: 1; }
    .ebar { position: fixed; transform: translate(-50%, -100%); z-index: 5; pointer-events: none; display: none; text-align: center; font: 600 11px system-ui, sans-serif; color: #fff; text-shadow: 0 1px 2px #000; }
    .ebar .vbar { width: 64px; height: 6px; border-radius: 4px; margin-top: 2px; }
    .ebar .fill { background: linear-gradient(180deg, #ff8a6a, #d8402a); }
    .ebar.boss .vbar { width: 130px; height: 9px; }
    .ebar.boss { font-size: 13px; }
    .dmgnum { position: fixed; z-index: 5; pointer-events: none; font: 800 15px system-ui, sans-serif; color: #ffe2a0; text-shadow: 0 1px 3px #000, 0 0 2px #000; transform: translate(-50%, -50%); display: none; white-space: nowrap; }
    .dmgnum.kill { color: #ff9a7a; font-size: 18px; }
    .dmgnum.me { color: #ff6a5a; }
    #hurt { position: fixed; inset: 0; z-index: 4; pointer-events: none; opacity: 0; background: radial-gradient(ellipse at center, transparent 45%, rgba(190,20,10,.55) 100%); }
    #deathmsg { position: fixed; inset: 0; z-index: 7; pointer-events: none; display: none; place-items: center; background: rgba(30,0,0,.35); }
    #deathmsg div { text-align: center; color: #f2e6e0; font: 700 34px Georgia, serif; text-shadow: 0 2px 10px #000; }
    #deathmsg small { display: block; font: 500 14px system-ui, sans-serif; opacity: .8; margin-top: 8px; }
  `;
  document.head.appendChild(css);

  const bar = (cls) => `<div class="vbar ${cls}"><div class="lag"></div><div class="fill"></div><div class="val"></div></div>`;
  const vitals = document.createElement('div');
  vitals.id = 'vitals';
  vitals.innerHTML = `<div class="nm"><b class="lv2"></b><span>Você</span><small></small></div>${bar('hp')}${bar('es')}${bar('rs')}<div class="hint"></div>`;
  document.body.appendChild(vitals);
  const pick = (sel) => { const el = vitals.querySelector(sel); return { el, fill: el.querySelector('.fill'), lag: el.querySelector('.lag'), val: el.querySelector('.val') }; };
  const HP = pick('.hp'), ES = pick('.es'), RS = pick('.rs');
  // barra de resistência: f = 0..1, -1 = quebrada, null = quem não tem (some)
  const poiseOf = (e) => (health.poise ? health.poise.frac(e) : null);
  function paintPoise(el, fill, f) {
    el.style.display = f == null ? 'none' : '';
    el.classList.toggle('broken', f != null && f < 0);
    fill.style.width = `${Math.max(0, f || 0) * 100}%`;
  }
  let wasBroken = false;
  const lvl = vitals.querySelector('.nm small');
  const hint = vitals.querySelector('.hint');
  let hintTimer = 0;
  const HINTS = {
    essence: 'Sem essência',
    full: 'Poder caro demais: só com a vida cheia',
    life: 'Vida insuficiente para pagar o poder',
  };
  const shakeEl = (el) => { el.classList.remove('deny'); void el.offsetWidth; el.classList.add('deny'); };

  const hurt = document.createElement('div'); hurt.id = 'hurt'; document.body.appendChild(hurt);
  const death = document.createElement('div'); death.id = 'deathmsg';
  death.innerHTML = '<div>Você caiu<small></small></div>';
  document.body.appendChild(death);
  const deathT = death.querySelector('small');

  // ---------- barras sobre os inimigos (pool) ----------
  const pool = [];
  function barEl() {
    let b = pool.find((x) => !x.used);
    if (!b) {
      const el = document.createElement('div');
      el.className = 'ebar';
      el.innerHTML = `<span></span>${bar('')}${bar('rs')}`;
      document.body.appendChild(el);
      b = { el, name: el.querySelector('span'), fill: el.querySelector('.fill'), lag: el.querySelector('.lag'), rs: el.querySelector('.rs'), rsFill: el.querySelector('.rs .fill'), used: false };
      pool.push(b);
    }
    b.used = true;
    return b;
  }
  const shown = new Map(); // entidade → { b, t }

  // ---------- números de dano (pool) ----------
  const nums = [];
  function number(e, amount, kill) {
    if (!settings.damageNumbers || !options.ui.damage || amount < 0.5) return;
    let n = nums.find((x) => x.t >= x.life);
    if (!n) {
      if (nums.length > 40) return;
      const el = document.createElement('div'); el.className = 'dmgnum'; document.body.appendChild(el);
      n = { el, t: 1, life: 1, pos: new THREE.Vector3(), dx: 0 };
      nums.push(n);
    }
    n.el.className = 'dmgnum' + (kill ? ' kill' : '') + (e === me ? ' me' : '');
    n.el.textContent = kill ? `${Math.round(amount)} ✖` : Math.round(amount);
    n.pos.set(e.pos.x, e.pos.y + e.height + 0.3, e.pos.z);
    n.t = 0; n.life = 0.9; n.dx = (Math.random() - 0.5) * 30;
  }
  // dano contínuo (fogo/choque) soma num número só a cada 0,4 s
  const pending = new Map();
  health.on('damage', (e, amount) => {
    if (e === me) {
      if (settings.hurtFlash && options.ui.hurt) hurtT = Math.min(1, hurtT + amount / 25 + 0.25);
      return;
    }
    if (settings.enemyBars && options.ui.bars) {
      let s = shown.get(e);
      if (!s) { s = { b: barEl(), t: 0 }; shown.set(e, s); s.b.el.classList.toggle('boss', e.kind === 'werewolf'); s.b.name.textContent = e.name; }
      s.t = 0;
    }
    const p = pending.get(e) || { sum: 0, t: 0 };
    p.sum += amount;
    pending.set(e, p);
  });
  health.on('death', (e) => {
    const p = pending.get(e);
    number(e, p ? p.sum : 0, true);
    pending.delete(e);
  });

  let hurtT = 0, denyT = 0;
  const v = new THREE.Vector3(), eye = new THREE.Vector3();
  function project(pos, dy) {
    v.set(pos.x, pos.y + dy, pos.z).project(camera);
    if (v.z > 1 || v.z < -1) return null;
    return [(v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight];
  }

  function update(dt) {
    const on = settings.visible;
    vitals.style.display = on ? 'block' : 'none';
    // jogador
    const hpK = me.hp / me.maxHp, esK = me.essence / me.maxEssence;
    HP.fill.style.width = `${hpK * 100}%`; HP.lag.style.width = `${hpK * 100}%`;
    ES.fill.style.width = `${esK * 100}%`; ES.lag.style.width = `${esK * 100}%`;
    HP.val.textContent = settings.showValues ? `${Math.ceil(me.hp)} / ${Math.round(me.maxHp)}` : '';
    ES.val.textContent = settings.showValues ? `${Math.floor(me.essence)} / ${Math.round(me.maxEssence)}` : '';
    const pf = me.alive ? poiseOf(me) : null, broken = pf != null && pf < 0;
    paintPoise(RS.el, RS.fill, pf); RS.lag.style.width = `${Math.max(0, pf || 0) * 100}%`;
    if (broken && !wasBroken) say('Resistência quebrada!');
    wasBroken = broken;
    HP.el.classList.toggle('low', hpK < 0.5 && hpK >= 0.25);
    HP.el.classList.toggle('crit', hpK < 0.25);
    lvl.textContent = health.settings.godMode ? 'invencível' : '';
    if (denyT > 0) { denyT -= dt; if (denyT <= 0) { ES.el.classList.remove('deny'); HP.el.classList.remove('deny'); } }
    // dano
    hurtT = Math.max(0, hurtT - dt * 1.6);
    hurt.style.opacity = String(on ? hurtT : 0);
    // morte
    death.style.display = on && !me.alive ? 'grid' : 'none';
    if (!me.alive) deathT.textContent = `voltando em ${Math.max(0, health.settings.playerRespawn - me.deadT).toFixed(1)} s`;

    // números de dano (acumulados)
    for (const [e, p] of pending) {
      p.t += dt;
      if (p.t > 0.35) { number(e, p.sum, false); pending.delete(e); }
    }
    for (const n of nums) {
      if (n.t >= n.life) { n.el.style.display = 'none'; continue; }
      n.t += dt;
      const s = project(n.pos, 0);
      if (!s || !on) { n.el.style.display = 'none'; continue; }
      const k = n.t / n.life;
      n.el.style.display = 'block';
      n.el.style.left = `${s[0] + n.dx * k}px`;
      n.el.style.top = `${s[1] - 40 * k}px`;
      n.el.style.opacity = String(1 - k * k);
    }
    // barras dos inimigos
    for (const [e, s] of shown) {
      s.t += dt;
      if (!health.entities.includes(e)) s.t = 1e9; // saiu do jogo: a barra some na hora
      const gone = s.t > settings.barTime || !e.alive || !settings.enemyBars || !options.ui.bars || !on || !e.active();
      if (gone && (s.t > settings.barTime || !e.alive || !settings.enemyBars || !options.ui.bars)) { s.b.used = false; s.b.el.style.display = 'none'; shown.delete(e); continue; }
      const p = !gone && camera.position.distanceTo(e.pos) < settings.barDistance && sight.sees(e, camera.position, eye.set(e.pos.x, e.pos.y + (e.height || 1.8), e.pos.z)) ? project(e.pos, e.height + 0.35) : null;
      if (!p) { s.b.el.style.display = 'none'; continue; }
      const k = e.hp / e.maxHp;
      s.b.el.style.display = 'block';
      s.b.el.style.left = `${p[0]}px`; s.b.el.style.top = `${p[1]}px`;
      s.b.el.style.opacity = String(Math.min(1, (settings.barTime - s.t) / 0.6));
      s.b.fill.style.width = `${k * 100}%`; s.b.lag.style.width = `${k * 100}%`;
      paintPoise(s.b.rs, s.b.rsFill, poiseOf(e));
    }
  }

  function say(text) {
    hint.textContent = text;
    hint.classList.add('on');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hint.classList.remove('on'), 1800);
  }

  return {
    settings, update, say,
    // poder recusado. reason (cost.js): essence | full | life | cooldown
    noEssence(reason = 'essence') {
      if (reason === 'cooldown') return;
      shakeEl(ES.el); denyT = 0.4;
      if (reason === 'full' || reason === 'life') shakeEl(HP.el);
      say(HINTS[reason] || HINTS.essence);
    },
  };
}
