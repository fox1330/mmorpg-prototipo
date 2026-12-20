import { el, num, check, select, text, section, button } from './form.js';
import { normalizeQuest, objectiveText, rewardText, ACTIONS, TARGET_GROUPS } from '../quests/core.js';
import { ECONOMY } from '../economy/index.js';
import { createPlacer } from './placer.js';
import { listTargets, targetName, legacyTarget } from '../quests/targets.js';
import { summonFields } from './summon-fields.js';

// ---------------------------------------------------------------------------
// Aba Quests do editor: cria e edita as quests sem mexer em código nem em JSON.
//   • lista à esquerda (nova, duplicar, apagar) e formulário à direita;
//   • Geral: título, quem dá, quem recebe, nível, quests que precisam vir antes, repetível;
//   • Textos que o NPC fala (oferecer · ainda não terminou · entregou);
//   • Objetivos: matar · falar com alguém · ir até um lugar · coletar itens (lugares escolhidos
//     clicando no mapa, igual aos pontos das criaturas);
//   • Recompensas: XP, pontos de atributo, dinheiro, vida e essência cheias.
//   • Invocar criaturas: cada objetivo pode fazer criaturas de verdade surgirem quando passa a valer.
// "Salvar quests" grava assets/quests/quests.json (o mesmo arquivo do editor de JSON do painel dev).
// ---------------------------------------------------------------------------
const TYPES = [['kill', '⚔ Derrotar'], ['talk', '💬 Falar com alguém'], ['goto', '🚩 Ir até um lugar'], ['collect', '🌿 Coletar itens'], ['action', '🥊 Fazer uma ação de combate']];
const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'quest';

