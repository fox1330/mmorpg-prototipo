// ---------------------------------------------------------------------------
// Sítio e beira de estrada entre a vila e a cidade: casa, celeiro, cercas, muros, postes, bancos, placas e árvores.
//   node tools/campo-vida.mjs      refaz SÓ as peças "cv..."; o resto do mapa não é tocado. Pode rodar de novo.
// Plantações, pomar, parreiral, moinho e margens dos lagos: src/world/meadow.js (FARM). Peças: src/look/props-campo.js.
// ---------------------------------------------------------------------------
import { abre, sorteio, NS } from './lib-mapa.mjs';
import { FARM } from '../src/world/meadow.js';
import { terrainHeight as T, LAKES } from '../src/terrain.js';
import { inForest, TRAILS } from '../src/world/wilds.js';
import { MOUNTS } from '../src/world/relief.js';
const m = abre('cv', 'campo-vida'), { add, prop } = m, R = sorteio(9091), rr = (a, b) => a + R() * (b - a), ROUND = { type: 'cylinder' };
const MAD = '#6a4a30', ESC = '#4a3322', PED = '#8d8a82', ROAD = -5;
// lote com chão próprio: alturas contadas a partir do centro (o jogo soma o relevo sob cada peça; aqui ele é descontado)
function lote(x, z, giro) {
  const H = T(x, z), t = (giro * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), W = (a, b) => [x + a * c + b * s, z - a * s + b * c], y = (X, Z, v) => v + H - T(X, Z);
  return { W, box: (n, l, a, b, v, w, h, d, color, o = {}) => { const [X, Z] = W(a, b); return add(n, l, X, Z, y(X, Z, v), w, h, d, { color, ...o, ry: giro + (o.ry || 0) }); }, peca: (id, a, b, v = 0, ry = 0, o = {}) => { const [X, Z] = W(a, b); return prop(id, X, Z, y(X, Z, v), giro + ry, o); } };
}
// peça de 3 m repetida de um ponto ao outro, acompanhando o relevo. fora = vãos sem peça [[t0, t1]] em metros
function linha(id, x0, z0, x1, z1, fora = [], o = {}) { const C = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(C / 3)), ry = (-Math.atan2(z1 - z0, x1 - x0) * 180) / Math.PI; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, d = t * C; if (fora.some(([a, b]) => d > a && d < b)) continue; prop(id, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, -0.03, ry, { sx: C / n / 3, ...o }); } }
const chao = (nome, x0, x1, z0, z1, color) => add(nome, '', (x0 + x1) / 2, (z0 + z1) / 2, 0, x1 - x0, 0.05, z1 - z0, { type: 'ground', color, solid: false });

