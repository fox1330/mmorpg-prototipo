// ---------------------------------------------------------------------------
// Teste das conversas dos NPCs e das quests ligadas a elas. Roda sem navegador, em poucos segundos:
//   node tools/testa-dialogos.mjs
// Confere, em todos os NPCs de assets/creatures/npcs.json:
//   • textos vazios, ids repetidos, assunto que leva a lugar nenhum, condição desconhecida, tamanho
//   • normalizar de novo não muda nada (o editor não perde campo ao salvar)
//   • nenhuma fala de NPC, quest ou árvore cita o lobisomem (enquanto ele estiver desligado)
//   • pessoas e lugares citados existem no jogo
//   • conversas inteiras simuladas em situações diferentes: sempre há opção de sair, nunca passa de 6 opções,
//     todo assunto sem condição impossível pode ser alcançado e a saudação não repete duas vezes seguidas
//   • quests: quem dá e quem recebe existe, os pré-requisitos também, e nenhum alvo é impossível
// ---------------------------------------------------------------------------
import fs from 'node:fs';
import { normalizeNpcs, DEFAULT_NPCS } from '../src/npcdata/index.js';
import { normalizeTalk, checkTalk, walkTopics, TALK_LIMITS } from '../src/dialogue/data.js';
import { createConversation, makeContext, MAX_OPTIONS } from '../src/dialogue/engine.js';
import { createTalkMemory } from '../src/dialogue/memory.js';
import { normalizeQuests, baseName } from '../src/quests/core.js';
import { listTargets } from '../src/quests/targets.js';
import { WEREWOLF_ENABLED } from '../src/werewolf-switch.js';

const root = new URL('../', import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, root), 'utf8'));
const errors = [];
const err = (who, msg) => errors.push(`${who}: ${msg}`);

const raw = read('assets/creatures/npcs.json').npcs, npcs = normalizeNpcs(raw);
const quests = normalizeQuests(read('assets/quests/quests.json'));
const mapText = fs.readFileSync(new URL('assets/map/map.json', root), 'utf8').toLowerCase();

// ---------- dados ----------
const WOLF = /lobis|werewolf|\buiv(o|os|a|am|ar|ou)\b|\blobos?\b/i;
const strings = (o, out = []) => { if (typeof o === 'string') out.push(o); else if (o && typeof o === 'object') for (const v of Object.values(o)) strings(v, out); return out; };
// lugares que os NPCs citam pelo nome → o que tem de existir no mapa (texto do objeto ou da placa)
const PLACES = { 'Bar Lua Baixa': 'lua baixa', 'Lua Baixa': 'lua baixa', 'Neon 88': 'neon 88', 'Neon': 'neon 88', 'Mercado 24h': 'mercado 24', 'Livraria Página Viva': 'gina viva', 'Página Viva': 'gina viva', 'Ateliê Noar': 'noar', 'Torre Áurea': 'torre', 'Torre': 'torre', 'Largo do Comércio': 'padaria', 'Largo': 'padaria', 'Cidade de Áurea': 'cidade de' };
const PLACE_RE = /(?<!do )\b(?:Bar\b|Livraria|Ateliê|Mercado|Largo|Torre|Hotel|Teatro|Banco|Clínica|Galeria|Neon|Página\b|Cidade de)(?: (?:do|da|de|24h|88|[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÀ-ÿ]*))*/g;
// gente citada que não é NPC (só história)
const STORY = ['Osvaldo', 'Alfredo'];
const people = new Set([...npcs.flatMap((n) => n.name.split(/\s+/)), 'Kenzo', 'Brasa', 'Faísca', 'Ventania', ...STORY, 'Marta', 'Sônia', 'Júnior']);

