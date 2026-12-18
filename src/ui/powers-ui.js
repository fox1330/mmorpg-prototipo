import { canUsePower, unlockInfo, questReached, otherElement } from '../unlocks.js';
import { elementInfo } from '../powers/elements.js';

// ---------------------------------------------------------------------------
// Tela de poderes (tecla K) e aviso de poder novo.
//   const ui = createPowersUI({ powers, getProgress, getQuests, getQuestDefs, settings, keybinds, toast })
//   ui.update()  confere se algum poder acabou de ser liberado (aviso + brilho) e redesenha a tela
// ---------------------------------------------------------------------------
export function createPowersUI({ powers, getProgress, getQuests, getQuestDefs, settings, keybinds = null, toast = null }) {
  const css = document.createElement('style');
  css.textContent = `
    #pwscr { position: fixed; inset: 0; z-index: 30; display: none; place-items: center; background: rgba(6,8,6,.55); font-family: system-ui, sans-serif; }
    #pwscr.on { display: grid; }
    #pwscr .box { width: min(560px, 94vw); max-height: 88vh; overflow: auto; background: rgba(22,20,26,.96); border: 1px solid rgba(255,200,140,.35); border-radius: 14px; padding: 16px 18px; color: #eef3ea; box-shadow: 0 10px 40px rgba(0,0,0,.5); }
    #pwscr h2 { margin: 0 0 2px; font: 800 18px Georgia, serif; color: #ffe2a0; }
    #pwscr .sub { font-size: 12px; opacity: .75; margin-bottom: 10px; }
    #pwscr h3 { margin: 12px 0 4px; font: 800 13px system-ui; letter-spacing: .04em; text-transform: uppercase; opacity: .85; }
    #pwscr .p { display: grid; grid-template-columns: 40px 1fr auto; gap: 10px; align-items: center; padding: 7px 6px; border-radius: 9px; }
    #pwscr .p + .p { border-top: 1px solid rgba(255,255,255,.06); }
    #pwscr .p .ic { font-size: 24px; text-align: center; }
    #pwscr .p .nm { font-weight: 700; font-size: 14px; }
    #pwscr .p .ds { font-size: 11px; opacity: .72; }
    #pwscr .p .st { font: 700 11px system-ui; padding: 3px 8px; border-radius: 8px; white-space: nowrap; }
    #pwscr .p.ok .st { background: rgba(120,220,120,.18); color: #b8f0b0; }
    #pwscr .p.lock { opacity: .62; }
    #pwscr .p.lock .ic { filter: grayscale(1); }
    #pwscr .p.lock .st { background: rgba(255,255,255,.08); color: #e6d8c0; }
    #pwscr .close { margin-top: 12px; width: 100%; padding: 9px; border-radius: 9px; border: 1px solid rgba(255,255,255,.2); background: rgba(255,255,255,.06); color: #eef3ea; font: 700 13px system-ui; cursor: pointer; }
    #pwnew { position: fixed; left: 50%; top: 30%; transform: translate(-50%, -50%) scale(.9); z-index: 9; pointer-events: none; text-align: center; opacity: 0; transition: opacity .4s, transform .4s;
      font: 800 28px Georgia, serif; color: #ffe7a8; text-shadow: 0 0 18px rgba(255,180,60,.8), 0 2px 4px #000; }
    #pwnew small { display: block; font: 600 14px system-ui, sans-serif; color: #f3ead8; margin-top: 6px; text-shadow: 0 1px 3px #000; }
    #pwnew .big { font-size: 54px; display: block; }
    #pwnew.on { opacity: 1; transform: translate(-50%, -50%) scale(1); }
  `;
  document.head.appendChild(css);

  const scr = document.createElement('div');
  scr.id = 'pwscr';
  scr.innerHTML = `<div class="box"><h2>Poderes</h2><div class="sub">Novos poderes do seu elemento chegam com o level e com as lições do Mestre Baltar.</div><div class="list"></div><button class="close">Fechar (K)</button></div>`;
  document.body.appendChild(scr);
  const list = scr.querySelector('.list');
  scr.querySelector('.close').onclick = () => toggle(false);
  scr.addEventListener('click', (e) => { if (e.target === scr) toggle(false); });

  const banner = document.createElement('div');
  banner.id = 'pwnew';
  document.body.appendChild(banner);
  let bannerT = 0;
  const queue = [];
  function showNew(p) {
    banner.innerHTML = '';
    const big = document.createElement('span'); big.className = 'big'; big.textContent = p.icon || '✦';
    const s = document.createElement('small'); s.textContent = `${p.name} · ${elementInfo(p.element).name} · tecla ${p.slot} (K: lista)`;
    banner.append(big, 'Novo poder!', s);
    banner.classList.add('on');
    bannerT = 3.6;
  }

  let open = false, lastKey = '';
  function toggle(on = !open) {
    open = !!on;
    scr.classList.toggle('on', open);
    if (open && document.pointerLockElement) document.exitPointerLock?.();
    lastKey = '';
  }
  if (keybinds) {
    keybinds.define('ui.powers', { keys: ['KeyK'], label: 'Lista de poderes', group: 'Interface' });
    keybinds.on('ui.powers', (e) => { if (!e?.repeat) toggle(); });
  }
  addEventListener('keydown', (e) => { if (open && e.code === 'Escape') toggle(false); });

  const questTitle = (id) => getQuestDefs().find((d) => d.id === id)?.title || id;
  function reqText(p) {
    const u = unlockInfo(p, settings), pr = getProgress(), q = getQuests();
    const parts = [];
    if ((pr?.level || 1) < u.level) parts.push(`Nv ${u.level}`);
    if (u.quest && !questReached(q, u.quest, u.step, getQuestDefs())) parts.push(`quest "${questTitle(u.quest)}"`);
    return parts.length ? '🔒 ' + parts.join(' + ') : 'Liberado';
  }

  function redraw() {
    list.innerHTML = '';
    const byEl = new Map();
    for (const p of powers.list) {
      if (otherElement(p, getProgress(), settings)) continue; // personagem de um elemento só: os outros nem aparecem
      if (!byEl.has(p.element)) byEl.set(p.element, []);
      byEl.get(p.element).push(p);
    }
    for (const [el, ps] of byEl) {
      const E = elementInfo(el);
      const h = document.createElement('h3'); h.textContent = `${E.icon} ${E.name}`; list.appendChild(h);
      for (const p of [...ps].sort((a, b) => a.slot - b.slot)) {
        const ok = canUsePower(p, getProgress(), getQuests(), settings, getQuestDefs());
        const u = unlockInfo(p, settings);
        const row = document.createElement('div');
        row.className = 'p ' + (ok ? 'ok' : 'lock');
        row.innerHTML = '<div class="ic"></div><div><div class="nm"></div><div class="ds"></div></div><div class="st"></div>';
        row.querySelector('.ic').textContent = p.icon || '✦';
        row.querySelector('.nm').textContent = `${p.name}  ·  tecla ${p.slot}`;
        row.querySelector('.ds').textContent = ok ? `Custo ${Math.round(p.settings.cost || 0)} de essência · recarga ${(+p.settings.cooldown || 0).toFixed(1)} s` : u.hint || '';
        row.querySelector('.st').textContent = reqText(p);
        list.appendChild(row);
      }
    }
  }

  let known = null; // ids liberados na última olhada (null = ainda não olhou: não avisa o que já tinha)
  let settle = 2; // segundos iniciais sem aviso (save e poderes do editor ainda carregando)
  function update(dt = 0.016) {
    const pr = getProgress(), q = getQuests();
    const now = powers.list.filter((p) => canUsePower(p, pr, q, settings, getQuestDefs()));
    const ids = new Set(now.map((p) => p.id));
    if (settle > 0) settle -= dt;
    if (known && settle <= 0) {
      for (const p of now) if (!known.has(p.id)) queue.push(p);
    }
    known = ids;
    if (bannerT > 0 && (bannerT -= dt) <= 0) banner.classList.remove('on');
    if (bannerT <= 0 && queue.length) {
      const p = queue.shift();
      showNew(p);
      powers.settings.element = p.element; // já troca para o elemento novo
    }
    if (!open) return;
    const key = [...ids].join(',') + '|' + (pr?.level || 1) + '|' + powers.list.length + '|' + Object.keys(q?.done || {}).join(',') + '|' + (pr?.element || '');
    if (key === lastKey) return;
    lastKey = key;
    redraw();
  }
  return { update, toggle, get open() { return open; } };
}
