import { keybinds } from './keybinds.js';
import { options } from '../settings/options.js';

// ---------------------------------------------------------------------------
// Controles de toque (celular / tablet).
//   - joystick à esquerda (aparece onde o dedo encosta). Empurrar até o fim = correr
//   - arrastar no resto da tela gira a câmera; pinça (dois dedos) aproxima / afasta
//   - botões à direita; os quadrados da barra de poderes viram botões (tocar = usar,
//     segurar o Z = Power Up)
// Cada botão "aperta" a mesma tecla / botão do mouse do teclado (keybinds.js): o jogo não
// precisa saber que é toque, e uma tecla trocada no keybinds vale também aqui.
//
//   isTouchDevice()  → true no celular (?touch=1 força ligado, ?touch=0 desligado)
//   const touch = createTouchControls({ keyboard, tpc, canvas, player, settings })
//   touch.update()   a cada quadro (mostra / esconde botões: voando, com espada...)
//   touch.addButton({ id, icon, label, key | action, hold, show, badge, place })  botão novo
//   hooks: { learnable() → nós para aprender (número no botão da árvore), talking() → conversando com NPC,
//            canInteract() → tem algo perto para interagir (NPC...): só então aparece o botão Interagir,
//          openMenu() → abre o menu }
//   place.px / place.py: posição com a tela em pé (qualquer botão)
// ---------------------------------------------------------------------------
export function isTouchDevice() {
  const q = new URLSearchParams(location.search).get('touch');
  if (q === '1') return true;
  if (q === '0') return false;
  return !!(globalThis.matchMedia?.('(pointer: coarse)').matches && navigator.maxTouchPoints > 0);
}

const MENU_ICON = '<svg viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" style="display:block"><path d="M5 7h14M5 12h14M5 17h14"/></svg>';

export const TOUCH_DEFAULTS = {
  enabled: true,
  size: 1,          // tamanho dos botões
  opacity: 0.6,
  camSpeed: 1,      // giro da câmera ao arrastar
  invertY: false,
  runAt: 0.8,       // joystick a partir daqui (0..1) corre
  deadzone: 0.12,
  joyRadius: 60,    // px que o dedo anda até o fim do joystick
};

// aperta / solta uma tecla ou botão do mouse como se fosse o teclado / mouse
export function virtualKey(code, down) {
  if (!code) return;
  if (code.startsWith('Mouse')) { keybinds.virtual(code, down); return; }
  dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true, cancelable: true }));
}

// segura o dedo no elemento (se o navegador recusar, segue sem)
function capture(el, id) { try { el.setPointerCapture(id); } catch { /* id que o navegador não conhece */ } }

