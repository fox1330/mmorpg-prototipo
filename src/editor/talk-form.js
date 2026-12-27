import { el, text, section, button } from './form.js';
import { TALK_LIMITS as L, WHEN_OPTIONS, normalizeTalk, walkTopics } from '../dialogue/data.js';
import { createConversation, makeContext } from '../dialogue/engine.js';
import { createTalkMemory } from '../dialogue/memory.js';

// ---------------------------------------------------------------------------
// Conversa do NPC no editor (aba NPCs): papel, saudações, assuntos com as respostas e as opções que cada
// resposta abre, despedidas e um teste ali mesmo. Mexe direto em n.talk (src/dialogue/data.js explica o formato).
//   box.append(talkSection(n, { touch, quests }))    quests: [{ id, title }] para "só depois da quest"
// Vazio = o NPC usa as frases de reserva (src/dialogue/common.js) e as falas soltas dele.
// ---------------------------------------------------------------------------
const BOX = 'width:100%;box-sizing:border-box;background:rgba(255,255,255,.06);color:#fff;border:1px solid rgba(255,255,255,.13);border-radius:6px;padding:6px;font:13px system-ui,sans-serif';
const CARD = 'margin:5px 0;border:1px solid rgba(255,255,255,.1);border-radius:7px;background:rgba(255,255,255,.025)';

