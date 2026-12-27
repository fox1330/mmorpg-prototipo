// ---------------------------------------------------------------------------
// Grava uma cena do trailer em H.264 (quadro a quadro, sem depender da velocidade do computador).
//   await gravar(P, cena, { t0, fps, so })     manda <id>.h264seg (pedaços) + <id>.json (tempos e batidas)
//   await espiar(P, cena, { n, cols })         folha de fotos da cena, com o tempo de cada uma
// Cena: { id, ini, dur, sem, hora, prep(P), quadro(dt, t), camera(cam, t, real), vel(real), tela(x, real), textos, aquece, fade:[entra, sai], branco }
// ---------------------------------------------------------------------------
export const W = 1920, H = 1080, FAIXA = 138;
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), sm = (k) => { k = cl(k); return k * k * (3 - 2 * k); };
const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
const x = cv.getContext('2d', { alpha: false, desynchronized: false });
const FONTE = '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif';
// grão de filme leve (4 texturas prontas)
const grao = [0, 1, 2, 3].map(() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), d = g.createImageData(256, 256); for (let i = 0; i < d.data.length; i += 4) { const v = 128 + (Math.random() - 0.5) * 150; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); return c; });

export function texto(txt, { y = 0.5, tam = 54, esp = 6, a = 1, cor = '#f6ecd6', brilho = 'rgba(255,170,70,.55)', peso = 'normal', zoom = 1, borrao = 0 } = {}) {
  if (a <= 0.003) return;
  x.save(); x.globalAlpha = a; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `${peso} ${tam}px ${FONTE}`; x.letterSpacing = esp + 'px';
  x.translate(W / 2 + esp / 2, H * y); x.scale(zoom, zoom); if (borrao > 0.1) x.filter = `blur(${borrao}px)`;
  x.shadowColor = 'rgba(0,0,0,.85)'; x.shadowBlur = tam * 0.5; x.fillStyle = cor; x.fillText(txt, 0, 0);
  if (brilho) { x.shadowColor = brilho; x.shadowBlur = tam * 0.6; x.fillText(txt, 0, 0); }
  x.restore();
}
function compor(cena, real, n, game) {
  x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.filter = 'none';
  if (cena.semJogo) { x.fillStyle = '#000'; x.fillRect(0, 0, W, H); } else x.drawImage(game, 0, 0, W, H);
  cena.pinta?.(x, real);
  // grão
  x.save(); x.globalCompositeOperation = 'overlay'; x.globalAlpha = 0.075; const g = grao[n % 4], ox = (n * 97) % 256, oy = (n * 57) % 256; for (let i = -ox; i < W; i += 256) for (let j = -oy; j < H; j += 256) x.drawImage(g, i, j); x.restore();
  const [fi, fo] = cena.fade || [0, 0];
  const k = Math.min(fi ? sm(real / fi) : 1, fo ? sm((cena.dur - real) / fo) : 1); if (k < 1) { x.fillStyle = `rgba(0,0,0,${1 - k})`; x.fillRect(0, 0, W, H); }
  if (cena.branco && real < cena.branco) { x.fillStyle = `rgba(255,244,225,${(1 - real / cena.branco) ** 2 * (cena.brancoA ?? 0.9)})`; x.fillRect(0, 0, W, H); }
  x.fillStyle = '#000'; x.fillRect(0, 0, W, FAIXA); x.fillRect(0, H - FAIXA, W, FAIXA);
  for (const t of cena.textos || []) { const u = real - t.t; if (u < 0 || u > t.d) continue; const a = Math.min(sm(u / (t.fi ?? 0.7)), sm((t.d - u) / (t.fo ?? 0.6))); texto(t.txt, { y: 0.8, ...t, a, esp: (t.esp ?? 6) + u * 0.7, zoom: 1 + u * 0.008, borrao: (1 - sm(u / (t.fi ?? 0.7))) * 6 }); }
  cena.tela?.(x, real);
}
// deixa a cena pronta: limpa o palco, monta e roda o aquecimento (sem gravar)
export function montar(P, c) {
  P.limpar(c.sem ?? 7); P.hora(c.hora ?? 12); P.look({ saturation: 1.14, contrast: 1.1, vignette: 0.4, exposure: 1.02, bloomStrength: 0.4, warmth: 0.3, ...(c.look || {}) });
  P.g.wind.strength = c.vento ?? 0.8; P.dado?.k?.some?.(); if (P.dado?.sol) P.g.scene.remove(P.dado.sol); P.dado = {}; P.tremor = c.tremor ?? 0.6;
  P.cena = { quadro: c.quadro && ((dt, t) => c.quadro(P, dt, t)), camera: (cam, t, real) => c.camera(P, cam, t, real) };
  P.g.cityLife.settings.cars = c.carros ?? 0; for (const l of P.g.lakes.lakes) l.water.position.y = l.level; P.g.lakes.settings.waveScale = c.lagos ?? 1; const a = c.aquece ?? 0.6; P.t = -a; P.real = -a; // tempo negativo: aquecimento
  c.prep?.(P);
  for (let u = 0; u < a; u += 1 / 60) { P.g.dayNight.state.storm = c.nublado ?? 0; P.passo(1 / 60); }
  P.t = 0; P.real = 0; P.eventos.length = 0; P.g.shake.kick = 0; c.comeca?.(P);
}
const passo = (P, c, dt) => { if (c.semJogo) { P.real += dt; P.t += dt; return; } const v = c.vel ? c.vel(P.real, P) : 1; if (c.nublado) P.g.dayNight.setStorm(c.nublado); P.passo(dt, v); };
// cartelas (sem o jogo): não monta nem anda o mundo
const nada = (P) => { P.t = P.real = 0; P.eventos.length = 0; };
const ceder = (() => { const ch = new MessageChannel(), q = []; ch.port1.onmessage = () => q.shift()?.(); return () => new Promise((r) => { q.push(r); ch.port2.postMessage(0); }); })();

