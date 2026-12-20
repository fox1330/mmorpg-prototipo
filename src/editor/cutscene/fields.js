import { el, num, check, select, text, color, button } from '../form.js';
import { GAME_CREATURES } from '../../cutscene/actors.js';
import { TRACKS, ACTOR_KINDS, TRIGGERS, REPEATS, SOUNDS, PARTICLE_PRESETS } from '../../cutscene/defaults.js';
import { WEAPONS } from '../../combat/weapons.js';
import { ELEMENTS } from '../../powers/elements.js';

// ---------------------------------------------------------------------------
// Formulários do editor de cutscenes, montados a partir de defaults.js.
//   renderFields(caixa, tipo, itens, ctx)    campos de um ou mais keyframes do mesmo tipo (muda todos juntos)
//   actorForm(caixa, ator, ctx)  sceneForm(caixa, cena, ctx)
// ctx = { E, scene(), change(), rerender(), track?, rt?, audio, files, models, pick(rótulo, raio, fn), place?(fn) }
// ---------------------------------------------------------------------------
const opt = (list, none) => (none ? [['', none], ...list] : list);

// arrastar o nome do campo muda o número (campos sem barra)
function dragLabel(row, input, step, onSet) {
  const lab = row.querySelector('.ed-lbl');
  if (!lab) return;
  lab.style.cursor = 'ew-resize';
  lab.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.classList.contains('ed-hint')) return;
    const x0 = e.clientX, v0 = +input.value || 0;
    lab.setPointerCapture(e.pointerId);
    const mv = (m) => { const v = +(v0 + Math.round((m.clientX - x0) / 2) * step * (m.shiftKey ? 10 : 1)).toFixed(4); input.value = v; onSet(v); };
    const up = () => { lab.removeEventListener('pointermove', mv); lab.removeEventListener('pointerup', up); };
    lab.addEventListener('pointermove', mv); lab.addEventListener('pointerup', up);
    e.preventDefault();
  });
}
export function area(obj, key, label, { hint = '', onChange = null } = {}) {
  const ta = el('textarea', { rows: 4, style: 'flex:1;min-width:0;resize:vertical;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.13);border-radius:6px;color:#fff;padding:5px 7px;font:12px system-ui,sans-serif' });
  ta.value = obj[key];
  ta.addEventListener('input', () => { obj[key] = ta.value; onChange?.(ta.value, key); });
  return el('div', { class: 'ed-row', style: 'align-items:flex-start' }, el('label', { class: 'ed-lbl' }, label, hint ? el('span', { class: 'ed-hint', title: hint }, '?') : null), el('div', { class: 'ed-ctl' }, ta));
}

export function sources(ctx) {
  const { E } = ctx, s = ctx.scene();
  return {
    actors: () => s.actors.map((a) => [a.id, `${ACTOR_KINDS[a.kind].icon} ${a.name}`]),
    powers: () => { const l = [...(E.powers.list || [])]; return l.map((p) => [p.id, `${ELEMENTS[p.element]?.icon || '✨'} ${p.name}`]); },
    elements: () => Object.entries(ELEMENTS).map(([id, x]) => [id, `${x.icon} ${x.name}`]),
    weapons: () => Object.values(WEAPONS).map((w) => [w.id, w.name]),
    creatures: () => [...[...E.creatures.defs.values()].map((c) => [c.id, c.name]), ...GAME_CREATURES],
    forms: () => [['none', 'Normal (desfaz)'], ...Object.values(E.cutsceneEnv.forms.types).map((f) => [f.id, `${f.icon || ''} ${f.name}`])],
    bosses: () => [...Object.entries(E.cutsceneEnv.bosses.types).map(([id, T]) => [id, T.def.name]), ['kheigar', 'Kheigar']],
    npcs: () => (E.npcs.defs || []).map((d) => [d.name, d.name]),
    quests: () => (E.quests.defs || []).map((q) => [q.id, q.title || q.id]),
  };
}

