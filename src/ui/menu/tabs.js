// ---------------------------------------------------------------------------
// Abas do menu. Cada uma: { id, icon, label, title, build(ctx) → [peças], live?(peças) a cada meio segundo }
// ctx = { game (null na tela inicial), touch, say(texto), close(), send(código), capture(fn), sound(nome) }
// Aba nova = um item a mais na lista TABS.
// ---------------------------------------------------------------------------
import { h, slider, toggle, stepper, section, button, confirmButton } from './widgets.js';
import { icon, presetArt } from './art.js';
import { options, setOption, resetOptions } from '../../settings/options.js';
import { quality } from '../../settings/quality.js';
import { LEVEL_INFO } from '../../settings/gfx-presets.js';
import { GFX_GROUPS, GFX_OPTIONS, LOOK_OPTIONS } from '../../settings/gfx-options.js';
import { keyName, rawKeyName, keybinds } from '../../input/keybinds.js';
import { logicalOf, physicalOf, swapKey, resetKeys } from '../../input/remap.js';
import { TOUCH_DEFAULTS } from '../../input/touch.js';

const pct = (v) => Math.round(v * 100) + '%', esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const opt = (g, k, o) => ({ ...o, get: () => options[g][k], set: (v) => setOption(g, k, v) });
const small = () => innerWidth <= 1080 && (innerHeight <= 540 || innerWidth <= 640);

// ---------- Jogo ----------
const home = {
  id: 'home', icon: 'home', label: 'Jogo', title: 'Menu', gameOnly: true,
  build(ctx) {
    const G = ctx.game, me = G.me(), hero = h('div', 'hero');
    hero.innerHTML = `<div class="face"><canvas width="224" height="224"></canvas></div><div><h3>${esc(me.name || 'Você')}</h3><p>Nível ${me.level}${me.element ? ' · ' + esc(me.element) : ''}</p><div class="xp" title="Experiência"><i style="width:${Math.round(me.xp * 100)}%"></i></div></div>`;
    const src = document.querySelector('#portrait canvas'); if (src) hero.querySelector('canvas').getContext('2d').drawImage(src, 0, 0, 224, 224);
    const go = h('div', 'btns'); go.style.margin = '0 0 20px'; go.append(button('Continuar jogando', 'play', () => ctx.close(true), 'pri'));
    const tiles = h('div', 'tiles');
    const tile = (label, ic, code, run) => { const b = h('button', 'tile', `${icon(ic)}<span>${label}</span>${code && !ctx.touch ? `<kbd>${keyName(code)}</kbd>` : ''}`); b.onclick = run || (() => { ctx.close(); ctx.send(code); }); tiles.append(b); };
    for (const [id, label, ic] of [['ui.bagPowers', 'Poderes', 'powers'], ['ui.powers', 'Habilidades', 'tree'], ['ui.attrs', 'Atributos', 'attrs'], ['ui.map', 'Mapa', 'map'], ['ui.bag', 'Bolsa', 'bag'], ['ui.closet', 'Guarda-roupa', 'closet'], ['ui.guide', 'Guia de teclas', 'keys'], ['ui.perf', 'Desempenho', 'perf']]) {
      const code = keybinds.keysOf(id)[0]; if (code && !(ctx.touch && id === 'ui.guide')) tile(label, ic, code);
    }
    if (document.fullscreenEnabled) tile('Tela cheia', 'full', null, () => ctx.fullscreen());
    const end = h('div', 'btns'); end.append(confirmButton('Sair para a tela inicial', 'exit', 'Toque de novo para sair', () => G.leave()));
    return [hero, go, tiles, end];
  },
};

