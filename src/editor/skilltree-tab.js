import { el, num, select, text, check, section, button } from './form.js';
import { normalizeTree, normalizeNode, setSkillTree, ABILITIES, slugId } from '../skilltree/core.js';
import { elementInfo } from '../powers/elements.js';

// ---------------------------------------------------------------------------
// Aba Árvore do editor (F4): monta a árvore de habilidades sem mexer em código nem em JSON.
//   • em cima: as abas da árvore (Combate, Habilidades, Poderes...): renomear, ícone, nova aba, apagar;
//   • à esquerda: os nós da aba escolhida (novo, duplicar, apagar, subir/descer);
//   • à direita: o nó — nome, ícone, texto, ramo, o que ele libera, level, quest e os nós de cima.
// "Aplicar" já mostra no jogo (tecla K); "Salvar" grava assets/skilltree/tree.json (vai junto ao publicar).
// No multiplayer, salvar manda a árvore nova para todas as salas.
// ---------------------------------------------------------------------------
export function createSkillTreeTab(E) {
  const { skillTree, skillTreeUI, quests, powers, say, panel } = E;
  const page = el('div', { style: 'flex-direction:column;min-height:0' });
  const tabsBar = el('div', { style: 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,.08)' });
  const body = el('div', { style: 'flex:1;display:flex;min-height:0' });
  const listEl = el('div', { class: 'ed-list', style: 'width:270px;flex-shrink:0;border-right:1px solid rgba(255,255,255,.08);padding:8px' });
  const formEl = el('div', { style: 'flex:1;min-width:0;overflow:auto;padding:12px 18px' });
  body.append(listEl, formEl);
  page.append(tabsBar, body);

  let data = normalizeTree(null), tabI = 0, sel = 0, dirty = false;
  const saveBtn = button('💾 Salvar árvore', () => save(), 'pri');
  const mark = (v = true) => { dirty = v; saveBtn.textContent = dirty ? '💾 Salvar árvore (alterado)' : '💾 Salvar árvore'; if (v) apply(); };
  const tab = () => data.tabs[tabI];
  const allNodes = () => data.tabs.flatMap((t) => t.nodes.map((n) => ({ n, t })));

  // mostra no jogo na hora (só nesta tela; salvar é que vale para todos)
  function apply() { setSkillTree(JSON.parse(JSON.stringify(data))); }
  function load() {
    data = normalizeTree(JSON.parse(JSON.stringify(skillTree.raw)));
    tabI = Math.min(tabI, data.tabs.length - 1); sel = 0;
    mark(false); render();
  }
  async function save() {
    try {
      // ids repetidos atrapalham os "nós de cima"
      const ids = allNodes().map(({ n }) => n.id), dup = ids.find((id, i) => ids.indexOf(id) !== i);
      if (dup) throw new Error(`id repetido: "${dup}"`);
      say('Salvando árvore...');
      const out = JSON.parse(JSON.stringify(data));
      if (!panel?.post) throw new Error('painel sem servidor');
      const j = await panel.post('/__skilltree', out);
      if (!j.ok) throw new Error(j.error || 'não salvou');
      skillTree.setData(out);
      mark(false);
      say(`Árvore salva ✓ (${ids.length} nós)`, 'ok');
    } catch (e) { say('Erro ao salvar a árvore: ' + e.message, 'err'); }
  }

  // ---------- abas da árvore ----------
  function renderTabs() {
    tabsBar.innerHTML = '';
    tabsBar.append(el('b', { style: 'margin-right:6px' }, 'Abas:'));
    data.tabs.forEach((t, i) => tabsBar.append(el('button', { class: 'ed-tab' + (i === tabI ? ' on' : ''), onclick: () => { tabI = i; sel = 0; render(); } },
      `${t.icon ? t.icon + ' ' : ''}${t.name} (${t.nodes.length})`)));
    tabsBar.append(button('＋ Aba', () => {
      const ids = new Set(data.tabs.map((t) => t.id));
      let id = 'aba', k = 2; while (ids.has(id)) id = 'aba-' + k++;
      data.tabs.push({ id, name: 'Nova aba', icon: '', nodes: [] }); tabI = data.tabs.length - 1; sel = 0; mark(); render();
    }), el('span', { class: 'ed-sp', style: 'flex:1' }), button('👁 Ver no jogo (K)', () => { E.close(); skillTreeUI?.show(tab()?.id); }),
    button('↺ Recarregar do arquivo', () => { if (!dirty || confirm('Descartar o que não foi salvo?')) skillTree.load().then(load); }), saveBtn);
  }

  // ---------- lista de nós ----------
  const nodeName = (n) => n.name || grantLabel(n.grants) || n.id;
  function renderList() {
    listEl.innerHTML = '';
    const t = tab();
    // a aba em si
    const s = section('Esta aba', false);
    s.body.append(
      text(t, 'name', 'Nome', { onChange: () => { mark(); renderTabs(); } }),
      text(t, 'icon', 'Ícone (emoji)', { maxlength: 8, onChange: () => { mark(); renderTabs(); } }),
      text(t, 'id', 'Id', { hint: 'Nome interno da aba (não muda nada no jogo)', onChange: () => mark() }),
      el('div', { style: 'margin-top:6px' }, button('✕ Apagar esta aba', () => {
        if (data.tabs.length <= 1 || !confirm(`Apagar a aba "${t.name}" e os ${t.nodes.length} nós dela?`)) return;
        data.tabs.splice(tabI, 1); tabI = 0; sel = 0; mark(); render();
      }, 'bad')));
    listEl.append(s,
      el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin:8px 0' },
        button('＋ Novo nó', () => add(), 'go'), button('Duplicar', () => { if (t.nodes[sel]) add(t.nodes[sel]); }),
        button('▲', () => move(-1)), button('▼', () => move(1)), button('✕', () => remove(), 'bad')));
    if (!t.nodes.length) listEl.append(el('div', { class: 'ed-empty' }, 'Nenhum nó nesta aba. Crie o primeiro.'));
    t.nodes.forEach((n, i) => listEl.append(el('div', { class: 'ed-item' + (i === sel ? ' on' : ''), onclick: () => { sel = i; renderList(); renderForm(); } },
      el('span', {}, n.icon || '✦'),
      el('span', { style: 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, nodeName(n)),
      el('span', { class: 'ed-sub' }, `Nv ${n.level}`))));
    listEl.append(el('div', { class: 'ed-note', style: 'margin-top:10px' },
      'Cada ramo vira uma coluna na tela. Um nó fica abaixo dos "nós de cima" dele, ligado por uma linha. Quando o level, a quest e os nós de cima batem, o nó brilha e o jogador clica para aprender.'));
  }
  function add(from = null) {
    const t = tab(), ids = new Set(allNodes().map(({ n }) => n.id));
    const base = from ? JSON.parse(JSON.stringify(from)) : { name: 'Nova habilidade', level: 1, branch: t.nodes[sel]?.branch || '', requires: t.nodes[sel] ? [t.nodes[sel].id] : [] };
    let id = slugId(base.name || 'no'), k = 2; while (ids.has(id)) id = slugId(base.name || 'no') + '-' + k++;
    t.nodes.splice(sel + 1, 0, normalizeNode({ ...base, id }));
    sel = Math.min(sel + 1, t.nodes.length - 1);
    mark(); renderList(); renderForm();
  }
  function remove() {
    const t = tab(), n = t.nodes[sel];
    if (!n || !confirm(`Apagar "${nodeName(n)}"?`)) return;
    t.nodes.splice(sel, 1);
    for (const { n: o } of allNodes()) o.requires = o.requires.filter((r) => r !== n.id);
    sel = Math.max(0, sel - 1);
    mark(); renderList(); renderForm();
  }
  function move(d) {
    const t = tab(), j = sel + d;
    if (j < 0 || j >= t.nodes.length) return;
    [t.nodes[sel], t.nodes[j]] = [t.nodes[j], t.nodes[sel]]; sel = j;
    mark(); renderList();
  }

  // ---------- o que o nó libera ----------
  function grantOptions() {
    const out = [['', '— nada (só um passo da árvore)']];
    for (const [k, a] of Object.entries(ABILITIES)) out.push(['ability:' + k, `${a.icon} Habilidade: ${a.name}`]);
    for (const s of [1, 2, 3]) out.push(['slot:' + s, `🔑 Poder da tecla ${s} do elemento do personagem`]);
    for (const p of powers?.list || []) out.push(['power:' + p.id, `${p.icon || '✦'} Poder: ${p.name} (${elementInfo(p.element).name}, tecla ${p.slot})`]);
    return out;
  }
  function grantLabel(g) { return grantOptions().find(([v]) => v === g)?.[1]?.replace(/^\S+ /, '') || ''; }

  // ---------- formulário ----------
  function renderForm() {
    formEl.innerHTML = '';
    const t = tab(), n = t.nodes[sel];
    if (!n) { formEl.append(el('div', { class: 'ed-empty' }, 'Escolha ou crie um nó na lista ao lado.')); return; }
    const touch = () => { mark(); renderList(); };

    const g = section('O que é', true);
    const desc = el('textarea', { rows: 3, style: 'width:100%;box-sizing:border-box;background:rgba(255,255,255,.06);color:#fff;border:1px solid rgba(255,255,255,.13);border-radius:6px;padding:6px;font:13px system-ui,sans-serif' });
    desc.value = n.desc; desc.addEventListener('input', () => { n.desc = desc.value; mark(); });
    const branches = [...new Set(t.nodes.map((x) => x.branch).filter(Boolean))];
    const dl = el('datalist', { id: 'sk-branches' }, branches.map((b) => el('option', { value: b })));
    const branchRow = text(n, 'branch', 'Ramo', { hint: 'Nome da coluna onde o nó aparece (ex.: Movimento, Ataque). Vazio = o mesmo ramo do nó de cima.', onChange: touch });
    branchRow.querySelector('input').setAttribute('list', 'sk-branches');
    const idRow = text(n, 'id', 'Id', { hint: 'Nome interno, único na árvore toda. Os outros nós usam o id em "nós de cima".' });
    g.body.append(
      text(n, 'name', 'Nome', { placeholder: 'vazio = nome do poder/habilidade', maxlength: 80, onChange: touch }),
      text(n, 'icon', 'Ícone (emoji)', { placeholder: 'vazio = ícone do poder', maxlength: 8, onChange: touch }),
      el('div', { class: 'ed-row', style: 'align-items:flex-start' }, el('label', { class: 'ed-lbl' }, 'Texto'), el('div', { class: 'ed-ctl' }, desc)),
      branchRow, dl,
      select(n, 'grants', 'Libera', grantOptions(), { hint: 'O que o jogador ganha quando o nó acende. "Tecla N" é o poder daquela tecla do elemento sorteado do personagem.', onChange: touch }),
      idRow,
    );
    // trocar o id (ao sair do campo): quem dependia do id antigo passa a usar o novo
    const idInput = idRow.querySelector('input');
    let before = n.id;
    idInput.addEventListener('change', () => {
      n.id = slugId(n.id); idInput.value = n.id;
      for (const { n: o } of allNodes()) o.requires = o.requires.map((r) => (r === before ? n.id : r));
      before = n.id; touch();
    });

    const r = section('Quando libera', true);
    const questOpts = [['', '— nenhuma'], ...(quests?.defs || []).map((q) => [q.id, q.title])];
    const stepRow = num(n, 'step', 'Objetivo da quest', { min: 0, step: 1, hint: '0 = a quest precisa ser entregue. 1, 2, 3... = libera no meio da quest, quando o jogador chega nesse objetivo.', onChange: () => mark() });
    r.body.append(
      num(n, 'level', 'Level mínimo', { min: 1, max: 999, step: 1, onChange: () => { mark(); renderList(); } }),
      select(n, 'quest', 'Quest', questOpts, { hint: 'Quest que precisa ter sido feita (ou chegado no objetivo abaixo).', onChange: () => mark() }),
      stepRow,
      check(n, 'auto', 'Aprende sozinho', { hint: 'Desligado (normal): quando fica disponível o nó brilha e o jogador clica para aprender. Ligado: aprende sozinho (ex.: o 1º poder no meio do tutorial).', onChange: () => mark() }));
    // nós de cima (as linhas da árvore)
    const req = el('div', { style: 'margin-top:8px' }, el('div', { class: 'ed-sub', style: 'margin-bottom:4px' }, 'Nós de cima (precisam estar liberados antes; a linha da árvore sai deles):'));
    const others = allNodes().filter(({ n: o }) => o !== n);
    if (!others.length) req.append(el('div', { class: 'ed-sub' }, '(nenhum outro nó ainda)'));
    for (const { n: o, t: ot } of others) {
      const cb = el('input', { type: 'checkbox' });
      cb.checked = n.requires.includes(o.id);
      cb.addEventListener('change', () => { n.requires = cb.checked ? [...n.requires, o.id] : n.requires.filter((x) => x !== o.id); mark(); });
      req.append(el('label', { class: 'ed-row', style: 'cursor:pointer' }, cb, el('span', {}, `${o.icon || '✦'} ${nodeName(o)}`),
        el('span', { class: 'ed-sub' }, ot === t ? (o.branch ? '· ' + o.branch : '') : `· aba ${ot.name}`)));
    }
    r.body.append(req);
    formEl.append(g, r, el('div', { class: 'ed-note' }, 'Habilidade que nenhum nó libera fica liberada para todos. Poder sem nó segue a regra antiga (painel → Desbloqueio).'));
  }

  function render() { renderTabs(); renderList(); renderForm(); }

  return {
    page,
    onShow() { if (!dirty) load(); },
    onEditorClose() { if (dirty) say('Árvore com mudanças não salvas', 'err'); },
  };
}
