// ---------------------------------------------------------------------------
// Menu do jogo: pausa + configurações (gráficos, áudio, controles, câmera, interface).
// Abre com Esc (ou a tecla O), pelo botão Menu no celular e pelo botão da tela inicial.
//   menu.open('graphics')   menu.close()   menu.isOpen
//   menu.attach({ busy, me, stats, touch, fov, leave, relock })   chamado pelo main.js quando o jogo está montado
//     busy(): tem outra tela aberta (Esc é dela) · me(): { name, level, element, xp 0..1 } · stats(): { fps, w, h }
// Abas em tabs.js, peças em widgets.js, visual em style.js. O que cada um escolhe fica em src/settings/.
// ---------------------------------------------------------------------------
import './style.js';
import { h, confirmButton } from './widgets.js';
import { icon } from './art.js';
import { TABS } from './tabs.js';
import { options, onOption } from '../../settings/options.js';
import { quality } from '../../settings/quality.js';
import { onRemap, remap, sendKey } from '../../input/remap.js';
import { keybinds } from '../../input/keybinds.js';
import { isTouchDevice } from '../../input/touch.js';
import { createCutsceneAudio } from '../../cutscene/sound.js';

const root = h('div'); root.id = 'menu'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Menu');
root.innerHTML = `<div class="scrim"></div><div class="sheet"><nav class="rail" aria-label="Seções do menu"></nav><div class="main"><div class="top"><h2></h2>
  <button class="ib" data-a="peek" aria-label="Segure para ver o jogo" title="Segure para ver o jogo">${icon('eye')}</button><button class="ib" data-a="close" aria-label="Fechar o menu" title="Fechar (Esc)">${icon('close')}</button></div>
  <div class="body" tabindex="-1"></div><div class="toast" role="status"></div></div></div>`;
document.body.append(root);
const $ = (s) => root.querySelector(s), rail = $('.rail'), body = $('.body'), toastEl = $('.toast');

let game = null, open = false, tab = null, items = [], timer = 0, capturing = null, last = 'graphics';
const touch = isTouchDevice(), scroll = {}; // onde cada aba parou
const fx = createCutsceneAudio({ channel: 'ui' });
const TEST = { powers: createCutsceneAudio({ channel: 'powers' }), scenes: createCutsceneAudio({ channel: 'scenes' }) };
const sound = (name, channel) => (TEST[channel] || fx).play('synth:' + name, { dur: 1 });
let toastT = 0;
function say(t) { toastEl.textContent = t; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 2600); }

const ctx = {
  get game() { return game; }, touch, say, sound,
  close: (relock) => close(relock),
  send(code) { sendKey('keydown', code); sendKey('keyup', code); },
  capture(fn) { capturing?.(null); capturing = (code) => { capturing = null; fn(code); }; },
  fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().then(() => { if (touch) screen.orientation?.lock?.('landscape').catch(() => {}); }).catch(() => say('O navegador não deixou usar a tela cheia'));
  },
};
const tabs = () => TABS.filter((t) => game || !t.gameOnly);

