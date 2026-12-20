// Monta o trailer dentro do Chrome: cortes, zoom, transições, textos e trilha → MP4 1080p.
import { BPM, FPS, BATIDAS, CORTES, TEXTOS, FIM, SONS } from './roteiro.js';
import { criarTrilha } from './musica.js';
import { montarMp4 } from './mp4.js';

const W = 1920, H = 1080, B = 60 / BPM, FPS_GRAVADO = 60;
const lim = (u) => Math.max(0, Math.min(1, u));
const sai = (u) => 1 - Math.pow(1 - lim(u), 3);

// quadro gravado mais perto do segundo t da cena (com um pequeno cache)
const cache = new Map();
async function quadro(cena, t, totais) {
  const n = Math.max(0, Math.min(totais[cena] - 1, Math.round(t * FPS_GRAVADO)));
  const url = `/quadros/${cena}/${String(n).padStart(4, '0')}.jpg`;
  if (!cache.has(url)) {
    if (cache.size > 40) { const k = cache.keys().next().value; cache.get(k).close(); cache.delete(k); }
    const r = await fetch(url);
    if (!r.ok) throw new Error('falta o quadro ' + url);
    cache.set(url, await createImageBitmap(await r.blob()));
  }
  return cache.get(url);
}

export async function montar(totais, { amostras = null, bitrate = 14e6 } = {}) {
  await document.fonts.ready;
  const cv = new OffscreenCanvas(W, H), x = cv.getContext('2d', { alpha: false });
  let b0 = 0;
  const cortes = CORTES.map((c) => { const r = { ...c, ini: b0 * B, fim: (b0 + c.batidas) * B }; b0 += c.batidas; return r; });
  if (Math.abs(b0 - BATIDAS) > 1e-6) throw new Error(`os cortes somam ${b0} batidas (precisa de ${BATIDAS})`);

  // efeitos sonoros: onde cada momento da gravação cai no tempo do trailer
  const efeitos = [];
  for (const s of SONS) for (const c of cortes) {
    const local = (s.t - c.de) / c.vel;
    if (c.cena === s.cena && local >= 0 && local < c.fim - c.ini) efeitos.push({ t: c.ini + local, som: s.som });
  }
  for (const c of cortes) if (c.entrada === 'chicote' || c.entrada === 'glitch') efeitos.push({ t: c.ini, som: 'sopro' });

  const desenhaImagem = (img, zoom, dx = 0, dy = 0) => {
    const w = W * zoom, h = H * zoom;
    x.drawImage(img, (W - w) / 2 + dx, (H - h) / 2 + dy, w, h);
  };

  function texto(item, t) {
    const local = t - item.em * B, dur = item.dur * B;
    if (local < 0 || local > dur) return;
    const entra = sai(local / 0.18), some = lim((dur - local) / 0.15);
    const tam = item.tamanho || 170;
    x.save();
    x.globalAlpha = entra * some;
    x.translate(W / 2, H * 0.76);
    const k = 1 + (1 - entra) * 0.7 + local * 0.025;
    x.scale(k, k);
    x.font = `italic 900 ${tam}px "Arial Black", Impact, sans-serif`;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.letterSpacing = `${item.fino ? 14 + local * 6 : 2}px`;
    x.shadowColor = 'rgba(0,0,0,.75)'; x.shadowBlur = 30; x.shadowOffsetY = 8;
    x.lineWidth = tam * 0.07; x.strokeStyle = 'rgba(10,8,14,.85)'; x.lineJoin = 'round';
    x.strokeText(item.texto, 0, 0);
    x.shadowColor = 'transparent';
    x.fillStyle = '#fff'; x.fillText(item.texto, 0, 0);
    // traço laranja que abre embaixo
    const larg = Math.min(x.measureText(item.texto).width, W * 0.8) * sai((local - 0.08) / 0.3);
    x.fillStyle = '#ff8a2a'; x.fillRect(-larg / 2, tam * 0.62, larg, 12);
    x.restore();
  }

  function telaFinal(t) {
    const local = t - FIM.em * B;
    if (local < 0) return;
    x.save();
    x.fillStyle = `rgba(8,6,14,${0.55 * sai(local / 0.5)})`; x.fillRect(0, 0, W, H);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 40;
    const a = sai(local / 0.25);
    x.globalAlpha = a;
    x.translate(W / 2, H * 0.4);
    const k = 1 + (1 - a) * 0.8 + local * 0.012;
    x.scale(k, k);
    x.font = 'italic 900 300px "Arial Black", Impact, sans-serif';
    const g = x.createLinearGradient(0, -150, 0, 150);
    g.addColorStop(0, '#fff6d8'); g.addColorStop(0.55, '#ffb347'); g.addColorStop(1, '#ff5a1f');
    x.fillStyle = g; x.fillText(FIM.titulo, 0, 0);
    x.globalAlpha = sai((local - 0.35) / 0.3);
    x.font = '700 70px "Segoe UI", sans-serif'; x.letterSpacing = '38px'; x.fillStyle = '#fff';
    x.fillText(FIM.sub, 19, 200);
    x.globalAlpha = sai((local - 0.8) / 0.4);
    x.font = '600 42px "Segoe UI", sans-serif'; x.letterSpacing = '6px'; x.fillStyle = '#ffd9a8';
    x.fillText(FIM.chamada, 0, 380);
    x.restore();
  }

  async function desenhar(i) {
    const t = i / FPS;
    let ic = cortes.findIndex((c) => t < c.fim - 1e-6);
    if (ic < 0) ic = cortes.length - 1;
    const c = cortes[ic], local = t - c.ini, u = local / (c.fim - c.ini);
    const img = await quadro(c.cena, c.de + local * c.vel, totais);
    const batida = t / B, naLuta = batida >= 16 && batida < 58 && !(batida >= 36 && batida < 40);
    const pulso = naLuta ? 0.022 * Math.exp(-(batida % 1) * 9) : 0; // "soco" de zoom em cada batida
    let zoom = c.zoom[0] + (c.zoom[1] - c.zoom[0]) * u + pulso;
    let dx = 0, dy = 0;
    const chicote = c.entrada === 'chicote' && local < 0.16 ? 1 - sai(local / 0.16) : 0;
    if (chicote) zoom += chicote * 0.18;
    // tremida nos impactos
    for (const e of efeitos) {
      const d = t - e.t;
      if (e.som !== 'sopro' && d >= 0 && d < 0.22) { const f = (1 - d / 0.22) * (e.som === 'soco' ? 10 : 18); dx += Math.sin(d * 190) * f; dy += Math.cos(d * 230) * f * 0.7; zoom = Math.max(zoom, 1.04); }
    }
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    x.filter = `brightness(${c.luz || 1}) contrast(1.07) saturate(1.14)`;
    desenhaImagem(img, zoom, dx, dy);
    if (chicote) { // borrão de movimento lateral
      for (let k = 1; k <= 6; k++) { x.globalAlpha = 0.28; desenhaImagem(img, zoom, dx + chicote * k * 70, dy); }
      x.globalAlpha = 1;
    }
    x.filter = 'none';
    // glitch: faixas deslocadas e cores separadas
    if (c.entrada === 'glitch' && local < 0.17) {
      const f = 1 - local / 0.17;
      for (let k = 0; k < 9; k++) {
        const y = ((k * 263 + i * 97) % H), h = 30 + ((k * 71) % 90), desl = ((k % 2) ? 1 : -1) * f * (40 + (k * 37) % 120);
        x.drawImage(cv, 0, y, W, h, desl, y, W, h);
      }
      x.globalCompositeOperation = 'screen';
      x.globalAlpha = 0.35 * f; x.filter = 'sepia(1) saturate(8) hue-rotate(-50deg)'; desenhaImagem(img, zoom, -28 * f, 0);
      x.filter = 'sepia(1) saturate(8) hue-rotate(150deg)'; desenhaImagem(img, zoom, 28 * f, 0);
      x.filter = 'none'; x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    }
    // vinheta
    const v = x.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 1.05);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.5)');
    x.fillStyle = v; x.fillRect(0, 0, W, H);
    if (c.entrada === 'flash' && local < 0.2 && ic > 0) { x.fillStyle = `rgba(255,248,235,${0.85 * Math.pow(1 - local / 0.2, 2)})`; x.fillRect(0, 0, W, H); }
    if (c.entrada === 'escuro' && local < 0.35) { x.fillStyle = `rgba(0,0,0,${1 - sai(local / (ic ? 0.22 : 0.9))})`; x.fillRect(0, 0, W, H); }
    // faixas de cinema: largas na introdução, somem na virada
    const faixa = batida < 16 ? 118 : 118 * (1 - sai((t - 16 * B) / 0.2)) + 46 * sai((t - 16 * B) / 0.2);
    x.fillStyle = '#000'; x.fillRect(0, 0, W, faixa); x.fillRect(0, H - faixa, W, faixa);
    for (const item of TEXTOS) texto(item, t);
    telaFinal(t);
    if (t > BATIDAS * B - 0.45) { x.fillStyle = `rgba(0,0,0,${lim((t - (BATIDAS * B - 0.45)) / 0.42)})`; x.fillRect(0, 0, W, H); }
  }

  const total = Math.round(BATIDAS * B * FPS);
  // modo de conferência: só devolve alguns quadros montados (sem codificar)
  if (amostras) {
    const folha = new OffscreenCanvas(384 * 5, 216 * Math.ceil(amostras.length / 5)), f = folha.getContext('2d');
    for (let k = 0; k < amostras.length; k++) {
      await desenhar(Math.min(total - 1, Math.round(amostras[k] * FPS)));
      f.drawImage(cv, (k % 5) * 384, Math.floor(k / 5) * 216, 384, 216);
    }
    return { blob: await folha.convertToBlob({ type: 'image/jpeg', quality: 0.86 }) };
  }

  // ---------- vídeo ----------
  const video = { largura: W, altura: H, fps: FPS, config: null, amostras: [] };
  let erro = null;
  const cod = new VideoEncoder({ error: (e) => { erro = e; }, output: (chunk, meta) => {
    if (meta?.decoderConfig?.description) video.config = new Uint8Array(meta.decoderConfig.description);
    const dados = new Uint8Array(chunk.byteLength); chunk.copyTo(dados);
    video.amostras.push({ dados, chave: chunk.type === 'key' });
  } });
  cod.configure({ codec: 'avc1.64002a', width: W, height: H, framerate: FPS, bitrate, latencyMode: 'quality', avc: { format: 'avc' } });
  for (let i = 0; i < total; i++) {
    await desenhar(i);
    const f = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
    cod.encode(f, { keyFrame: i % FPS === 0 });
    f.close();
    while (cod.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 5));
  }
  await cod.flush();
  if (erro) throw erro;

  // ---------- áudio ----------
  const trilha = await criarTrilha(efeitos);
  let pico = 0;
  for (let k = 0; k < 2; k++) for (const s of trilha.getChannelData(k)) pico = Math.max(pico, Math.abs(s));
  const ajuste = 0.95 / (pico || 1);
  const audio = { taxa: 48000, canais: 2, config: null, amostras: [], preparo: 2112 };
  const codA = new AudioEncoder({ error: (e) => { erro = e; }, output: (chunk, meta) => {
    if (meta?.decoderConfig?.description) audio.config = new Uint8Array(meta.decoderConfig.description);
    const dados = new Uint8Array(chunk.byteLength); chunk.copyTo(dados);
    audio.amostras.push({ dados });
  } });
  codA.configure({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 });
  for (let i = 0; i < trilha.length; i += 4800) {
    const n = Math.min(4800, trilha.length - i), plano = new Float32Array(n * 2);
    // satura de leve (tanh): soa mais alto sem estalar
    for (let k = 0; k < 2; k++) { const d = trilha.getChannelData(k); for (let j = 0; j < n; j++) plano[k * n + j] = 0.95 * Math.tanh(d[i + j] * ajuste * 2.2) / Math.tanh(2.2); }
    const a = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(i * 1e6 / 48000), data: plano });
    codA.encode(a); a.close();
  }
  await codA.flush();
  if (erro) throw erro;
  return { blob: new Blob([montarMp4({ video, audio })], { type: 'video/mp4' }), quadros: video.amostras.length, pico };
}
