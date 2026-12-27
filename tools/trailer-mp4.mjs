// Junta as cenas gravadas e o som num MP4 (sem programas de fora).
//   node tools/trailer-mp4.mjs <pasta> <saida.mp4> [_leve]
import fs from 'node:fs';
import path from 'node:path';
const [pasta, saida, suf = ''] = process.argv.slice(2);
const cenas = fs.readdirSync(pasta).filter((f) => new RegExp(`^[a-e]\\d?${suf}\\.json$`).test(f)).map((f) => ({ ...JSON.parse(fs.readFileSync(path.join(pasta, f), 'utf8')), arq: f.replace('.json', '.seg') })).sort((a, b) => a.ini - b.ini);
const fps = cenas[0].fps, desc = Buffer.from(cenas[0].desc); let q = 0;
for (const c of cenas) { if (Math.abs(c.ini * fps - q) > 0.01) throw Error(`buraco antes de ${c.id}: ${q / fps} x ${c.ini}`); if (!Buffer.from(c.desc).equals(desc)) throw Error('formato diferente em ' + c.id); c.info.forEach(([ts], i) => { if (i && ts <= c.info[i - 1][0]) throw Error('ordem dos quadros em ' + c.id); }); if (c.info.length !== Math.round(c.dur * fps)) throw Error('quadros de ' + c.id); q += c.info.length; }
const W = suf ? 1280 : 1920, H = suf ? 720 : 1080, vt = cenas.flatMap((c) => c.info), video = Buffer.concat(cenas.map((c) => fs.readFileSync(path.join(pasta, c.arq))));
// o codificador anota nível 4.0; 1080p a 60 quadros é 4.2
for (const p of [3]) desc[p] = 42; { const n = desc.readUInt16BE(6); if (n > 3) desc[8 + 3] = 42; }
const aj = JSON.parse(fs.readFileSync(path.join(pasta, 'som.aacjson'), 'utf8')), audio = fs.readFileSync(path.join(pasta, 'som.aac')), at = aj.tam;
const u32 = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return b; }, u16 = (...v) => { const b = Buffer.alloc(v.length * 2); v.forEach((x, i) => b.writeUInt16BE(x & 65535, i * 2)); return b; }, by = (...v) => Buffer.from(v), st = (s) => Buffer.from(s, 'latin1');
const box = (t, ...p) => { const b = Buffer.concat(p.flat()); return Buffer.concat([u32(b.length + 8), st(t), b]); }, full = (t, v, f, ...p) => box(t, u32((v << 24) | f), ...p);
const MAT = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000), TS = 1000, dur = Math.round(q / fps * TS), VT = fps * 1000, AD = at.length * 1024;
const des = (tag, b) => Buffer.concat([by(tag, 0x80, 0x80, 0x80, b.length), b]), asc = Buffer.from(aj.desc);
// blocos intercalados de 0,5 s (imagem, som, imagem...)
const vb = [], ab = []; { const nv = fps / 2; for (let i = 0; i < vt.length; i += nv) vb.push([i, Math.min(vt.length, i + nv)]); let a = 0; vb.forEach(([, f], k) => { const e = k === vb.length - 1 ? at.length : Math.min(at.length, Math.round(f / fps * 48000 / 1024)); ab.push([a, e]); a = e; }); }
const corpo = [], vo = [], ao = []; let o = 0, pv = 0, pa = 0;
vb.forEach(([a, e], k) => { const n = vt.slice(a, e).reduce((s, x) => s + x[2], 0); vo.push(o); corpo.push(video.subarray(pv, pv + n)); pv += n; o += n; const [c, d] = ab[k], m = at.slice(c, d).reduce((s, x) => s + x, 0); ao.push(o); corpo.push(audio.subarray(pa, pa + m)); pa += m; o += m; });
if (pv !== video.length || pa !== audio.length) throw Error('sobrou dado');
const stsc = (l) => { const r = []; l.forEach(([a, e], i) => { const n = e - a; if (!r.length || r[r.length - 1][1] !== n) r.push([i + 1, n, 1]); }); return full('stsc', 0, 0, u32(r.length, ...r.flat())); };
const lote = (v) => Buffer.concat(Array.from({ length: Math.ceil(v.length / 5000) }, (_, i) => u32(...v.slice(i * 5000, i * 5000 + 5000))));
const trak = (id, vid, base) => { const t = vid ? VT : 48000, d = vid ? q * 1000 : AD;
  const ent = vid ? box('avc1', by(0, 0, 0, 0, 0, 0), u16(1, 0, 0), u32(0, 0, 0), u16(W, H), u32(0x480000, 0x480000, 0), u16(1), Buffer.alloc(32), u16(24, 65535), box('avcC', desc), box('colr', st('nclx'), u16(1, 1, 1), by(0)))
    : box('mp4a', by(0, 0, 0, 0, 0, 0), u16(1), u32(0, 0), u16(2, 16, 0, 0), u32(48000 << 16), full('esds', 0, 0, des(3, Buffer.concat([u16(id), by(0), des(4, Buffer.concat([by(0x40, 0x15, 0, 0, 0), u32(aj.taxa, aj.taxa), des(5, asc)])), des(6, by(2))]))));
  const keys = vt.map((x, i) => (x[1] ? i + 1 : 0)).filter(Boolean);
  return box('trak', full('tkhd', 0, 3, u32(0, 0, id, 0, dur, 0, 0), u16(0, 0, vid ? 0 : 256, 0), MAT, u32(vid ? W << 16 : 0, vid ? H << 16 : 0)), box('edts', full('elst', 0, 0, u32(1, dur, 0, 0x10000))),
    box('mdia', full('mdhd', 0, 0, u32(0, 0, t, d), u16(0x55c4, 0)), full('hdlr', 0, 0, u32(0), st(vid ? 'vide' : 'soun'), u32(0, 0, 0), st(vid ? 'Video\0' : 'Som\0')),
      box('minf', vid ? full('vmhd', 0, 1, u16(0, 0, 0, 0)) : full('smhd', 0, 0, u16(0, 0)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
        box('stbl', full('stsd', 0, 0, u32(1), ent), full('stts', 0, 0, u32(1, vid ? q : at.length, vid ? 1000 : 1024)), vid ? full('stss', 0, 0, u32(keys.length, ...keys)) : [], stsc(vid ? vb : ab),
          full('stsz', 0, 0, u32(0, vid ? q : at.length), lote(vid ? vt.map((x) => x[2]) : at)), full('stco', 0, 0, u32(vo.length, ...(vid ? vo : ao).map((x) => x + base))))))); };
const ftyp = box('ftyp', st('isom'), u32(512), st('isomiso2avc1mp41')), moov = (base) => box('moov', full('mvhd', 0, 0, u32(0, 0, TS, dur, 0x10000), u16(0x100, 0), u32(0, 0), MAT, u32(0, 0, 0, 0, 0, 0, 3)), trak(1, true, base), trak(2, false, base));
const base = ftyp.length + moov(0).length + 8; fs.mkdirSync(path.dirname(path.resolve(saida)), { recursive: true });
fs.writeFileSync(saida, Buffer.concat([ftyp, moov(base), u32(o + 8), st('mdat'), ...corpo]));
console.log(path.resolve(saida), (fs.statSync(saida).size / 1e6).toFixed(1) + ' MB', (q / fps).toFixed(1) + ' s', cenas.length + ' cenas');