// ===================== chão das plantações
m.folder = 'Campo/Sítio/Plantações';
const COR = { trigo: '#8f7437', girassol: '#6f5a35', milho: '#6d5836', parreira: '#7a6240', pomar: '#75793f' };
for (const f of FARM.fields) if (f.kind !== 'pomar') chao('Plantação: ' + f.kind, f.x0 - 1, f.x1 + 1, f.z0 - 1, f.z1 + 1, COR[f.kind]);
chao('Caminho do sítio', -1, 128, 262.6, 266.4, '#7d6243'); chao('Caminho do pomar', -114, -9, 262.6, 266.4, '#7d6243'); chao('Caminho do moinho', 38.4, 41.6, 230, 264, '#7d6243'); chao('Terreiro', 78, 122, 236, 263, '#80664a');
// ===================== cercas e muros
m.folder = 'Campo/Sítio/Cercas';
linha('muro-pedra', 5, 268, 129, 268, [[52, 58], [84, 92]]); linha('muro-pedra', 5, 268, 5, 313); linha('cerca-campo', 5, 313.6, 129, 313.6); linha('cerca-campo', 129.6, 268, 129.6, 313); linha('cerca-campo', 61, 270, 61, 312); linha('cerca-campo', 93, 270, 93, 312);
linha('muro-pedra', -14.5, 268, -114, 268, [[24, 28], [66, 71]]); linha('muro-pedra', -14.5, 268, -14.5, 313); linha('cerca-campo', -14.5, 313.6, -114, 313.6); linha('cerca-campo', -66, 270, -66, 312); linha('cerca-campo', -114.6, 268, -114.6, 313);
linha('cerca-campo', 77, 235, 123, 235); linha('cerca-campo', 123.4, 235, 123.4, 262); linha('cerca-campo', 77, 235, 77, 262);
// ===================== casa do sítio (varanda na frente, virada para o caminho)
{
  m.folder = 'Campo/Sítio/Casa'; const c = lote(90, 246, 0), W = 11, D = 8, H = 3.3, Y = 0.55, COR = '#e9dcc0', AZ = '#39617d';
  c.box('Casa (alicerce)', 'pedra', 0, 0, -1.4, W + 0.4, 1.95, D + 0.4, PED); c.box('Casa', '', 0, 0, Y, W, H, D, COR); c.box('Casa (barrado)', 'pedra', 0, 0, Y, W + 0.08, 0.7, D + 0.08, '#a79c86', NS);
  for (const s of [-1, 1]) { c.box('Casa (telhado)', 'telhado', 0, s * 2.5, Y + H, W + 1.4, 2.3, 5, '#8a4630', { type: 'ramp', ry: s > 0 ? 180 : 0 }); c.box('Casa (empena)', '', s * (W / 2 - 0.12), 1.75, Y + H, 0.22, 1.55, 3.4, COR, { type: 'ramp', ry: 180, solid: false }); c.box('Casa (empena)', '', s * (W / 2 - 0.12), -1.75, Y + H, 0.22, 1.55, 3.4, COR, { type: 'ramp', solid: false }); }
  c.box('Varanda (piso)', 'madeira', 0, D / 2 + 1.5, -1, W + 0.4, 1.5, 3, '#8a6644'); c.box('Varanda (telhado)', 'telhado', 0, D / 2 + 1.75, Y + 2.65, W + 1.2, 0.95, 3.7, '#8a4630', { type: 'ramp', ry: 180, solid: false });
  for (const a of [-W / 2 + 0.2, -2.6, 2.6, W / 2 - 0.2]) c.box('Varanda (pilar)', 'madeira', a, D / 2 + 2.85, 0.5, 0.18, 2.7, 0.18, BRANCO()); for (const [a, w] of [[-3.95, 2.6], [3.95, 2.6]]) { c.box('Varanda (corrimão)', 'madeira', a, D / 2 + 2.85, 1.35, w, 0.09, 0.12, BRANCO(), NS); for (let i = 0; i < 6; i++) c.box('Varanda (balaústre)', 'madeira', a + (i - 2.5) * 0.42, D / 2 + 2.85, 0.5, 0.07, 0.86, 0.07, BRANCO(), NS); }
  for (let i = 0; i < 3; i++) c.box('Varanda (degrau)', 'madeira', 0, D / 2 + 3.2 + i * 0.32, 0.5 - (i + 1) * 0.2 - 0.6, 2.2, 0.72, 0.36, '#8a6644');
  c.peca('porta-nobre', 0, D / 2 + 0.12, Y, 0, { sx: 0.72, sy: 0.72, color: AZ, solid: false }); for (const a of [-3.4, 3.4]) c.peca('janela-madeira', a, D / 2 + 0.09, Y + 1.05, 0, { color: AZ, solid: false });
  for (const s of [-1, 1]) for (const b of [-2, 1.6]) c.peca('janela-madeira', s * (W / 2 + 0.09), b, Y + 1.05, s * 90, { color: AZ, solid: false }); for (const a of [-3, 0, 3]) c.peca('janela-madeira', a, -D / 2 - 0.09, Y + 1.05, 180, { color: AZ, solid: false });
  c.peca('chamine', -3.6, -1.6, Y + H + 1.1, 0, { s: 1.35, solid: false }); c.peca('banco', -3.6, D / 2 + 0.75, 0.5, 0, { solid: false }); c.peca('vaso', 1.7, D / 2 + 0.6, 0.5, 0, { s: 0.7, solid: false }); c.peca('vaso', -1.7, D / 2 + 0.6, 0.5, 0, { s: 0.7, solid: false }); c.peca('int-luz', 0, D / 2 + 1.4, Y + 2.62, 0, { s: 0.5, solid: false });
  for (const a of [-4.4, -2.2, 2.2, 4.4]) c.peca('roseira', a, D / 2 + 3.7, -0.1, 0, { color: a < 0 ? '#d8506a' : '#f0d060', solid: false }); c.peca('hera', W / 2 + 0.12, -0.2, 0, 90, { sx: 0.6, sy: 0.7, solid: false });
}
function BRANCO() { return '#efe6d2'; }
// ===================== celeiro vermelho, trator e quintal
{
  m.folder = 'Campo/Sítio/Celeiro'; const c = lote(111, 246, 0), W = 10, D = 13, H = 4.6, V = '#8c3527', B = '#efe6d2';
  c.box('Celeiro (alicerce)', 'pedra', 0, 0, -1.6, W + 0.3, 1.75, D + 0.3, PED); for (const s of [-1, 1]) c.box('Celeiro (parede)', 'madeira', s * (W / 2 - 0.12), 0, 0.1, 0.24, H, D, V); c.box('Celeiro (fundo)', 'madeira', 0, -D / 2 + 0.12, 0.1, W, H, 0.24, V); for (const s of [-1, 1]) c.box('Celeiro (frente)', 'madeira', s * (W / 2 - 1.55), D / 2 - 0.12, 0.1, 3.1, H, 0.24, V); c.box('Celeiro (verga)', 'madeira', 0, D / 2 - 0.12, 3.5, 3.9, H - 3.4, 0.24, V);
  // telhado quebrado (duas águas de cada lado)
  for (const s of [-1, 1]) { c.box('Celeiro (telhado de baixo)', 'zinco', s * (W / 2 - 1.05), 0, 0.1 + H, D + 1.2, 2.5, 2.9, '#6a6e72', { type: 'ramp', ry: s > 0 ? -90 : 90, solid: false }); c.box('Celeiro (telhado de cima)', 'zinco', s * 1.32, 0, 2.55 + H, D + 1.2, 1.15, 2.72, '#6a6e72', { type: 'ramp', ry: s > 0 ? -90 : 90, solid: false });
    for (const b of [D / 2 - 0.12, -D / 2 + 0.12]) { c.box('Celeiro (empena)', 'madeira', 0, b, 0.1 + H, W - 4.6, 2.5, 0.2, V, NS); c.box('Celeiro (empena)', 'madeira', s * (W / 2 - 1.2), b, 0.1 + H, 0.2, 2.35, 2.35, V, { type: 'ramp', ry: s > 0 ? -90 : 90, solid: false }); c.box('Celeiro (empena)', 'madeira', s * 1.3, b, 2.6 + H, 0.2, 1.05, 2.5, V, { type: 'ramp', ry: s > 0 ? -90 : 90, solid: false }); } }
  for (const s of [-1, 1]) { c.box('Celeiro (porta)', 'madeira', s * 2.95, D / 2 + 0.12, 0.15, 1.95, 3.3, 0.12, '#7a2d21', NS); for (const y of [0.2, 3.25]) c.box('Celeiro (porta, moldura)', 'madeira', s * 2.95, D / 2 + 0.2, y, 1.95, 0.2, 0.06, B, NS); for (const q of [-0.88, 0.88]) c.box('Celeiro (porta, moldura)', 'madeira', s * 2.95 + q, D / 2 + 0.2, 0.2, 0.18, 3.2, 0.06, B, NS); c.box('Celeiro (canto)', 'madeira', s * (W / 2), D / 2, 0.1, 0.26, H, 0.26, B, NS); }
  c.box('Celeiro (janela do feno)', 'madeira', 0, D / 2 + 0.02, 5.2, 1.6, 1.5, 0.12, '#2a1c14', NS); for (const q of [-0.85, 0.85]) c.box('Celeiro (moldura)', 'madeira', q, D / 2 + 0.08, 5.1, 0.16, 1.7, 0.08, B, NS); for (const y of [5.05, 6.7]) c.box('Celeiro (moldura)', 'madeira', 0, D / 2 + 0.08, y, 1.85, 0.16, 0.08, B, NS);
  for (const [a, b, r] of [[-3, -4, 0], [-2.6, -1.8, 20], [2.8, -4.2, 90], [2.9, -1.6, 80]]) c.peca('fardos', a, b, 0.15, r); c.peca('lenha', 3.4, 2, 0.15, 90, { solid: false });
  m.folder = 'Campo/Sítio/Quintal'; prop('trator', 103, 256.5, 0, 70, { color: '#b8392c' }); prop('poco', 98.5, 257.5, 0, 0, ROUND); prop('cocho', 119.5, 257, 0, 90); prop('carrinho', 100.5, 249, 0, 30, { color: '#4f7f4a', solid: false }); prop('feno', 119.8, 240.5, 0, 20, ROUND); prop('feno', 119.6, 243.2, 0, 160, ROUND); prop('feno', 119.9, 249, 0, 95, ROUND); prop('carroca', 84, 259, 0, 100); prop('lenha', 82.4, 244, 0, 90); prop('arvore', 80.5, 256, 0, 40, { s: 1.1, ...ROUND }); prop('arvore2', 98.8, 239, 0, 90, ROUND); prop('postinho', 95.5, 262, 0, 0, ROUND);
  for (let i = 0; i < 3; i++) add('Varal (poste)', 'madeira', 79.5 + i * 0, 238.5 + i * 3, 0, 0.12, 2, 0.12, { color: ESC, solid: false }); for (let i = 0; i < 2; i++) prop('varal', 79.5, 240 + i * 3, 0.55, 90, { solid: false });
}
// feno no campo colhido, espantalhos e caixas de fruta
{ m.folder = 'Campo/Sítio/Feno'; for (const [x, z] of [[18, 252], [27, 244], [14, 238], [24, 256], [60, 254], [66, 246], [57, 240], [70, 256]]) prop('feno', x, z, -0.05, rr(0, 180), ROUND); prop('espantalho', 33, 291, 0, 180, { color: '#7c4a3a', solid: false }); prop('espantalho', 77, 291, 0, 200, { color: '#3f5c7a', solid: false }); prop('espantalho', 112, 268.9, 0, 180, { color: '#6a6a3a', solid: false }); prop('trator', 11.5, 266.9, 0, 88, { color: '#3f7a45' });
  for (const [x, z, r] of [[-73, 265.4, 10], [-75.4, 265.8, 40], [-40, 266, 0]]) prop('int-caixotes', x, z, 0, r, { s: 0.6 }); prop('carroca', -80, 265, 0, 95); prop('carrinho', -44, 265.2, 0, 60, { color: '#8a4a34', solid: false }); }
