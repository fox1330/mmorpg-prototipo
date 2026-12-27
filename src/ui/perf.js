// ---------------------------------------------------------------------------
// Tela de desempenho (F3) — para qualquer jogador, também no multiplayer.
//   • FPS, tempo do quadro, placa de vídeo, resolução de desenho
//   • as maiores travadas do último minuto e a causa provável de cada uma (ui/gl-watch.js)
//   • rede (multiplayer): ping, fotos por segundo, tempo do servidor por passo
//   • a qualidade gráfica fica no menu (settings/quality.js); daqui um botão leva para lá
//
//   const perf = createPerfPanel({ renderer, gfx, targets, keybinds, getNet, mobile, watch, openGraphics })
//   perf.stats                   { fps, ms, worstMs, cpuMs } da último meio segundo (menu e contador de FPS)
//   perf.frame()                 ← todo quadro (mede o tempo real, sem limite)
//   perf.cpuBegin() / cpuEnd()   ← em volta do JavaScript do quadro (antes de desenhar)
//   await perf.applySaved()      ← depois que o config.json carregou (painel pronto)
// getNet(): { ping, snapsPerSec, serverMs } ou null (solo)
// ---------------------------------------------------------------------------
import { quality } from '../settings/quality.js';
import { options } from '../settings/options.js';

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
  #fpschip { position: fixed; left: 50%; top: 4px; transform: translateX(-50%); z-index: 9; display: none; pointer-events: none; padding: 2px 9px; border-radius: 3px; background: rgba(13,15,20,.72); color: #f3dc9a;
    font: 700 12px/1.4 'Segoe UI', system-ui, sans-serif; font-variant-numeric: tabular-nums; }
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
export function createPerfPanel({ renderer, gfx, targets, keybinds, getNet = () => null, mobile = null, watch = null, openGraphics = null }) {
  const el = document.createElement('div');
  el.id = 'perf';
  document.body.appendChild(el);
  const chip = document.createElement('div'); // contador pequeno (menu → Interface)
  chip.id = 'fpschip';
  document.body.appendChild(chip);
  const gpu = gpuInfo(renderer);
  const auto = quality.attach({ gfx, targets, gpu, mobile });

  keybinds.define('ui.perf', { keys: ['F3'], label: 'Desempenho (FPS, rede, travadas)', group: 'Interface' });
  keybinds.on('ui.perf', (e) => { e?.preventDefault?.(); toggle(); });
  function toggle(on = !el.classList.contains('on')) {
    el.classList.toggle('on', on);
    if (on) { build(); if (document.pointerLockElement) document.exitPointerLock(); }
  }
  // escolha salva neste navegador vence o config.json (que é de quem hospeda)
  const applySaved = () => quality.apply();

  // ---------- medidas ----------
  let frames = 0, acc = 0, worst = 0, fps = 0, ms = 0, worstMs = 0, cpuAcc = 0, cpuMs = 0, t0 = 0, last = performance.now();
  function frame(idle = false) { // idle: o jogo não está sendo desenhado (editor por cima): não mexe na qualidade
    const now = performance.now(), dt = Math.min((now - last) / 1000, 1); watch?.end(now - last); watch?.begin();
    last = now;
    if (!idle) auto.frame(dt, cpuLast);
    frames++; acc += dt; worst = Math.max(worst, dt);
    if (acc >= 0.5) {
      fps = frames / acc; ms = (acc / frames) * 1000; worstMs = worst * 1000; cpuMs = cpuAcc / frames;
      frames = 0; acc = 0; worst = 0; cpuAcc = 0;
      if (el.classList.contains('on')) update();
      const show = options.ui.fps; if ((chip.style.display === 'block') !== show) chip.style.display = show ? 'block' : 'none';
      if (show) { const n = getNet(); chip.textContent = `${fps.toFixed(0)} FPS` + (n ? ` · ${Math.round(n.ping)} ms` : ''); }
    }
  }
  // tempo de JavaScript do quadro (chame begin no começo e end antes de desenhar)
  const cpuBegin = () => { t0 = performance.now(); };
  let cpuLast = 0; // JavaScript do quadro anterior (ms), com o desenho
  const cpuEnd = () => { cpuAcc += performance.now() - t0; }, frameEnd = () => { cpuLast = performance.now() - t0; gfx.load.add(cpuLast); };

  function build() {
    el.innerHTML = '<h3>Desempenho</h3><div class="stats"></div><div class="sep"></div><div class="autoinfo"></div><div class="btns"><button>Configurações gráficas</button></div><div style="opacity:.6">F3 fecha</div>';
    el.querySelector('button').onclick = () => { toggle(false); openGraphics?.(); };
    update();
  }
  function update() {
    const box = el.querySelector('.stats');
    if (!box) return;
    const ai = el.querySelector('.autoinfo');
    if (ai) ai.textContent = auto.state.on ? `Qualidade: ${auto.state.level || quality.base}, resolução ${Math.round(auto.state.scale * 100)}%${auto.state.note ? ' (' + auto.state.note + ')' : ''}` : `Qualidade: ${gfx.settings.preset}`;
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
    // travadas recentes: quanto durou, há quanto tempo e por quê
    if (watch) {
      const now = performance.now(), bad = watch.worst.filter((r) => now - r.at < 60000).sort((a, b) => b.ms - a.ms).slice(0, 3);
      if (watch.last) html += `<div class="row"><span>Chamadas de desenho</span><b>${watch.last.calls} (${(watch.last.tris / 1e6).toFixed(1)} mi de triângulos)</b></div>`;
      html += `<div class="sep"></div><div>Travadas no último minuto${bad.length ? '' : ': <b class="ok">nenhuma</b>'}</div>`
        + bad.map((r) => `<div class="row"><b class="${r.ms > 120 ? 'bad' : ''}">${r.ms.toFixed(0)} ms</b><span style="flex:1;max-width:210px">há ${Math.round((now - r.at) / 1000)} s: ${r.cause}</span></div>`).join('');
    }
    // diagnóstico curto
    const slowGpu = ms > 20 && cpuMs < ms * 0.4;
    if (document.hidden || ms > 400) html += `<div class="warn">A aba está em segundo plano ou travou: o navegador quase não desenha. Volte para a aba do jogo para medir.</div>`;
    else if (fps && fps < 40 && !auto.state.on) html += `<div class="warn">${slowGpu ? 'O quadro está pesado no desenho (placa de vídeo): baixe a qualidade ou a resolução abaixo.' : 'O quadro está pesado no processamento (JavaScript).'}</div>`;
    box.innerHTML = html;
  }

  return { frame, cpuBegin, cpuEnd, frameEnd, applySaved, toggle, gpu, auto, get stats() { return { fps, ms, worstMs, cpuMs }; }, get open() { return el.classList.contains('on'); } };
}
