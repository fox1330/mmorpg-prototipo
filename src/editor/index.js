import { el, isolateKeys } from './form.js';
import { soon } from '../look/smooth-gl.js';
import { createCreatureTab } from './creature-tab.js';
import { createMapTab } from './map-tab.js';
import { createPlayerTab } from './player-tab.js';
import { createMapBuilder } from './map-builder.js';
import { createPowerTab } from './power-tab.js';
import { createNpcTab } from './npc-tab.js';
import { createBanditTab } from './bandit-tab.js';
import { createQuestTab } from './quest-tab.js';
import { createCutsceneTab } from './cutscene-tab.js';
import { createSkillTreeTab } from './skilltree-tab.js';
import { createGameModelsTab } from './gamemodels-tab.js';

// ---------------------------------------------------------------------------
// Modo editor (F4): só para o administrador do jogo.
//   • no computador do próprio servidor (localhost) libera sem senha;
//   • pela internet, só quem entrou com a senha de admin;
//   • no GitHub Pages sem servidor não aparece (não tem onde salvar).
// Abas: Quests (criar e editar sem programar: objetivos, recompensas, textos), NPCs (aldeões: aparência, onde ficam/andam, falas e quais quests dão), Criaturas (catálogo: modelo, animações, ataques, hitboxes, atributos), Jogador (modelo,
// animações, golpes e velocidades de todos os jogadores), Mapa (objetos do cenário e pontos fixos) e
// Criador de poder (poderes e elementos novos: atributos, partículas e shader).
// Criaturas do jogo: troca o corpo de vaca/boi/ovelha/lobisomem/bosses por um modelo importado com animações.
// Árvore: a árvore de habilidades da tecla K (abas, ramos, o que cada nó libera e quando).
// Cutscenes: cenas com linha do tempo e keyframes (editor em src/editor/cutscene/).
// Salva em assets/creatures/ no servidor (vai junto quando publicar).
//   const editor = createEditor({ MP, session, assetBase, creatures, player, tpc, camera, scene, renderer, keybinds, getMp })
// ---------------------------------------------------------------------------
const css = `
  #editor { position: fixed; inset: 0; z-index: 70; display: none; flex-direction: column; font: 13px system-ui, sans-serif; color: #e6ebf2;
    background: rgb(9,12,17); contain: strict; }
  #editor.on { display: flex; }
  #editor .ed-top { display: flex; align-items: center; gap: 14px; padding: 8px 14px; border-bottom: 1px solid rgba(255,255,255,.08); background: #10151c; }
  #editor .ed-top h1 { font-size: 15px; margin: 0; letter-spacing: .5px; }
  #editor .ed-tabs { display: flex; gap: 4px; }
  #editor .ed-tab { background: transparent; border: 0; color: #9fb0c4; padding: 6px 12px; border-radius: 7px; cursor: pointer; font: 600 13px system-ui, sans-serif; }
  #editor .ed-tab.on { background: rgba(110,170,255,.16); color: #fff; }
  #editor .ed-sp { flex: 1; }
  #editor .ed-status { font-size: 12px; opacity: .75; }
  #editor .ed-status.err { color: #ff9a8a; opacity: 1; }
  #editor .ed-status.ok { color: #9fe0a8; opacity: 1; }
  #editor .ed-page { flex: 1; min-height: 0; display: none; }
  #editor .ed-page.on { display: flex; }
  #editor .ed-btn { cursor: pointer; border: 0; border-radius: 7px; padding: 6px 11px; font: 600 12px system-ui, sans-serif; color: #fff; background: rgba(255,255,255,.09); }
  #editor .ed-btn:hover { filter: brightness(1.2); }
  #editor .ed-btn:disabled { opacity: .4; cursor: default; filter: none; }
  #editor .ed-btn.pri { background: #2f6fd6; }
  #editor .ed-btn.go { background: #3c8d4a; }
  #editor .ed-btn.bad { background: #8a3030; }
  #editor .ed-mini { cursor: pointer; border: 0; border-radius: 5px; padding: 2px 6px; font-size: 11px; color: #fff; background: rgba(255,255,255,.1); }
  #editor input[type=number], #editor input[type=text], #editor select { background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.13); border-radius: 6px;
    color: #fff; padding: 4px 6px; font: 12px system-ui, sans-serif; outline: none; min-width: 0; }
  #editor select option { background: #1a2029; }
  #editor input:focus, #editor select:focus { border-color: #6aa8ff; }
  #editor input[type=number] { width: 70px; }
  #editor input[type=range] { flex: 1; min-width: 60px; accent-color: #6aa8ff; }
  #editor input[type=text], #editor select { flex: 1; }
  #editor .ed-row { display: flex; align-items: center; gap: 8px; padding: 3px 0; }
  #editor .ed-lbl { width: 128px; flex-shrink: 0; color: #b9c6d6; font-size: 12px; }
  #editor .ed-ctl { flex: 1; display: flex; align-items: center; gap: 6px; min-width: 0; }
  #editor .ed-hint { display: inline-block; margin-left: 4px; width: 13px; height: 13px; line-height: 13px; text-align: center; border-radius: 50%;
    background: rgba(255,255,255,.12); font-size: 9px; cursor: help; color: #cfe0ff; }
  #editor .ed-sub { font-size: 11px; opacity: .55; }
  #editor .ed-sec { border: 1px solid rgba(255,255,255,.07); border-radius: 9px; margin-bottom: 8px; background: rgba(255,255,255,.02); }
  #editor .ed-sec > summary { cursor: pointer; padding: 8px 10px; font-weight: 700; color: #8fc3ff; font-size: 12px; text-transform: uppercase; letter-spacing: .7px;
    display: flex; align-items: center; gap: 8px; }
  #editor .ed-sec-body { padding: 2px 10px 10px; }
  #editor .ed-card { border: 1px solid rgba(255,255,255,.09); border-radius: 8px; padding: 8px; margin: 6px 0; background: rgba(0,0,0,.18); }
  #editor .ed-card.sel { border-color: #6aa8ff; box-shadow: 0 0 0 1px rgba(106,168,255,.35); }
  #editor .ed-card-h { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; font-weight: 700; }
  #editor .ed-card-h input[type=text] { font-weight: 700; }
  #editor .ed-list { overflow: auto; }
  #editor .ed-item { padding: 7px 10px; border-radius: 7px; cursor: pointer; display: flex; align-items: center; gap: 6px; }
  #editor .ed-item:hover { background: rgba(255,255,255,.05); }
  #editor .ed-item.on { background: rgba(110,170,255,.18); }
  #editor .ed-item .tag { font-size: 10px; padding: 1px 5px; border-radius: 4px; background: #7a2a10; color: #ffd0b0; }
  #editor .ed-empty { padding: 14px; opacity: .5; text-align: center; }
  #editor .ed-note { font-size: 11px; opacity: .6; margin: 4px 0 8px; line-height: 1.4; }
  #edbtn { position: fixed; left: 14px; bottom: 46px; z-index: 8; cursor: pointer; border: 1px solid rgba(255,255,255,.18); border-radius: 8px; padding: 5px 10px;
    font: 600 12px system-ui, sans-serif; color: #fff; background: rgba(20,26,34,.75); }
  #edbtn:hover { background: rgba(40,60,90,.9); }
`;

