// ---------------------------------------------------------------------------
// Detalhes da cidade, 2ª parte: alinha as peças antigas das fachadas com as janelas de hoje e enche becos,
// fachadas e telhados. Usa as MESMAS medidas do desenho (src/look/facade-grid.js).
//   node tools/detalhes-2.mjs           pode rodar de novo: troca só o que é dele (ids "d2...")
//   node tools/detalhes-2.mjs limpar    tira as peças dele
// O que mexe em objetos que já existiam (sempre dando o mesmo resultado se rodar outra vez):
//   • Cidade/Detalhes: ar-condicionado vai para a parede ENTRE as janelas; sacada e escada de incêndio ficam no
//     meio de uma coluna; toldo listrado só em cima de vitrine; placa na quina, fora dos becos (o que não cabe sai);
//   • marquises e letreiros grandes ficam na faixa entre o térreo e o 1º andar (não tapam janela nem nome de loja);
//   • alguns prédios de vidro passam para o "vidro azul espelhado" e um deles ganha um saguão para entrar.
// Antes da primeira vez guarda assets/map/map.antes-detalhes2.json. Não mexe na rua: beco sempre com passagem livre.
// ---------------------------------------------------------------------------
import fs from 'node:fs';
import { PROP_SIZE } from '../src/look/prop-size.js';
import { facesOf, onWall, wallPos, wallRy, colU, bayU, floorY, hash, BAY, KIND } from '../src/look/facade-grid.js';

const MF = 'assets/map/map.json', BK = 'assets/map/map.antes-detalhes2.json';
if (!fs.existsSync(BK)) fs.copyFileSync(MF, BK);
const map = JSON.parse(fs.readFileSync(MF, 'utf8')), CURB = 0.22;
map.objects = map.objects.filter((o) => !/^d2/.test(o.id));
const r2 = (v) => +v.toFixed(2), F = 'Cidade/Detalhes', out = [], del = new Set(); let n = 0, seed = 90210;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(rnd() * a.length)];
const add = (sub, name, look, x, z, y, w, h, d, o = {}) => { const q = { id: 'd2' + (++n), name, type: 'box', x: r2(x), z: r2(z), y: +y.toFixed(3), ry: 0, w: r2(w), h: r2(h), d: r2(d), model: '', size: 2, color: '#ffffff', grid: false, solid: false, shape: 'auto', look, folder: `${F}/${sub}`, ...o }; out.push(q); return q; };
const peca = (sub, name, id, x, z, y, ry, o = {}) => { const S = PROP_SIZE['peca-' + id], { sx = 1, sy = 1, sz = 1, ...r } = o; return add(sub, name, 'peca-' + id, x, z, y, S[0] * sx, S[1] * sy, S[2] * sz, { ry: ((Math.round(ry) + 540) % 360) - 180, ...r }); };
const byId = new Map(map.objects.map((o) => [o.id, o]));
if (process.argv[2] === 'limpar') { save(); process.exit(); }

// ========================================================= vidro azul (antes: muda a fachada de quem está em volta)
const AZUL = { c604: '#3f86c2', c605: '#3f86c2', c817: '#2f7fae', c500: '#4a90c8' };
for (const [id, cor] of Object.entries(AZUL)) { const o = byId.get(id); if (o && ['vidro', 'vidro-azul'].includes(o.look)) { o.look = 'vidro-azul'; o.color = cor; } }
saguao();

