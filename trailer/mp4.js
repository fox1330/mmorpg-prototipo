// Empacotador MP4 mínimo (vídeo H.264 + áudio AAC), com o índice no começo do arquivo.
const bytes = (...partes) => {
  const a = partes.map((p) => (p instanceof Uint8Array ? p : new Uint8Array(p)));
  const r = new Uint8Array(a.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of a) { r.set(p, o); o += p.length; }
  return r;
};
const u32 = (...v) => { const r = new Uint8Array(v.length * 4), d = new DataView(r.buffer); v.forEach((x, i) => d.setUint32(i * 4, x >>> 0)); return r; };
const u16 = (...v) => { const r = new Uint8Array(v.length * 2), d = new DataView(r.buffer); v.forEach((x, i) => d.setUint16(i * 2, x)); return r; };
const txt = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const caixa = (tipo, ...partes) => { const corpo = bytes(...partes); return bytes(u32(corpo.length + 8), txt(tipo), corpo); };
const cheia = (tipo, versao, flags, ...partes) => caixa(tipo, u32((versao << 24) | flags), ...partes);
const MATRIZ = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
// descritor MPEG-4 (esds)
const desc = (tag, ...partes) => { const c = bytes(...partes); return bytes([tag, c.length], c); };

export function montarMp4({ video, audio }) {
  // video: { largura, altura, fps, config (avcC), amostras: [{ dados, chave }] }
  // audio: { taxa, canais, config (AudioSpecificConfig), amostras: [{ dados }], primeiro }
  const faixas = [
    { id: 1, escala: video.fps * 1000, delta: 1000, ...video, tipo: 'vide' },
    { id: 2, escala: audio.taxa, delta: 1024, ...audio, tipo: 'soun' },
  ];
  const durSeg = video.amostras.length / video.fps;
  const moov = (inicios) => caixa('moov',
    cheia('mvhd', 0, 0, u32(0, 0, 1000, Math.round(durSeg * 1000), 0x10000), u16(0x100, 0), u32(0, 0), MATRIZ, u32(0, 0, 0, 0, 0, 0), u32(3)),
    ...faixas.map((f, i) => {
      const v = f.tipo === 'vide', n = f.amostras.length;
      const entrada = v
        ? caixa('avc1', [0, 0, 0, 0, 0, 0], u16(1, 0, 0), u32(0, 0, 0), u16(f.largura, f.altura), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(0x18, 0xffff),
          caixa('avcC', f.config), caixa('colr', txt('nclx'), u16(1, 1, 1), [0]))
        : caixa('mp4a', [0, 0, 0, 0, 0, 0], u16(1), u32(0, 0), u16(f.canais, 16, 0, 0), u32(f.taxa * 65536),
          cheia('esds', 0, 0, desc(3, u16(2), [0], desc(4, [0x40, 0x15, 0, 0, 0], u32(192000, 192000), desc(5, f.config)), desc(6, [2]))));
      const chaves = v ? f.amostras.map((a, k) => (a.chave ? k + 1 : 0)).filter(Boolean) : null;
      const stbl = caixa('stbl',
        cheia('stsd', 0, 0, u32(1), entrada),
        cheia('stts', 0, 0, u32(1, n, f.delta)),
        ...(chaves ? [cheia('stss', 0, 0, u32(chaves.length, ...chaves))] : []),
        cheia('stsc', 0, 0, u32(1, 1, n, 1)),
        cheia('stsz', 0, 0, u32(0, n), u32(...f.amostras.map((a) => a.dados.length))),
        cheia('stco', 0, 0, u32(1, inicios[i])));
      const durFilme = Math.round(durSeg * 1000);
      return caixa('trak',
        cheia('tkhd', 0, 3, u32(0, 0, f.id, 0, durFilme, 0, 0), u16(0, 0, v ? 0 : 0x100, 0), MATRIZ, u32(v ? f.largura * 65536 : 0, v ? f.altura * 65536 : 0)),
        // o AAC começa com amostras de preparação: a lista de edição pula elas (som em sincronia)
        ...(v ? [] : [caixa('edts', cheia('elst', 0, 0, u32(1, durFilme, f.preparo || 0), u16(1, 0)))]),
        caixa('mdia',
          cheia('mdhd', 0, 0, u32(0, 0, f.escala, n * f.delta), u16(0x55c4, 0)),
          cheia('hdlr', 0, 0, u32(0), txt(f.tipo), u32(0, 0, 0), txt('faixa\0')),
          caixa('minf',
            v ? cheia('vmhd', 0, 1, u16(0, 0, 0, 0)) : cheia('smhd', 0, 0, u16(0, 0)),
            caixa('dinf', cheia('dref', 0, 0, u32(1), cheia('url ', 0, 1))),
            stbl)));
    }));
  const ftyp = caixa('ftyp', txt('isom'), u32(0x200), txt('isomiso2avc1mp41'));
  const dados = faixas.map((f) => bytes(...f.amostras.map((a) => a.dados)));
  const tam = moov([0, 0]).length;
  const ini = ftyp.length + tam + 8;
  return bytes(ftyp, moov([ini, ini + dados[0].length]), u32(dados[0].length + dados[1].length + 8), txt('mdat'), ...dados);
}
