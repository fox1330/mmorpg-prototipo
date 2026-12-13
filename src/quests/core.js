// ---------------------------------------------------------------------------
// Quests: a parte de lógica pura (sem tela). O mesmo código roda no navegador (solo) e no
// servidor (multiplayer), igual ao progress.js.
//
// Definição de uma quest (assets/quests/quests.json ou painel dev):
//   { id, title, giver: 'Marta',              aldeão que dá e recebe a quest (nome do aldeão)
//     turnIn: 'Marta' (opcional),             outro aldeão para entregar
//     level: 1, requires: ['outra-quest'],    requisitos
//     repeatable: false,
//     offer: 'texto ao oferecer', progress: 'texto enquanto não terminou', done: 'texto ao entregar',
//     objectives: [ ... ], rewards: { xp, points, heal, essence } }
//
// Objetivos (todos ao mesmo tempo, em qualquer ordem):
//   { type: 'kill',    kind: 'animal'|'npc'|'werewolf'|'creature'|'boss', name: 'Ovelha' (opcional), count: 3 }
//   { type: 'talk',    npc: 'Seu Joaquim' }
//   { type: 'goto',    x, z, r: 6, label: 'Portão do vilarejo' }
//   { type: 'collect', item: 'Erva', spots: [{ x, z }, ...], count (opcional = todos), r: 1.6 }
//
// Estado de um jogador:  { active: { id: { c: [contagens], got: [[pontos pegos]] } }, done: { id: vezes } }
//   newQuestState() · offers(defs, st, giver, level) · accept(st, def) · abandon(st, id)
//   onKill(st, defs, life) · onTalk(st, defs, nome) · onPos(st, defs, pos)   → true se mudou algo
//   isComplete(st, def) · turnIn(st, def) → recompensas · packQuests / unpackQuests
// ---------------------------------------------------------------------------

export const QUEST_DEFAULTS = {
  enabled: true,
  killRange: 40,      // m: a morte conta para quem estiver perto (como o XP das criaturas)
  giveRange: 4,       // m: distância do aldeão para aceitar/entregar (servidor confere)
  xpMul: 1,           // multiplica o XP de todas as recompensas
  tracker: true,      // lista de quests no canto da tela
  markers: true,      // ! e ? sobre os aldeões, itens para coletar, destino no mapa
};

const OBJ_TYPES = ['kill', 'talk', 'goto', 'collect'];
const num = (v, d) => (Number.isFinite(+v) ? +v : d);
const str = (v, d = '') => (v == null ? d : String(v));

function normObjective(o) {
  const type = OBJ_TYPES.includes(o?.type) ? o.type : 'kill';
  if (type === 'kill') return { type, kind: str(o.kind, 'animal'), name: str(o.name), count: Math.max(1, num(o.count, 1) | 0), label: str(o.label) };
  if (type === 'talk') return { type, npc: str(o.npc, 'Seu Joaquim'), count: 1, label: str(o.label) };
  if (type === 'goto') return { type, x: num(o.x, 0), z: num(o.z, 0), r: Math.max(0.5, num(o.r, 6)), count: 1, label: str(o.label, 'Lugar marcado') };
  const spots = (Array.isArray(o.spots) ? o.spots : []).map((s) => ({ x: num(s.x, 0), z: num(s.z, 0) }));
  return { type, item: str(o.item, 'Item'), spots, r: Math.max(0.5, num(o.r, 1.6)),
    count: Math.max(1, Math.min(spots.length || 1, num(o.count, spots.length) | 0)), label: str(o.label) };
}

export function normalizeQuest(q, i = 0) {
  const r = q?.rewards || {};
  return {
    id: str(q?.id, 'quest-' + i).replace(/[^\w-]/g, '_') || 'quest-' + i,
    title: str(q?.title, 'Quest'),
    giver: str(q?.giver, 'Seu Joaquim'),
    turnIn: str(q?.turnIn) || str(q?.giver, 'Seu Joaquim'),
    level: Math.max(1, num(q?.level, 1) | 0),
    requires: Array.isArray(q?.requires) ? q.requires.map(String) : [],
    repeatable: !!q?.repeatable,
    enabled: q?.enabled !== false,
    offer: str(q?.offer, 'Preciso da sua ajuda.'),
    progress: str(q?.progress, 'Ainda não terminou? Estou esperando.'),
    done: str(q?.done, 'Muito obrigado!'),
    objectives: (Array.isArray(q?.objectives) && q.objectives.length ? q.objectives : [{ type: 'talk', npc: str(q?.giver, 'Seu Joaquim') }]).map(normObjective),
    rewards: { xp: Math.max(0, num(r.xp, 0)), points: Math.max(0, num(r.points, 0) | 0), heal: !!r.heal, essence: !!r.essence },
  };
}

export function normalizeQuests(data) {
  const list = Array.isArray(data) ? data : Array.isArray(data?.quests) ? data.quests : [];
  const out = list.map(normalizeQuest);
  const seen = new Set();
  return out.filter((q) => (seen.has(q.id) ? false : (seen.add(q.id), true)));
}

// texto curto do objetivo (painel e lista na tela)
export function objectiveText(o, have = 0) {
  const n = `${Math.min(have, o.count)}/${o.count}`;
  if (o.label && o.type !== 'goto') return `${o.label} ${n}`;
  if (o.type === 'kill') return `Derrotar ${o.name || KIND_NAMES[o.kind] || o.kind} ${n}`;
  if (o.type === 'talk') return `Falar com ${o.npc}`;
  if (o.type === 'goto') return `Ir até: ${o.label}`;
  return `Coletar ${o.item} ${n}`;
}
const KIND_NAMES = { animal: 'animais', npc: 'aldeões', werewolf: 'Lobisomem', creature: 'criaturas', boss: 'boss' };