// ========================================================= peças antigas no lugar certo
const predios = map.objects.filter((o) => o.type === 'box' && ['janelas', 'vidro', 'vidro-azul'].includes(o.look) && /^Cidade\/(Prédios|Casas|Comércio)/.test(o.folder) && Math.min(o.w, o.d) > 3);
const lados = predios.filter((o) => o.look === 'janelas').flatMap((o) => facesOf(o, map.objects).map((f) => ({ o, f, usado: [] })));
const base = (o) => o.y, topo = (o) => o.y + o.h;
// em que fachada uma peça está encostada
function achar(q) { let best = null; for (const s of lados) { const [u, off] = wallPos(s.o, s.f, q.x, q.z); if (off < -0.2 || off > 1.4 || u < -0.3 || u > s.f.L + 0.3 || q.y < base(s.o) - 4.2 || q.y > topo(s.o)) continue; const dr = Math.abs((((wallRy(s.o, s.f) - q.ry) % 360) + 540) % 360 - 180); if (dr > 5) continue; if (!best || off < best.off) best = { s, u, off }; } return best; }
const por = (s, q, u, off, y) => { const [x, z] = onWall(s.o, s.f, u, off); q.x = r2(x); q.z = r2(z); q.y = r2(y); };
const livre = (s, u, y, w, h) => !s.usado.some((a) => Math.abs(a.u - u) < (a.w + w) / 2 && y < a.y + a.h && a.y < y + h);
const ocupa = (s, u, y, w, h) => s.usado.push({ u, y, w, h });
const cd = map.objects.filter((o) => /^cd/.test(o.id)), stats = { ar: 0, sacada: 0, escada: 0, toldo: 0, placa: 0, tirados: 0 };
const fora = (q) => { del.add(q.id); stats.tirados++; };
// escadas de incêndio: uma pilha por prédio
const pilhas = new Map(); for (const q of cd) if (q.look === 'peca-escada') { const a = achar(q); if (!a || a.s.f.floors < 2) { fora(q); continue; } const k = a.s.o.id + '|' + a.s.f.side; if (!pilhas.has(k)) pilhas.set(k, { s: a.s, u: a.u, L: [] }); pilhas.get(k).L.push(q); }
for (const { s, u, L } of pilhas.values()) { const f = s.f; if (f.gap < 2.0) { L.forEach(fora); continue; } let c = -1; for (let i = 0; i < f.cols; i++) if (colU(f, i) > 2.4 && colU(f, i) < f.L - 2.4 && (c < 0 || Math.abs(colU(f, i) - u) < Math.abs(colU(f, c) - u))) c = i; if (c < 0) { L.forEach(fora); continue; }
  L.sort((a, b) => a.y - b.y).forEach((q, k) => { if (k >= f.floors) return fora(q); q.h = r2(f.FH); por(s, q, colU(f, c), 0.6, base(s.o) + floorY(f, k) + 0.03); ocupa(s, colU(f, c), q.y - 0.2, 4.5, f.FH + 1.2); stats.escada++; }); }
// sacadas: colunas inteiras, do 1º andar para cima
const col = new Map(); for (const q of cd) if (q.look === 'peca-sacada') { const a = achar(q); if (!a || a.s.f.kind !== KIND.rua || !a.s.f.floors) { fora(q); continue; } const f = a.s.f, i = Math.max(0, Math.min(f.cols - 1, Math.floor((a.u - f.m) / f.cw))), k = a.s.o.id + '|' + f.side + '|' + i; if (!col.has(k)) col.set(k, { s: a.s, i, L: [] }); col.get(k).L.push(q); }
for (const { s, i, L } of col.values()) { const f = s.f, w = Math.min(2.7, f.cw - 0.3), vizinha = [...col.values()].some((c) => c.s === s && Math.abs(c.i - i) === 1 && c.i < i); if (w < 1.9 || i > 11 || (vizinha && f.cw < 3)) { L.forEach(fora); continue; }
  L.sort((a, b) => a.y - b.y).forEach((q, k) => { const y = base(s.o) + floorY(f, k) + 0.02; if (k >= f.floors || !livre(s, colU(f, i), y, w, 1.4)) return fora(q); q.w = r2(w); por(s, q, colU(f, i), 0.4, y); ocupa(s, colU(f, i), y, w + 0.2, 2.6); stats.sacada++; }); }
// ar-condicionado: na parede cheia entre duas janelas, na altura do peitoril
for (const q of cd) if (q.look === 'peca-ar') { const a = achar(q); let ok = false; if (a && a.s.f.cols > 1 && a.s.f.floors) { const { s } = a, f = s.f, k0 = Math.max(0, Math.min(f.floors - 1, Math.round((q.y - base(s.o) - f.GF) / f.FH))), b0 = Math.max(1, Math.min(f.cols - 1, Math.round((a.u - f.m) / f.cw)));
    busca: for (const dk of [0, 1, -1]) for (const di of [0, 1, -1, 2, -2]) { const k = k0 + dk, b = b0 + di; if (k < 0 || k >= f.floors || b < 1 || b > f.cols - 1) continue; const u = f.m + b * f.cw, y = base(s.o) + floorY(f, k) + f.sill + 0.12; if (!livre(s, u, y - 0.6, 0.95, 1.4)) continue; por(s, q, u, 0.2, y); ocupa(s, u, y - 0.6, 0.95, 1.4); ok = true; stats.ar++; break busca; } } if (!ok) fora(q); }
