// ---------------------------------------------------------------------------
// Barra montada pelo jogador: qual poder (e qual evolução) fica em cada tecla. Tela: src/ui/power-bag.js (tecla I).
// Guardado neste navegador, uma barra por elemento. No online não muda nada: o servidor recebe o id do poder
// e confere se ele está liberado, em qualquer tecla.
//
//   const L = createLoadout({ powers, settings })
//   L.get(el, n)        poder da tecla n agora (ou null)        L.slotOf(p)       tecla em que o poder está (ou 0)
//   L.place(el, n, v)   v = id do poder ou '*técnica' (sempre a evolução mais forte liberada); já está na barra: troca de lugar
//   L.swap(el, a, b)    L.clear(el, n)    L.reset(el)    L.families(el)  técnicas da tela
//
// O que cada tecla guarda: nada = padrão do jogo · '' = vazia · 'id' = esse poder · '*técnica' = a evolução mais forte liberada
// ---------------------------------------------------------------------------
export const LOADOUT_DEFAULTS = { enabled: true, slots: 6 };
const KEY = 'mmorpg.loadout';
export const familyOf = (p) => p.family || p.id;

export function createLoadout({ powers, settings = { ...LOADOUT_DEFAULTS }, storage = () => globalThis.localStorage }) {
  const world = powers.ctx.world;
  let data = {};
  try { const d = JSON.parse(storage().getItem(KEY)); if (d && typeof d === 'object' && !Array.isArray(d)) data = d; } catch { /* sem barra salva */ }
  const save = () => { try { storage().setItem(KEY, JSON.stringify(data)); } catch { /* sem espaço */ } };
  const free = (p) => !world.canUse || world.canUse(p);
  const usable = (p) => !p.hidden && free(p);
  const tier = (p) => p.tier || 1;
  const strongest = (fam, max = Infinity) => {
    let b = null;
    for (const p of powers.list) if (!p.hidden && familyOf(p) === fam && tier(p) <= max && (!b || tier(p) > tier(b)) && free(p)) b = p;
    return b;
  };
  const entry = (el, n) => data[el]?.[n];

  // teclas do elemento: as que já têm poder no jogo e pelo menos settings.slots (até 9)
  function count(el) {
    let n = Math.max(1, Math.min(9, Math.round(settings.slots) || 1));
    for (const p of powers.list) if (!p.hidden && p.element === el) n = Math.max(n, p.slot);
    return Math.min(9, n);
  }
  // o que o jogador pôs na tecla: poder, null = vazia, undefined = padrão do jogo
  function chosen(el, n) {
    if (!settings.enabled) return undefined;
    const v = entry(el, n);
    if (v === undefined) return undefined;
    if (!v) return null;
    if (v[0] === '*') return strongest(v.slice(1));
    const p = powers.list.find((x) => x.id === v);
    if (!p) return undefined; // o poder não existe mais (apagado no editor)
    return usable(p) ? p : strongest(familyOf(p), tier(p)); // bloqueou de novo: a evolução anterior
  }
  world.slotChoice = chosen;
  const get = (el, n) => { const p = powers.slotPower(el, n); return p && usable(p) ? p : null; };
  const slotOf = (p, el = powers.settings.element) => { for (let n = 1, c = count(el); n <= c; n++) if (get(el, n) === p) return n; return 0; };
  const isAuto = (el, n) => { const v = entry(el, n); return v === undefined || v[0] === '*'; };

  // o que a tecla tem, em forma de guardar
  const raw = (el, n) => { const v = entry(el, n); if (v !== undefined) return v; const p = powers.slotPower(el, n); return p ? '*' + familyOf(p) : ''; };
  const set = (el, n, v) => { (data[el] ||= {})[n] = v; };
  const valid = (el, n) => settings.enabled && Number.isInteger(n) && n >= 1 && n <= count(el);

  function swap(el, a, b) {
    if (!valid(el, a) || !valid(el, b) || a === b) return false;
    const x = raw(el, a), y = raw(el, b);
    set(el, a, y); set(el, b, x); save();
    return true;
  }
  function place(el, n, v) {
    if (!valid(el, n) || !v) return false;
    const p = v[0] === '*' ? strongest(v.slice(1)) : powers.list.find((x) => x.id === v);
    if (!p || !usable(p)) return false; // só o que já foi liberado
    const from = slotOf(p, el);
    if (from && from !== n) set(el, from, raw(el, n)); // já estava na barra: troca de lugar com o que estava aqui
    set(el, n, v); save();
    return true;
  }
  function clear(el, n) { if (!valid(el, n)) return false; set(el, n, ''); save(); return true; }
  function reset(el) { delete data[el]; save(); }

  // elementos com algum poder liberado
  const elements = () => powers.elements.filter((el) => powers.list.some((p) => p.element === el && usable(p)));
  // técnicas de um elemento: [{ id, slot, tiers: [poderes, do nível 1 ao 3] }]; só as que têm algo liberado, e quantas faltam
  function families(el) {
    const m = new Map();
    for (const p of powers.list) if (!p.hidden && p.element === el) { const f = familyOf(p); if (!m.has(f)) m.set(f, { id: f, slot: p.slot, tiers: [] }); m.get(f).tiers.push(p); }
    const all = [...m.values()].sort((a, b) => a.slot - b.slot);
    for (const f of all) f.tiers.sort((a, b) => tier(a) - tier(b));
    const open = all.filter((f) => f.tiers.some(usable));
    return { open, locked: all.length - open.length };
  }
  return { settings, get, slotOf, isAuto, place, swap, clear, reset, count, families, elements, usable, get custom() { return data; } };
}