// ---------- Gráficos ----------
const LIMITS = [0, 30, 60, 90, 120, 144], TARGETS = [30, 45, 55];
const graphics = {
  id: 'graphics', icon: 'graphics', label: 'Gráficos', title: 'Gráficos',
  build(ctx) {
    const out = [];
    // medidor ao vivo
    if (ctx.game) {
      const live = h('div', 'live', '<div class="fps"><span>--</span><small>FPS</small></div><canvas width="360" height="68"></canvas><p></p>'), hist = [];
      out.push({ el: live, tick() {
        const s = ctx.game.stats(), g = live.querySelector('canvas').getContext('2d'), W = 360, H = 68;
        live.querySelector('.fps span').textContent = Math.round(s.fps) || '--';
        live.querySelector('p').innerHTML = `<b>${esc(quality.mode === 'auto' ? 'Automático: ' + (quality.level || '') : NAMES[quality.mode] || quality.mode)}</b>Desenhando ${s.w} × ${s.h}`;
        hist.push(s.fps); if (hist.length > 40) hist.shift();
        const top = Math.max(70, ...hist) * 1.1, x = (i) => W - (hist.length - 1 - i) * (W / 39), y = (v) => H - 3 - (v / top) * (H - 8);
        g.clearRect(0, 0, W, H); g.strokeStyle = 'rgba(255,255,255,.13)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y(60)); g.lineTo(W, y(60)); g.stroke();
        g.strokeStyle = s.fps >= 50 ? '#86c06a' : s.fps >= 30 ? '#e0b04c' : '#e0704a'; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath(); hist.forEach((v, i) => (i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v)))); g.stroke();
      } });
      out.at(-1).tick();
    } else out.push(h('p', 'note', 'O que você escolher aqui vale quando o jogo abrir.'));
    // predefinições
    const grid = h('div', 'presets'), cards = [];
    const card = (mode, name, sub, art) => { const b = h('button', 'pc', `${presetArt(art)}<span><b>${name}</b><small>${sub}</small></span>`); b.onclick = () => { ctx.sound('tick'); quality.choose(mode); }; cards.push([mode, b]); grid.append(b); };
    card('auto', 'Automático', ctx.touch ? 'Ajustado para celular' : 'O jogo ajusta sozinho', 'auto');
    quality.levels.forEach((n, i) => card(n, n, LEVEL_INFO[n], i));
    card('mine', 'Minha predefinição', 'A que você salvou', 'mine');
    const mark = () => { for (const [m, b] of cards) { b.classList.toggle('on', quality.mode === m); b.setAttribute('aria-pressed', String(quality.mode === m)); if (m === 'mine') b.style.display = quality.hasMine ? '' : 'none'; } };
    mark(); out.push({ el: grid, refresh: mark });
    const bar = h('div', 'btns'), save = button('Salvar como minha predefinição', 'save', () => { quality.saveMine(); ctx.say('Salvo em "Minha predefinição"'); });
    const tag = h('p', 'note'); tag.style.margin = '14px 0 0'; bar.append(save);
    const say = () => { const c = quality.mode === 'custom'; tag.style.display = bar.style.display = c ? '' : 'none'; tag.textContent = c ? `Personalizado, a partir de ${quality.base}. Escolha uma predefinição para voltar ao padrão dela.` : ''; };
    say(); out.push({ el: tag, refresh: say }, bar);
    // fluidez
    out.push(section('Fluidez', [
      stepper({ label: 'Limite de quadros', hint: 'Limitar poupa bateria e esquenta menos.', labels: ['Sem limite', ...LIMITS.slice(1).map((n) => n + ' FPS')], get: () => Math.max(0, LIMITS.indexOf(quality.limit)), set: (i) => quality.setExtra('limit', LIMITS[i]) }),
      toggle({ label: 'Resolução dinâmica', hint: 'Baixa a resolução sozinha quando a luta pesa e volta depois. O Automático já faz isso no computador.', get: () => quality.dynamic || (quality.mode === 'auto' && !ctx.touch), set: (v) => quality.setExtra('dynamic', v), on: () => quality.mode !== 'auto' || ctx.touch }),
      stepper({ label: 'Fluidez desejada', hint: 'Abaixo disso o ajuste automático entra em ação.', labels: TARGETS.map((n) => (n === 55 ? '60 FPS' : n + ' FPS')), get: () => Math.max(0, TARGETS.indexOf(quality.target)), set: (i) => quality.setExtra('target', TARGETS[i]), on: () => quality.dynamic || (quality.mode === 'auto' && !ctx.touch) }),
    ]));
    // ajustes finos
    GFX_GROUPS.forEach(([g, title], n) => out.push(section(title, GFX_OPTIONS.filter((o) => o.group === g).map((o) => {
      const io = { ...o, get: () => quality.value(o.id), set: (v) => quality.setValue(o.id, v), on: () => quality.enabled(o.id) };
      return o.kind === 'steps' ? stepper(io) : o.kind === 'flag' ? toggle(io) : slider(io);
    }), { fold: true, open: !small() || n === 0, note: n === 0 ? 'Os losangos mostram quanto cada opção pesa na placa de vídeo. Mudar qualquer uma cria uma versão personalizada.' : '' })));
    out.push(section('Cor da tela', [
      ...LOOK_OPTIONS.map((o) => slider({ ...o, get: () => quality.look(o.id), set: (v) => quality.setLook(o.id, v), on: o.graded ? () => quality.graded : null })),
      (() => { const b = h('div', 'btns'); b.append(button('Voltar às cores do jogo', 'reset', () => { quality.resetLook(); ctx.say('Cores originais'); })); return b; })(),
    ], { fold: true, open: !small(), note: 'Vale junto com qualquer predefinição.' }));
    return out;
  },
};
const NAMES = { mine: 'Minha predefinição', custom: 'Personalizado' };