function drawRail() {
  rail.innerHTML = `<h1>${game ? 'Menu' : 'Configurações'}</h1>`;
  for (const t of tabs()) { const b = h('button', '', icon(t.icon) + `<span>${t.label}</span>`); b.dataset.t = t.id; b.onclick = () => { if (tab !== t) { sound('tick'); show(t.id); } }; rail.append(b); }
  const go = h('button', 'go', icon(game ? 'play' : 'close') + `<span>${game ? 'Continuar' : 'Voltar'}</span>`); go.onclick = () => close(true); rail.append(go);
}
function show(id) {
  capturing?.(null);
  if (tab) scroll[tab.id] = body.scrollTop;
  const t = tabs().find((x) => x.id === id) || tabs()[0];
  tab = t; last = t.id;
  for (const b of rail.querySelectorAll('[data-t]')) { const on = b.dataset.t === t.id; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  $('h2').textContent = t.title;
  items = t.build(ctx);
  body.replaceChildren(...items.map((i) => i.el || i));
  if (t.reset) { const f = h('div', 'btns'); f.style.marginTop = '30px'; f.append(confirmButton('Restaurar padrão', 'reset', 'Toque de novo para restaurar', () => { t.reset(); say('Padrão restaurado'); })); body.append(f); }
  body.scrollTop = scroll[t.id] || 0;
}
const refresh = () => { if (open) for (const i of items) i.refresh?.(); };
quality.on(refresh); onRemap(refresh);

function openMenu(id = game ? 'home' : last) {
  if (open) { show(id); return; }
  open = true; root.classList.toggle('nogame', !game); root.classList.add('on');
  drawRail(); show(id); sound('open');
  if (document.pointerLockElement) document.exitPointerLock();
  timer = setInterval(() => { for (const i of items) i.tick?.(); }, 500);
  body.focus({ preventScroll: true });
}
function close(relock = false) {
  if (!open) return;
  capturing?.(null); if (tab) scroll[tab.id] = body.scrollTop;
  open = false; root.classList.remove('on', 'peek'); clearInterval(timer); body.replaceChildren(); items = []; tab = null;
  document.activeElement?.blur?.(); sound('shut');
  if (relock && game && !touch) game.relock();
}

// ---------- teclado ----------
const typing = (t) => !!t?.closest?.('input:not([type=range]), textarea, select, [contenteditable="true"]');
addEventListener('keydown', (e) => {
  if (open) {
    if (!e.isTrusted) return;
    e.stopImmediatePropagation(); // com o menu aberto nenhuma tecla chega no jogo
    if (capturing) { e.preventDefault(); if (!e.repeat) capturing(e.code === 'Escape' ? null : e.code); return; }
    if (e.code === 'Escape') { e.preventDefault(); close(); }
    return;
  }
  // sem o mouse travado o Esc chega aqui; se outra tela está aberta, ele é dela
  if (e.code === 'Escape' && e.isTrusted && !e.repeat && game && options.ui.escMenu && !typing(e.target) && !game.busy()) { e.stopImmediatePropagation(); openMenu(); }
}, true);
addEventListener('mousedown', (e) => { if (capturing) { e.preventDefault(); e.stopImmediatePropagation(); const f = capturing; setTimeout(() => f('Mouse' + e.button)); swallow = performance.now(); } }, true);
let swallow = -1e9; // o clique que escolheu um botão do mouse não aperta mais nada
for (const t of ['click', 'contextmenu', 'auxclick']) addEventListener(t, (e) => { if (performance.now() - swallow < 600) { e.preventDefault(); e.stopImmediatePropagation(); swallow = -1e9; } }, true);
root.addEventListener('contextmenu', (e) => e.preventDefault());

$('.scrim').onclick = () => close(true);
$('[data-a=close]').onclick = () => close(true);
const peek = $('[data-a=peek]');
peek.onpointerdown = (e) => { try { peek.setPointerCapture(e.pointerId); } catch { /* sem captura */ } root.classList.add('peek'); };
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) peek.addEventListener(t, () => root.classList.remove('peek'));

// ---------- preferências que são só visual ----------
function applyUi() {
  const u = options.ui, b = document.body;
  b.style.setProperty('--hud', u.scale); b.classList.toggle('no-quests', !u.quests); b.classList.toggle('no-hints', !u.hints);
}
applyUi(); onOption((g) => { if (g === 'ui') applyUi(); refresh(); });

export const menu = {
  open: openMenu, close, get isOpen() { return open; },
  attach(g) {
    game = g; if (open) { drawRail(); show(last); }
    remap.paused = () => open || !!g.editing?.();
    keybinds.define('ui.menu', { keys: ['KeyO'], label: 'Menu e configurações', group: 'Interface', hint: 'Esc também abre' });
    keybinds.on('ui.menu', (e) => { if (!e?.repeat && !g.busy()) openMenu(); });
    // mouse travado: o navegador usa o Esc para soltar o mouse e a tecla não chega na página. Soltou sem o jogo pedir = Esc
    const release = document.exitPointerLock?.bind(document); let asked = -1e9;
    if (release) document.exitPointerLock = () => { asked = performance.now(); return release(); };
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement || performance.now() - asked < 600) return;
      setTimeout(() => { if (options.ui.escMenu && document.hasFocus() && !document.hidden && !document.pointerLockElement && !open && !g.busy()) openMenu(); }, 60); // Alt+Tab também solta: aí não abre
    });
  },
};
