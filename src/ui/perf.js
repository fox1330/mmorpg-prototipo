// ---------------------------------------------------------------------------
// Tela de desempenho (F3) — para qualquer jogador, também no multiplayer.
//   • FPS, tempo do quadro, placa de vídeo, resolução de desenho
//   • rede (multiplayer): ping, fotos por segundo, tempo do servidor por passo
//   • qualidade gráfica DESTE computador (salva no navegador, vale por cima do config.json)
//     padrão: Automático (gfx-auto.js ajusta resolução e nível sozinho para ficar fluido)
//
//   const perf = createPerfPanel({ renderer, gfx, keybinds, presets, getNet })
//   perf.frame()                 ← todo quadro (mede o tempo real, sem limite)
//   perf.cpuBegin() / cpuEnd()   ← em volta do JavaScript do quadro (antes de desenhar)
//   await perf.applySaved()      ← depois que o config.json carregou (painel pronto)
// getNet(): { ping, snapsPerSec, serverMs } ou null (solo)
// ---------------------------------------------------------------------------
import { createAutoQuality } from '../gfx-auto.js';

const STORE = 'mmorpg.gfx';
const SCALES = [['50%', 0.5], ['75%', 0.75], ['100%', 1]];

const css = document.createElement('style');
css.textContent = `
  #perf { position: fixed; left: 14px; top: 64px; z-index: 8; display: none; min-width: 250px; font: 12px/1.45 system-ui, sans-serif; color: #e8edf4;
    background: rgba(10,12,16,.78); border: 1px solid rgba(255,255,255,.12); border-radius: 10px; padding: 10px 12px; }
  #perf.on { display: block; }
  #perf h3 { margin: 0 0 6px; font-size: 12px; letter-spacing: .04em; color: #9fd0ff; text-transform: uppercase; }
  #perf .row { display: flex; justify-content: space-between; gap: 14px; }
  #perf .row b { font-weight: 700; color: #fff; }
  #perf .warn { color: #ffb36b; margin: 4px 0; max-width: 260px; }
  #perf .bad { color: #ff7a6b; } #perf .ok { color: #8fe39a; }
  #perf .btns { display: flex; gap: 5px; flex-wrap: wrap; margin: 4px 0 8px; }
  #perf button { cursor: pointer; border: 1px solid rgba(255,255,255,.15); border-radius: 6px; padding: 3px 8px; font: 600 11px system-ui, sans-serif;
    background: rgba(255,255,255,.08); color: #fff; }
  #perf button.sel { background: #2f6fb8; border-color: #5aa0ff; }
  #perf .sep { height: 1px; background: rgba(255,255,255,.1); margin: 8px 0; }
`;
document.head.appendChild(css);

// nome da placa de vídeo (e se o navegador está desenhando sem placa: muito lento)
function gpuInfo(renderer) {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const software = /swiftshader|llvmpipe|software|basic render|microsoft basic/i.test(name);
    const integrated = /intel|uhd|iris|vega \d+ graphics|radeon\(tm\) graphics/i.test(name) && !/arc/i.test(name);
    return { name: String(name).replace(/^ANGLE \(|\)$/g, ''), software, integrated };
  } catch { return { name: '?', software: false, integrated: false }; }
}

