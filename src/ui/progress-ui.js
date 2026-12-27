import { SPEND_ATTRS as ATTRS, xpToNext, effects } from '../progress.js';
import { ECONOMY, formatMoney } from '../economy/index.js';

// ---------------------------------------------------------------------------
// Barra de level (embaixo da essência) e tela de atributos.
//   const ui = createProgressUI({ getState, settings, actions, keybinds })
//     actions.spend(id)  coloca 1 ponto no atributo
//   ui.update()   redesenha a barra (barato: só muda se o estado mudar)
//   ui.toggle() / ui.open / ui.levelUp(n)  (efeito de subir de level)
// ---------------------------------------------------------------------------
export function createProgressUI({ getState, settings, actions, keybinds = null, getCombat = null }) {
  const css = document.createElement('style');
  css.textContent = `
    #lvbar { position: fixed; left: 18px; top: 72px; z-index: 6; width: 234px; margin-top: 6px; pointer-events: auto; font-family: system-ui, sans-serif; color: #eef3ea; cursor: pointer; }
    #lvbar .row { display: flex; align-items: center; gap: 7px; }
    #lvbar .lv { font: 800 12px system-ui, sans-serif; color: #ffd36a; text-shadow: 0 1px 3px #000; min-width: 40px; }
    #lvbar .money { margin-top: 3px; font-size: 12px; font-weight: 700; color: #ffe08a; text-shadow: 0 1px 2px #000; }
    #lvbar .xp { position: relative; flex: 1; height: 7px; border-radius: 5px; background: rgba(8,12,10,.55); box-shadow: inset 0 0 0 1px rgba(255,255,255,.1); overflow: hidden; }
    #lvbar .xp b { position: absolute; inset: 0 auto 0 0; background: linear-gradient(180deg, #ffe7a0, #e0a83a); transition: width .25s; }
    #lvbar .pts { font: 700 10px system-ui, sans-serif; color: #10140f; background: #ffd36a; border-radius: 8px; padding: 1px 6px; display: none; animation: ptsPulse 1s infinite alternate; }
    @keyframes ptsPulse { to { filter: brightness(1.25); } }
    #lvbar .txt { font: 600 9px system-ui, sans-serif; opacity: .7; margin: 2px 0 0 47px; text-shadow: 0 1px 2px #000; }
    #lvbar.up .lv { animation: lvUp .9s; }
    @keyframes lvUp { 0% { transform: scale(1); } 30% { transform: scale(1.6); color: #fff; } 100% { transform: scale(1); } }

    #attrs { position: fixed; inset: 0; z-index: 30; display: none; place-items: center; background: rgba(6,8,6,.55); font-family: system-ui, sans-serif; }
    #attrs.on { display: grid; }
    #attrs .box { width: min(440px, 92vw); max-height: 90vh; overflow: auto; background: rgba(22,26,20,.96); border: 1px solid rgba(255,220,140,.35); border-radius: 14px; padding: 16px 18px; color: #eef3ea; box-shadow: 0 10px 40px rgba(0,0,0,.5); }
    #attrs h2 { margin: 0 0 2px; font: 800 18px Georgia, serif; color: #ffe2a0; display: flex; justify-content: space-between; align-items: baseline; }
    #attrs h2 small { font: 600 12px system-ui, sans-serif; color: #cfd8c8; }
    #attrs .sub { font-size: 12px; opacity: .8; margin-bottom: 12px; }
    #attrs .sub b { color: #ffd36a; }
    #attrs .a { display: grid; grid-template-columns: 28px 1fr auto 34px 40px; gap: 8px; align-items: center; padding: 8px 4px; border-top: 1px solid rgba(255,255,255,.07); }
    #attrs .a .ic { font-size: 18px; text-align: center; }
    #attrs .a .nm { font-weight: 700; font-size: 14px; }
    #attrs .a .ds { font-size: 11px; opacity: .7; }
    #attrs .a .ef { font-size: 11px; color: #a8e4a0; }
    #attrs .a .v { font: 800 16px system-ui, sans-serif; min-width: 30px; text-align: right; }
    #attrs .a button { width: 34px; height: 34px; border-radius: 9px; border: 1px solid rgba(255,220,140,.5); background: rgba(255,210,90,.18); color: #ffe2a0; font: 800 18px system-ui; cursor: pointer; }
    #attrs .a button.b5 { width: 40px; font-size: 13px; }
    #attrs .a button:disabled { opacity: .25; cursor: default; }
    #attrs .close { margin-top: 12px; width: 100%; padding: 9px; border-radius: 9px; border: 1px solid rgba(255,255,255,.2); background: rgba(255,255,255,.06); color: #eef3ea; font: 700 13px system-ui; cursor: pointer; }
  `;
  document.head.appendChild(css);

  // ---------- barra ----------
  const bar = document.createElement('div');
  bar.id = 'lvbar';
  bar.title = 'Atributos (P)';
  bar.innerHTML = '<div class="row"><span class="lv"></span><div class="xp"><b></b></div><span class="pts"></span></div><div class="txt"></div><div class="money"></div>';
  // dentro do bloco de vida/essência (hud.js), logo abaixo da essência
  const vitals = document.getElementById('vitals');
  if (vitals) { bar.style.position = 'static'; vitals.insertBefore(bar, vitals.querySelector('.hint')); }
  else document.body.appendChild(bar);
  const lvEl = bar.querySelector('.lv'), xpEl = bar.querySelector('.xp b'), ptsEl = bar.querySelector('.pts'), txtEl = bar.querySelector('.txt'), moneyEl = bar.querySelector('.money');
  bar.addEventListener('click', () => toggle());

  // ---------- tela ----------
  const scr = document.createElement('div');
  scr.id = 'attrs';
  scr.innerHTML = `<div class="box"><h2>Atributos <small></small></h2><div class="sub"></div><div class="list"></div><button class="close">Fechar (P)</button></div>`;
  document.body.appendChild(scr);
  const head = scr.querySelector('h2 small'), sub = scr.querySelector('.sub'), list = scr.querySelector('.list');
  scr.querySelector('.close').onclick = () => toggle(false);
  scr.addEventListener('click', (e) => { if (e.target === scr) toggle(false); });
  const rows = new Map();
  for (const a of ATTRS) {
    const el = document.createElement('div');
    el.className = 'a';
    el.innerHTML = `<div class="ic">${a.icon}</div><div><div class="nm">${a.name}</div><div class="ds">${a.desc}</div><div class="ef"></div></div><div class="v"></div><button class="b1" title="Colocar 1 ponto">+</button><button class="b5" title="Colocar 5 pontos">+5</button>`;
    el.querySelector('.b1').onclick = () => actions.spend(a.id);
    // +5: gasta até 5 pontos (ou o que restar)
    el.querySelector('.b5').onclick = () => { const n = Math.min(5, getState()?.points || 0); for (let i = 0; i < n; i++) actions.spend(a.id); };
    list.appendChild(el);
    rows.set(a.id, { v: el.querySelector('.v'), ef: el.querySelector('.ef'), btn: el.querySelector('.b1'), btn5: el.querySelector('.b5') });
  }
  const pct = (x) => `${x >= 0 ? '+' : ''}${Math.round(x * 1000) / 10}%`;
  const C = () => getCombat?.(), pts = (id) => getState()?.attrs?.[id] || 0;
  function effectText(id, e) {
    switch (id) {
      case 'str': return `socos ${pct(e.punch - 1)}` + (C()?.poise ? `, quebra resistência ${pct(pts('str') * C().poisePerStr)}` : '');
      case 'ess': return `essência máxima +${Math.round(e.essence)}`;
      case 'res': return `dano sofrido ${pct(-e.resist)}` + (C()?.poise ? `, barra ${Math.round(C().poiseBase + pts('res') * C().poisePerRes)}, atordoado ${pct(-Math.min(C().stunResMax, pts('res') * C().stunPerRes))}` : '');
      case 'tech': return `poderes: força ${pct(e.power - 1)}, tamanho ${pct(e.size - 1)}`;
      case 'spd': return `corrida ${pct(e.run - 1)}`;
      case 'agi': return `super pulo ${pct(e.jump - 1)}`;
      default: return '';
    }
  }

  let open = false, lastKey = '';
  function toggle(on = !open) {
    open = !!on;
    scr.classList.toggle('on', open);
    if (open && document.pointerLockElement) document.exitPointerLock?.();
    lastKey = '';
    update();
  }
  if (keybinds) {
    keybinds.define('ui.attrs', { keys: ['KeyP'], label: 'Atributos / level', group: 'Interface' });
    keybinds.on('ui.attrs', (e) => { if (!e?.repeat) toggle(); });
  }
  addEventListener('keydown', (e) => { if (open && e.code === 'Escape') toggle(false); });

  let prevLevel = null;
  function update() {
    const st = getState();
    bar.style.display = settings.enabled ? '' : 'none';
    if (!st) return;
    const max = st.level >= settings.maxLevel;
    const need = xpToNext(st.level, settings);
    const key = `${st.level}|${st.xp}|${st.points}|${Object.values(st.attrs).join(',')}|${open}|${settings.maxLevel}|${need}|${st.money}|${ECONOMY.showHud}|${ECONOMY.enabled}|${ECONOMY.symbol}`;
    if (key === lastKey) return;
    lastKey = key;
    if (prevLevel !== null && st.level > prevLevel) levelUp();
    prevLevel = st.level;
    lvEl.textContent = `Nv ${st.level}`; bar.title = `Atributos (P) · ${max ? 'level máximo' : `${st.xp} / ${need} xp`}`;
    const l2 = vitals?.querySelector('.lv2'); if (l2) l2.textContent = `Lv. ${st.level}`;
    xpEl.style.width = `${max ? 100 : Math.min(100, (st.xp / need) * 100)}%`;
    txtEl.textContent = max ? 'level máximo' : `${st.xp} / ${need} xp`;
    moneyEl.style.display = ECONOMY.enabled && ECONOMY.showHud ? '' : 'none';
    moneyEl.textContent = formatMoney(st.money);
    ptsEl.style.display = st.points > 0 ? 'inline-block' : 'none';
    ptsEl.textContent = `+${st.points}`;
    if (!open) return;
    head.textContent = `Nv ${st.level}${max ? ' (máx.)' : ''}`;
    sub.innerHTML = st.points > 0 ? `Pontos para distribuir: <b>${st.points}</b> (cada level dá ${settings.pointsPerLevel})` : `Sem pontos agora. Cada level dá ${settings.pointsPerLevel}.`;
    const e = effects(st, settings);
    for (const a of ATTRS) {
      const r = rows.get(a.id);
      r.v.textContent = st.attrs[a.id] || 0;
      r.ef.textContent = effectText(a.id, e);
      r.btn.disabled = st.points <= 0;
      r.btn5.disabled = st.points < 5;
    }
  }
  function levelUp() { bar.classList.remove('up'); void bar.offsetWidth; bar.classList.add('up'); }

  return { update, toggle, levelUp, get open() { return open; }, bar };
}
