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
//     objectives: [ ... ], rewards: { xp, points, money, heal, essence } }
//
// Objetivos (todos ao mesmo tempo, em qualquer ordem):
//   { type: 'kill',    target: 'animal:sheep', name: 'Ovelha' (só para mostrar), count: 3 }
//       target = id do tipo de criatura (life.typeId no health.js):
//         'animal:sheep|cow|ox' · 'npc:<id do NPC>' · 'werewolf' (se ligado) · 'bandit:<tipo>' · 'boss:<id do boss>' · 'creature:<id do catálogo>'
//         grupos: 'animal:*' · 'npc:*' · 'boss:*' (inclui criaturas do catálogo marcadas como boss) · 'creature:*' · 'any'
//       (formato antigo, sem target: kind 'animal'|'npc'|'werewolf'|'creature'|'boss' + name)
//   { type: 'talk',    npc: 'Seu Joaquim' }
//   { type: 'goto',    x, z, r: 6, label: 'Portão do vilarejo' }
//   { type: 'action',  action: 'light', target: 'training:bag' (opcional: em quem), count: 4 }   fazer algo no combate (ver ACTIONS)
//   { type: 'collect', item: 'Erva', spots: [{ x, z }, ...], count (opcional = todos), r: 1.6 }
//
// Campos extras de qualquer objetivo (tutoriais, src/quests/guide.js):
//   tip    instrução que aparece num cartão enquanto ele é o objetivo da vez ({light}, {dodge}... viram as teclas)
//   praise frase ao cumprir     scene  id da cutscene que toca quando ele vira o objetivo da vez
//   say    (objetivo "falar com") o que o aldeão responde nessa conversa
//   spawn  [invocação, ...] criaturas de verdade que surgem quando ele passa a valer (src/summon.js):
//          { ref: id do catálogo | 'game:boss:<id>' | 'game:kheigar' | 'game:werewolf', count, at: 'near'|'point', x, z, dist, spread }
// Campos extras da quest:
//   auto: true         começa sozinha assim que der (sem falar com ninguém; ex.: a primeira quest do jogo)
//   ask / askLabel     pergunta e botão na hora de entregar (padrão: "Fez tudo o que eu pedi?" / "Entregar")
//   done com linhas em branco ("\n\n") vira várias falas seguidas
//   ordered: true      um objetivo de cada vez, na ordem (só o da vez conta)
//   startScene: 'id'   ao acabar essa cutscene a quest é aceita sozinha
//   skippable: true    dá para pular falando com o aldeão (conta como feita, sem recompensa)
//
// Estado de um jogador:  { active: { id: { c: [contagens], got: [[pontos pegos]] } }, done: { id: vezes } }
//   newQuestState() · offers(defs, st, giver, level) · accept(st, def) · abandon(st, id)
//   onKill(st, defs, life) · onTalk(st, defs, nome) · onPos(st, defs, pos)   → true se mudou algo
//   isComplete(st, def) · turnIn(st, def) → recompensas · packQuests / unpackQuests
// ---------------------------------------------------------------------------

import { ECONOMY, formatMoney, addMoney } from '../economy/index.js';
import { normalizeSummons } from '../summon.js';
import { WEREWOLF_ENABLED, WEREWOLF_STANDIN } from '../werewolf-switch.js';

export const QUEST_DEFAULTS = {
  enabled: true,
  killRange: 40,      // m: a morte conta para quem estiver perto (como o XP das criaturas)
  giveRange: 4,       // m: distância do aldeão para aceitar/entregar (servidor confere)
  xpMul: 1,           // multiplica o XP de todas as recompensas
  tracker: true,      // lista de quests no canto da tela
  guide: false,       // cartão de lição dos tutoriais no topo da tela (desligado: a instrução vai para a lista lateral)
  markers: true,      // ! e ? sobre os aldeões, itens para coletar, destino no mapa
};

const OBJ_TYPES = ['kill', 'talk', 'goto', 'collect', 'action'];
// ações de combate que uma quest pode pedir (contadas por src/quests/actions.js)
export const ACTIONS = {
  light: 'Acertar golpes leves', heavy: 'Acertar golpes pesados', dodge: 'Esquivar', evade: 'Desviar de um ataque',
  parry: 'Contra-atacar', block: 'Defender um golpe', grab: 'Agarrar alguém', power: 'Usar um poder',
  launch: 'Lançar para o alto', weapon: 'Sacar a espada', powerup: 'Carregar o Power Up',
};
const num = (v, d) => (Number.isFinite(+v) ? +v : d);
const str = (v, d = '') => (v == null ? d : String(v));

