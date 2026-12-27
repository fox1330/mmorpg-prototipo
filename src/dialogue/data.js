// ---------------------------------------------------------------------------
// Conversa dos NPCs — dados puros (jogo, servidor, editor e teste usam o mesmo; nada de navegador aqui).
//
// Fica no campo `talk` de cada NPC em assets/creatures/npcs.json:
//   talk = {
//     role:   'Padeira da vila'                    aparece embaixo do nome
//     greet:  [ { when: 'noite', text } , ... ]    saudações; vale a que combina com o momento (when vazio = sempre)
//     topics: [ ASSUNTO, ... ]                     o que o jogador pode puxar
//     chat:   'E as novidades?'                    pergunta que faz o NPC contar uma das `lines` dele
//     bye:    [ 'Vai com Deus.' ]                  despedidas (curtas, aparecem ao sair)
//   }
//   ASSUNTO = {
//     id      nome interno, único na conversa (criado sozinho a partir da pergunta)
//     ask     o que o JOGADOR diz (o botão)
//     say     o que o NPC responde (linha em branco = próxima fala)
//     again   resposta se já perguntaram isso em outra conversa (opcional)
//     when    só aparece nessas condições (opcional)
//     mood    1 = gosta de ouvir, -1 = não gosta (muda a afinidade)
//     go      id de outro assunto: depois da resposta, segue nele (opcional)
//     more    [ ASSUNTO, ... ] opções que essa resposta abre
//   }
//
// when: condições separadas por espaço, todas precisam valer; "!" na frente = o contrário.
//   primeira conhece · manha tarde dia noite · vento calmo · ruina susto · amigo frio · novato forte
//   elemento (já tem um) fogo raio ventania · quest:<id> (já entregue) · ativa:<id> · fez:<id do assunto> · nivel:<n>
//   sabe:<id do NPC> (já falou com ele) · sabe:<id do NPC>.<id do assunto> (já ouviu isso dele): a fofoca corre
//
// Não existe beco sem saída: o motor (engine.js) sempre acrescenta "outro assunto" e a despedida.
// Textos aceitam {name}, {element} e as teclas ({ui.bag}, {guide}, {talk}...): src/ui/keytext.js.
//
//   normalizeTalk(json) → talk limpo (ou null se não há nada) · walkTopics(talk, fn) · topicIndex(talk)
//   checkTalk(talk) → lista de problemas em texto (vazia = tudo certo) · whenOk(when, ctx, mem)
// ---------------------------------------------------------------------------
export const TALK_LIMITS = { ask: 110, say: 1200, greet: 320, bye: 120, role: 44, greets: 24, topics: 14, depth: 5, total: 120 };

export const WHEN_FLAGS = ['primeira', 'conhece', 'manha', 'tarde', 'dia', 'noite', 'vento', 'calmo', 'ruina', 'susto', 'amigo', 'frio', 'novato', 'forte', 'elemento', 'fogo', 'raio', 'ventania'];
const WHEN_ARG = /^(?:(?:quest|ativa|fez|nivel):[\w-]{1,60}|sabe:[\w-]{1,60}(?:\.[\w-]{1,60})?)$/;
// o que o editor oferece na lista (dá para escrever outras combinações no arquivo)
export const WHEN_OPTIONS = [
  ['', 'Sempre'], ['primeira', 'Primeira vez que se falam'], ['conhece', 'Já se conhecem'],
  ['manha', 'De manhã'], ['tarde', 'À tarde'], ['dia', 'De dia'], ['noite', 'À noite'],
  ['vento', 'Vento forte'], ['ruina', 'Prédio destruído por perto'], ['susto', 'Acabou de levar um susto'],
  ['amigo', 'Gosta do jogador'], ['frio', 'Não gosta do jogador'],
  ['novato', 'Jogador até o nível 4'], ['forte', 'Jogador do nível 10 em diante'],
  ['fogo', 'Elemento do jogador: fogo'], ['raio', 'Elemento do jogador: relâmpago'], ['ventania', 'Elemento do jogador: vento'],
];

const str = (v) => (v == null ? '' : String(v));
const line = (v, max) => str(v).replace(/\s+/g, ' ').trim().slice(0, max);
// falas longas: guarda as linhas em branco (separam as páginas)
const para = (v, max) => str(v).replace(/\r/g, '').replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);

export const pagesOf = (t) => str(t).split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);