// mobile: nome do preset fixo do celular (o automático vira esse preset, sem trocar sozinho)
export function createPerfPanel({ renderer, gfx, keybinds, presets, getNet = () => null, mobile = null }) {
  const el = document.createElement('div');
  el.id = 'perf';
  document.body.appendChild(el);
  const gpu = gpuInfo(renderer);
  const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } })();

  keybinds.define('ui.perf', { keys: ['F3'], label: 'Desempenho e qualidade gráfica', group: 'Interface' });
  keybinds.on('ui.perf', (e) => { e?.preventDefault?.(); toggle(); });
  function toggle(on = !el.classList.contains('on')) {
    el.classList.toggle('on', on);
    if (on) { build(); if (document.pointerLockElement) document.exitPointerLock(); }
  }

  // ---------- qualidade deste computador ----------
  const dpr = () => Math.min(devicePixelRatio || 1, 2);
  // presets em ordem do mais leve ao mais bonito (o automático desce por esta lista)
  const auto = createAutoQuality({ gfx, levels: presets });
  const isAuto = () => !saved.preset || saved.preset === 'auto';
  // o nível que o automático precisou usar vale por um dia: da próxima vez já ENTRA nele (completo, sem trocar jogando)
  auto.hooks.onLevel = (level) => { saved.auto = { level, at: Date.now() }; try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* sem espaço */ } };
  // nível inicial do automático: placa integrada/sem placa começa mais leve
  function autoStart() {
    if (mobile) { auto.stop(); gfx.applyPreset(mobile); return; }
    const cur = presets.includes(gfx.settings.preset) ? gfx.settings.preset : presets[presets.length - 1];
    const cap = gpu.software ? presets[0] : gpu.integrated ? (presets.includes('Equilibrado') ? 'Equilibrado' : presets[Math.min(1, presets.length - 1)]) : cur;
    const last = saved.auto && Date.now() - saved.auto.at < 864e5 && presets.includes(saved.auto.level) ? saved.auto.level : cur;
    auto.start([cap, cur, last].reduce((a, b) => (presets.indexOf(b) < presets.indexOf(a) ? b : a)));
  }
  function setQuality(preset, scale) {
    if (preset === 'auto') { saved.preset = 'auto'; delete saved.scale; delete saved.auto; autoStart(); }
    else {
      // escolha manual: desliga o automático (mantém o nível atual se só mudou a resolução)
      auto.stop();
      if (preset) { gfx.applyPreset(preset); saved.preset = preset; }
      else if (isAuto()) saved.preset = gfx.settings.preset;
      if (scale) saved.scale = scale;
      if (saved.scale) { gfx.settings.pixelRatio = dpr() * saved.scale; gfx.apply(); }
    }
    localStorage.setItem(STORE, JSON.stringify(saved));
    build();
  }
  // escolha salva neste navegador vence o config.json (que é de quem hospeda)
  function applySaved() {
    if (isAuto()) { autoStart(); return; }
    gfx.applyPreset(saved.preset);
    if (saved.scale) { gfx.settings.pixelRatio = dpr() * saved.scale; gfx.apply(); }
  }

  // ---------- medidas ----------
  let frames = 0, acc = 0, worst = 0, fps = 0, ms = 0, worstMs = 0, cpuAcc = 0, cpuMs = 0, t0 = 0, last = performance.now();
  function frame() {
    const now = performance.now(), dt = Math.min((now - last) / 1000, 1);
    last = now;
    auto.frame(dt);
    frames++; acc += dt; worst = Math.max(worst, dt);
    if (acc >= 0.5) {
      fps = frames / acc; ms = (acc / frames) * 1000; worstMs = worst * 1000; cpuMs = cpuAcc / frames;
      frames = 0; acc = 0; worst = 0; cpuAcc = 0;
      if (el.classList.contains('on')) update();
    }
  }
  // tempo de JavaScript do quadro (chame begin no começo e end antes de desenhar)
  const cpuBegin = () => { t0 = performance.now(); };
  const cpuEnd = () => { cpuAcc += performance.now() - t0; };

  function build() {
    const a = isAuto();
    const cur = a ? 'auto' : gfx.settings.preset;
    const sc = a ? -1 : saved.scale || +(gfx.settings.pixelRatio / dpr()).toFixed(2);
    el.innerHTML = `<h3>Desempenho</h3><div class="stats"></div><div class="sep"></div>
      <h3>Qualidade (só neste computador)</h3>
      <div class="btns">${['auto', ...presets].map((p) => `<button data-p="${p}" class="${p === cur ? 'sel' : ''}">${p === 'auto' ? 'Automático' : p}</button>`).join('')}</div>
      <div class="autoinfo" style="opacity:.75;margin:-2px 0 6px"></div>
      <div>Resolução de desenho</div>
      <div class="btns">${SCALES.map(([n, v]) => `<button data-s="${v}" class="${Math.abs(v - sc) < 0.01 ? 'sel' : ''}">${n}</button>`).join('')}</div>
      <div style="opacity:.6">F3 fecha. Fica salvo neste navegador.</div>`;
    el.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => setQuality(b.dataset.p, null); });
    el.querySelectorAll('[data-s]').forEach((b) => { b.onclick = () => setQuality(null, +b.dataset.s); });
    update();
  }
  function update() {
    const box = el.querySelector('.stats');
    if (!box) return;
    const ai = el.querySelector('.autoinfo');
    if (ai) ai.textContent = auto.state.on ? `Agora: ${auto.state.level}, resolução ${Math.round(auto.state.scale * 100)}%${auto.state.note ? ' (' + auto.state.note + ')' : ''}` : '';
    const c = renderer.domElement;
    const net = getNet();
    const cls = (v, good, bad) => (v >= good ? 'ok' : v < bad ? 'bad' : '');
    let html = `
      <div class="row"><span>FPS</span><b class="${cls(fps, 50, 30)}">${fps.toFixed(0)}</b></div>
      <div class="row"><span>Quadro (média / pior)</span><b>${ms.toFixed(1)} / ${worstMs.toFixed(0)} ms</b></div>
      <div class="row"><span>JavaScript por quadro</span><b>${cpuMs.toFixed(1)} ms</b></div>
      <div class="row"><span>Desenho</span><b>${c.width}×${c.height}</b></div>
      <div class="row"><span>Placa</span><b style="max-width:170px;text-align:right">${gpu.name}</b></div>`;
    if (gpu.software) html += `<div class="warn bad">O navegador está desenhando SEM a placa de vídeo. Ative "Usar aceleração de hardware" nas configurações do navegador e reinicie.</div>`;
    else if (gpu.integrated) html += `<div class="warn">Usando o vídeo integrado do processador. Se este PC tem placa de vídeo: no PC de mesa, ligue o monitor na placa (não na placa-mãe); no notebook, escolha "Alto desempenho" para o navegador em Configurações do Windows → Tela → Gráficos.${auto.state.on ? ' Enquanto isso, o modo Automático deixa o jogo mais leve.' : ''}</div>`;
    if (net) {
      html += `<div class="sep"></div>
        <div class="row"><span>Ping</span><b class="${net.ping < 80 ? 'ok' : net.ping > 200 ? 'bad' : ''}">${Math.round(net.ping)} ms</b></div>
        <div class="row"><span>Fotos do servidor / s</span><b class="${cls(net.snapsPerSec, 17, 10)}">${net.snapsPerSec.toFixed(0)} (de 20)</b></div>
        <div class="row"><span>Servidor por passo</span><b class="${net.serverMs < 10 ? 'ok' : net.serverMs > 25 ? 'bad' : ''}">${net.serverMs.toFixed(1)} ms (limite 33)</b></div>`;
    }
    // diagnóstico curto
    const slowGpu = ms > 20 && cpuMs < ms * 0.4;
    if (document.hidden || ms > 400) html += `<div class="warn">A aba está em segundo plano ou travou: o navegador quase não desenha. Volte para a aba do jogo para medir.</div>`;
    else if (fps && fps < 40 && !auto.state.on) html += `<div class="warn">${slowGpu ? 'O quadro está pesado no desenho (placa de vídeo): baixe a qualidade ou a resolução abaixo.' : 'O quadro está pesado no processamento (JavaScript).'}</div>`;
    box.innerHTML = html;
  }

  return { frame, cpuBegin, cpuEnd, applySaved, toggle, gpu, auto };
}
