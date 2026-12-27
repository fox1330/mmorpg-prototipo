import * as THREE from 'three';
import { smoothGL } from '../look/smooth-gl.js';
import { el, select, button } from './form.js';
import { createModelLookEditor } from './model-look.js';
import { createModelSkin } from '../modelskin/skin.js';
import { WEREWOLF_ENABLED } from '../werewolf-switch.js';
import { GAME_MODEL_KINDS, normalizeGameModels, normalizeModelLook } from '../modelskin/defaults.js';
import { gameModels } from '../modelskin/game.js';
import { buildAnimal } from '../animals.js';
import { BOSS_TYPES } from '../bosses/index.js';
import { buildModel } from '../player.js';
import { loadModel } from '../models.js';

// ---------------------------------------------------------------------------
// Aba "Criaturas do jogo": troca o corpo das criaturas que já vêm no jogo (vaca, boi, ovelha,
// lobisomem, Colosso e Kheigar) por um modelo importado, escolhendo a animação de cada estado.
// (As criaturas do catálogo têm a própria aba; os aldeões, a aba NPCs.)
// "Salvar" grava em assets/creatures/game-models.json e todos passam a ver o modelo novo.
// ---------------------------------------------------------------------------
export function createGameModelsTab(E) {
  const { api, say } = E;
  const page = el('div', { style: 'flex-direction:row;min-height:0' });
  const listEl = el('div', { class: 'ed-list', style: 'width:230px;flex-shrink:0;border-right:1px solid rgba(255,255,255,.08);padding:8px' });
  const formEl = el('div', { style: 'flex:1;min-width:0;overflow:auto;padding:12px 18px' });
  page.append(listEl, formEl);

  const ids = Object.keys(GAME_MODEL_KINDS).filter((id) => id !== 'werewolf' || WEREWOLF_ENABLED);
  let models = {}, sel = ids[0], dirty = false;
  const saveBtn = button('💾 Salvar', () => save(), 'pri');
  const mark = (v = true) => { dirty = v; saveBtn.disabled = !dirty; saveBtn.textContent = dirty ? '💾 Salvar (alterado)' : '💾 Salvar'; };
  const ml = createModelLookEditor(E, { onChange: () => { mark(); renderList(); }, onModel: (look, fit) => { if (fit && pskin) pskin.applyLook(); else rebuildPreview(); } });
  const redraw = () => { const k = formEl.scrollTop; renderForm(); formEl.scrollTop = k; };

  function load() {
    models = JSON.parse(JSON.stringify(gameModels.data.models));
    mark(false); renderList(); renderForm();
  }
  async function save() {
    try {
      for (const id of ids) if (models[id]) await ml.commit(models[id]);
      say('Salvando...');
      const out = normalizeGameModels({ models });
      const saved = await api.saveGameModels(out);
      gameModels.set(saved);
      models = JSON.parse(JSON.stringify(saved.models));
      mark(false); renderList(); renderForm();
      say('Modelos das criaturas do jogo salvos ✓', 'ok');
    } catch (e) { say('Erro ao salvar: ' + e.message, 'err'); }
  }

  function renderList() {
    listEl.innerHTML = '';
    listEl.append(saveBtn, el('div', { class: 'ed-note' }, 'Criaturas que já vêm no jogo. As do catálogo ficam na aba Criaturas; os aldeões, na aba NPCs.'));
    for (const id of ids) {
      const on = models[id]?.useModel && (models[id].model || ml.isPending(models[id]));
      listEl.append(el('div', { class: 'ed-item' + (id === sel ? ' on' : ''), onclick: () => { sel = id; renderList(); renderForm(); } },
        el('span', { style: 'flex:1' }, GAME_MODEL_KINDS[id].name), on ? el('span', { class: 'tag', title: 'usa modelo importado' }, 'modelo') : null));
    }
  }

  // ---------- pré-visualização ----------
  const W = 260, H = 320;
  const view = el('canvas', { width: W, height: H, style: `width:${W}px;height:${H}px;border-radius:10px;background:radial-gradient(#2a3442,#141a22)` });
  let renderer = null, pscene = null, pcam = null, pivot = null, raf = 0, shown = false, pskin = null, last = 0, buildN = 0;
  const pslot = { v: 'idle' };
  let gl = null;
  function initPreview() {
    renderer = new THREE.WebGLRenderer({ canvas: view, antialias: true, alpha: true }); gl = smoothGL(renderer);
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    renderer.setSize(W, H, false);
    pscene = new THREE.Scene();
    pscene.add(new THREE.HemisphereLight(0xffffff, 0x556070, 1.4));
    const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(2, 4, 3); pscene.add(d);
    pcam = new THREE.PerspectiveCamera(32, W / H, 0.1, 400);
    pivot = new THREE.Group();
    pscene.add(pivot);
  }
  // corpo padrão (o que aparece sem modelo importado)
  function defaultBody(id) {
    const g = new THREE.Group();
    if (GAME_MODEL_KINDS[id].slots.graze) { const a = buildAnimal(id, 3); a.root.scale.setScalar(a.size || 1); g.add(a.root); }
    else if (id.startsWith('boss:')) { const B = BOSS_TYPES.find((b) => 'boss:' + b.id === id); if (B) g.add(B.build().root); }
    else if (id === 'werewolf') { const n = buildN; loadModel('./assets/models/werewolf.fbx', { height: 2.7 }).then((m) => { if (n === buildN) g.add(m.root); }).catch(() => {}); }
    else { const m = buildModel({ skinColor: 0x9e2a12, clothColor: 0x140c0a, pantsColor: 0x140c0a }); m.root.scale.setScalar(1.35); g.add(m.root); }
    return g;
  }
  function rebuildPreview() {
    if (!renderer) { try { initPreview(); } catch { return; } }
    buildN++;
    pskin?.dispose(); pskin = null;
    for (const c of [...pivot.children]) pivot.remove(c);
    const look = models[sel];
    const body = defaultBody(sel);
    pivot.add(body);
    const A = look?.useModel ? ml.assets(look) : null;
    if (A) pskin = createModelSkin(body, look, { assets: A });
    const h = look?.useModel ? look.height : GAME_MODEL_KINDS[sel].height;
    const dist = Math.max(2.2, h * 2.3);
    pcam.position.set(0, h * 0.62, dist); pcam.lookAt(0, h * 0.45, 0);
  }
  function loop() {
    raf = 0;
    if (!shown || !renderer) return;
    pivot.rotation.y += 0.01;
    const now = performance.now(), dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    pskin?.update(dt, pslot.v);
    if (gl.ready(pscene, pcam)) renderer.render(pscene, pcam);
    raf = requestAnimationFrame(loop);
  }

  function renderForm() {
    formEl.innerHTML = '';
    const K = GAME_MODEL_KINDS[sel];
    if (!models[sel]) models[sel] = normalizeModelLook({}, K.height);
    const look = models[sel];
    if (!K.slots[pslot.v]) pslot.v = 'idle';
    const right = el('div', { style: 'flex:1;min-width:0' },
      el('h3', { style: 'margin:0 0 8px' }, K.name),
      ...ml.sections(models, sel, K.slots, K.height, redraw),
      el('div', { style: 'display:flex;gap:8px;margin-top:8px' },
        button('Voltar ao corpo do jogo', () => { look.useModel = false; mark(); rebuildPreview(); renderList(); renderForm(); })));
    formEl.append(el('div', { style: 'display:flex;gap:18px;align-items:flex-start' },
      el('div', { style: `flex-shrink:0;width:${W}px` }, view, el('div', { class: 'ed-sub', style: 'text-align:center;margin-top:4px' }, 'pré-visualização'),
        look.useModel ? select(pslot, 'v', 'Animação', Object.entries(K.slots)) : null),
      right));
    rebuildPreview();
  }

  return {
    page,
    onShow() { shown = true; if (!dirty) load(); else { renderList(); renderForm(); } if (!raf) raf = requestAnimationFrame(loop); },
    onHide() { shown = false; },
    onEditorClose() { shown = false; },
  };
}
