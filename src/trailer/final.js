// Últimos passos do trailer, no navegador: som em AAC e versão leve do vídeo (para celular).
const ler = async (f) => (await fetch('/__out/' + f)).arrayBuffer(), manda = (f, b) => fetch('/__out/' + f, { method: 'POST', body: b });

export async function som(taxa = 192000) {
  const b = await ler('trilha.wav'), pcm = new Int16Array(b, 44), n = pcm.length / 2, partes = [], tam = []; let desc = null, erro = null;
  const enc = new AudioEncoder({ output: (c, m) => { if (m.decoderConfig?.description) desc = [...new Uint8Array(m.decoderConfig.description)]; const u = new Uint8Array(c.byteLength); c.copyTo(u); partes.push(u); tam.push(u.length); }, error: (e) => { erro = e; } });
  enc.configure({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: taxa });
  for (let i = 0; i < n; i += 4800) { const q = Math.min(4800, n - i); const d = new AudioData({ format: 's16', sampleRate: 48000, numberOfFrames: q, numberOfChannels: 2, timestamp: Math.round(i / 48000 * 1e6), data: pcm.slice(i * 2, (i + q) * 2) }); enc.encode(d); d.close(); }
  await enc.flush(); if (erro) throw erro; await manda('som.aac', new Blob(partes)); await manda('som.aacjson', JSON.stringify({ desc, tam, n, taxa })); return `som: ${tam.length} blocos, ${(tam.reduce((a, c) => a + c, 0) / 1e6).toFixed(1)} MB`;
}
// recomprime uma cena já gravada em outro tamanho: <id>.seg -> <id>_leve.seg
export async function leve(id, { w = 1280, h = 720, taxa = 3.6e6 } = {}) {
  const j = JSON.parse(new TextDecoder().decode(await ler(id + '.json'))), b = new Uint8Array(await ler(id + '.seg')), cv = new OffscreenCanvas(w, h), x = cv.getContext('2d', { alpha: false }), partes = [], info = []; let desc = null, erro = null, q = 0; x.imageSmoothingQuality = 'high';
  const enc = new VideoEncoder({ output: (c, m) => { if (m.decoderConfig?.description) desc = [...new Uint8Array(m.decoderConfig.description)]; const u = new Uint8Array(c.byteLength); c.copyTo(u); partes.push(u); info.push([c.timestamp, c.type === 'key' ? 1 : 0, u.length]); }, error: (e) => { erro = e; } });
  enc.configure({ codec: 'avc1.64002a', width: w, height: h, bitrate: taxa, framerate: j.fps, latencyMode: 'realtime', avc: { format: 'avc' } });
  const dec = new VideoDecoder({ output: (f) => { x.drawImage(f, 0, 0, w, h); const v = new VideoFrame(cv, { timestamp: f.timestamp }); f.close(); enc.encode(v, { keyFrame: q++ % (j.fps * 2) === 0 }); v.close(); }, error: (e) => { erro = e; } });
  dec.configure({ codec: 'avc1.64002a', codedWidth: 1920, codedHeight: 1080, description: new Uint8Array(j.desc) }); let o = 0;
  for (const [ts, k, n] of j.info) { dec.decode(new EncodedVideoChunk({ type: k ? 'key' : 'delta', timestamp: ts, data: b.subarray(o, o + n) })); o += n; while (dec.decodeQueueSize > 8 || enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 1)); if (erro) throw erro; }
  await dec.flush(); await enc.flush(); if (erro) throw erro; await manda(id + '_leve.seg', new Blob(partes)); await manda(id + '_leve.json', JSON.stringify({ ...j, desc, info, n: info.length, eventos: [] })); return `${id}: ${info.length}`;
}
