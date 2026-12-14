import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { el, num, check, select, text, color, section, button } from './form.js';
import { Player } from '../player.js';
import { createFX } from '../powers/fx.js';
import { ELEMENTS } from '../powers/elements.js';
import {
  normalizePowerData, normalizePower, normalizeEmitter, newPower, powerId, elementId, BASE_ELEMENTS,
  POWER_KINDS, POWER_POSES, POWER_STATUS, IMPACT_SHAPES, EXPLOSION_TYPES, SHADER_PRESETS, EMIT_WHEN, EMIT_STYLES, EMIT_DIRS,
  EMITTER_DEFAULTS, ELEMENT_DEFAULTS, MAX_EMITTERS, POWER_LIMITS, SHADER_LIMITS, EMITTER_LIMITS,
} from '../powers/custom/defaults.js';
import { makeCustomPower } from '../powers/custom/power.js';
import { powerMesh, powerMaterial, GEO, GLSL_EXAMPLE, bodyLine } from '../powers/custom/shader.js';
import { applyCustomPowers } from '../powers/custom/index.js';
import { POWER_TEMPLATES, TEMPLATE_LIST } from '../powers/custom/templates.js';
import { createExplosions } from '../powers/explosion.js';

// ---------------------------------------------------------------------------
// ✨ Criador de poder: cria poderes e elementos novos sem mexer no código.
//   esquerda: elementos e poderes · meio: teste ao vivo (o poder é lançado num boneco alvo)
//   direita: atributos (dano, custo, raio...), tipo, pose, efeito de shader (predefinido ou GLSL
//   próprio) e emissores de partículas.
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
  const canvas = el('canvas', { style: 'width:100%;height:100%;display:block' });
  const wrap = el('div', { style: 'flex:1;position:relative;min-height:0' }, canvas);
  const errBox = el('div', { class: 'pw-err', style: 'position:absolute;left:10px;bottom:10px;right:10px;pointer-events:none' });
  wrap.append(el('div', { class: 'ed-sub', style: 'position:absolute;left:10px;top:8px;pointer-events:none;line-height:1.5' },
    'Arraste: girar · Rodinha: zoom · Botão direito: mover', el('br'), 'Esfera à esquerda = amostra do shader · Boneco vermelho = alvo'), errBox);
  const test = { repeat: true, dist: 14, every: 1.6 };
  const repeatChk = el('input', { type: 'checkbox', checked: true, onchange: () => { test.repeat = repeatChk.checked; } });
  const distIn = el('input', { type: 'range', min: 3, max: 40, step: 1, value: test.dist, style: 'width:140px', oninput: () => { test.dist = +distIn.value; placeTarget(); } });
  const hitLbl = el('span', { class: 'ed-sub' });
  const bar = el('div', { style: 'display:flex;align-items:center;gap:10px;padding:8px 10px;border-top:1px solid rgba(255,255,255,.08);background:#0d1218' },
    button('▶ Lançar', () => castNow(), 'pri'), el('label', { class: 'ed-sub', style: 'display:flex;gap:4px;align-items:center;opacity:.85' }, repeatChk, 'repetir'),
    el('span', { class: 'ed-sub' }, 'Distância do alvo'), distIn, el('span', { class: 'ed-sp' }), hitLbl);
  const center = el('div', { style: 'flex:1;display:flex;flex-direction:column;min-width:0' }, wrap, bar);

  // ---------- direita: propriedades ----------
  const form = el('div', { style: 'flex:1;overflow:auto;padding:10px 12px' });
  const foot = el('div', { style: 'display:flex;gap:6px;padding:8px 12px;border-top:1px solid rgba(255,255,255,.08)' });
  const right = el('div', { style: 'width:470px;flex-shrink:0;display:flex;flex-direction:column;border-left:1px solid rgba(255,255,255,.08)' }, form, foot);
  page.append(left, center, right);
  foot.append(button('💾 Salvar', () => save(), 'go'), button('Descartar mudanças', () => discard()));

  // ---------- cena de teste ----------
  let renderer = null, scene, camera, orbit, raf = 0, visible = false, fx = null;
  let pc = null, target = null, orb = null, ctx = null, explosions = null;
  const active = [];
  let castT = 0, hitFlash = 0, hits = 0;
  const tgtPos = new THREE.Vector3();
  function initScene() {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // erro no GLSL próprio: mostra embaixo da cena em vez de só no console
    renderer.debug.onShaderError = (gl, program, vs, fsh) => {
      const src = gl.getShaderSource(fsh) || '';
      const log = ((gl.getShaderInfoLog(fsh) || '') + (gl.getShaderInfoLog(vs) || '')).trim()
        // "ERROR: 0:178: ..." → "linha 3: ..." (linha do GLSL que o usuário escreveu)
        .replace(/ERROR: \d+:(\d+):/g, (m, n) => { const l = bodyLine(src, +n); return l > 0 ? `linha ${l}:` : m; });
      errBox.textContent = 'Erro no shader:\n' + log.split('\n').slice(0, 6).join('\n');
    };
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141b23);
    camera = new THREE.PerspectiveCamera(50, 1, 0.05, 800);
    scene.add(new THREE.HemisphereLight(0xdde8ff, 0x3a3026, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(6, 10, 4);
    scene.add(sun);
    scene.add(new THREE.Mesh(new THREE.CircleGeometry(60, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x243024, roughness: 1 })));
    const grid = new THREE.GridHelper(80, 80, 0x3d4b58, 0x2b3540);
    grid.position.y = 0.002;
    scene.add(grid);
    fx = createFX(scene, scene);
    explosions = createExplosions(fx, { camera, scene });
    pc = new Player([], { collider: false });
    scene.add(pc.object);
    target = new THREE.Group();
    const tMat = new THREE.MeshStandardMaterial({ color: 0xb03a30, roughness: 0.7, emissive: 0x000000 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 1, 6, 14), tMat);
    body.position.y = 0.9;
    target.add(body);
    target.userData.mat = tMat;
    scene.add(target);
    orb = powerMesh(GEO.sphere, { ...draftShader() });
    orb.position.set(3.2, 1.8, 2.5);
    orb.scale.setScalar(0.8);
    scene.add(orb);
    orbit = new OrbitControls(camera, canvas);
    orbit.enableDamping = true;
    orbit.target.set(0, 1.2, 6);
    camera.position.set(-13, 6.5, 1);
    orbit.update();
    placeTarget();
    // ctx de mentira: o poder roda igual ao do jogo, mas só desenha (o acerto acende o alvo)
    ctx = {
      fx, scene, camera, player: pc, preview: true, groundAt: () => 0, self: null,
      world: { headless: false, colliders: [], targets: () => [target.position], health: null },
      aim: () => tgtPos.clone(), aimRay: () => ({ origin: camera.position.clone(), dir: tgtPos.clone().sub(camera.position).normalize() }),
      hit: ({ center: c, radius = 1, minR = 0 }) => {
        const d = Math.max(0, Math.hypot(target.position.x - c.x, target.position.y + 0.9 - c.y, target.position.z - c.z) - 0.4);
        if (d <= radius && d >= minR) { hitFlash = 0.35; hits++; hitLbl.textContent = `acertou o alvo (${hits})`; }
        return 0;
      },
      blast() {}, shake() {}, damage: () => ({ killed: false }), net() {},
      explode: (pos, o) => explosions.explode(pos, o),
      scorch: (x, z, r) => fx.scorch?.(x, z, r * 0.8),
      groundReach: (c, r) => (c.y >= r ? 0 : Math.sqrt(Math.max(0, r * r - Math.max(0, c.y) ** 2))),
      groundFires: (c, r, n, { dir = null, coneDeg = 360, minR = 0, duration = 6 } = {}) => {
        const base = dir ? Math.atan2(dir.x, dir.z) : 0, half = THREE.MathUtils.degToRad(coneDeg / 2);
        for (let i = 0; i < n; i++) {
          const a = dir ? base + (Math.random() * 2 - 1) * half : Math.random() * Math.PI * 2, rr = minR + Math.sqrt(Math.random()) * (r - minR);
          fx.burn(new THREE.Vector3(c.x + Math.sin(a) * rr, 0, c.z + Math.cos(a) * rr), { duration: duration * (0.6 + Math.random() * 0.6), radius: 0.6 + Math.random() * 0.8, height: 1.2, offY: 0, rate: 0.9 });
        }
      },
    };
    new ResizeObserver(resize).observe(wrap);
    resize();
  }
  function placeTarget() {
    if (!target) return;
    target.position.set(0, 0, test.dist);
    tgtPos.set(0, 1, test.dist);
  }
  function resize() {
    if (!renderer) return;
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const selPower = () => (sel?.type === 'power' ? draft?.powers.find((p) => p.id === sel.id) : null);
  const allElements = () => [...BASE_ELEMENTS, ...(draft?.elements || []).map((e) => e.id)];
  const draftShader = () => selPower()?.shader || { preset: 'glow', colorA: '#ffffff', colorB: '#6aa8ff', intensity: 2, noise: 2, speed: 1, fresnel: 2, opacity: 1, additive: true, glsl: '' };
  function refreshOrb() {
    if (!orb) return;
    const sh = draftShader();
    orb.userData.sh = sh;
    errBox.textContent = '';
    orb.material = powerMaterial(sh);
  }
  function castNow() {
    const p = selPower();
    if (!p || !ctx) return;
    try {
      const def = normalizePower(p, allElements());
      const power = makeCustomPower(def);
      const inst = power.cast(ctx, power.settings);
      if (inst) active.push(inst);
    } catch (e) { say('Erro ao testar o poder: ' + e.message, 'err'); console.error(e); }
    castT = 0;
  }
  function tick(dt) {
    // personagem parado no meio, olhando para o alvo (a pose do poder vira o corpo)
    pc.velocity.set(0, 0, 0); pc.grounded = true;
    pc.animate(dt);
    pc.applyAction(dt);
    pc.position.set(0, 0, 0);
    pc.object.position.set(0, 0, 0);
    pc.object.rotation.y = pc.facing;
    for (let i = active.length - 1; i >= 0; i--) if (!active[i].update(dt)) active.splice(i, 1);
    explosions?.update(dt);
    fx.update(dt, camera, renderer);
    // repetir: lança de novo depois que o último acabou
    castT += dt;
    const p = selPower();
    if (test.repeat && p && !active.length && castT > Math.max(test.every, (p.cooldown || 0))) castNow();
    hitFlash = Math.max(0, hitFlash - dt);
    target.userData.mat.emissive.setRGB(hitFlash * 2.5, hitFlash * 1.2, hitFlash * 0.4);
    orb.rotation.y += dt * 0.4;
  }
  function loop() {
    raf = 0;
    if (!visible) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - (loop.last || now)) / 1000);
    loop.last = now;
    try { tick(dt); } catch (e) { console.error(e); }
    orbit.update();
    renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  }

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
    say('alterado (não salvo)');
  }
  async function save() {
    if (!draft) return;
    try {
      say('Salvando...');
      const saved = await api.savePowers(draft);
      draft = normalizePowerData(saved);
      dirty = false;
      if (E.powers) applyCustomPowers(E.powers, draft); // no multiplayer o servidor também manda para todos
      say(`Poderes salvos: ${draft.powers.length} poder(es), ${draft.elements.length} elemento(s) novo(s)`, 'ok');
      renderAll();
    } catch (e) { say('Não salvou: ' + e.message, 'err'); }
  }
  function discard() { sel = null; load(); }

  // teclas numéricas usadas por outra coisa (ex.: 4 = Power Up): o poder nessa tecla não sairia
  const reservedSlots = () => (E.keybinds?.keysOf('powers.powerup') || []).map((k) => /^(?:Digit|Numpad)([1-9])$/.exec(k)?.[1]).filter(Boolean).map(Number);
  function addPower() {
    const elId = sel?.type === 'element' ? sel.id : selPower()?.element || 'fire';
    const elDef = draft.elements.find((e) => e.id === elId);
    const used = new Set(draft.powers.filter((p) => p.element === elId).map((p) => p.slot));
    const p = newPower(draft.powers.map((x) => x.id), elId, elDef?.color || '#ff7a28');
    p.element = elId;
    const res = reservedSlots();
    p.slot = [4, 5, 6, 7, 8, 9, 1, 2, 3].find((n) => !used.has(n) && !res.includes(n)) || 9;
    draft.powers.push(p);
    sel = { type: 'power', id: p.id };
    changed();
    renderAll();
    castNow();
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
    if (!draft.powers.length) list.append(el('div', { class: 'ed-note', style: 'padding:0 8px' }, 'Clique em "+ Poder" para criar o primeiro.'));
    for (const [elId, ps] of groups) {
      const info = infoOf(elId);
      list.append(el('div', { class: 'pw-h', style: 'padding-top:6px;color:#b9c6d6' }, el('span', { class: 'pw-dot', style: `background:${info.color}` }), `${info.icon} ${info.name}`));
      for (const p of ps.sort((a, b) => a.slot - b.slot)) {
        list.append(el('div', { class: 'pw-item' + (sel?.type === 'power' && sel.id === p.id ? ' sel' : '') + (p.enabled ? '' : ' off'),
          onclick: () => { sel = { type: 'power', id: p.id }; renderAll(); castNow(); } },
        `${p.icon} ${p.name}`, el('span', { class: 'k' }, `tecla ${p.slot}`)));
      }
    }
  }

  // ---------- formulário ----------
  const lim = (L, k) => ({ min: L[k][0], max: L[k][1] });
  function renderForm() {
    const keep = form.scrollTop;
    form.innerHTML = '';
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
    const ch = () => changed();
    const re = () => { changed(); renderAll(); };
    const N = (obj, k, label, L, o = {}) => num(obj, k, label, { ...lim(L, k), step: o.step ?? 0.1, hint: o.hint || '', onChange: o.onChange || ch });

    // identidade
    const id = section('Poder', true);
    const elOpts = allElements().map((x) => { const i = infoOf(x); return [x, `${i.icon} ${i.name}`]; });
    const clash = () => {
      const base = (E.powers?.list || []).filter((q) => !q.custom && q.element === p.element && q.slot === p.slot);
      const mine = draft.powers.filter((q) => q !== p && q.enabled && q.element === p.element && q.slot === p.slot);
      if (reservedSlots().includes(p.slot)) return `A tecla ${p.slot} é do Power Up (segurar): escolha outra.`;
      return base.length ? `A tecla ${p.slot} já é de "${base[0].name}" neste elemento: escolha outra.` : mine.length ? `A tecla ${p.slot} também é de "${mine[0].name}".` : '';
    };
    const warn = el('div', { class: 'pw-warn' }, clash());
    const recheck = () => { warn.textContent = clash(); changed(); renderList(); };
    id.body.append(
      text(p, 'name', 'Nome', { onChange: () => { changed(); renderList(); }, maxlength: 32 }),
      text(p, 'icon', 'Ícone (emoji)', { onChange: () => { changed(); renderList(); }, maxlength: 8 }),
      select(p, 'element', 'Elemento', elOpts, { onChange: recheck }),
      num(p, 'slot', 'Tecla', { min: 1, max: 9, step: 1, hint: 'Número que lança o poder quando o elemento dele está ativo (Q troca).', onChange: recheck }),
      warn,
      check(p, 'enabled', 'Ativo no jogo', { onChange: () => { changed(); renderList(); } }),
      (() => {
        const tpl = el('select', {}, el('option', { value: '' }, '— começar de um poder do jogo —'), TEMPLATE_LIST.map(([k, l]) => el('option', { value: k }, l)));
        tpl.addEventListener('change', () => {
          const T = POWER_TEMPLATES[tpl.value];
          if (!T) return;
          if (!confirm(`Trocar tudo deste poder pelo modelo "${T.label}"? (nome e tecla ficam)`)) { tpl.value = ''; return; }
          const { label, ...rest } = T;
          const keep = { id: p.id, name: p.name, slot: p.slot, enabled: p.enabled };
          for (const k of Object.keys(p)) delete p[k];
          Object.assign(p, normalizePower({ ...clone(rest), ...keep, element: allElements().includes(rest.element) ? rest.element : keep.element }, allElements()));
          re(); castNow();
        });
        return el('div', { class: 'ed-row' }, el('label', { class: 'ed-lbl' }, 'Modelo'), el('div', { class: 'ed-ctl' }, tpl));
      })(),
      el('div', { class: 'ed-row', style: 'gap:6px' },
        button('Duplicar', () => { const c = clone(p); c.id = powerId(p.name + ' copia', draft.powers.map((x) => x.id)); c.name = (p.name + ' (cópia)').slice(0, 32); draft.powers.push(c); sel = { type: 'power', id: c.id }; re(); }),
        button('Apagar poder', () => { if (!confirm(`Apagar "${p.name}"?`)) return; draft.powers = draft.powers.filter((x) => x !== p); sel = null; re(); }, 'bad')));
    form.append(id);

    // tipo e pose
    const ty = section('Tipo e pose', true);
    ty.body.append(
      select(p, 'kind', 'Tipo', POWER_KINDS, { onChange: () => { re(); castNow(); } }),
      select(p, 'pose', 'Pose', POWER_POSES, { hint: 'De onde o poder sai: mão direita, entre as mãos, acima da cabeça ou na frente do corpo.', onChange: ch }),
      N(p, 'castTime', 'Carregar (s)', POWER_LIMITS, { hint: 'Tempo carregando antes de soltar o poder.', step: 0.05 }),
      N(p, 'recover', 'Voltar à pose (s)', POWER_LIMITS, { step: 0.05 }),
      check(p, 'hideWeapon', 'Guardar a arma', { hint: 'A arma vai para as costas durante o poder.', onChange: ch }),
      N(p, 'levitate', 'Levitar (m)', POWER_LIMITS, { step: 0.1, hint: 'Sobe enquanto carrega (como a Onda de Choque). 0 = fica no chão.' }),
      N(p, 'hover', 'No ar depois (s)', POWER_LIMITS, { step: 0.05, hint: 'Quanto tempo ainda flutua depois de soltar (com Levitar).' }),
      check(p, 'lockMove', 'Parado enquanto lança', { hint: 'Não anda durante o poder (com Levitar fica sempre parado).', onChange: ch }));
    form.append(ty);

    // atributos
    const at = section('Atributos', true);
    at.body.append(
      N(p, 'cost', 'Custo (essência)', POWER_LIMITS, { step: 1 }),
      N(p, 'cooldown', 'Recarga (s)', POWER_LIMITS, { step: 0.1 }),
      N(p, 'power', 'Dano na vida', POWER_LIMITS, { step: 1, hint: 'Dano no centro (cai até 30% na borda). Feixe: dano total, dividido pelos acertos.' }),
      N(p, 'radius', 'Raio do acerto (m)', POWER_LIMITS, { step: 0.1 }),
      N(p, 'force', 'Empurrão', POWER_LIMITS, { step: 0.5 }),
      N(p, 'damage', 'Dano nas casas', POWER_LIMITS, { step: 0.05 }),
      select(p, 'status', 'Efeito no alvo', POWER_STATUS, { onChange: ch }),
      N(p, 'burnTime', 'Duração do efeito (s)', POWER_LIMITS, { step: 0.5 }),
      N(p, 'wind', 'Onda de vento', POWER_LIMITS, { step: 0.5, hint: 'Dobra grama e árvores e levanta poeira. 0 = nada.' }),
      N(p, 'shake', 'Tremer a tela', POWER_LIMITS, { step: 0.05 }));
    form.append(at);

    // do tipo
    const kd = section(POWER_KINDS.find(([k]) => k === p.kind)[1], true);
    if (p.kind === 'projectile') kd.body.append(
      N(p, 'speed', 'Velocidade (m/s)', POWER_LIMITS, { step: 1 }), N(p, 'gravity', 'Queda (m/s²)', POWER_LIMITS, { step: 0.5 }),
      N(p, 'size', 'Tamanho do núcleo (m)', POWER_LIMITS, { step: 0.05 }), N(p, 'count', 'Quantos de uma vez', POWER_LIMITS, { step: 1 }),
      N(p, 'spread', 'Abertura do leque (°)', POWER_LIMITS, { step: 1 }), N(p, 'maxTime', 'Explode sozinho depois de (s)', POWER_LIMITS, { step: 0.1 }));
    else if (p.kind === 'nova') kd.body.append(
      N(p, 'growTime', 'Tempo da onda (s)', POWER_LIMITS, { step: 0.05, hint: 'A onda cresce até o raio do acerto neste tempo.' }), N(p, 'size', 'Núcleo carregando (m)', POWER_LIMITS, { step: 0.05 }));
    else if (p.kind === 'strike') kd.body.append(
      N(p, 'range', 'Alcance máximo (m)', POWER_LIMITS, { step: 1 }), N(p, 'delay', 'Tempo caindo (s)', POWER_LIMITS, { step: 0.05 }),
      N(p, 'height', 'Altura da coluna (m)', POWER_LIMITS, { step: 1 }), N(p, 'width', 'Largura da coluna (m)', POWER_LIMITS, { step: 0.05 }),
      check(p, 'column', 'Mostrar a coluna (shader)', { onChange: ch }),
      check(p, 'skyBolt', 'Raio caindo do céu', { hint: 'Um raio de verdade cai no ponto (como o Relâmpago).', onChange: ch }),
      N(p, 'size', 'Núcleo carregando (m)', POWER_LIMITS, { step: 0.05 }));
    else if (p.kind === 'cone') kd.body.append(
      N(p, 'range', 'Alcance (m)', POWER_LIMITS, { step: 1 }), N(p, 'angle', 'Abertura (°)', POWER_LIMITS, { step: 1, hint: '360 = em volta toda.' }),
      N(p, 'speed', 'Velocidade da rajada (m/s)', POWER_LIMITS, { step: 1 }), N(p, 'size', 'Núcleo carregando (m)', POWER_LIMITS, { step: 0.05 }));
    else if (p.kind === 'grab') kd.body.append(
      el('div', { class: 'ed-note' }, 'Pega quem estiver na linha da mira; o alvo acompanha a mira e leva "Dano na vida" por segundo. Apertar a tecla de novo (ou acabar a Duração) estoura: dano final e arremesso. Shader = esfera em volta do alvo; Rastro = partículas na esfera; Carregando = corrente da mão até ele.'),
      N(p, 'range', 'Alcance da mira (m)', POWER_LIMITS, { step: 1 }), N(p, 'grabWidth', 'Folga da mira (m)', POWER_LIMITS, { step: 0.1 }),
      N(p, 'duration', 'Tempo preso (s)', POWER_LIMITS, { step: 0.1 }), N(p, 'burst', 'Dano ao estourar', POWER_LIMITS, { step: 1 }),
      N(p, 'minDist', 'Distância mínima (m)', POWER_LIMITS, { step: 0.5 }), N(p, 'follow', 'Rapidez seguindo a mira', POWER_LIMITS, { step: 0.5 }),
      N(p, 'lift', 'Sobe ao prender (m)', POWER_LIMITS, { step: 0.1 }), N(p, 'throwForce', 'Arremesso (x)', POWER_LIMITS, { step: 0.1 }),
      N(p, 'maxThrow', 'Arremesso máximo (m/s)', POWER_LIMITS, { step: 1 }), N(p, 'grabSize', 'Tamanho da esfera (x)', POWER_LIMITS, { step: 0.05 }),
      check(p, 'bosses', 'Pode prender bosses', { onChange: ch }));
    else if (p.kind === 'vortex') kd.body.append(
      el('div', { class: 'ed-note' }, 'Segure a tecla: o funil aparece na mira e anda até ela; soltar (ou acabar a Duração) desfaz. "Dano na vida" = por segundo no centro; "Raio do acerto" = alcance da sucção. Shader = funil; Rastro = espiral em volta.'),
      N(p, 'duration', 'Tempo máximo (s)', POWER_LIMITS, { step: 0.5 }), N(p, 'growTime', 'Formar / desfazer (s)', POWER_LIMITS, { step: 0.05 }),
      N(p, 'speed', 'Velocidade (m/s)', POWER_LIMITS, { step: 0.5 }), N(p, 'turn', 'Virar (rad/s)', POWER_LIMITS, { step: 0.1 }),
      N(p, 'minDist', 'Distância mínima (m)', POWER_LIMITS, { step: 1 }), N(p, 'range', 'Distância máxima (m)', POWER_LIMITS, { step: 1 }),
      N(p, 'height', 'Altura do funil (m)', POWER_LIMITS, { step: 1 }), N(p, 'width', 'Largura do funil (m)', POWER_LIMITS, { step: 0.5 }),
      N(p, 'pull', 'Sucção', POWER_LIMITS, { step: 0.5 }), N(p, 'liftForce', 'Levantar', POWER_LIMITS, { step: 0.5 }),
      N(p, 'edgeDamage', 'Dano na borda (fração)', POWER_LIMITS, { step: 0.05 }),
      check(p, 'lockMove', 'Parado enquanto segura', { onChange: ch }),
      check(p, 'bosses', 'Levanta bosses', { onChange: ch }));
    else if (p.kind === 'beam') kd.body.append(
      N(p, 'range', 'Alcance (m)', POWER_LIMITS, { step: 1 }), N(p, 'duration', 'Duração (s)', POWER_LIMITS, { step: 0.1 }),
      N(p, 'tick', 'Acerta a cada (s)', POWER_LIMITS, { step: 0.05 }), N(p, 'width', 'Largura (m)', POWER_LIMITS, { step: 0.02 }),
      N(p, 'size', 'Brilho na mão (m)', POWER_LIMITS, { step: 0.05 }));
    form.append(kd);

    // explosão padrão do jogo
    const ex = section('💥 Explosão (padrão do jogo)', p.explosion !== 'none');
    ex.body.append(
      el('div', { class: 'ed-note' }, 'A mesma explosão dos poderes do jogo: clarão, onda de choque com vento, fumaça subindo e flare visto de longe. "Do elemento" usa a de fogo/raio/vento (neutra nos elementos novos).'),
      select(p, 'explosion', 'Explosão', EXPLOSION_TYPES, { onChange: re }));
    if (p.explosion !== 'none') ex.body.append(
      N(p, 'exScale', 'Tamanho (x raio)', POWER_LIMITS, { step: 0.05 }), N(p, 'exPower', 'Força', POWER_LIMITS, { step: 0.05 }),
      N(p, 'exFlash', 'Clarão', POWER_LIMITS, { step: 0.1 }), N(p, 'exFlashTime', 'Duração do clarão (s)', POWER_LIMITS, { step: 0.02 }),
      N(p, 'exShockSpeed', 'Velocidade da onda (m/s)', POWER_LIMITS, { step: 5 }), N(p, 'exShockReach', 'Tamanho da onda (x raio)', POWER_LIMITS, { step: 0.1 }),
      N(p, 'exForce', 'Força da onda', POWER_LIMITS, { step: 0.1, hint: 'Aumenta a esfera da onda e o vento que ela leva.' }),
      N(p, 'exWindReach', 'Alcance do vento (x)', POWER_LIMITS, { step: 0.1 }), N(p, 'exWindLinger', 'Vento demorando (x)', POWER_LIMITS, { step: 0.1 }),
      N(p, 'exLiftDust', 'Poeira levantada (x)', POWER_LIMITS, { step: 0.1 }),
      N(p, 'exSmoke', 'Fumaça (x)', POWER_LIMITS, { step: 0.1 }), N(p, 'exSmokeTime', 'Duração da fumaça (s)', POWER_LIMITS, { step: 0.5 }), N(p, 'exSmokeDrag', 'Arrasto da fumaça', POWER_LIMITS, { step: 0.1 }),
      N(p, 'exFlare', 'Flare (x)', POWER_LIMITS, { step: 0.1 }), N(p, 'exFlareDelay', 'Atraso do flare (s)', POWER_LIMITS, { step: 0.05 }),
      N(p, 'exFlareTime', 'Duração do flare (s)', POWER_LIMITS, { step: 0.05 }), N(p, 'exFlareSize', 'Tamanho do flare', POWER_LIMITS, { step: 0.01 }),
      N(p, 'exLight', 'Luz no cenário (x)', POWER_LIMITS, { step: 0.1 }), N(p, 'exLightRange', 'Alcance da luz (x raio)', POWER_LIMITS, { step: 0.5 }), N(p, 'exLightTime', 'Duração da luz (s)', POWER_LIMITS, { step: 0.05 }));
    form.append(ex);

    // onda de choque
    const sw = section('🌐 Onda de choque', p.shock);
    sw.body.append(
      check(p, 'shock', 'Onda de choque', { hint: 'Casca brilhante que se expande no impacto (na Onda em volta acompanha a onda).', onChange: re }));
    if (p.shock) sw.body.append(
      color(p, 'shockColor', 'Cor', { onChange: ch }), N(p, 'shockGlow', 'Brilho', POWER_LIMITS, { step: 0.1 }),
      N(p, 'shockSize', 'Tamanho (x raio)', POWER_LIMITS, { step: 0.05 }), N(p, 'shockTime', 'Duração (s)', POWER_LIMITS, { step: 0.05, hint: 'Na Onda em volta vale o Tempo da onda.' }),
      check(p, 'shockRing', 'Anel no chão', { onChange: ch }));
    sw.body.append(
      N(p, 'screenFlash', 'Clarão na tela', POWER_LIMITS, { step: 0.05 }),
      N(p, 'shockBolts', 'Raios saindo (qtd)', POWER_LIMITS, { step: 1 }),
      N(p, 'groundArcs', 'Arcos no chão (qtd)', POWER_LIMITS, { step: 1 }));
    form.append(sw);

    // chão e raios
    const gd = section('🔥 Chão e ⚡ raios', false);
    gd.body.append(
      N(p, 'scorch', 'Queimar a grama (x)', POWER_LIMITS, { step: 0.05, hint: 'Marca queimada onde a explosão encosta no chão. 0 = nada.' }),
      N(p, 'fires', 'Focos de fogo (qtd)', POWER_LIMITS, { step: 1 }), N(p, 'fireTime', 'Fogo dura (s)', POWER_LIMITS, { step: 0.5 }),
      N(p, 'chargeArcs', 'Arcos na mão carregando (/s)', POWER_LIMITS, { step: 1 }),
      N(p, 'chain', 'Raios pulando para alvos (qtd)', POWER_LIMITS, { step: 1, hint: 'Como a Lança de Raio: acertam (e eletrocutam) quem estiver perto do impacto.' }),
      N(p, 'chainRange', 'Distância dos pulos (m)', POWER_LIMITS, { step: 0.5 }));
    form.append(gd);

    // visual: shader
    const sh = p.shader;
    const vs = section('Efeito de shader', true);
    const shCh = () => { changed(); refreshOrb(); };
    const glsl = el('textarea', { class: 'pw-glsl', spellcheck: 'false' });
    glsl.value = sh.glsl || GLSL_EXAMPLE;
    glsl.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Tab') { e.preventDefault(); const a = glsl.selectionStart; glsl.setRangeText('  ', a, glsl.selectionEnd, 'end'); }
      if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); applyGlsl(); }
    });
    const applyGlsl = () => { sh.glsl = glsl.value; shCh(); castNow(); };
    vs.body.append(
      el('div', { class: 'ed-note' }, 'O shader pinta o núcleo, a explosão, a onda, a coluna e o feixe. Cores acima de branco brilham com o bloom do jogo (use Intensidade).'),
      select(sh, 'preset', 'Estilo', SHADER_PRESETS, { onChange: () => { re(); } }),
      color(sh, 'colorA', 'Cor A (quente/meio)', { onChange: shCh }),
      color(sh, 'colorB', 'Cor B (borda/fundo)', { onChange: shCh }),
      N(sh, 'intensity', 'Intensidade', SHADER_LIMITS, { step: 0.1, onChange: shCh }),
      N(sh, 'noise', 'Escala do ruído', SHADER_LIMITS, { step: 0.1, onChange: shCh }),
      N(sh, 'speed', 'Velocidade', SHADER_LIMITS, { step: 0.1, onChange: shCh }),
      N(sh, 'fresnel', 'Borda (fresnel)', SHADER_LIMITS, { step: 0.1, onChange: shCh }),
      N(sh, 'opacity', 'Opacidade', SHADER_LIMITS, { step: 0.05, onChange: shCh }),
      check(sh, 'additive', 'Somar luz (brilho)', { hint: 'Ligado: brilha somando a cor (energia, fogo). Desligado: cor opaca (pedra, sombra).', onChange: () => { shCh(); } }));
    if (sh.preset === 'custom') {
      vs.body.append(el('div', { class: 'ed-note' }, 'GLSL próprio: preencha col (vec3) e alpha (float). Pode usar vUv, vPos (-1..1), vN, fres (0 meio → 1 borda), t (tempo), uA, uB, uNoise, seed, noise(vec3), fbm(vec3). Ctrl+Enter aplica.'),
        glsl, el('div', { class: 'ed-row', style: 'gap:6px' }, button('Aplicar GLSL', applyGlsl, 'pri'), button('Exemplo', () => { glsl.value = GLSL_EXAMPLE; applyGlsl(); })));
    }
    vs.body.append(
      check(p, 'core', 'Mostrar núcleo', { hint: 'Esfera com o shader na mão / no projétil.', onChange: ch }),
      select(p, 'impact', 'Forma da explosão', IMPACT_SHAPES, { onChange: ch }),
      color(p, 'light', 'Cor da luz', { onChange: ch }),
      N(p, 'lightPower', 'Força da luz', POWER_LIMITS, { step: 1 }));
    form.append(vs);

    // partículas
    const ps = section(`Partículas (${p.emitters.length}/${MAX_EMITTERS})`, true);
    ps.body.append(el('div', { class: 'ed-note' }, 'Cada emissor solta partículas numa fase do poder. Cores: começo → meio → fim da vida da partícula; "Brilho" multiplica (acima de 1 brilha).'));
    p.emitters.forEach((em, i) => ps.body.append(emitterCard(p, em, i)));
    const presets = {
      'Brilho suave': { name: 'Brilho', style: 'soft', when: 'trail', rate: 100, life: 0.4, size0: 0.8, size1: 0.1, speed: 0.5, dir: 'random' },
      'Faíscas': { name: 'Faíscas', style: 'spark', when: 'impact', count: 80, life: 0.6, size0: 0.12, size1: 0.02, speed: 14, drag: 1, buoyancy: -8, color0: '#ffffff', color1: '#fff0a0', color2: '#ff6020', glow: 4 },
      'Fumaça': { name: 'Fumaça', style: 'smoke', when: 'impact', count: 25, life: 2, size0: 1, size1: 4, speed: 2, drag: 1, buoyancy: 1.2, turbulence: 1, color0: '#5a5550', color1: '#3a3836', color2: '#222222', glow: 1, alpha: 0.35 },
      'Aura subindo': { name: 'Aura', style: 'soft', when: 'aura', rate: 60, life: 0.8, size0: 0.5, size1: 0.05, speed: 2, dir: 'up', offset: 0.7 },
    };
    const add = (o) => { if (p.emitters.length >= MAX_EMITTERS) return; p.emitters.push(normalizeEmitter({ ...EMITTER_DEFAULTS, color1: p.light, ...o })); re(); castNow(); };
    const presetSel = el('select', { style: 'flex:0 0 auto' }, el('option', { value: '' }, '+ pronto...'), Object.keys(presets).map((k) => el('option', { value: k }, k)));
    presetSel.addEventListener('change', () => { if (presetSel.value) add(presets[presetSel.value]); presetSel.value = ''; });
    ps.body.append(el('div', { class: 'ed-row', style: 'gap:6px' }, button('+ Emissor', () => add({}), 'pri'), presetSel));
    form.append(ps);
  }

  function emitterCard(p, em, i) {
    const ch = () => changed();
    const re = () => { changed(); renderAll(); };
    const N = (k, label, o = {}) => num(em, k, label, { ...lim(EMITTER_LIMITS, k), step: o.step ?? 0.1, hint: o.hint || '', onChange: ch });
    const open = emitterCard.open || (emitterCard.open = new Set());
    const key = p.id + ':' + i;
    const sum = el('span', { class: 'ed-sub', style: 'margin-left:auto' }, EMIT_WHEN.find(([k]) => k === em.when)[1]);
    const card = el('details', { class: 'ed-card', open: open.has(key) },
      el('summary', { style: 'cursor:pointer;display:flex;gap:6px;align-items:center;font-weight:700' },
        el('span', { class: 'pw-dot', style: `background:${em.color1}` }), em.name + (em.on ? '' : ' (desligado)'), sum));
    card.addEventListener('toggle', () => { if (card.open) open.add(key); else open.delete(key); });
    const burst = em.when === 'impact';
    card.append(
      el('div', { class: 'ed-row', style: 'gap:6px' },
        button('Duplicar', () => { if (p.emitters.length < MAX_EMITTERS) { p.emitters.splice(i + 1, 0, clone(em)); re(); } }),
        button('↑', () => { if (i > 0) { [p.emitters[i - 1], p.emitters[i]] = [p.emitters[i], p.emitters[i - 1]]; re(); } }),
        button('Apagar', () => { p.emitters.splice(i, 1); re(); }, 'bad')),
      text(em, 'name', 'Nome', { onChange: ch, maxlength: 40 }),
      check(em, 'on', 'Ligado', { onChange: re }),
      select(em, 'when', 'Quando', EMIT_WHEN, { onChange: re }),
      select(em, 'style', 'Estilo', EMIT_STYLES, { onChange: ch }),
      burst ? N('count', 'Quantidade', { step: 1 }) : N('rate', 'Por segundo', { step: 1 }),
      N('life', 'Vida (s)', { step: 0.05 }), N('lifeVar', 'Variação da vida', { step: 0.05 }),
      N('size0', 'Tamanho no começo', { step: 0.05 }), N('size1', 'Tamanho no fim', { step: 0.05 }),
      select(em, 'dir', 'Direção', EMIT_DIRS, { onChange: ch }),
      N('speed', 'Velocidade (m/s)', { step: 0.5 }), N('spread', 'Espalhar (0-1)', { step: 0.05 }),
      N('offset', 'Raio de onde sai (m)', { step: 0.05 }),
      N('buoyancy', 'Subir (+) / cair (-)', { step: 0.5 }), N('drag', 'Freio no ar', { step: 0.1 }), N('turbulence', 'Turbulência', { step: 0.5 }),
      color(em, 'color0', 'Cor no começo', { onChange: re }), color(em, 'color1', 'Cor no meio', { onChange: re }), color(em, 'color2', 'Cor no fim', { onChange: re }),
      N('glow', 'Brilho', { step: 0.1 }), N('alpha', 'Opacidade', { step: 0.05 }),
      check(em, 'ground', 'Bate no chão', { onChange: ch }));
    return card;
  }

  return {
    page,
    onShow() {
      visible = true;
      if (!renderer) initScene();
      if (!draft && !loading) load();
      resize();
      if (!raf) { loop.last = performance.now(); raf = requestAnimationFrame(loop); }
    },
    onHide() { visible = false; },
    get dirty() { return dirty; },
    get draft() { return draft; }, get sel() { return sel; },
    select(s) { sel = s; renderAll(); },
    castNow, save, reload: load,
    get preview() { return { scene, camera, orbit, active, fx, ctx, renderer }; },
  };
}