for (const n of npcs) {
  const who = `${n.name} (${n.id})`, src = raw.find((r) => r.id === n.id);
  if (!n.talk) { err(who, 'sem conversa'); continue; }
  for (const p of checkTalk(src?.talk || n.talk)) err(who, p);
  if (!n.talk.role) err(who, 'sem papel');
  // "sabe:npc.assunto" tem de apontar para gente e assunto que existem
  const whens = [...(n.talk.greet || []).map((g) => g.when)]; walkTopics(n.talk, (t) => whens.push(t.when));
  for (const w of whens.filter(Boolean).flatMap((x) => x.split(' '))) {
    const [key, arg = ''] = w.replace('!', '').split(':'), [id, topic] = arg.split('.');
    if (key === 'sabe') { const o = npcs.find((x) => x.id === id); let ok = !!o && !topic; if (o) walkTopics(o.talk, (t) => { if (t.id === topic) ok = true; }); if (!ok || id === n.id) err(who, `condição sem dono: ${w}`); }
    if ((key === 'quest' || key === 'ativa') && !quests.some((q) => q.id === arg)) err(who, `condição com quest que não existe: ${w}`);
  }
  if (JSON.stringify(normalizeTalk(n.talk)) !== JSON.stringify(n.talk)) err(who, 'normalizar de novo muda a conversa');
  if (src?.talk && JSON.stringify(normalizeTalk(src.talk)) !== JSON.stringify(src.talk)) err(who, 'o arquivo tem algo que seria cortado ao salvar');
  let count = 0; walkTopics(n.talk, () => count++);
  if (count > TALK_LIMITS.total) err(who, 'assuntos demais');
  for (const t of [...n.lines, ...strings(n.talk)].map((x) => x.replace(/\b(quest|ativa|sabe):[\w.-]+/g, ''))) {
    if (!WEREWOLF_ENABLED && WOLF.test(t)) err(who, `cita o lobisomem: "${t}"`);
    for (const m of t.match(PLACE_RE) || []) {
      const key = Object.keys(PLACES).find((k) => m === k);
      if (!key) { if (/^(Bar|Mercado|Largo|Torre|Banco|Livraria|Neon|Página)$/.test(m) ? !PLACES[m] : true) err(who, `lugar que não conheço: "${m}" em "${t}"`); } else if (!mapText.includes(PLACES[key])) err(who, `"${m}" não está no mapa`);
    }
    for (const m of t.matchAll(/\b(?:Dona|Seu|Mestre|Velho|Irmã|Tia|Vó|Cabo|Guarda|Detetive|DJ) ([A-ZÁÉÍÓÚ][\wÀ-ÿ]+)/g)) if (!people.has(m[1])) err(who, `pessoa que não existe: "${m[0]}"`);
  }
}
for (const n of DEFAULT_NPCS) for (const t of n.lines) if (WOLF.test(t)) err(n.name, 'fala padrão cita o lobisomem');

// ---------- conversas simuladas ----------
const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const allQuests = Object.fromEntries(quests.map((q) => [q.id, 1]));
const SCENES = [
  { night: 0, hour: 9 }, { night: 0, hour: 16 }, { night: 1, hour: 22 }, { wind: 3, hour: 10 }, { ruin: true, hour: 15 }, { scared: true, hour: 11 },
  { hour: 10, level: 12, element: 'fire', quests: { done: allQuests } }, { night: 1, level: 12, element: 'lightning', quests: { done: allQuests } }, { hour: 14, level: 12, element: 'wind', quests: { done: allQuests } },
];
let talks = 0, steps = 0;
for (const n of npcs) {
  if (!n.talk) continue;
  const reached = new Set(), box = {}, memory = createTalkMemory(() => ({ getItem: (k) => box[k] ?? null, setItem: (k, v) => { box[k] = v; } }));
  const rng = seeded(n.id.length * 7919 + n.name.length);
  let last = '', all = 0; walkTopics(n.talk, () => all++);
  for (let r = 0; r < 90; r++) {
    const mem = memory.of('Teste', n.id), s = SCENES[r % SCENES.length];
    const c = createConversation({ name: n.name, talk: n.talk, lines: n.lines, ctx: makeContext({ name: 'Teste', knows: () => r % 2 === 0, ...s }, mem), mem, rng,
      extras: () => (r % 4 === 3 ? [{ kind: 'quest', tag: 'Quest', label: 'Posso ajudar?', run: () => [{ text: 'Pode.', choices: [{ label: 'Aceitar', act: () => [{ text: 'Certo.' }] }, { label: 'Não', act: () => {} }] }] }] : []) });
    talks++;
    if (c.view.text === last) err(n.name, `repetiu a saudação: "${last}"`);
    last = c.view.text;
    let closed = false;
    for (let k = 0; k < 120 && !closed; k++) {
      steps++;
      const v = c.view;
      if (!String(v.text).trim()) { err(n.name, 'página sem texto'); break; }
      if (!v.options.length) { c.advance(); continue; }
      if (v.options.length > MAX_OPTIONS) err(n.name, `${v.options.length} opções na tela`);
      if (v.options.some((o) => !String(o.label).trim())) err(n.name, 'opção sem texto');
      if (new Set(v.options.map((o) => o.label)).size !== v.options.length) err(n.name, 'opções iguais: ' + v.options.map((o) => o.label).join(' | '));
      if (!v.options.some((o) => o.kind === 'bye') && !v.options.every((o) => o.kind === 'choice')) err(n.name, 'sem opção de sair');
      const open = v.options.map((o, i) => [o, i]).filter(([o]) => o.kind !== 'bye');
      if (!open.length || rng() < 0.02) { const b = v.options.findIndex((o) => o.kind === 'bye'); if (b < 0) continue; const e = c.pick(b); if (!e?.close || !e.bye) err(n.name, 'despedida não fecha'); closed = true; continue; }
      const fresh = open.filter(([o]) => o.kind === 'topic' && !reached.has(o.n.id)), pool = fresh.length ? fresh : open;
      const [o, i] = pool[Math.floor(rng() * pool.length)];
      if (o.kind === 'topic') reached.add(o.n.id);
      if (c.pick(i)?.close) closed = true;
    }
    if (!closed) c.leave();
    memory.save();
  }
  if (reached.size < all) { const miss = []; walkTopics(n.talk, (t) => { if (!reached.has(t.id)) miss.push(t.id); }); err(n.name, 'assuntos que nunca aparecem: ' + miss.join(', ')); }
}