// toldos: um por vitrine, logo abaixo do letreiro da loja
for (const q of cd) if (q.look === 'peca-toldo') { const a = achar(q); let ok = false; if (a && a.s.f.kind === KIND.rua && a.s.f.bays) { const { s } = a, f = s.f, i0 = Math.max(0, Math.min(f.bays - 1, Math.floor((a.u - 0.5) / f.bw))); for (const i of [i0, i0 + 1, i0 - 1]) { if (i < 0 || i >= f.bays || ![BAY.loja, BAY.vitrine].includes(f.types[i]) || s['t' + i]) continue; s['t' + i] = 1; q.w = r2(Math.min(4.6, f.bw - 0.7)); por(s, q, bayU(f, i), 0.62, base(s.o) + 2.0); ok = true; stats.toldo++; break; } } if (!ok) fora(q); }
// placas: no pilar da quina, só do lado da rua
for (const q of cd) if (/^peca-placa/.test(q.look)) { const a = achar(q); if (!a || a.s.f.kind !== KIND.rua || a.s.f.L < 5) { fora(q); continue; } const { s, u } = a, f = s.f, e = u < f.L / 2 ? 0 : 1; if (s['p' + e]) { fora(q); continue; } s['p' + e] = 1; por(s, q, e ? f.L - 0.42 : 0.42, 0.56, base(s.o) + (q.look === 'peca-placa3' ? f.GF + 0.55 : 2.75)); stats.placa++; }
// marquises lisas e letreiros grandes: na faixa entre o térreo e o 1º andar
for (const q of map.objects) if (q.name === 'Toldo' && /^c\d/.test(q.id)) { const p = predios.find((o) => !/Casas/.test(o.folder) && Math.abs(o.x - q.x) < 3 && Math.abs(Math.abs(o.z - q.z) - o.d / 2 - 0.7) < 0.3); if (p) q.y = p.look === 'janelas' ? (p.y > 2 ? 3.98 : 3.9) : 4.62; }
for (const q of map.objects) if (q.folder === 'Cidade/Letreiros') { const p = predios.find((o) => Math.abs(Math.abs(o.x - q.x) - o.w / 2 - 0.12) < 0.4 && Math.abs(o.z - q.z) < o.d / 2 && o.y < 8); if (!p || p.look !== 'janelas') continue; const f = facesOf(p, map.objects)[p.x < -5 ? 0 : 1], y1 = p.y + f.GF + f.sill - 0.06, y0 = p.y > 2 ? 4.14 : 3.74; q.h = r2(Math.min(q.h, y1 - y0)); q.y = r2(y1 - q.h); }
{ const a = byId.get('c1463'), b = byId.get('c1468'), p = byId.get('c559'); if (a && a.z === 405) { a.z = 411.6; a.w = 0.24; a.d = 9.6; a.h = 1.5; a.y = 5.35; } if (b && p && b.z === 405) { b.z = r2(p.z); b.x = r2(p.x - p.w / 2 - 0.12); const f = facesOf(p, map.objects)[1]; b.h = 1; b.y = r2(p.y + f.GF + f.sill - 1.06); } } // os dois estavam um em cima do outro

