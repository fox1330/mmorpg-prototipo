import * as THREE from 'three';
import { smoothGL } from '../look/smooth-gl.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { el, num, check, select, text, color, section, button } from './form.js';
import { normalizeCreature, newCreature, newAttack, normalizeHitbox, slug, safeFile, BEHAVIORS, ANIM_SLOTS } from '../creatures/defaults.js';
import { createCreatureVisual, loadCreatureAssets, forgetAssets } from '../creatures/view.js';
import { SUPPORTED } from '../models.js';
import { SHAPES } from '../creatures/shapes.js';

// ---------------------------------------------------------------------------
// Editor de criaturas: catálogo (esquerda), pré-visualização 3D (meio), propriedades (direita).
// Importa modelo (GLB/GLTF/FBX/OBJ + texturas) e animações extras, escolhe qual animação é cada
// estado, cria ataques com hitboxes (arrasta a esfera na pré-visualização), define corpo, vida,
// velocidade, comportamento, boss... "Salvar" envia os arquivos e grava o catálogo no servidor.
// ---------------------------------------------------------------------------
const ext = (n) => String(n).split('.').pop().toLowerCase();
const mainFile = (files) => files.find((f) => SUPPORTED.includes(ext(f.name)));
const clone = (o) => JSON.parse(JSON.stringify(o));
const AUTO = {
  idle: /idle|stand|breath|parad|espera/i, walk: /walk|andar|caminh/i, run: /run|sprint|gallop|corr/i,
  hurt: /hit|hurt|damage|dano|react|impact/i, death: /death|die|dead|dying|morr/i, alert: /roar|alert|taunt|shout|scream|rug|grit|howl/i,
};
const ATTACK_RX = /attack|atk|bite|slash|punch|swipe|claw|smash|stab|kick|strike|ataq|golpe|mord|soco|chute/i;