// ---------- Áudio ----------
const audio = {
  id: 'audio', icon: 'audio', label: 'Áudio', title: 'Áudio', reset: () => resetOptions('audio'),
  build(ctx) {
    const vol = (k, label, hint, test) => slider(opt('audio', k, { label, hint, min: 0, max: 1, step: 0.05, fmt: (v) => (v ? pct(v) : 'Mudo'), done: () => ctx.sound(test, k) }));
    return [
      section('', [vol('master', 'Volume geral', 'Vale para todos os sons do jogo.', 'open')]),
      section('Canais', [vol('powers', 'Poderes', 'Explosões, raios e outros sons dos poderes.', 'impact'), vol('scenes', 'Cenas', 'Som das cenas da história.', 'whoosh'), vol('ui', 'Menus', 'Toques deste menu.', 'tick')], { note: 'Solte o controle para ouvir como ficou.' }),
      section('Segundo plano', [toggle(opt('audio', 'muteHidden', { label: 'Silenciar fora do jogo', hint: 'Sem som quando você troca de aba ou de aplicativo.' }))]),
    ];
  },
};

// ---------- Controles ----------
// teclas que os módulos leem direto (as outras vêm do registro keybinds.js)
const FIXED = [['Andar para a frente', 'KeyW'], ['Andar para trás', 'KeyS'], ['Andar para a esquerda', 'KeyA'], ['Andar para a direita', 'KeyD'], ['Correr', 'ShiftLeft'], ['Pular / subir voando', 'Space'], ['Esquivar / descer voando', 'KeyC'], ['Voar', 'KeyF'], ['Interagir e conversar', 'KeyE'], ['Trocar de elemento', 'KeyQ']];
const RESERVED = /^(Escape|F\d+|Digit\d|Numpad\d|Meta.*|ContextMenu|PrintScreen|Pause)$/;
function keyRows(ctx) {
  const wrap = h('div', 'keys'), rows = [], used = new Set();
  const add = (label, code) => {
    if (used.has(code) || RESERVED.test(code) || code.startsWith('Touch')) return; used.add(code);
    const r = h('div', 'kr', `<span>${label}</span>`), b = h('button'); r.append(b); wrap.append(r);
    const refresh = () => { b.classList.remove('wait'); b.textContent = keyName(code); b.classList.toggle('mod', physicalOf(code) !== code); b.setAttribute('aria-label', `${label}: ${keyName(code)}. Trocar tecla`); };
    b.onclick = () => {
      b.classList.add('wait'); b.textContent = 'Aperte...';
      ctx.capture((phys) => {
        if (phys && RESERVED.test(phys)) { ctx.say('Essa tecla é reservada. Escolha outra.'); phys = null; }
        const other = phys && rows.find((x) => x.code === logicalOf(phys) && x.code !== code), done = phys && swapKey(code, phys);
        for (const x of rows) x.refresh();
        if (done && other) ctx.say(`Trocadas: "${other.label}" agora fica em ${rawKeyName(done.key)}`);
      });
    };
    refresh(); rows.push({ code, label, refresh });
  };
  for (const [l, c] of FIXED) add(l, c);
  for (const [group, list] of keybinds.list()) if (group !== 'Movimento' && group !== 'Câmera') for (const a of list) if (a.id && !a.hidden && a.keys[0]) add(a.label, a.keys[0]);
  return { el: wrap, refresh: () => { for (const x of rows) if (!document.querySelector('#menu .kr .wait')) x.refresh(); } };
}
const controls = {
  id: 'controls', icon: 'controls', label: 'Controles', title: 'Controles',
  reset() { resetOptions('touch'); const { zoom, fov, shake, dashFov } = options.camera; resetOptions('camera'); for (const [k, v] of Object.entries({ zoom, fov, shake, dashFov })) setOption('camera', k, v); resetKeys(); },
  build(ctx) {
    if (ctx.touch) {
      const H = ctx.game?.touch || TOUCH_DEFAULTS, t = (k, o) => ({ ...o, get: () => options.touch[k] ?? H[k], set: (v) => setOption('touch', k, v) });
      const pad = h('div', 'pad', '<i data-w="120" data-x="-1"><b></b></i><i data-w="78" data-x="22" data-y="18">👊</i><i data-w="58" data-x="112" data-y="14">💥</i><i data-w="60" data-x="30" data-y="104">⤒</i><i data-w="52" data-x="110" data-y="84">↯</i>');
      const draw = () => { const s = options.touch.size * H.size; for (const i of pad.children) { const w = i.dataset.w * s; i.style.cssText = `width:${w}px;height:${w}px;opacity:${options.touch.opacity ?? H.opacity};font-size:${w * 0.38}px;` + (i.dataset.x < 0 ? `left:${24 * s}px;bottom:${20 * s}px` : `right:${i.dataset.x * s}px;bottom:${i.dataset.y * s}px`); if (i.dataset.x < 0) i.firstChild.style.cssText = 'width:46%;height:46%;border-radius:50%;background:rgba(255,255,255,.55)'; } };
      draw();
      return [
        section('Botões na tela', [{ el: pad, refresh: draw },
          slider(t('size', { label: 'Tamanho dos botões', min: 0.7, max: 1.4, step: 0.05, fmt: pct })), slider(t('opacity', { label: 'Visibilidade dos botões', min: 0.2, max: 1, step: 0.05, fmt: pct })),
          toggle(t('vibrate', { label: 'Vibrar ao tocar', hint: 'Nos aparelhos que permitem.' }))]),
        section('Movimento e câmera', [
          slider(t('camSpeed', { label: 'Velocidade da câmera', hint: 'Ao arrastar o dedo na tela.', min: 0.3, max: 2.5, step: 0.1, fmt: pct })), toggle(t('invertY', { label: 'Inverter câmera na vertical' })),
          slider(t('runAt', { label: 'Correr a partir de', hint: 'Quanto empurrar o direcional para correr.', min: 0.5, max: 1, step: 0.05, fmt: pct }))]),
      ];
    }
    const out = [section('Mouse', [
      slider(opt('camera', 'sensX', { label: 'Sensibilidade horizontal', min: 0.2, max: 3, step: 0.05, fmt: pct })), slider(opt('camera', 'sensY', { label: 'Sensibilidade vertical', min: 0.2, max: 3, step: 0.05, fmt: pct })),
      toggle(opt('camera', 'invertX', { label: 'Inverter na horizontal' })), toggle(opt('camera', 'invertY', { label: 'Inverter na vertical' }))])];
    out.push(section('Teclas', [keyRows(ctx)], { note: `Clique numa tecla e aperte a nova (Esc cancela). Se a nova já tiver uma função, as duas trocam de lugar.${ctx.game ? '' : ' As teclas de combate e das telas aparecem aqui dentro do jogo.'}` }));
    return out;
  },
};