// ========================================================= becos
const vivos = map.objects.filter((o) => !del.has(o.id)), chao = vivos.filter((o) => o.y < 2 && o.h > 0.3 && o.type !== 'ground');
const bate = (x, z, rx, rz) => chao.some((o) => { const q = Math.abs(((o.ry % 180) + 180) % 180 - 90) < 45, hx = (q ? o.d : o.w) / 2, hz = (q ? o.w : o.d) / 2; return Math.abs(o.x - x) < hx + rx && Math.abs(o.z - z) < hz + rz; });
const GATO = ['#26211d', '#c9c2b4', '#b5672f', '#6a645c', '#1a1a1c'], GRAF = ['#c03a6a', '#2f8fb0', '#5a9a3a', '#c8862a', '#7a4ab0'], CANO = ['#5a5f63', '#6d4a38', '#3f4a48', '#7d7a70'];
const becos = []; {
  const vz = vivos.filter((o) => o.type === 'box' && o.y < 1 && o.h > 5 && Math.min(o.w, o.d) > 4 && /^Cidade\/(Prédios|Interiores)/.test(o.folder) && ['janelas', 'vidro', 'vidro-azul'].includes(o.look));
  for (const p of predios) if (p.y > 1 && p.y < 6) vz.push({ ...p, y: 0.22, h: p.h + p.y - 0.22, alto: p });
  for (const a of vz) for (const b of vz) { if (a === b) continue; for (const ax of ['x', 'z']) { const o = ax === 'x' ? 'z' : 'x', wa = ax === 'x' ? 'w' : 'd', wo = ax === 'x' ? 'd' : 'w', g0 = a[ax] + a[wa] / 2, g1 = b[ax] - b[wa] / 2, gap = g1 - g0; if (gap < 1.4 || gap > 5) continue; const s0 = Math.max(a[o] - a[wo] / 2, b[o] - b[wo] / 2), s1 = Math.min(a[o] + a[wo] / 2, b[o] + b[wo] / 2); if (s1 - s0 > 5) becos.push({ a, b, ax, g0, g1, gap, s0, s1 }); } }
}
let gatos = 0, varais = 0;
for (const B of becos) {
  const { ax, g0, g1, gap, s0, s1 } = B, c = (g0 + g1) / 2, P = (s, t) => (ax === 'x' ? [t, s] : [s, t]), len = s1 - s0, ruaS = 1.2;
  const lado = [[B.a, ax === 'x' ? 0 : 2, 1], [B.b, ax === 'x' ? 1 : 3, -1]].map(([o, i, sg]) => { const f = facesOf(o.alto ? { ...o, look: 'janelas' } : o, map.objects)[i]; return { o, f, sg, ry: ax === 'x' ? sg * 90 : sg > 0 ? 0 : 180, wall: sg > 0 ? g0 : g1, stone: o.look === 'janelas', u: (s) => wallPos(o, f, ...P(s, sg > 0 ? g0 : g1))[0] }; });
  // chão de asfalto velho, com poças que espelham as luzes
  { const [x, z] = P((s0 + s1) / 2, c); add('Becos/Chão', 'Beco: asfalto molhado', 'asfalto', x, z, CURB + 0.004, ax === 'x' ? gap : len, 0.02, ax === 'x' ? len : gap, { type: 'floor', color: '#3f4145' }); }
  const portas = lado.map((L) => (L.stone ? L.f.types.map((t, i) => [t, bayU(L.f, i)]).filter(([t]) => t === BAY.servico || t === BAY.portao).map(([t, u]) => [u, t === BAY.portao ? 1.7 : 0.85]) : []));
  const janelas = lado.map((L) => (L.stone ? L.f.types.map((t, i) => [t, bayU(L.f, i)]).filter(([t]) => t === BAY.janela).map(([, u]) => u) : []));
  const semPorta = (k, s, w) => !portas[k].some(([u, r]) => Math.abs(lado[k].u(s) - u) < r + w / 2), parede = lado.map(() => []);
  const naParede = (k, s, w, y0, y1) => !parede[k].some((q) => Math.abs(q.s - s) < (q.w + w) / 2 && y0 < q.y1 && q.y0 < y1), marca = (k, s, w, y0, y1) => parede[k].push({ s, w, y0, y1 });
  // no chão: um lado de cada vez, para sobrar passagem
  let s = s0 + ruaS + rnd() * 1.5, k = rnd() < 0.5 ? 0 : 1, ult = '';
  while (s < s1 - ruaS) {
    const op = [['cacamba', 1.9, 1.05], ['latas', 1.3, 0.6], ['caixas', 1.5, 0.9], ['paletes', 1.25, 0.95], ['bici', 1.75, 0.5], ['sacos', 1.5, 0.8], ['vaso', 0.6, 0.55]].filter(([id, , d]) => id !== ult && gap - d > 1.35); if (!op.length) break;
    const [id, w, d] = pick(op), ss = s + w / 2; if (ss + w / 2 > s1 - 0.8) break;
    let L = lado[k]; if (!semPorta(k, ss, w)) { k = 1 - k; L = lado[k]; }
    const t = L.wall + L.sg * (d / 2 + 0.05), [x, z] = P(ss, t);
    if (semPorta(k, ss, w) && !bate(x, z, ...(ax === 'x' ? [d / 2, w / 2] : [w / 2, d / 2]))) {
      if (id === 'vaso') peca('Becos/Lixo', 'Vaso de planta', 'vaso', x, z, CURB + 0.02, Math.round(rnd() * 360), { sx: 0.85, sy: 0.75, sz: 0.85 });
      else if (id === 'sacos') peca('Becos/Lixo', 'Sacos de lixo', 'sacos', x, z, CURB + 0.02, L.ry, { sx: 0.8, sy: 0.85, sz: 0.75 });
      else peca('Becos/Lixo', { cacamba: 'Caçamba', latas: 'Latões', caixas: 'Caixas de papelão', paletes: 'Paletes', bici: 'Bicicleta' }[id], id, x, z, CURB + 0.02, L.ry + (id === 'caixas' ? Math.round(rnd() * 12 - 6) : 0), { color: id === 'cacamba' ? pick(['#2f5a46', '#2f4f6a', '#6a3a2a']) : id === 'bici' ? pick(['#a8322a', '#2f6f8a', '#d8a63a', '#e2ddd0']) : '#ffffff', solid: id === 'cacamba' || id === 'paletes' });
      marca(k, ss, w, 0, id === 'cacamba' ? 1.5 : 1.15); ult = id;
      if (gatos < 14 && rnd() < 0.3 && ['cacamba', 'caixas'].includes(id)) { gatos++; const [gx, gz] = id === 'cacamba' ? P(ss + 0.45, L.wall + L.sg * 0.4) : P(ss + 1.0, t); peca('Becos/Lixo', 'Gato', 'gato', gx, gz, id === 'cacamba' ? CURB + 1.2 : CURB + 0.02, L.ry + Math.round(rnd() * 60 - 30), { color: pick(GATO) }); }
      s = ss + w / 2 + 0.8 + rnd() * 2.6;
    } else s += 1.1;
    if (rnd() < 0.6) k = 1 - k;
  }
  // nas paredes
  lado.forEach((L, k) => { const { f } = L, H = L.o.h; if (!L.stone) return; const S = (u) => { const [x, z] = onWall(L.o, f, u, 0); return ax === 'x' ? z : x; };
    for (const u of portas[k]) marca(k, S(u[0]), u[1] * 2, 0, 3); for (const u of janelas[k]) marca(k, S(u), 1.4, 1.4, 2.7);
    // cano de chuva entre duas janelas, do telhado ao chão
    const bs = []; for (let b = 1; b < f.cols; b++) bs.push(f.m + b * f.cw); for (let q = 0; q < Math.min(2, Math.ceil(f.L / 14)); q++) { const u = pick(bs); if (u === undefined) break; const s = S(u); if (s < s0 + 0.4 || s > s1 - 0.4 || !naParede(k, s, 0.4, 1.4, 60)) continue; const [x, z] = P(s, L.wall + L.sg * 0.11); if (!naParede(k, s, 0.3, 0, 1.3)) continue; peca('Becos/Paredes', 'Cano de chuva', 'tubo', x, z, CURB + 0.02, L.ry, { sy: (H - 0.4) / 12, color: pick(CANO) }); marca(k, s, 0.35, 0, 60); }
    for (let q = 0; q < Math.ceil(len / 7); q++) { const v = rnd(), s = s0 + 1.3 + rnd() * (len - 2.6);
      if (v < 0.3) { if (!naParede(k, s, 1.1, 0.8, 2.6)) continue; const [x, z] = P(s, L.wall + L.sg * 0.12); peca('Becos/Paredes', 'Relógios de luz', 'medidor', x, z, CURB + 0.75, L.ry); marca(k, s, 1.1, 0.8, 2.6); }
      else if (v < 0.62) { if (!naParede(k, s, 2.7, 0.9, 2.7)) continue; const [x, z] = P(s, L.wall + L.sg * 0.03); peca('Becos/Paredes', 'Cartazes', 'cartazes', x, z, CURB + 1.15, L.ry, { sx: 0.95 }); marca(k, s, 2.6, 0.9, 2.7); }
      else { const w = 2.4 + rnd() * 1.6; if (s - w / 2 < s0 + 0.3 || s + w / 2 > s1 - 0.3 || !naParede(k, s, w, 0.4, 1.9)) continue; const [x, z] = P(s, L.wall + L.sg * 0.015); add('Becos/Paredes', 'Pichação', 'grafite', x, z, CURB + 0.45, ax === 'x' ? 0.05 : w, 1.25, ax === 'x' ? w : 0.05, { color: pick(GRAF) }); marca(k, s, w, 0.4, 1.9); } } });
  // de parede a parede: varais nos andares e cordões de luz mais embaixo
  const alto = Math.min(B.a.y + B.a.h, B.b.y + B.b.h);
  if (gap > 1.8) { const m = Math.max(1, Math.round(len / 7)); for (let q = 0; q < m; q++) { const s = s0 + (q + 0.5) * len / m + (rnd() - 0.5), [x, z] = P(s, c); peca('Becos/Luzes', 'Cordão de luzes', 'luzinhas', x, z, CURB + 3.55 + rnd() * 0.5, ax === 'x' ? 0 : 90, { sx: gap / 3, sy: 0.85 }); } }
  if (gap > 1.8 && gap < 3.8) for (let q = 0; q < Math.ceil(len / 9); q++) { const y = 5.6 + Math.floor(rnd() * 3) * 3.1; if (y > alto - 2) continue; const s = s0 + 1.6 + rnd() * (len - 3.2), [x, z] = P(s, c); varais++; peca('Becos/Varais', 'Varal', 'varal', x, z, CURB + y, ax === 'x' ? 0 : 90, { sx: gap / 3 }); }
}

