import { ANIMAL_NAMES } from '../animals.js';
import { BOSS_TYPES } from '../bosses/index.js';
import { KHEIGAR } from '../bosses/kheigar.js';
import { BANDIT_TYPES } from '../bandits/defaults.js';
import { WEREWOLF_ENABLED } from '../werewolf-switch.js';
import { TARGET_GROUPS, KIND_GROUP } from './core.js';

// ---------------------------------------------------------------------------
// Lista de TODOS os tipos de criatura que um objetivo "derrotar" pode pedir, cada um com seu id
// (o mesmo life.typeId do health.js). Montada na hora, a partir do que existe no jogo:
//   animais (animals.js) · NPCs (aba NPCs) · Lobisomem (se ligado) · bandidos (src/bandits/) · bosses (BOSS_TYPES) · catálogo (aba Criaturas)
// Boss ou criatura nova entra sozinha na lista, sem mexer aqui.
//
//   listTargets({ npcs, creatures }) → [{ group: 'Animais', items: [{ id, name }] }, ...]
//   targetName(id, lista) → nome para mostrar
//   legacyTarget(objetivo, lista) → id para objetivo do formato antigo (kind + name)
// ---------------------------------------------------------------------------
export function listTargets({ npcs = null, creatures = null, bandits = null } = {}) {
  const cat = creatures?.defs ? [...creatures.defs.values()] : [];
  const groups = [
    { group: 'Grupos', items: Object.entries(TARGET_GROUPS).map(([id, name]) => ({ id, name: name[0].toUpperCase() + name.slice(1) })) },
    { group: 'Bosses', items: [
      ...BOSS_TYPES.map((b) => ({ id: 'boss:' + b.id, name: b.name })),
      { id: 'boss:' + KHEIGAR.id, name: KHEIGAR.name },
      ...cat.filter((d) => d.boss?.enabled).map((d) => ({ id: 'creature:' + d.id, name: d.name, note: 'catálogo' })),
    ] },
    { group: 'Criaturas do catálogo', items: cat.filter((d) => !d.boss?.enabled).map((d) => ({ id: 'creature:' + d.id, name: d.name })) },
    { group: 'Bandidos', items: Object.entries(bandits || BANDIT_TYPES).map(([id, t]) => ({ id: 'bandit:' + id, name: t.name, ...(t.boss ? { note: 'mini chefe' } : {}) })) },
    { group: 'Monstros', items: WEREWOLF_ENABLED ? [{ id: 'werewolf', name: 'Lobisomem' }] : [] },
    { group: 'Animais', items: Object.entries(ANIMAL_NAMES).map(([k, name]) => ({ id: 'animal:' + k, name })) },
    { group: 'Aldeões (NPCs)', items: (npcs?.defs || []).map((n) => ({ id: 'npc:' + n.id, name: n.name })) },
  ];
  return groups.filter((g) => g.items.length);
}

const flat = (groups) => groups.flatMap((g) => g.items);
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

export function targetName(id, groups) {
  return flat(groups).find((t) => t.id === id)?.name || TARGET_GROUPS[id] || id;
}

// formato antigo → id: com nome, procura o tipo com esse nome (de preferência do mesmo kind); sem nome, o grupo do kind
export function legacyTarget(o, groups) {
  const all = flat(groups);
  if (o.name) {
    const pre = (KIND_GROUP[o.kind] || '').replace('*', '');
    const hit = all.filter((t) => !t.id.endsWith('*') && t.id !== 'any' && same(t.name, o.name));
    const best = hit.find((t) => pre && t.id.startsWith(pre)) || hit[0];
    if (best) return best.id;
  }
  return KIND_GROUP[o.kind] || 'any';
}
