import { pagesOf, topicIndex, whenOk } from './data.js';
import { GREET, CHAT, ENOUGH, BYE, BYE_ASK, BACK_ASK, MORE_ASK } from './common.js';

// ---------------------------------------------------------------------------
// Motor da conversa: decide o que o NPC diz e que opções o jogador tem. Lógica pura (sem tela, sem three.js).
//
//   const c = createConversation({ name, talk, lines, ctx, mem, extras, rng })
//     ctx     { flags: { noite: true, ... }, level, quests: { active, done }, name }   (makeContext monta)
//     mem     memória deste jogador com este NPC (memory.js)
//     extras  () → opções de fora com destaque (quests, loja):
//             [{ kind: 'quest'|'shop', tag, label, run() → páginas | false (fecha) }]
//   c.view    { n, text, title, sub, options }     n muda quando o texto muda (senão só as opções mudaram)
//             options: [{ kind: 'quest'|'shop'|'topic'|'chat'|'more'|'back'|'bye'|'choice', label, tag, seen }]
//             sem options = página no meio de uma fala (c.advance() segue)
//   c.advance() · c.pick(i) → { close: true, bye } quando a conversa acabou
//   c.refresh() → true se as opções de fora mudaram (quest entregue pelo servidor, por exemplo)
//
// Página de fora: texto ou { text, title, sub, choices: [{ label, act() → páginas | false }] }
// Toda página final oferece ao menos a despedida: não existe beco sem saída.
// ---------------------------------------------------------------------------
export const MAX_OPTIONS = 6;

const hash = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return h >>> 0; };
const toPage = (p) => (typeof p === 'string' ? { text: p } : p || { text: '' });

// peso de cada condição: quanto mais "agora" ela é, mais a saudação ganha das outras
const URGENT = ['susto', 'ruina', 'vento'];
const WEIGHT = { primeira: 6, frio: 4, amigo: 2, noite: 2, manha: 2, tarde: 2, dia: 1, conhece: 1 };

export function makeContext({ night = 0, hour = null, wind = 0, ruin = false, scared = false, level = 1, element = '', quests = null, name = '', knows = null } = {}, mem = null) {
  const noite = night > 0.55, aff = mem?.aff | 0, met = (mem?.n | 0) > 0;
  const h = hour == null ? (noite ? 0 : 10) : hour;
  return {
    level, quests: quests || {}, name, knows,
    flags: {
      noite, dia: !noite, manha: !noite && h >= 4 && h < 12, tarde: !noite && h >= 12,
      vento: wind > 1.6, calmo: wind <= 1.6, ruina: !!ruin, susto: !!scared,
      primeira: !met, conhece: met, amigo: aff >= 3, frio: aff <= -3, novato: level < 5, forte: level >= 10,
      elemento: !!element, fogo: element === 'fire', raio: element === 'lightning', ventania: element === 'wind',
    },
  };
}