// o quadrado onde dois becos se cruzam
{ const V = becos.filter((b) => b.ax === 'x'); for (const p of V) for (const q of V) { const g = q.s0 - p.s1; if (g < 0.5 || g > 4.5 || Math.max(p.g0, q.g0) > Math.min(p.g1, q.g1)) continue; const x0 = Math.min(p.g0, q.g0), x1 = Math.max(p.g1, q.g1); add('Becos/Chão', 'Beco: asfalto molhado', 'asfalto', (x0 + x1) / 2, (p.s1 + q.s0) / 2, CURB + 0.004, x1 - x0, 0.02, g, { type: 'floor', color: '#3f4145' }); } }

// ========================================================= fachadas da rua: floreiras nas janelas
let flor = 0;
for (const s of lados) { const { o, f } = s; if (f.kind !== KIND.rua && f.kind !== KIND.casa) continue; const casa = f.kind === KIND.casa; if (casa ? hash(o.x, o.z, 5) < 0.35 : f.wall === 0 || hash(o.x, o.z, 9) < 0.45) continue;
  for (let k = 0; k < Math.min(f.floors, 3); k++) for (let i = 0; i < f.cols; i++) { if (casa && i === f.door) continue; const h = hash(o.x + i * 3.1, o.z + k * 7.7, f.side); if (h > (casa ? 0.75 : 0.34) || flor >= 150) continue; const w = f.pat === 1 ? 0 : (f.pat === 4 && i % 2 ? f.win * 0.56 : f.win); if (!w || (f.balc >> i) & 1) continue;
    const u = colU(f, i), y = o.y + floorY(f, k) + f.sill - 0.16; if (!livre(s, u, y, w, 0.6)) continue; const [x, z] = onWall(o, f, u, 0.2); flor++; peca('Floreiras', 'Floreira de janela', 'floreira', x, z, y, wallRy(o, f), { sx: Math.min(1.3, (w + 0.1) / 1.26) }); } }