export function rewardText(r, xpMul = 1) {
  const out = [];
  if (r.xp > 0) out.push(`${Math.round(r.xp * xpMul)} XP`);
  if (r.points > 0) out.push(`${r.points} ponto${r.points > 1 ? 's' : ''} de atributo`);
  if (r.heal) out.push('vida cheia');
  if (r.essence) out.push('essência cheia');
  return out.join(' · ') || 'nada';
}

// ---------- estado ----------
export function newQuestState() { return { active: {}, done: {} }; }

const sameName = (a, b) => str(a).toLowerCase() === str(b).toLowerCase();
// nome base do aldeão ("Marta 2" → "Marta"; aldeões repetidos quando há muitos)
export const baseName = (n) => str(n).replace(/ \d+$/, '');

export function canTake(st, def, level = 1) {
  if (!def.enabled || st.active[def.id]) return false;
  if (st.done[def.id] && !def.repeatable) return false;
  if (level < def.level) return false;
  return def.requires.every((id) => st.done[id]);
}

// quests que esse aldeão pode oferecer agora
export function offers(defs, st, giver, level = 1) {
  return defs.filter((d) => sameName(d.giver, baseName(giver)) && canTake(st, d, level));
}
// quests ativas que se entregam a esse aldeão
export function turnIns(defs, st, npc) {
  return defs.filter((d) => st.active[d.id] && sameName(d.turnIn, baseName(npc)));
}

export function accept(st, def) {
  if (st.active[def.id]) return false;
  st.active[def.id] = { c: def.objectives.map(() => 0), got: def.objectives.map(() => []) };
  return true;
}
export function abandon(st, id) {
  if (!st.active[id]) return false;
  delete st.active[id];
  return true;
}

const each = (st, defs, fn) => {
  let changed = false;
  for (const d of defs) {
    const a = st.active[d.id];
    if (!a) continue;
    d.objectives.forEach((o, i) => { if ((a.c[i] | 0) < o.count && fn(o, a, i)) changed = true; });
  }
  return changed;
};

// alguém morreu perto (life do health.js)
export function killMatches(o, life) {
  if (o.type !== 'kill') return false;
  const kind = life.boss ? 'boss' : life.kind;
  if (o.kind && o.kind !== kind && !(o.kind === 'creature' && life.kind === 'creature')) return false;
  return !o.name || sameName(baseName(life.name), o.name);
}
export function onKill(st, defs, life) {
  return each(st, defs, (o, a, i) => (killMatches(o, life) ? (a.c[i] = (a.c[i] | 0) + 1, true) : false));
}
export function onTalk(st, defs, npcName) {
  return each(st, defs, (o, a, i) => (o.type === 'talk' && sameName(o.npc, baseName(npcName)) ? (a.c[i] = 1, true) : false));
}
export function onPos(st, defs, pos) {
  return each(st, defs, (o, a, i) => {
    if (o.type === 'goto') {
      if (Math.hypot(pos.x - o.x, pos.z - o.z) > o.r) return false;
      a.c[i] = 1; return true;
    }
    if (o.type !== 'collect') return false;
    let hit = false;
    const got = (a.got[i] ||= []);
    o.spots.forEach((s, k) => {
      if (got.includes(k) || (a.c[i] | 0) >= o.count) return;
      if (Math.hypot(pos.x - s.x, pos.z - s.z) > o.r) return;
      got.push(k); a.c[i] = (a.c[i] | 0) + 1; hit = true;
    });
    return hit;
  });
}

export function isComplete(st, def) {
  const a = st.active[def.id];
  return !!a && def.objectives.every((o, i) => (a.c[i] | 0) >= o.count);
}

// entrega: tira da lista e devolve as recompensas (quem chama aplica: XP, pontos, vida)
export function turnIn(st, def) {
  if (!isComplete(st, def)) return null;
  delete st.active[def.id];
  st.done[def.id] = (st.done[def.id] | 0) + 1;
  return def.rewards;
}

// aplica as recompensas num personagem (progress.js addXp é passado por quem chama, sem import circular)
export function applyRewards(r, { progress, progressSettings, addXp, life, health, xpMul = 1 }) {
  if (!r) return;
  if (r.xp > 0 && progress) addXp(progress, r.xp * xpMul, progressSettings);
  if (r.points > 0 && progress) progress.points += r.points;
  if (r.heal && life?.alive) life.hp = life.maxHp;
  if (r.essence && life?.alive) life.essence = life.maxEssence || life.essence;
}

// ---------- rede e salvamento ----------
export function packQuests(st) {
  return { a: Object.entries(st.active).map(([id, a]) => [id, a.c, a.got]), d: st.done };
}
export function unpackQuests(o, st = newQuestState()) {
  st.active = {}; st.done = {};
  if (!o) return st;
  for (const e of Array.isArray(o.a) ? o.a : []) {
    if (!Array.isArray(e) || typeof e[0] !== 'string') continue;
    st.active[e[0]] = { c: (Array.isArray(e[1]) ? e[1] : []).map((v) => v | 0), got: (Array.isArray(e[2]) ? e[2] : []).map((g) => (Array.isArray(g) ? g.map((v) => v | 0) : [])) };
  }
  if (o.d && typeof o.d === 'object') for (const [k, v] of Object.entries(o.d)) st.done[k] = v | 0;
  return st;
}
