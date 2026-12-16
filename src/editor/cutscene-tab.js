import { el, button } from './form.js';
import { normalizeCutscenes, normalizeScene, newScene, slug, TRIGGERS } from '../cutscene/defaults.js';
import { createCutsceneEditor } from './cutscene/editor.js';
import { sceneForm } from './cutscene/fields.js';
import { createPlacer } from './placer.js';

// ---------------------------------------------------------------------------
// Aba Cutscenes do editor: lista das cenas, quando cada uma toca, e a porta para o editor com linha do
// tempo dentro do mundo (src/editor/cutscene/editor.js). Salva sozinho em assets/cutscenes/cutscenes.json.
// ---------------------------------------------------------------------------
export function createCutsceneTab(E) {
  const { api, say } = E, cut = E.cutscenes;
  const page = el('div', { style: 'min-height:0' });
  const list = el('div', { class: 'ed-list', style: 'width:280px;flex-shrink:0;padding:12px;border-right:1px solid rgba(255,255,255,.08)' });
  const form = el('div', { style: 'flex:1;overflow:auto;padding:14px 20px;max-width:760px' });
  page.append(list, form);
  if (!cut) { form.append(el('div', { class: 'ed-empty' }, 'O jogo não passou as cutscenes para o editor.')); return { page }; }

  let work = normalizeCutscenes(null), cur = '', timer = 0, loaded = false;
  const placer = createPlacer(E);
  const find = (id) => work.scenes.find((s) => s.id === id);
  const freeId = (name) => { const b = slug(name) || 'cena'; let id = b, i = 2; while (find(id)) id = `${b}-${i++}`; return id; };

  async function saveNow() {
    clearTimeout(timer); timer = 0;
    const saved = await api.saveCutscenes(work);
    cut.setData(saved);
    say('Cutscenes salvas ✓', 'ok');
  }
  const saveSoon = () => { clearTimeout(timer); say('Alterado...'); timer = setTimeout(() => saveNow().catch((e) => say('Erro ao salvar: ' + e.message, 'err')), 700); };
  const back = () => { E.open(); E.select('cutscenes'); };
  const editor = createCutsceneEditor(E, { save: saveNow, scenes: () => work.scenes, onClose: (b) => { if (b) back(); } });

  function add(scene) { scene.id = freeId(scene.name); work.scenes.push(scene); cur = scene.id; saveSoon(); render(); return scene; }
  function render() {
    list.innerHTML = '';
    const imp = el('input', { type: 'file', accept: '.json', style: 'display:none' });
    imp.addEventListener('change', async () => {
      try { const o = JSON.parse(await imp.files[0].text()); for (const s of o.scenes || [o]) add(normalizeScene(s)); } catch (e) { say('Arquivo inválido: ' + e.message, 'err'); }
    });
    list.append(el('div', { style: 'display:flex;gap:6px;margin-bottom:10px' }, button('+ Nova cutscene', () => editor.open(add(newScene('Cutscene nova'))), 'go'), button('⬆ Importar', () => imp.click()), imp));
    for (const s of work.scenes) list.append(el('div', { class: 'ed-item' + (s.id === cur ? ' on' : ''), onclick: () => { cur = s.id; render(); }, ondblclick: () => editor.open(s) }, '🎬', el('span', { style: 'flex:1' }, s.name), el('span', { class: 'ed-sub' }, `${s.duration}s`)));
    if (!work.scenes.length) list.append(el('div', { class: 'ed-empty' }, 'Nenhuma cutscene ainda.'));

    form.innerHTML = '';
    const s = find(cur);
    if (!s) {
      form.append(el('div', { class: 'ed-note', style: 'max-width:520px;font-size:13px' }, 'Cutscenes são cenas com linha do tempo: câmera, atores, animações, poderes, efeitos, sons, falas e clima, tudo por keyframes. Crie uma ou escolha na lista.'));
      return;
    }
    form.append(
      el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px' },
        button('✏️ Editar na linha do tempo', () => editor.open(s), 'pri'),
        button('▶ Tocar no jogo', async () => { if (timer) await saveNow().catch(() => {}); E.close(); cut.play(normalizeScene(s)); }, 'go'),
        button('⧉ Duplicar', () => add(normalizeScene({ ...JSON.parse(JSON.stringify(s)), name: s.name + ' (cópia)' }))),
        button('⬇ Exportar', () => { const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' })), download: s.id + '.json' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }),
        button('🗑 Apagar', () => { if (!confirm(`Apagar a cutscene "${s.name}"?`)) return; work.scenes = work.scenes.filter((x) => x !== s); for (const x of work.scenes) if (x.next === s.id) x.next = ''; cur = ''; saveSoon(); render(); }, 'bad')),
      el('div', { class: 'ed-sub', style: 'margin-bottom:8px' }, `${s.actors.length} ator(es) · ${s.tracks.length} trilha(s) · ${s.tracks.reduce((n, t) => n + t.keys.length, 0)} keyframe(s) · ${TRIGGERS[s.trigger.type]}`));
    if (E.MP) form.append(el('div', { class: 'ed-note' }, 'Multiplayer: a cena toca só na tela de quem disparou. O mundo não para, e as ações no jogo (criaturas, XP, moedas) só valem no solo.'));
    sceneForm(form, s, { E, scene: () => s, scenes: () => work.scenes, change: saveSoon, rerender: render, files: [], models: [],
      pick: (label, radius, onPlace) => placer.start({ label, radius, onPlace, back }) });
  }
  // só troca a lista pela do jogo quando não há nada por salvar
  function sync() { if (!timer && !editor.isOpen) { work = normalizeCutscenes(JSON.parse(JSON.stringify(cut.data))); loaded = true; } }

  return { page, editor, get work() { return work; }, add, saveNow, onShow() { if (!loaded || !timer) sync(); render(); }, onEditorClose() { if (editor.isOpen) editor.close(false); if (timer) saveNow().catch(() => {}); } };
}