// ========================================================= telhados
let caixas = 0;
for (const o of predios.filter((p) => !/Casas|Comércio/.test(p.folder))) {
  const yt = o.y + o.h + (vivos.some((q) => q.name === 'Cornija' && Math.abs(q.x - o.x) < 1 && Math.abs(q.z - o.z) < 1 && Math.abs(q.y - o.y - o.h) < 0.4) ? 0.7 : 0), aqui = vivos.filter((q) => q !== o && q.y < yt + 1.5 && q.y + q.h > yt + 0.15 && !['Cornija', 'Parapeito'].includes(q.name) && Math.abs(q.x - o.x) < (o.w + q.w) / 2 + 1 && Math.abs(q.z - o.z) < (o.d + q.d) / 2 + 1);
  const cabe = (x, z, hw, hd) => !aqui.some((q) => { const g = Math.abs(((q.ry % 180) + 180) % 180 - 90) < 45, a = (g ? q.d : q.w) / 2, b = (g ? q.w : q.d) / 2; return Math.abs(q.x - x) < a + hw + 0.3 && Math.abs(q.z - z) < b + hd + 0.3; });
  const tenta = (id, nome, hw, hd, max, cor) => { for (let t = 0; t < 14; t++) { const x = o.x + (rnd() - 0.5) * (o.w - 2 * hw - 1.2), z = o.z + (rnd() - 0.5) * (o.d - 2 * hd - 1.2); if (!cabe(x, z, hw, hd)) continue; aqui.push(peca('Telhados', nome, id, x, z, yt, pick(max), { solid: id !== 'antena', ...(cor ? { color: cor } : {}) })); return true; } return false; };
  if (o.h < 34 && o.look === 'janelas' && rnd() < 0.55 && caixas < 22 && tenta('caixadagua', "Caixa d'água de madeira", 1.55, 1.55, [0, 90, 180, -90])) caixas++;
  const m = 1 + Math.floor(rnd() * 2); for (let i = 0; i < m; i++) tenta('exaustor', 'Exaustor', 1.6, 1.6, [0, 90, 180, -90]); if (rnd() < 0.7) tenta('antena', 'Antena', 0.9, 0.9, [0, 40, 110, 200]); if (o.look === 'janelas' && o.h < 24) tenta('chamine', 'Chaminé', 0.5, 0.5, [0, 90]);
}
for (const o of predios.filter((p) => p.name === 'Casa')) { const s = hash(o.x, o.z) < 0.5 ? -1 : 1; peca('Telhados', 'Chaminé', 'chamine', o.x + s * o.w * 0.28, o.z - s * o.d * 0.2, o.y + o.h + 0.55, 0, { sy: 1.1 }); }

