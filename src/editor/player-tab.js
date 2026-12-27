import * as THREE from 'three';
import { smoothGL } from '../look/smooth-gl.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { el, num, check, select, color, section, button } from './form.js';
import { Player, HIGH_JUMP } from '../player.js';
import { createWeaponHolder, WEAPONS } from '../combat/weapons.js';
import { createProceduralAnimator } from '../combat/anim/animator.js';
import { normalizePlayerDef, PLAYER_ANIM_SLOTS, moveList, flatMove, MOVE_FIELDS } from '../playerdef/defaults.js';
import { createPlayerSkin } from '../playerdef/skin.js';
import { loadCreatureAssets, forgetAssets } from '../creatures/view.js';
import { SUPPORTED } from '../models.js';
import { combatSettings } from '../combat/core.js';

// ---------------------------------------------------------------------------
// Editor do jogador: aparência (boneco com cores ou modelo importado), qual animação do modelo
// é cada estado, osso da mão (arma e poderes), velocidades e os golpes de cada arma (dano,
// alcance, ângulo, janela de acerto, avanço, animação). Pré-visualização ao vivo no meio.
// Salva em assets/creatures/player.json (servidor) e vale para todos os jogadores na hora.
// ---------------------------------------------------------------------------
const ext = (n) => String(n).split('.').pop().toLowerCase();
const mainFile = (files) => files.find((f) => SUPPORTED.includes(ext(f.name)));
const clone = (o) => JSON.parse(JSON.stringify(o));
const safeFile = (s) => String(s || '').replace(/^.*[\\/]/, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80);
const AUTO = {
  idle: /idle|stand|breath|parad/i, walk: /walk|andar|caminh/i, run: /run|sprint|corr/i, jump: /jump|pulo|pular/i, fall: /fall|cair|caind|air/i,
  fly: /fly|hover|voo|voar|float/i, dive: /dive|mergulh/i, cast: /cast|spell|magic|poder|power/i, roar: /roar|rug|shout|taunt|power.?up/i,
  attack: /attack|punch|slash|soco|ataq|golpe|strike/i, dodgeBack: /dodge|roll|esquiv|evade/i, hitLight: /hit|hurt|react|dano|impact/i,
  hitHeavy: /heavy.?hit|stagger/i, knockdown: /knock|derrub|fall.?down|lying/i, parry: /parry|block|guard|apar/i, grabHold: /grab|agarr|hold/i,
  jumpCharge: /charge|crouch|agach|squat|prepar|windup/i,
  landDive: /land.*(dive|fast|hard|heavy)|(hard|heavy|crash|slam).?land/i, landJump: /land|aterr/i,
  neckLift: /choke|strangl|neck|pesco/i, grabThrow: /throw|arrem/i, death: /death|die|dead|dying|morr/i,
};
const REACT = ['dodgeBack', 'dodgeFwd', 'dodgeLeft', 'dodgeRight', 'hitLight', 'hitHeavy', 'clash',
  'parry', 'grabReach', 'grabHold', 'neckLift', 'neckPunch', 'grabSlam', 'grabThrow', 'grabbed', 'chokeHeld', 'knockdown'];
// duração (s) da pré-visualização de cada reação (poses seguradas ficam mais tempo)
const REACT_DUR = { parry: 0.6, grabReach: 0.5, grabHold: 1.6, neckLift: 1.6, neckPunch: 0.65, grabSlam: 0.75, grabThrow: 0.75, grabbed: 1.6, chokeHeld: 1.6, knockdown: 1.8 };
const FIELD_LABELS = {
  dur: ['Duração (s)', 'Tempo total do golpe. A animação do modelo é esticada para caber.'],
  cancel: ['Emendar a partir de', 'Fração do golpe em que o próximo do combo já pode começar.'],
  dmg: ['Dano', ''], range: ['Alcance (m)', ''], arc: ['Ângulo (°)', 'Abertura do golpe na frente do personagem (360 = em volta).'],
  knock: ['Empurrão (m/s)', ''], up: ['Lançar para cima (m/s)', ''], stun: ['Atordoa (s)', 'Tempo que o alvo fica parado apanhando.'],
  hitFrom: ['Acerta de (fração)', ''], hitTo: ['Acerta até (fração)', ''],
  lunge: ['Avanço (m/s)', 'O corpo anda para a frente durante a janela abaixo.'], lungeFrom: ['Avança de (fração)', ''], lungeTo: ['Avança até (fração)', ''],
};

