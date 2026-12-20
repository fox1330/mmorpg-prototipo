import { el, num, check, select, text, color, section, button } from './form.js';
import {
  SHADER_PRESETS, SHADER_LIMITS, BLENDS, SIDES, LAYER_WHEN, LAYER_GEOS, LAYER_DEFAULTS, LAYER_LIMITS, MAX_LAYERS, EVENT_TRIGGERS, EVENT_AT, ACTION_TYPES, ACTION_DEFAULTS, ACTION_LIMITS,
  EVENT_DEFAULTS, EVENT_LIMITS, MAX_EVENTS, MAX_ACTIONS, EXPLOSION_TYPES, POWER_STATUS, EMIT_WHEN, EMIT_STYLES, EMIT_DIRS, EMIT_SHAPES, EMITTER_DEFAULTS, EMITTER_LIMITS, MAX_EMITTERS,
  ANIM_MODES, TINT_DEFAULTS, SWARM_SHAPES, normalizeLayer, normalizeAction, normalizeEvent, normalizeEmitter,
} from '../powers/custom/defaults.js';
import { GLSL_EXAMPLE, VERT_EXAMPLE } from '../powers/custom/shader.js';
import { GAME_SHADERS, shadersOf, shaderSource } from '../powers/shader-lib.js';
import { baseOf, baseList, gameSettings } from '../powers/custom/game.js';
import { POWER_LABELS, EXPLOSION_LABELS } from '../powers/labels.js';
import { loadCreatureAssets, forgetAssets } from '../creatures/view.js';
import { safeFile } from '../creatures/defaults.js';
import { SUPPORTED } from '../models.js';
import { SOUNDS } from '../cutscene/defaults.js';

// ---------------------------------------------------------------------------
// Partes do formulário do Criador de poder (power-tab.js monta as abas com elas):
//   shaderFields(sh, ...)  shader: predefinido, GLSL próprio ou copiado de um poder do jogo
//   gamePart(p)            poder do jogo: todas as configurações, shaders e cores
//   layersPart · emittersPart · eventsPart · animPart
// createPowerParts({ api, say, assetBase, changed, refresh, cast, powers })
//   changed()  algo mudou · refresh()  redesenha o formulário · cast()  lança de novo no teste
// ---------------------------------------------------------------------------
const clone = (o) => JSON.parse(JSON.stringify(o));
const ext = (n) => String(n).split('.').pop().toLowerCase();
const row = (label, ...kids) => el('div', { class: 'ed-row' }, el('label', { class: 'ed-lbl' }, label), el('div', { class: 'ed-ctl' }, ...kids));
const note = (t) => el('div', { class: 'ed-note' }, t);
const hexOf = (v) => '#' + v.map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0')).join('');