// ---------- Câmera ----------
const camera = {
  id: 'camera', icon: 'camera', label: 'Câmera', title: 'Câmera',
  reset() { for (const [k, v] of [['zoom', 1], ['fov', null], ['shake', 1], ['dashFov', true]]) setOption('camera', k, v); },
  build(ctx) {
    return [section('', [
      slider({ label: 'Campo de visão', hint: 'Maior mostra mais dos lados; menor aproxima.', min: 45, max: 100, step: 1, fmt: (v) => Math.round(v) + '°', get: () => options.camera.fov ?? ctx.game?.fov() ?? 60, set: (v) => setOption('camera', 'fov', v) }),
      ...(ctx.touch ? [] : [slider(opt('camera', 'zoom', { label: 'Velocidade do zoom', hint: 'Na rodinha do mouse.', min: 0.3, max: 3, step: 0.1, fmt: pct }))]),
    ]), section('Conforto', [
      slider(opt('camera', 'shake', { label: 'Tremor da tela', hint: 'Explosões, golpes fortes e vento.', min: 0, max: 1.5, step: 0.1, fmt: (v) => (v ? pct(v) : 'Desligado') })),
      toggle(opt('camera', 'dashFov', { label: 'Abrir a visão no impulso', hint: 'A imagem se alarga no dash aéreo.' })),
    ], { note: 'Se os movimentos da câmera dão enjoo, comece diminuindo estes dois.' })];
  },
};