// ========================================================= saguão do prédio de vidro azul (dá para entrar e ver a rua de dentro)
function saguao() {
  const o = byId.get('c604'); if (!o) return; const bus = byId.get('c589'); if (bus && [404.8, 411.6].includes(bus.z)) bus.z = 409.15; // o ponto de ônibus tapava a porta
  const TOP = 5, topo0 = r2(o.y + o.h); o.y = TOP; o.h = r2(topo0 - TOP);
  const x0 = r2(o.x - o.w / 2), x1 = r2(o.x + o.w / 2), z0 = r2(o.z - o.d / 2), z1 = r2(o.z + o.d / 2), xc = 21.4, zc = r2(o.z), Y = CURB, FL = 0.3, C = 4.72, G = 'vidro-azul', cor = AZUL.c604, P = 'Edifício Safira', NS = { solid: false };
  const cx = (name, look, a0, a1, b0, b1, y0, y1, color, e = {}) => add('x', name, look, (a0 + a1) / 2, (b0 + b1) / 2, y0, a1 - a0, y1 - y0, b1 - b0, { color, folder: 'Cidade/Interiores/' + P, ...e });
  const mv = (id, nome, x, z, y, ry, e = {}) => peca('x', nome, id, x, z, y, ry, { folder: 'Cidade/Interiores/' + P, solid: true, ...e });
  // fundos: bloco inteiro de vidro azul; na frente, paredes finas de vidro (o lado de fora é a rua)
  cx('Térreo (fundos)', G, xc, x1, z0, z1, Y, TOP, cor);
  const g = 0.2, port = 1.5, painel = (n2, x, z, comp, ry) => add('x', 'Parede de vidro', G, x, z, 0.42, comp, C - 0.42, g, { ry, color: cor, folder: 'Cidade/Interiores/' + P }), pe = (a0, a1, b0, b1) => cx('Soleira', 'int-metal', a0, a1, b0, b1, Y, 0.42, '#4a5058');
  for (const [a, b] of [[z0 + 0.3, zc - port], [zc + port, z1 - 0.3]]) { painel(0, x0 + 0.15, (a + b) / 2, b - a, -90); pe(x0, x0 + 0.3, a, b); }
  painel(0, (x0 + 0.3 + xc) / 2, z0 + 0.15, xc - x0 - 0.3, 180); painel(0, (x0 + 0.3 + xc) / 2, z1 - 0.15, xc - x0 - 0.3, 0); pe(x0 + 0.3, xc, z0, z0 + 0.3); pe(x0 + 0.3, xc, z1 - 0.3, z1);
  for (const z of [z0, z1 - 0.3]) cx('Pilar da quina', 'int-metal', x0, x0 + 0.3, z, z + 0.3, Y, TOP, '#5d666e');
  for (const s of [-1, 1]) cx('Batente', 'int-metal', x0 - 0.05, x0 + 0.35, zc + s * port - 0.1, zc + s * port + 0.1, Y, C, '#5d666e'); cx('Verga da porta', 'int-metal', x0 - 0.05, x0 + 0.35, zc - port, zc + port, 2.9, 3.1, '#5d666e', NS); add('x', 'Bandeira da porta', G, x0 + 0.15, zc, 3.1, port * 2 - 0.2, C - 3.1, g, { ry: -90, color: cor, ...NS, folder: 'Cidade/Interiores/' + P });
  cx('Forro', 'int-teto', x0 + 0.3, xc, z0 + 0.3, z1 - 0.3, C, TOP, '#dfe4e6', NS); cx('Testeira', 'int-metal', x0 + 0.02, x0 + 0.3, z0 + 0.3, z1 - 0.3, C, TOP, '#3c434a', NS); for (const [a, b] of [[z0 + 0.02, z0 + 0.3], [z1 - 0.3, z1 - 0.02]]) cx('Testeira', 'int-metal', x0 + 0.3, xc, a, b, C, TOP, '#3c434a', NS); cx('Piso', 'int-marmore', x0, xc, z0, z1, Y, FL, '#c9d0d4'); cx('Tapete da entrada', 'int-carpete', x0 + 0.4, x0 + 3.4, zc - 1.2, zc + 1.2, FL, FL + 0.02, '#26404f', NS);
  cx('Marquise', 'int-metal', x0 - 2.0, x0, zc - 2.6, zc + 2.6, 3.3, 3.46, '#4a5058', NS); add('x', 'EDIFÍCIO SAFIRA', 'letreiro', x0 - 1.98, zc, 3.5, 0.1, 0.62, 4.6, { color: '#bfe6ff', solid: false, folder: 'Cidade/Interiores/' + P });
  // parede do fundo: mármore escuro, painéis de madeira e o nome
  cx('Parede de dentro', 'int-painel', xc - 0.12, xc, z0 + 0.3, z1 - 0.3, FL, C, '#7a563a', NS); cx('Painel do balcão', 'int-marmore', xc - 0.22, xc - 0.12, zc - 4, zc + 4, FL, C, '#2f3a42', NS); add('x', 'SAFIRA|ESCRITÓRIOS', 'letreiro', xc - 0.26, zc, 2.7, 0.08, 1.0, 4.4, { color: '#cfeaff', solid: false, folder: 'Cidade/Interiores/' + P });
  mv('int-balcao', 'Balcão', xc - 2.4, zc, FL, -90); for (const s of [-1, 1]) { mv('int-planta', 'Planta', xc - 0.9, zc + s * 3.6, FL, 0, { sx: 1.1, sy: 1.1, sz: 1.1 }); mv('int-lifte', 'Elevador', xc - 0.2, zc + s * 7, FL, -90, NS); cx('Porta do elevador', 'int-metal', xc - 0.16, xc - 0.12, zc + s * 7 - 0.9, zc + s * 7 + 0.9, FL, FL + 2.36, '#a9b2b8', NS); }
  for (const x of [13.2, 18.2]) for (const s of [-1, 1]) cx('Coluna', 'int-marmore', x - 0.35, x + 0.35, zc + s * 5 - 0.35, zc + s * 5 + 0.35, FL, C, '#dfe3e4');
  // salas de espera viradas para a vidraça
  for (const s of [-1, 1]) { const z = zc + s * 9.2; mv('int-tapete', 'Tapete', 12.6, z, FL, 90, { ...NS, color: s < 0 ? '#2f4a5a' : '#5a4a3a', sx: 1.25, sz: 1.3 }); mv('int-sofa', 'Sofá', 14.6, z, FL, -90, { color: '#3a4f5e' }); mv('int-mesinha', 'Mesa de centro', 12.7, z, FL, 90); for (const q of [-1, 1]) mv('int-poltrona', 'Poltrona', 12.5, z + q * 2.1, FL, q > 0 ? 180 : 0, { color: '#8a5a3a' }); mv('int-planta', 'Planta', 10.7, zc + s * 12.2, FL, 0, { sx: 1.2, sy: 1.25, sz: 1.2 }); mv('int-planta', 'Planta', 10.7, zc + s * 2.6, FL, 60, { sx: 0.9, sy: 0.9, sz: 0.9 });
    mv('int-luz', 'Luz de teto', 12.8, z, C - 0.1, 0, { ...NS, sx: 1.3, sz: 1.3 }); mv('int-luz', 'Luz de teto', 18, z, C - 0.1, 0, { ...NS, sx: 1.3, sz: 1.3 }); mv('int-jantar', 'Mesa de reunião', 18.2, z, FL, 0); mv('int-quadro', 'Quadro', xc - 0.16, zc + s * 10.8, 1.7, -90, { ...NS, sx: 1.6, sy: 1.6, color: s < 0 ? '#6aa8d0' : '#d0a06a' }); }
  mv('int-lustre', 'Lustre', 13.4, zc, C - 2.3, 0, { ...NS, sy: 1.05 }); for (const z of [-1.6, 0, 1.6]) mv('int-pendente', 'Luminária', xc - 2.5, zc + z, C - 1.75, 0, { ...NS, color: '#8fc6e8', sx: 1.3, sy: 1.35, sz: 1.3 });
}

function save() {
  const L = [...map.objects.filter((o) => !del.has(o.id)), ...out], fo = new Set(map.folders); for (const o of L) { const p = o.folder.split('/'); for (let i = 1; i <= p.length; i++) if (p[0]) fo.add(p.slice(0, i).join('/')); }
  const usados = new Set(L.flatMap((o) => { const p = o.folder.split('/'); return p.map((_, i) => p.slice(0, i + 1).join('/')); })); map.folders = [...fo].filter((f) => usados.has(f) || !/Detalhes\/(Becos|Floreiras)|Edifício Safira/.test(f)).sort((a, b) => a.localeCompare(b)); map.objects = L;
  fs.writeFileSync(MF, JSON.stringify(map, null, 2) + '\n'); console.log(L.length, 'objetos no mapa;', out.length, 'novos;', del.size, 'antigos tirados');
}
save(); const c = {}; for (const o of out) c[o.look] = (c[o.look] || 0) + 1; console.log(stats, 'becos', becos.length, 'larguras', [...new Set(becos.map((b) => b.gap.toFixed(1)))].join(' '), c);