export function createEditor(ctx) {
  const { MP, session, assetBase, keybinds } = ctx;
  const state = { allowed: false, open: false };
  const token = MP ? session.me?.token : null;
  // ---------- servidor (rotas em server/creature-store.js) ----------
  const url = (r) => `${assetBase}__creatures/${r}`;
  const headers = (extra = {}) => ({ ...(token ? { 'x-save-token': token } : {}), ...extra });
  async function call(route, { method = 'GET', body = null, type = 'application/json' } = {}) {
    const r = await fetch(url(route), { method, headers: headers(body ? { 'content-type': type } : {}), body, cache: 'no-store' });
    let j = null;
    try { j = await r.json(); } catch { /* sem corpo */ }
    if (!r.ok || (j && j.ok === false)) throw new Error(j?.error || `erro ${r.status}`);
    return j;
  }
  const api = {
    files: () => call('files').then((j) => j.files || []),
    upload: (file, name) => call('file?name=' + encodeURIComponent(name || file.name), { method: 'POST', body: file, type: 'application/octet-stream' }),
    saveCatalog: (catalog) => call('catalog', { method: 'POST', body: JSON.stringify(catalog) }).then((j) => j.catalog),
    saveSpawns: (spawns) => call('spawns', { method: 'POST', body: JSON.stringify(spawns) }).then((j) => j.spawns),
    saveMap: (data) => call('map', { method: 'POST', body: JSON.stringify(data) }).then((j) => j.map),
    savePowers: (data) => call('powers', { method: 'POST', body: JSON.stringify(data) }).then((j) => j.powers),
    saveGameModels: (data) => call('models', { method: 'POST', body: JSON.stringify(data) }).then((j) => j.models),
    saveBandits: (data) => call('bandits', { method: 'POST', body: JSON.stringify(data) }).then((j) => j.bandits),
    saveNpcs: (data) => call('npcs', { method: 'POST', body: JSON.stringify(data) }).then((j) => j.npcs),
    saveCutscenes: (data) => call('cutscenes', { method: 'POST', body: JSON.stringify(data) }).then((j) => j.cutscenes),
    audioFiles: () => call('audio').then((j) => j.files || []),
    uploadAudio: (file) => call('audio?name=' + encodeURIComponent(file.name), { method: 'POST', body: file, type: 'application/octet-stream' }).then((j) => j.name),
    savePlayer: (def) => call('player', { method: 'POST', body: JSON.stringify(def) }).then((j) => j.player),
  };

  // ---------- tela ----------
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
  const root = el('div', { id: 'editor' });
  const status = el('span', { class: 'ed-status' });
  const tabsEl = el('div', { class: 'ed-tabs' });
  const top = el('div', { class: 'ed-top' }, el('h1', {}, '🛠 Modo editor'), tabsEl, el('span', { class: 'ed-sp' }), status,
    el('button', { class: 'ed-btn', onclick: () => close(), title: 'F4 ou Esc' }, 'Voltar ao jogo ✕'));
  root.append(top);
  document.body.appendChild(root);
  isolateKeys(root);
  root.addEventListener('keydown', (e) => { if (e.code === 'Escape' && !e.target.closest('input,select,textarea')) close(); });

  let statusT = 0;
  function say(text, kind = '') {
    status.textContent = text; status.className = 'ed-status ' + kind;
    clearTimeout(statusT);
    if (kind === 'ok') statusT = setTimeout(() => { status.textContent = ''; }, 4000);
  }

  const shell = { ...ctx, api, say, root, open: () => open(), close: () => close(), hide: () => { root.classList.remove('on'); }, show: () => { root.classList.add('on'); },
    get isOpen() { return state.open; }, get covers() { return state.open && root.classList.contains('on'); }, select: (id) => select(id) };
  shell.mapBuilder = createMapBuilder(shell); // Mapa → "Editar no mundo" (objetos do mapa)
  const pages = [
    ['creatures', '🐉 Criaturas', createCreatureTab(shell)],
    ['player', '🧍 Jogador', createPlayerTab(shell)],
    ['map', '🗺️ Mapa', createMapTab(shell)],
    ['powers', '✨ Criador de poder', createPowerTab(shell)],
    ['npcs', '🧑 NPCs', createNpcTab(shell)],
    ['bandits', '🗡️ Bandidos', createBanditTab(shell)],
    ['gamemodels', '🐄 Criaturas do jogo', createGameModelsTab(shell)],
    ['quests', '📜 Quests', createQuestTab(shell)],
    ['cutscenes', '🎬 Cutscenes', createCutsceneTab(shell)],
    ['skilltree', '🌳 Árvore', createSkillTreeTab(shell)],
  ];
  shell.tabs = Object.fromEntries(pages.map(([id, , t]) => [id, t]));
  let cur = null;
  for (const [id, label, tab] of pages) {
    const b = el('button', { class: 'ed-tab', onclick: () => select(id) }, label);
    tab.button = b;
    tabsEl.append(b);
    tab.page.classList.add('ed-page');
    root.append(tab.page);
  }
  // a tela aparece na hora; o conteúdo pesado da aba (prévia 3D, formulário) entra logo depois
  let shown = null;
  function show(tab) { shown = null; soon(() => { if (state.open && cur === tab && shown !== tab) { shown = tab; tab.onShow?.(); } }); }
  function select(id) {
    for (const [pid, , tab] of pages) {
      const on = pid === id;
      tab.button.classList.toggle('on', on);
      tab.page.classList.toggle('on', on);
      if (on && cur !== tab) { cur?.onHide?.(); cur = tab; if (state.open) show(tab); }
    }
  }
  select('creatures');

  function open() {
    if (!state.allowed) return;
    state.open = true;
    dispatchEvent(new Event('blur')); // solta as teclas que estavam apertadas no jogo
    document.exitPointerLock?.();
    root.classList.add('on');
    if (cur) show(cur);
    for (const [, , t] of pages) t.onEditorOpen?.();
  }
  function close() {
    if (!state.open) return;
    state.open = false;
    root.classList.remove('on');
    cur?.onHide?.();
    for (const [, , t] of pages) t.onEditorClose?.();
  }
  const toggle = () => (state.open ? close() : open());

  // ---------- quem pode ----------
  const btn = el('button', { id: 'edbtn', onclick: () => toggle(), style: 'display:none' }, '🛠 Editor (F4)');
  document.body.appendChild(btn);
  function allow() {
    state.allowed = true;
    btn.style.display = '';
    keybinds.define('ui.editor', { keys: ['F4'], label: 'Modo editor (admin)', group: 'Interface' });
    keybinds.on('ui.editor', (e) => { e?.preventDefault?.(); toggle(); });
  }
  if (MP) { if (session.joined?.you?.editor || session.me?.editor) allow(); }
  else {
    // solo: o servidor diz se este computador é o dele (no GitHub Pages essa rota não existe)
    fetch(url('access'), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.allowed) allow(); }).catch(() => {});
  }

  return { get allowed() { return state.allowed; }, get isOpen() { return state.open; }, get covers() { return state.open && root.classList.contains('on'); }, open, close, toggle, api, tabs: shell.tabs, mapBuilder: shell.mapBuilder };
}