// ---------- Interface ----------
const ui = (k, label, hint) => toggle(opt('ui', k, { label, hint }));
const iface = {
  id: 'interface', icon: 'interface', label: 'Interface', title: 'Interface', reset: () => resetOptions('ui'),
  build(ctx) {
    return [
      section('Na tela', [
        slider(opt('ui', 'scale', { label: 'Tamanho da interface', hint: 'Vida, minimapa, poderes e tarefas.', min: 0.7, max: 1.4, step: 0.05, fmt: pct })),
        ui('minimap', 'Minimapa'), slider(opt('ui', 'mapZoom', { label: 'Aproximação do minimapa', min: 0.5, max: 2, step: 0.1, fmt: pct, on: () => options.ui.minimap })),
        ui('quests', 'Lista de tarefas'), ...(ctx.touch ? [] : [ui('hints', 'Lista de teclas')]), ui('crosshair', 'Mira'), ui('fps', 'Contador de FPS', 'No topo da tela; online, mostra também a conexão.')]),
      section('Combate', [ui('damage', 'Números de dano'), ui('bars', 'Vida dos inimigos', 'Barras em cima da cabeça.'), ui('hurt', 'Tela vermelha ao levar dano')]),
      section('Menu', [...(ctx.touch ? [] : [ui('escMenu', 'Esc abre o menu', `Desligado, o menu abre só na tecla ${keyName('KeyO')}.`)]), ui('pause', 'Pausar ao abrir o menu', 'Só jogando sozinho.')]),
    ];
  },
};

export const TABS = [home, graphics, audio, controls, camera, iface];
