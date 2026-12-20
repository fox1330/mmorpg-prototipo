import { el, num, check, select, color, section, button } from './form.js';
import { loadCreatureAssets, forgetAssets } from '../creatures/view.js';
import { SUPPORTED } from '../models.js';
import { normalizeModelLook, SLOT_GUESS } from '../modelskin/defaults.js';

// ---------------------------------------------------------------------------
// Bloco do editor "modelo importado + animações de cada estado" (mesma ideia da aba Jogador),
// usado pelas abas NPCs e Criaturas do jogo.
//   const ml = createModelLookEditor(E, { onChange, onModel })
//   ml.sections(owner, 'look', slots, defHeight) → [seções]  (owner[key] é o look; criado se faltar)
//   ml.assets(look)  → Promise dos arquivos (pré-visualização)
//   await ml.commit(look) → envia os arquivos novos ao servidor (antes de salvar os dados)
// Arquivos escolhidos ficam "pendentes" até salvar, como no editor do jogador.
// ---------------------------------------------------------------------------
const ext = (n) => String(n).split('.').pop().toLowerCase();
const mainFile = (files) => files.find((f) => SUPPORTED.includes(ext(f.name)));
const safeFile = (s) => String(s || '').replace(/^.*[\\/]/, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80);

export function createModelLookEditor(E, { onChange = () => {}, onModel = () => {} } = {}) {
  const pending = new WeakMap();   // look → { model: [File...] | null, anims: [[File...]] }
  const loaded = new WeakMap();    // look → { key, p, A }
  let serverFiles = null;
  const pend = (look) => { let p = pending.get(look); if (!p) pending.set(look, p = { model: null, anims: [] }); return p; };

  function assets(look) {
    const p = pend(look);
    const model = p.model || look.model;
    if (!look.useModel || !model) return null;
    const anims = [...look.animFiles, ...p.anims];
    const key = [typeof model === 'string' ? model : '#' + mainFile(model).name, ...anims.map((a) => (typeof a === 'string' ? a : '#' + mainFile(a).name)), look.inPlace].join('|');
    const c = loaded.get(look);
    if (c && c.key === key) return c.p;
    const rec = { key, A: null };
    rec.p = loadCreatureAssets({ model, animFiles: anims, inPlace: look.inPlace, base: E.assetBase });
    rec.p.then((A) => { rec.A = A; }).catch((e) => E.say?.('Não consegui abrir o modelo: ' + e.message, 'err'));
    loaded.set(look, rec);
    return rec.p;
  }
  const names = (look) => loaded.get(look)?.A?.names || [];
  const isPending = (look) => { const p = pending.get(look); return !!(p && (p.model || p.anims.length)); };

  async function commit(look) {
    const p = pending.get(look);
    if (!p || (!p.model && !p.anims.length)) return false;
    const up = async (files) => { for (const f of files) { E.say?.('Enviando ' + f.name + '...'); await E.api.upload(f, safeFile(f.name)); } return safeFile(mainFile(files).name); };
    if (p.model) look.model = await up(p.model);
    for (const fs of p.anims) { const n = await up(fs); if (!look.animFiles.includes(n)) look.animFiles.push(n); }
    pending.delete(look);
    loaded.delete(look);
    forgetAssets();
    return true;
  }

  function pickFiles(accept, fn) {
    const input = el('input', { type: 'file', multiple: true, accept });
    input.onchange = () => { if (input.files.length) fn([...input.files]); };
    input.click();
  }
  function guess(look, slots) {
    const list = names(look);
    for (const slot of Object.keys(slots)) if (!look.anims[slot] && SLOT_GUESS[slot]) look.anims[slot] = list.find((n) => SLOT_GUESS[slot].test(n)) || '';
    if (!look.anims.idle && list[0]) look.anims.idle = list[0];
    for (const k of Object.keys(look.anims)) if (!look.anims[k]) delete look.anims[k];
  }

  // seções do formulário. redraw() = desenhar o formulário de novo (quem chama decide)
  function sections(owner, key, slots, defHeight = 1.8, redraw = () => {}) {
    if (!owner[key]) owner[key] = normalizeModelLook({}, defHeight);
    const look = owner[key];
    const changed = () => onChange(look);
    const reload = () => { assets(look); onModel(look); const p = assets(look); p?.then(() => redraw()).catch(() => {}); };
    if (serverFiles === null) { serverFiles = []; E.api.files().then((f) => { serverFiles = f; redraw(); }).catch(() => {}); }

    const s = section('Modelo importado', true);
    const mode = { v: look.useModel ? '1' : '0' };
    s.body.append(select(mode, 'v', 'Corpo', [['0', 'Corpo do jogo (padrão)'], ['1', 'Modelo importado']], { onChange: (v) => {
      look.useModel = v === '1'; changed(); reload(); redraw();
    } }));
    if (!look.useModel) { s.body.append(el('div', { class: 'ed-note' }, 'Troque para "Modelo importado" para usar um FBX, GLB, GLTF ou OBJ com animações. O corpo de antes continua por baixo (invisível): física, golpes e vida não mudam.')); return [s]; }
    const p = pend(look);
    const modelName = p.model ? `${mainFile(p.model).name} (novo: vai ao servidor ao salvar)` : look.model || 'nenhum';
    const srvSel = el('select', {}, el('option', { value: '' }, '— modelos no servidor —'), (serverFiles || []).map((f) => el('option', { value: f }, f)));
    srvSel.addEventListener('change', () => {
      if (!srvSel.value) return;
      look.model = srvSel.value; p.model = null; changed();
      const pr = assets(look); onModel(look);
      pr?.then(() => { if (!Object.keys(look.anims).length) guess(look, slots); redraw(); }).catch(() => {});
      redraw();
    });
    s.body.append(
      el('div', { class: 'ed-row' }, el('label', { class: 'ed-lbl' }, 'Modelo'), el('div', { class: 'ed-ctl' }, el('span', { style: 'flex:1;overflow:hidden;text-overflow:ellipsis' }, modelName))),
      el('div', { class: 'ed-row' }, el('label', { class: 'ed-lbl' }, ''), el('div', { class: 'ed-ctl' },
        button('Importar modelo...', () => pickFiles(SUPPORTED.map((e) => '.' + e).join(',') + ',.bin,image/*', (files) => {
          if (!mainFile(files)) { E.say?.('Escolha um arquivo de modelo (' + SUPPORTED.join(', ') + ')', 'err'); return; }
          p.model = files; changed();
          const pr = assets(look); onModel(look);
          pr?.then(() => { guess(look, slots); changed(); redraw(); }).catch(() => {});
          redraw();
        }), 'pri'), srvSel)));
    const al = el('div');
    look.animFiles.forEach((f, i) => al.append(el('div', { class: 'ed-row' }, el('span', { style: 'flex:1' }, '🎞 ' + f),
      el('button', { class: 'ed-mini', onclick: () => { look.animFiles.splice(i, 1); changed(); reload(); redraw(); } }, '✕'))));
    p.anims.forEach((fs, i) => al.append(el('div', { class: 'ed-row' }, el('span', { style: 'flex:1' }, '🎞 ' + mainFile(fs).name + ' (novo)'),
      el('button', { class: 'ed-mini', onclick: () => { p.anims.splice(i, 1); changed(); reload(); redraw(); } }, '✕'))));
    s.body.append(el('div', { class: 'ed-row' }, el('label', { class: 'ed-lbl' }, 'Animações extras'), el('div', { class: 'ed-ctl' },
      button('+ Arquivos de animação', () => pickFiles(SUPPORTED.map((e) => '.' + e).join(','), (files) => {
        for (const f of files) if (mainFile([f])) p.anims.push([f]);
        changed(); reload(); redraw();
      })))), al);
    const n = names(look).length;
    s.body.append(el('div', { class: 'ed-note' }, n ? `Animações no modelo: ${n}.` : (p.model || look.model) ? 'Carregando o modelo...' : 'Importe um modelo ou escolha um que já está no servidor.'));
    const fit = () => { changed(); onModel(look, true); };
    s.body.append(
      num(look, 'height', 'Altura (m)', { min: 0.1, max: 40, step: 0.05, onChange: fit }),
      num(look, 'yaw', 'Girar modelo (°)', { min: -180, max: 180, step: 1, hint: 'Se ele andar de lado ou de costas, gire até olhar para a frente.', onChange: fit }),
      num(look, 'offsetY', 'Subir/descer (m)', { min: -10, max: 10, step: 0.01, onChange: fit }),
      check(look, 'inPlace', 'Animar no lugar', { hint: 'Tira o deslocamento das animações (quem move é o jogo).', onChange: () => { changed(); reload(); } }),
      color(look, 'tint', 'Cor por cima', { allowEmpty: true, onChange: fit }),
      num(look, 'fade', 'Troca suave (s)', { min: 0, max: 1.5, step: 0.05, hint: 'Tempo de mistura quando muda de animação.', onChange: fit }));

    const sa = section('Animações de cada estado', true, el('button', { class: 'ed-mini', title: 'Escolhe pelas palavras no nome (só os vazios)', onclick: (e) => { e.preventDefault(); guess(look, slots); changed(); onModel(look, true); redraw(); } }, '✨ adivinhar'));
    const opts = [['', '— a do estado parecido / parado —'], ...names(look).map((x) => [x, x])];
    for (const [slot, label] of Object.entries(slots)) {
      const o = { v: look.anims[slot] || '' };
      const row = select(o, 'v', label, opts, { onChange: (v) => { if (v) look.anims[slot] = v; else delete look.anims[slot]; changed(); onModel(look, true); } });
      const sp = { v: look.speeds[slot] ?? 1 };
      const spIn = el('input', { type: 'number', min: 0.1, max: 4, step: 0.05, value: sp.v, title: 'velocidade da animação (×)', style: 'width:56px;margin-left:6px' });
      spIn.addEventListener('change', () => { const v = Math.max(0.1, Math.min(4, +spIn.value || 1)); if (v === 1) delete look.speeds[slot]; else look.speeds[slot] = v; changed(); });
      row.querySelector('.ed-ctl').append(spIn, el('span', { class: 'ed-sub', style: 'margin-left:3px' }, '×'));
      sa.body.append(row);
    }
    sa.body.append(el('div', { class: 'ed-note' }, 'Estado vazio usa a animação do estado parecido (correndo → andando → parado). O número ao lado é a velocidade da animação.'));
    return [s, sa];
  }

  return { sections, assets, commit, names, isPending, pending: (look) => pending.get(look) };
}
