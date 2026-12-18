import { keyName } from '../input/keybinds.js';

// ---------------------------------------------------------------------------
// Teclas dentro de textos: "{light} bate" → "Botão esquerdo bate", com a tecla que estiver valendo
// (se a pessoa trocar a tecla, o texto acompanha). Usado nas falas das cutscenes e no cartão de lições.
//   setKeybinds(keybinds)            uma vez, ao iniciar
//   keyText('{dodge}')               texto puro
//   keyParts('{dodge} + {move}')     [{ key: 'C' }, ' + ', { key: 'W A S D' }]
// Atalhos: os nomes abaixo, ou o id completo da tecla ({combat.light}, {ui.guide})
// Palavras (não são teclas): setTextVars({ name: () => 'Ana' }) faz "{name}" virar o texto, sem caixinha de tecla
//   (o jogo usa {name} nome do personagem, {element} elemento, {poder1} {poder2} {poder3} nome dos poderes: main.js)
// ---------------------------------------------------------------------------
let binds = null;
export const setKeybinds = (k) => { binds = k; };
const VARS = {};
export const setTextVars = (o) => { Object.assign(VARS, o); };
const varText = (token) => { try { const v = VARS[token]?.(); return v == null || v === '' ? null : String(v); } catch { return null; } };
export const KEY_TOKENS = {
  light: 'combat.light', heavy: 'combat.heavy', dodge: 'combat.dodge', lock: 'combat.lock', parry: 'combat.parry', grab: 'combat.grab',
  weapon: 'combat.weapon', launch: 'combat.launch', guide: 'ui.guide', powerup: 'powers.powerup',
};
const FIXED = { move: 'W A S D', run: 'Shift', jump: 'Espaço', talk: 'E', power1: '1', power2: '2', power3: '3' };
export function keyLabel(token) {
  if (FIXED[token]) return FIXED[token];
  const codes = binds?.keysOf?.(KEY_TOKENS[token] || token);
  return codes?.length ? keyName(codes[0]) : null;
}
const RE = /\{([\w.-]+)\}/g;
export function keyParts(text) {
  const out = [];
  let i = 0;
  for (const m of String(text).matchAll(RE)) {
    const word = VARS[m[1]] ? varText(m[1]) : null;
    if (word != null) {
      if (m.index > i) out.push(text.slice(i, m.index));
      out.push(word); i = m.index + m[0].length;
      continue;
    }
    const key = keyLabel(m[1]);
    if (!key) continue;
    if (m.index > i) out.push(text.slice(i, m.index));
    out.push({ key }); i = m.index + m[0].length;
  }
  if (i < text.length) out.push(text.slice(i));
  return out;
}
export const keyText = (text) => (String(text).includes('{') ? keyParts(text).map((p) => p.key || p).join('') : text);