export function renderFields(box, type, keys, ctx) {
  const T = TRACKS[type], k = keys[0], S = sources(ctx);
  // muda o campo em todos os selecionados
  const set = (f, again = false) => () => { for (const o of keys) o[f] = k[f]; ctx.change(); if (again) ctx.rerender(); };
  // quem decide se outros campos aparecem redesenha o formulário
  const drives = new Set(['at', 'to', 'look', 'attach', 'aim', 'kind', 'style', 'face', 'loop', 'ramp', 'action']);
  for (const f of T.fields) {
    if (f.show && !f.show(k)) continue;
    const o = { hint: f.hint || '', onChange: set(f.k, drives.has(f.k)) };
    if (f.type === 'num') {
      const wide = f.min != null && f.max != null;
      const row = num(k, f.k, f.label, { ...o, step: f.step, ...(wide ? { min: f.min, max: f.max } : {}) });
      row.dataset.k = f.k;
      if (wide) { // o número digitado pode passar da barra
        const i = row.querySelector('input[type=number]'); i.removeAttribute('min'); i.removeAttribute('max');
      }
      dragLabel(row, row.querySelector('input[type=number]'), f.step || 0.1, (v) => { k[f.k] = v; row.refresh(); set(f.k)(); });
      box.append(row);
      if (f.k === 'z' && ctx.place) box.append(el('div', { class: 'ed-row' }, el('span', { class: 'ed-lbl' }), button('📍 Clicar no mundo', () => ctx.place(k))));
    } else if (f.type === 'bool') box.append(check(k, f.k, f.label, o));
    else if (f.type === 'color') box.append(color(k, f.k, f.label, o));
    else if (f.type === 'text') box.append(f.long ? area(k, f.k, f.label, o) : text(k, f.k, f.label, { ...o, maxlength: 200 }));
    else if (f.type === 'select') {
      if (f.preset) o.onChange = (v) => { const p = { ...PARTICLE_PRESETS[v] }; delete p.name; for (const x of keys) Object.assign(x, p, { preset: v }); ctx.change(); ctx.rerender(); };
      box.append(select(k, f.k, f.label, f.opts, o));
    } else if (f.type === 'actor') box.append(select(k, f.k, f.label, opt(S.actors(), f.none || '(escolha)'), o));
    else if (f.type === 'power') box.append(select(k, f.k, f.label, S.powers(), o));
    else if (f.type === 'element') box.append(select(k, f.k, f.label, S.elements(), o));
    else if (f.type === 'weapon') box.append(select(k, f.k, f.label, S.weapons(), o));
    else if (f.type === 'form') box.append(select(k, f.k, f.label, S.forms(), o));
    else if (f.type === 'creature') box.append(select(k, f.k, f.label, opt(S.creatures(), '(escolha)'), o));
    else if (f.type === 'boss') box.append(select(k, f.k, f.label, opt(S.bosses(), '(escolha)'), o));
    else if (f.type === 'anim') animField(box, k, f, ctx, set(f.k));
    else if (f.type === 'sound') soundField(box, k, f, keys, ctx, set(f.k));
  }
}

// lista de animações com busca
function animField(box, k, f, ctx, onSet) {
  const a = ctx.rt?.actors.get(ctx.track?.actor);
  const all = a?.anims() || [];
  const list = el('select', { size: 7, style: 'width:100%;height:120px' });
  const q = el('input', { type: 'text', placeholder: 'Procurar animação...', style: 'width:100%;box-sizing:border-box' });
  const fill = () => {
    list.innerHTML = '';
    const s = q.value.toLowerCase();
    const has = all.some(([v]) => v === k.anim);
    if (!has) list.append(el('option', { value: k.anim }, `${k.anim.replace(/^\w+:/, '')}${all.length ? ' (este ator não tem)' : ''}`));
    for (const [v, n] of all) if (!s || n.toLowerCase().includes(s) || v === k.anim) list.append(el('option', { value: v }, n));
    list.value = k.anim;
  };
  q.addEventListener('input', fill);
  list.addEventListener('change', () => { k.anim = list.value; onSet(); });
  fill();
  box.append(el('div', { style: 'padding:3px 0' }, el('div', { class: 'ed-sub', style: 'margin-bottom:3px' }, `${f.label} (${all.length}${all.length ? '' : ': modelo carregando ou sem animação'})`), q, list),
    el('div', { class: 'ed-row' }, button('↻ Recarregar lista', () => ctx.rerender()), button('⏱ Duração natural', () => { const L = a?.clipLength(k.anim); if (L) { k.d = +(L / k.speed).toFixed(3); ctx.change(); ctx.rerender(); } })));
}

