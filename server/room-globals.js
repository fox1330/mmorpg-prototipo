import { wind } from '../src/wind.js';
import { WEAPONS } from '../src/combat/weapons.js';

// ---------------------------------------------------------------------------
// Alguns módulos do jogo são objetos únicos (vento, tabela de armas), mas cada sala
// precisa do seu. Cada sala guarda uma cópia própria; antes de rodar a sala,
// useRoomGlobals(cópia) troca o conteúdo desses objetos pelo da sala
// (só troca referências: barato).
//
//   const g = createRoomGlobals()   // na criação da sala (cópia limpa dos valores padrão)
//   useRoomGlobals(g)               // antes de qualquer coisa da sala (passo, configurações, foto)
// Outro objeto único que precisar ser por sala: acrescente em GLOBALS.
// ---------------------------------------------------------------------------

// cópia funda de dados (objetos simples, listas e vetores do three); funções ficam as mesmas
function clone(v) {
  if (v && typeof v.clone === 'function') return v.clone();
  if (Array.isArray(v)) return v.map(clone);
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    const o = {};
    for (const k of Object.keys(v)) o[k] = clone(v[k]);
    return o;
  }
  return v;
}

// cada objeto único: quais chaves trocar (lidas na carga, antes de alguém mudar)
const GLOBALS = [
  { target: wind, keys: Object.keys(wind).filter((k) => typeof wind[k] !== 'function') },
  { target: WEAPONS, keys: Object.keys(WEAPONS) },
].map((g) => ({ ...g, defaults: Object.fromEntries(g.keys.map((k) => [k, clone(g.target[k])])) }));

export function createRoomGlobals() {
  return GLOBALS.map((g) => Object.fromEntries(g.keys.map((k) => [k, clone(g.defaults[k])])));
}

let active = null;
export function useRoomGlobals(st) {
  if (active === st) return;
  GLOBALS.forEach((g, i) => {
    if (active) for (const k of g.keys) active[i][k] = g.target[k]; // guarda o que a sala anterior mudou
    for (const k of g.keys) g.target[k] = st[i][k];
  });
  active = st;
}