export function createPowerParts(X) {
  const { api, say, changed, refresh, cast } = X;
  const opened = new Set(); // cartões abertos (sobrevivem ao redesenho)
  let files = null;         // modelos no servidor
  const loadFiles = () => { if (!files && api) { files = []; api.files().then((l) => { files = l.map((f) => f.name || f).filter((f) => SUPPORTED.includes(ext(f))); refresh(); }).catch(() => { files = []; }); } };
  const N = (obj, L, k, label, step = 0.1, hint = '', on = changed) => num(obj, k, label, { min: L[k][0], max: L[k][1], step, hint, onChange: on });
  const re = () => { changed(); refresh(); };
  const reCast = () => { re(); cast(); };

  // cartão que abre e fecha
  function card(key, title, sub, dot = null) {
    const c = el('details', { class: 'ed-card', open: opened.has(key) },
      el('summary', { style: 'cursor:pointer;display:flex;gap:6px;align-items:center;font-weight:700' }, dot ? el('span', { class: 'pw-dot', style: `background:${dot}` }) : null, title, el('span', { class: 'ed-sub', style: 'margin-left:auto' }, sub)));
    c.addEventListener('toggle', (e) => { if (e.target !== c) return; if (c.open) opened.add(key); else opened.delete(key); });
    return c;
  }
  // seção dentro de um cartão (lembra se estava aberta)
  function sub(key, title, open) {
    const s = section(title, opened.has(key) || (open && !opened.has('-' + key)));
    s.addEventListener('toggle', (e) => { if (e.target !== s) return; if (s.open) { opened.add(key); opened.delete('-' + key); } else { opened.delete(key); opened.add('-' + key); } });
    return s;
  }
  // Duplicar · ↑ · ↓ · Apagar numa lista
  const tools = (list, i, max) => el('div', { class: 'ed-row', style: 'gap:6px' },
    button('Duplicar', () => { if (list.length < max) { list.splice(i + 1, 0, clone(list[i])); reCast(); } }),
    button('↑', () => { if (i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; re(); } }),
    button('↓', () => { if (i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; re(); } }),
    button('Apagar', () => { list.splice(i, 1); reCast(); }, 'bad'));
  const addSelect = (title, options, fn) => {
    const s = el('select', { style: 'flex:0 0 auto' }, el('option', { value: '' }, title), options.map(([v, t]) => el('option', { value: v }, t)));
    s.addEventListener('change', () => { const v = s.value; s.value = ''; if (v) fn(v); });
    return s;
  };

  // ---------- código ----------
  function codeBox(value, onApply, rows = 10) {
    const t = el('textarea', { class: 'pw-glsl', spellcheck: 'false', rows });
    t.value = value;
    let last = value;
    const apply = () => { if (t.value !== last) { last = t.value; onApply(t.value); } };
    t.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Tab') { e.preventDefault(); const a = t.selectionStart; t.setRangeText('  ', a, t.selectionEnd, 'end'); }
      if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); apply(); }
    });
    t.addEventListener('change', apply);
    return t;
  }
  // lista de uniforms: número, cor (3 valores) ou vetor
  function uniformRows(list, on, fixed = false) {
    const box = el('div', {});
    list.forEach((u, i) => {
      const ctl = [];
      if (Array.isArray(u.v)) {
        u.v.forEach((_, j) => { const n = el('input', { type: 'number', step: 0.05, value: u.v[j], style: 'width:58px', oninput: () => { const x = +n.value; if (Number.isFinite(x)) { u.v[j] = x; on(); } } }); ctl.push(n); });
        if (u.v.length === 3) {
          const m = Math.max(1, ...u.v);
          const c = el('input', { type: 'color', value: hexOf(u.v.map((x) => x / m)), onchange: () => { u.v = [1, 3, 5].map((a) => +((parseInt(c.value.slice(a, a + 2), 16) / 255) * m).toFixed(3)); on(); refresh(); } });
          ctl.unshift(c);
        }
      } else { const n = el('input', { type: 'number', step: 0.05, value: u.v, oninput: () => { const x = +n.value; if (Number.isFinite(x)) { u.v = x; on(); } } }); ctl.push(n); }
      if (!fixed) ctl.push(button('✕', () => { list.splice(i, 1); on(); refresh(); }));
      box.append(row(u.n, ...ctl));
    });
    if (!fixed) {
      const name = el('input', { type: 'text', placeholder: 'uNome', maxlength: 30, style: 'width:110px' });
      const add = (v) => {
        const n = name.value.trim();
        if (!/^u[A-Za-z0-9_]{1,30}$/.test(n) || list.some((x) => x.n === n)) { say('Nome do valor: começa com "u", só letras e números, sem repetir (ex.: uForca)', 'err'); return; }
        list.push({ n, v }); on(); refresh();
      };
      box.append(row('Novo valor (uniform)', name, button('+ número', () => add(1)), button('+ cor', () => add([1, 0.5, 0.2]))));
    }
    return box;
  }

  // ---------- shader (núcleo e camadas) ----------
  function shaderFields(sh, { on = changed, core = false } = {}) {
    const box = el('div', {}), ap = () => { on(); cast(); };
    const S = (k, label, step, hint) => N(sh, SHADER_LIMITS, k, label, step, hint, on);
    if (core) box.append(note('Este shader pinta o núcleo, a explosão, a onda, a coluna e o feixe. Para visuais com várias peças, use a aba Camadas.'));
    box.append(
      select(sh, 'preset', 'Estilo', SHADER_PRESETS, { onChange: () => { if (sh.preset === 'full' && !sh.vert.includes('gl_Position')) copyGame(sh, 'funil'); on(); reCast(); } }),
      row('Shader do jogo', addSelect('copiar código de...', Object.entries(GAME_SHADERS).map(([k, g]) => [k, g.label]), (k) => { copyGame(sh, k); on(); reCast(); })));
    if (sh.preset !== 'full') box.append(
      color(sh, 'colorA', 'Cor A (quente/meio)', { onChange: on }), color(sh, 'colorB', 'Cor B (borda/fundo)', { onChange: on }),
      color(sh, 'colorC', 'Cor C (terceira)', { hint: 'Usada pelo disco, pelo buraco negro, pelo vazio e no GLSL próprio (uC).', onChange: on }),
      S('intensity', 'Intensidade', 0.1), S('noise', 'Escala do ruído', 0.1), S('speed', 'Velocidade', 0.1), S('fresnel', 'Borda (fresnel)', 0.1));
    box.append(S('opacity', 'Opacidade', 0.05),
      select(sh, 'blend', 'Mistura', BLENDS, { hint: 'Soma luz: brilha. Luz que tapa: brilha e esconde o que está atrás (preto fica preto).', onChange: on }),
      select(sh, 'side', 'Lados visíveis', SIDES, { onChange: on }));
    if (sh.preset !== 'full') box.append(check(sh, 'additive', 'Somar luz (mistura automática)', { onChange: on }));
    if (sh.preset === 'custom') {
      box.append(note('Fragment: preencha col (vec3) e alpha (float). Pode usar vUv, vPos (-1..1), vN, fres, t, time, uA, uB, uC, uNoise, uFres, uGrow (crescimento 0..1), seed, noise(vec3), fbm(vec3), ro e rd (câmera e olhar no espaço do objeto: raymarching). Ctrl+Enter aplica.'),
        codeBox(sh.glsl || GLSL_EXAMPLE, (v) => { sh.glsl = v; ap(); }),
        note('Vertex (opcional): mexa em pos (vec3), com normal, t, noise, fbm.'),
        codeBox(sh.vert || '', (v) => { sh.vert = v; ap(); }, 4),
        el('div', { class: 'ed-row', style: 'gap:6px' }, button('Exemplo de fragment', () => { sh.glsl = GLSL_EXAMPLE; on(); reCast(); }), button('Exemplo de vertex', () => { sh.vert = VERT_EXAMPLE; on(); reCast(); })),
        uniformRows(sh.uniforms, ap));
    }
    if (sh.preset === 'full') {
      box.append(note('Shader inteiro, sem limite: o vertex e o fragment shader completos. Valores que mudam sozinhos, se existirem no código: uTime, uOpacity, uBottom, uTop, uCenter, uGrow, uSeed. Ctrl+Enter aplica.'),
        el('b', { class: 'ed-sub' }, 'Vertex shader'), codeBox(sh.vert, (v) => { sh.vert = v; ap(); }, 12),
        el('b', { class: 'ed-sub' }, 'Fragment shader'), codeBox(sh.glsl, (v) => { sh.glsl = v; ap(); }, 18),
        uniformRows(sh.uniforms, ap));
    }
    return box;
  }
  function copyGame(sh, key) {
    const src = shaderSource(key);
    Object.assign(sh, { preset: 'full', vert: src.vert, glsl: src.frag, uniforms: clone(src.uniforms), blend: src.additive ? 'add' : 'normal', side: src.side === 2 ? 'double' : src.side === 1 ? 'back' : 'front' });
  }

  // ---------- poder do jogo (cópia exata) ----------
  function gamePart(p) {
    const out = [];
    const base = baseOf(p.base) || baseList()[0];
    const s = section(`${base.icon || ''} ${base.name}: configurações originais`, true);
    s.body.append(note('Roda o mesmo código do poder do jogo: sem mexer em nada, é idêntico. Tudo aqui é desta cópia; o original não muda. Camadas, partículas e eventos entram por cima.'),
      row('Poder copiado', (() => {
        const sel = el('select', {}, baseList().map((b) => el('option', { value: b.id }, `${b.icon || ''} ${b.name}`)));
        sel.value = base.id;
        sel.addEventListener('change', () => { p.base = sel.value; p.game = {}; p.shaders = {}; reCast(); });
        return sel;
      })()));
    // só guarda o que for diferente do original
    const vals = {};
    for (const k of Object.keys(base.settings)) Object.defineProperty(vals, k, { enumerable: true, get: () => gameSettings(p)[k], set: (v) => { if (v === base.settings[k]) delete p.game[k]; else p.game[k] = v; } });
    const field = (k) => {
      const v = base.settings[k], L = POWER_LABELS[k] || EXPLOSION_LABELS[k] || base.labels?.[k];
      const label = (L?.[0] || k) + (k in p.game ? ' •' : '');
      if (typeof v === 'boolean') return check(vals, k, label, { onChange: changed });
      if (typeof v !== 'number') return null;
      const a = L?.[1] ?? 0, b = L?.[2] ?? Math.max(10, v * 4);
      return num(vals, k, label, { min: Math.min(a, v), max: Math.max(b, v), step: L?.[3] ?? 0.05, hint: `Original: ${v}`, onChange: changed });
    };
    const keys = Object.keys(base.settings), ex = keys.filter((k) => EXPLOSION_LABELS[k]);
    s.body.append(...keys.filter((k) => !ex.includes(k)).map(field).filter(Boolean),
      el('div', { class: 'ed-row' }, button('Voltar tudo ao original', () => { p.game = {}; reCast(); })));
    out.push(s);
    if (ex.length) { const e = sub(`${p.id}:gex`, '💥 Explosão', false); e.body.append(...ex.map(field).filter(Boolean)); out.push(e); }
    return out;
  }
  // cores e código dos shaders do poder do jogo
  function gameLook(p) {
    const out = [], base = baseOf(p.base) || baseList()[0];
    const c = section('🎨 Cores', true);
    c.body.append(check(p.tint, 'on', 'Mudar as cores', { hint: 'Vale para tudo do poder: partículas, luzes, raios, explosão e shaders.', onChange: () => { if (!p.tint.on) Object.assign(p.tint, TINT_DEFAULTS); reCast(); } }));
    if (p.tint.on) c.body.append(num(p.tint, 'hue', 'Girar a cor (°)', { min: -180, max: 180, step: 1, onChange: changed }), num(p.tint, 'sat', 'Saturação', { min: 0, max: 4, step: 0.05, onChange: changed }), num(p.tint, 'bright', 'Brilho', { min: 0, max: 5, step: 0.05, onChange: changed }),
      num(p.tint, 'paint', 'Pintar com uma cor (0-1)', { min: 0, max: 1, step: 0.05, hint: 'Para poderes brancos (vento), em que girar a cor quase não muda nada.', onChange: changed }), color(p.tint, 'color', 'Cor da pintura', { onChange: changed }));
    out.push(c);
    for (const key of shadersOf(base.id)) {
      const g = GAME_SHADERS[key], o = p.shaders[key];
      const b = sub(`${p.id}:gs${key}`, `🧩 Shader · ${g.label}${o ? ' •' : ''}`, true);
      if (!o) b.body.append(note('O código original está em uso.'), button('Editar o código deste shader', () => { const src = shaderSource(key); p.shaders[key] = { vert: src.vert, frag: src.frag, uniforms: clone(src.uniforms.filter((u) => !g.live.includes(u.n))) }; re(); }, 'pri'));
      else {
        const ap = () => { changed(); cast(); };
        b.body.append(note(`Valores que o poder controla sozinho: ${g.live.join(', ')}.`), uniformRows(o.uniforms, ap, true),
          el('b', { class: 'ed-sub' }, 'Vertex shader'), codeBox(o.vert, (v) => { o.vert = v; ap(); }, 10), el('b', { class: 'ed-sub' }, 'Fragment shader'), codeBox(o.frag, (v) => { o.frag = v; ap(); }, 18),
          button('Voltar ao shader original', () => { delete p.shaders[key]; reCast(); }, 'bad'));
      }
      out.push(b);
    }
    return out;
  }

  // ---------- arquivos: modelos e animações ----------
  function pickFiles(fn) {
    const input = el('input', { type: 'file', multiple: true, accept: SUPPORTED.map((e) => '.' + e).join(',') + ',.bin,image/*' });
    input.onchange = () => { if (input.files.length) fn([...input.files]); };
    input.click();
  }
  async function upload(list, done) {
    const main = list.find((f) => SUPPORTED.includes(ext(f.name)));
    if (!main) { say('Escolha um arquivo de modelo ou animação (' + SUPPORTED.join(', ') + ')', 'err'); return; }
    // um arquivo com o mesmo nome pode estar em uso por uma criatura ou pelo jogador
    const same = list.map((f) => safeFile(f.name)).filter((n) => files?.includes(n));
    if (same.length && !confirm(`Já existe no jogo: ${same.join(', ')}. Trocar pelo novo? (quem usa esse arquivo também muda)`)) return;
    try {
      for (const f of list) { say('Enviando ' + f.name + '...'); await api.upload(f, safeFile(f.name)); }
      forgetAssets();
      const name = safeFile(main.name);
      files = [...new Set([...(files || []), name])].sort();
      done(name);
      reCast();
      say('Importado: ' + name + ' (salve o poder para usar no jogo)', 'ok');
    } catch (e) { say('Não importou: ' + e.message, 'err'); }
  }
  // escolher um arquivo já enviado ou importar outro
  function fileRow(obj, key, label, { empty = '— nenhum —', onNew = null } = {}) {
    loadFiles();
    const r = select(obj, key, label, [['', empty], ...(files || []).map((f) => [f, f])], { onChange: () => { onNew?.(); reCast(); } });
    r.querySelector('.ed-ctl').append(button('⬆ Importar', () => pickFiles((l) => upload(l, (n) => { obj[key] = n; onNew?.(); }))));
    return r;
  }
  // animações que existem dentro de um arquivo
  function clipRow(obj, key, file, label) {
    const box = el('div', {});
    const draw = (names) => { box.replaceChildren(select(obj, key, label, [['', names.length ? '— a primeira —' : '— sem animação —'], ...names.map((n) => [n, n])], { onChange: () => { changed(); cast(); } })); };
    draw(obj[key] ? [obj[key]] : []);
    if (file) loadCreatureAssets({ model: file, base: X.assetBase || '' }).then((a) => draw(a.names)).catch((e) => box.replaceChildren(el('div', { class: 'pw-warn' }, `Não abriu "${file}": ${e.message}`)));
    return box;
  }

  // ---------- camadas ----------
  const LAYER_PRESETS = {
    'Esfera de energia': { name: 'Esfera', geo: 'sphere', shader: { preset: 'plasma', colorA: '#ffffff', colorB: '#6aa8ff' } },
    'Disco girando': { name: 'Disco', geo: 'disc', size: 2.4, rx: 12, shader: { preset: 'accretion', colorA: '#fff0c0', colorB: '#ff8020', colorC: '#a030ff', intensity: 2.5, blend: 'add', side: 'double' } },
    'Buraco negro': { name: 'Buraco negro', geo: 'sphere', size: 4, shader: { preset: 'blackhole', colorA: '#ffd060', colorB: '#ff4020', colorC: '#9a30ff', intensity: 2 } },
    'Enxame de luzes': { name: 'Luzes', geo: 'swarm', size: 3, count: 400, shader: { colorA: '#fff0b0', colorB: '#ff9040', colorC: '#b050ff', intensity: 3 } },
    'Feixe de luz': { name: 'Feixe', geo: 'column', sx: 0.12, sy: 8, sz: 0.12, shader: { preset: 'jet', colorA: '#ffffff', colorB: '#a080ff', intensity: 5 } },
    'Funil (Tornado)': { name: 'Funil', geo: 'funnel', sx: 1, sy: 2.5, sz: 1, shader: 'funil' },
    'Anel no chão': { name: 'Anel', geo: 'ring', when: 'ground', shader: { preset: 'glow', blend: 'add', side: 'double' } },
    'Onda no impacto': { name: 'Onda', geo: 'sphere', when: 'impact', life: 0.5, from: 0.1, to: 1, shader: { preset: 'shield', intensity: 2, fresnel: 2 } },
    'Modelo 3D': { name: 'Modelo', geo: 'model' },
  };
  function layersPart(p) {
    const s = section(`Camadas visuais (${p.layers.length}/${MAX_LAYERS})`, true);
    s.body.append(note('Peças do visual: formas com shader, enxames de luz e modelos 3D importados, presas ao poder, à mão, ao corpo, ao chão ou ao impacto. Tamanho 1 com "Acompanha o tamanho" = raio do poder.'));
    p.layers.forEach((l, i) => s.body.append(layerCard(p, l, i)));
    s.body.append(row('Adicionar', addSelect('+ camada...', Object.keys(LAYER_PRESETS).map((k) => [k, k]), (k) => {
      if (p.layers.length >= MAX_LAYERS) return;
      const { shader, ...o } = clone(LAYER_PRESETS[k]);
      const l = normalizeLayer({ ...LAYER_DEFAULTS, ...o, shader: typeof shader === 'object' ? { ...LAYER_DEFAULTS.shader, ...shader } : LAYER_DEFAULTS.shader });
      if (typeof shader === 'string') copyGame(l.shader, shader);
      p.layers.push(l); opened.add(`${p.id}:l${p.layers.length - 1}`);
      reCast();
    })));
    return [s];
  }
  function layerCard(p, l, i) {
    const L = (k, label, step, hint) => N(l, LAYER_LIMITS, k, label, step, hint), key = `${p.id}:l${i}`;
    const c = card(key, l.name + (l.on ? '' : ' (desligada)'), LAYER_GEOS.find(([k]) => k === l.geo)[1], l.shader.colorA);
    const timed = l.when === 'impact' || l.when === 'event';
    c.append(tools(p.layers, i, MAX_LAYERS),
      text(l, 'name', 'Nome', { onChange: changed, maxlength: 40 }), check(l, 'on', 'Ligada', { onChange: reCast }),
      select(l, 'when', 'Onde / quando', LAYER_WHEN, { onChange: reCast }), select(l, 'geo', 'Forma', LAYER_GEOS, { onChange: reCast }));
    if (l.geo === 'model') {
      c.append(fileRow(l, 'model', 'Modelo'),
        fileRow(l, 'anim', 'Arquivo de animação', { empty: '— as do próprio modelo —', onNew: () => { l.clip = ''; } }), clipRow(l, 'clip', l.anim || l.model, 'Animação'),
        L('animSpeed', 'Velocidade da animação', 0.05), check(l, 'animLoop', 'Repetir a animação', { onChange: changed }),
        check(l, 'useShader', 'Pintar com shader', { hint: 'Desligado: usa as cores e texturas do modelo.', onChange: reCast }));
      if (!l.useShader) c.append(color(l, 'tint', 'Cor por cima', { onChange: changed }), L('glow', 'Brilho próprio', 0.1));
    }
    if (l.geo === 'swarm') c.append(select(l, 'swarmShape', 'Jeito do enxame', SWARM_SHAPES, { onChange: reCast }),
      ...(l.swarmShape === 'inflow' ? [L('far', 'De onde vêm (x raio)', 0.1, 'As luzes nascem até essa distância (vezes o tamanho da camada) e caem girando até o centro.')] : []),
      L('streak', 'Comprimento do rastro (x)', 0.1), L('count', 'Quantas luzes', 10), L('dot', 'Tamanho da luz', 0.005), L('tail', 'Rastro', 1), L('inner', 'Raio de dentro (0-1)', 0.05),
      L('thick', 'Espessura (0 disco, 1 esfera)', 0.02), L('spiral', 'Cair em espiral', 0.05), L('hole', 'Centro que esconde (0-1)', 0.02, 'As luzes que passam atrás desta parte do centro ficam escondidas.'));
    const g = sub(key + 'g', 'Tamanho e posição', false);
    g.body.append(L('size', 'Tamanho', 0.05), L('sx', 'Largura (x)', 0.05), L('sy', 'Altura (y)', 0.05), L('sz', 'Fundo (z)', 0.05), check(l, 'grow', 'Acompanha o tamanho do poder', { onChange: changed }),
      L('ox', 'Mover x', 0.05), L('oy', 'Mover y', 0.05), L('oz', 'Mover z', 0.05), L('rx', 'Girar x (°)', 1), L('ry', 'Girar y (°)', 1), L('rz', 'Girar z (°)', 1),
      check(l, 'billboard', 'Sempre de frente para a câmera', { onChange: changed }), check(l, 'align', 'Aponta para onde o poder anda', { onChange: changed }));
    const m = sub(key + 'm', 'Movimento e tempo', timed);
    m.body.append(L('spinX', 'Rodar em x (°/s)', 5), L('spinY', 'Rodar em y (°/s)', 5), L('spinZ', 'Rodar em z (°/s)', 5), L('pulse', 'Pulsar (força)', 0.01), L('pulseSpeed', 'Pulsar (rapidez)', 0.5),
      L('copies', 'Cópias', 1), L('orbitR', 'Raio da órbita', 0.05), L('orbitSpeed', 'Velocidade da órbita (°/s)', 5), L('orbitTilt', 'Inclinação da órbita (°)', 1),
      ...(timed ? [L('life', 'Duração (s)', 0.05), L('from', 'Tamanho no começo (x)', 0.05), L('to', 'Tamanho no fim (x)', 0.05)] : []), L('fadeIn', 'Aparecer (s)', 0.05), L('fadeOut', 'Sumir (s)', 0.05));
    c.append(g, m);
    if (l.geo !== 'model' || l.useShader) { const sh = sub(key + 's', 'Shader da camada', true); sh.body.append(shaderFields(l.shader)); c.append(sh); }
    return c;
  }

  // ---------- partículas ----------
  const EMIT_PRESETS = {
    'Brilho suave': { name: 'Brilho', style: 'soft', when: 'trail', rate: 100, life: 0.4, size0: 0.8, size1: 0.1, speed: 0.5, dir: 'random' },
    'Faíscas': { name: 'Faíscas', style: 'spark', when: 'impact', count: 80, life: 0.6, size0: 0.12, size1: 0.02, speed: 14, drag: 1, buoyancy: -8, color0: '#ffffff', color1: '#fff0a0', color2: '#ff6020', glow: 4 },
    'Fumaça': { name: 'Fumaça', style: 'smoke', when: 'impact', count: 25, life: 2, size0: 1, size1: 4, speed: 2, drag: 1, buoyancy: 1.2, turbulence: 1, color0: '#5a5550', color1: '#3a3836', color2: '#222222', glow: 1, alpha: 0.35 },
    'Aura subindo': { name: 'Aura', style: 'soft', when: 'aura', rate: 60, life: 0.8, size0: 0.5, size1: 0.05, speed: 2, dir: 'up', offset: 0.7 },
    'Sugadas para o centro': { name: 'Sugadas', style: 'spark', when: 'trail', rate: 150, life: 0.7, size0: 0.03, size1: 0.12, speed: 5, dir: 'in', shape: 'shell', offset: 4, drag: 0, grow: true, glow: 3, ground: false },
    'Girando em volta': { name: 'Órbita', style: 'spark', when: 'trail', rate: 120, life: 0.8, size0: 0.1, size1: 0.02, speed: 6, dir: 'orbit', shape: 'ring', offset: 2, drag: 0, grow: true, glow: 3, ground: false },
  };
  function emittersPart(p) {
    const s = section(`Partículas (${p.emitters.length}/${MAX_EMITTERS})`, true);
    s.body.append(note('Cada emissor solta partículas numa fase do poder (ou só por evento). Cores: começo → meio → fim da vida; "Brilho" acima de 1 brilha.'));
    p.emitters.forEach((em, i) => s.body.append(emitterCard(p, em, i)));
    const add = (o) => { if (p.emitters.length >= MAX_EMITTERS) return; p.emitters.push(normalizeEmitter({ ...EMITTER_DEFAULTS, color1: p.light, ...o })); opened.add(`${p.id}:e${p.emitters.length - 1}`); reCast(); };
    s.body.append(el('div', { class: 'ed-row', style: 'gap:6px' }, button('+ Emissor', () => add({}), 'pri'), addSelect('+ pronto...', Object.keys(EMIT_PRESETS).map((k) => [k, k]), (k) => add(EMIT_PRESETS[k]))));
    return [s];
  }
  function emitterCard(p, em, i) {
    const M = (k, label, step, hint) => N(em, EMITTER_LIMITS, k, label, step, hint);
    const c = card(`${p.id}:e${i}`, em.name + (em.on ? '' : ' (desligado)'), EMIT_WHEN.find(([k]) => k === em.when)[1], em.color1);
    const burst = em.when === 'impact' || em.when === 'event';
    c.append(tools(p.emitters, i, MAX_EMITTERS),
      text(em, 'name', 'Nome', { onChange: changed, maxlength: 40 }), check(em, 'on', 'Ligado', { onChange: re }), select(em, 'when', 'Quando', EMIT_WHEN, { onChange: re }), select(em, 'style', 'Estilo', EMIT_STYLES, { onChange: changed }),
      burst ? M('count', 'Quantidade', 1) : M('rate', 'Por segundo', 1),
      select(em, 'shape', 'Saem de', EMIT_SHAPES, { onChange: changed }), M('offset', 'Raio de onde sai (m)', 0.05), check(em, 'grow', 'Acompanha o tamanho do poder', { hint: 'Área, tamanho e velocidade crescem junto com o poder.', onChange: changed }),
      select(em, 'dir', 'Direção', EMIT_DIRS, { onChange: changed }), M('speed', 'Velocidade (m/s)', 0.5), M('spread', 'Espalhar (0-1)', 0.05),
      M('life', 'Vida (s)', 0.05), M('lifeVar', 'Variação da vida', 0.05), M('size0', 'Tamanho no começo', 0.05), M('size1', 'Tamanho no fim', 0.05),
      M('buoyancy', 'Subir (+) / cair (-)', 0.5), M('drag', 'Freio no ar', 0.1), M('turbulence', 'Turbulência', 0.5),
      color(em, 'color0', 'Cor no começo', { onChange: changed }), color(em, 'color1', 'Cor no meio', { onChange: changed }), color(em, 'color2', 'Cor no fim', { onChange: changed }),
      M('glow', 'Brilho', 0.1), M('alpha', 'Opacidade', 0.05), check(em, 'ground', 'Bate no chão', { onChange: changed }));
    return c;
  }

  // ---------- eventos ----------
  const EVENT_PRESETS = {
    'Vazio': { name: 'Evento', trigger: 'impact', actions: [] },
    'Encostou no chão → anel, grama queimada e tremor': { name: 'Chão', trigger: 'ground', actions: [{ type: 'ring', radius: 5, time: 0.5, color: '#ffd9a0', at: 'ground' }, { type: 'scorch', radius: 4, at: 'ground' }, { type: 'shake', strength: 0.6 }] },
    'Lançou → som e tremor': { name: 'Lançou', trigger: 'cast', actions: [{ type: 'sound', src: 'synth:whoosh', at: 'hand' }, { type: 'shake', strength: 0.4, at: 'caster' }] },
    'Acertou → som e clarão': { name: 'Acertou', trigger: 'hit', actions: [{ type: 'sound', src: 'synth:hit' }, { type: 'flash', amount: 0.2, time: 0.15 }] },
    'Impacto → outro poder': { name: 'Corrente', trigger: 'impact', actions: [{ type: 'cast', ref: 'lstrike' }] },
    'A cada segundo → pulso de vento': { name: 'Pulso', trigger: 'tick', every: 1, actions: [{ type: 'wind', radius: 12, strength: -10, time: 0.6 }] },
    'Terminou → explosão': { name: 'Fim', trigger: 'end', actions: [{ type: 'explode', radius: 6 }] },
  };
  const FIELD = { radius: ['Raio (m)', 0.5], power: ['Dano', 1], force: ['Força', 0.5], up: ['Para cima', 0.5], strength: ['Força', 0.1], amount: ['Quantidade / intensidade (x)', 0.05], n: ['Quantidade', 1], time: ['Duração (s)', 0.05],
    height: ['Altura (m)', 1], slowK: ['Velocidade que sobra (0-1)', 0.05], volume: ['Volume', 0.05], pitch: ['Tom', 0.05], glow: ['Brilho', 0.1] };
  const NO_PLACE = ['flash', 'heal', 'essence', 'dash', 'end'];
  let audioFiles = null;
  function eventsPart(p) {
    if (!audioFiles && api?.audioFiles) { audioFiles = []; api.audioFiles().then((l) => { audioFiles = l; if (l.length) refresh(); }).catch(() => {}); }
    const s = section(`⚡ Eventos (${p.events.length}/${MAX_EVENTS})`, true);
    s.body.append(note('Quando acontecer uma coisa com o poder, faça outras: som, explosão, dano, vento, partículas, uma camada, outro poder... Cada evento pode ter várias ações, atraso e chance.'));
    p.events.forEach((ev, i) => s.body.append(eventCard(p, ev, i)));
    s.body.append(row('Adicionar', addSelect('+ evento...', Object.keys(EVENT_PRESETS).map((k) => [k, k]), (k) => {
      if (p.events.length >= MAX_EVENTS) return;
      const e = clone(EVENT_PRESETS[k]);
      p.events.push(normalizeEvent({ ...EVENT_DEFAULTS, ...e, actions: e.actions.map((a) => ({ ...ACTION_DEFAULTS, ...a })) }));
      opened.add(`${p.id}:v${p.events.length - 1}`);
      reCast();
    })));
    return [s];
  }
  function eventCard(p, ev, i) {
    const trig = EVENT_TRIGGERS.find(([k]) => k === ev.trigger)[1];
    const c = card(`${p.id}:v${i}`, ev.name + (ev.on ? '' : ' (desligado)'), `${trig} → ${ev.actions.length} ${ev.actions.length === 1 ? 'ação' : 'ações'}`);
    c.append(tools(p.events, i, MAX_EVENTS), text(ev, 'name', 'Nome', { onChange: changed, maxlength: 40 }), check(ev, 'on', 'Ligado', { onChange: reCast }),
      select(ev, 'trigger', 'Quando', EVENT_TRIGGERS, { onChange: reCast }));
    if (ev.trigger === 'tick') c.append(N(ev, EVENT_LIMITS, 'every', 'A cada (s)', 0.05));
    c.append(N(ev, EVENT_LIMITS, 'delay', 'Esperar antes (s)', 0.05), N(ev, EVENT_LIMITS, 'chance', 'Chance (0-1)', 0.05), check(ev, 'once', 'Só uma vez por lançamento', { onChange: changed }));
    ev.actions.forEach((a, j) => c.append(actionBox(p, ev, a, j)));
    c.append(el('div', { class: 'ed-row' }, button('+ Ação', () => { if (ev.actions.length < MAX_ACTIONS) { ev.actions.push(normalizeAction({ ...ACTION_DEFAULTS })); re(); } }, 'pri')));
    return c;
  }
  function actionBox(p, ev, a, j) {
    const fields = ACTION_TYPES[a.type][1];
    const b = el('div', { style: 'border-left:2px solid rgba(110,170,255,.5);padding:2px 0 4px 8px;margin:8px 0' });
    b.append(el('div', { class: 'ed-row', style: 'gap:6px' }, el('b', { class: 'ed-sub', style: 'flex:1' }, `Ação ${j + 1}`), button('✕', () => { ev.actions.splice(j, 1); reCast(); }, 'bad')),
      select(a, 'type', 'Faça', Object.entries(ACTION_TYPES).map(([k, [t]]) => [k, t]), { onChange: () => { a.ref = ''; reCast(); } }));
    if (!NO_PLACE.includes(a.type)) b.append(select(a, 'at', 'Onde', EVENT_AT, { onChange: changed }));
    for (const f of fields) {
      if (f === 'ref') b.append(refRow(p, a));
      else if (f === 'src') b.append(select(a, 'src', 'Som', [...Object.entries(SOUNDS).map(([k, t]) => ['synth:' + k, t]), ...(audioFiles || []).map((n) => ['file:' + n, '🎵 ' + n])], { onChange: changed }));
      else if (f === 'color') b.append(color(a, 'color', 'Cor', { onChange: changed }));
      else if (f === 'element') b.append(select(a, 'element', 'Tipo', EXPLOSION_TYPES.filter(([k]) => k !== 'none'), { onChange: changed }));
      else if (f === 'status') b.append(select(a, 'status', 'Efeito no alvo', POWER_STATUS, { onChange: changed }));
      else b.append(N(a, ACTION_LIMITS, f, FIELD[f][0], FIELD[f][1]));
    }
    if (fields.includes('radius')) b.append(check(a, 'grow', 'Raio acompanha o crescimento', { onChange: changed }));
    return b;
  }
  function refRow(p, a) {
    if (a.type === 'cast') return select(a, 'ref', 'Poder', [['', '— escolha —'], ...(X.powers?.list || []).filter((q) => q.id !== p.id).map((q) => [q.id, `${q.icon || ''} ${q.name}`])], { onChange: changed });
    if (a.type === 'emit') return select(a, 'ref', 'Emissor', [['', 'todos os "Só por evento"'], ...p.emitters.map((e) => [e.name, e.name])], { onChange: changed });
    return select(a, 'ref', 'Camada', [['', 'todas as "Só por evento"'], ...p.layers.map((l) => [l.name, l.name])], { onChange: changed });
  }

  // ---------- animação do personagem ----------
  function animPart(p) {
    const s = section('🕺 Animação do personagem', true);
    s.body.append(note('Importe a animação (FBX/GLB) que o personagem faz ao lançar. Vale para quem usa um modelo com os mesmos ossos (aba Jogador); o boneco simples continua usando a Pose.'),
      fileRow(p.anim, 'file', 'Arquivo', { empty: '— usar a Pose —', onNew: () => { p.anim.clip = ''; } }), clipRow(p.anim, 'clip', p.anim.file, 'Animação'),
      select(p.anim, 'mode', 'Tempo', ANIM_MODES, { onChange: changed }), num(p.anim, 'speed', 'Velocidade', { min: 0.05, max: 10, step: 0.05, onChange: changed }));
    return [s];
  }

  return { shaderFields, gamePart, gameLook, layersPart, emittersPart, eventsPart, animPart, opened };
}
