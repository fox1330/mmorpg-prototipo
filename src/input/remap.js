// ---------------------------------------------------------------------------
// Troca de teclas do jogador (menu → Controles). Trabalha embaixo de tudo: a tecla física vira a tecla que o jogo
// espera, então vale para qualquer módulo (os que usam keybinds.js e os que leem o teclado direto).
// Trocar é sempre uma TROCA entre duas teclas (quem estava na nova vai para a antiga): nunca sobra ação sem tecla
// nem duas ações na mesma.
//   swapKey('KeyV', 'KeyT')     o que era da V passa para a T (e o que era da T vai para a V)
//   physicalOf('KeyV') → 'KeyT' · logicalOf('KeyT') → 'KeyV'
//   remap.paused = () => bool   editor e menu usam as teclas de verdade
// ---------------------------------------------------------------------------
const STORE = 'mmorpg.keys';
const map = new Map(); // física → a que o jogo recebe (só as trocadas)
try { for (const [a, b] of Object.entries(JSON.parse(globalThis.localStorage?.getItem(STORE) || '{}'))) if (typeof b === 'string') map.set(a, b); } catch { /* sem storage */ }
if (new Set(map.values()).size !== map.size || [...map.values()].some((v) => !map.has(v))) map.clear(); // salvo estragado

export const remap = { paused: () => false, mouse: null };
export const logicalOf = (code) => map.get(code) || code;
export function physicalOf(code) { for (const [p, l] of map) if (l === code) return p; return code; }
export const remapped = () => map.size > 0;

const subs = new Set();
export function onRemap(fn) { subs.add(fn); return () => subs.delete(fn); }
function save() {
  for (const [p, l] of [...map]) if (p === l) map.delete(p);
  try { localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(map))); } catch { /* sem storage */ }
  for (const f of subs) f();
}
export function swapKey(logical, physical) {
  const old = physicalOf(logical), other = logicalOf(physical);
  if (old === physical) return null;
  map.set(physical, logical); map.set(old, other); save();
  return { key: old, logical: other }; // quem saiu do lugar, e para onde foi
}
export function resetKeys() { map.clear(); save(); }

const typing = (t) => !!t?.closest?.('input, select, textarea, [contenteditable="true"]');
// manda a tecla trocada para o jogo; devolve false se alguém pediu para o navegador não agir
export function sendKey(type, code, e = {}, target = globalThis) {
  return target.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true, repeat: !!e.repeat, shiftKey: !!e.shiftKey, ctrlKey: !!e.ctrlKey, altKey: !!e.altKey, metaKey: !!e.metaKey }));
}
if (typeof document !== 'undefined' && globalThis.addEventListener) for (const type of ['keydown', 'keyup']) {
  addEventListener(type, (e) => {
    if (!e.isTrusted || !map.size) return;
    const to = map.get(e.code);
    if (!to || remap.paused() || (type === 'keydown' && typing(e.target))) return;
    e.stopImmediatePropagation();
    if (to.startsWith('Mouse')) { if (!e.repeat) remap.mouse?.(to, type === 'keydown'); e.preventDefault(); return; }
    if (!sendKey(type, to, e, e.target?.dispatchEvent ? e.target : window) || /^(Tab|Space|Alt|F1$)/.test(e.code)) e.preventDefault();
  }, true);
}
