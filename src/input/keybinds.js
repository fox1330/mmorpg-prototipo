// ---------------------------------------------------------------------------
// Registro central de teclas: cada módulo declara aqui suas ações com nome, teclas e grupo.
// O guia de teclas do jogo é montado a partir desta lista, então tudo que é registrado
// aparece no guia automaticamente. Trocar uma tecla = mudar só aqui (ou em runtime com rebind).
//
//   keybinds.define('combat.light', { keys: ['Mouse0'], label: 'Ataque leve', group: 'Combate' })
//   keybinds.on('combat.light', (e) => ...)        // apertou
//   keybinds.onUp('combat.heavy', (e) => ...)      // soltou
//   keybinds.isDown('combat.block')                // segurando?
//   keybinds.doc('Movimento', 'Andar', ['KeyW', 'KeyA', 'KeyS', 'KeyD'])  // só documenta (o módulo lê sozinho)
//
// Códigos: os de KeyboardEvent.code (KeyW, Space, ShiftLeft, Tab, Digit1...) e Mouse0/1/2
// (esquerdo, meio, direito). Ações de mouse só disparam com cliques no canvas do jogo.
// ---------------------------------------------------------------------------
import { logicalOf, physicalOf, remap, sendKey } from './remap.js';

const NAMES = {
  Mouse0: 'Botão esquerdo', Mouse1: 'Botão do meio', Mouse2: 'Botão direito', Wheel: 'Rodinha', MouseMove: 'Mover o mouse',
  Space: 'Espaço', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl',
  AltLeft: 'Alt', AltRight: 'Alt', Tab: 'Tab', Escape: 'Esc', Enter: 'Enter', Backquote: "'",
  Minus: '-', Equal: '=', BracketLeft: '´', BracketRight: '[', Semicolon: 'Ç', Quote: '~', Backslash: ']', Comma: ',', Period: '.', Slash: ';', IntlRo: '/', IntlBackslash: '\\', CapsLock: 'Caps', Backspace: 'Backspace', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
};
// nome da tecla que o jogador aperta (troca de teclas do menu incluída: remap.js)
export function keyName(code) { return rawKeyName(physicalOf(code)); }
export function rawKeyName(code) {
  if (NAMES[code]) return NAMES[code];
  let m = /^Key([A-Z])$/.exec(code); if (m) return m[1];
  m = /^(Digit|Numpad)(\d)$/.exec(code); if (m) return m[2];
  m = /^F(\d+)$/.exec(code); if (m) return code;
  return code;
}

function isTyping(e) {
  const t = e.target;
  return t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement || t?.isContentEditable;
}

export function createKeybinds() {
  const actions = new Map();   // id -> { id, keys, label, group, order }
  const docs = [];             // só documentação: { group, label, keys, order }
  const press = new Map(), release = new Map();
  const down = new Set();
  let order = 0;
  let canvas = null;
  let enabled = true;

  function define(id, { keys, label, group = 'Outros', hint = '', hidden = false }) { // hidden: não aparece no guia
    actions.set(id, { id, keys: [...keys], label, group, hint, hidden, order: order++ });
  }
  function doc(group, label, keys, hint = '') { docs.push({ group, label, keys: [...keys], hint, order: order++ }); }
  function on(id, fn) { (press.get(id) || press.set(id, []).get(id)).push(fn); }
  function onUp(id, fn) { (release.get(id) || release.set(id, []).get(id)).push(fn); }
  function rebind(id, keys) { const a = actions.get(id); if (a) a.keys = [...keys]; }
  function isDown(id) { const a = actions.get(id); return !!a && a.keys.some((k) => down.has(k)); }
  function keysOf(id) { return actions.get(id)?.keys || []; }

  // dispara as ações ligadas ao código; devolve true se alguma usou a tecla
  function fire(code, e, map) {
    let used = false;
    for (const a of actions.values()) {
      if (!a.keys.includes(code)) continue;
      const fns = map.get(a.id);
      if (!fns) continue;
      used = true;
      for (const f of fns) f(e);
    }
    return used;
  }

  addEventListener('keydown', (e) => {
    if (isTyping(e)) return;
    if (!enabled) return;
    const fresh = !down.has(e.code);
    down.add(e.code);
    if (e.repeat || !fresh) return;
    if (fire(e.code, e, press) && (e.code === 'Tab' || e.code.startsWith('Alt') || e.code === 'F1')) e.preventDefault();
  });
  addEventListener('keyup', (e) => {
    down.delete(e.code);
    if (enabled) fire(e.code, e, release);
  });
  addEventListener('blur', () => down.clear());

  // mouse: só no canvas (clicar no painel ou no HUD não ataca)
  function attach(dom) {
    canvas = dom;
    dom.addEventListener('mousedown', (e) => {
      const code = logicalOf('Mouse' + e.button);
      if (!code.startsWith('Mouse')) sendKey('keydown', code); // botão trocado por uma tecla
      else { down.add(code); if (enabled) fire(code, e, press); }
      if (e.button === 1) e.preventDefault(); // botão do meio não abre a rolagem automática
    });
    addEventListener('mouseup', (e) => {
      const code = logicalOf('Mouse' + e.button);
      if (!code.startsWith('Mouse')) { sendKey('keyup', code); return; }
      if (!down.has(code)) return;
      down.delete(code);
      if (enabled) fire(code, e, release);
    });
    dom.addEventListener('contextmenu', (e) => e.preventDefault()); // botão direito é ataque
  }

  // aperta / solta sem teclado nem mouse (controles de toque): mesmo efeito da tecla de verdade
  function virtual(code, isDown) {
    if (isDown) { if (down.has(code)) return; down.add(code); if (enabled) fire(code, null, press); }
    else { if (!down.has(code)) return; down.delete(code); if (enabled) fire(code, null, release); }
  }

  remap.mouse = virtual; // tecla trocada por um botão do mouse

  // lista agrupada para o guia (na ordem em que foram declaradas)
  function list() {
    const all = [...docs, ...actions.values()].filter((a) => !a.hidden).sort((a, b) => a.order - b.order);
    const groups = new Map();
    for (const a of all) (groups.get(a.group) || groups.set(a.group, []).get(a.group)).push(a);
    return groups;
  }

  return {
    define, doc, on, onUp, rebind, isDown, keysOf, list, attach, virtual,
    get canvas() { return canvas; },
    set enabled(v) { enabled = v; if (!v) down.clear(); },
    get enabled() { return enabled; },
  };
}

// instância compartilhada pelo jogo
export const keybinds = createKeybinds();