// ===================== moinho: caminho de pedras, banco e canteiro
{ m.folder = 'Campo/Sítio/Moinho'; const q = FARM.mill; prop('banco', q.x + 4.6, q.z + 2.4, 0, 60); prop('lenha', q.x - 4.2, q.z + 0.6, 0, 100); prop('int-caixotes', q.x - 3.2, q.z + 3.2, 0, 20, { s: 0.6 }); prop('postinho', q.x + 2.6, q.z + 6.2, 0, 0, ROUND); for (const [a, b] of [[4.8, -1.8], [-4.8, -2], [2, -4.9], [-2.4, -4.6]]) prop('arbusto', q.x + a, q.z + b, 0, a * 50, { solid: false }); }
// ===================== estrada: postes, muretas, bancos, placa e fileira de árvores
{
  m.folder = 'Campo/Estrada'; let i = 0;
  for (let z = 134; z < 318; z += 15.5, i++) { const s = i % 2 ? 1 : -1; if (Math.abs(z - 264.5) > 5) prop('postinho', ROAD + s * 5.9, z, 0, 0, ROUND); }
  for (let z = 140; z < 316; z += 11.5) for (const s of [-1, 1]) { if (Math.abs(z - 264.5) < 6) continue; prop(z % 23 < 11.5 ? 'arvore' : 'arvore2', ROAD + s * 8 + rr(-0.4, 0.4), z + rr(-1, 1), -0.05, rr(0, 360), { s: rr(0.85, 1.1), ...ROUND }); }
  linha('muro-pedra', ROAD - 6.6, 150, ROAD - 6.6, 172); linha('muro-pedra', ROAD + 6.6, 196, ROAD + 6.6, 220); linha('cerca-campo', ROAD - 6.4, 218, ROAD - 6.4, 258); linha('cerca-campo', ROAD + 6.4, 226, ROAD + 6.4, 258);
  for (const [z, s] of [[182, 1], [236, 1], [290, -1]]) { prop('banco', ROAD + s * 6.2, z + 4, 0, s > 0 ? -90 : 90); prop('lixeira', ROAD + s * 6.2, z + 6, 0, 0, { solid: false }); }
  const p = lote(1.4, 259.6, -90); p.box('Placa (poste)', 'madeira', 0, 0, 0, 0.2, 2.6, 0.2, ESC); for (const [n, y] of [['MOINHO VELHO', 2.05], ['SÍTIO BOA TERRA', 1.53]]) { const w = 0.55 + n.length * 0.15; p.box('Placa (tábua)', 'madeira', 0, 0.12, y, w, 0.42, 0.08, '#7d5a3a', NS); p.box(n, 'letreiro', 0, 0.175, y + 0.05, w - 0.12, 0.32, 0.03, '#f3e3bd', NS); }
}
// ===================== bosques soltos pelo campo (longe de ruínas, trilhas, lagos e plantações)
{
  m.folder = 'Campo/Bosques'; const ob = m.map.objects.filter((o) => !/^cv/.test(o.id) && o.z < 340 && o.look !== 'peca-arbusto'), put = []; let n = 0;
  const livre = (x, z) => T(x, z) < 8 && Math.hypot(x, z) > 32 && Math.hypot(x, z - 78) > 58 && z < 318 && z > -430 && Math.abs(x) < 460 && Math.abs(x - ROAD) > 14 && !inForest(x, z, 1.02) && !LAKES.some((l) => Math.hypot(l.x - x, l.z - z) < l.r * 1.4) && !TRAILS.some((t) => t.pts.some((q) => Math.hypot(q[0] - x, q[1] - z) < 5)) && !MOUNTS.some((q) => Math.hypot(q.x - x, q.z - z) < q.r * 0.85) && !(x > -118 && x < 133 && z > 220) && !ob.some((o) => Math.hypot(o.x - x, o.z - z) < 4 + Math.min(20, Math.max(o.w, o.d) / 2)) && !put.some((q) => Math.hypot(q[0] - x, q[1] - z) < 4.2);
  for (let g = 0; g < 900 && n < 150; g++) { const cx = rr(-450, 450), cz = rr(-420, 310); if (!livre(cx, cz)) continue; const k = 4 + Math.floor(R() * 6), alto = R() < 0.3; for (let i = 0; i < k; i++) { const a = rr(0, 6.283), r = Math.sqrt(R()) * 13, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (!livre(x, z)) continue; put.push([x, z]); n++; prop(alto ? 'cipreste' : R() < 0.6 ? 'arvore' : 'arvore2', x, z, -0.06, rr(0, 360), { s: rr(0.9, 1.35), ...ROUND }); } }
}
m.grava();
