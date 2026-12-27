import { el, num, check, select, text, color, section, button } from './form.js';
import { ELEMENTS } from '../powers/elements.js';
import {
  normalizePowerData, normalizePower, newPower, powerId, elementId, BASE_ELEMENTS,
  POWER_KINDS, POWER_POSES, POWER_STATUS, IMPACT_SHAPES, EXPLOSION_TYPES, CAST_AIMS, ELEMENT_DEFAULTS, POWER_LIMITS, POWER_DEFAULTS, SHADER_DEFAULTS,
} from '../powers/custom/defaults.js';
import { applyCustomPowers } from '../powers/custom/index.js';
import { canGrow } from '../powers/scale.js';
import { baseOf, baseList } from '../powers/custom/game.js';
import { createPowerPreview } from './power-preview.js';
import { createPowerParts } from './power-parts.js';

// ---------------------------------------------------------------------------
// ✨ Criador de poder: cria poderes e elementos novos sem mexer no código.
//   esquerda: elementos, poderes criados e poderes do jogo (clicar num deles cria uma cópia exata, editável)
//   meio: teste ao vivo (power-preview.js), com a mesma imagem do jogo
//   direita, em abas: Geral · Atributos · Visual · Camadas · Partículas · Eventos · Animação (power-parts.js)
// Salva em assets/powers/powers.json (servidor) e vale na hora para todos (também no multiplayer):
// o poder aparece na barra do elemento dele, na tecla escolhida (Q troca de elemento).
// ---------------------------------------------------------------------------
const clone = (o) => JSON.parse(JSON.stringify(o));
const css = `
  #editor .pw-left { width: 250px; flex-shrink: 0; display: flex; flex-direction: column; border-right: 1px solid rgba(255,255,255,.08); }
  #editor .pw-item { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border-radius: 7px; cursor: pointer; font-size: 12px; }
  #editor .pw-item:hover { background: rgba(255,255,255,.05); }
  #editor .pw-item.sel { background: rgba(110,170,255,.18); }
  #editor .pw-item .k { margin-left: auto; font-size: 10px; opacity: .6; }
  #editor .pw-item.off { opacity: .45; }
  #editor .pw-h { font: 700 11px system-ui, sans-serif; color: #8fc3ff; text-transform: uppercase; letter-spacing: .7px; padding: 10px 8px 4px; display: flex; align-items: center; gap: 6px; }
  #editor .pw-dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
  #editor textarea.pw-glsl { width: 100%; min-height: 150px; resize: vertical; box-sizing: border-box; background: #0b0f14; color: #cfe6ff; border: 1px solid rgba(255,255,255,.13);
    border-radius: 6px; font: 12px/1.45 Consolas, monospace; padding: 6px; outline: none; tab-size: 2; }
  #editor .pw-err { color: #ff9a8a; font: 11px/1.4 Consolas, monospace; white-space: pre-wrap; max-height: 120px; overflow: auto; }
  #editor .pw-tabs { display: flex; flex-wrap: wrap; gap: 4px; padding: 8px 10px; border-bottom: 1px solid rgba(255,255,255,.08); }
  #editor .pw-tabs button { padding: 4px 8px; font-size: 11.5px; }
  #editor .pw-tabs button.on { background: rgba(110,170,255,.28); color: #fff; }
  #editor .pw-warn { color: #ffd27a; font-size: 11px; margin: 2px 0 6px; }
`;

