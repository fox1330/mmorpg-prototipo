import { currentObjective } from '../quests/core.js';

// ---------------------------------------------------------------------------
// Árvore de habilidades (o mesmo código roda no navegador e no servidor).
// Arquivo: assets/skilltree/tree.json (editor F4 → aba Árvore; ou à mão).
//
//   { version: 1, tabs: [ { id, name, icon, nodes: [ nó, ... ] } ] }
//   nó = {
//     id: 'dash',               único na árvore toda
//     name, icon, desc,         o que aparece na tela (nome vazio num poder = nome do poder do elemento)
//     branch: 'Movimento',      ramo (coluna da tela). Vazio = o mesmo ramo do nó de cima
//     requires: ['outro-no'],   nós que precisam estar liberados antes (as linhas da árvore)
//     level: 5,                 level mínimo
//     quest: '', step: 0,       quest entregue (ou, com step > 0, ativa e no objetivo "step")
//     grants: 'ability:dash'    o que o nó libera:
//        'ability:<id>'  uma habilidade do corpo (ABILITIES abaixo)
//        'slot:<1..3>'   a tecla 1/2/3 dos poderes do elemento do personagem
//        'power:<id>'    um poder específico (ex.: um do Criador de poder)
//        ''              nada (só enfeite / passo da árvore)
//     auto: false               true = aprende sozinho quando fica disponível (ex.: o 1º poder no tutorial)
//   }
// Quando level, quest e nós de cima batem, o nó fica DISPONÍVEL; o jogador clica nele (tecla K) para aprender.
// Os aprendidos ficam em progress.skills (salvo no navegador; no multiplayer, no servidor).
// Habilidade que nenhum nó libera fica sempre liberada (é só apagar o nó para liberar para todos).
//
//   setSkillTree(raw) / getSkillTree()      árvore em uso (normalizada)
//   nodeUnlocked(id, progress, quests, defs)  aprendido (ou auto e disponível)
//   nodeAvailable(...) pode aprender agora · nodeNeeds(...) → o que falta · learnNode(...) aprende (true/false)
//   abilityUnlocked(key, progress, quests, defs)
//   powerNode(power) → nó que libera esse poder (ou null)
// ---------------------------------------------------------------------------
export const SKILLTREE_FILE = 'assets/skilltree/tree.json';

export const ABILITIES = {
  dash: { name: 'Dash no ar', icon: '💨', desc: 'No ar, aperte Shift para dar um impulso na direção em que está andando.' },
  fastFall: { name: 'Queda rápida', icon: '☄️', desc: 'No ar, segure Ctrl (ou C) para despencar rápido. Chegando no chão bem rápido, causa um impacto em volta.' },
  powerUp: { name: 'Power Up', icon: '💥', desc: 'Segure Z para juntar poder: por um tempo, golpes e técnicas ficam maiores e mais fortes.' },
  transform: { name: 'Transformação', icon: '🐯', desc: 'Carregue o Power Up até o máximo e solte para se transformar (Z duas vezes seguidas: volta ao normal).' },
  superJump: { name: 'Super pulo', icon: '🦘', desc: 'No chão, segure Shift + Espaço para carregar e solte para um pulo bem mais alto (com impacto na queda).' },
};

export const TAB_DEFAULTS = [
  { id: 'combate', name: 'Combate', icon: '⚔️' },
  { id: 'habilidades', name: 'Habilidades', icon: '🦘' },
  { id: 'poderes', name: 'Poderes', icon: '✨' },
];

const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const int = (v, d = 0) => (Number.isFinite(+v) ? Math.round(+v) : d);
export const slugId = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'no';

export function normalizeNode(n, i = 0) {
  const o = n && typeof n === 'object' ? n : {};
  return {
    id: str(o.id, 60) || 'no-' + (i + 1),
    name: str(o.name, 80), icon: str(o.icon, 16), desc: str(o.desc, 600),
    branch: str(o.branch, 40),
    requires: Array.isArray(o.requires) ? o.requires.filter((r) => typeof r === 'string' && r).map((r) => r.slice(0, 60)) : [],
    level: Math.max(1, int(o.level, 1)),
    quest: str(o.quest, 80), step: Math.max(0, int(o.step, 0)),
    grants: str(o.grants, 80),
    auto: !!o.auto,
  };
}