function soundField(box, k, f, keys, ctx, onSet) {
  const s = el('select', { style: 'flex:1' });
  const fill = () => {
    s.innerHTML = '';
    s.append(el('optgroup', { label: 'Prontos' }, Object.entries(SOUNDS).map(([id, n]) => el('option', { value: 'synth:' + id }, n))));
    if (ctx.files.length) s.append(el('optgroup', { label: 'Arquivos' }, ctx.files.map((n) => el('option', { value: 'file:' + n }, n))));
    s.value = k.src;
    if (s.value !== k.src) { s.append(el('option', { value: k.src }, k.src + ' (não encontrado)')); s.value = k.src; }
  };
  fill();
  s.addEventListener('change', () => { k.src = s.value; onSet(); });
  const up = el('input', { type: 'file', accept: '.mp3,.ogg,.wav,.m4a,.webm', style: 'display:none' });
  up.addEventListener('change', async () => {
    const file = up.files[0];
    up.value = '';
    if (!file) return;
    ctx.say('Enviando ' + file.name + '...');
    try {
      const name = await ctx.E.api.uploadAudio(file);
      if (!ctx.files.includes(name)) ctx.files.push(name);
      k.src = 'file:' + name; onSet(); fill(); ctx.say('Som enviado ✓', 'ok');
    } catch (e) { ctx.say('Erro ao enviar: ' + e.message, 'err'); }
  });
  let h = null;
  box.append(el('div', { class: 'ed-row' }, el('label', { class: 'ed-lbl' }, f.label), el('div', { class: 'ed-ctl' }, s)),
    el('div', { class: 'ed-row', style: 'flex-wrap:wrap' }, button('▶ Ouvir', () => { h?.stop(0.1); h = ctx.audio.play(k.src, { volume: k.volume, pitch: k.pitch, dur: Math.min(6, k.d) }); }),
      button('⬆ Enviar arquivo', () => up.click()), up,
      k.src.startsWith('file:') ? button('⏱ Duração do arquivo', async () => { const d = await ctx.audio.durationOf(k.src.slice(5)); if (d) { for (const x of keys) x.d = +(d / x.pitch).toFixed(2); ctx.change(); ctx.rerender(); } }) : null));
}

export function actorForm(box, a, ctx) {
  const S = sources(ctx), K = ACTOR_KINDS[a.kind];
  const ch = () => ctx.change(), re = () => { ctx.change(); ctx.rerender(); };
  const n = (k, l, step = 0.1, o = {}) => { const r = num(a, k, l, { step, onChange: ch, ...o }); r.dataset.k = k; dragLabel(r, r.querySelector('input[type=number]'), step, (v) => { a[k] = v; r.refresh(); ch(); }); box.append(r); };
  box.append(el('div', { class: 'ed-note' }, K.hint), text(a, 'name', 'Nome', { onChange: ch }));
  if (a.kind === 'npc') box.append(select(a, 'ref', 'Aldeão', opt(S.npcs(), '(escolha)'), { onChange: ch }));
  if (a.kind === 'creature') box.append(select(a, 'ref', 'Criatura', opt(S.creatures(), '(escolha)'), { onChange: ch }));
  if (a.kind === 'model') { box.append(select(a, 'ref', 'Arquivo', opt(ctx.models.map((m) => [m, m]), '(escolha)'), { onChange: ch })); n('size', 'Altura (m)', 0.1, { min: 0.1, max: 30 }); n('yaw', 'Giro do modelo (°)', 1, { min: -180, max: 180 }); }
  if (a.kind === 'human') box.append(color(a, 'skin', 'Pele', { onChange: ch }), color(a, 'cloth', 'Roupa', { onChange: ch }), color(a, 'pants', 'Calça', { onChange: ch }));
  if (a.kind === 'human' || a.kind === 'npc') box.append(select(a, 'weapon', 'Arma na mão', S.weapons(), { onChange: ch }));
  if (a.kind === 'shape') {
    box.append(select(a, 'shape', 'Forma', [['box', 'Caixa'], ['sphere', 'Esfera'], ['cylinder', 'Cilindro']], { onChange: ch }), color(a, 'color', 'Cor', { onChange: ch }));
    n('w', 'Largura (m)', 0.1, { min: 0.05, max: 40 }); n('h', 'Altura (m)', 0.1, { min: 0.05, max: 40 }); n('d', 'Fundo (m)', 0.1, { min: 0.05, max: 40 }); n('glow', 'Brilho (x)', 0.1, { min: 0, max: 10 });
  }
  box.append(el('h4', {}, 'Onde começa'));
  if (ctx.scene().tracks.some((t) => t.type === 'move' && t.actor === a.id && t.keys.length)) box.append(el('div', { class: 'ed-note' }, 'Este ator tem trilha de movimento: quem manda na posição são os keyframes dela.'));
  n('x', 'X (m)'); n('y', 'Y (m)'); n('z', 'Z (m)'); n('ry', 'Virado para (°)', 1, { min: -180, max: 180 });
  n('scale', 'Tamanho (x)', 0.01, { min: 0.05, max: 10 });
  if (ctx.place) box.append(el('div', { class: 'ed-row' }, el('span', { class: 'ed-lbl' }), button('📍 Clicar no mundo', () => ctx.place(a))));
  box.append(check(a, 'ground', 'Y conta do chão', { onChange: re, hint: 'Ligado: Y é a altura acima do terreno. Desligado: altura no mundo.' }),
    check(a, 'hidden', 'Começa escondido', { onChange: ch, hint: 'A trilha "Aparecer" manda nisso quando existe.' }));
}