function normObjective(o) {
  const out = normBase(o);
  for (const k of ['tip', 'praise', 'scene', 'say']) if (o?.[k]) out[k] = str(o[k]).slice(0, 600);
  if (o?.with) out.with = true; // vale ao mesmo tempo que o anterior (quest em ordem)
  const sp = normalizeSummons(o?.spawn);
  if (sp.length) out.spawn = sp;
  return out;
}
function normBase(o) {
  const type = OBJ_TYPES.includes(o?.type) ? o.type : 'kill';
  // lobisomem desligado: o alvo vira um bandido (quest antiga não pode ficar impossível)
  if (type === 'kill' && !WEREWOLF_ENABLED && (o.target === 'werewolf' || (!o.target && o.kind === 'werewolf'))) o = { ...o, kind: 'animal', ...WEREWOLF_STANDIN };
  if (type === 'kill') return { type, target: str(o.target), kind: str(o.kind, 'animal'), name: str(o.name), count: Math.max(1, num(o.count, 1) | 0), label: str(o.label) };
  if (type === 'talk') return { type, npc: str(o.npc, 'Seu Joaquim'), count: 1, label: str(o.label) };
  if (type === 'goto') return { type, x: num(o.x, 0), z: num(o.z, 0), r: Math.max(0.5, num(o.r, 6)), count: 1, label: str(o.label, 'Lugar marcado') };
  if (type === 'action') return { type, action: ACTIONS[o.action] ? o.action : 'light', target: str(o.target), count: Math.max(1, num(o.count, 1) | 0), label: str(o.label) };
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
    ordered: !!q?.ordered, skippable: !!q?.skippable, startScene: str(q?.startScene), auto: !!q?.auto,
    ask: str(q?.ask), askLabel: str(q?.askLabel),
    offer: str(q?.offer, 'Preciso da sua ajuda.'),
    progress: str(q?.progress, 'Ainda não terminou? Estou esperando.'),
    done: str(q?.done, 'Muito obrigado!'),
    objectives: (Array.isArray(q?.objectives) && q.objectives.length ? q.objectives : [{ type: 'talk', npc: str(q?.giver, 'Seu Joaquim') }]).map(normObjective),
    rewards: { xp: Math.max(0, num(r.xp, 0)), points: Math.max(0, num(r.points, 0) | 0), money: Math.max(0, num(r.money, 0) | 0), heal: !!r.heal, essence: !!r.essence },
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
  if (o.type === 'kill') return `Derrotar ${o.name || TARGET_GROUPS[o.target] || KIND_NAMES[o.kind] || o.kind} ${n}`;
  if (o.type === 'talk') return `Falar com ${o.npc}`;
  if (o.type === 'goto') return `Ir até: ${o.label}`;
  if (o.type === 'action') return `${ACTIONS[o.action]} ${n}`;
  return `Coletar ${o.item} ${n}`;
}
const KIND_NAMES = { animal: 'animais', npc: 'aldeões', werewolf: 'Lobisomem', creature: 'criaturas', boss: 'boss' };
// grupos de alvos do objetivo "derrotar" (o editor também lista cada tipo, um por um)
export const TARGET_GROUPS = { any: 'qualquer criatura', 'animal:*': 'qualquer animal', 'npc:*': 'qualquer aldeão', 'creature:*': 'qualquer criatura do catálogo', 'boss:*': 'qualquer boss' };
// formato antigo (kind) → grupo
export const KIND_GROUP = { animal: 'animal:*', npc: 'npc:*', werewolf: 'werewolf', creature: 'creature:*', boss: 'boss:*' };

export function rewardText(r, xpMul = 1) {
  const out = [];
  if (r.xp > 0) out.push(`${Math.round(r.xp * xpMul)} XP`);
  if (r.points > 0) out.push(`${r.points} ponto${r.points > 1 ? 's' : ''} de atributo`);
  if (r.money > 0) out.push(formatMoney(r.money * ECONOMY.rewardMul));
  if (r.heal) out.push('vida cheia');
  if (r.essence) out.push('essência cheia');
  return out.join(' · ') || 'nada';
}

// ---------- estado ----------
export function newQuestState() { return { active: {}, done: {} }; }

const sameName = (a, b) => str(a).toLowerCase() === str(b).toLowerCase();
// nome base do aldeão ("Marta 2" → "Marta"; aldeões repetidos quando há muitos)
export const baseName = (n) => str(n).trim(); // (antes tirava o número de aldeões repetidos; hoje cada NPC tem nome próprio)
// quais quests o NPC dá/recebe quando o editor (aba NPCs) definiu a lista; null = pelo nome (giver)
export const npcQuestIds = (npc) => (Array.isArray(npc?.def?.quests) ? npc.def.quests : Array.isArray(npc?.quests) ? npc.quests : null);

export function canTake(st, def, level = 1) {
  if (!def.enabled || st.active[def.id]) return false;
  if (st.done[def.id] && !def.repeatable) return false;
  if (level < def.level) return false;
  return def.requires.every((id) => st.done[id]);
}