export function createQuestTab(E) {
  const { quests, npcs, creatures, api, say, panel } = E;
  const placer = createPlacer(E);
  const page = el('div', { style: 'flex-direction:row;min-height:0' });
  const listEl = el('div', { class: 'ed-list', style: 'width:260px;flex-shrink:0;border-right:1px solid rgba(255,255,255,.08);padding:8px' });
  const formEl = el('div', { style: 'flex:1;min-width:0;overflow:auto;padding:12px 18px' });
  page.append(listEl, formEl);

  let list = [];
  let sel = 0;
  let dirty = false;
  const saveBtn = button('💾 Salvar quests', () => save(), 'pri');
  saveBtn.disabled = true;
  const mark = (v = true) => { dirty = v; saveBtn.disabled = !dirty; saveBtn.textContent = dirty ? '💾 Salvar quests (alterado)' : '💾 Salvar quests'; };

  const npcNames = () => (npcs?.defs || []).map((n) => n.name);
  const npcOptions = (extra = []) => [...extra, ...npcNames().map((n) => [n, n])];

  function load() {
    list = (quests?.raw?.quests || []).map((q, i) => normalizeQuest(q, i));
    sel = Math.min(sel, Math.max(0, list.length - 1));
    mark(false);
    renderList(); renderForm();
  }
  async function save() {
    try {
      say('Salvando quests...');
      const clean = list.map((q) => {
        const o = JSON.parse(JSON.stringify(q));
        if (o.turnIn === o.giver) delete o.turnIn;
        return o;
      });
      const data = { version: 1, quests: clean };
      if (!panel?.post) throw new Error('painel sem servidor');
      const j = await panel.post('/__quests', data);
      if (!j.ok) throw new Error(j.error || 'não salvou');
      if (!E.MP) quests.setData(data); // multiplayer: o servidor manda para todos
      mark(false);
      say(`${clean.length} quests salvas ✓`, 'ok');
    } catch (e) { say('Erro ao salvar quests: ' + e.message, 'err'); }
  }

  // ---------- lista ----------
  function renderList() {
    listEl.innerHTML = '';
    listEl.append(
      el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px' },
        button('＋ Nova quest', () => add(), 'go'), button('Duplicar', () => { if (list[sel]) add(list[sel]); }), button('✕', () => remove(), 'bad')),
      saveBtn);
    if (!list.length) listEl.append(el('div', { class: 'ed-empty' }, 'Nenhuma quest. Crie a primeira.'));
    list.forEach((q, i) => listEl.append(el('div', { class: 'ed-item' + (i === sel ? ' on' : ''), onclick: () => { sel = i; renderList(); renderForm(); } },
      el('span', { style: 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, q.title),
      q.enabled ? null : el('span', { class: 'tag' }, 'off'),
      el('span', { class: 'ed-sub' }, q.giver))));
  }
  function add(from = null) {
    const ids = new Set(list.map((q) => q.id));
    const title = from ? from.title + ' (cópia)' : 'Nova quest';
    let id = slug(title), k = 2;
    while (ids.has(id)) id = slug(title) + '-' + k++;
    const base = from ? JSON.parse(JSON.stringify(from)) : { giver: npcNames()[0] || 'Seu Joaquim', objectives: [{ type: 'kill', target: 'animal:sheep', kind: 'animal', name: 'Ovelha', count: 3 }], rewards: { xp: 100 } };
    list.push(normalizeQuest({ ...base, id, title }, list.length));
    sel = list.length - 1;
    mark(); renderList(); renderForm();
  }
  function remove() {
    const q = list[sel];
    if (!q || !confirm(`Apagar a quest "${q.title}"?`)) return;
    list.splice(sel, 1);
    for (const o of list) o.requires = o.requires.filter((r) => r !== q.id);
    sel = Math.max(0, sel - 1);
    mark(); renderList(); renderForm();
  }

  const area = (obj, key, rows = 3) => {
    const ta = el('textarea', { rows, style: 'width:100%;box-sizing:border-box;background:rgba(255,255,255,.06);color:#fff;border:1px solid rgba(255,255,255,.13);border-radius:6px;padding:6px;font:13px system-ui,sans-serif' });
    ta.value = obj[key] || '';
    ta.addEventListener('input', () => { obj[key] = ta.value; mark(); });
    return ta;
  };
  const field = (label, ...kids) => el('div', { style: 'margin:6px 0' }, el('div', { class: 'ed-sub', style: 'margin-bottom:2px' }, label), ...kids);

  // ---------- formulário ----------
  function renderForm() {
    formEl.innerHTML = '';
    const q = list[sel];
    if (!q) { formEl.append(el('div', { class: 'ed-empty' }, 'Crie uma quest na lista ao lado.')); return; }
    const touch = () => mark();

    // Geral
    const g = section('Geral', true);
    const warn = el('div', { class: 'ed-note', style: 'color:#ffcf8a' });
    const drawWarn = () => {
      const npc = (npcs?.defs || []).find((n) => n.name.toLowerCase() === q.giver.toLowerCase());
      warn.textContent = npc && Array.isArray(npc.quests) && !npc.quests.includes(q.id)
        ? `⚠ ${npc.name} tem uma lista própria de quests (aba NPCs) que não inclui esta. Marque-a lá para ele oferecer.` : '';
    };
    const turn = { v: q.turnIn === q.giver ? '' : q.turnIn };
    g.body.append(
      text(q, 'title', 'Título', { maxlength: 60, onChange: () => { mark(); renderListSoft(); } }),
      text(q, 'id', 'Código (id)', { maxlength: 40, hint: 'Nome interno único. Não mude se já tem jogador com esta quest.', onChange: (v) => { q.id = slug(v); mark(); } }),
      select(q, 'giver', 'Quem dá', npcOptions(), { onChange: () => { if (!turn.v) q.turnIn = q.giver; mark(); renderListSoft(); drawWarn(); } }),
      select(turn, 'v', 'Quem recebe', npcOptions([['', '(o mesmo que dá)']]), { onChange: (v) => { q.turnIn = v || q.giver; mark(); } }),
      warn,
      num(q, 'level', 'Nível mínimo', { min: 1, max: 100, step: 1, onChange: touch }),
      check(q, 'repeatable', 'Pode repetir', { onChange: touch }),
      check(q, 'enabled', 'Ativa', { onChange: () => { mark(); renderListSoft(); }, hint: 'Desligada: ninguém consegue pegar' }),
      check(q, 'ordered', 'Em ordem (tutorial)', { onChange: () => { mark(); renderForm(); }, hint: 'Um objetivo de cada vez: só o da vez conta. Objetivos com instrução mostram o cartão de lição na tela.' }),
      check(q, 'skippable', 'Dá para pular', { onChange: touch, hint: 'Falando com o aldeão a pessoa pode pular: conta como feita, sem recompensa.' }),
      select(q, 'startScene', 'Começa depois da cutscene', sceneOptions('(nenhuma: só falando com o aldeão)'), { onChange: touch }));
    drawWarn();
    // quests que precisam vir antes
    const others = list.filter((o) => o !== q);
    if (others.length) {
      const box = el('div', { style: 'display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:4px' });
      for (const o of others) {
        const row = { v: q.requires.includes(o.id) };
        const c = check(row, 'v', '', { onChange: (v) => { q.requires = v ? [...new Set([...q.requires, o.id])] : q.requires.filter((r) => r !== o.id); mark(); } });
        const lab = el('label', { style: 'display:flex;gap:5px;align-items:center;font-size:12px' }, c.querySelector('input'), o.title);
        box.append(lab);
      }
      g.body.append(field('Precisa ter concluído antes:', box));
    }

    // Textos
    const t = section('O que o NPC fala', true);
    t.body.append(field('Ao oferecer a quest', area(q, 'offer')), field('Enquanto não terminou', area(q, 'progress', 2)), field('Ao entregar', area(q, 'done')));

    // Objetivos
    const o = section('Objetivos (todos precisam ser cumpridos)', true);
    const objBox = el('div');
    const drawObjs = () => {
      objBox.innerHTML = '';
      q.objectives.forEach((ob, i) => objBox.append(objCard(q, ob, i, drawObjs)));
      const sel2 = el('select', { style: 'flex:0 0 auto;min-width:190px' }, TYPES.map(([v, tx]) => el('option', { value: v }, tx)));
      objBox.append(el('div', { style: 'display:flex;gap:8px;margin-top:6px' }, sel2,
        button('＋ Adicionar objetivo', () => {
          const type = sel2.value;
          q.objectives.push(type === 'kill' ? { type, target: 'animal:sheep', kind: 'animal', name: 'Ovelha', count: 3, label: '' }
            : type === 'talk' ? { type, npc: npcNames()[0] || '', count: 1, label: '' }
            : type === 'goto' ? { type, x: 0, z: 0, r: 6, count: 1, label: 'Lugar marcado' }
            : type === 'action' ? { type, action: 'light', target: '', count: 3, label: '' }
            : { type, item: 'Item', spots: [], r: 1.6, count: 1, label: '' });
          mark(); drawObjs();
        }, 'go')));
    };
    drawObjs();
    o.body.append(objBox);

    // Recompensas
    const r = section('Recompensas', true);
    const sum = el('div', { class: 'ed-note' });
    const drawSum = () => { sum.textContent = 'Ao entregar: ' + rewardText(q.rewards); };
    r.body.append(
      num(q.rewards, 'xp', 'XP', { min: 0, max: 5000, step: 10, onChange: () => { mark(); drawSum(); } }),
      num(q.rewards, 'money', `Dinheiro (${ECONOMY.symbol})`, { min: 0, max: 5000, step: 5, onChange: () => { mark(); drawSum(); } }),
      num(q.rewards, 'points', 'Pontos de atributo', { min: 0, max: 20, step: 1, onChange: () => { mark(); drawSum(); } }),
      check(q.rewards, 'heal', 'Vida cheia', { onChange: () => { mark(); drawSum(); } }),
      check(q.rewards, 'essence', 'Essência cheia', { onChange: () => { mark(); drawSum(); } }),
      sum);
    drawSum();

    formEl.append(g, t, o, r,
      el('div', { style: 'margin-top:10px' }, button('{ } Editar o JSON bruto (avançado)', () => { E.close(); quests.actions.edit(); })));
  }
  function renderListSoft() {
    const it = listEl.querySelectorAll('.ed-item')[sel];
    if (it) { it.children[0].textContent = list[sel].title; it.lastChild.textContent = list[sel].giver; }
  }

  // escolha do alvo de "derrotar": todos os tipos de criatura do jogo, agrupados, cada um com seu id
  function setTarget(ob, id, groups) {
    ob.target = id;
    ob.name = id.endsWith('*') || id === 'any' ? '' : targetName(id, groups);
    ob.kind = id.split(':')[0];
  }
  function targetSelect(ob, onChange) {
    const groups = listTargets({ npcs, creatures });
    if (!ob.target) setTarget(ob, legacyTarget(ob, groups), groups); // quest antiga (tipo + nome)
    const s = el('select', { style: 'width:100%' }, groups.map((g) => el('optgroup', { label: g.group },
      g.items.map((t) => el('option', { value: t.id }, `${t.name}${t.note ? ` (${t.note})` : ''}  ·  ${t.id}`)))));
    s.value = ob.target;
    if (s.value !== ob.target) { s.prepend(el('option', { value: ob.target }, `${ob.name || ob.target} (não existe mais)`)); s.value = ob.target; }
    s.addEventListener('change', () => { setTarget(ob, s.value, groups); onChange(); });
    const hint = el('div', { class: 'ed-sub' }, `Conta para quem estiver a até ${quests?.settings?.killRange ?? 40} m quando ela morrer. Criaturas e bosses novos aparecem aqui sozinhos depois de salvos.`);
    return el('div', { class: 'ed-row' }, el('span', { class: 'ed-lbl' }, 'Derrotar'), el('div', { class: 'ed-ctl', style: 'flex-direction:column;align-items:stretch;gap:4px' }, s, hint));
  }

  const sceneOptions = (none) => [['', none], ...(E.cutscenes?.data?.scenes || []).map((s) => [s.id, s.name])];
  // campos de tutorial (valem para qualquer tipo de objetivo)
  function lessonFields(ob, re) {
    for (const k of ['tip', 'praise', 'scene']) ob[k] ??= '';
    return [
      ...(ob.type === 'goto' ? [] : [text(ob, 'label', 'Título da lição', { maxlength: 60, onChange: re, hint: 'Vazio = texto automático' })]),
      text(ob, 'tip', 'Instrução na tela', { maxlength: 400, onChange: re, hint: 'Aparece enquanto este é o objetivo da vez (quest em ordem). Teclas: {light} {heavy} {dodge} {parry} {grab} {lock} {power1} {move} {guide}' }),
      text(ob, 'praise', 'Ao cumprir', { maxlength: 80, onChange: re, hint: 'Vazio = "Muito bem!"' }),
      check(ob, 'with', 'Junto com o anterior', { onChange: re, hint: 'Vale ao mesmo tempo que o objetivo de cima: vira uma lista na tela' }),
      select(ob, 'scene', 'Cutscene antes dele', sceneOptions('(nenhuma)'), { onChange: re }),
    ];
  }
  // um objetivo
  function objCard(q, ob, i, redraw) {
    const touch = () => mark();
    const head = el('div', { class: 'ed-card-h' },
      el('span', { style: 'flex:1' }, TYPES.find(([v]) => v === ob.type)?.[1] || ob.type),
      el('span', { class: 'ed-sub', style: 'font-weight:400' }, objectiveText(ob, 0)),
      el('button', { class: 'ed-mini', title: 'Subir', onclick: () => { if (i > 0) { q.objectives.splice(i - 1, 0, q.objectives.splice(i, 1)[0]); mark(); redraw(); } } }, '↑'),
      el('button', { class: 'ed-mini', title: 'Descer', onclick: () => { if (i < q.objectives.length - 1) { q.objectives.splice(i + 1, 0, q.objectives.splice(i, 1)[0]); mark(); redraw(); } } }, '↓'),
      el('button', { class: 'ed-mini', title: 'Remover', onclick: () => { q.objectives.splice(i, 1); mark(); redraw(); } }, '✕'));
    const card = el('div', { class: 'ed-card' }, head);
    const re = () => { head.children[1].textContent = objectiveText(ob, 0); touch(); };
    if (ob.type === 'kill') {
      card.append(targetSelect(ob, re), num(ob, 'count', 'Quantidade', { min: 1, max: 100, step: 1, onChange: re }));
    } else if (ob.type === 'talk') {
      card.append(select(ob, 'npc', 'Falar com', npcOptions(), { onChange: re }));
    } else if (ob.type === 'goto') {
      card.append(text(ob, 'label', 'Nome do lugar', { maxlength: 40, onChange: re }), num(ob, 'x', 'X', { step: 0.5, onChange: touch }), num(ob, 'z', 'Z', { step: 0.5, onChange: touch }),
        num(ob, 'r', 'Raio (m)', { min: 1, max: 60, step: 0.5, onChange: touch }),
        el('div', { class: 'ed-row' }, el('span', { class: 'ed-lbl' }), el('div', { class: 'ed-ctl' },
          button('📍 Escolher no mapa (câmera livre)', () => pick(`Lugar: ${ob.label}`, ob.r, ({ x, z }) => { ob.x = x; ob.z = z; mark(); }), 'go'))));
    } else if (ob.type === 'action') {
      card.append(select(ob, 'action', 'Ação', Object.entries(ACTIONS), { onChange: re }),
        select(ob, 'target', 'Em quem', [['', '(qualquer um)'], ['training:bag', 'Sacos de pancada'], ['training:striker', 'Bonecos que atacam'], ['training:rival', 'Adversário de treino'], ['training:*', 'Qualquer equipamento de treino'], ...Object.entries(TARGET_GROUPS)], { onChange: re }),
        num(ob, 'count', 'Quantas vezes', { min: 1, max: 100, step: 1, onChange: re }));
    } else {
      const spots = el('div');
      const drawSpots = () => {
        spots.innerHTML = '';
        ob.spots.forEach((s, k) => spots.append(el('div', { class: 'ed-row' },
          el('span', { class: 'ed-sub', style: 'flex:1' }, `Lugar ${k + 1}: ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`),
          el('button', { class: 'ed-mini', onclick: () => { ob.spots.splice(k, 1); ob.count = Math.min(ob.count, Math.max(1, ob.spots.length)); mark(); redraw(); } }, '✕'))));
      };
      card.append(text(ob, 'item', 'Item', { maxlength: 30, onChange: re }),
        num(ob, 'count', 'Quantos precisa', { min: 1, max: 50, step: 1, onChange: re, hint: 'No máximo a quantidade de lugares' }),
        num(ob, 'r', 'Raio de pegar (m)', { min: 0.5, max: 10, step: 0.1, onChange: touch }),
        el('div', { class: 'ed-sub', style: 'margin:6px 0 2px' }, 'Lugares onde o item aparece:'), spots,
        el('div', { class: 'ed-row' }, button('📍 Adicionar lugar clicando no mapa', () => pick(`Item: ${ob.item}`, ob.r, ({ x, z }) => { ob.spots.push({ x, z }); ob.count = Math.max(1, Math.min(ob.count, ob.spots.length)); mark(); }), 'go')));
      drawSpots();
    }
    if (q.ordered) card.append(...lessonFields(ob, re));
    card.append(summonFields(ob, 'spawn', { E, onChange: touch, pick,
      hint: q.ordered ? 'Surgem quando este objetivo vira o da vez (o primeiro: ao aceitar a quest).' : 'Surgem ao aceitar a quest (todos os objetivos valem juntos).' }));
    return card;
  }

  // escolhe um ponto no mapa e volta para esta aba
  function pick(label, radius, onPlace) {
    placer.start({ label, radius, onPlace, back: () => { E.open(); E.select('quests'); renderForm(); } });
  }

  return {
    page,
    onShow() { if (!dirty || !list.length) load(); else { renderList(); renderForm(); } },
  };
}