export function createCreatureTab(E) {
  const { creatures, api, say, powers } = E;
  // poderes do jogo que uma criatura pode usar (fogo, raio, vento e os do Criador de poder)
  const powerOpts = () => (powers?.list || []).map((p) => [p.id, `${p.icon || ''} ${p.name} · ${p.element || ''}`.trim()]);
  const page = el('div', { style: 'flex-direction:row' });

  // ---------- estado ----------
  let list = [];          // cópia do catálogo
  let draft = null, origId = null, dirty = false;
  let pending = { model: null, anims: [] }; // arquivos escolhidos (vão ao servidor ao salvar)
  let assets = null, assetsP = null, autoMap = false;
  let serverFiles = [];
  const prev = { mode: 'idle', attack: 0, t: 0, playing: true, hitboxes: true, gizmo: null /* { a, h, end } | { a, from: true } */, replay: false };

  // ---------- coluna da esquerda: catálogo ----------
  const listEl = el('div', { class: 'ed-list', style: 'flex:1' });
  const left = el('div', { style: 'width:230px;flex-shrink:0;display:flex;flex-direction:column;border-right:1px solid rgba(255,255,255,.08);padding:10px;gap:8px' },
    el('div', { style: 'font-weight:700;color:#8fc3ff;font-size:12px;text-transform:uppercase;letter-spacing:.7px' }, 'Catálogo'),
    el('div', { style: 'display:flex;gap:5px;flex-wrap:wrap' },
      button('+ Nova', () => createNew(), 'pri'), button('Duplicar', () => duplicate()), button('Excluir', () => remove(), 'bad')),
    listEl);
  function renderList() {
    listEl.innerHTML = '';
    const items = [...list];
    if (draft && !origId) items.push(draft);
    if (!items.length) { listEl.append(el('div', { class: 'ed-empty' }, 'Nenhuma criatura ainda. Clique em "+ Nova".')); return; }
    for (const c of items) {
      const on = draft && (c.id === origId || c === draft);
      listEl.append(el('div', { class: 'ed-item' + (on ? ' on' : ''), onclick: () => pick(c.id === origId ? draft : c) },
        el('span', { style: 'flex:1' }, (on ? draft.name : c.name) || '(sem nome)', on && dirty ? ' ●' : ''),
        (on ? draft : c).boss.enabled ? el('span', { class: 'tag' }, 'BOSS') : null,
        !origId && c === draft ? el('span', { class: 'ed-sub' }, 'nova') : null));
    }
  }

  // ---------- meio: pré-visualização ----------
  const canvas = el('canvas', { style: 'width:100%;height:100%;display:block' });
  const wrap = el('div', { style: 'flex:1;position:relative;min-height:0' }, canvas);
  const modeSel = el('select', { style: 'flex:0 0 auto;max-width:220px' });
  const playBtn = button('⏸', () => { prev.playing = !prev.playing; playBtn.textContent = prev.playing ? '⏸' : '▶'; });
  const replayBtn = button('↻', () => { prev.t = 0; prev.replay = true; });
  const slider = el('input', { type: 'range', min: 0, max: 1, step: 0.001, value: 0, style: 'width:100%' });
  const marks = el('div', { style: 'position:absolute;left:0;right:0;top:0;bottom:0;pointer-events:none' });
  const tl = el('div', { style: 'position:relative;flex:1;display:flex;align-items:center' }, marks, slider);
  const tLabel = el('span', { class: 'ed-sub', style: 'width:110px;text-align:right' });
  const hbCheck = el('input', { type: 'checkbox', checked: true });
  hbCheck.addEventListener('change', () => { prev.hitboxes = hbCheck.checked; });
  const bar = el('div', { style: 'display:flex;align-items:center;gap:8px;padding:8px 10px;border-top:1px solid rgba(255,255,255,.08);background:#0d1218' },
    modeSel, playBtn, replayBtn, tl, tLabel, el('label', { class: 'ed-sub', style: 'display:flex;gap:4px;align-items:center;white-space:nowrap' }, hbCheck, 'hitboxes'));
  const help = el('div', { class: 'ed-sub', style: 'position:absolute;left:10px;top:8px;pointer-events:none;line-height:1.5' },
    'Arraste: girar · Rodinha: zoom · Botão direito: mover', el('br'), 'Azul = corpo · Amarelo = hitbox · Vermelho = hitbox acertando · Cinza = pessoa (1,8 m)');
  wrap.append(help);
  const center = el('div', { style: 'flex:1;display:flex;flex-direction:column;min-width:0' }, wrap, bar);
  slider.addEventListener('input', () => { prev.playing = false; playBtn.textContent = '▶'; const a = curAttack(); if (a) prev.t = +slider.value * a.dur; });
  modeSel.addEventListener('change', () => setMode(modeSel.value));

  // ---------- direita: propriedades ----------
  const form = el('div', { style: 'flex:1;overflow:auto;padding:10px 12px' });
  const right = el('div', { style: 'width:430px;flex-shrink:0;display:flex;flex-direction:column;border-left:1px solid rgba(255,255,255,.08)' }, form);
  page.append(left, center, right);

  // ---------- cena da pré-visualização ----------
  let renderer = null, gl = null, scene, camera, orbit, gizmo, proxy, human, raf = 0, visible = false;
  const pc = { st: { pos: new THREE.Vector3(), facing: 0, mode: 'idle', speed: 0, attack: null, deadT: 0, enraged: false }, life: null };
  let visual = null;
  function initScene() {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); gl = smoothGL(renderer);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a222c);
    camera = new THREE.PerspectiveCamera(45, 1, 0.05, 500);
    scene.add(new THREE.HemisphereLight(0xdde8ff, 0x3a3026, 1.3));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(4, 8, 6);
    scene.add(sun);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(14, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2c3a2a, roughness: 1 }));
    scene.add(ground);
    const grid = new THREE.GridHelper(28, 28, 0x4a5a6a, 0x34404c);
    grid.position.y = 0.002;
    scene.add(grid);
    // frente da criatura (+Z)
    const arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0.02, 0), 2, 0x6aa8ff, 0.3, 0.2);
    scene.add(arrow);
    human = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.24, 4, 10), new THREE.MeshStandardMaterial({ color: 0x9aa4ae, transparent: true, opacity: 0.35 }));
    scene.add(human);
    orbit = new OrbitControls(camera, canvas);
    orbit.enableDamping = true;
    gizmo = new TransformControls(camera, canvas);
    gizmo.setSize(0.8);
    proxy = new THREE.Object3D();
    scene.add(proxy);
    scene.add(gizmo.getHelper());
    gizmo.addEventListener('dragging-changed', (e) => { orbit.enabled = !e.value; });
    gizmo.addEventListener('objectChange', onGizmo);
    new ResizeObserver(resize).observe(wrap);
    resize();
  }
  function resize() {
    if (!renderer) return;
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  function frameCamera() {
    if (!draft) return;
    const h = Math.max(draft.look.height, draft.body.height, 1);
    orbit.target.set(0, h * 0.5, 0);
    camera.position.set(h * 2.3, h * 1.25, h * 3.2);
    orbit.update();
  }
  function rebuildVisual() {
    if (!renderer) return;
    visual?.dispose();
    visual = null;
    if (!draft) return;
    visual = createCreatureVisual(draft, pc, { assets: assetsP, debug: () => prev.hitboxes, base: E.assetBase });
    scene.add(visual.root);
    visual.restart();
  }

  // ---------- modo da pré-visualização ----------
  const curAttack = () => (prev.mode === 'attack' ? draft?.attacks[prev.attack] : null);
  function fillModes() {
    if (!draft) { modeSel.innerHTML = ''; return; }
    const opts = [['idle', 'Parado'], ['walk', 'Andando'], ['run', 'Correndo'], ['hurt', 'Levando dano'], ['dead', 'Morrendo'], ['alert', 'Alerta']];
    draft.attacks.forEach((a, i) => opts.push(['attack:' + i, '⚔ ' + (a.name || a.id)]));
    for (const n of clipNames()) opts.push(['clip:' + n, '🎞 ' + n]);
    modeSel.innerHTML = '';
    for (const [v, t] of opts) modeSel.append(el('option', { value: v }, t));
    modeSel.value = prev.mode === 'attack' ? 'attack:' + prev.attack : prev.mode;
    if (!modeSel.value) { prev.mode = 'idle'; modeSel.value = 'idle'; }
  }
  function setMode(v) {
    if (v.startsWith('attack:')) { prev.mode = 'attack'; prev.attack = +v.slice(7); prev.t = 0; }
    else prev.mode = v;
    modeSel.value = v;
    prev.replay = true;
    renderMarks();
    // destaca o cartão do ataque
    form.querySelectorAll('.ed-atk').forEach((c) => c.classList.toggle('sel', prev.mode === 'attack' && +c.dataset.i === prev.attack));
  }
  function renderMarks() {
    marks.innerHTML = '';
    const a = curAttack();
    tl.style.opacity = a ? 1 : 0.3;
    slider.disabled = !a;
    if (!a) return;
    const seg = (from, to, col) => marks.append(el('div', { style: `position:absolute;top:6px;bottom:6px;left:${from * 100}%;width:${Math.max(0.5, (to - from) * 100)}%;background:${col};border-radius:3px;opacity:.55` }));
    if (a.kind === 'melee') for (const h of a.hitboxes) seg(h.from, h.to, '#ff4a30');
    else seg(a.fireAt, a.fireAt + 0.01, '#ffb030');
    if (a.lunge > 0) seg(a.lungeFrom, a.lungeTo, '#40a0ff');
  }

  function tick(dt) {
    const st = pc.st;
    st.attack = null; st.speed = 0; st.deadT = 0;
    if (visual) visual.force = '';
    const a = curAttack();
    if (prev.replay) { prev.replay = false; visual?.restart(); }
    if (prev.mode.startsWith('clip:')) { st.mode = 'idle'; if (visual) visual.force = prev.mode.slice(5); }
    else if (prev.mode === 'walk') { st.mode = 'walk'; st.speed = draft.stats.walkSpeed; }
    else if (prev.mode === 'run') { st.mode = 'run'; st.speed = draft.stats.runSpeed; }
    else if (a) {
      st.mode = 'attack';
      if (prev.playing) { prev.t += dt * a.speed * draft.stats.attackSpeed; if (prev.t > a.dur + 0.5) { prev.t = 0; visual?.restart(); } }
      st.attack = { def: a, t: Math.min(prev.t, a.dur), dur: a.dur };
      slider.value = Math.min(1, prev.t / a.dur);
      tLabel.textContent = `${Math.min(prev.t, a.dur).toFixed(2)} s (${Math.round(Math.min(1, prev.t / a.dur) * 100)}%)`;
    } else st.mode = prev.mode === 'attack' ? 'idle' : prev.mode;
    if (!a) tLabel.textContent = '';
    if (!prev.playing && !a && visual?.mixer) dt = 0;
    visual?.update(dt);
    placeGizmo();
    human.position.set(-(draft.body.radius + 1.0), 0.9, 0);
  }

  // ---------- arrastar hitbox / ponto de disparo (gizmo) ----------
  // coordenadas da criatura → mundo da pré-visualização (olhando para +Z, na origem): x local = -x do mundo
  function gizmoTarget() {
    const g = prev.gizmo;
    if (!g || !draft) return null;
    const a = draft.attacks[g.a];
    if (!a) return null;
    if (g.from) return a.kind !== 'melee' ? { o: a.from, kx: 'x', ky: 'y', kz: 'z' } : null;
    const h = a.hitboxes[g.h];
    if (!h) return null;
    return g.end ? { o: h, kx: 'x2', ky: 'y2', kz: 'z2' } : { o: h, kx: 'x', ky: 'y', kz: 'z' };
  }
  function placeGizmo() {
    const t = gizmoTarget();
    if (!t) { if (gizmo.object) gizmo.detach(); return; }
    if (gizmo.object !== proxy) gizmo.attach(proxy);
    if (!gizmo.dragging) proxy.position.set(-t.o[t.kx], t.o[t.ky], t.o[t.kz]);
  }
  let refreshers = [];
  function onGizmo() {
    const t = gizmoTarget();
    if (!t) return;
    const r = (v) => Math.round(v * 100) / 100;
    t.o[t.kx] = r(-proxy.position.x); t.o[t.ky] = r(Math.max(-2, proxy.position.y)); t.o[t.kz] = r(proxy.position.z);
    for (const f of refreshers) f();
    changed();
  }

  function loop() {
    raf = 0;
    if (!visible) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - (loop.last || now)) / 1000);
    loop.last = now;
    if (draft) tick(dt);
    orbit.update();
    if (gl.ready(scene, camera)) renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  }

  // ---------- modelo e animações ----------
  const clipNames = () => assets?.names || Object.keys(draft?.clips || {});
  const clipDur = (n) => assets?.durations[n] ?? draft?.clips?.[n];
  function loadAssets() {
    assets = null; assetsP = null;
    if (!draft) return;
    const model = pending.model || draft.model;
    if (!model) { rebuildVisual(); return; }
    const anims = [...draft.animFiles, ...pending.anims];
    say('Carregando modelo...');
    const p = assetsP = loadCreatureAssets({ model, animFiles: anims, inPlace: draft.look.inPlace, base: E.assetBase });
    rebuildVisual();
    p.then((A) => {
      if (p !== assetsP) return;
      assets = A;
      say(`Modelo carregado: ${A.names.length} animaç${A.names.length === 1 ? 'ão' : 'ões'}`, 'ok');
      if (autoMap) { autoMap = false; guess(); }
      syncDurations();
      renderForm();
    }).catch((e) => { if (p === assetsP) say('Não consegui abrir o modelo: ' + e.message, 'err'); });
  }
  // primeira importação: adivinha as animações pelo nome e o tamanho do corpo pelo modelo
  function guess() {
    const names = assets.names;
    for (const [slot, rx] of Object.entries(AUTO)) {
      if (draft.anims[slot]) continue;
      const n = names.find((x) => rx.test(x) && !(slot === 'walk' && AUTO.run.test(x)));
      if (n) draft.anims[slot] = n;
    }
    if (!draft.anims.idle && names.length) draft.anims.idle = names[0];
    // ataques: um para cada animação de ataque (se ainda só tem o ataque vazio da criatura nova)
    const found = names.filter((n) => ATTACK_RX.test(n)).slice(0, 4);
    if (found.length && draft.attacks.every((a) => !a.anim)) {
      draft.attacks.length = 0;
      fitBody();
      found.forEach((n, i) => {
        const a = freshAttack(i);
        a.name = n; a.anim = n; a.dur = assets.durations[n] || a.dur;
        draft.attacks.push(a);
      });
    }
    changed();
  }
  // hitbox nova / ataque novo: proporcional ao corpo (na frente, meia altura)
  function defaultHitbox() {
    const b = draft.body, r = +Math.max(0.3, Math.min(4, b.height * 0.22)).toFixed(2);
    return normalizeHitbox({ x: 0, y: +(b.height * 0.55).toFixed(2), z: +(b.radius + r * 0.8).toFixed(2), r, from: 0.35, to: 0.55 });
  }
  function freshAttack(i) {
    const a = newAttack(i), h = defaultHitbox();
    a.hitboxes = [h];
    a.maxRange = +(h.z + h.r + 0.4).toFixed(2); // + raio de quem leva o golpe
    return a;
  }
  function fitBody() {
    if (!assets) return;
    const box = new THREE.Box3().setFromObject(assets.template);
    const size = box.getSize(new THREE.Vector3());
    const H = draft.look.height;
    draft.body.height = +(Math.max(0.2, size.y * H)).toFixed(2);
    draft.body.radius = +(THREE.MathUtils.clamp(Math.max(size.x, size.z) * H * 0.32, 0.2, 20)).toFixed(2);
  }
  function syncDurations() {
    if (!draft) return;
    if (assets) draft.clips = { ...assets.durations };
    for (const a of draft.attacks) { const d = clipDur(a.anim); if (d && draft.loops?.[a.anim] !== true) a.dur = d; }
  }
  function pickFiles(accept, fn) {
    const input = el('input', { type: 'file', multiple: true, accept });
    input.onchange = () => { if (input.files.length) fn([...input.files]); };
    input.click();
  }
  function importModel() {
    pickFiles(SUPPORTED.map((e) => '.' + e).join(',') + ',.bin,image/*', (files) => {
      if (!mainFile(files)) { say('Escolha um arquivo de modelo (' + SUPPORTED.join(', ') + ')', 'err'); return; }
      pending.model = files;
      autoMap = true;
      changed();
      loadAssets();
    });
  }
  function addAnimFiles() {
    pickFiles(SUPPORTED.map((e) => '.' + e).join(','), (files) => {
      for (const f of files) if (mainFile([f])) pending.anims.push([f]);
      changed();
      loadAssets();
    });
  }

  // ---------- catálogo ----------
  function refreshFromSystem() {
    list = clone(creatures.catalog.creatures);
    if (!dirty && origId) {
      const d = list.find((c) => c.id === origId);
      if (d) { draft = clone(d); renderForm(); }
    }
    renderList();
  }
  creatures.hooks.onChange.push((what) => { if (what === 'catalog') refreshFromSystem(); });

  const askDiscard = () => !dirty || confirm('Descartar as alterações não salvas desta criatura?');
  function pick(c) {
    if (c === draft) return;
    if (!askDiscard()) return;
    draft = clone(c); origId = c.id; dirty = false;
    pending = { model: null, anims: [] };
    prev.mode = 'idle'; prev.gizmo = null;
    loadAssets();
    renderForm(); renderList(); frameCamera();
  }
  function uniqueId(base) {
    let id = slug(base) || 'criatura', n = 2;
    const taken = new Set(list.filter((c) => c.id !== origId).map((c) => c.id));
    while (taken.has(id)) id = `${slug(base) || 'criatura'}-${n++}`;
    return id;
  }
  function createNew() {
    if (!askDiscard()) return;
    draft = newCreature('Criatura nova');
    draft.id = uniqueId(draft.name);
    draft.attacks.push(freshAttack(0));
    origId = null; dirty = true;
    pending = { model: null, anims: [] };
    prev.mode = 'idle'; prev.gizmo = null;
    loadAssets(); renderForm(); renderList(); frameCamera();
  }
  function duplicate() {
    if (!draft || !askDiscard()) return;
    const copy = clone(draft);
    copy.name = draft.name + ' (cópia)';
    origId = null;
    copy.id = uniqueId(copy.name);
    draft = copy; dirty = true;
    renderForm(); renderList();
  }
  async function remove() {
    if (!draft) return;
    if (!origId) { draft = null; dirty = false; pending = { model: null, anims: [] }; renderForm(); renderList(); rebuildVisual(); return; }
    const pts = creatures.spawns.spawns.filter((s) => s.creature === origId);
    if (!confirm(`Excluir "${draft.name}" do catálogo?` + (pts.length ? `\nOs ${pts.length} ponto(s) dela no mapa também saem.` : '') + '\n(O arquivo do modelo continua no servidor.)')) return;
    try {
      say('Excluindo...');
      if (pts.length) creatures.setSpawns(await api.saveSpawns({ version: 1, spawns: creatures.spawns.spawns.filter((s) => s.creature !== origId) }));
      const saved = await api.saveCatalog({ version: 1, creatures: list.filter((c) => c.id !== origId) });
      draft = null; origId = null; dirty = false;
      creatures.setCatalog(saved);
      renderForm(); rebuildVisual();
      say('Excluída.', 'ok');
    } catch (e) { say('Erro ao excluir: ' + e.message, 'err'); }
  }
  async function save() {
    if (!draft) return false;
    try {
      say('Salvando...');
      const up = async (files) => { for (const f of files) { say('Enviando ' + f.name + '...'); await api.upload(f, safeFile(f.name)); } return safeFile(mainFile(files).name); };
      let uploaded = false;
      if (pending.model) { draft.model = await up(pending.model); uploaded = true; }
      for (const fs of pending.anims) { const n = await up(fs); if (!draft.animFiles.includes(n)) draft.animFiles.push(n); uploaded = true; }
      syncDurations();
      if (!origId) draft.id = uniqueId(draft.name || draft.id); // nova: o id sai do nome
      const fixed = normalizeCreature(draft);
      const cat = { version: 1, creatures: origId ? list.map((c) => (c.id === origId ? fixed : c)) : [...list, fixed] };
      const saved = await api.saveCatalog(cat);
      if (uploaded) forgetAssets();
      pending = { model: null, anims: [] };
      origId = fixed.id; dirty = false;
      creatures.setCatalog(saved);   // jogo (solo) usa já; no multiplayer o servidor manda para todos
      draft = clone(saved.creatures.find((c) => c.id === origId) || fixed);
      if (visual) { rebuildVisual(); }
      renderForm(); renderList();
      say('Salvo no catálogo ✓', 'ok');
      return true;
    } catch (e) { say('Erro ao salvar: ' + e.message, 'err'); return false; }
  }
  function discard() {
    if (!dirty || !confirm('Descartar as alterações?')) return;
    dirty = false;
    pending = { model: null, anims: [] };
    if (origId) { const d = list.find((c) => c.id === origId); draft = d ? clone(d) : null; }
    else draft = null;
    loadAssets(); renderForm(); renderList();
  }
  function changed() {
    if (!dirty) { dirty = true; renderList(); }
    head.mark.textContent = '● não salvo';
  }

  // ---------- formulário ----------
  let loopsOpen = false; // seção "Loop das animações" continua aberta ao redesenhar o formulário
  const head = { mark: el('span', { class: 'ed-sub', style: 'color:#ffcf7a;opacity:1' }) };
  function renderForm() {
    refreshers = [];
    form.innerHTML = '';
    fillModes();
    renderMarks();
    if (!draft) {
      form.append(el('div', { class: 'ed-empty', style: 'margin-top:40px' }, 'Escolha uma criatura no catálogo ou crie uma nova.'));
      return;
    }
    const d = draft;
    const on = (fn) => (v, k) => { fn?.(v, k); changed(); };
    const N = (o, k, l, opt = {}) => num(o, k, l, { ...opt, onChange: on(opt.onChange) });
    const C = (o, k, l, opt = {}) => check(o, k, l, { ...opt, onChange: on(opt.onChange) });
    const Sel = (o, k, l, opts, opt = {}) => select(o, k, l, opts, { ...opt, onChange: on(opt.onChange) });
    const T = (o, k, l, opt = {}) => text(o, k, l, { ...opt, onChange: on(opt.onChange) });
    const clipOpts = () => [['', '— nenhuma —'], ...clipNames().map((n) => [n, `${n}${clipDur(n) ? ` (${clipDur(n).toFixed(2)} s)` : ''}`])];

    // cabeçalho
    head.mark.textContent = dirty ? '● não salvo' : '';
    form.append(el('div', { style: 'display:flex;gap:6px;align-items:center;margin-bottom:8px' },
      button('💾 Salvar no catálogo', () => save(), 'pri'), button('Descartar', () => discard()), head.mark));
    form.append(T(d, 'name', 'Nome', { onChange: () => renderList(), maxlength: 40 }));
    form.append(el('div', { class: 'ed-note' }, `id interno: ${origId || d.id}${origId ? '' : ' (nova)'}`));

    // modelo
    const sm = section('Modelo 3D', true);
    const modelName = pending.model ? `${mainFile(pending.model).name} (novo: vai ao servidor ao salvar)` : d.model || 'nenhum (boneco provisório)';
    sm.body.append(el('div', { class: 'ed-row' }, el('span', { class: 'ed-lbl' }, 'Arquivo'), el('div', { class: 'ed-ctl' }, el('b', {}, modelName))));
    const srvSel = el('select', {}, el('option', { value: '' }, '— modelos no servidor —'), serverFiles.map((f) => el('option', { value: f }, f)));
    srvSel.addEventListener('change', () => { if (!srvSel.value) return; d.model = srvSel.value; pending.model = null; autoMap = !d.attacks.length || !d.anims.idle; changed(); loadAssets(); renderForm(); });
    sm.body.append(el('div', { style: 'display:flex;gap:6px;margin:4px 0;flex-wrap:wrap' }, button('Importar modelo…', importModel, 'go'), srvSel));
    sm.body.append(el('div', { class: 'ed-note' }, 'GLB/GLTF (recomendado, já vem com texturas e animações), FBX ou OBJ. Para FBX com texturas separadas, selecione o modelo e as imagens juntos.'));
    // animações extras
    const al = el('div');
    d.animFiles.forEach((f, i) => al.append(el('div', { class: 'ed-row' }, el('span', { style: 'flex:1' }, '🎞 ' + f),
      el('button', { class: 'ed-mini', onclick: () => { d.animFiles.splice(i, 1); changed(); loadAssets(); renderForm(); } }, '✕'))));
    pending.anims.forEach((fs, i) => al.append(el('div', { class: 'ed-row' }, el('span', { style: 'flex:1' }, '🎞 ' + mainFile(fs).name + ' (novo)'),
      el('button', { class: 'ed-mini', onclick: () => { pending.anims.splice(i, 1); changed(); loadAssets(); renderForm(); } }, '✕'))));
    sm.body.append(el('div', { style: 'display:flex;gap:6px;align-items:center;margin-top:6px' }, button('Adicionar animações de outros arquivos…', addAnimFiles),
      el('span', { class: 'ed-hint', title: 'Ex.: Mixamo exporta uma animação por arquivo. Os ossos precisam ter os mesmos nomes do modelo.' }, '?')), al);
    const names = clipNames();
    sm.body.append(el('div', { class: 'ed-note' }, names.length ? `Animações no modelo: ${names.length} — escolha "🎞" na barra de baixo para ver cada uma.` : (d.model || pending.model) && !assets ? 'Carregando...' : 'Sem animações.'));
    sm.body.append(
      N(d.look, 'height', 'Altura (m)', { min: 0.2, max: 30, step: 0.05, onChange: () => { visual?.applyLook(); } }),
      N(d.look, 'yaw', 'Girar modelo (°)', { min: -180, max: 180, step: 1, hint: 'Se o modelo olha para o lado errado: a seta azul no chão é a frente.', onChange: () => visual?.applyLook() }),
      N(d.look, 'offsetY', 'Subir/descer (m)', { min: -5, max: 5, step: 0.01, onChange: () => visual?.applyLook() }),
      C(d.look, 'inPlace', 'Animar no lugar', { hint: 'Tira o deslocamento das animações (quem move a criatura é a IA). Desligue só se o modelo já for "in place".', onChange: () => loadAssets() }),
      select(d.look, 'shape', 'Forma pronta (sem modelo)', [['', 'Nenhuma (boneco simples)'], ...Object.entries(SHAPES).map(([k, v]) => [k, v.name])], { onChange: () => { changed(); rebuildVisual?.(); } }),
      color(d.look, 'tint', 'Cor por cima', { allowEmpty: true, onChange: (v) => { visual?.setTint(v); changed(); } }),
    );
    form.append(sm);

    // animações
    const sa = section('Animações de cada estado', true);
    for (const [slot, label] of Object.entries(ANIM_SLOTS)) sa.body.append(Sel(d.anims, slot, label, clipOpts(), { onChange: () => visual?.restart() }));
    sa.body.append(
      N(d.anims, 'walkSpeed', 'Velocidade andar (x)', { min: 0.1, max: 4, step: 0.05, hint: 'Velocidade da animação de andar (ajuste para os pés não escorregarem).' }),
      N(d.anims, 'runSpeed', 'Velocidade correr (x)', { min: 0.1, max: 4, step: 0.05 }),
      N(d.anims, 'fade', 'Transição (s)', { min: 0, max: 1, step: 0.01 }));
    form.append(sa);

    // loop: cada animação pode ser marcada para repetir (ou tocar uma vez); automático = como o estado pede
    if (names.length) {
      const sl = section('Loop das animações', loopsOpen);
      sl.addEventListener('toggle', () => { loopsOpen = sl.open; });
      sl.body.append(el('div', { class: 'ed-note' }, 'Automático: parado, andar e correr repetem; dano, morte, alerta e ataques tocam uma vez. Ataque em loop repete durante a duração escolhida no ataque.'));
      d.loops ||= {};
      const LOOP_OPTS = [['', 'Automático'], ['1', '🔁 Loop'], ['0', 'Uma vez']];
      for (const n of names) {
        const o = { v: d.loops[n] === true ? '1' : d.loops[n] === false ? '0' : '' };
        sl.body.append(Sel(o, 'v', n, LOOP_OPTS, { onChange: (v) => {
          if (v === '') delete d.loops[n]; else d.loops[n] = v === '1';
          // ataque com essa animação: em loop a duração fica livre; sem loop volta à da animação
          for (const a of d.attacks) if (a.anim === n && v !== '1') { const dd = clipDur(n); if (dd) a.dur = dd; }
          visual?.restart(); renderForm();
        } }));
      }
      form.append(sl);
    }

    // corpo
    const sb = section('Corpo e colisão');
    const rb = N(d.body, 'radius', 'Raio (m)', { min: 0.1, max: 20, step: 0.05, hint: 'Cilindro azul: onde leva golpes e onde os jogadores esbarram.' });
    const hb = N(d.body, 'height', 'Altura (m)', { min: 0.2, max: 40, step: 0.05 });
    sb.body.append(rb, hb, C(d.body, 'solid', 'Bloqueia passagem', { hint: 'Desligado: jogadores atravessam (ainda leva golpes).' }),
      button('Ajustar ao modelo', () => { fitBody(); rb.refresh(); hb.refresh(); changed(); }));
    form.append(sb);

    // atributos
    const ss = section('Atributos');
    ss.body.append(
      N(d.stats, 'hp', 'Vida', { min: 1, max: 50000, step: 1 }),
      N(d.stats, 'damage', 'Dano (x)', { min: 0, max: 10, step: 0.05, hint: 'Multiplica o dano de todos os ataques.' }),
      N(d.stats, 'attackSpeed', 'Velocidade de ataque (x)', { min: 0.1, max: 4, step: 0.05 }),
      N(d.stats, 'walkSpeed', 'Andando (m/s)', { min: 0, max: 20, step: 0.1 }),
      N(d.stats, 'runSpeed', 'Correndo (m/s)', { min: 0, max: 40, step: 0.1, hint: 'O jogador anda a 4,5 e corre a 8,5.' }),
      N(d.stats, 'turnRate', 'Giro (rad/s)', { min: 0.2, max: 20, step: 0.1 }),
      N(d.stats, 'str', '💪 Força (pontos)', { min: 0, max: 200, step: 1, hint: 'Cada ponto quebra mais rápido a barra de resistência de quem apanha dela.' }),
      N(d.stats, 'res', '🛡 Resistência (pontos)', { min: 0, max: 200, step: 1, hint: 'Aumenta a barra de resistência: enquanto ela aguenta, os golpes não travam a criatura.' }),
      N(d.stats, 'tech', '✴ Técnica (pontos)', { min: 0, max: 200, step: 1, hint: 'Quanto maior, mais os poderes que prendem (Aumento Gravitacional) vencem a Resistência do alvo e mais o Campo Astral aguenta.' }),
      N(d.stats, 'knockResist', 'Resiste a empurrão', { min: 0, max: 1, step: 0.01, hint: '1 = não sai do lugar com golpes e explosões.' }),
      N(d.stats, 'hurtStun', 'Trava ao apanhar (s)', { min: 0, max: 2, step: 0.05, hint: 'Pausa ao levar golpe (bosses não param). 0 = nunca.' }),
      N(d.stats, 'xp', 'XP ao morrer', { min: 0, max: 100000, step: 1 }),
      N(d.stats, 'xpRange', 'Distância do XP (m)', { min: 1, max: 300, step: 1, hint: 'Todo jogador vivo até essa distância ganha o XP.' }),
      N(d.stats, 'respawn', 'Renasce em (s)', { min: 1, max: 3600, step: 1, hint: 'Só nos pontos fixos do mapa.' }),
      N(d.stats, 'corpseTime', 'Corpo some em (s)', { min: 0.5, max: 120, step: 0.5 }));
    form.append(ss);

    // comportamento
    const sc = section('Comportamento (IA)');
    sc.body.append(
      Sel(d.stats, 'behavior', 'Tipo', Object.entries(BEHAVIORS)),
      N(d.stats, 'aggroRange', 'Visão (m)', { min: 0, max: 200, step: 0.5, hint: 'Agressivo: ataca quem chegar até essa distância.' }),
      N(d.stats, 'leashRange', 'Distância de casa (m)', { min: 0, max: 500, step: 1, hint: 'Longe assim de onde nasceu: desiste, volta e se cura. 0 = persegue sempre.' }),
      N(d.stats, 'stopDistance', 'Para a (m) do alvo', { min: 0, max: 30, step: 0.1 }),
      N(d.stats, 'wander', 'Passeia até (m)', { min: 0, max: 100, step: 0.5, hint: '0 = fica parado no lugar.' }),
      N(d.stats, 'wanderPause', 'Pausa entre passeios (s)', { min: 0, max: 60, step: 0.5 }),
      N(d.stats, 'restTime', 'Pausa entre ataques (s)', { min: 0, max: 10, step: 0.05 }),
      N(d.stats, 'fleeHp', 'Foge com vida abaixo de', { min: 0, max: 1, step: 0.01, hint: 'Fração da vida (0,2 = 20%). 0 = nunca foge.' }),
      el('div', { class: 'ed-note', style: 'margin-top:8px' }, '🧠 Inteligência na luta'),
      N(d.stats, 'keepDistance', 'Mantém distância (m)', { min: 0, max: 60, step: 0.5, hint: 'Recua quando o alvo chega mais perto que isso, sem dar as costas. Bom para quem usa poderes e projéteis. 0 = encosta no alvo.' }),
      N(d.stats, 'strafe', 'Anda em volta do alvo', { min: 0, max: 1, step: 0.05, hint: 'Enquanto espera a recarga, anda de lado em volta do alvo em vez de ficar parada. 0 = nunca, 1 = sempre.' }),
      N(d.stats, 'dodge', 'Esquiva', { min: 0, max: 1, step: 0.05, hint: 'Chance de pular para o lado quando o alvo começa um golpe perto dela.' }),
      N(d.stats, 'lead', 'Mira adiantada', { min: 0, max: 1, step: 0.05, hint: 'Projéteis e poderes miram onde o alvo VAI estar (prevê o movimento). 0 = mira onde ele está.' }),
      N(d.stats, 'callHelp', 'Chama ajuda até (m)', { min: 0, max: 100, step: 1, hint: 'Ao ser atacada, as outras criaturas até essa distância entram na luta. 0 = luta sozinha.' }),
      C(d.stats, 'smartPick', 'Escolhe o ataque pela distância', { hint: 'Prefere o ataque feito para a distância atual do alvo (perto: corpo a corpo; longe: poderes e projéteis).' }));
    form.append(sc);

    // boss
    const so = section('Boss', d.boss.enabled);
    so.body.append(
      C(d.boss, 'enabled', 'É boss', { hint: 'Barra de vida grande no topo, letreiro ao começar a luta e fúria.', onChange: () => renderList() }),
      T(d.boss, 'title', 'Letreiro', { placeholder: 'ex.: O Devorador (vazio = nome)' }),
      N(d.boss, 'hudRange', 'Barra aparece a (m)', { min: 5, max: 300, step: 1 }),
      N(d.boss, 'enrageAt', 'Fúria com vida', { min: 0, max: 1, step: 0.01, hint: 'Fração da vida (0 = sem fúria).' }),
      N(d.boss, 'enrageSpeed', 'Fúria: velocidade (x)', { min: 1, max: 3, step: 0.05 }),
      N(d.boss, 'enrageDamage', 'Fúria: dano (x)', { min: 1, max: 5, step: 0.05 }),
      N(d.boss, 'cameraPull', 'Câmera afasta (m)', { min: 0, max: 30, step: 0.5 }));
    form.append(so);

    // ataques
    const sk = section(`Ataques (${d.attacks.length})`, true);
    if (!d.attacks.length) sk.body.append(el('div', { class: 'ed-note' }, 'Sem ataques: a criatura só anda (e foge, se for passiva).'));
    d.attacks.forEach((a, i) => sk.body.append(attackCard(a, i, { N, C, Sel, T, clipOpts })));
    sk.body.append(button('+ Ataque', () => { const a = freshAttack(d.attacks.length); d.attacks.push(a); changed(); renderForm(); setMode('attack:' + (d.attacks.length - 1)); }, 'go'));
    form.append(sk);

    // testar
    const st = section('Testar no jogo', true);
    const dbg = check(creatures.settings, 'debug', 'Mostrar hitboxes no jogo');
    st.body.append(
      el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px' },
        button('⚡ Invocar na minha frente', () => spawnTest(), 'go'),
        button('Limpar invocadas', () => { creatures.actions?.clear(); say('Invocadas removidas.', 'ok'); }),
        button('📍 Colocar no mapa…', () => placeOnMap())),
      dbg,
      el('div', { class: 'ed-note' }, 'Invocar e colocar no mapa salvam antes. Invocadas não renascem; os pontos do mapa ficam salvos e renascem.'));
    form.append(st);
  }

  function attackCard(a, i, { N, C, Sel, T, clipOpts }) {
    const card = el('div', { class: 'ed-card ed-atk' + (prev.mode === 'attack' && prev.attack === i ? ' sel' : ''), 'data-i': i });
    const nameIn = el('input', { type: 'text', value: a.name, maxlength: 40 });
    nameIn.addEventListener('input', () => { a.name = nameIn.value; changed(); fillModes(); });
    const en = el('input', { type: 'checkbox', title: 'Ligado' });
    en.checked = a.enabled;
    en.addEventListener('change', () => { a.enabled = en.checked; changed(); });
    card.append(el('div', { class: 'ed-card-h' }, en, nameIn,
      el('button', { class: 'ed-mini', title: 'Ver na pré-visualização', onclick: () => setMode('attack:' + i) }, '▶'),
      el('button', { class: 'ed-mini', title: 'Duplicar', onclick: () => { const c = clone(a); c.id = a.id + '_2'; c.name = a.name + ' 2'; draft.attacks.splice(i + 1, 0, c); changed(); renderForm(); } }, '⧉'),
      el('button', { class: 'ed-mini', title: 'Remover', onclick: () => { draft.attacks.splice(i, 1); if (prev.attack >= draft.attacks.length) prev.mode = 'idle'; prev.gizmo = null; changed(); renderForm(); } }, '✕')));
    card.addEventListener('pointerdown', () => { if (!(prev.mode === 'attack' && prev.attack === i)) setMode('attack:' + i); });
    const looped = draft.loops?.[a.anim] === true;
    const durRow = N(a, 'dur', 'Duração (s)', { min: 0.1, max: 30, step: 0.01, disabled: !!clipDur(a.anim) && !looped,
      hint: looped ? 'Animação em loop: repete durante essa duração.' : 'Vem da animação; sem animação (ou com a animação em loop), escolha aqui.' });
    card.append(
      Sel(a, 'anim', 'Animação', clipOpts(), { onChange: (v) => { const dd = clipDur(v); if (dd && draft.loops?.[v] !== true) a.dur = dd; renderForm(); } }),
      Sel(a, 'kind', 'Tipo', [['melee', 'Corpo a corpo (hitboxes)'], ['projectile', 'Projétil (bola)'], ['power', '✨ Poder elemental (fogo, raio, vento...)']], { onChange: () => { if (a.kind === 'power' && !a.power) { a.power = powerOpts()[0]?.[0] || ''; if (a.maxRange < 8) a.maxRange = 20; if (a.minRange < 1) a.minRange = 4; } prev.gizmo = null; renderForm(); } }),
      durRow,
      N(a, 'speed', 'Velocidade (x)', { min: 0.1, max: 4, step: 0.05 }),
      N(a, 'damage', 'Dano', { min: 0, max: 5000, step: 1 }),
      N(a, 'cooldown', 'Recarga (s)', { min: 0, max: 60, step: 0.1 }),
      N(a, 'minRange', 'Distância mín. (m)', { min: 0, max: 100, step: 0.1, hint: 'Usa este ataque quando o alvo está entre a mínima e a máxima.' }),
      N(a, 'maxRange', 'Distância máx. (m)', { min: 0.5, max: 150, step: 0.1 }),
      N(a, 'weight', 'Chance (peso)', { min: 0, max: 10, step: 0.1, hint: 'Entre os ataques possíveis, os de peso maior saem mais.' }),
      N(a, 'knock', 'Empurrão (m/s)', { min: 0, max: 60, step: 0.5 }),
      N(a, 'up', 'Levanta (m/s)', { min: 0, max: 30, step: 0.5 }),
      N(a, 'stun', 'Atordoa (s)', { min: 0, max: 3, step: 0.05 }),
      N(a, 'trackUntil', 'Mira até (fração)', { min: 0, max: 1, step: 0.01, hint: 'Vira para o alvo até esse ponto do ataque (depois trava: dá para esquivar).', onChange: renderMarks }),
      N(a, 'lunge', 'Avanço (m/s)', { min: 0, max: 40, step: 0.5, hint: 'Pula para frente durante a janela abaixo (faixa azul na linha do tempo).', onChange: renderMarks }),
      N(a, 'lungeFrom', 'Avanço de', { min: 0, max: 1, step: 0.01, onChange: renderMarks }),
      N(a, 'lungeTo', 'Avanço até', { min: 0, max: 1, step: 0.01, onChange: renderMarks }));
    if (a.kind === 'melee') {
      card.append(C(a, 'hitOnce', 'Um acerto por alvo', { hint: 'Desligado: acerta de novo a cada passo enquanto encosta (dano contínuo).' }));
      a.hitboxes.forEach((h, j) => card.append(hitboxCard(a, i, h, j, N, C)));
      card.append(button('+ Hitbox', () => { a.hitboxes.push(defaultHitbox()); prev.gizmo = { a: i, h: a.hitboxes.length - 1 }; changed(); renderForm(); }));
    } else if (a.kind === 'power') {
      const gz = () => { prev.gizmo = { a: i, from: true }; setMode('attack:' + i); };
      const fx = N(a.from, 'x', 'Sai de: x', { min: -20, max: 20, step: 0.05 }), fy = N(a.from, 'y', 'Sai de: y', { min: -2, max: 40, step: 0.05 }), fz = N(a.from, 'z', 'Sai de: z', { min: -20, max: 20, step: 0.05 });
      refreshers.push(() => { fx.refresh(); fy.refresh(); fz.refresh(); });
      const opts = powerOpts();
      card.append(
        opts.length ? Sel(a, 'power', 'Poder', opts, { onChange: () => changed() }) : el('div', { class: 'ed-note' }, 'Nenhum poder carregado.'),
        el('div', { class: 'ed-note' }, 'Lança o poder do jogo mirando no alvo (o mesmo do jogador, com efeitos e dano dele). O dano é multiplicado pelo "Dano (x)" dos atributos; o "Dano" acima não vale para poderes. Poderes seguráveis (Tornado) param no fim do ataque. Não acerta outras criaturas.'),
        N(a, 'fireAt', 'Lança em (fração)', { min: 0, max: 1, step: 0.01, onChange: renderMarks }),
        el('div', { style: 'margin:4px 0' }, button('◎ Arrastar ponto de saída', gz)), fx, fy, fz);
    } else {
      const gz = () => { prev.gizmo = { a: i, from: true }; setMode('attack:' + i); };
      const fx = N(a.from, 'x', 'Sai de: x', { min: -20, max: 20, step: 0.05 }), fy = N(a.from, 'y', 'Sai de: y', { min: -2, max: 40, step: 0.05 }), fz = N(a.from, 'z', 'Sai de: z', { min: -20, max: 20, step: 0.05 });
      refreshers.push(() => { fx.refresh(); fy.refresh(); fz.refresh(); });
      card.append(
        N(a, 'fireAt', 'Dispara em (fração)', { min: 0, max: 1, step: 0.01, onChange: renderMarks }),
        el('div', { style: 'margin:4px 0' }, button('◎ Arrastar ponto de saída', gz)), fx, fy, fz,
        N(a, 'projSpeed', 'Velocidade (m/s)', { min: 1, max: 200, step: 1 }),
        N(a, 'projRadius', 'Raio da bola (m)', { min: 0.05, max: 10, step: 0.05 }),
        N(a, 'blast', 'Raio da explosão (m)', { min: 0, max: 30, step: 0.1 }),
        N(a, 'projRange', 'Alcance (m)', { min: 2, max: 300, step: 1 }),
        color(a, 'color', 'Cor', { onChange: () => changed() }));
    }
    return card;
  }
  function hitboxCard(a, i, h, j, N, C) {
    const sel = prev.gizmo && prev.gizmo.a === i && prev.gizmo.h === j;
    const box = el('div', { class: 'ed-card' + (sel ? ' sel' : ''), style: 'background:rgba(255,80,40,.05)' });
    const gz = (end) => { prev.gizmo = { a: i, h: j, end }; prev.playing = false; playBtn.textContent = '▶'; prev.t = (end ? h.to : h.from) * a.dur; setMode('attack:' + i); prev.t = (end ? h.to : h.from) * a.dur; renderForm(); };
    const rows = [N(h, 'x', 'x (direita)', { min: -20, max: 20, step: 0.05 }), N(h, 'y', 'y (altura)', { min: -2, max: 40, step: 0.05 }), N(h, 'z', 'z (frente)', { min: -20, max: 20, step: 0.05 })];
    const rows2 = h.sweep ? [N(h, 'x2', 'Fim: x', { min: -20, max: 20, step: 0.05 }), N(h, 'y2', 'Fim: y', { min: -2, max: 40, step: 0.05 }), N(h, 'z2', 'Fim: z', { min: -20, max: 20, step: 0.05 })] : [];
    refreshers.push(() => [...rows, ...rows2].forEach((r) => r.refresh()));
    box.append(
      el('div', { class: 'ed-card-h' }, `Hitbox ${j + 1}`, el('span', { style: 'flex:1' }),
        el('button', { class: 'ed-mini', onclick: () => gz(false), title: 'Arrastar a esfera na pré-visualização' }, '◎ arrastar'),
        h.sweep ? el('button', { class: 'ed-mini', onclick: () => gz(true) }, '◎ fim') : null,
        el('button', { class: 'ed-mini', onclick: () => { a.hitboxes.splice(j, 1); prev.gizmo = null; changed(); renderForm(); } }, '✕')),
      ...rows,
      N(h, 'r', 'Raio (m)', { min: 0.05, max: 20, step: 0.05 }),
      N(h, 'from', 'Ativa de (fração)', { min: 0, max: 1, step: 0.01, onChange: renderMarks }),
      N(h, 'to', 'Ativa até (fração)', { min: 0, max: 1, step: 0.01, onChange: renderMarks }),
      C(h, 'sweep', 'Move durante o golpe', { hint: 'A esfera vai da posição inicial até o "fim" enquanto está ativa (golpe em arco).', onChange: () => renderForm() }),
      ...rows2);
    return box;
  }

  // ---------- testar ----------
  async function ensureSaved() {
    if (!draft) return false;
    if (!dirty && origId) return true;
    return save();
  }
  async function spawnTest() {
    if (!(await ensureSaved())) return;
    creatures.actions?.spawn(origId);
    say(`${draft.name} invocada na sua frente.`, 'ok');
    E.close();
  }
  async function placeOnMap() {
    if (!(await ensureSaved())) return;
    E.select('map');
    E.tabs.map.place(origId);
  }

  return {
    page,
    onShow() {
      visible = true;
      if (!renderer) initScene();
      list = clone(creatures.catalog.creatures);
      if (!draft && list.length) pick(list[0]);
      else { renderList(); if (!visual) rebuildVisual(); }
      if (!draft) renderForm();
      resize(); frameCamera();
      api.files().then((f) => { serverFiles = f; if (draft) { const keep = form.scrollTop; renderForm(); form.scrollTop = keep; } }).catch(() => {});
      if (!raf) { loop.last = performance.now(); raf = requestAnimationFrame(loop); }
    },
    onHide() { visible = false; },
    get dirty() { return dirty; },
    // depuração (console): estado atual
    get draft() { return draft; }, get visual() { return visual; }, get preview() { return { scene, camera, orbit, prev }; },
    save, setMode,
  };
}