// quests que esse aldeão pode oferecer agora
export function offers(defs, st, giver, level = 1, ids = null) {
  return defs.filter((d) => (ids ? ids.includes(d.id) : sameName(d.giver, baseName(giver))) && canTake(st, d, level));
}
// quests ativas que se entregam a esse aldeão
export function turnIns(defs, st, npc, ids = null) {
  return defs.filter((d) => st.active[d.id] && (ids ? ids.includes(d.id) || (d.turnIn !== d.giver && sameName(d.turnIn, baseName(npc))) : sameName(d.turnIn, baseName(npc))));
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

// objetivo da vez (o primeiro que falta); -1 = nenhum
export function currentObjective(st, def) {
  const a = st.active[def.id];
  return a ? def.objectives.findIndex((o, i) => (a.c[i] | 0) < o.count) : -1;
}

// Objetivos que valem agora. Em ordem (ordered): o da vez e os ligados a ele (with: true = "junto com o anterior").
export const groupStart = (def, i) => { while (i > 0 && def.objectives[i].with) i--; return i; };
export const groupOf = (def, i) => { const s = groupStart(def, i), out = [s]; while (def.objectives[s + out.length]?.with) out.push(s + out.length); return out; };
export function activeObjectives(st, def) {
  const a = st.active[def.id];
  if (!a) return [];
  const cur = currentObjective(st, def);
  if (cur < 0) return [];
  return (def.ordered ? groupOf(def, cur) : def.objectives.map((_, i) => i)).filter((i) => (a.c[i] | 0) < def.objectives[i].count);
}
// luta com o adversário de treino (src/training/rival.js): 0 não é agora · 1 treinando golpes nele · 2 hora de derrotar
export const RIVAL_TARGET = 'training:rival';
export function rivalStage(st, defs) {
  let s = 0;
  if (st) for (const d of defs) if (st.active[d.id]) for (const i of activeObjectives(st, d)) if (d.objectives[i].target === RIVAL_TARGET) s = Math.max(s, d.objectives[i].type === 'kill' ? 2 : 1);
  return s;
}

const each = (st, defs, fn) => {
  let changed = false;
  for (const d of defs) {
    const a = st.active[d.id];
    if (!a) continue;
    for (const i of activeObjectives(st, d)) if (fn(d.objectives[i], a, i, d)) changed = true; // em ordem: só os da vez contam
  }
  return changed;
};

// alguém morreu perto (life do health.js)
// o alvo (id de tipo ou grupo) bate com esse ser?
export function targetMatches(t, life) {
  const id = String(life.typeId || life.kind || '');
  if (!t || life.kind === 'player' || life.kind === 'rplayer') return false;
  if (t === 'any') return life.kind !== 'dummy';
  if (t === id) return true;
  if (t === 'boss:*' && life.boss) return true; // criatura do catálogo marcada como boss também vale
  return t.endsWith(':*') && id.startsWith(t.slice(0, -1));
}
export function killMatches(o, life) {
  if (o.type !== 'kill') return false;
  if (o.target) return targetMatches(o.target, life);
  // formato antigo: com nome, vale o nome (qualquer tipo); sem nome, o tipo
  if (o.name) return sameName(baseName(life.name), o.name);
  return targetMatches(KIND_GROUP[o.kind] || 'any', life);
}
export function onKill(st, defs, life) {
  return each(st, defs, (o, a, i) => (killMatches(o, life) ? (a.c[i] = (a.c[i] | 0) + 1, true) : false));
}
// fez uma ação de combate (life: em quem, se houver)
export function onAction(st, defs, action, life = null) {
  return each(st, defs, (o, a, i) => (o.type === 'action' && o.action === action && (!o.target || (life && targetMatches(o.target, life))) ? (a.c[i] = (a.c[i] | 0) + 1, true) : false));
}
// said: undefined = conta tudo (navegador antigo) · false = só os sem resposta ("say"), ao abrir a conversa
//       '<id da quest>' = o jogador puxou o assunto dessa quest e ouviu a resposta
export function onTalk(st, defs, npcName, said = undefined) {
  return each(st, defs, (o, a, i, d) => (o.type === 'talk' && (said === undefined || (said === false ? !o.say : d.id === said)) && sameName(o.npc, baseName(npcName)) ? (a.c[i] = 1, true) : false));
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

// pular (quests com skippable): conta como feita, sem recompensa
export function skipQuest(st, def) {
  if (!def?.skippable || !st.active[def.id]) return false;
  delete st.active[def.id];
  st.done[def.id] = (st.done[def.id] | 0) + 1;
  return true;
}

// aplica as recompensas num personagem (progress.js addXp é passado por quem chama, sem import circular)
export function applyRewards(r, { progress, progressSettings, addXp, life, health, xpMul = 1 }) {
  if (!r) return;
  if (r.xp > 0 && progress) addXp(progress, r.xp * xpMul, progressSettings);
  if (r.points > 0 && progress) progress.points += r.points;
  if (r.money > 0 && progress) addMoney(progress, r.money);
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
