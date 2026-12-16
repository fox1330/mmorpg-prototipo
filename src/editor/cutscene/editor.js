import * as THREE from 'three';
import { el, num, check, select, text, button, isolateKeys } from '../form.js';
import { terrainHeight } from '../../terrain.js';
import { TRACKS, GROUPS, EASES, ACTOR_KINDS, newTrack, newKey, normalizeActor, normalizeKey, uid, sampleTrack } from '../../cutscene/defaults.js';
import { createTimeline, trackTitle } from './timeline.js';
import { createViewport } from './viewport.js';
import { renderFields, actorForm, sceneForm } from './fields.js';
import { SHOTS } from './shots.js';
import { CSS, HELP } from './style.js';

// ---------------------------------------------------------------------------
// Editor de cutscenes dentro do mundo: atores à esquerda, propriedades à direita, linha do tempo embaixo.
//   const ed = createCutsceneEditor(E, { save(cena), scenes(), onClose() })
//   ed.open(cena)   edita o próprio objeto (a aba guarda e salva)
// Desfazer guarda a cena inteira em texto: qualquer mudança entra sozinha (change()).
// Atalhos: HELP em style.js.
// ---------------------------------------------------------------------------
let clip = null; // copiados (valem entre cenas)
const r2 = (v) => Math.round(v * 100) / 100;
const deg = THREE.MathUtils.radToDeg, rad = THREE.MathUtils.degToRad;
const UP = new THREE.Vector3(0, 1, 0);
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