export function createTouchControls({ keyboard, tpc, canvas, player = null, settings = { ...TOUCH_DEFAULTS }, hooks = {} }) {
  // ajustes de quem hospeda (painel dev) com a preferência do jogador por cima (menu → Controles)
  const H = settings, U = options.touch;
  const S = {
    get enabled() { return H.enabled; }, get deadzone() { return H.deadzone; }, get joyRadius() { return H.joyRadius; },
    get size() { return H.size * U.size; }, get opacity() { return U.opacity ?? H.opacity; }, get camSpeed() { return U.camSpeed ?? H.camSpeed; },
    get invertY() { return U.invertY ?? H.invertY; }, get runAt() { return U.runAt ?? H.runAt; },
  };
  const buzz = () => { if (U.vibrate) try { navigator.vibrate?.(8); } catch { /* sem vibração */ } };
  document.body.classList.add('touch');
  const css = document.createElement('style');
  css.textContent = `
    body.touch, body.touch canvas { touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; overscroll-behavior: none; }
    body.touch #keyhint { display: none !important; }
    #touchui { position: fixed; inset: 0; z-index: 7; pointer-events: none; font-family: system-ui, sans-serif; --s: 1; --o: .6; }
    #touchui.off { display: none; }
    #touchui .joyzone { position: absolute; left: 0; bottom: 0; width: 42%; height: 62%; pointer-events: auto; }
    #touchui .joy { position: absolute; width: calc(120px * var(--s)); height: calc(120px * var(--s)); margin: calc(-60px * var(--s)) 0 0 calc(-60px * var(--s));
      border-radius: 50%; border: 2px solid rgba(255,255,255,.35); background: rgba(10,14,12,.25); opacity: var(--o); left: calc(110px * var(--s)); top: calc(100% - 110px * var(--s)); }
    #touchui .joy b { position: absolute; left: 50%; top: 50%; width: 46%; height: 46%; margin: -23% 0 0 -23%; border-radius: 50%; background: rgba(255,255,255,.55); box-shadow: 0 2px 8px rgba(0,0,0,.4); }
    #touchui .joy.run { border-color: #ffd36a; }
    #touchui .joy.run b { background: #ffd36a; }
    #touchui .btn { position: absolute; pointer-events: auto; display: grid; place-items: center; border-radius: 50%; opacity: var(--o);
      width: calc(var(--w) * var(--s)); height: calc(var(--w) * var(--s)); right: calc(var(--x) * var(--s)); bottom: calc(var(--y) * var(--s));
      background: rgba(14,18,16,.5); border: 2px solid rgba(255,255,255,.4); color: #fff; box-shadow: 0 2px 8px rgba(0,0,0,.35); text-align: center; line-height: 1; }
    #touchui .btn.top { bottom: auto; top: calc(var(--y) * var(--s)); }
    #touchui .btn i { font-style: normal; font-size: calc(var(--w) * var(--s) * .4); }
    #touchui .btn small { position: absolute; bottom: -14px; left: 50%; transform: translateX(-50%); font-size: 9px; white-space: nowrap; text-shadow: 0 1px 2px #000; opacity: .9; }
    #touchui .btn.on { background: rgba(255,210,90,.55); border-color: #ffe7a0; transform: scale(.93); }
    #touchui .btn.hide { display: none; }
    #touchui .btn .bd { position: absolute; top: -5px; right: -5px; min-width: 17px; height: 17px; padding: 0 4px; box-sizing: border-box; border-radius: 9px;
      background: #e8452f; border: 1px solid #fff; font: 800 10px/15px system-ui, sans-serif; text-align: center; display: none; }
    #touchui .btn .bd.on { display: block; }
    body.touch #powerbar { pointer-events: auto; bottom: 10px; z-index: 9; }
    body.touch #powerbar .slot { touch-action: none; }
    body.touch #powerel { pointer-events: auto; z-index: 9; }
    /* deitado: o joystick descansa mais para a direita (a lista de quests fica no canto esquerdo) */
    @media (orientation: landscape) { #touchui .joy { left: calc(270px * var(--s)); } }
    @media (orientation: portrait) {
      #touchui .btn.pp { right: calc(var(--px) * var(--s)); bottom: calc(var(--py) * var(--s)); }
      #touchui .btn.top { right: calc(var(--px, var(--x)) * var(--s)); top: calc(var(--py, var(--y)) * var(--s)); }
      body.touch #powerbar { bottom: calc(260px * var(--ts, 1)); }
      body.touch #powerel { bottom: calc(340px * var(--ts, 1)) !important; }
    }
  `;
  document.head.appendChild(css);
  const root = document.createElement('div');
  root.id = 'touchui';
  document.body.appendChild(root);

  // ---------- joystick ----------
  const zone = document.createElement('div');
  zone.className = 'joyzone';
  const joy = document.createElement('div');
  joy.className = 'joy';
  joy.innerHTML = '<b></b>';
  zone.appendChild(joy);
  root.appendChild(zone);
  const knob = joy.querySelector('b');
  let joyId = null, ox = 0, oy = 0;
  const stick = { forward: 0, right: 0, run: false };
  keyboard.virtual = stick;
  function joyMove(x, y) {
    const R = S.joyRadius * S.size;
    let dx = (x - ox) / R, dy = (y - oy) / R;
    const m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    const mag = Math.min(1, m);
    knob.style.transform = `translate(${dx * R}px, ${dy * R}px)`;
    const on = mag > S.deadzone;
    stick.right = on ? dx : 0;
    stick.forward = on ? -dy : 0;
    stick.run = mag >= S.runAt;
    joy.classList.toggle('run', stick.run);
  }
  function joyEnd() {
    joyId = null;
    stick.forward = stick.right = 0; stick.run = false;
    knob.style.transform = '';
    joy.classList.remove('run');
    joy.style.left = joy.style.top = ''; // volta para o lugar de descanso
  }
  zone.addEventListener('pointerdown', (e) => {
    if (joyId !== null) return;
    e.preventDefault();
    joyId = e.pointerId;
    capture(zone, e.pointerId);
    ox = e.clientX; oy = e.clientY;
    // o joystick fica dentro da zona (que não começa no topo da tela): posição relativa a ela
    const zr = zone.getBoundingClientRect();
    joy.style.left = (ox - zr.left) + 'px'; joy.style.top = (oy - zr.top) + 'px';
    joyMove(ox, oy);
  });
  zone.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) joyMove(e.clientX, e.clientY); });
  for (const t of ['pointerup', 'pointercancel']) zone.addEventListener(t, (e) => { if (e.pointerId === joyId) joyEnd(); });

  // ---------- câmera: arrastar / pinça na tela ----------
  const cam = new Map(); // pointerId -> {x, y}
  let pinch = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (!S.enabled) return;
    e.preventDefault(); // sem isso o navegador também solta mousedown (= ataque)
    cam.set(e.pointerId, { x: e.clientX, y: e.clientY });
    capture(canvas, e.pointerId);
    pinch = 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = cam.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (cam.size >= 2) {
      const [a, b] = [...cam.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) tpc.zoom?.((pinch - d) * 0.03);
      pinch = d;
      return;
    }
    tpc.rotate?.(dx * 1.6 * S.camSpeed, dy * 1.6 * S.camSpeed * (S.invertY ? -1 : 1));
  });
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => { cam.delete(e.pointerId); pinch = 0; });

  // ---------- botões ----------
  const buttons = [];
  function addButton({ id, icon, label = '', key = null, action = null, hold = true, toggle = false, show = null, badge = null, place, onPress = null }) {
    const el = document.createElement('div');
    el.className = 'btn' + (place.top ? ' top' : place.px != null ? ' pp' : '');
    el.style.setProperty('--w', (place.w || 56) + 'px');
    el.style.setProperty('--x', place.x + 'px');
    el.style.setProperty('--y', place.y + 'px');
    if (place.px != null) { el.style.setProperty('--px', place.px + 'px'); el.style.setProperty('--py', place.py + 'px'); }
    el.innerHTML = `<i>${icon}</i>${label ? `<small>${label}</small>` : ''}${badge ? '<b class="bd"></b>' : ''}`;
    const code = () => key || keybinds.keysOf(action)[0];
    let pid = null;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (pid !== null) return;
      pid = e.pointerId;
      capture(el, e.pointerId); buzz();
      el.classList.add('on');
      if (onPress) onPress();
      else { virtualKey(code(), true); if (!hold) virtualKey(code(), false); }
    });
    const up = (e) => {
      if (e.pointerId !== pid) return;
      try { el.releasePointerCapture(pid); } catch { /* já solto */ }
      pid = null;
      el.classList.remove('on');
      if (!onPress && hold) virtualKey(code(), false);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    root.appendChild(el);
    // botão que some com o dedo em cima (ex.: pulo → queda no ar): solta a tecla, senão ela fica presa
    const release = () => { if (pid !== null) up({ pointerId: pid }); };
    const b = { id, el, show, badge, bd: el.querySelector('.bd'), release };
    buttons.push(b);
    return b;
  }

  const flying = () => !!player?.flying;
  // grupo de ação (canto de baixo, direita)
  addButton({ id: 'light', icon: '👊', label: 'Ataque', action: 'combat.light', place: { x: 22, y: 26, w: 78 } });
  addButton({ id: 'heavy', icon: '💥', label: 'Pesado (segurar)', action: 'combat.heavy', hold: true, place: { x: 116, y: 18, w: 58 } });
  // agarrar: com alguém agarrado, segurar o pesado carrega o arremesso e soltar lança
  addButton({ id: 'grab', icon: '✋', label: 'Agarrar', action: 'combat.grab', hold: false, place: { x: 190, y: 40, w: 50 } });
  addButton({ id: 'parry', icon: '🛡', label: 'Aparar', action: 'combat.parry', hold: true, place: { x: 190, y: 100, w: 50 } });
  addButton({ id: 'launch', icon: '⤴', label: 'Lançar (segurar)', action: 'combat.launch', hold: true, show: () => !flying(), place: { x: 206, y: 162, w: 48 } });
  // no ar (sem voar, com a queda rápida aprendida): o pulo vira queda rápida (Ctrl / C no teclado)
  const falling = () => !!player && !player.grounded && !flying() && (player.heightAboveGround || 0) > 1.2 && player.canSkill?.('fastFall') !== false;
  addButton({ id: 'jump', icon: '⤒', label: 'Pular', key: 'Space', hold: true, show: () => !falling(), place: { x: 30, y: 122, w: 60 } });
  addButton({ id: 'fall', icon: '☄', label: 'Queda rápida (segurar)', key: 'ControlLeft', hold: true, show: falling, place: { x: 30, y: 122, w: 60 } });
  addButton({ id: 'down', icon: '⤓', label: 'Descer', key: 'KeyC', show: flying, place: { x: 112, y: 100, w: 52 } });
  addButton({ id: 'dodge', icon: '↯', label: 'Esquiva', action: 'combat.dodge', show: () => !flying(), place: { x: 112, y: 100, w: 52 } });
  const talking = () => !!hooks.talking?.();
  addButton({ id: 'lock', icon: '◎', label: 'Alvo', action: 'combat.lock', hold: false, show: () => !talking(), place: { x: 104, y: 178, w: 44 } });
  // conversando: sair da conversa (Esc no teclado)
  addButton({ id: 'bye', icon: '✕', label: 'Sair da conversa', key: 'Escape', hold: false, show: talking, place: { x: 104, y: 178, w: 44 } });
  addButton({ id: 'next', icon: '⇄', label: 'Trocar', action: 'combat.next', hold: false, show: () => !!tpc.lock, place: { x: 160, y: 150, w: 40 } });
  addButton({ id: 'fly', icon: '🕊', label: 'Voar', key: 'KeyF', hold: false, place: { x: 36, y: 206, w: 44 } });
  // linha de cima (direita, embaixo do painel dev)
  // (tela em pé: vira coluna na direita, para não cobrir a vida)
  const col = (i) => ({ top: true, x: 14 + i * 54, y: 58, w: 42, px: 12, py: 64 + i * 62 });
  addButton({ id: 'weapon', icon: '🗡', label: 'Arma', action: 'combat.weapon', hold: false, place: col(0) });
  // menu (src/ui/menu/): configurações, atributos, mapa, bolsa, tela cheia...
  addButton({ id: 'menu', icon: MENU_ICON, label: 'Menu', place: col(1), onPress() { hooks.openMenu?.(); } });
  // árvore de habilidades (K): o número vermelho = quantas dá para aprender agora
  addButton({ id: 'tree', icon: '🌳', label: 'Árvore', action: 'ui.powers', hold: false, badge: () => hooks.learnable?.() || 0, place: col(2) });
  addButton({ id: 'pwbag', icon: '🎴', label: 'Poderes', action: 'ui.bagPowers', hold: false, place: col(3) });

  // interagir (E): só aparece com algo perto para interagir (NPC) ou no meio de uma conversa (próxima fala)
  addButton({ id: 'use', icon: '💬', label: 'Interagir', key: 'KeyE', hold: false, show: () => talking() || !!hooks.canInteract?.(), place: { x: 262, y: 30, w: 62, px: 70, py: 400 } });

  // barra de poderes: cada quadrado vira botão (a tecla é a que está escrita nele)
  function hookPowerbar() {
    const bar = document.getElementById('powerbar');
    if (bar && !bar._touch) {
      bar._touch = true;
      const pressed = new Map();
      bar.addEventListener('pointerdown', (e) => {
        const slot = e.target.closest('.slot');
        if (!slot) return;
        e.preventDefault();
        // quadrado do Power Up: a tecla dele (keybinds); os outros: o número da tecla
        const n = slot.querySelector('.key')?.textContent.trim();
        const code = slot.classList.contains('pu') ? keybinds.keysOf('powers.powerup')[0] : /^\d$/.test(n || '') ? 'Digit' + n : null;
        if (!code) return;
        capture(bar, e.pointerId);
        pressed.set(e.pointerId, code); buzz();
        virtualKey(code, true);
      });
      const up = (e) => { const c = pressed.get(e.pointerId); if (c) { pressed.delete(e.pointerId); virtualKey(c, false); } };
      bar.addEventListener('pointerup', up);
      bar.addEventListener('pointercancel', up);
    }
    // nome do elemento: tocar = trocar (Q)
    const el = document.getElementById('powerel');
    if (el && !el._touch) {
      el._touch = true;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); virtualKey('KeyQ', true); virtualKey('KeyQ', false); });
    }
  }

  function update() {
    root.classList.toggle('off', !S.enabled);
    root.style.setProperty('--s', S.size);
    document.body.style.setProperty('--ts', S.size);
    root.style.setProperty('--o', S.opacity);
    if (!S.enabled) { if (joyId !== null) joyEnd(); return; }
    hookPowerbar();
    for (const b of buttons) {
      if (b.show) { const hide = !b.show(); if (hide && !b.el.classList.contains('hide')) b.release(); b.el.classList.toggle('hide', hide); }
      if (b.bd) { const n = b.badge(); const t = n > 0 ? String(n) : ''; if (b.bd.textContent !== t) { b.bd.textContent = t; b.bd.classList.toggle('on', n > 0); } }
    }
  }

  return { settings: H, update, addButton, stick, root };
}