export function normalizeTree(raw) {
  const src = raw && typeof raw === 'object' && Array.isArray(raw.tabs) ? raw.tabs : [];
  const tabs = src.map((t, i) => ({
    id: str(t?.id, 40) || 'aba-' + (i + 1), name: str(t?.name, 40) || 'Aba', icon: str(t?.icon, 16),
    nodes: (Array.isArray(t?.nodes) ? t.nodes : []).map(normalizeNode),
  }));
  // as três abas de sempre existem mesmo se o arquivo não tiver
  for (const d of TAB_DEFAULTS) if (!tabs.some((t) => t.id === d.id)) tabs.push({ ...d, nodes: [] });
  return { version: 1, tabs };
}

// ---------- árvore em uso ----------
let tree = normalizeTree(null);
let byId = new Map();
let version = 0;
function index() { byId = new Map(); for (const t of tree.tabs) for (const n of t.nodes) if (!byId.has(n.id)) byId.set(n.id, { ...n, tab: t.id }); }
export function setSkillTree(raw) { tree = normalizeTree(raw); index(); version++; return tree; }
export const getSkillTree = () => tree;
export const skillTreeVersion = () => version;
export const findNode = (id) => byId.get(id) || null;

// a quest já chegou lá? (entregue, ou ativa e no objetivo "step" ou depois)
export function questReached(questState, id, step = 0, defs = null) {
  if (!id) return true;
  if ((questState?.done?.[id] | 0) > 0) return true;
  const a = questState?.active?.[id];
  if (!a || !(step > 0)) return false;
  const def = defs?.find?.((d) => d.id === id);
  if (def) { const cur = currentObjective(questState, def); return cur < 0 || cur >= step - 1; }
  for (let k = 0; k < step - 1; k++) if (!((a.c?.[k] | 0) > 0)) return false;
  return true;
}

// o que falta para o nó: { level, quest, requires: [ids] } (vazio = liberado)
export function nodeNeeds(id, progress, questState, defs = null, seen = new Set()) {
  const n = typeof id === 'string' ? findNode(id) : id;
  if (!n) return { missing: true };
  const out = {};
  if ((progress?.level || 1) < n.level) out.level = n.level;
  if (n.quest && !questReached(questState, n.quest, n.step, defs)) out.quest = n.quest;
  seen.add(n.id);
  const reqs = n.requires.filter((r) => findNode(r) && !seen.has(r) && !nodeUnlocked(r, progress, questState, defs, new Set(seen)));
  if (reqs.length) out.requires = reqs;
  return out;
}
const met = (n, progress, questState, defs, seen) => Object.keys(nodeNeeds(n, progress, questState, defs, seen)).length === 0;
export const nodeLearned = (id, progress) => !!progress?.skills?.includes?.(typeof id === 'string' ? id : id?.id);
export function nodeUnlocked(id, progress, questState, defs = null, seen = new Set()) {
  const n = typeof id === 'string' ? findNode(id) : id;
  if (!n) return false;
  if (nodeLearned(n.id, progress)) return true;
  return n.auto && met(n, progress, questState, defs, seen);
}
// pode clicar para aprender agora?
export function nodeAvailable(id, progress, questState, defs = null) {
  const n = typeof id === 'string' ? findNode(id) : id;
  return !!n && !nodeUnlocked(n, progress, questState, defs) && met(n, progress, questState, defs, new Set());
}
// aprende (o servidor confere de novo no multiplayer)
export function learnNode(id, progress, questState, defs = null) {
  if (!progress || !nodeAvailable(id, progress, questState, defs)) return false;
  if (!Array.isArray(progress.skills)) progress.skills = [];
  progress.skills.push(String(id));
  return true;
}

// nós que liberam uma coisa (grants)
const grantsNodes = (g) => [...byId.values()].filter((n) => n.grants === g);
export function abilityUnlocked(key, progress, questState, defs = null) {
  const ns = grantsNodes('ability:' + key);
  if (!ns.length) return true;
  return ns.some((n) => nodeUnlocked(n, progress, questState, defs));
}
// bySlot = false: só o nó do próprio poder (poder do Criador com level/quest próprios não usa o da tecla)
export function powerNode(p, bySlot = true) {
  if (!p) return null;
  return grantsNodes('power:' + p.id)[0] || (bySlot && p.slot ? grantsNodes('slot:' + p.slot)[0] : null) || null;
}