export function createConversation({ name = '', talk = null, lines = [], ctx, mem, extras = () => [], rng = Math.random }) {
  const T = talk || {}, index = topicIndex(T), own = (lines || []).filter(Boolean);
  const done = new Set();          // assuntos já tocados nesta conversa (não repetem)
  let queue = [], cur = null;      // páginas que faltam, página na tela
  let menu = null;                 // assunto cujas opções estão abertas (null = começo)
  let offset = 0, chatN = 0, lastText = '', opts = [], sig = '', n = 0; // n: conta as páginas mostradas
  const seed = hash(name) + (mem.n | 0);
  const vary = (list, k = 0) => list[(seed + k) % list.length];
  // sem nome de personagem: tira o vocativo em vez de mostrar "{name}"
  const say = (t) => (ctx.name ? t : String(t).replace(/,\s*\{name\}/g, '').replace(/\{name\},\s*/g, '').replace(/\s*\{name\}/g, ''));

  // ---------- saudação ----------
  function greeting() {
    const pool = (list) => (list || []).filter((g) => whenOk(g.when, ctx, mem)).map((g) => {
      const ks = (g.when || '').split(' ').filter(Boolean);
      return { g, h: hash(g.text), urgent: ks.some((k) => URGENT.includes(k)), w: 1 + ks.reduce((s, k) => s + (WEIGHT[k] ?? 5), 0) };
    });
    let all = pool(T.greet);
    // o NPC não tem fala própria para uma urgência de agora: usa a de reserva
    if (URGENT.some((k) => ctx.flags[k]) && !all.some((x) => x.urgent)) all = [...pool(GREET).filter((x) => x.urgent), ...all];
    // sem fala própria para agora (ou só a que ele acabou de usar): completa com as de reserva
    if (!all.some((x) => x.h !== mem.last[mem.last.length - 1])) all = [...all, ...pool(GREET)];
    const fresh = all.filter((x) => !mem.last.includes(x.h));
    if (fresh.length) all = fresh; else if (all.length > 1) all = all.filter((x) => x.h !== mem.last[mem.last.length - 1]);
    const now = all.filter((x) => x.urgent), first = all.filter((x) => (x.g.when || '').includes('primeira'));
    if (now.length) all = now; else if (first.length) all = first;
    let r = rng() * all.reduce((s, x) => s + x.w, 0), hit = all[all.length - 1];
    for (const x of all) { r -= x.w; if (r <= 0) { hit = x; break; } }
    mem.last = [...mem.last, hit.h].slice(-3);
    return hit.g.text;
  }

  // ---------- opções ----------
  const visible = (list) => (list || []).filter((n) => !done.has(n.id) && whenOk(n.when, ctx, mem));
  const topicOpt = (n) => ({ kind: 'topic', n, label: say(n.ask), seen: !!mem.asked[n.id] });
  function rootList() {
    const out = [];
    for (const e of extras() || []) out.push({ kind: e.kind || 'quest', tag: e.tag || '', label: e.label, run: e.run });
    for (const n of visible(T.topics)) out.push(topicOpt(n));
    if (own.length && chatN < own.length && !(own.length === 1 && own[0] === lastText)) out.push({ kind: 'chat', label: say(T.chat || CHAT) });
    return out;
  }
  function build() {
    if (cur?.choices?.length) return cur.choices.slice(0, MAX_OPTIONS).map((c) => ({ kind: 'choice', label: c.label, act: c.act }));
    const bye = { kind: 'bye', label: vary(BYE_ASK) };
    let list;
    if (menu) list = visible(menu.more).map(topicOpt);
    if (menu && list.length) {
      list = list.slice(0, MAX_OPTIONS - 2);
      return [...list, { kind: 'back', label: vary(BACK_ASK, done.size) }, bye];
    }
    menu = null;
    list = rootList();
    if (list.length <= MAX_OPTIONS - 1) return [...list, bye];
    // muita coisa: em partes (a última opção de cada parte mostra o resto)
    const per = MAX_OPTIONS - 2;
    if (offset >= list.length) offset = 0;
    return [...list.slice(offset, offset + per), { kind: 'more', label: offset + per < list.length ? MORE_ASK : 'Voltando ao começo…' }, bye];
  }
  const signature = () => opts.map((o) => o.kind + o.label + o.tag + !!o.n).join('|') + (cur?.text || '');

  // ---------- andamento ----------
  function show() {
    cur = queue.shift() || cur; n++;
    lastText = cur.text;
    opts = queue.length && !cur.choices?.length ? [] : build();
    sig = signature();
  }
  // enfileira falas; sem nenhuma, fica no menu com a última fala na tela
  function play(pages) {
    const list = (Array.isArray(pages) ? pages : [pages]).map(toPage).filter((p) => p.text);
    queue.push(...list.map((p) => ({ ...p, text: say(p.text) })));
    show();
  }
  function bye() {
    mem.n = (mem.n | 0) + 1;
    const list = T.bye?.length ? T.bye : BYE;
    return { close: true, bye: say(list[(seed + Math.floor(rng() * list.length)) % list.length]) };
  }
  function openTopic(n, chain = 0) {
    const before = mem.asked[n.id] | 0;
    done.add(n.id);
    mem.asked[n.id] = Math.min(99, before + 1);
    if (n.mood && !before) mem.aff = Math.max(-9, Math.min(9, (mem.aff | 0) + n.mood)); // só a primeira vez conta
    const pages = pagesOf(before && n.again ? n.again : n.say || '');
    const to = n.go && chain < 4 ? index.get(n.go) : null;
    if (to && !done.has(n.go)) { const next = openTopic(to.n, chain + 1); return [...pages, ...next]; }
    // opções desta resposta; se não abriu nenhuma, continua nas do assunto de onde veio
    let m = to ? to.n : n;
    while (m && !visible(m.more).length) m = index.get(m.id)?.parent || null;
    menu = m; offset = 0;
    return pages;
  }

  play([{ text: greeting() }]);

  return {
    get view() { return { ...cur, n, options: opts }; },
    get menu() { return menu?.id || null; },
    advance() { if (queue.length) { show(); return null; } return null; },
    refresh() {
      if (!opts.length || cur?.choices?.length) return false;
      const old = sig; opts = build(); sig = signature();
      return old !== sig;
    },
    pick(i) {
      const o = opts[i];
      if (!o) return null;
      if (o.kind === 'bye') return bye();
      if (o.kind === 'back') { menu = null; offset = 0; opts = build(); sig = signature(); return null; }
      if (o.kind === 'more') { offset += MAX_OPTIONS - 2; opts = build(); sig = signature(); return null; }
      if (o.kind === 'topic') { const p = openTopic(o.n); if (p.length) play(p); else { opts = build(); sig = signature(); } return null; }
      if (o.kind === 'chat') {
        const t = own[(mem.li | 0) % own.length];
        mem.li = ((mem.li | 0) + 1) % own.length; chatN++;
        play([t, ...(chatN >= own.length && own.length > 1 ? [vary(ENOUGH, 1)] : [])]);
        return null;
      }
      // de fora: quest, loja ou uma escolha dentro delas
      const r = o.kind === 'choice' ? o.act?.() : o.run?.();
      if (r === false) { mem.n = (mem.n | 0) + 1; return { close: true, bye: '' }; }
      if (Array.isArray(r) && r.length) { queue = []; play(r); } else if (queue.length) show(); else { cur = { ...cur, choices: null, sub: '', title: '' }; n++; opts = build(); sig = signature(); }
      return null;
    },
    // fechou no meio (Esc, afastou-se): conta como conversa
    leave() { mem.n = (mem.n | 0) + 1; },
  };
}