export function createCutsceneEditor(E, { save, scenes, onClose }) {
  const cut = E.cutscenes, rt = cut.rt;
  const S = { scene: null, on: false, actor: '', track: '', clean: false, autoKey: true, loop: false, rec: null, stopAt: null, actorsDirty: false };
  const sel = new Set();
  let files = [], models = [], botH = 270, saveTimer = 0, histTimer = 0, last = '', undo = [], redo = [], formTimer = 0;

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const topEl = el('div', { class: 'ce-top' }), left = el('div', { class: 'ce-left' }), right = el('div', { class: 'ce-right' }), bot = el('div', { class: 'ce-bot' }), sizer = el('div', { class: 'ce-size', title: 'Arraste para mudar a altura' }), bar = el('div', { class: 'ce-bar' });
  const help = el('div', { class: 'ce-help', style: 'display:none' }, el('h3', {}, 'Atalhos'), HELP.map(([k, v]) => el('div', {}, el('b', {}, k), v)));
  const root = el('div', { id: 'cuted', class: 'cs-keep' }, topEl, left, right, bot, help);
  document.body.append(root);
  isolateKeys(root);
  for (const t of ['pointerdown', 'mousedown', 'wheel', 'click']) root.addEventListener(t, (e) => e.stopPropagation());

  const track = (id) => S.scene.tracks.find((x) => x.id === id);
  const actor = (id) => S.scene.actors.find((x) => x.id === id);
  const found = (ids = sel) => { const out = []; for (const tr of S.scene.tracks) for (const k of tr.keys) if (ids.has(k.id)) out.push([tr, k]); return out; };
  const sortKeys = (tr) => tr.keys.sort((a, b) => a.t - b.t);
  const near0 = () => 0.5 / S.scene.fps; // "na agulha": meio quadro
  const statusEl = el('span', { class: 'ed-sub', style: 'overflow:hidden;text-overflow:ellipsis' });
  let sayT = 0;
  function say(t, kind = '') {
    statusEl.textContent = t; statusEl.style.opacity = 1;
    statusEl.style.color = kind === 'err' ? '#ff9a8a' : kind === 'ok' ? '#9fe0a8' : '';
    clearTimeout(sayT);
    if (kind !== 'err') sayT = setTimeout(() => { statusEl.textContent = ''; }, 3500);
  }

  // ---------- mudou alguma coisa ----------
  function change() {
    vp.dirty();
    clearTimeout(histTimer); histTimer = setTimeout(commit, 350);
    saveSoon();
    S.actorsDirty = true;
  }
  const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 1200); };
  // com o botão do mouse apertado (arrastando) espera: o arrasto inteiro é um passo só do desfazer
  let held = false;
  addEventListener('pointerdown', () => { held = true; }, true);
  for (const ev of ['pointerup', 'pointercancel', 'blur']) addEventListener(ev, () => { held = false; }, true);
  function commit() {
    if (held && S.on) { clearTimeout(histTimer); histTimer = setTimeout(commit, 150); return; }
    clearTimeout(histTimer);
    const now = JSON.stringify(S.scene);
    if (now === last) return;
    undo.push(last);
    if (undo.length > 200) undo.shift();
    redo = []; last = now;
    renderTop();
  }
  async function saveNow() {
    clearTimeout(saveTimer); saveTimer = 0;
    try { await save(S.scene); say('salvo ✓', 'ok'); } catch (e) { say('Erro ao salvar: ' + e.message, 'err'); }
  }
  function travel(back) {
    if (held) return; // no meio de um arrasto não
    commit();
    const from = back ? undo : redo, to = back ? redo : undo;
    if (!from.length) return;
    to.push(last); last = from.pop();
    // mesmo objeto, conteúdo trocado (o player da cena aponta para ele)
    for (const k of Object.keys(S.scene)) delete S.scene[k];
    Object.assign(S.scene, JSON.parse(last));
    const ok = new Set(found().map(([, k]) => k.id));
    for (const id of [...sel]) if (!ok.has(id)) sel.delete(id);
    if (!track(S.track)) S.track = '';
    if (!actor(S.actor)) S.actor = '';
    rt.syncActors(); vp.dirty(); renderAll(); saveSoon();
  }
  const doUndo = () => travel(true), doRedo = () => travel(false);

  // ---------- seleção ----------
  function pick(ids, tr = null) {
    const list = [...ids];
    sel.clear();
    for (const i of list) sel.add(i);
    const f = found();
    S.track = tr ? tr.id : f.length ? f[0][0].id : '';
    S.actor = track(S.track)?.actor || '';
    vp.dirty(); tl.marks(); renderLeft(); renderRight();
  }
  function pickActor(id) { sel.clear(); S.track = ''; S.actor = id || ''; vp.dirty(); tl.marks(); renderLeft(); renderRight(); }
  const pickTrack = (tr) => pick([], tr);
  // clicou num keyframe: a agulha vai até ele (mostra o que está sendo editado)
  function clicked(k, tr) {
    if (rt.playing) return;
    if (TRACKS[tr.type].mode === 'value' || rt.t < k.t || rt.t > k.t + (k.d || 0)) seek(k.t);
  }
  function seek(t) { if (rt.playing) pause(); rt.seek(t); tl.tick(); }

  // ---------- trilhas e keyframes ----------
  const nearest = (tr, t) => tr.keys.filter((k) => k.t <= t + 1e-6).pop() || tr.keys[0] || null;
  function viewPoint() { // chão no meio da imagem
    const r = vp.rect, p = vp.groundAt({ clientX: r.x + r.w / 2, clientY: r.y + r.h / 2 });
    return p && p.distanceTo(E.camera.position) < 120 ? p : E.camera.position.clone().addScaledVector(E.camera.getWorldDirection(new THREE.Vector3()), 8);
  }
  // valores de um keyframe novo: o que está valendo naquele momento (não dá pulo)
  function valuesAt(tr, t) {
    const T = TRACKS[tr.type], near = nearest(tr, t);
    if (tr.type === 'camera') return near ? { ...near, ...camValues(near) } : camValues();
    if (tr.type === 'move') {
      const a = actor(tr.actor);
      if (!a) return {};
      const p = rt.actorPos(a, t, new THREE.Vector3(), tr.keys.length ? tr : null);
      return { ...(near || {}), x: r2(p.x), y: r2(a.ground ? p.y - terrainHeight(p.x, p.z) : p.y), z: r2(p.z), ry: Math.round(wrap(deg(rt.actorFacing(a, t)))) };
    }
    if (T.mode === 'value') return near ? sampleTrack(tr, t) : T.capture ? rt.capture(T.capture) : {};
    if (near) return { ...near };
    if (tr.type === 'fx' || tr.type === 'particles' || tr.type === 'world') {
      if (S.actor) return { at: S.actor, y: tr.type === 'world' ? 0 : 1 };
      const p = viewPoint();
      return { x: r2(p.x), y: r2(p.y + 0.5), z: r2(p.z) };
    }
    if (tr.type === 'anim') { const a = rt.actors.get(tr.actor)?.anims()[0]; return a ? { anim: a[0] } : {}; }
    if (tr.type === 'text') return { who: actor(S.actor)?.name || '' };
    return {};
  }
  function addKey(tr, t, over = null) {
    if (tr.lock) { say('Trilha travada.', 'err'); return null; }
    const same = TRACKS[tr.type].mode === 'value' ? tr.keys.find((k) => Math.abs(k.t - t) < near0()) : null;
    const vals = over || valuesAt(tr, t);
    let k = same;
    if (same) Object.assign(same, vals, { id: same.id, t: same.t });
    else { k = newKey(tr.type, t, vals); tr.keys.push(k); sortKeys(tr); }
    change(); tl.render(); pick([k.id], tr);
    return k;
  }
  function addTrack(type) {
    const T = TRACKS[type], keep = S.actor;
    if (T.actor && !S.actor) { say('Escolha um ator primeiro (na lista ou clicando nele).', 'err'); return null; }
    let tr = S.scene.tracks.find((x) => x.type === type && (T.single || (T.actor && T.mode !== 'event' && x.actor === S.actor)));
    if (!tr) { tr = newTrack(type, T.actor ? S.actor : ''); S.scene.tracks.push(tr); }
    addKey(tr, tl.snap(rt.t));
    if (keep && !S.actor) { S.actor = keep; renderLeft(); }
    return tr;
  }
  function removeTrack(tr) {
    if (tr.lock) { say('Trilha travada.', 'err'); return; }
    S.scene.tracks = S.scene.tracks.filter((x) => x !== tr);
    for (const k of tr.keys) sel.delete(k.id);
    if (S.track === tr.id) S.track = '';
    change(); tl.render(); renderRight();
  }
  function removeSel() {
    if (sel.size) {
      for (const tr of S.scene.tracks) if (!tr.lock) tr.keys = tr.keys.filter((k) => !sel.has(k.id));
      sel.clear();
    } else if (S.track) { removeTrack(track(S.track)); return; } else if (S.actor) { removeActor(S.actor); return; } else return;
    change(); tl.render(); renderRight();
  }
  const clipOf = (list) => { const t0 = Math.min(...list.map(([, k]) => k.t)); return list.map(([tr, k]) => ({ type: tr.type, actor: tr.actor, track: tr.id, dt: k.t - t0, k: JSON.parse(JSON.stringify(k)) })); };
  function copy(cutIt = false) {
    const list = found();
    if (!list.length) return;
    clip = clipOf(list);
    say(`${list.length} copiado(s)`, 'ok');
    if (cutIt) removeSel();
  }
  function paste(t = rt.t, list = clip) {
    if (!list?.length) return;
    const ids = [], one = list.every((x) => x.actor === list[0].actor);
    for (const c of list) {
      const T = TRACKS[c.type];
      // outro ator selecionado: cola nele
      const who = T.actor ? (one && S.actor ? S.actor : c.actor) : '';
      if (T.actor && !actor(who)) continue;
      let tr = who === c.actor ? track(c.track) : null;
      tr ||= S.scene.tracks.find((x) => x.type === c.type && x.actor === who);
      if (!tr) { tr = newTrack(c.type, who); S.scene.tracks.push(tr); }
      if (tr.lock) continue;
      const k = normalizeKey(c.type, { ...c.k, id: uid('k'), t: t + c.dt });
      if (T.mode === 'value') tr.keys = tr.keys.filter((x) => Math.abs(x.t - k.t) >= near0());
      tr.keys.push(k); sortKeys(tr); ids.push(k.id);
    }
    change(); tl.render(); pick(ids);
  }
  function duplicate() {
    const list = found();
    if (!list.length) { if (S.actor && !S.track) dupActor(S.actor); return; }
    const t0 = Math.min(...list.map(([, k]) => k.t)), t1 = Math.max(...list.map(([, k]) => k.t + (k.d || 0)));
    paste(tl.snap(t0 + Math.max(0.3, t1 - t0 + (list.some(([, k]) => k.d) ? 0 : 0.3))), clipOf(list));
  }

  // ---------- atores ----------
  function addActor(kind) {
    vp.place(`${ACTOR_KINDS[kind].icon} ${ACTOR_KINDS[kind].name}`, (p) => putActor(kind, p));
  }
  function putActor(kind, p) {
    const n = S.scene.actors.filter((a) => a.kind === kind).length, d = E.camera.position.clone().sub(p);
    const ref = { npc: E.npcs.defs?.[0]?.name, creature: [...E.creatures.defs.keys()][0], model: models[0] }[kind] || '';
    const a = normalizeActor({ id: uid('a'), kind, name: ACTOR_KINDS[kind].name.replace(/ \(.*/, '') + (n ? ' ' + (n + 1) : ''), ref, x: r2(p.x), y: 0, z: r2(p.z), ry: Math.round(deg(Math.atan2(d.x, d.z))) });
    S.scene.actors.push(a);
    rt.syncActors(); change(); pickActor(a.id); tl.render();
    return a;
  }
  function dupActor(id) {
    const a = actor(id);
    if (!a) return;
    const b = normalizeActor({ ...a, id: uid('a'), name: a.name + ' (cópia)', x: a.x + 1.2 });
    S.scene.actors.push(b);
    for (const tr of S.scene.tracks.filter((x) => x.actor === id)) {
      const n = JSON.parse(JSON.stringify(tr));
      n.id = uid('t'); n.actor = b.id;
      for (const k of n.keys) { k.id = uid('k'); if (tr.type === 'move') k.x = r2(k.x + 1.2); }
      S.scene.tracks.push(n);
    }
    rt.syncActors(); change(); tl.render(); pickActor(b.id);
  }
  function removeActor(id) {
    S.scene.actors = S.scene.actors.filter((a) => a.id !== id);
    S.scene.tracks = S.scene.tracks.filter((t) => t.actor !== id);
    // quem apontava para ele fica sem ator
    for (const tr of S.scene.tracks) for (const f of TRACKS[tr.type].fields) if (f.type === 'actor') for (const k of tr.keys) if (k[f.k] === id) k[f.k] = '';
    rt.syncActors(); change(); pickActor(''); tl.render();
  }

  // ---------- câmera ----------
  // a visão de agora no formato do keyframe (distância até o ator quando ele segue um)
  function camValues(base = null) {
    const p = vp.pose(), a = base?.attach ? actor(base.attach) : null, q = p.pos.clone();
    const o = { yaw: r2(p.yaw), pitch: r2(p.pitch), roll: base && !vp.cam ? base.roll : r2(p.roll), fov: p.fov };
    if (a) {
      q.sub(rt.actorPos(a, rt.t));
      if (base.turn) { const f = rt.actorFacing(a, rt.t); q.applyAxisAngle(UP, -f); o.yaw = r2(wrap(p.yaw - deg(f))); }
    }
    return { ...o, x: r2(q.x), y: r2(q.y), z: r2(q.z) };
  }
  function camTrack() {
    let tr = S.scene.tracks.find((x) => x.type === 'camera');
    if (!tr) { tr = newTrack('camera'); S.scene.tracks.unshift(tr); }
    return tr;
  }
  // guarda a visão na agulha. Voando livre: exatamente o que se vê (sem seguir nem olhar para ninguém).
  function captureCam() {
    const tr = camTrack(), b = nearest(tr, rt.t);
    if (addKey(tr, tl.snap(rt.t), vp.cam && b ? { ...b, ...camValues(b) } : { ...camValues(), look: '', attach: '', turn: false, ease: b?.ease || 'smooth' })) say('câmera guardada ✓', 'ok');
  }
  function shot(id) {
    const a = actor(S.actor) || S.scene.actors[0];
    if (!a) { say('A cena precisa de um ator para esse enquadramento.', 'err'); return; }
    const tr = camTrack(), m = (rt.actors.get(a.id)?.height || 1.7) / 1.7, ids = [], t0 = rt.t;
    if (tr.lock) { say('Trilha travada.', 'err'); return; }
    for (const [x, y, z, lookY, fov, dt = 0] of SHOTS[id].keys) {
      const t = tl.snap(t0 + dt);
      tr.keys = tr.keys.filter((k) => Math.abs(k.t - t) >= near0());
      const k = newKey('camera', t, { attach: a.id, turn: true, x: r2(x * m), y: r2(y * m), z: r2(z * m), look: a.id, lookY: r2(lookY * m), fov, ease: SHOTS[id].ease || 'smooth' });
      tr.keys.push(k); ids.push(k.id);
    }
    sortKeys(tr);
    change(); tl.render(); pick(ids, tr);
    S.actor = a.id; renderLeft();
    vp.setCam(true);
  }
  // grava o voo da câmera livre enquanto a cena toca
  function record() {
    if (S.rec) { endRec(); pause(); return; }
    const tr = camTrack();
    if (tr.lock) { say('A trilha da câmera está travada.', 'err'); return; }
    if (rt.t >= S.scene.duration - 0.05) rt.seek(0);
    vp.setCam(false); rt.play();
    S.rec = { tr, from: rt.t, next: rt.t };
    say('⏺ gravando: voe com o botão direito + WASD'); renderTop();
  }
  function recordTick() {
    const R = S.rec;
    if (!R) return;
    if (!rt.playing) { endRec(); return; }
    if (rt.t < R.next) return;
    // apaga o que havia nesse trecho e guarda a visão
    R.tr.keys = R.tr.keys.filter((k) => R.mine?.has(k.id) || k.t < R.from - 0.01 || k.t > rt.t + 0.01);
    const k = newKey('camera', r2(rt.t), { ...camValues(), ease: 'linear' });
    (R.mine ||= new Set()).add(k.id);
    R.tr.keys.push(k); sortKeys(R.tr);
    R.next = rt.t + 0.25;
  }
  function endRec() { if (!S.rec) return; S.rec = null; change(); tl.render(); renderTop(); say('câmera gravada ✓', 'ok'); }

  // ---------- o que as setas mexem ----------
  const worldPos = ['spawn', 'boss', 'destroy'];
  function target() {
    const list = found();
    if (list.length > 1) return null;
    const done = () => { change(); refreshFields(); };
    if (list.length === 1) {
      const [tr, k] = list[0];
      if (tr.lock) return null;
      if (tr.type === 'move') {
        const a = actor(tr.actor);
        if (!a) return null;
        return { pos: new THREE.Vector3(k.x, (a.ground ? terrainHeight(k.x, k.z) : 0) + k.y, k.z), rot: [0, rad(k.ry), 0], yawOnly: true,
          set(p) { putPos(k, p, a); done(); },
          setRot(y) { k.ry = Math.round(wrap(y)); if (k.face !== 'fixed') { k.face = 'fixed'; renderRight(); } done(); } };
      }
      if (tr.type === 'camera') {
        const c = rt.cameraAt(k.t, tr), a = k.attach ? actor(k.attach) : null;
        const f = a && k.turn ? rt.actorFacing(a, k.t) : 0, o = a ? rt.actorPos(a, k.t) : new THREE.Vector3();
        const r = { pos: c.pos, set(p) { putXYZ(k, p.sub(o).applyAxisAngle(UP, -f)); done(); } };
        if (!k.look) {
          r.rot = [rad(k.pitch), rad(k.yaw) + f, rad(k.roll)];
          r.setRot = (y, p, z) => { k.yaw = Math.round(wrap(y - deg(f))); k.pitch = Math.round(p); k.roll = Math.round(z); done(); };
        }
        return r;
      }
      if (tr.type === 'fx' || tr.type === 'particles' || (tr.type === 'world' && !k.at && worldPos.includes(k.action)) || (tr.type === 'power' && k.aim === 'point')) {
        const b = k.at ? rt.actors.get(k.at) : null, o = b ? b.point(k.part) : new THREE.Vector3(), f = b ? b.body.facing : 0;
        return { pos: b ? rt.whereAt(k) : new THREE.Vector3(k.x, k.y, k.z), set(p) { putXYZ(k, p.sub(o).applyAxisAngle(UP, -f)); done(); } };
      }
    }
    const a = actor(S.actor);
    if (!a || !rt.actors.has(a.id)) return null;
    const mv = S.scene.tracks.find((t) => t.type === 'move' && t.actor === a.id && t.keys.length);
    if (mv && (mv.lock || !S.autoKey)) return null;
    // com trilha de movimento: cria ou muda o keyframe da agulha; sem: muda o lugar dele
    const key = () => {
      if (!mv) return a;
      let k = mv.keys.find((q) => Math.abs(q.t - rt.t) < near0());
      if (!k) { k = newKey('move', tl.snap(rt.t), valuesAt(mv, rt.t)); mv.keys.push(k); sortKeys(mv); tl.render(); }
      return k;
    };
    return { pos: rt.actorPos(a, rt.t), rot: [0, rt.actorFacing(a, rt.t), 0], yawOnly: true,
      set(p) { putPos(key(), p, a); done(); },
      setRot(y) { const o = key(); o.ry = Math.round(wrap(y)); if (mv) o.face = 'fixed'; done(); } };
  }
  const putXYZ = (k, q) => { k.x = r2(q.x); k.y = r2(q.y); k.z = r2(q.z); };
  function putPos(k, p, a) { k.x = r2(p.x); k.z = r2(p.z); k.y = r2(a.ground ? Math.max(0, p.y - terrainHeight(p.x, p.z)) : p.y); }
  // atualiza os números sem refazer o formulário (arrastando as setas ou os blocos)
  function refreshFields() { for (const r of right.querySelectorAll('.ed-row')) if (!r.contains(document.activeElement)) r.refresh?.(); }
  const formSoon = () => { clearTimeout(formTimer); formTimer = setTimeout(refreshFields, 60); };

  // ---------- tocar ----------
  function play() { S.stopAt = null; rt.play(); renderTop(); }
  function pause() { rt.pause(); renderTop(); }
  const toggle = () => (rt.playing ? pause() : play());
  rt.hooks.onEditEnd = () => { endRec(); if (S.loop) { rt.seek(0); rt.play(); } else pause(); };

  // ---------- painéis ----------
  const ctx = {
    E, rt, scenes, audio: cut.audio, say, change, place: null, scene: () => S.scene, rerender: () => renderRight(),
    get files() { return files; }, get models() { return models; }, get track() { return track(S.track); },
    pick: (label, r, fn) => vp.place(label, (p) => fn({ x: r2(p.x), z: r2(p.z) })),
  };
  const placeFor = (type, a = null) => (k) => vp.place('escolha o ponto', (p) => {
    k.x = r2(p.x); k.z = r2(p.z);
    if (type === 'move' || type === 'actor') k.y = a?.ground === false ? r2(p.y) : 0;
    else if (type === 'camera') { k.attach = ''; k.y = r2(p.y + 1.6); } else { if (k.at) k.at = ''; k.y = r2(p.y + (type === 'world' ? 0 : 0.3)); }
    change(); tl.render(); renderRight();
  });
  const btn = (t, title, fn, cls = '', dis = false) => { const x = button(t, fn, cls); x.title = title; x.disabled = dis; return x; };
  const gap = () => el('span', { style: 'width:6px' });

  function renderTop() {
    if (!S.scene) return;
    topEl.innerHTML = '';
    topEl.append(el('b', { style: 'max-width:180px;overflow:hidden;text-overflow:ellipsis' }, '🎬 ' + S.scene.name), btn('⚙ Cena', 'Duração, faixas, quando toca...', () => pickActor('')), gap(),
      btn('↶', 'Desfazer (Ctrl+Z)', doUndo, '', !undo.length), btn('↷', 'Refazer (Ctrl+Y)', doRedo, '', !redo.length), gap(),
      btn('✥ Mover', 'Setas de mover (V)', () => { vp.setMode('translate'); renderTop(); }, vp.mode === 'translate' ? 'on' : ''), btn('⟳ Girar', 'Setas de girar (R)', () => { vp.setMode('rotate'); renderTop(); }, vp.mode === 'rotate' ? 'on' : ''),
      btn('◆ Auto', 'Mexer num ator que tem trilha de movimento cria o keyframe na agulha', () => { S.autoKey = !S.autoKey; renderTop(); }, S.autoKey ? 'on' : ''), gap(),
      btn(vp.cam ? '🎥 Câmera da cena' : '🕹 Câmera livre', 'Trocar entre ver como no jogo e voar livre (C)', () => vp.setCam(!vp.cam), vp.cam ? 'on' : ''),
      btn('📸 Guardar visão', 'A visão de agora vira um keyframe de câmera na agulha (Shift+C)', captureCam, 'pri'),
      btn(S.rec ? '⏹ Parar' : '⏺ Gravar câmera', 'Toca a cena e grava o voo da câmera livre', record, S.rec ? 'bad' : ''),
      el('span', { style: 'flex:1' }), statusEl, btn('⛶', 'Esconder os painéis (Tab)', () => setClean(true)), btn('?', 'Atalhos', () => { help.style.display = help.style.display === 'none' ? '' : 'none'; }), btn('Voltar ✕', 'Esc', () => close(true)));
    bar.innerHTML = '';
    bar.append(btn('⏮', 'Começo (Home)', () => seek(0)), btn('◀', 'Keyframe anterior (,)', () => jump(-1)), btn(rt.playing ? '⏸ Pausar' : '▶ Tocar', 'Espaço', toggle, 'go'), btn('▶|', 'Keyframe seguinte (.)', () => jump(1)), btn('⏭', 'Fim (End)', () => seek(S.scene.duration)),
      btn('🔁', 'Repetir no fim', () => { S.loop = !S.loop; renderTop(); }, S.loop ? 'on' : ''), gap(),
      btn('◆ Keyframe', 'Novo keyframe na agulha, na trilha selecionada (K)', keyHere, 'pri'), btn('⧉ Duplicar', 'Ctrl+D', duplicate), btn('🗑', 'Apagar o selecionado (Delete)', removeSel),
      el('span', { style: 'flex:1' }), btn('−', 'Afastar', () => tl.zoomBy(1 / 1.4)), btn('+', 'Aproximar', () => tl.zoomBy(1.4)), btn('Ver tudo', 'Encaixa a cena toda', () => tl.fit()));
  }
  function keyHere() { const tr = track(S.track); if (tr) addKey(tr, tl.snap(rt.t)); else say('Escolha uma trilha primeiro.', 'err'); }
  function jump(dir) {
    const ts = [...new Set(S.scene.tracks.filter((t) => !S.track || t.id === S.track).flatMap((t) => t.keys.map((k) => k.t)))].sort((a, b) => a - b);
    const t = dir > 0 ? ts.find((x) => x > rt.t + 1e-3) : ts.filter((x) => x < rt.t - 1e-3).pop();
    if (t != null) seek(t);
  }

  function renderLeft() {
    const top = left.scrollTop, me = actor(S.actor);
    left.innerHTML = '';
    const mini = (t, title, fn) => el('button', { class: 'ed-mini', title, onclick: (e) => { e.stopPropagation(); fn(); } }, t);
    left.append(el('h4', { style: 'margin-top:2px' }, 'Atores'));
    for (const a of S.scene.actors) left.append(el('div', { class: 'ce-act' + (a === me ? ' on' : ''), onclick: () => pickActor(a.id) }, ACTOR_KINDS[a.kind].icon, el('span', {}, a.name), mini('🎯', 'Focar (F)', () => { pickActor(a.id); focus(); }), mini('⧉', 'Duplicar com as trilhas dele', () => dupActor(a.id)), mini('✕', 'Apagar', () => removeActor(a.id))));
    if (!S.scene.actors.length) left.append(el('div', { class: 'ed-note' }, 'Adicione quem aparece na cena e clique no chão para colocar.'));
    left.append(el('h4', {}, '+ Ator'), el('div', { class: 'ce-grid' }, Object.entries(ACTOR_KINDS).map(([k, v]) => btn(`${v.icon} ${v.name}`, v.hint, () => addActor(k)))));
    for (const g of GROUPS) {
      const who = g === 'Atores' ? (me ? ` · ${me.name}` : ' (escolha um ator)') : '';
      left.append(el('h4', {}, '+ ' + (g === 'Atores' ? 'Ação do ator' : g) + who), el('div', { class: 'ce-grid' }, Object.entries(TRACKS).filter(([, T]) => T.group === g).map(([type, T]) => btn(`${T.icon} ${T.name}`, 'Cria na agulha', () => addTrack(type), '', g === 'Atores' && !me))));
    }
    left.append(el('h4', {}, 'Enquadramentos prontos'), el('div', { class: 'ed-note' }, 'Cria o keyframe de câmera na agulha, seguindo o ator escolhido.'), el('div', { class: 'ce-grid' }, Object.entries(SHOTS).map(([id, s]) => btn('🎥 ' + s.name, 'Cria na agulha', () => shot(id)))));
    left.scrollTop = top;
  }

  let shown = ''; // o que o formulário mostra (mantém a rolagem só quando é o mesmo)
  function renderRight() {
    const top = right.scrollTop, list = found(), types = new Set(list.map(([t]) => t.type)), tr = track(S.track), a = actor(S.actor);
    const id = list.length ? [...sel].join() : tr?.id || a?.id || 'cena';
    right.innerHTML = '';
    ctx.place = null;
    if (list.length && types.size === 1) keyForm(list);
    else if (list.length) right.append(el('h3', {}, `${list.length} selecionados`), el('div', { class: 'ed-note' }, 'De trilhas diferentes: dá para mover, duplicar, copiar, mudar o ritmo e apagar juntos.'), timeTools(list));
    else if (tr) trackForm(tr);
    else if (a) {
      right.append(el('h3', {}, `${ACTOR_KINDS[a.kind].icon} ${a.name}`));
      ctx.place = placeFor('actor', a);
      actorForm(right, a, ctx);
      right.append(el('h4', {}, 'Ações'), el('div', { class: 'ce-grid' }, button('🎯 Focar', focus), button('⧉ Duplicar', () => dupActor(a.id)), button('🗑 Apagar', () => removeActor(a.id), 'bad')));
    } else { right.append(el('h3', {}, '⚙ Cena')); sceneForm(right, S.scene, ctx); }
    right.scrollTop = id === shown ? top : 0;
    shown = id;
  }
  const oneRow = (...b) => el('div', { class: 'ed-row' }, el('span', { class: 'ed-lbl' }), ...b);
  function timeTools(list) {
    const o = { shift: 0, k: 1 }, ks = list.map(([, k]) => k), t0 = Math.min(...ks.map((k) => k.t));
    const resort = () => { for (const [tr] of list) sortKeys(tr); change(); tl.render(); renderRight(); };
    const box = el('div', {}, el('h4', {}, 'Tempo'), num(o, 'shift', 'Empurrar (s)', { step: 0.1 }), oneRow(button('Aplicar', () => { const d = Math.max(-t0, o.shift); for (const k of ks) k.t = r2(k.t + d); resort(); })));
    if (list.length > 1) box.append(num(o, 'k', 'Esticar (x)', { step: 0.1, hint: '2 = demora o dobro; 0,5 = metade.' }), oneRow(button('Aplicar', () => { const m = Math.max(0.01, o.k); for (const k of ks) { k.t = r2(t0 + (k.t - t0) * m); if (k.d) k.d = Math.max(0.02, r2(k.d * m)); } resort(); })));
    box.append(el('div', { class: 'ce-grid', style: 'margin-top:8px' }, button('⧉ Duplicar', duplicate), button('📋 Copiar', () => copy()), button('🗑 Apagar', removeSel, 'bad')));
    return box;
  }
  let labelT = 0;
  const labelSoon = () => { clearTimeout(labelT); labelT = setTimeout(() => { if (S.on) tl.render(); }, 250); };
  function keyForm(list) {
    const tr = list[0][0], T = TRACKS[tr.type], keys = list.map(([, k]) => k), k = keys[0], n = trackTitle(tr, S.scene), one = keys.length === 1;
    right.append(el('h3', {}, `${T.icon} ${T.name}${one ? '' : ` (${keys.length})`}`));
    if (n.who) right.append(el('div', { class: 'ed-sub', style: 'margin-bottom:6px' }, n.who));
    const live = () => { for (const [x] of list) sortKeys(x); change(); tl.layout(); };
    if (one) right.append(num(k, 't', 'Tempo (s)', { step: 0.05, onChange: () => { k.t = Math.max(0, k.t); live(); } }));
    if (T.mode === 'span') right.append(num(k, 'd', 'Duração (s)', { step: 0.05, onChange: () => { for (const x of keys) x.d = Math.max(0.02, k.d); live(); } }));
    if (T.mode === 'value') right.append(select(k, 'ease', 'Até o próximo', Object.entries(EASES), { hint: 'Como vai deste keyframe até o seguinte.', onChange: () => { for (const x of keys) x.ease = k.ease; change(); tl.render(); } }));
    if (one && T.fields.some((f) => f.k === 'x')) ctx.place = placeFor(tr.type, actor(tr.actor));
    if (one && tr.type === 'camera') right.append(el('div', { class: 'ce-grid', style: 'margin:6px 0' }, btn('📸 Usar a visão de agora', 'Muda este keyframe para o que está na tela', () => { seekQuiet(k.t); Object.assign(k, camValues(k)); change(); renderRight(); }, 'pri'), button('🎥 Ver', () => { seek(k.t); vp.setCam(true); })));
    if (one && T.capture) right.append(el('div', { class: 'ce-grid', style: 'margin:6px 0' }, button('Usar os valores do jogo', () => { const m = tr.mute; tr.mute = true; rt.update(0); Object.assign(k, rt.capture(T.capture)); tr.mute = m; change(); renderRight(); })));
    right.append(el('h4', {}, 'Valores'));
    renderFields(right, tr.type, keys, { ...ctxView(), change: () => { change(); labelSoon(); } });
    if (T.mode !== 'value' && !T.state) right.append(el('div', { class: 'ed-row' }, button('▶ Ver este trecho', () => { seek(Math.max(0, k.t - 0.4)); play(); S.stopAt = k.t + (k.d || 1.2) + 0.6; }, 'go')));
    right.append(timeTools(list));
  }
  const seekQuiet = (t) => { if (Math.abs(rt.t - t) > 1e-4) rt.seek(t); };
  const ctxView = () => ({ ...ctx, files, models, track: track(S.track) }); // (os getters viram valores de agora)
  function trackForm(tr) {
    const T = TRACKS[tr.type];
    right.append(el('h3', {}, `${T.icon} ${T.name}`), text(tr, 'name', 'Nome da trilha', { placeholder: T.name, onChange: () => { change(); labelSoon(); } }));
    if (T.actor) right.append(select(tr, 'actor', 'Ator', S.scene.actors.map((a) => [a.id, a.name]), { onChange: () => { change(); tl.render(); } }));
    if (T.path) right.append(check(tr, 'smooth', 'Caminho em curva', { hint: 'Ligado: passa pelos pontos em curva. Desligado: linhas retas.', onChange: change }));
    right.append(el('div', { class: 'ed-note', style: 'margin-top:8px' }, `${tr.keys.length} ${T.mode === 'value' ? 'keyframe(s)' : 'item(ns)'}. Duplo clique na trilha, ou K, cria outro.`),
      el('div', { class: 'ce-grid' }, button('◆ Keyframe na agulha', keyHere, 'pri'), button('Selecionar todos', () => pick(tr.keys.map((k) => k.id), tr)), button('🗑 Apagar trilha', () => removeTrack(tr), 'bad')));
  }
  function renderAll() { renderTop(); renderLeft(); renderRight(); tl.render(); }
  function focus() {
    const a = rt.actors.get(S.actor), t = sel.size === 1 ? target() : null;
    if (t) vp.lookAt(t.pos.clone(), 2);
    else if (a) vp.lookAt(a.body.position.clone().setY(a.body.position.y + a.height * 0.6), Math.max(1.5, a.height));
  }
  function setClean(v) { S.clean = v; root.classList.toggle('clean', v); vp.applyRect(); }

  // ---------- peças ----------
  const area = () => (S.clean ? { x: 0, y: 0, w: innerWidth, h: innerHeight } : { x: 236, y: 42, w: Math.max(50, innerWidth - 236 - 316), h: Math.max(50, innerHeight - 42 - botH) });
  const X = {
    sel, seek, change, pick, pickTrack, pickActor, clicked, addKey, removeTrack, formSoon, say, target, area, viewChanged: renderTop,
    scene: () => S.scene, t: () => rt.t, trackSel: () => S.track, actorSel: () => S.actor, clean: () => S.clean, gizmoEnd: () => tl.layout(),
  };
  const vp = createViewport(E, X);
  const tl = createTimeline(X);
  bot.append(sizer, bar, tl.el);
  function layout() {
    botH = Math.max(120, Math.min(innerHeight - 200, botH));
    bot.style.height = botH + 'px';
    left.style.bottom = right.style.bottom = botH + 'px';
    vp.applyRect();
  }
  sizer.addEventListener('pointerdown', (e) => {
    sizer.setPointerCapture(e.pointerId);
    const mv = (m) => { botH = innerHeight - m.clientY; layout(); };
    sizer.addEventListener('pointermove', mv);
    sizer.addEventListener('lostpointercapture', () => sizer.removeEventListener('pointermove', mv), { once: true });
  });
  addEventListener('resize', () => { if (S.on) setTimeout(layout, 0); });

  // ---------- teclado: nada vai para o jogo enquanto o editor está aberto ----------
  const typing = (t) => t.closest?.('input:not([type=range]):not([type=checkbox]):not([type=color]),select,textarea');
  addEventListener('keydown', (e) => {
    if (!S.on) return;
    if (e.code === 'F4') { e.preventDefault(); e.stopImmediatePropagation(); close(false); E.close(); return; }
    if (typing(e.target)) { if (e.code === 'Escape') e.target.blur(); return; }
    if (['F3', 'F5', 'F11', 'F12'].includes(e.code)) return;
    e.stopImmediatePropagation();
    vp.fc.keys.add(e.code);
    const ctrl = e.ctrlKey || e.metaKey, c = e.code, sh = e.shiftKey;
    if (vp.fc.rmb) { e.preventDefault(); return; } // voando: as letras andam
    const always = { // aceitam tecla segurada
      ArrowLeft: () => seek(tl.snap(rt.t - (sh ? 1 : 1 / S.scene.fps))), ArrowRight: () => seek(tl.snap(rt.t + (sh ? 1 : 1 / S.scene.fps))),
    };
    const withCtrl = {
      KeyZ: () => (sh ? doRedo() : doUndo()), KeyY: doRedo, KeyC: () => copy(), KeyX: () => copy(true), KeyV: () => paste(), KeyD: duplicate, KeyS: saveNow,
      KeyA: () => { const tr = track(S.track); pick((tr ? [tr] : S.scene.tracks).flatMap((x) => x.keys.map((k) => k.id)), tr); },
    };
    const plain = {
      Space: toggle, Home: () => seek(0), End: () => seek(S.scene.duration), Comma: () => jump(-1), Period: () => jump(1), KeyK: keyHere,
      KeyC: () => (sh ? captureCam() : vp.setCam(!vp.cam)), KeyV: () => { vp.setMode('translate'); renderTop(); }, KeyR: () => { vp.setMode('rotate'); renderTop(); },
      KeyF: focus, Tab: () => setClean(!S.clean), Delete: removeSel, Backspace: removeSel,
      Escape() {
        if (vp.placing) vp.stopPlacing(); else if (S.clean) setClean(false); else if (help.style.display !== 'none') help.style.display = 'none';
        else if (sel.size || S.track || S.actor) pickActor(''); else close(true);
      },
    };
    const fn = ctrl ? withCtrl[c] : always[c] || plain[c];
    if (!fn) return;
    e.preventDefault();
    if (!e.repeat || always[c]) fn();
  }, true);
  addEventListener('keyup', (e) => { if (!S.on) return; vp.fc.keys.delete(e.code); if (!typing(e.target)) { e.stopImmediatePropagation(); if (e.code === 'Space') e.preventDefault(); } }, true);
  addEventListener('blur', () => vp.fc.keys.clear());

  // ---------- a cada quadro ----------
  let wasPlaying = false;
  function loop() {
    if (!S.on) return;
    requestAnimationFrame(loop);
    if (S.actorsDirty) { S.actorsDirty = false; rt.syncActors(); }
    recordTick();
    if (S.stopAt != null && rt.playing && rt.t >= S.stopAt) { S.stopAt = null; pause(); }
    if (rt.playing !== wasPlaying) { wasPlaying = rt.playing; renderTop(); }
    tl.tick(rt.playing);
    vp.update();
  }

  function open(sc) {
    if (S.on) close(false);
    S.scene = sc; S.actor = ''; S.track = ''; S.rec = null; S.stopAt = null; S.clean = false;
    sel.clear(); undo = []; redo = []; last = JSON.stringify(sc);
    document.exitPointerLock?.();
    dispatchEvent(new Event('blur')); // solta as teclas do jogo
    E.hide();
    cut.edit.open(sc);
    S.on = true;
    root.style.display = 'block';
    document.body.classList.add('cs-edit'); // esconde a interface do jogo (overlay.js)
    vp.start(); layout(); renderAll(); tl.fit();
    // abre olhando para a cena
    const a = sc.actors[0];
    if (a) { const x = new THREE.Vector3(a.x, terrainHeight(a.x, a.z) + 1.2, a.z); if (x.distanceTo(E.camera.position) > 14) vp.lookAt(x, 3.5); }
    if (sc.tracks.some((t) => t.type === 'camera' && t.keys.length)) vp.setCam(true);
    requestAnimationFrame(loop);
    E.api.audioFiles().then((f) => { files = f; }).catch(() => {});
    E.api.files().then((f) => { models = f.map((x) => (typeof x === 'string' ? x : x.name)).filter((n) => /\.(fbx|glb|gltf|obj)$/i.test(n)); if (S.on && S.actor && !sel.size) renderRight(); }).catch(() => {});
  }
  function close(back = true) {
    if (!S.on) return;
    commit();
    if (saveTimer) saveNow();
    S.on = false; S.rec = null;
    document.body.classList.remove('cs-edit');
    root.classList.remove('clean'); root.style.display = 'none'; help.style.display = 'none';
    vp.stop();
    cut.edit.close();
    onClose?.(back);
  }
  return { open, close, get isOpen() { return S.on; }, state: S, sel, vp, tl, pick, pickActor, pickTrack, addTrack, addKey, addActor, putActor, shot, play, pause, seek, undo: doUndo, redo: doRedo, copy, paste, duplicate, removeSel, captureCam, record, change };
}
