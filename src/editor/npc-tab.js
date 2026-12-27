import * as THREE from 'three';
import { smoothGL } from '../look/smooth-gl.js';
import { el, num, check, select, text, color, section, button } from './form.js';
import { buildNpcModel } from '../npcs.js';
import { normalizeNpc, MODES, HATS, BUILDS } from '../npcdata/index.js';
import { terrainHeight } from '../terrain.js';
import { SHOPS } from '../shop/items.js';
import { talkSection } from './talk-form.js';
import { createPlacer } from './placer.js';
import { createModelLookEditor } from './model-look.js';
import { createModelSkin } from '../modelskin/skin.js';
import { NPC_SLOTS } from '../modelskin/defaults.js';

// ---------------------------------------------------------------------------
// Aba NPCs do editor: cria e edita os aldeões do jogo.
//   • Aparência: cores, chapéu, tamanho, saia/avental — com pré-visualização girando ao lado;
//   • Modelo importado (opcional): FBX/GLB/GLTF/OBJ + qual animação é cada estado (parado, andando,
//     conversando, no ar...) — o mesmo bloco da aba Criaturas do jogo (editor/model-look.js);
//   • Movimento: anda pelo vilarejo (caminhos, casas, dorme) · anda por aí perto de um ponto ·
//     sempre parado no ponto (ponto = onde o jogador está agora, ou digitado);
//   • Conversa: saudações, assuntos com as respostas e as opções que elas abrem (talk-form.js);
//   • Falas soltas (uma por linha), que ele conta quando o jogador puxa papo;
//   • Quests: marca quais quests ele dá e recebe. As quests em si são feitas no editor de quests
//     do jogo (botão "Abrir editor de quests").
// "Salvar NPCs" grava em assets/creatures/npcs.json no servidor e todos os NPCs são refeitos.
// ---------------------------------------------------------------------------
export function createNpcTab(E) {
  const { npcs, quests, api, say, player } = E;
  const placer = createPlacer(E);
  const page = el('div', { style: 'flex-direction:row;min-height:0' });
  const listEl = el('div', { class: 'ed-list', style: 'width:250px;flex-shrink:0;border-right:1px solid rgba(255,255,255,.08);padding:8px' });
  const formEl = el('div', { style: 'flex:1;min-width:0;overflow:auto;padding:12px 18px' });
  page.append(listEl, formEl);

  let list = [];     // cópia de trabalho (NPCs normalizados)
  let sel = 0;
  let dirty = false;
  const mark = (v = true) => { dirty = v; saveBtn.disabled = !dirty; saveBtn.textContent = dirty ? '💾 Salvar NPCs (alterado)' : '💾 Salvar NPCs'; };
  const saveBtn = button('💾 Salvar NPCs', () => save(), 'pri');
  // modelo importado: o formulário redesenha quando o arquivo termina de carregar
  const ml = createModelLookEditor(E, { onChange: () => mark(), onModel: (look, fit) => { if (fit && pskin) pskin.applyLook(); else rebuildPreview(); } });
  const redraw = () => { const k = formEl.scrollTop; renderForm(); formEl.scrollTop = k; };
  saveBtn.disabled = true;

  function load() {
    list = JSON.parse(JSON.stringify(npcs.defs));
    sel = Math.min(sel, Math.max(0, list.length - 1));
    mark(false);
    renderList(); renderForm();
  }
  async function save() {
    try {
      for (const n of list) if (n.look) await ml.commit(n.look); // arquivos novos do modelo primeiro
      say('Salvando NPCs...');
      const saved = await api.saveNpcs({ version: 1, npcs: list });
      if (!E.MP) npcs.setDefs(saved); // multiplayer: o servidor manda para todos
      list = JSON.parse(JSON.stringify(saved));
      mark(false);
      renderList();
      say(`${saved.length} NPCs salvos ✓`, 'ok');
    } catch (e) { say('Erro ao salvar NPCs: ' + e.message, 'err'); }
  }

  const ICON = { village: '🏘', roam: '🚶', fixed: '📍' };
  function renderList() {
    listEl.innerHTML = '';
    listEl.append(
      el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px' },
        button('＋ Novo NPC', () => addNpc(), 'go'),
        button('Duplicar', () => { if (list[sel]) addNpc(list[sel]); }),
        button('✕', () => remove(), 'bad')),
      saveBtn);
    if (!list.length) listEl.append(el('div', { class: 'ed-empty' }, 'Nenhum NPC. Crie o primeiro.'));
    list.forEach((n, i) => {
      const q = questsOf(n).length;
      listEl.append(el('div', { class: 'ed-item' + (i === sel ? ' on' : ''), onclick: () => { sel = i; renderList(); renderForm(); } },
        el('span', {}, ICON[n.mode] || ''), el('span', { style: 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, n.name),
        q ? el('span', { class: 'tag', title: 'quests que ele dá' }, '❗' + q) : null));
    });
  }

  function addNpc(from = null) {
    const ids = new Set(list.map((n) => n.id));
    let k = list.length + 1, id;
    do { id = 'npc' + k++; } while (ids.has(id));
    const p = player.position, f = player.facing ?? 0;
    const base = from ? JSON.parse(JSON.stringify(from)) : { name: 'Novo NPC', mode: 'fixed', cloth: '#4f7fbf', hair: '#3a2a1a', lines: ['Olá, viajante!'], x: p.x + Math.sin(f) * 3, z: p.z + Math.cos(f) * 3, facing: f + Math.PI };
    if (from) { base.name += ' (cópia)'; base.x += 1.5; delete base.quests; }
    list.push(normalizeNpc({ ...base, id }, list.length));
    sel = list.length - 1;
    mark(); renderList(); renderForm();
  }
  function remove() {
    const n = list[sel];
    if (!n || !confirm(`Apagar o NPC "${n.name}"?`)) return;
    list.splice(sel, 1);
    sel = Math.max(0, sel - 1);
    mark(); renderList(); renderForm();
  }

  // quais quests o NPC dá: a lista dele ou, sem lista, as que têm o nome dele como "giver"
  const allQuests = () => quests?.defs || [];
  const questsOf = (n) => (Array.isArray(n.quests) ? n.quests : allQuests().filter((q) => String(q.giver).toLowerCase() === n.name.toLowerCase()).map((q) => q.id));

  // ---------- pré-visualização ----------
  const view = el('canvas', { width: 240, height: 320, style: 'width:240px;height:320px;border-radius:10px;background:radial-gradient(#2a3442,#141a22)' });
  let renderer = null, pscene = null, pcam = null, pivot = null, raf = 0, shown = false, pskin = null, last = 0;
  const pslot = { v: 'idle' };   // estado mostrado na pré-visualização (modelo importado)
  const slotRow = select(pslot, 'v', 'Animação', Object.entries(NPC_SLOTS));
  let gl = null;
  function initPreview() {
    renderer = new THREE.WebGLRenderer({ canvas: view, antialias: true, alpha: true }); gl = smoothGL(renderer);
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    renderer.setSize(240, 320, false);
    pscene = new THREE.Scene();
    pscene.add(new THREE.HemisphereLight(0xffffff, 0x556070, 1.4));
    const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(2, 4, 3); pscene.add(d);
    pcam = new THREE.PerspectiveCamera(32, 240 / 320, 0.1, 50);
    pcam.position.set(0, 1.15, 4.2); pcam.lookAt(0, 0.95, 0);
    pivot = new THREE.Group();
    pscene.add(pivot);
  }
  function rebuildPreview() {
    const n = list[sel];
    if (!renderer) { try { initPreview(); } catch { return; } }
    pskin?.dispose(); pskin = null;
    for (const c of [...pivot.children]) pivot.remove(c); // (as formas são as mesmas dos bonecos do jogo: descartar aqui fazia o jogo reenviar tudo para a placa)
    if (!n) return;
    const root = buildNpcModel(n, sel).model.root;
    pivot.add(root);
    const A = n.look?.useModel ? ml.assets(n.look) : null;
    if (A) pskin = createModelSkin(root, n.look, { assets: A });
  }
  function loop() {
    raf = 0;
    if (!shown || !renderer) return;
    pivot.rotation.y += 0.012;
    const now = performance.now(), dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    pskin?.update(dt, pslot.v);
    if (gl.ready(pscene, pcam)) renderer.render(pscene, pcam);
    raf = requestAnimationFrame(loop);
  }

  // ---------- formulário ----------
  function renderForm() {
    formEl.innerHTML = '';
    const n = list[sel];
    if (!n) { formEl.append(el('div', { class: 'ed-empty' }, 'Crie um NPC na lista ao lado.')); rebuildPreview(); return; }
    const touch = () => { mark(); };
    const look = () => { mark(); rebuildPreview(); };
    const nameRow = text(n, 'name', 'Nome', { maxlength: 30, onChange: () => { mark(); renderListSoft(); } });
    const left = el('div', { style: 'flex:1;min-width:0' });

    const sId = section('Aparência', true);
    sId.body.append(
      color(n, 'skin', 'Pele', { onChange: look }), color(n, 'cloth', 'Roupa', { onChange: look }), color(n, 'pants', 'Calça', { onChange: look }),
      color(n, 'hair', 'Cabelo', { onChange: look, allowEmpty: true }), color(n, 'beard', 'Barba', { onChange: look, allowEmpty: true }),
      color(n, 'hood', 'Capuz', { onChange: look, allowEmpty: true }),
      select(n, 'hat', 'Chapéu', HATS, { onChange: look }),
      select(n, 'build', 'Corpo', BUILDS, { onChange: look }),
      num(n, 'scale', 'Tamanho (×)', { min: 0.5, max: 2, step: 0.05, onChange: look }),
      check(n, 'skirt', 'Saia', { onChange: look }), check(n, 'apron', 'Avental', { onChange: look }),
      color(n, 'manto', 'Manto (sentado e coberto)', { allowEmpty: true, onChange: look }),
      check(n, 'firm', 'Firme (não voa nem morre)', { onChange: touch, hint: 'O vento, os golpes e os poderes não tiram ele do lugar, e a vida nunca acaba. Bom para instrutores.' }),
      (n.shop ??= '', select)(n, 'shop', 'Loja (vendedor)', [['', 'Não vende nada'], ...Object.entries(SHOPS).map(([k, v]) => [k, v.name])], { onChange: touch, hint: 'Vendedor: a conversa começa oferecendo as mercadorias dessa loja (preços em Painel → Personagem → Comércio).' }));

    const sMove = section('Movimento', true);
    const spotRows = el('div');
    const drawSpot = () => {
      spotRows.innerHTML = '';
      const village = n.mode === 'village';
      if (village) { spotRows.append(el('div', { class: 'ed-note' }, 'Anda pelos caminhos do vilarejo, entra em casa, dorme à noite e corre para casa com vento forte. O ponto não é usado.')); return; }
      spotRows.append(
        el('div', { class: 'ed-note' }, n.mode === 'fixed' ? 'Fica sempre neste ponto, olhando na direção escolhida (se o vento o levar, ele volta).' : 'Anda por aí, sempre perto deste ponto. Não entra em casa.'),
        num(n, 'x', 'Posição X', { step: 0.5, onChange: touch }), num(n, 'z', 'Posição Z', { step: 0.5, onChange: touch }));
      if (n.y != null) spotRows.append(num(n, 'y', 'Altura do piso (m)', { step: 0.1, onChange: touch }), button('Voltar para o chão', () => { delete n.y; mark(); renderForm(); }));
      const deg = { v: Math.round(THREE.MathUtils.radToDeg(n.facing)) };
      if (n.mode === 'fixed') spotRows.append(num(deg, 'v', 'Olhando para (°)', { min: -180, max: 180, step: 5, onChange: (v) => { n.facing = THREE.MathUtils.degToRad(v); touch(); } }));
      else spotRows.append(num(n, 'radius', 'Raio de passeio (m)', { min: 1, max: 80, step: 1, onChange: touch }));
      spotRows.append(el('div', { class: 'ed-row' }, el('span', { class: 'ed-lbl' }),
        el('div', { class: 'ed-ctl' },
          button('📍 Escolher no mapa (câmera livre)', () => placer.start({
            label: n.name, radius: n.mode === 'roam' ? n.radius : 0.8, facing: n.facing,
            onPlace: (p) => { n.x = p.x; n.z = p.z; if (n.mode === 'fixed') n.facing = p.facing; mark(); },
            back: () => { E.open(); E.select('npcs'); renderForm(); } }), 'go'),
          button('Usar a posição do jogador', () => { n.x = +player.position.x.toFixed(2); n.z = +player.position.z.toFixed(2); if (Math.abs(player.position.y - terrainHeight(n.x, n.z)) > 1.5) n.y = +player.position.y.toFixed(2); else delete n.y; n.facing = +(player.facing ?? 0).toFixed(3); mark(); renderForm(); }),
          E.MP ? null : button('Ir até lá', () => { player.position.set(n.x + 2, terrainHeight(n.x + 2, n.z + 2) + 0.5, n.z + 2); player.velocity?.set(0, 0, 0); E.close(); }))));
    };
    sMove.body.append(select(n, 'mode', 'Como se move', MODES, { onChange: () => { mark(); drawSpot(); renderList(); } }), spotRows,
      num(n, 'speed', 'Velocidade (m/s)', { min: 0.3, max: 6, step: 0.05, onChange: touch, hint: 'Andando. Criança ≈ 1.9, adulto ≈ 1.45, idoso ≈ 1.05' }));
    drawSpot();

    const sTalk = talkSection(n, { touch, quests: allQuests() });
    const sLines = section('Falas soltas', true);
    const ta = el('textarea', { rows: 6, style: 'width:100%;box-sizing:border-box;background:rgba(255,255,255,.06);color:#fff;border:1px solid rgba(255,255,255,.13);border-radius:6px;padding:6px;font:13px system-ui,sans-serif' });
    ta.value = n.lines.join('\n');
    ta.addEventListener('input', () => { n.lines = ta.value.split('\n').map((s) => s.trim()).filter(Boolean); if (!n.lines.length) n.lines = ['...']; touch(); });
    sLines.body.append(el('div', { class: 'ed-note' }, 'Uma fala por linha. Ele conta uma por vez, em ordem, quando o jogador pergunta as novidades.'), ta);

    const sQ = section('Quests que ele dá', true);
    const drawQuests = () => {
      sQ.body.innerHTML = '';
      const defs = allQuests();
      const mine = new Set(questsOf(n));
      sQ.body.append(el('div', { class: 'ed-note' }, 'Ele oferece as quests marcadas e recebe a entrega delas. Quests novas ou alteradas: botão abaixo.'));
      if (!defs.length) sQ.body.append(el('div', { class: 'ed-empty' }, 'Nenhuma quest ainda.'));
      for (const q of defs) {
        const row = { v: mine.has(q.id) };
        const r = check(row, 'v', `${q.title}`, { onChange: (v) => {
          const set = new Set(questsOf(n));
          if (v) set.add(q.id); else set.delete(q.id);
          n.quests = [...set];
          mark(); renderList();
        } });
        r.querySelector('.ed-lbl').style.width = '260px';
        const money = q.rewards?.money ? ` · ${q.rewards.money} 🪙` : '';
        r.querySelector('.ed-ctl').append(el('span', { class: 'ed-sub' }, `nv ${q.level}${money} · de: ${q.giver}`));
        sQ.body.append(r);
      }
      sQ.body.append(el('div', { style: 'display:flex;gap:8px;margin-top:8px' },
        button('📜 Abrir a aba Quests', () => E.select('quests')),
        button('↻ Atualizar lista', () => drawQuests())));
    };
    drawQuests();

    left.append(sId, ...ml.sections(n, 'look', NPC_SLOTS, 1.75 * n.scale, redraw), sMove, sTalk, sLines, sQ);
    formEl.append(
      el('div', { style: 'display:flex;gap:18px;align-items:flex-start' },
        el('div', { style: 'flex-shrink:0;width:240px' }, view, el('div', { class: 'ed-sub', style: 'text-align:center;margin-top:4px' }, 'pré-visualização'), n.look?.useModel ? slotRow : null),
        el('div', { style: 'flex:1;min-width:0' }, nameRow, left)));
    rebuildPreview();
  }
  function renderListSoft() {
    const items = listEl.querySelectorAll('.ed-item');
    const it = items[sel]?.children[1];
    if (it) it.textContent = list[sel].name;
  }

  return {
    page,
    onShow() { shown = true; if (!dirty || !list.length) load(); else { renderList(); renderForm(); } if (!raf) raf = requestAnimationFrame(loop); },
    onHide() { shown = false; },
    onEditorClose() { shown = false; },
  };
}
