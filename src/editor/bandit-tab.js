import * as THREE from 'three';
import { el, num, check, select, text, color, section, button } from './form.js';
import { terrainHeight } from '../terrain.js';
import { createPlacer } from './placer.js';
import { normalizeBandits, normalizeBanditType, BANDIT_WEAPONS, BANDIT_POWERS } from '../bandits/defaults.js';
import { OUTFITS } from '../bandits/outfits.js';

// ---------------------------------------------------------------------------
// Aba "🗡️ Bandidos" do editor (F4): os inimigos humanos do jogo.
//   • Tipos: nome, título (mini chefe), vida, dano, arma, inteligência, poderes, recompensa e roupa
//     (pele, roupa, calça, lenço no rosto, capuz, faixa na cabeça)
//   • Lugares: onde cada bandido fica (escolher no mapa, usar a posição do jogador, ir até lá)
// "Salvar bandidos" grava em assets/creatures/bandits.json e todos os bandidos são refeitos
// (multiplayer: o servidor refaz e avisa todos).
// ---------------------------------------------------------------------------
export function createBanditTab(E) {
  const { api, say, player } = E;
  const placer = createPlacer(E);
  const page = el('div', { style: 'flex-direction:row;min-height:0' });
  const listEl = el('div', { class: 'ed-list', style: 'width:260px;flex-shrink:0;border-right:1px solid rgba(255,255,255,.08);padding:8px' });
  const formEl = el('div', { style: 'flex:1;min-width:0;overflow:auto;padding:12px 18px' });
  page.append(listEl, formEl);

  let data = null;          // { types, spawns } (cópia de trabalho)
  let sel = { kind: 'type', id: null };
  let dirty = false;
  const saveBtn = button('💾 Salvar bandidos', () => save(), 'pri');
  const mark = (v = true) => { dirty = v; saveBtn.disabled = !dirty; saveBtn.textContent = dirty ? '💾 Salvar bandidos (alterado)' : '💾 Salvar bandidos'; };
  mark(false);

  const strip = (d) => ({ version: 1, types: Object.fromEntries(Object.entries(d.types).map(([k, { look, ...t }]) => [k, t])), spawns: d.spawns });
  async function load() {
    say('Carregando bandidos...');
    const j = await fetch((E.assetBase || '') + 'assets/creatures/bandits.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    data = strip(normalizeBandits(j));
    if (!sel.id || (sel.kind === 'type' && !data.types[sel.id])) sel = { kind: 'type', id: Object.keys(data.types)[0] || null };
    mark(false);
    say('');
    renderList(); renderForm();
  }
  async function save() {
    try {
      say('Salvando bandidos...');
      const saved = await api.saveBandits(data);
      if (!E.MP) E.bandits?.setData(saved); // multiplayer: o servidor refaz e avisa todos
      data = strip(normalizeBandits(saved));
      mark(false);
      renderList(); renderForm();
      say(`${Object.keys(data.types).length} tipos e ${data.spawns.length} bandidos salvos ✓`, 'ok');
    } catch (e) { say('Erro ao salvar bandidos: ' + e.message, 'err'); }
  }

  const typeOpts = () => Object.entries(data.types).map(([k, t]) => [k, (t.boss ? '☠ ' : '') + t.name]);
  function renderList() {
    listEl.innerHTML = '';
    if (!data) { listEl.append(el('div', { class: 'ed-empty' }, 'Carregando...')); return; }
    listEl.append(saveBtn, el('div', { class: 'ed-sub', style: 'margin:10px 0 4px;font-weight:700' }, 'TIPOS'),
      el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px' },
        button('＋ Novo tipo', () => addType(), 'go'),
        button('Duplicar', () => { if (sel.kind === 'type' && data.types[sel.id]) addType(data.types[sel.id]); })));
    for (const [id, t] of Object.entries(data.types)) {
      const count = data.spawns.filter((s) => s.type === id).length;
      listEl.append(el('div', { class: 'ed-item' + (sel.kind === 'type' && sel.id === id ? ' on' : ''), onclick: () => { sel = { kind: 'type', id }; renderList(); renderForm(); } },
        el('span', {}, t.boss ? '☠' : '🗡'), el('span', { style: 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, t.name),
        el('span', { class: 'tag', title: 'quantos estão no mapa' }, '×' + count)));
    }
    listEl.append(el('div', { class: 'ed-sub', style: 'margin:14px 0 4px;font-weight:700' }, 'NO MAPA'),
      el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px' }, button('＋ Novo bandido aqui', () => addSpawn(), 'go')));
    if (!data.spawns.length) listEl.append(el('div', { class: 'ed-empty' }, 'Nenhum bandido no mapa.'));
    data.spawns.forEach((s, i) => {
      const t = data.types[s.type];
      listEl.append(el('div', { class: 'ed-item' + (sel.kind === 'spawn' && sel.id === i ? ' on' : ''), onclick: () => { sel = { kind: 'spawn', id: i }; renderList(); renderForm(); } },
        el('span', {}, '📍'), el('span', { style: 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, (t?.name || s.type) + (s.group ? ` · ${s.group}` : ''))));
    });
  }

  function addType(from = null) {
    let k = Object.keys(data.types).length + 1, id;
    do { id = 'bandido' + k++; } while (data.types[id]);
    const t = normalizeBanditType(from ? JSON.parse(JSON.stringify(from)) : { name: 'Novo bandido' });
    delete t.look;
    if (from) t.name += ' (cópia)';
    data.types[id] = t;
    sel = { kind: 'type', id };
    mark(); renderList(); renderForm();
  }
  function addSpawn() {
    const f = player.facing ?? 0, p = player.position;
    const type = sel.kind === 'type' && data.types[sel.id] ? sel.id : Object.keys(data.types)[0];
    if (!type) { say('Crie um tipo primeiro.', 'err'); return; }
    data.spawns.push({ type, x: +(p.x + Math.sin(f) * 4).toFixed(2), z: +(p.z + Math.cos(f) * 4).toFixed(2), facing: +(f + Math.PI).toFixed(3), group: '' });
    sel = { kind: 'spawn', id: data.spawns.length - 1 };
    mark(); renderList(); renderForm();
  }

  function renderForm() {
    formEl.innerHTML = '';
    if (!data) return;
    if (sel.kind === 'spawn') return spawnForm(data.spawns[sel.id]);
    const id = sel.id, t = data.types[id];
    if (!t) { formEl.append(el('div', { class: 'ed-empty' }, 'Escolha um tipo ou um bandido na lista.')); return; }
    const touch = () => mark();
    const relist = () => { mark(); renderList(); };
    const count = data.spawns.filter((s) => s.type === id).length;
    formEl.append(el('div', { style: 'display:flex;gap:8px;align-items:center;margin-bottom:10px' },
      el('div', { style: 'font:700 16px system-ui,sans-serif;flex:1' }, (t.boss ? '☠ ' : '🗡 ') + t.name),
      el('span', { class: 'ed-sub' }, `id: ${id} · ${count} no mapa`),
      button('✕ Apagar tipo', () => {
        if (!confirm(`Apagar o tipo "${t.name}"${count ? ` e os ${count} bandidos dele no mapa` : ''}?`)) return;
        delete data.types[id];
        data.spawns = data.spawns.filter((s) => s.type !== id);
        sel = { kind: 'type', id: Object.keys(data.types)[0] || null };
        mark(); renderList(); renderForm();
      }, 'bad')));

    const sId = section('Quem é', true);
    sId.body.append(
      text(t, 'name', 'Nome', { onChange: relist, maxlength: 30 }),
      check(t, 'boss', 'Mini chefe', { onChange: () => { relist(); renderForm(); }, hint: 'Barra de vida grande no topo da tela, título quando a briga começa e volta mais devagar depois de derrotado.' }),
      ...(t.boss ? [text(t, 'title', 'Título (aparece na tela)', { onChange: touch, maxlength: 50, placeholder: 'ex.: Chefe dos Bandidos' })] : []));

    const sFight = section('Luta', true);
    sFight.body.append(
      num(t, 'hp', 'Vida', { min: 1, max: 100000, step: 10, onChange: touch }),
      num(t, 'damage', 'Dano dos golpes (x)', { min: 0, max: 10, step: 0.05, onChange: touch, hint: '1 = o mesmo dano do jogador.' }),
      select(t, 'weapon', 'Arma', BANDIT_WEAPONS, { onChange: touch }),
      num(t, 'size', 'Tamanho (x)', { min: 0.5, max: 2.5, step: 0.01, onChange: touch }),
      num(t, 'speed', 'Velocidade (x)', { min: 0.3, max: 3, step: 0.05, onChange: touch }),
      num(t, 'aggression', 'Agressividade (0–1)', { min: 0, max: 1, step: 0.01, onChange: touch }),
      num(t, 'comboMax', 'Golpes seguidos', { min: 1, max: 8, step: 1, onChange: touch }),
      num(t, 'dodge', 'Chance de esquivar', { min: 0, max: 1, step: 0.01, onChange: touch }),
      num(t, 'parry', 'Chance de aparar', { min: 0, max: 1, step: 0.01, onChange: touch }),
      num(t, 'grab', 'Chance de agarrar', { min: 0, max: 1, step: 0.01, onChange: touch }),
      num(t, 'escape', 'Chance de escapar', { min: 0, max: 1, step: 0.01, onChange: touch }),
      num(t, 'knockResist', 'Resiste a empurrão (0–1)', { min: 0, max: 1, step: 0.01, onChange: touch }));

    const sAtt = section('Atributos', true);
    sAtt.body.append(
      num(t, 'str', '💪 Força (pontos)', { min: 0, max: 200, step: 1, onChange: touch, hint: 'Cada ponto quebra mais rápido a barra de resistência de quem apanha dele.' }),
      num(t, 'res', '🛡 Resistência (pontos)', { min: 0, max: 200, step: 1, onChange: touch, hint: 'Aumenta a barra de resistência. Enquanto ela aguenta, os golpes não atordoam; também resiste mais ao Aumento Gravitacional.' }),
      num(t, 'tech', '✴ Técnica (pontos)', { min: 0, max: 200, step: 1, onChange: touch, hint: 'Quanto maior, mais os poderes que prendem (Aumento Gravitacional) vencem a Resistência do alvo e mais o Campo Astral aguenta.' }));

    const sPow = section('Poderes', true);
    sPow.body.append(el('div', { class: 'ed-note' }, 'Os poderes que ele lança na briga (no máximo 4). Sem nenhum: só luta no braço ou na espada.'));
    for (const [pid, label] of BANDIT_POWERS) {
      const row = { v: t.powers.includes(pid) };
      sPow.body.append(check(row, 'v', label, { onChange: (v) => { t.powers = v ? [...new Set([...t.powers, pid])].slice(0, 4) : t.powers.filter((p) => p !== pid); touch(); } }));
    }
    sPow.body.append(num(t, 'powerCd', 'Espera entre poderes (s)', { min: 0.5, max: 60, step: 0.5, onChange: touch }));

    const sRew = section('Recompensa', true);
    const m = { get a() { return t.money[0]; }, set a(v) { t.money[0] = v; }, get b() { return t.money[1]; }, set b(v) { t.money[1] = v; } };
    sRew.body.append(
      num(t, 'xp', 'XP', { min: 0, max: 1e6, step: 5, onChange: touch }),
      num(m, 'a', 'Dinheiro (mínimo)', { min: 0, max: 1e6, step: 1, onChange: touch }),
      num(m, 'b', 'Dinheiro (máximo)', { min: 0, max: 1e6, step: 1, onChange: touch }));

    const sLook = section('Roupa', true);
    sLook.body.append(
      color(t, 'skin', 'Pele', { onChange: touch }), select(t, 'traje', 'Traje', OUTFITS, { onChange: touch }), color(t, 'cloth', 'Roupa', { onChange: touch }), color(t, 'pants', 'Calça', { onChange: touch }),
      color(t, 'mask', 'Lenço no rosto', { onChange: touch, allowEmpty: true }),
      color(t, 'hood', 'Capuz', { onChange: touch, allowEmpty: true }),
      color(t, 'band', 'Faixa na cabeça', { onChange: touch, allowEmpty: true }));

    formEl.append(sId, sFight, sAtt, sPow, sRew, sLook);
  }

  function spawnForm(s) {
    if (!s) return;
    const touch = () => mark();
    const deg = { v: Math.round(THREE.MathUtils.radToDeg(s.facing)) };
    formEl.append(el('div', { style: 'display:flex;gap:8px;align-items:center;margin-bottom:10px' },
      el('div', { style: 'font:700 16px system-ui,sans-serif;flex:1' }, '📍 ' + (data.types[s.type]?.name || s.type)),
      button('Duplicar', () => { data.spawns.push({ ...s, x: s.x + 1.5 }); sel = { kind: 'spawn', id: data.spawns.length - 1 }; mark(); renderList(); renderForm(); }),
      button('✕ Tirar do mapa', () => { data.spawns.splice(sel.id, 1); sel = { kind: 'type', id: s.type }; mark(); renderList(); renderForm(); }, 'bad')));
    const sec = section('Onde fica', true);
    sec.body.append(
      el('div', { class: 'ed-note' }, 'Ele fica parado neste ponto, ataca quem chega perto e volta para cá quando desiste. Bandidos perto uns dos outros brigam juntos.'),
      select(s, 'type', 'Tipo', typeOpts(), { onChange: () => { mark(); renderList(); renderForm(); } }),
      text(s, 'group', 'Grupo (anotação)', { onChange: () => { mark(); renderList(); }, maxlength: 30, placeholder: 'ex.: beco, portão...' }),
      num(s, 'x', 'Posição X', { step: 0.5, onChange: touch }), num(s, 'z', 'Posição Z', { step: 0.5, onChange: touch }),
      num(deg, 'v', 'Olhando para (°)', { min: -180, max: 180, step: 5, onChange: (v) => { s.facing = +THREE.MathUtils.degToRad(v).toFixed(3); touch(); } }),
      el('div', { class: 'ed-row' }, el('span', { class: 'ed-lbl' }),
        el('div', { class: 'ed-ctl' },
          button('📍 Escolher no mapa (câmera livre)', () => placer.start({
            label: data.types[s.type]?.name || 'Bandido', radius: 0.8, facing: s.facing,
            onPlace: (p) => { s.x = +p.x.toFixed(2); s.z = +p.z.toFixed(2); s.facing = +p.facing.toFixed(3); mark(); },
            back: () => { E.open(); E.select('bandits'); renderForm(); } }), 'go'),
          button('Usar a posição do jogador', () => { s.x = +player.position.x.toFixed(2); s.z = +player.position.z.toFixed(2); s.facing = +(player.facing ?? 0).toFixed(3); mark(); renderForm(); }),
          E.MP ? null : button('Ir até lá', () => { player.position.set(s.x, terrainHeight(s.x, s.z - 5) + 1, s.z - 5); player.velocity?.set(0, 0, 0); E.close(); }))));
    formEl.append(sec);
  }

  return {
    page,
    onShow() { if (!data || !dirty) load(); else { renderList(); renderForm(); } },
  };
}