export function sceneForm(box, s, ctx) {
  const S = sources(ctx), T = s.trigger;
  const ch = () => ctx.change(), re = () => { ctx.change(); ctx.rerender(); };
  box.append(
    text(s, 'name', 'Nome', { onChange: ch }),
    num(s, 'duration', 'Duração (s)', { min: 0.5, step: 0.5, onChange: ch }),
    num(s, 'fps', 'Encaixe (quadros/s)', { min: 1, max: 60, step: 1, onChange: ch, hint: 'De quanto em quanto os keyframes encaixam na linha do tempo.' }),
    num(s, 'bars', 'Faixas pretas', { min: 0, max: 0.3, step: 0.005, onChange: ch }),
    check(s, 'hideHud', 'Esconder a interface', { onChange: ch }),
    check(s, 'skippable', 'Dá para pular', { onChange: ch }),
    check(s, 'freeze', 'O mundo para', { onChange: ch, hint: 'Inimigos, aldeões e animais ficam parados durante a cena (só no solo).' }),
    check(s, 'protect', 'Jogador não leva dano', { onChange: ch }),
    check(s, 'hideNpcs', 'Esconder aldeões e animais', { onChange: ch }),
    check(s, 'hideCreatures', 'Esconder criaturas e bosses', { onChange: ch, hint: 'Também esconde o boneco de treino.' }),
    el('h4', {}, 'Quando toca'),
    select(T, 'type', 'Começa', Object.entries(TRIGGERS), { onChange: re }));
  if (T.type === 'key') {
    const b = button(T.key.replace(/^Key|^Digit/, ''), () => {
      b.textContent = 'aperte a tecla...';
      const on = (e) => { e.preventDefault(); e.stopImmediatePropagation(); removeEventListener('keydown', on, true); if (e.code !== 'Escape') T.key = e.code; re(); };
      addEventListener('keydown', on, true);
    });
    box.append(el('div', { class: 'ed-row' }, el('label', { class: 'ed-lbl' }, 'Tecla'), el('div', { class: 'ed-ctl' }, b)));
    const use = ctx.E?.cutscenes?.keyUse(T.key);
    if (use) box.append(el('div', { class: 'ed-note' }, `⚠️ Esta tecla já é usada no jogo: ${use}. Escolha outra, senão a cena pode não começar.`));
  } else if (T.type === 'area') {
    box.append(num(T, 'x', 'X (m)', { step: 0.5, onChange: ch }), num(T, 'z', 'Z (m)', { step: 0.5, onChange: ch }), num(T, 'r', 'Raio (m)', { min: 1, max: 60, step: 0.5, onChange: ch }));
    if (ctx.pick) box.append(el('div', { class: 'ed-row' }, el('span', { class: 'ed-lbl' }), button('📍 Escolher no mapa', () => ctx.pick('área que começa a cena', T.r, (p) => { T.x = p.x; T.z = p.z; re(); }))));
  } else if (T.type === 'talk') box.append(select(T, 'ref', 'Aldeão', opt(S.npcs(), '(escolha)'), { onChange: ch }));
  else if (T.type === 'kill') box.append(select(T, 'ref', 'Criatura', opt([...S.creatures().map(([id, n]) => ['creature:' + id, n]), ...S.bosses().map(([id, n]) => ['boss:' + id, '👑 ' + n])], '(escolha)'), { onChange: ch }));
  else if (T.type === 'quest') box.append(select(T, 'ref', 'Quest', opt(S.quests(), '(escolha)'), { onChange: ch }));
  if (T.type !== 'manual') box.append(num(T, 'delay', 'Espera antes (s)', { min: 0, max: 30, step: 0.1, onChange: ch }), select(T, 'repeat', 'Repete', Object.entries(REPEATS), { onChange: ch }));
  box.append(el('h4', {}, 'No fim'),
    select(s, 'after', 'O jogador fica', [['back', 'Onde estava'], ['actor', 'Onde o dublê terminou'], ['point', 'Num ponto']], { onChange: re, hint: 'No multiplayer o servidor manda na posição: ele sempre fica onde estava.' }));
  if (s.after === 'point') {
    box.append(num(s, 'ax', 'X (m)', { step: 0.5, onChange: ch }), num(s, 'az', 'Z (m)', { step: 0.5, onChange: ch }), num(s, 'ary', 'Virado para (°)', { min: -180, max: 180, step: 1, onChange: ch }));
    if (ctx.pick) box.append(el('div', { class: 'ed-row' }, el('span', { class: 'ed-lbl' }), button('📍 Escolher no mapa', () => ctx.pick('onde o jogador fica no fim', 1, (p) => { s.ax = p.x; s.az = p.z; re(); }))));
  }
  box.append(select(s, 'next', 'Depois toca', opt((ctx.scenes?.() || []).filter((x) => x.id !== s.id).map((x) => [x.id, x.name]), '(nada)'), { onChange: ch }));
}