export function createPlayerTab(E) {
  const { api, say } = E;
  const looks = E.playerLooks;
  const page = el('div', { style: 'flex-direction:row' });

  let draft = null, dirty = false;
  let pending = { model: null, anims: [] };
  let assets = null, assetsP = null, autoMap = false, serverFiles = [];
  let openCards = new Set(), loopsOpen = false;
  const prev = { mode: 'idle', playing: true, u: 0, pause: 0 };

  // ---------- meio: pré-visualização ----------
  const canvas = el('canvas', { style: 'width:100%;height:100%;display:block' });
  const wrap = el('div', { style: 'flex:1;position:relative;min-height:0' }, canvas);
  const modeSel = el('select', { style: 'flex:0 0 auto;max-width:260px' });
  const playBtn = button('⏸', () => { prev.playing = !prev.playing; playBtn.textContent = prev.playing ? '⏸' : '▶'; });
  const slider = el('input', { type: 'range', min: 0, max: 1, step: 0.001, value: 0, style: 'width:100%' });
  const marks = el('div', { style: 'position:absolute;left:0;right:0;top:0;bottom:0;pointer-events:none' });
  const tl = el('div', { style: 'position:relative;flex:1;display:flex;align-items:center' }, marks, slider);
  const tLabel = el('span', { class: 'ed-sub', style: 'width:110px;text-align:right' });
  const bar = el('div', { style: 'display:flex;align-items:center;gap:8px;padding:8px 10px;border-top:1px solid rgba(255,255,255,.08);background:#0d1218' },
    modeSel, playBtn, tl, tLabel);
  wrap.append(el('div', { class: 'ed-sub', style: 'position:absolute;left:10px;top:8px;pointer-events:none;line-height:1.5' },
    'Arraste: girar · Rodinha: zoom · Botão direito: mover', el('br'), 'Vermelho no chão = área do golpe (forte quando está acertando)'));
  const center = el('div', { style: 'flex:1;display:flex;flex-direction:column;min-width:0' }, wrap, bar);
  slider.addEventListener('input', () => { prev.playing = false; playBtn.textContent = '▶'; prev.u = +slider.value; });
  modeSel.addEventListener('change', () => setMode(modeSel.value));

  // ---------- direita: propriedades ----------
  const form = el('div', { style: 'flex:1;overflow:auto;padding:10px 12px' });
  const foot = el('div', { style: 'display:flex;gap:6px;padding:8px 12px;border-top:1px solid rgba(255,255,255,.08)' });
  const right = el('div', { style: 'width:460px;flex-shrink:0;display:flex;flex-direction:column;border-left:1px solid rgba(255,255,255,.08)' }, form, foot);
  page.append(center, right);
  foot.append(button('💾 Salvar', () => save(), 'go'), button('Descartar mudanças', () => discard()),
    el('span', { class: 'ed-sp' }), button('Tudo padrão', () => resetAll(), 'bad'));

  // ---------- cena ----------
  let renderer = null, scene, camera, orbit, raf = 0, visible = false;
  let pc = null, holder = null, animator = null, skin = null, area = null, areaKey = '', heldDummy = null;
  const _gv = new THREE.Vector3();
  const HELD_MODES = ['react:grabHold', 'react:neckLift', 'react:neckPunch', 'react:grabSlam', 'react:grabThrow'];
  const areaMat = new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false });
  const tune = { walk: 4.5, run: 8.5, jump: 9.5 };
  let gl = null;
  function initScene() {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); gl = smoothGL(renderer);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a222c);
    // oponente de mentira (1,8 m) preso no ponto de agarrão, só nas poses de agarrão
    heldDummy = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.2, 4, 12), new THREE.MeshStandardMaterial({ color: 0xd8a060, transparent: true, opacity: 0.55 }));
    heldDummy.visible = false; scene.add(heldDummy);
    camera = new THREE.PerspectiveCamera(45, 1, 0.05, 500);
    scene.add(new THREE.HemisphereLight(0xdde8ff, 0x3a3026, 1.3));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(4, 8, 6);
    scene.add(sun);
    scene.add(new THREE.Mesh(new THREE.CircleGeometry(12, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2c3a2a, roughness: 1 })));
    const grid = new THREE.GridHelper(24, 24, 0x4a5a6a, 0x34404c);
    grid.position.y = 0.002;
    scene.add(grid);
    scene.add(new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0.02, 0), 1.6, 0x6aa8ff, 0.25, 0.16));
    orbit = new OrbitControls(camera, canvas);
    orbit.enableDamping = true;
    orbit.target.set(0, 1, 0);
    camera.position.set(3.2, 2.1, 4.4);
    orbit.update();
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
  // personagem da pré-visualização: o mesmo controlador do jogo (boneco + golpes procedurais)
  function buildChar() {
    if (pc) { skin?.dispose(); skin = null; scene.remove(pc.object); }
    pc = new Player([], { collider: false, tune });
    pc.position.set(0, 0, 0);
    scene.add(pc.object);
    holder = createWeaponHolder(pc.model, { start: 'fists' });
    animator = createProceduralAnimator(pc);
    applyColors();
    rebuildSkin();
  }
  function applyColors() {
    if (!pc || !draft) return;
    pc.model.mats.skin.color.set(draft.look.skin);
    pc.model.mats.cloth.color.set(draft.look.cloth);
    pc.model.mats.pants.color.set(draft.look.pants);
  }
  function rebuildSkin() {
    skin?.dispose(); skin = null;
    if (!pc || !draft || !draft.look.useModel || !(pending.model || draft.look.model)) return;
    skin = createPlayerSkin(pc, draft, { assets: assetsP, isDead: () => prev.mode === 'death', marker: true });
    const s = skin;
    Promise.resolve(s.ready).then(() => { if (s === skin) renderForm(true); }).catch(() => {});
  }

  // ---------- modelo ----------
  const clipNames = () => assets?.names || [];
  function loadAssets() {
    assets = null; assetsP = null;
    const model = pending.model || draft.look.model;
    if (!draft.look.useModel || !model) { rebuildSkin(); return; }
    say('Carregando modelo...');
    const p = assetsP = loadCreatureAssets({ model, animFiles: [...draft.look.animFiles, ...pending.anims], inPlace: draft.look.inPlace, base: E.assetBase });
    rebuildSkin();
    p.then((A) => {
      if (p !== assetsP) return;
      assets = A;
      say(`Modelo carregado: ${A.names.length} animaç${A.names.length === 1 ? 'ão' : 'ões'}`, 'ok');
      if (autoMap) { autoMap = false; guess(); }
      fillModes();
      renderForm(true);
    }).catch((e) => { if (p === assetsP) say('Não consegui abrir o modelo: ' + e.message, 'err'); });
  }
  function guess() {
    const names = clipNames();
    for (const [slot, rx] of Object.entries(AUTO)) if (!draft.anims[slot]) draft.anims[slot] = names.find((n) => rx.test(n)) || '';
    if (!draft.anims.idle && names[0]) draft.anims.idle = names[0];
    // ossos das mãos pelo nome (Mixamo: mixamorigRightHand)
    // prefere ossos que deformam a malha (Rigify: DEF-, Mixamo: mixamorig)
    const bones = [...(skin?.bones || [])].sort((a, b) => (/^DEF|mixamo/i.test(b) ? 1 : 0) - (/^DEF|mixamo/i.test(a) ? 1 : 0));
    const before = draft.look.handBoneR + '|' + draft.look.handBoneL + '|' + draft.look.grabBone;
    draft.look.handBoneR ||= bones.find((b) => /right.?hand$|hand.?r$|r.?hand$|mao.?d/i.test(b)) || '';
    draft.look.handBoneL ||= bones.find((b) => /left.?hand$|hand.?l$|l.?hand$|mao.?e/i.test(b)) || '';
    draft.look.grabBone ||= draft.look.handBoneL || draft.look.handBoneR; // ponto de agarrão: a mão esquerda, até você ajustar
    if (before !== draft.look.handBoneR + '|' + draft.look.handBoneL + '|' + draft.look.grabBone) rebuildSkin(); // a arma vai para o osso novo
    changed();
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
      draft.look.useModel = true;
      autoMap = true;
      changed(); loadAssets(); renderForm(true);
    });
  }
  function addAnimFiles() {
    pickFiles(SUPPORTED.map((e) => '.' + e).join(','), (files) => {
      for (const f of files) if (mainFile([f])) pending.anims.push([f]);
      changed(); loadAssets();
    });
  }

  // início e fim da animação de um estado (fração do clip que toca); chave = estado, 'skill:id' ou 'move:arma:golpe'
  function trimRow(key) {
    const d = draft; d.trims ||= {};
    const t0 = d.trims[key] || [0, 1];
    const o = { from: Math.round(t0[0] * 100), to: Math.round(t0[1] * 100) };
    const text = () => (o.from > 0 || o.to < 100 ? `✂ toca de ${o.from}% a ${o.to}%` : '✂ início e fim');
    const sum = el('span', {}, text());
    const set = () => {
      const a = Math.min(o.from, o.to - 1) / 100, b = Math.max(o.to, o.from + 1) / 100;
      if (a <= 0 && b >= 1) delete d.trims[key]; else d.trims[key] = [+a.toFixed(3), +Math.min(1, b).toFixed(3)];
      sum.textContent = text(); skin?.restart(); changed();
    };
    return el('details', { class: 'ed-trim', style: 'margin:0 0 4px 14px' },
      el('summary', { style: 'cursor:pointer;opacity:.8;font-size:11px' }, sum),
      num(o, 'from', 'Começa em (%)', { min: 0, max: 100, step: 1, hint: 'Parte do clip em que a animação começa. Vale só para este estado.', onChange: set }),
      num(o, 'to', 'Termina em (%)', { min: 0, max: 100, step: 1, hint: 'Parte do clip em que a animação termina (em laço, volta ao começo daqui).', onChange: set }));
  }

  // ---------- modos da pré-visualização ----------
  function fillModes() {
    const opts = [['idle', 'Parado'], ['walk', 'Andando'], ['run', 'Correndo'], ['jump', 'Pulando'], ['fall', 'Caindo'],
      ['fly', 'Voando parado'], ['flyFast', 'Voando rápido'], ['dive', 'Queda rápida'], ['jumpCharge', 'Segurando para pulo forte'], ['landDive', 'Aterrissagem: queda rápida'], ['landJump', 'Aterrissagem: super pulo'], ['cast', 'Usando poder'], ['roar', 'Transformando'], ['death', 'Morrendo']];
    for (const c of REACT) opts.push(['react:' + c, '↯ ' + PLAYER_ANIM_SLOTS[c]]);
    for (const p of E.powers?.list || []) opts.push(['power:' + p.id, `✨ ${p.name || p.id}`]);
    for (const m of moveList()) opts.push([`move:${m.w}:${m.id}`, `⚔ ${m.icon} ${m.weapon}: ${m.name}`]);
    for (const n of clipNames()) opts.push(['clip:' + n, '🎞 ' + n]);
    modeSel.innerHTML = '';
    for (const [v, t] of opts) modeSel.append(el('option', { value: v }, t));
    modeSel.value = prev.mode;
    if (!modeSel.value) { prev.mode = 'idle'; modeSel.value = 'idle'; }
  }
  const curMove = () => {
    if (!prev.mode.startsWith('move:')) return null;
    const [, w, id] = prev.mode.split(':');
    return { w, id, f: flatMove(w, id, draft.moves[w]?.[id]), clip: WEAPONS[w]?.moves[id]?.clip };
  };
  function setMode(v) {
    prev.mode = v; modeSel.value = v; prev.u = 0; prev.pause = 0;
    if (pc) { pc.action = null; pc.model.root.rotation.x = 0; skin?.restart(); }
    renderMarks();
    form.querySelectorAll('.ed-atk').forEach((c) => c.classList.toggle('sel', c.dataset.k === v));
  }
  function renderMarks() {
    marks.innerHTML = '';
    const mv = curMove();
    tl.style.opacity = mv ? 1 : 0.3;
    slider.disabled = !mv;
    if (!mv) return;
    const seg = (a, b, col) => marks.append(el('div', { style: `position:absolute;top:6px;bottom:6px;left:${a * 100}%;width:${Math.max(0.5, (b - a) * 100)}%;background:${col};border-radius:3px;opacity:.55` }));
    seg(mv.f.hitFrom, mv.f.hitTo, '#ff4a30');
    if (mv.f.lunge > 0) seg(mv.f.lungeFrom, mv.f.lungeTo, '#40a0ff');
    seg(mv.f.cancel, Math.min(1, mv.f.cancel + 0.008), '#ffe060');
  }
  // área do golpe no chão (setor do alcance e do ângulo)
  function drawArea(f, on) {
    const key = f ? `${f.range}|${f.arc}` : '';
    if (key !== areaKey) {
      areaKey = key;
      if (area) { scene.remove(area); area.geometry.dispose(); area = null; }
      if (f) {
        const th = THREE.MathUtils.degToRad(Math.min(360, f.arc));
        const g = new THREE.RingGeometry(0.15, f.range, 40, 1, Math.PI / 2 - th / 2, th);
        g.rotateX(-Math.PI / 2); g.scale(-1, 1, 1); // frente = +Z
        area = new THREE.Mesh(g, areaMat);
        area.position.y = 0.02;
        scene.add(area);
      }
    }
    areaMat.opacity = on ? 0.5 : 0.15;
  }

  function tick(dt) {
    if (!pc || !draft) return;
    tune.walk = draft.stats.walkSpeed; tune.run = draft.stats.runSpeed; tune.jump = draft.stats.jump;
    const m = prev.mode, live = prev.playing ? dt : 0;
    pc.velocity.set(0, 0, 0); pc.grounded = true; pc.flying = false; pc.diving = false; pc.jumpCharge = 0; pc.jumpHold = 0;
    if (skin) skin.force = '';
    const mv = curMove();
    tLabel.textContent = '';
    if (m === 'walk') pc.velocity.z = tune.walk;
    else if (m === 'run') pc.velocity.z = tune.run;
    else if (m === 'jump') { pc.grounded = false; pc.velocity.y = 6; }
    else if (m === 'fall') { pc.grounded = false; pc.velocity.y = -6; }
    else if (m === 'fly') pc.flying = true;
    else if (m === 'flyFast') { pc.flying = true; pc.velocity.z = pc.fly.speed * 1.2; }
    else if (m === 'dive') { pc.grounded = false; pc.diving = true; pc.velocity.y = -20; }
    else if (m.startsWith('clip:')) { if (skin) skin.force = m.slice(5); }
    else if (m === 'jumpCharge') {
      // a carga sobe de 0 a 100% no tempo real do jogo; segura um instante cheia e recomeça
      prev.t = (prev.t || 0) + live;
      pc.jumpHold = prev.t % (HIGH_JUMP.holdDelay + HIGH_JUMP.chargeTime + 0.7);
      pc.jumpCharge = Math.min(1, Math.max(0, (pc.jumpHold - HIGH_JUMP.holdDelay) / HIGH_JUMP.chargeTime));
      tLabel.textContent = `carga ${Math.round(pc.jumpCharge * 100)}% · ${pc.jumpHold.toFixed(2)} s`;
    }
    else if (m === 'landDive' || m === 'landJump') {
      // aterrissagem: toca, espera um pouco e toca de novo
      if (skin && !skin.landing) {
        prev.pause += live;
        if (prev.pause > 0.6 || !prev.playing) { prev.pause = 0; skin.playLand(m === 'landJump' ? 'jump' : 'dive'); }
      }
    }
    else if (m === 'cast' || m === 'roar' || m.startsWith('react:') || m.startsWith('power:') || mv) {
      // ação que se repete: toca, espera um pouco e toca de novo
      const dur = mv ? mv.f.dur : m.startsWith('react:') ? (REACT_DUR[m.slice(6)] || 0.45) : 1.2;
      if (mv) holder.set(mv.w);
      if (!pc.action) {
        prev.pause += live;
        if (prev.pause > 0.45 || !prev.playing) {
          prev.pause = 0;
          if (mv) animator.play(mv.clip, { dur });
          else if (m.startsWith('react:')) animator.play(m.slice(6), { dur });
          else if (m.startsWith('power:')) pc.playAction({ dur, power: m.slice(6), pose() {} });
          else pc.playAction({ dur, roar: m === 'roar', pose() {} });
        }
      }
      if (pc.action) {
        if (!prev.playing) pc.action.t = Math.min(prev.u, 0.999) * pc.action.dur;
        prev.u = pc.action.t / pc.action.dur;
        slider.value = prev.u;
        tLabel.textContent = `${pc.action.t.toFixed(2)} s (${Math.round(prev.u * 100)}%)`;
      }
    }
    if (pc.flying) pc.animateFlying(live); else pc.animate(live);
    const keepAct = pc.action;
    pc.applyAction(live);
    if (!prev.playing && keepAct && !pc.action) pc.action = keepAct; // pausado no fim: segura
    // morte do boneco: cai de costas (o modelo usa a animação "Morrendo")
    const fall = m === 'death' && !skin ? 1 : 0;
    pc.model.root.rotation.x += (-1.45 * fall - pc.model.root.rotation.x) * (1 - Math.exp(-6 * dt));
    pc.position.set(0, 0, 0); pc.facing = 0;
    pc.object.position.set(0, 0, 0); pc.object.rotation.y = 0;
    skin?.update(live);
    if (heldDummy) {
      const show = !!skin?.hasGrab && HELD_MODES.includes(m);
      heldDummy.visible = show;
      if (show) {
        skin.grabPoint(_gv);
        const H = 1.8, neck = combatSettings().grabNeck;
        heldDummy.position.set(_gv.x, _gv.y - (H * neck - H / 2), _gv.z);
      }
    }
    drawArea(mv ? mv.f : null, mv && pc.action && prev.u >= mv.f.hitFrom && prev.u <= mv.f.hitTo);
  }
  function loop() {
    raf = 0;
    if (!visible) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - (loop.last || now)) / 1000);
    loop.last = now;
    tick(dt);
    orbit.update();
    if (gl.ready(scene, camera)) renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  }

  // ---------- salvar ----------
  function changed() { dirty = true; E.tabs?.player?.button?.classList.toggle('dirty', true); }
  function load() {
    draft = clone(looks?.def || normalizePlayerDef(null));
    pending = { model: null, anims: [] };
    dirty = false; assets = null; assetsP = null;
    buildChar();
    loadAssets();
    fillModes();
    renderForm();
  }
  async function save() {
    if (!draft) return false; // aba nunca aberta: não há o que salvar (senão gravaria o padrão por cima)
    try {
      const up = async (files) => { for (const f of files) { say('Enviando ' + f.name + '...'); await api.upload(f, safeFile(f.name)); } return safeFile(mainFile(files).name); };
      let uploaded = false;
      if (pending.model) { draft.look.model = await up(pending.model); uploaded = true; }
      for (const fs of pending.anims) { const n = await up(fs); if (!draft.look.animFiles.includes(n)) draft.look.animFiles.push(n); uploaded = true; }
      say('Salvando...');
      const saved = await api.savePlayer(draft);
      if (uploaded) forgetAssets();
      pending = { model: null, anims: [] };
      // servidor com versão antiga do código (iniciado antes de uma atualização) descarta os campos novos
      // ao salvar: não joga as suas escolhas fora, avisa para reiniciar o servidor
      const mine = normalizePlayerDef(draft);
      if (JSON.stringify(mine) !== JSON.stringify(saved)) {
        looks?.set(mine);
        draft = clone(mine);
        buildChar(); loadAssets(); renderForm();
        say('O servidor está rodando uma versão antiga e não guardou tudo (ex.: aterrissagem, pulo forte, skills, início/fim, ponto de agarrão). Reinicie o servidor (node server.js) e salve de novo: suas escolhas continuam aqui.', 'err');
        return false;
      }
      looks?.set(saved);  // vale na hora aqui (no multiplayer o servidor também manda para todos)
      draft = clone(saved);
      dirty = false;
      buildChar(); loadAssets(); renderForm();
      say('Jogador salvo ✔', 'ok');
      return true;
    } catch (e) { say('Erro ao salvar: ' + e.message, 'err'); return false; }
  }
  function discard() { load(); say('Mudanças descartadas.', 'ok'); }
  function resetAll() {
    if (!confirm('Voltar o jogador inteiro para o padrão (boneco, golpes originais)? Só vale depois de salvar.')) return;
    const keep = draft.look;
    draft = normalizePlayerDef(null);
    draft.look.model = keep.model; draft.look.animFiles = keep.animFiles; // os arquivos continuam disponíveis
    pending = { model: null, anims: [] };
    changed(); buildChar(); loadAssets(); renderForm();
  }

  // ---------- formulário ----------
  function renderForm(keepScroll = false) {
    const top = form.scrollTop;
    form.innerHTML = '';
    if (!draft) return;
    const d = draft;
    const N = (o, k, l, opt = {}) => num(o, k, l, { ...opt, onChange: (v, kk) => { opt.onChange?.(v, kk); changed(); } });
    const C = (o, k, l, opt = {}) => check(o, k, l, { ...opt, onChange: (v, kk) => { opt.onChange?.(v, kk); changed(); } });
    const Sel = (o, k, l, opts, opt = {}) => select(o, k, l, opts, { ...opt, onChange: (v, kk) => { opt.onChange?.(v, kk); changed(); } });
    const clipOpts = (none = '— nenhuma —') => [['', none], ...clipNames().map((n) => [n, n])];
    if (!looks) form.append(el('div', { class: 'ed-note' }, 'O jogo não passou o perfil do jogador para o editor.'));

    // aparência
    const sl = section('Aparência', true);
    const modeObj = { v: d.look.useModel ? '1' : '0' };
    sl.body.append(Sel(modeObj, 'v', 'Corpo', [['0', 'Boneco (cápsulas)'], ['1', 'Modelo importado']], { onChange: (v) => {
      d.look.useModel = v === '1'; loadAssets(); renderForm(true);
    } }));
    sl.body.append(
      color(d.look, 'skin', 'Pele', { onChange: () => { applyColors(); changed(); } }),
      color(d.look, 'cloth', 'Roupa', { hint: 'No multiplayer cada jogador continua com a própria cor de roupa.', onChange: () => { applyColors(); changed(); } }),
      color(d.look, 'pants', 'Calça', { onChange: () => { applyColors(); changed(); } }));
    if (d.look.useModel) {
      const modelName = pending.model ? `${mainFile(pending.model).name} (novo: vai ao servidor ao salvar)` : d.look.model || 'nenhum';
      const srvSel = el('select', {}, el('option', { value: '' }, '— modelos no servidor —'), serverFiles.map((f) => el('option', { value: f }, f)));
      srvSel.addEventListener('change', () => { if (!srvSel.value) return; d.look.model = srvSel.value; pending.model = null; autoMap = !d.anims.idle; changed(); loadAssets(); renderForm(true); });
      sl.body.append(
        el('div', { class: 'ed-row' }, el('label', { class: 'ed-lbl' }, 'Modelo'), el('div', { class: 'ed-ctl' }, el('span', { style: 'flex:1;overflow:hidden;text-overflow:ellipsis' }, modelName))),
        el('div', { class: 'ed-row' }, el('label', { class: 'ed-lbl' }, ''), el('div', { class: 'ed-ctl' }, button('Importar modelo...', importModel, 'pri'), srvSel)));
      const al = el('div');
      d.look.animFiles.forEach((f, i) => al.append(el('div', { class: 'ed-row' }, el('span', { style: 'flex:1' }, '🎞 ' + f),
        el('button', { class: 'ed-mini', onclick: () => { d.look.animFiles.splice(i, 1); changed(); loadAssets(); renderForm(true); } }, '✕'))));
      pending.anims.forEach((fs, i) => al.append(el('div', { class: 'ed-row' }, el('span', { style: 'flex:1' }, '🎞 ' + mainFile(fs).name + ' (novo)'),
        el('button', { class: 'ed-mini', onclick: () => { pending.anims.splice(i, 1); changed(); loadAssets(); renderForm(true); } }, '✕'))));
      sl.body.append(el('div', { class: 'ed-row' }, el('label', { class: 'ed-lbl' }, 'Animações extras'), el('div', { class: 'ed-ctl' }, button('+ Arquivos de animação', addAnimFiles))), al);
      sl.body.append(el('div', { class: 'ed-note' }, clipNames().length ? `Animações no modelo: ${clipNames().length}. Escolha "🎞" na barra de baixo para ver cada uma.` : assetsP ? 'Carregando...' : 'Importe um modelo (FBX, GLB, GLTF ou OBJ). Sem modelo, fica o boneco.'));
      sl.body.append(
        N(d.look, 'height', 'Altura (m)', { min: 0.3, max: 8, step: 0.05, onChange: () => skin?.applyLook() }),
        N(d.look, 'yaw', 'Girar modelo (°)', { min: -180, max: 180, step: 1, hint: 'A seta azul no chão é a frente do jogador.', onChange: () => skin?.applyLook() }),
        N(d.look, 'offsetY', 'Subir/descer (m)', { min: -3, max: 3, step: 0.01, onChange: () => skin?.applyLook() }),
        C(d.look, 'inPlace', 'Animar no lugar', { hint: 'Tira o deslocamento das animações (quem move é o controle).', onChange: () => loadAssets() }),
        color(d.look, 'tint', 'Cor por cima', { allowEmpty: true, onChange: () => { skin?.applyLook(); changed(); } }));
      // mãos
      const bones = skin?.bones || [];
      const bOpts = [['', '— nenhum (boneco) —'], ...bones.map((b) => [b, b])];
      const sh = section('Mãos e arma', false);
      sh.body.append(el('div', { class: 'ed-note' }, 'A arma vai no osso da mão direita; poderes saem dos ossos das mãos.'),
        Sel(d.look, 'handBoneR', 'Osso mão direita', bOpts, { onChange: () => rebuildSkin() }),
        Sel(d.look, 'handBoneL', 'Osso mão esquerda', bOpts, { onChange: () => rebuildSkin() }),
        N(d.look, 'handX', 'Arma: posição X (m)', { min: -0.5, max: 0.5, step: 0.005 }),
        N(d.look, 'handY', 'Arma: posição Y (m)', { min: -0.5, max: 0.5, step: 0.005 }),
        N(d.look, 'handZ', 'Arma: posição Z (m)', { min: -0.5, max: 0.5, step: 0.005 }),
        N(d.look, 'handRX', 'Arma: giro X (°)', { min: -180, max: 180, step: 1 }),
        N(d.look, 'handRY', 'Arma: giro Y (°)', { min: -180, max: 180, step: 1 }),
        N(d.look, 'handRZ', 'Arma: giro Z (°)', { min: -180, max: 180, step: 1 }),
        el('div', { class: 'ed-row' }, button('Ver com a espada', () => { holder.set('sword'); setMode('idle'); })));
      sl.body.append(sh);
      // ponto de agarrão: onde o oponente fica preso no golpe de segurar pelo pescoço
      const sg = section('Ponto de agarrão (pescoço)', false);
      sg.body.append(el('div', { class: 'ed-note' }, 'O oponente é segurado por este ponto do rig: o pescoço dele fica exatamente aqui, em qualquer animação. A bolinha vermelha mostra o ponto; nas poses "Levantando pelo pescoço", "Socando", "Jogando no chão" e "Arremessando" aparece um oponente de teste. Vale no solo; no multiplayer o servidor ainda usa a altura fixa.'),
        Sel(d.look, 'grabBone', 'Osso que segura', bOpts, { onChange: () => rebuildSkin() }),
        N(d.look, 'grabX', 'Ajuste X (m)', { min: -0.6, max: 0.6, step: 0.005 }),
        N(d.look, 'grabY', 'Ajuste Y (m)', { min: -0.6, max: 0.6, step: 0.005 }),
        N(d.look, 'grabZ', 'Ajuste Z (m)', { min: -0.6, max: 0.6, step: 0.005 }),
        el('div', { class: 'ed-row' }, button('Ver segurando', () => setMode('react:neckLift'))));
      sl.body.append(sg);
    }
    form.append(sl);

    // movimento
    const sm = section('Movimento', false);
    sm.body.append(
      N(d.stats, 'walkSpeed', 'Andar (m/s)', { min: 0.5, max: 15, step: 0.1 }),
      N(d.stats, 'runSpeed', 'Correr (m/s)', { min: 1, max: 30, step: 0.1, hint: 'O atributo Velocidade (pontos) multiplica a corrida.' }),
      N(d.stats, 'jump', 'Força do pulo (m/s)', { min: 0, max: 30, step: 0.1 }));
    form.append(sm);

    // animações
    if (d.look.useModel) {
      const sa = section('Animações de cada estado', true, el('button', { class: 'ed-mini', onclick: (e) => { e.preventDefault(); guess(); renderForm(true); }, title: 'Escolhe pelas palavras no nome (só os vazios)' }, '✨ adivinhar'));
      sa.body.append(el('div', { class: 'ed-note' }, 'Vazio = usa o mais parecido (ou fica parado). Golpes têm a animação própria no cartão de cada golpe, abaixo.'));
      for (const [slot, label] of Object.entries(PLAYER_ANIM_SLOTS)) {
        sa.body.append(Sel(d.anims, slot, label, clipOpts(), { onChange: (v) => { if (!v) delete d.trims?.[slot]; skin?.restart(); renderForm(true); } }));
        if (d.anims[slot]) sa.body.append(trimRow(slot));
      }
      sa.body.append(
        N(d.anims, 'walkSpeed', 'Velocidade andar (x)', { min: 0.1, max: 4, step: 0.05, hint: 'Ajuste para os pés não escorregarem.' }),
        N(d.anims, 'runSpeed', 'Velocidade correr (x)', { min: 0.1, max: 4, step: 0.05 }),
        N(d.anims, 'fade', 'Transição (s)', { min: 0, max: 1, step: 0.01 }),
        C(d.anims, 'chargeFromPress', 'Pulo forte: animação desde o apertar', { hint: 'Ligado: a animação cobre do apertar até a carga cheia (inclui o atraso de ' + HIGH_JUMP.holdDelay + ' s) e o último quadro cai exatamente na carga 100%, mais lenta ou mais rápida conforme o tempo. Desligado: começa só quando a carga começa.' }),
        N(d.anims, 'landSpeed', 'Velocidade da aterrissagem (x)', { min: 0.1, max: 4, step: 0.05, hint: 'Vale para as duas animações de aterrissagem (queda rápida e super pulo).' }),
        N(d.anims, 'landCancel', 'Pode sair andando a partir de (fração)', { min: 0, max: 1, step: 0.05, hint: 'Depois dessa parte da animação, andar corta a aterrissagem. 1 = sempre toca inteira.' }));
      form.append(sa);
      // animação de cada skill (poder)
      const plist = E.powers?.list || [];
      if (plist.length) {
        d.skills ||= {};
        const ss = section('Animação de cada skill', false);
        ss.body.append(el('div', { class: 'ed-note' }, 'A animação é esticada para durar o tempo que o poder leva para sair. Sem escolha, usa "Usando poder". Use ✂ para escolher onde a animação começa e termina.'));
        for (const p of plist) {
          const o = { v: d.skills[p.id] || '' };
          ss.body.append(Sel(o, 'v', `${p.icon || ''} ${p.name || p.id}`, clipOpts('— sem animação própria —'), { onChange: (v) => {
            if (v) d.skills[p.id] = v; else { delete d.skills[p.id]; delete d.trims?.['skill:' + p.id]; }
            skin?.restart(); renderForm(true);
          } }));
          if (o.v) ss.body.append(trimRow('skill:' + p.id), el('div', { class: 'ed-row', style: 'margin-left:14px' }, button('▶ ver', () => setMode('power:' + p.id))));
        }
        form.append(ss);
      }
      if (clipNames().length) {
        const sp = section('Loop das animações', loopsOpen);
        sp.addEventListener('toggle', () => { loopsOpen = sp.open; });
        sp.body.append(el('div', { class: 'ed-note' }, 'Automático: parado, andar, correr e voar repetem; o resto toca uma vez. Golpe em loop repete durante a duração do golpe.'));
        const LO = [['', 'Automático'], ['1', '🔁 Loop'], ['0', 'Uma vez']];
        for (const n of clipNames()) {
          const o = { v: d.loops[n] === true ? '1' : d.loops[n] === false ? '0' : '' };
          sp.body.append(Sel(o, 'v', n, LO, { onChange: (v) => { if (v === '') delete d.loops[n]; else d.loops[n] = v === '1'; skin?.restart(); } }));
        }
        form.append(sp);
      }
    }

    // golpes
    const byW = {};
    for (const mv of moveList()) (byW[mv.w] ||= []).push(mv);
    for (const [w, list] of Object.entries(byW)) {
      const s = section(`Golpes: ${WEAPONS[w]?.icon || ''} ${WEAPONS[w]?.name || w}`, false);
      s.body.append(el('div', { class: 'ed-note' }, 'Só o que você mudar é salvo; o resto continua o padrão. Vale para todos os jogadores (também no multiplayer).'));
      for (const mv of list) s.body.append(moveCard(mv, clipOpts));
      form.append(s);
    }
    if (keepScroll) form.scrollTop = top;
  }

  function moveCard(mv, clipOpts) {
    const d = draft, base = flatMove(mv.w, mv.id);
    const f = flatMove(mv.w, mv.id, d.moves[mv.w]?.[mv.id]);
    const key = `move:${mv.w}:${mv.id}`;
    // guarda só o que difere do padrão
    const store = () => {
      const o = {};
      for (const k of Object.keys(MOVE_FIELDS)) if (Math.abs(f[k] - base[k]) > 1e-6) o[k] = f[k];
      if (f.anim) o.anim = f.anim;
      if (f.kind !== base.kind) o.kind = f.kind;
      if (f.armor !== base.armor) o.armor = f.armor;
      if (Object.keys(o).length) (d.moves[mv.w] ||= {})[mv.id] = o;
      else if (d.moves[mv.w]) { delete d.moves[mv.w][mv.id]; if (!Object.keys(d.moves[mv.w]).length) delete d.moves[mv.w]; }
      changed(); renderMarks();
      sum.textContent = summary();
      mark.textContent = d.moves[mv.w]?.[mv.id] ? '●' : '';
    };
    const summary = () => `${f.dmg} de dano · ${f.range} m · ${f.dur} s`;
    const N = (k) => num(f, k, FIELD_LABELS[k][0], { min: MOVE_FIELDS[k][0], max: Math.min(MOVE_FIELDS[k][1], k === 'dmg' ? 200 : 99), step: k === 'dmg' || k === 'arc' ? 1 : 0.01, hint: FIELD_LABELS[k][1], onChange: store });
    const sum = el('span', { class: 'ed-sub', style: 'margin-left:auto' }, summary());
    const mark = el('span', { style: 'color:#ffc040' }, d.moves[mv.w]?.[mv.id] ? '●' : '');
    const body = el('div');
    const card = el('details', { class: 'ed-card ed-atk' + (prev.mode === key ? ' sel' : ''), 'data-k': key, open: openCards.has(key) },
      el('summary', { style: 'cursor:pointer;display:flex;gap:6px;align-items:center;font-weight:700' }, mv.name, mark, sum), body);
    card.addEventListener('toggle', () => { if (card.open) { openCards.add(key); setMode(key); } else openCards.delete(key); });
    body.append(el('div', { class: 'ed-row', style: 'gap:6px' },
      button('▶ ver', () => setMode(key)),
      button('↺ padrão', () => { if (d.moves[mv.w]) delete d.moves[mv.w][mv.id]; changed(); renderForm(true); })));
    if (d.look.useModel && clipNames().length) {
      body.append(select(f, 'anim', 'Animação do modelo', clipOpts('— automática —'), { hint: 'Esticada para durar o tempo do golpe. Automática = "Golpe (sem animação própria)".', onChange: (v) => {
        const dur = assets?.durations[v];
        if (v && dur && d.loops[v] !== true) { f.dur = +Math.min(MOVE_FIELDS.dur[1], Math.max(MOVE_FIELDS.dur[0], dur)).toFixed(2); }
        store(); renderForm(true);
      } }));
      if (f.anim) body.append(trimRow(key));
    }
    body.append(
      N('dur'), N('cancel'),
      select(f, 'kind', 'Tipo', [['light', 'Leve'], ['heavy', 'Pesado (vence o leve no choque)']], { onChange: store }),
      check(f, 'armor', 'Não para ao apanhar', { hint: 'Golpe leve do inimigo não interrompe este golpe.', onChange: store }),
      N('dmg'), N('range'), N('arc'), N('knock'), N('up'), N('stun'), N('hitFrom'), N('hitTo'), N('lunge'), N('lungeFrom'), N('lungeTo'));
    return card;
  }

  return {
    page,
    onShow() {
      visible = true;
      if (!renderer) initScene();
      if (!draft) load();
      resize();
      api.files().then((f) => { serverFiles = f; renderForm(true); }).catch(() => {});
      if (!raf) { loop.last = performance.now(); raf = requestAnimationFrame(loop); }
    },
    onHide() { visible = false; },
    get dirty() { return dirty; },
    get draft() { return draft; }, get skin() { return skin; }, get preview() { return { scene, camera, orbit, prev, pc }; },
    save, setMode, reload: load,
  };
}
