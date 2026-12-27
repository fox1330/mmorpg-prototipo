// ---------------------------------------------------------------------------
// Vigia do WebGL: conta, por quadro, o que costuma travar o jogo (shader compilado, textura ou malha enviada,
// alvo de desenho recriado, leitura da placa) e guarda os piores quadros com a causa provável.
// Fica sempre ligado: são só contadores em chamadas raras (os desenhos em si não são tocados).
//   const w = watchGL(renderer)      logo depois de criar o renderer
//   w.begin()                        começo do quadro
//   w.stage('desenho')               a partir daqui o tempo conta para esta etapa
//   w.end(msDoQuadroAnterior)        fecha o quadro; devolve o registro dele
//   w.worst                          últimos quadros ruins: [{ ms, at, cause, js, stages, ... }]
//   w.explain(registro)              texto curto da causa (tela F3)
// ---------------------------------------------------------------------------
const BAD_MS = 45; // quadro mais longo que isto entra na lista

const NEW = () => ({ link: 0, linkMs: 0, use: 0, tex: 0, texMs: 0, texPx: 0, buf: 0, bufMs: 0, bufKB: 0, rt: 0, read: 0, readMs: 0, js: 0, calls: 0, tris: 0, stages: {} });

export function watchGL(renderer) {
  const gl = renderer.getContext();
  let c = NEW(), t0 = 0, stage = '', stageT = 0;
  const seen = new WeakSet();
  const wrap = (name, before, msKey) => {
    const f = gl[name]; if (typeof f !== 'function') return;
    gl[name] = function (...a) {
      before(a);
      if (!msKey) return f.apply(gl, a);
      const t = performance.now(), r = f.apply(gl, a);
      c[msKey] += performance.now() - t;
      return r;
    };
  };
  // teste (?frio=1 no endereço): torna cada shader inédito para o navegador, como na 1ª vez que alguém abre o jogo
  // (sem isto o cache de shaders do navegador esconde as travadas de quem está testando)
  if (/[?&]frio/.test(location.search)) {
    const k = 1000 + Math.floor(Math.random() * 1e6), src = gl.shaderSource, mk = gl.createShader, frag = new WeakSet();
    gl.createShader = (t) => { const sh = mk.call(gl, t); if (t === gl.FRAGMENT_SHADER) frag.add(sh); return sh; }; // (perguntar o tipo à placa faria a página esperar)
    gl.shaderSource = (sh, t) => src.call(gl, sh, t.replace(/void\s+main\s*\(\s*(void)?\s*\)\s*\{/, (h) => h + (frag.has(sh) ? ` if (gl_FragCoord.x < -${k}.0) discard; ` : ` if (gl_VertexID < -${k}) { gl_Position = vec4(0.0); return; } `)));
  }
  wrap('linkProgram', () => { c.link++; }, 'linkMs');
  // o three.js pergunta se o shader compilou no 1º uso: é aqui que o navegador fica parado esperando
  wrap('getProgramParameter', () => {}, 'linkMs');
  wrap('getProgramInfoLog', () => {}, 'linkMs');
  wrap('useProgram', ([p]) => { if (p && !seen.has(p)) { seen.add(p); c.use++; } });
  // (largura e altura: posições dos argumentos em cada forma da chamada)
  const px = (w, h, d = 1) => { c.tex++; if (w > 0 && h > 0) c.texPx += w * h * d; };
  wrap('texImage2D', (a) => { const s = a[a.length - 1]; if (a.length > 6) px(a[3], a[4]); else px(s?.width | 0, s?.height | 0); }, 'texMs');
  wrap('texSubImage2D', (a) => { const s = a[6]; if (a.length > 7) px(a[4], a[5]); else px(s?.width | 0, s?.height | 0); }, 'texMs');
  wrap('texStorage2D', (a) => { c.rt++; }, 'texMs');
  wrap('texImage3D', (a) => px(a[3], a[4], a[5]), 'texMs');
  wrap('texSubImage3D', (a) => px(a[5], a[6], a[7]), 'texMs');
  wrap('generateMipmap', () => {}, 'texMs');
  wrap('renderbufferStorage', () => { c.rt++; }, 'texMs');
  wrap('renderbufferStorageMultisample', () => { c.rt++; }, 'texMs');
  const bytes = (v) => (typeof v === 'number' ? v : v?.byteLength || 0) / 1024;
  wrap('bufferData', (a) => { c.buf++; c.bufKB += bytes(a[1]); }, 'bufMs');
  wrap('bufferSubData', (a) => { c.buf++; const d = a[2]; c.bufKB += a[4] ? (a[4] * (d.BYTES_PER_ELEMENT || 1)) / 1024 : bytes(d); }, 'bufMs');
  wrap('readPixels', () => { c.read++; }, 'readMs');

  const worst = [];
  function closeStage(now) { if (stage) c.stages[stage] = (c.stages[stage] || 0) + now - stageT; }
  function explain(r) {
    const out = [];
    // o jogo só trabalhou uma parte pequena do tempo: o resto foi espera de fora (aba escondida, outro programa, placa ocupada)
    if (r.ms > 150 && r.js + r.readMs < r.ms * 0.2) return 'parado fora do jogo (aba escondida, outro programa ou placa ocupada)';
    if (r.link) out.push(`${r.link} shader(s) novo(s) (${r.linkMs.toFixed(0)} ms)`);
    else if (r.linkMs > 8) out.push(`esperando shader (${r.linkMs.toFixed(0)} ms)`);
    if (r.use && !r.link) out.push(`${r.use} shader(s) usado(s) pela 1ª vez`);
    if (r.rt > 1) out.push(`${r.rt} telas internas recriadas`);
    if (r.texPx > 2.5e5 || r.texMs > 6) out.push(`textura enviada (${(r.texPx / 1e6).toFixed(1)} Mpx, ${r.texMs.toFixed(0)} ms)`);
    if (r.bufKB > 1024 || r.bufMs > 6) out.push(`malha enviada (${(r.bufKB / 1024).toFixed(1)} MB, ${r.bufMs.toFixed(0)} ms)`);
    if (r.readMs > 6) out.push(`leitura da placa (${r.readMs.toFixed(0)} ms)`);
    if (!out.length) {
      const [n, v] = Object.entries(r.stages).sort((a, b) => b[1] - a[1])[0] || ['', 0];
      if (r.js > r.ms * 0.5) out.push(`JavaScript: ${n} (${v.toFixed(0)} ms)`);
      else out.push(r.js < r.ms * 0.25 ? 'placa de vídeo ou outro programa' : `cena pesada (${n} ${v.toFixed(0)} ms)`);
    }
    return out.join(', ');
  }
  const api = {
    worst, explain, last: null, bad: BAD_MS,
    now: () => c,
    begin() { t0 = performance.now(); stage = ''; renderer.info.autoReset = false; renderer.info.reset(); },
    // tempo por etapa (só soma; barato)
    stage(name) { const now = performance.now(); closeStage(now); stage = name; stageT = now; },
    endJs() { const now = performance.now(); closeStage(now); stage = ''; c.js = now - t0; c.calls = renderer.info.render.calls; c.tris = renderer.info.render.triangles; },
    // ms: duração real do quadro que terminou agora (de um requestAnimationFrame ao outro)
    end(ms) {
      const r = c; c = NEW(); r.ms = ms; r.at = performance.now(); api.last = r;
      if (ms > BAD_MS && ms < 60000 && !document.hidden) { r.cause = explain(r); worst.push(r); if (worst.length > 40) worst.shift(); }
      return r;
    },
  };
  return api;
}