export async function espiar(P, c, { n = 9, cols = 3, w = 1920, de = 0, ate = c.dur, fps = 60, nome = c.id } = {}) {
  const G = P.g.gfx, rd = G.render, wt = P.g.wet, wu = wt.update; const leve = (on) => { G.render = on ? () => {} : rd; wt.update = on ? () => {} : wu; }; leve(true); try { if (c.semJogo) nada(P); else montar(P, c); } finally { leve(false); }
  const game = P.g.renderer.domElement, cw = Math.floor(w / cols), top = Math.round(FAIXA * cw / W), h = Math.round(cw * H / W) - 2 * top, rows = Math.ceil(n / cols);
  const s = document.createElement('canvas'); s.width = cw * cols; s.height = h * rows; const y = s.getContext('2d'); let k = 0; const N = Math.round(c.dur * fps);
  for (let i = 0; i < N && k < n; i++) { leve(P.real < de + (ate - de) * (k + 0.5) / n - 5 / fps); passo(P, c, 1 / fps); if (P.real >= de + (ate - de) * (k + 0.5) / n) { compor(c, P.real, i, game); const X = (k % cols) * cw, Y = Math.floor(k / cols) * h; y.drawImage(cv, 0, FAIXA, W, H - 2 * FAIXA, X, Y, cw, h); y.fillStyle = '#ff0'; y.font = '13px sans-serif'; y.fillText(P.real.toFixed(2), X + 6, Y + 15); k++; } if (i % 20 === 0) await ceder(); }
  leve(false); const b = await new Promise((r) => s.toBlob(r, 'image/jpeg', 0.85)); await fetch('/__out/' + nome + '.jpg', { method: 'POST', body: b }); return { id: c.id, t: +P.t.toFixed(2), eventos: P.eventos.length };
}
export async function gravar(P, c, { fps = 60, taxa = 15e6 } = {}) {
  if (c.semJogo) nada(P); else montar(P, c); const game = P.g.renderer.domElement, N = Math.round(c.dur * fps), partes = [], info = []; let desc = null, erro = null, pos = 0;
  const enc = new VideoEncoder({ output: (ch, m) => { if (m.decoderConfig?.description) desc = [...new Uint8Array(m.decoderConfig.description)]; const b = new Uint8Array(ch.byteLength); ch.copyTo(b); partes.push(b); info.push([ch.timestamp, ch.type === 'key' ? 1 : 0, b.length]); pos += b.length; }, error: (e) => { erro = e; } });
  enc.configure({ codec: 'avc1.640033', width: W, height: H, bitrate: taxa, framerate: fps, latencyMode: 'realtime', hardwareAcceleration: 'prefer-hardware', avc: { format: 'avc' } });
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    passo(P, c, 1 / fps); compor(c, P.real, i, game);
    const f = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) }); enc.encode(f, { keyFrame: i % (fps * 2) === 0 }); f.close();
    while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 2)); if (i % 4 === 0) await ceder(); if (erro) throw erro;
  }
  await enc.flush(); enc.close();
  await fetch('/__out/' + c.id + '.seg', { method: 'POST', body: new Blob(partes) });
  await fetch('/__out/' + c.id + '.json', { method: 'POST', body: JSON.stringify({ id: c.id, ini: c.ini, dur: c.dur, fps, n: info.length, desc, info, eventos: P.eventos }) });
  return `${c.id}: ${info.length} quadros, ${(pos / 1e6).toFixed(1)} MB, ${((Date.now() - t0) / 1000).toFixed(0)} s`;
}