export function talkSection(n, { touch, quests = [] }) {
  const sec = section('Conversa (saudações e opções do jogador)', true);
  const body = el('div', {});
  const T = () => (n.talk ||= {});
  const opened = new Set(); // assuntos abertos (continuam abertos quando a lista é refeita)

  const area = (value, rows, max, placeholder, on) => {
    const t = el('textarea', { rows, maxlength: max, placeholder, style: BOX + ';resize:vertical;flex:1;min-width:0' });
    t.value = value || '';
    t.addEventListener('input', () => { on(t.value); touch(); });
    return t;
  };
  const line = (value, max, placeholder, on) => {
    const t = el('input', { type: 'text', maxlength: max, placeholder, style: BOX });
    t.value = value || '';
    t.addEventListener('input', () => { on(t.value); touch(); });
    return t;
  };
  const pick = (value, options, title, on) => {
    const s = el('select', { title, style: 'flex:none;width:150px' });
    const all = options.some(([v]) => v === value) ? options : [...options, [value, 'Condição: ' + value]];
    for (const [v, label] of all) { const o = el('option', { value: v }, label); if (v === value) o.selected = true; s.append(o); }
    s.addEventListener('change', () => { on(s.value); touch(); });
    return s;
  };
  const whens = [...WHEN_OPTIONS, ...quests.map((q) => ['quest:' + q.id, 'Depois da quest: ' + q.title])];
  const whenPick = (o) => pick(o.when || '', whens, 'Quando isto aparece', (v) => { if (v) o.when = v; else delete o.when; });
  const row = (...kids) => el('div', { style: 'display:flex;gap:6px;align-items:center;margin-top:6px;flex-wrap:wrap' }, ...kids);
  const mini = (label, title, fn, dis = false) => { const b = button(label, (e) => { e.preventDefault(); e.stopPropagation(); fn(); }); b.title = title; b.style.padding = '2px 8px'; b.disabled = dis; return b; };
  const label = (t) => el('div', { class: 'ed-note', style: 'margin-top:7px' }, t);

  function topicCard(list, i, depth) {
    const o = list[i], d = el('details', { style: CARD });
    d.open = opened.has(o);
    d.addEventListener('toggle', () => { if (d.open) opened.add(o); else opened.delete(o); });
    const head = el('span', {}), kids = () => (o.more?.length ? `  (${o.more.length} ${o.more.length > 1 ? 'opções' : 'opção'})` : '');
    const title = () => { head.textContent = (o.ask || '(sem pergunta)') + kids(); };
    title();
    const swap = (k) => { [list[i], list[k]] = [list[k], list[i]]; touch(); draw(); };
    d.append(el('summary', { style: 'cursor:pointer;padding:6px 9px' }, head));
    const names = [['', 'Mostra as opções desta resposta']]; walkTopics(n.talk, (x) => { if (x !== o && x.id) names.push([x.id, 'Segue em: ' + x.ask.slice(0, 40)]); });
    const inner = el('div', { style: 'padding:2px 9px 9px' },
      label('O jogador diz:'), line(o.ask, L.ask, 'Ex.: Como é a vida por aqui?', (v) => { o.ask = v; title(); }),
      label('O NPC responde (linha em branco = próxima fala):'), area(o.say, 3, L.say, 'A resposta', (v) => { o.say = v; }),
      label('Se já perguntaram isso em outra conversa (opcional):'), area(o.again, 1, L.say, 'Vazio = a mesma resposta', (v) => { if (v.trim()) o.again = v; else delete o.again; }),
      row(whenPick(o),
        pick(String(Math.sign(o.mood || 0)), [['0', 'Não muda a simpatia'], ['1', 'O NPC gosta de ouvir'], ['-1', 'O NPC não gosta']], 'Muda o jeito como ele trata o jogador', (v) => { if (+v) o.mood = +v; else delete o.mood; }),
        pick(o.go || '', names, 'O que vem depois da resposta', (v) => { if (v) o.go = v; else delete o.go; })),
      row(mini('▲', 'Subir', () => swap(i - 1), i === 0), mini('▼', 'Descer', () => swap(i + 1), i === list.length - 1),
        mini('🗑 Excluir', 'Exclui este assunto e as opções dele', () => { list.splice(i, 1); touch(); draw(); }),
        depth < L.depth ? mini('＋ Opção que esta resposta abre', 'O jogador pode continuar o assunto', () => { add(o.more ||= []); opened.add(o); draw(); }, (o.more?.length || 0) >= L.topics) : ''));
    if (o.more?.length) { const sub = el('div', { style: 'margin:8px 0 0 10px;padding-left:9px;border-left:2px solid rgba(217,180,92,.45)' }); o.more.forEach((_, k) => sub.append(topicCard(o.more, k, depth + 1))); inner.append(sub); }
    d.append(inner);
    return d;
  }
  function add(list) { const o = { ask: '', say: '' }; list.push(o); opened.add(o); touch(); }

  // ---------- teste: a conversa de verdade, sem sair do editor (não mexe na memória do jogador) ----------
  function tester() {
    const out = el('div', { style: CARD + ';padding:9px;display:none' });
    let c = null, mem = null;
    const show = () => {
      const v = c.view; out.replaceChildren(el('b', { style: 'color:#f3dc9a' }, n.name), el('div', { style: 'margin:4px 0 8px;white-space:pre-line' }, v.text));
      const act = (r) => { if (r?.close) { out.replaceChildren(el('i', {}, r.bye || 'Fim.')); c = null; } else show(); };
      if (!v.options.length) out.append(button('Continuar', () => act(c.advance())));
      v.options.forEach((o, i) => { const b = button(`${i + 1}. ${o.label}`, () => act(c.pick(i))); b.style.cssText = 'display:block;width:100%;text-align:left;margin-top:3px'; out.append(b); });
    };
    const btn = button('▶ Testar a conversa', () => {
      if (c) { c = null; out.style.display = 'none'; return; }
      mem ||= createTalkMemory().of('teste', n.id || 'novo');
      c = createConversation({ name: n.name, talk: normalizeTalk(n.talk), lines: n.lines, ctx: makeContext({ name: 'Fulano', hour: 10, knows: () => true }, mem), mem });
      out.style.display = 'block'; show();
    });
    return el('div', { style: 'margin-top:8px' }, btn, out);
  }

  function draw() {
    const t = T();
    body.replaceChildren(el('div', { class: 'ed-note' }, 'O NPC cumprimenta (a saudação que combina com o momento) e o jogador escolhe do que falar. Quests e loja entram sozinhas como opções em destaque. Pode usar {name} (nome do jogador). Assunto sem pergunta ou sem resposta não é salvo.'),
      text(t, 'role', 'Papel (embaixo do nome)', { onChange: touch, maxlength: L.role, placeholder: 'Ex.: Padeira da vila' }));
    const gs = (t.greet ||= []);
    body.append(label(`Saudações (${gs.length})`));
    gs.forEach((g, i) => body.append(el('div', { style: 'display:flex;gap:6px;margin-top:5px;align-items:flex-start' }, whenPick(g), area(g.text, 1, L.greet, 'O que ele diz ao ser chamado', (v) => { g.text = v; }), mini('✕', 'Excluir', () => { gs.splice(i, 1); touch(); draw(); }))));
    body.append(row(mini('＋ Saudação', 'Nova saudação', () => { gs.push({ text: '' }); touch(); draw(); }, gs.length >= L.greets)));
    const tp = (t.topics ||= []);
    body.append(label(`Assuntos que o jogador pode puxar (${tp.length})`));
    tp.forEach((_, i) => body.append(topicCard(tp, i, 1)));
    body.append(row(mini('＋ Assunto', 'Novo assunto', () => { add(tp); draw(); }, tp.length >= L.topics)));
    body.append(label('Pergunta que faz ele contar uma das falas soltas (seção Falas):'), line(t.chat, L.ask, 'E as novidades, tem alguma?', (v) => { if (v.trim()) t.chat = v; else delete t.chat; }),
      label('Despedidas (uma por linha):'), area((t.bye || []).join('\n'), 2, 1500, 'Até mais.', (v) => { t.bye = v.split('\n').map((s) => s.trim()).filter(Boolean); }), tester());
  }
  draw();
  sec.body.append(body);
  return sec;
}