export function slug(t) {
  const s = str(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s.slice(0, 26).replace(/-+$/, '') || 'assunto';
}

export function normalizeWhen(w) {
  return [...new Set(str(w).split(/[\s,]+/).filter((k) => { const b = k.replace(/^!/, ''); return WHEN_FLAGS.includes(b) || WHEN_ARG.test(b); }))].slice(0, 6).join(' ');
}

export function normalizeTalk(t) {
  if (!t || typeof t !== 'object') return null;
  const L = TALK_LIMITS, out = {};
  const role = line(t.role, L.role); if (role) out.role = role;
  const texts = (list, max, n) => (Array.isArray(list) ? list : []).map((g) => (typeof g === 'string' ? { text: g } : g)).map((g) => {
    const text = para(g?.text, max), when = normalizeWhen(g?.when);
    return text ? { ...(when ? { when } : {}), text } : null;
  }).filter(Boolean).slice(0, n);
  const greet = texts(t.greet, L.greet, L.greets); if (greet.length) out.greet = greet;
  // assuntos: ids únicos na conversa toda (a memória do jogador e o "go" usam o id)
  const used = new Set();
  let left = L.total;
  const uniq = (id) => { let k = id, n = 2; while (used.has(k)) k = id + '-' + n++; used.add(k); return k; };
  const topics = (list, depth) => {
    const res = [];
    for (const o of Array.isArray(list) ? list : []) {
      if (res.length >= L.topics || left <= 0) break;
      const ask = line(o?.ask, L.ask), say = para(o?.say, L.say), go = str(o?.go).replace(/[^\w-]/g, '').slice(0, 60);
      if (!ask || (!say && !go)) continue;
      left--;
      const n = { id: uniq(str(o.id).replace(/[^\w-]/g, '').slice(0, 60) || slug(ask)), ask, ...(say ? { say } : {}) };
      const again = para(o.again, L.say); if (again) n.again = again;
      const when = normalizeWhen(o.when); if (when) n.when = when;
      const mood = Math.sign(+o.mood || 0); if (mood) n.mood = mood;
      if (go) n.go = go;
      const more = depth < L.depth ? topics(o.more, depth + 1) : [];
      if (more.length) n.more = more;
      res.push(n);
    }
    return res;
  };
  const tp = topics(t.topics, 1); if (tp.length) out.topics = tp;
  const chat = line(t.chat, L.ask); if (chat) out.chat = chat;
  const bye = (Array.isArray(t.bye) ? t.bye : []).map((b) => line(b, L.bye)).filter(Boolean).slice(0, 12); if (bye.length) out.bye = bye;
  // "go" para um assunto que não existe: sai (senão a opção levaria a lugar nenhum)
  walkTopics(out, (n) => { if (n.go && !used.has(n.go)) delete n.go; });
  if (out.topics) out.topics = prune(out.topics);
  return Object.keys(out).length ? out : null;
}
const prune = (list) => list.filter((n) => { if (n.more) { n.more = prune(n.more); if (!n.more.length) delete n.more; } return n.say || n.go; });

export function walkTopics(talk, fn) {
  const walk = (list, parent, depth) => { for (const n of list || []) { fn(n, parent, depth); walk(n.more, n, depth + 1); } };
  walk(talk?.topics, null, 1);
}
export function topicIndex(talk) {
  const by = new Map();
  walkTopics(talk, (n, parent) => { if (!by.has(n.id)) by.set(n.id, { n, parent }); });
  return by;
}

export function whenOk(when, ctx, mem) {
  if (!when) return true;
  return when.split(' ').every((k) => {
    const no = k[0] === '!', b = no ? k.slice(1) : k, [key, arg] = b.split(':');
    let v;
    if (key === 'quest') v = !!ctx.quests?.done?.[arg];
    else if (key === 'ativa') v = !!ctx.quests?.active?.[arg];
    else if (key === 'fez') v = !!mem?.asked?.[arg];
    else if (key === 'sabe') { const [who, topic] = arg.split('.'); v = !!ctx.knows?.(who, topic); }
    else if (key === 'nivel') v = (ctx.level || 1) >= (+arg || 1);
    else v = !!ctx.flags?.[key];
    return v !== no;
  });
}

// confere uma conversa escrita à mão (teste automático e editor)
export function checkTalk(talk) {
  const bad = [], ids = new Map();
  if (!talk) return ['sem conversa'];
  walkTopics(talk, (n) => { ids.set(n.id, (ids.get(n.id) || 0) + 1); });
  if (!talk.greet?.length) bad.push('sem saudação');
  else if (!talk.greet.some((g) => !g.when)) bad.push('nenhuma saudação que valha sempre');
  for (const g of talk.greet || []) if (!str(g.text).trim()) bad.push('saudação vazia');
  if (!talk.topics?.length) bad.push('sem assuntos');
  else if (!talk.topics.some((n) => !n.when)) bad.push('nenhum assunto que valha sempre');
  walkTopics(talk, (n, parent, depth) => {
    const at = `"${n.ask || n.id}"`;
    if (!str(n.ask).trim()) bad.push(`${at}: pergunta vazia`);
    if (!str(n.say).trim() && !n.go) bad.push(`${at}: resposta vazia`);
    if (ids.get(n.id) > 1) bad.push(`${at}: id repetido (${n.id})`);
    if (n.go && !ids.has(n.go)) bad.push(`${at}: leva a um assunto que não existe (${n.go})`);
    if (n.go === n.id) bad.push(`${at}: leva a ele mesmo`);
    if (depth > TALK_LIMITS.depth) bad.push(`${at}: fundo demais`);
    if (normalizeWhen(n.when) !== str(n.when)) bad.push(`${at}: condição desconhecida (${n.when})`);
    void parent;
  });
  for (const g of talk.greet || []) if (normalizeWhen(g.when) !== str(g.when)) bad.push(`saudação: condição desconhecida (${g.when})`);
  return [...new Set(bad)];
}