// NPC antigo (só `lines`) e conversa vazia também funcionam
{
  const old = normalizeNpcs([{ name: 'Antigo', lines: ['Oi.', 'Tchau.'] }])[0], mem = createTalkMemory(() => null).of('a', 'b');
  const c = createConversation({ name: old.name, talk: old.talk, lines: old.lines, ctx: makeContext({}, mem), mem });
  if (old.talk) err('NPC antigo', 'ganhou uma conversa do nada');
  const i = c.view.options.findIndex((o) => o.kind === 'chat');
  if (i < 0) err('NPC antigo', 'não conta as falas dele'); else { c.pick(i); if (c.view.text !== 'Oi.') err('NPC antigo', 'fala errada: ' + c.view.text); }
}

// ---------- quests ----------
const names = new Set(npcs.map((n) => baseName(n.name).toLowerCase()));
const catalog = read('assets/creatures/catalog.json');
const targets = new Set(listTargets({ npcs, creatures: { list: catalog.creatures || catalog.list || [] } }).flatMap((g) => g.items.map((i) => i.id)));
for (const q of quests) {
  for (const w of [q.giver, q.turnIn].filter(Boolean)) if (!names.has(baseName(w).toLowerCase())) err(q.id, `aldeão que não existe: ${w}`);
  for (const r of q.requires || []) if (!quests.some((x) => x.id === r)) err(q.id, `pré-requisito que não existe: ${r}`);
  for (const o of q.objectives) {
    if (o.type === 'talk' && !names.has(baseName(o.npc).toLowerCase())) err(q.id, `falar com quem não existe: ${o.npc}`);
    if (o.type === 'kill' && o.target && !targets.has(o.target) && !/^training:|^creature:/.test(o.target)) err(q.id, `alvo impossível: ${o.target}`);
    if (!WEREWOLF_ENABLED && (o.target === 'werewolf' || o.kind === 'werewolf')) err(q.id, 'pede o lobisomem');
  }
  if (!WEREWOLF_ENABLED) for (const t of strings({ ...q, id: '', requires: [] })) if (WOLF.test(t) && !quests.some((x) => x.id === t)) err(q.id, `cita o lobisomem: "${t}"`);
}

let topics = 0, greets = 0; for (const n of npcs) { walkTopics(n.talk, () => topics++); greets += n.talk?.greet?.length || 0; }
console.log(`${npcs.length} NPCs · ${greets} saudações · ${topics} assuntos · ${talks} conversas simuladas (${steps} passos) · ${quests.length} quests`);
if (errors.length) { console.error(`\n${errors.length} problema(s):`); for (const e of [...new Set(errors)].slice(0, 80)) console.error(' ✗ ' + e); process.exitCode = 1; } else console.log('✔ tudo certo');