export function createPowerTab(E) {
  const { api, say } = E;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
  const page = el('div', { style: 'flex-direction:row' });

  let draft = null, dirty = false, sel = null; // sel: { type: 'power' | 'element', id }
  let loading = null;

  // ---------- esquerda: lista ----------
  const list = el('div', { class: 'ed-list', style: 'flex:1;padding:4px 6px' });
  const left = el('div', { class: 'pw-left' }, list,
    el('div', { style: 'display:flex;gap:6px;padding:8px;border-top:1px solid rgba(255,255,255,.08)' },
      button('+ Poder', () => addPower(), 'pri'), button('+ Elemento', () => addElement())));

  // ---------- meio: teste ----------
  const preview = createPowerPreview({ E, say, getShader: () => draftShader(), getDef: () => { const p = selPower(); return p ? normalizePower(p, allElements()) : null; } });
  const castNow = () => preview.cast();

  // ---------- direita: propriedades ----------
  const form = el('div', { style: 'flex:1;overflow:auto;padding:10px 12px' });
  const foot = el('div', { style: 'display:flex;gap:6px;padding:8px 12px;border-top:1px solid rgba(255,255,255,.08)' });
  const tabsBar = el('div', { class: 'pw-tabs' });
  const right = el('div', { style: 'width:480px;flex-shrink:0;display:flex;flex-direction:column;border-left:1px solid rgba(255,255,255,.08)' }, tabsBar, form, foot);
  page.append(left, preview.el, right);
  let tab = 'geral';
  const TABS = [['geral', 'Geral'], ['atributos', 'Atributos'], ['visual', 'Visual'], ['camadas', 'Camadas'], ['particulas', 'Partículas'], ['eventos', 'Eventos'], ['animacao', 'Animação']];
  foot.append(button('💾 Salvar', () => save(), 'go'), button('Descartar mudanças', () => discard()));

  const selPower = () => (sel?.type === 'power' ? draft?.powers.find((p) => p.id === sel.id) : null);
  const allElements = () => [...BASE_ELEMENTS, ...(draft?.elements || []).map((e) => e.id)];
  const draftShader = () => selPower()?.shader || { ...SHADER_DEFAULTS, preset: 'glow', colorA: '#ffffff', colorB: '#6aa8ff', intensity: 2 };
  const refreshOrb = () => preview.refreshShader();

  // ---------- dados ----------
  async function load() {
    loading = fetch(`${E.assetBase || ''}assets/powers/powers.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const raw = await loading;
    draft = normalizePowerData(raw);
    dirty = false;
    if (!sel || !find(sel)) sel = draft.powers[0] ? { type: 'power', id: draft.powers[0].id } : draft.elements[0] ? { type: 'element', id: draft.elements[0].id } : null;
    renderAll();
  }
  const find = (s) => (s.type === 'power' ? draft.powers.find((p) => p.id === s.id) : draft.elements.find((e) => e.id === s.id));
  function changed() {
    dirty = true;
    if (preview.ready && selPower()) { clearTimeout(changed.t); changed.t = setTimeout(refreshOrb, 120); }
    say('alterado (não salvo)');
  }
  async function save() {
    if (!draft) return;
    try {
      say('Salvando...');
      const sent = normalizePowerData(draft);
      const saved = normalizePowerData(await api.savePowers(draft));
      // servidor com o código antigo (não reiniciado) apaga o que não conhece: não aceitar a versão dele
      if (JSON.stringify(saved) !== JSON.stringify(sent)) {
        say('⚠ O servidor está rodando uma versão antiga do jogo e cortou partes dos poderes ao salvar. Reinicie o servidor (npm run online) e clique em Salvar de novo: o editor guardou a versão certa.', 'err');
        dirty = true; renderAll(); return;
      }
      draft = saved;
      dirty = false;
      if (E.powers) applyCustomPowers(E.powers, draft); // no multiplayer o servidor também manda para todos
      say(`Poderes salvos: ${draft.powers.length} poder(es), ${draft.elements.length} elemento(s) novo(s)`, 'ok');
      renderAll();
    } catch (e) { say('Não salvou: ' + e.message, 'err'); }
  }
  function discard() { sel = null; load(); }

  const parts = createPowerParts({ api, say, changed, refresh: () => renderAll(), cast: castNow, get assetBase() { return E.assetBase || ''; }, get powers() { return E.powers; } });

  // teclas numéricas usadas por outra coisa (ex.: 4 = Power Up): o poder nessa tecla não sairia
  const reservedSlots = () => (E.keybinds?.keysOf('powers.powerup') || []).map((k) => /^(?:Digit|Numpad)([1-9])$/.exec(k)?.[1]).filter(Boolean).map(Number);
  const gameAt = (elId, slot) => (E.powers?.list || baseList()).find((q) => !q.custom && q.element === elId && q.slot === slot);
  function freeSlot(elId) {
    const used = new Set(draft.powers.filter((p) => p.element === elId).map((p) => p.slot)), res = reservedSlots();
    return [1, 2, 3, 5, 6, 7, 8, 9, 4].find((n) => !used.has(n) && !res.includes(n) && !gameAt(elId, n)) || 9;
  }
  function putPower(p) {
    draft.powers.push(p);
    sel = { type: 'power', id: p.id };
    changed(); renderAll(); castNow();
  }
  function addPower() {
    const elId = sel?.type === 'element' ? sel.id : selPower()?.element || 'fire';
    const p = newPower(draft.powers.map((x) => x.id), elId, draft.elements.find((e) => e.id === elId)?.color || '#ff7a28');
    p.slot = freeSlot(elId);
    tab = 'geral';
    putPower(p);
  }
  // editar um poder do jogo no lugar dele: cria (ou abre) o poder do editor que o substitui (mesma tecla, árvore e nível)
  const overrideOf = (id) => draft?.powers.find((p) => p.replaces === id) || null;
  function editGamePower(id) {
    const have = overrideOf(id);
    if (have) { sel = { type: 'power', id: have.id }; renderAll(); castNow(); return; }
    const b = baseOf(id);
    const p = normalizePower({ ...POWER_DEFAULTS, id: powerId(b.name, draft.powers.map((x) => x.id)), name: b.name.slice(0, 32), icon: b.icon, element: b.element, kind: 'game', base: b.id, replaces: b.id, emitters: [], layers: [], events: [] }, allElements());
    p.slot = b.slot || 1;
    tab = 'atributos';
    putPower(p);
    say(`Editando "${b.name}" no lugar do original. Apague este poder para voltar ao original.`, 'ok');
  }
  // cópia exata de um poder do jogo: o mesmo código, com as configurações abertas para mexer
  function copyGamePower(id) {
    const b = baseOf(id);
    const p = normalizePower({ ...POWER_DEFAULTS, id: powerId(b.name, draft.powers.map((x) => x.id)), name: (b.name + ' (cópia)').slice(0, 32), icon: b.icon, element: b.element, kind: 'game', base: b.id, emitters: [], layers: [], events: [] }, allElements());
    p.slot = freeSlot(b.element);
    tab = 'atributos';
    putPower(p);
    say(`"${b.name}" copiado: idêntico ao original até você mudar algo`, 'ok');
  }
  function addElement() {
    const e = { ...ELEMENT_DEFAULTS, id: elementId('elemento', draft.elements.map((x) => x.id)) };
    draft.elements.push(e);
    sel = { type: 'element', id: e.id };
    changed();
    renderAll();
  }

  // ---------- lista ----------
  const infoOf = (id) => {
    const c = draft.elements.find((e) => e.id === id);
    if (c) return { name: c.name, icon: c.icon, color: c.color };
    const b = ELEMENTS[id];
    return { name: b?.name || id, icon: b?.icon || '✦', color: b ? `rgb(${b.border})` : '#888' };
  };
  function renderList() {
    list.innerHTML = '';
    list.append(el('div', { class: 'pw-h' }, 'Elementos novos'));
    if (!draft.elements.length) list.append(el('div', { class: 'ed-note', style: 'padding:0 8px' }, 'Nenhum ainda. Os poderes também podem usar Fogo, Relâmpago e Vento.'));
    for (const e of draft.elements) {
      list.append(el('div', { class: 'pw-item' + (sel?.type === 'element' && sel.id === e.id ? ' sel' : ''), onclick: () => { sel = { type: 'element', id: e.id }; renderAll(); } },
        el('span', { class: 'pw-dot', style: `background:${e.color}` }), `${e.icon} ${e.name}`));
    }
    const groups = new Map();
    for (const p of draft.powers) { if (!groups.has(p.element)) groups.set(p.element, []); groups.get(p.element).push(p); }
    list.append(el('div', { class: 'pw-h' }, 'Poderes criados'));
    if (!draft.powers.length) list.append(el('div', { class: 'ed-note', style: 'padding:0 8px' }, 'Clique em "+ Poder" para criar o primeiro, ou num poder do jogo para copiar.'));
    for (const [elId, ps] of groups) {
      const info = infoOf(elId);
      list.append(el('div', { class: 'pw-h', style: 'padding-top:6px;color:#b9c6d6' }, el('span', { class: 'pw-dot', style: `background:${info.color}` }), `${info.icon} ${info.name}`));
      for (const p of ps.sort((a, b) => a.slot - b.slot)) {
        list.append(el('div', { class: 'pw-item' + (sel?.type === 'power' && sel.id === p.id ? ' sel' : '') + (p.enabled ? '' : ' off'),
          onclick: () => { sel = { type: 'power', id: p.id }; renderAll(); castNow(); } },
        `${p.icon} ${p.name}`, el('span', { class: 'k' }, p.replaces ? (baseOf(p.replaces) ? `no lugar de ${baseOf(p.replaces).name}` : `tecla ${p.slot}${/-([1-9])$/.exec(p.replaces) ? ` · nv ${/-([1-9])$/.exec(p.replaces)[1]}` : ''}`) : `tecla ${p.slot}`)));
      }
    }
    list.append(el('div', { class: 'pw-h' }, 'Poderes do jogo'), el('div', { class: 'ed-note', style: 'padding:0 8px' }, 'Clique para editar o poder no lugar dele (mesma tecla, árvore e nível). "copiar" cria um poder novo igual.'));
    for (const b of baseList()) {
      const o = overrideOf(b.id);
      list.append(el('div', { class: 'pw-item' + (o && sel?.id === o.id ? ' sel' : ''), title: o ? `Substituído por "${o.name}"` : `Editar ${b.name}`, onclick: () => editGamePower(b.id) },
        `${b.icon} ${b.name}`, el('span', { class: 'k' }, o ? `✎ ${o.name}` : 'editar'),
        el('span', { class: 'k', style: 'margin-left:6px;cursor:copy', title: `Criar uma cópia de ${b.name}`, onclick: (ev) => { ev.stopPropagation(); copyGamePower(b.id); } }, '+ copiar')));
    }
  }

  // ---------- formulário ----------
  const lim = (L, k) => ({ min: L[k][0], max: L[k][1] });
  function renderForm() {
    const key = sel ? sel.id + tab : '', keep = renderForm.key === key ? form.scrollTop : 0;
    renderForm.key = key;
    form.innerHTML = '';
    const power = draft && sel?.type === 'power' ? selPower() : null;
    tabsBar.style.display = power ? '' : 'none';
    const n = power ? { camadas: power.layers.length, particulas: power.emitters.length, eventos: power.events.length } : {};
    tabsBar.replaceChildren(...TABS.map(([k, t]) => { const b = button(n[k] ? `${t} (${n[k]})` : t, () => { tab = k; renderForm(); }); b.classList.toggle('on', k === tab); return b; }));
    if (!draft) { form.append(el('div', { class: 'ed-note' }, 'Carregando...')); return; }
    if (!sel) { form.append(el('div', { class: 'ed-note' }, 'Crie um poder ou um elemento na lista à esquerda.')); return; }
    if (sel.type === 'element') renderElement(find(sel));
    else renderPower(find(sel));
    form.scrollTop = keep;
  }
  function renderAll() { renderList(); renderForm(); refreshOrb(); }

  function renderElement(e) {
    if (!e) return;
    const s = section('Elemento', true);
    const upd = () => { changed(); renderList(); };
    s.body.append(
      el('div', { class: 'ed-note' }, 'Um elemento novo entra na troca com Q, na barra de poderes (com as cores daqui) e no Power Up. Os poderes dele ficam nas teclas 1 a 9.'),
      text(e, 'name', 'Nome', { onChange: upd, maxlength: 24 }),
      text(e, 'icon', 'Ícone (emoji)', { onChange: upd, maxlength: 8 }),
      color(e, 'color', 'Cor principal', { hint: 'Borda da barra, Power Up e sugestão de cor para os poderes novos.', onChange: upd }),
      color(e, 'color2', 'Cor de fundo', { hint: 'Fundo do quadrado do poder na barra.', onChange: upd }),
      el('div', { class: 'ed-row', style: 'gap:6px;margin-top:8px' },
        button('+ Poder deste elemento', () => addPower(), 'pri'),
        button('Apagar elemento', () => {
          const n = draft.powers.filter((p) => p.element === e.id).length;
          if (!confirm(n ? `Apagar "${e.name}"? Os ${n} poder(es) dele passam para Fogo.` : `Apagar "${e.name}"?`)) return;
          for (const p of draft.powers) if (p.element === e.id) p.element = 'fire';
          draft.elements = draft.elements.filter((x) => x !== e);
          sel = null; changed(); renderAll();
        }, 'bad')));
    form.append(s);
  }

  function renderPower(p) {
    if (!p) return;
    const game = p.kind === 'game';
    if (tab === 'geral') form.append(...generalPart(p));
    else if (tab === 'atributos') form.append(...(game ? [...parts.gamePart(p), capPart(p), upkeepPart(p)] : attributePart(p)));
    else if (tab === 'visual') form.append(...(game ? parts.gameLook(p) : lookPart(p)));
    else if (tab === 'camadas') form.append(...parts.layersPart(p));
    else if (tab === 'particulas') form.append(...parts.emittersPart(p));
    else if (tab === 'eventos') form.append(...parts.eventsPart(p));
    else form.append(...animationPart(p));
  }
  const reAll = () => { changed(); renderAll(); };
  const N = (p, k, label, step = 0.1, hint = '', onChange = changed) => num(p, k, label, { ...lim(POWER_LIMITS, k), step, hint, onChange });
  const C = (p, k, label, hint = '', onChange = changed) => check(p, k, label, { hint, onChange });
  const note = (t) => el('div', { class: 'ed-note' }, t);

  // ---------- Geral ----------
  function generalPart(p) {
    const id = section('Poder', true);
    const elOpts = allElements().map((x) => { const i = infoOf(x); return [x, `${i.icon} ${i.name}`]; });
    const clash = () => {
      if (p.replaces) return '';
      const base0 = gameAt(p.element, p.slot), base = base0 && !draft.powers.some((q) => q.enabled && q.replaces === base0.id) ? base0 : null;
      const mine = draft.powers.find((q) => q !== p && q.enabled && !q.replaces && q.element === p.element && q.slot === p.slot);
      if (reservedSlots().includes(p.slot)) return `A tecla ${p.slot} é do Power Up (segurar): escolha outra.`;
      return base ? `A tecla ${p.slot} já é de "${base.name}" neste elemento: escolha outra.` : mine ? `A tecla ${p.slot} também é de "${mine.name}".` : '';
    };
    const warn = el('div', { class: 'pw-warn' }, clash());
    const recheck = () => { warn.textContent = clash(); changed(); renderList(); };
    const relist = () => { changed(); renderList(); };
    id.body.append(
      text(p, 'name', 'Nome', { onChange: relist, maxlength: 32 }), text(p, 'icon', 'Ícone (emoji)', { onChange: relist, maxlength: 8 }),
      select(p, 'element', 'Elemento', elOpts, { onChange: recheck }),
      num(p, 'slot', 'Tecla', { min: 1, max: 9, step: 1, hint: 'Número que lança o poder quando o elemento dele está ativo (Q troca).', onChange: recheck }), warn,
      check(p, 'enabled', 'Ativo no jogo', { onChange: relist }),
      select(p, 'replaces', 'Substitui o poder do jogo', [['', 'Nenhum (poder novo)'], ...(p.replaces && !baseOf(p.replaces) ? [[p.replaces, p.replaces]] : []), ...baseList().map((b) => [b.id, `${b.icon} ${b.name}${b.hidden ? ' (inimigos)' : ` · ${ELEMENTS[b.element]?.name || b.element} ${b.slot}${b.tier ? ` nv ${b.tier}` : ''}`}`])],
        { hint: 'Fica no lugar dele: mesma tecla, mesmo nível na árvore de habilidades e o mesmo para os inimigos que usam. A Tecla e o Elemento daqui são ignorados.', onChange: () => { warn.textContent = clash(); reAll(); } }),
      select(p, 'kind', 'Tipo', POWER_KINDS, { onChange: () => { if (p.kind === 'game' && !baseOf(p.base)) p.base = baseList()[0].id; reAll(); castNow(); } }),
      el('div', { class: 'ed-row', style: 'gap:6px' },
        button('Duplicar', () => { const c = clone(p); c.id = powerId(p.name + ' copia', draft.powers.map((x) => x.id)); c.name = (p.name + ' (cópia)').slice(0, 32); c.slot = freeSlot(p.element); putPower(c); }),
        button('Apagar poder', () => { if (!confirm(`Apagar "${p.name}"?`)) return; draft.powers = draft.powers.filter((x) => x !== p); sel = null; reAll(); }, 'bad')));
    const out = [id];
    if (p.kind === 'game') { id.body.append(note('A pose e os tempos são os do poder original (aba Atributos). Para trocar o movimento do corpo, importe uma animação na aba Animação.')); return out; }

    const ty = section('Conjuração', true);
    ty.body.append(
      select(p, 'pose', 'Pose', POWER_POSES, { hint: 'De onde o poder sai: mão direita, entre as mãos, acima da cabeça ou na frente do corpo.', onChange: changed }),
      N(p, 'castTime', 'Carregar (s)', 0.05, 'Tempo de conjuração, antes de soltar o poder.'), N(p, 'recover', 'Voltar à pose (s)', 0.05),
      ...(['projectile', 'strike', 'cone', 'beam', 'rain', 'nova'].includes(p.kind) ? [select(p, 'aimWhen', 'A mira vale', CAST_AIMS, { hint: 'No fim da conjuração: dá para continuar mirando enquanto carrega.', onChange: changed })] : []),
      C(p, 'hideWeapon', 'Guardar a arma', 'A arma vai para as costas durante o poder.'), C(p, 'lockMove', 'Parado enquanto lança', 'Não anda durante o poder (com Levitar fica sempre parado).'),
      N(p, 'levitate', 'Levitar (m)', 0.1, 'Sobe enquanto carrega (como a Onda de Choque). 0 = fica no chão.'), N(p, 'hover', 'No ar depois (s)', 0.05, 'Quanto tempo ainda flutua depois de soltar (com Levitar).'));
    out.push(ty);
    return out;
  }

  function upkeepPart(p) {
    const s = section('Gasto contínuo', p.upkeep > 0 || p.kind === 'orb' || p.kind === 'gravity');
    s.body.append(note('Essência gasta por segundo enquanto o poder está ativo. Quando acaba, o poder termina (evento "Acabou a essência").'), N(p, 'upkeep', 'Essência por segundo', 0.5),
      ...(p.kind === 'game' ? [] : [N(p, 'upkeepGrow', 'Encarece ao crescer (x)', 0.1, '1 = com o dobro do tamanho gasta o dobro. 0 = gasto fixo.')]));
    return s;
  }

  function capPart(p) {
    const s = section('Tamanho e dano máximos', true);
    s.body.append(note('Tudo em vezes o tamanho e o dano normais do poder. 1) Ao lançar: até onde a Técnica e as transformações aumentam.'),
      N(p, 'maxSizeK', 'Tamanho máximo (x)', 0.1, '0 = sem limite.'), N(p, 'maxDmgK', 'Dano máximo (x)', 0.1, '0 = sem limite.'),
      note('2) Ao lançar com o Power Up ativo. 0 = usa o limite de cima.'),
      N(p, 'maxSizePuK', 'Tamanho máximo com Power Up (x)', 0.1), N(p, 'maxDmgPuK', 'Dano máximo com Power Up (x)', 0.1));
    if (canGrow(p)) {
      const hold = p.kind === 'orb' ? 'crescendo com o tempo' : 'ao segurar';
      s.body.append(note(`3) ${p.kind === 'orb' ? 'Crescendo enquanto está ativo' : 'Segurando a tecla'}: o poder parte do tamanho lançado e cresce até aqui. Use um valor MAIOR que os de cima, senão quem é muito forte já lança no limite e não vê crescer. 0 = cresce livre.`),
        N(p, 'maxSizeHoldK', `Tamanho máximo ${hold} (x)`, 0.1), N(p, 'maxDmgHoldK', `Dano máximo ${hold} (x)`, 0.1));
    }
    return s;
  }

  // ---------- Atributos ----------
  function attributePart(p) {
    const at = section('Atributos', true);
    at.body.append(
      N(p, 'cost', 'Custo ao lançar (essência)', 1), N(p, 'cooldown', 'Recarga (s)', 0.1),
      N(p, 'power', ['orb', 'vortex', 'grab', 'gravity', 'orbit', 'field'].includes(p.kind) ? 'Dano por segundo' : 'Dano na vida', 1, 'Dano no centro. Feixe: dano total, dividido pelos acertos.'),
      N(p, 'radius', p.kind === 'gravity' ? 'Raio da coluna (m)' : p.kind === 'orbit' ? 'Raio da órbita (m)' : p.kind === 'field' ? 'Raio da cúpula (m)' : p.kind === 'orb' || p.kind === 'vortex' ? 'Raio da sucção (m)' : 'Raio do acerto (m)', 0.1), N(p, 'force', 'Empurrão', 0.5), N(p, 'damage', 'Dano nas casas', 0.05),
      select(p, 'status', 'Efeito no alvo', POWER_STATUS, { onChange: changed }), N(p, 'burnTime', 'Duração do efeito (s)', 0.5),
      N(p, 'wind', p.kind === 'orb' ? 'Vento (suga)' : 'Onda de vento', 0.5, 'Dobra grama e árvores e levanta poeira. 0 = nada.'), N(p, 'shake', 'Tremer a tela', 0.05),
      N(p, 'launch', 'Joga para o alto (m/s)', 0.5, 'Quem é acertado sobe mais. 0 = só o empurrão normal.'));
    const kd = section(POWER_KINDS.find(([k]) => k === p.kind)[1], true), K = KIND_FIELDS[p.kind]?.(p) || [];
    kd.body.append(...K);
    return [at, capPart(p), kd, ...(HOLDING.includes(p.kind) ? [] : [chargePart(p)]), zonePart(p), upkeepPart(p), explosionPart(p), groundPart(p)];
  }
  const HOLDING = ['beam', 'vortex', 'orb', 'grab', 'spray', 'gravity', 'orbit', 'field'];
  function chargePart(p) {
    const s = section('Segurar para carregar', p.chargeHold);
    s.body.append(note('Enquanto a tecla fica apertada o poder cresce; soltar lança. Chegando ao máximo, sai sozinho.'), C(p, 'chargeHold', 'Segurar a tecla carrega', '', reAll));
    if (p.chargeHold) s.body.append(N(p, 'chargeMax', 'Carga máxima em (s)', 0.05), N(p, 'chargePower', 'Dano no máximo (x)', 0.05), N(p, 'chargeSize', 'Tamanho no máximo (x)', 0.05, 'Raio, núcleo e, na rajada em cone, a distância.'));
    return s;
  }
  function zonePart(p) {
    const s = section('🔥 Área em chamas depois do impacto', p.zoneTime > 0);
    s.body.append(note('O chão continua pegando fogo onde o poder explodiu e machuca quem pisa. 0 = desligado.'), N(p, 'zoneTime', 'Dura (s)', 0.5), N(p, 'zoneSize', 'Tamanho (x raio)', 0.05, 'Na chuva: x área da chuva.'), N(p, 'zonePower', 'Dano por segundo', 1));
    return s;
  }
  const techFields = (p) => [note('Técnica de quem lança:'), N(p, 'techSave', 'Economiza essência por ponto (x)', 0.005, 'Gasto dividido por 1 + pontos × isto. 0,02 = com 50 pontos gasta a metade.'), N(p, 'techDmg', 'Dano a mais por ponto (x)', 0.005, 'Além do que a Técnica já dá a todos os poderes.')];
  const duelFields = (p) => [note('Técnica × Resistência: vantagem = (Técnica + base) ÷ (Resistência do alvo + base). 1 = empate.'),
    N(p, 'duelBase', 'Base da disputa (pontos)', 1, 'Maior = cada ponto pesa menos.'), N(p, 'duelK', 'Peso da disputa', 0.1, '0 = os atributos não importam.'), N(p, 'duelFree', 'Alvo anda normal com vantagem até', 0.05, '0,4 = quando a força de quem lança é 40% da do alvo ou menos.'),
    N(p, 'duelDmg', 'Efeito no dano', 0.1), N(p, 'duelHard', 'Efeito na dificuldade de se livrar', 0.1)];
  const KIND_FIELDS = {
    gravity: (p) => [note('Ergue o inimigo mirado, derruba e esmaga contra o chão enquanto a tecla estiver apertada, gastando essência (veja "Gasto contínuo"). Ele se livra resistindo: o jogador clica várias vezes na tela, o NPC resiste sozinho. As cores vêm do shader do núcleo.'),
      C(p, 'hold', 'Segurar a tecla', 'Ligado: dura enquanto a tecla estiver apertada e houver essência. Desligado: dura o tempo de Duração.', reAll), ...(p.hold ? [N(p, 'holdMax', 'Tempo máximo segurando (s)', 0.5, '0 = sem limite: só a essência manda.')] : []),
      N(p, 'range', 'Distância máxima (m)', 1), N(p, 'grabWidth', 'Folga da mira (m)', 0.1), N(p, 'duration', p.hold ? 'NPCs seguram por (s)' : 'Duração (s)', 0.5), N(p, 'maxHeld', 'Prende no máximo (qtd)', 1),
      N(p, 'lift', 'Ergue até (m)', 0.1, '0 = esmaga direto.'), N(p, 'liftTime', 'Tempo erguido (s)', 0.1), N(p, 'burst', 'Dano da queda', 1), N(p, 'slowK', 'Velocidade do alvo (0-1)', 0.05, 'Com Técnica e Resistência empatadas. 0,3 = anda a 30%.'), N(p, 'slowMin', 'Velocidade mínima do alvo (0-1)', 0.01, 'Com muita Técnica contra pouca Resistência.'),
      N(p, 'coverK', 'Cresce para cobrir o alvo (x o tamanho dele)', 0.05, '0 = não cresce. Quanto encarece ao crescer: "Gasto contínuo".'), N(p, 'growK', 'Técnica/Power Up aumentam a coluna (0-1)', 0.05, '0 = a Técnica só melhora dano e gasto, não o tamanho.'),
      N(p, 'resistHard', 'Dificuldade para resistir (x)', 0.1, '2 = precisa do dobro de cliques.'), N(p, 'height', 'Altura da coluna (m)', 0.5), C(p, 'bosses', 'Ergue bosses', 'Desligado: bosses só ficam lentos e levam dano.'), N(p, 'camPull', 'Câmera se afasta (m)', 0.5),
      note('Alvo resistindo: cada clique (ou esforço do NPC) gasta a essência de quem segura.'), N(p, 'resistCost', 'Essência gasta por clique do alvo', 0.1), N(p, 'resistPerRes', 'Encarece por ponto de Resistência dele (x)', 0.01, '0,04 = +4% por ponto.'),
      N(p, 'resistForce', 'Força do inimigo pesa em cada tentativa', 0.05, 'Conta a vida, a Força e a Técnica dele. 0 = não pesa. 1 = um inimigo 10 vezes mais forte cobra 10 vezes mais por tentativa.'), N(p, 'resistMax', 'Peso máximo da força dele (x)', 1), N(p, 'resistGrow', 'Fica mais caro por segundo preso (x)', 0.01, '0,15 = +15% a cada segundo que o mesmo inimigo continua preso.'),
      note('Alvo mais forte que quem lança (mais vida e atributos): o gasto por segundo aumenta.'), N(p, 'gapK', 'Encarece contra alvos mais fortes (peso)', 0.05, '0 = não encarece. 0,5 = um alvo 9 vezes mais forte gasta o triplo. 1 = gasta 9 vezes mais.'), N(p, 'gapMax', 'Encarece no máximo (x)', 1),
      C(p, 'seal', 'Alvo não usa poderes', 'Vale para jogadores, chefes e qualquer inimigo enquanto estiver na coluna.', reAll), ...(p.seal ? [C(p, 'sealLoose', 'Nem o alvo que resiste e anda normal', 'Desligado: quem tem Resistência para andar normalmente também pode usar poderes.')] : []), ...duelFields(p), ...techFields(p)],
    orbit: (p) => [note('Esferas e anéis giram em volta de quem lançou, que continua livre. Quem chega perto leva dano; a esfera que encosta bate mais forte. Cada esfera para um projétil e demora para voltar.'),
      N(p, 'count', 'Esferas (até 8)', 1), N(p, 'size', 'Tamanho da maior esfera: raio (m)', 0.05), N(p, 'speed', 'Velocidade das esferas (°/s)', 5), N(p, 'orbitY', 'Altura da órbita (m)', 0.1), N(p, 'duration', 'Duração (s)', 0.5),
      N(p, 'burst', 'Dano ao encostar numa esfera', 1), N(p, 'edgeDamage', 'Dano na borda (fração)', 0.05), N(p, 'blockTime', 'Esfera volta depois de parar um projétil (s)', 0.1), N(p, 'camPull', 'Câmera se afasta (m)', 0.5)],
    field: (p) => [note('Cúpula em volta de quem lançou. Golpes de fora são defendidos e cada um custa essência; um golpe forte demais, ou a essência acabando, quebra o campo. O dono fica lento; os inimigos dentro ficam lentos e fracos. Apertar a tecla de novo fecha o campo.'),
      N(p, 'duration', 'Duração (s)', 0.5), N(p, 'guard', 'Dano a menos no dono (0-1)', 0.05, '0,6 = leva 60% menos do que ainda o acerta.'), N(p, 'selfSlow', 'Velocidade do dono (0-1)', 0.05, 'Sobre a caminhada; dentro do campo ele não corre, não voa e não dá dash. 1 = livre.'),
      N(p, 'slowK', 'Velocidade dos inimigos dentro (0-1)', 0.05), N(p, 'weakK', 'Dano que os inimigos dentro causam (x)', 0.05, '0,6 = batem 40% mais fraco.'),
      N(p, 'blockCost', 'Golpe defendido: essência fixa', 0.5), N(p, 'blockPerDmg', 'Golpe defendido: essência por ponto de dano', 0.05), N(p, 'blockMax', 'Quebra com golpe mais forte que (dano)', 5), N(p, 'blockPerTech', 'Aguenta mais por ponto de Técnica (dano)', 0.5),
      N(p, 'leak', 'Passa do golpe defendido (0-1)', 0.05), N(p, 'breakLeak', 'Passa do golpe que quebrou (0-1)', 0.05), ...techFields(p), C(p, 'domeFollow', 'Anda com quem lançou'), N(p, 'camPull', 'Câmera se afasta (m)', 0.5)],
    projectile: (p) => [N(p, 'speed', 'Velocidade (m/s)', 1), N(p, 'accel', 'Aceleração (m/s²)', 1, 'Positivo: fica mais rápido. Negativo: vai freando.'), N(p, 'gravity', 'Queda (m/s²)', 0.5), N(p, 'size', 'Tamanho do núcleo (m)', 0.05), N(p, 'maxTime', 'Explode sozinho depois de (s)', 0.1),
      N(p, 'count', 'Quantos de uma vez', 1), N(p, 'spread', 'Abertura do leque (°)', 1), N(p, 'shotDelay', 'Intervalo entre eles (s)', 0.01, 'Rajada: sai um depois do outro.'),
      N(p, 'steer', 'Segue a mira (°/s)', 10, 'Vira na direção da mira durante o voo. 0 = vai reto.'), N(p, 'homing', 'Procura alvos (°/s)', 10, 'Vira sozinho para o alvo mais perto. 0 = não.'), N(p, 'homingRange', 'Procura até (m)', 1),
      N(p, 'pierce', 'Atravessa alvos (qtd)', 1), N(p, 'bounces', 'Quica no chão (vezes)', 1), N(p, 'bounceK', 'Força do quique (x)', 0.05)],
    nova: (p) => [N(p, 'growTime', 'Tempo da onda (s)', 0.05, 'A onda cresce até o raio do acerto neste tempo.'), N(p, 'size', 'Núcleo carregando (m)', 0.05)],
    strike: (p) => [N(p, 'range', 'Distância máxima (m)', 1), N(p, 'delay', 'Tempo caindo (s)', 0.05), N(p, 'height', 'Altura da coluna (m)', 1), N(p, 'width', 'Largura da coluna (m)', 0.05),
      C(p, 'column', 'Mostrar a coluna (shader)'), C(p, 'skyBolt', 'Raio caindo do céu', 'Um raio de verdade cai no ponto (como o Relâmpago).'), N(p, 'size', 'Núcleo carregando (m)', 0.05)],
    cone: (p) => [N(p, 'range', 'Distância (m)', 1), N(p, 'angle', 'Abertura (°)', 1, '360 = em volta toda.'), N(p, 'speed', 'Velocidade da rajada (m/s)', 1), N(p, 'size', 'Núcleo carregando (m)', 0.05),
      C(p, 'coneBoom', 'Explode ao bater', 'A onda para e explode (Raio do acerto) ao encostar num obstáculo ou alvo na frente.')],
    spray: (p) => [note('Segure a tecla: as chamas saem da mão na direção da mira e atravessam todos no caminho. Soltar (ou acabar a Duração) para. Dano = por segundo.'),
      N(p, 'range', 'Alcance (m)', 0.5), N(p, 'angle', 'Abertura (°)', 1, 'O jato vai engrossando com a distância.'), N(p, 'width', 'Grossura na mão (m)', 0.05), N(p, 'duration', 'Tempo máximo (s)', 0.5), N(p, 'tick', 'Acerta a cada (s)', 0.05),
      N(p, 'heatTime', 'Calor: tempo até o máximo (s)', 0.1, 'Segurando, as chamas esquentam: mais dano e +35% de alcance. 0 = sem calor.'), N(p, 'heatMax', 'Calor: dano no máximo (x)', 0.05), N(p, 'size', 'Brilho na mão (m)', 0.05)],
    leap: (p) => [note('Pula na direção da mira e explode (Raio do acerto) ao cair, ao bater em alguém ou numa parede. Tecla de novo no ar: impulso extra ou mergulho.'),
      N(p, 'leapUp', 'Força para cima (m/s)', 0.5), N(p, 'leapForward', 'Avanço (m/s)', 0.5), N(p, 'maxTime', 'Tempo máximo no ar (s)', 0.1),
      N(p, 'airJumps', 'Impulsos extras no ar (tecla de novo)', 1), N(p, 'airUp', 'Força do impulso extra (m/s)', 0.5),
      C(p, 'dive', 'Tecla no ar mergulha', 'Despenca até o ponto mirado: explosão maior (vale mais que os impulsos extras).', reAll),
      ...(p.dive ? [N(p, 'diveSpeed', 'Velocidade do mergulho (m/s)', 1), N(p, 'diveBoost', 'Explosão do mergulho (x)', 0.05)] : []),
      C(p, 'flightDamage', 'Queima quem atravessar no ar')],
    rain: (p) => [note('Projéteis caem do céu sobre a área mirada, um atrás do outro; cada um explode (Raio do acerto). Shader = projéteis.'),
      N(p, 'range', 'Distância máxima da mira (m)', 1), N(p, 'area', 'Raio da área (m)', 0.5), N(p, 'count', 'Quantos projéteis', 1), N(p, 'duration', 'Tempo caindo (s)', 0.1),
      N(p, 'height', 'Altura de onde caem (m)', 1), N(p, 'speed', 'Velocidade da queda (m/s)', 1), N(p, 'size', 'Tamanho do projétil (m)', 0.05)],
    beam: (p) => [N(p, 'range', 'Distância (m)', 1), C(p, 'hold', 'Dura enquanto segura a tecla', 'A Duração vira o tempo máximo.'), N(p, 'duration', 'Duração (s)', 0.1), N(p, 'steer', 'Segue a mira (°/s)', 10, '0 = o feixe fica parado onde foi lançado.'),
      N(p, 'tick', 'Acerta a cada (s)', 0.05), N(p, 'width', 'Largura (m)', 0.02), N(p, 'size', 'Brilho na mão (m)', 0.05)],
    grab: (p) => [note('Pega quem estiver na linha da mira; o alvo acompanha a mira. Apertar a tecla de novo (ou acabar a Duração) estoura: dano final e arremesso. Shader = esfera em volta do alvo.'),
      N(p, 'range', 'Distância da mira (m)', 1), N(p, 'grabWidth', 'Folga da mira (m)', 0.1), N(p, 'duration', 'Tempo preso (s)', 0.1), N(p, 'burst', 'Dano ao estourar', 1),
      N(p, 'minDist', 'Distância mínima (m)', 0.5), N(p, 'follow', 'Rapidez seguindo a mira', 0.5), N(p, 'lift', 'Sobe ao prender (m)', 0.1), N(p, 'throwForce', 'Arremesso (x)', 0.1),
      N(p, 'maxThrow', 'Arremesso máximo (m/s)', 1), N(p, 'grabSize', 'Tamanho da esfera (x)', 0.05), C(p, 'bosses', 'Pode prender bosses')],
    vortex: (p) => [note('Segure a tecla: o funil aparece na mira e anda até ela pelo chão; soltar (ou acabar a Duração) desfaz. Para uma cópia fiel do Tornado, clique nele na lista "Poderes do jogo".'),
      N(p, 'duration', 'Tempo máximo (s)', 0.5), N(p, 'growTime', 'Formar / desfazer (s)', 0.05), N(p, 'speed', 'Velocidade (m/s)', 0.5), N(p, 'turn', 'Virar (rad/s)', 0.1),
      N(p, 'minDist', 'Distância mínima (m)', 1), N(p, 'range', 'Distância máxima (m)', 1), N(p, 'height', 'Altura do funil (m)', 1), N(p, 'width', 'Largura do funil (m)', 0.5),
      N(p, 'pull', 'Sucção', 0.5), N(p, 'liftForce', 'Levantar', 0.5), N(p, 'edgeDamage', 'Dano na borda (fração)', 0.05), C(p, 'bosses', 'Levanta bosses')],
    orb: (p) => [note('Segure a tecla: o orbe sai da mão e segue a mira no ar, para os lados, para cima e para baixo. Termina ao soltar, quando acaba a essência ou no tempo máximo.'),
      N(p, 'speed', 'Velocidade (m/s)', 0.5), N(p, 'turn', 'Rapidez para virar', 0.1), N(p, 'minDist', 'Distância mínima (m)', 0.5), N(p, 'range', 'Distância máxima (m)', 0.5), N(p, 'floorGap', 'Altura mínima do chão (m)', 0.1), N(p, 'duration', 'Tempo máximo (s)', 1),
      N(p, 'size', 'Tamanho no começo: raio (m)', 0.05), N(p, 'growTo', 'Cresce até (x)', 0.1), N(p, 'growSecs', 'Tempo para crescer (s)', 0.5),
      N(p, 'pull', 'Força da sucção', 0.5),
      N(p, 'suckRange', 'Distância da sucção (x raio)', 0.05, 'Até onde o orbe puxa gente, destroços, poeira e pedaços dos prédios.'),
      N(p, 'suckNear', 'Força colado no orbe (x)', 0.05), N(p, 'suckFar', 'Força na borda da sucção (x)', 0.05),
      N(p, 'suckCurve', 'Queda da força com a distância', 0.05, '1 = cai em linha reta · 2 ou mais = só é forte bem perto · menos de 1 = forte até longe.'),
      N(p, 'edgeDamage', 'Dano na borda (fração)', 0.05), C(p, 'capture', 'Engole quem chega ao centro', 'Fica preso girando até o poder acabar.', reAll),
      ...(p.capture ? [N(p, 'coreK', 'Raio que engole (x tamanho)', 0.05), N(p, 'maxHeld', 'Engole no máximo (qtd)', 1)] : []),
      N(p, 'resistMin', 'Resistência que escapa (0-1)', 0.05, 'Quem tem essa resistência ou mais não é engolido: fica lento e é puxado devagar.'), N(p, 'slowK', 'Velocidade de quem resiste (0-1)', 0.05, '0,4 = anda a 40% da velocidade.'), C(p, 'bosses', 'Engole bosses'),
      N(p, 'burst', 'Dano ao soltar', 1), N(p, 'throwForce', 'Arremesso ao soltar (x)', 0.1), N(p, 'maxThrow', 'Arremesso máximo (m/s)', 1), N(p, 'swirl', 'Arrastar as partículas do mundo (x)', 0.1),
      N(p, 'ripRange', 'Arranca pedaços dos prédios até (x sucção)', 0.05, '0 = não destrói o mapa. Os pedaços voam para o centro e são engolidos.'), N(p, 'rip', 'Pedaços arrancados por segundo', 0.5),
      N(p, 'ripSize', 'Tamanho dos pedaços (raio, m)', 0.05), N(p, 'ripWhole', 'Objetos até (m³) saem inteiros', 1),
      N(p, 'ripGrow', 'Maior = arranca mais por segundo (x)', 0.05, '1 = com o dobro do tamanho arranca o dobro de pedaços por segundo. 0 = sempre igual.'),
      N(p, 'mapEat', 'Some na hora o que ele encosta (x raio)', 0.05, 'Partes dos prédios que encostam no orbe somem na hora. 0 = desligado.'),
      N(p, 'dustSpiral', 'Cortina de poeira em espiral (x)', 0.05, 'Nasce do chão embaixo do orbe e sobe girando até ele. 0 = sem.'), N(p, 'dustSpiralOpacity', 'Opacidade da cortina', 0.01)],
  };

  function explosionPart(p) {
    const ex = section('💥 Explosão e onda de choque', false);
    ex.body.append(note('A mesma explosão dos poderes do jogo: clarão, onda de choque com vento, fumaça e flare. "Do elemento" usa a de fogo/raio/vento (neutra nos elementos novos).'), select(p, 'explosion', 'Explosão', EXPLOSION_TYPES, { onChange: reAll }));
    if (p.explosion !== 'none') ex.body.append(
      N(p, 'exScale', 'Tamanho (x raio)', 0.05), N(p, 'exPower', 'Força', 0.05), N(p, 'exFlash', 'Clarão'), N(p, 'exFlashTime', 'Duração do clarão (s)', 0.02), N(p, 'exShockSpeed', 'Velocidade da onda (m/s)', 5), N(p, 'exShockReach', 'Tamanho da onda (x raio)'),
      N(p, 'exForce', 'Força da onda', 0.1, 'Aumenta a esfera da onda e o vento que ela leva.'), N(p, 'exWindReach', 'Alcance do vento (x)'), N(p, 'exWindLinger', 'Vento demorando (x)'), N(p, 'exLiftDust', 'Poeira levantada (x)'),
      N(p, 'exSmoke', 'Fumaça (x)'), N(p, 'exSmokeTime', 'Duração da fumaça (s)', 0.5), N(p, 'exSmokeDrag', 'Arrasto da fumaça'), N(p, 'exFlare', 'Flare (x)'), N(p, 'exFlareDelay', 'Atraso do flare (s)', 0.05), N(p, 'exFlareTime', 'Duração do flare (s)', 0.05), N(p, 'exFlareSize', 'Tamanho do flare', 0.01),
      N(p, 'exLight', 'Luz no cenário (x)'), N(p, 'exLightRange', 'Alcance da luz (x raio)', 0.5), N(p, 'exLightTime', 'Duração da luz (s)', 0.05));
    ex.body.append(C(p, 'shock', 'Onda de choque (casca)', 'Casca brilhante que se expande no impacto.', reAll));
    if (p.shock) ex.body.append(color(p, 'shockColor', 'Cor', { onChange: changed }), N(p, 'shockGlow', 'Brilho'), N(p, 'shockSize', 'Tamanho (x raio)', 0.05), N(p, 'shockTime', 'Duração (s)', 0.05, 'Na Onda em volta vale o Tempo da onda.'), C(p, 'shockRing', 'Anel no chão'));
    ex.body.append(N(p, 'screenFlash', 'Clarão na tela', 0.05), N(p, 'shockBolts', 'Raios saindo (qtd)', 1), N(p, 'groundArcs', 'Arcos no chão (qtd)', 1));
    return ex;
  }
  function groundPart(p) {
    const gd = section('🔥 Chão e ⚡ raios', false);
    gd.body.append(N(p, 'scorch', 'Queimar a grama (x)', 0.05, 'Marca queimada onde a explosão encosta no chão.'), N(p, 'fires', 'Focos de fogo (qtd)', 1), N(p, 'fireTime', 'Fogo dura (s)', 0.5),
      N(p, 'chargeArcs', 'Arcos na mão carregando (/s)', 1), N(p, 'chain', 'Raios pulando para alvos (qtd)', 1, 'Como a Lança de Raio: acertam (e eletrocutam) quem estiver perto do impacto.'), N(p, 'chainRange', 'Distância dos pulos (m)', 0.5));
    return gd;
  }

  // ---------- Visual ----------
  function lookPart(p) {
    const a = section('Núcleo, luz e distorção', true);
    a.body.append(C(p, 'core', 'Mostrar núcleo', 'Forma com o shader na mão / no corpo do poder. Desligue para usar só camadas.', reAll), select(p, 'impact', 'Forma da explosão', IMPACT_SHAPES, { onChange: changed }),
      color(p, 'light', 'Cor da luz', { onChange: changed }), N(p, 'lightPower', 'Força da luz', 1));
    if (p.kind === 'orb') {
      a.body.append(C(p, 'lens', 'Distorcer a imagem em volta (lente)', 'Curva o cenário atrás do poder, como a gravidade de um buraco negro.', reAll));
      if (p.lens) a.body.append(N(p, 'lensPower', 'Força da distorção', 0.05), N(p, 'lensSize', 'Alcance da distorção (x tamanho)', 0.1));
    }
    const s = section('Shader do núcleo', true);
    s.body.append(parts.shaderFields(p.shader, { core: true }));
    return [a, s];
  }
  function animationPart(p) {
    const out = parts.animPart(p);
    const m = section('Modelos 3D', true);
    m.body.append(note('Modelos 3D (GLB, FBX...) entram como camada, presos ao poder, à mão, ao corpo ou ao impacto, com ou sem shader e com as animações do arquivo.'),
      button('Abrir a aba Camadas', () => { tab = 'camadas'; renderForm(); }, 'pri'));
    out.push(m);
    return out;
  }

  return {
    page,
    onShow() {
      preview.show();
      if (!draft && !loading) load();
    },
    onHide() { preview.hide(); },
    get dirty() { return dirty; },
    get draft() { return draft; }, get sel() { return sel; },
    select(s) { sel = s; renderAll(); },
    showTab(k) { tab = k; renderForm(); },
    castNow, save, reload: load, copyGamePower, changed, test: preview,
    get preview() { return preview.state; },
  };
}
