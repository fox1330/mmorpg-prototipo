// ---------------------------------------------------------------------------
// Ampliação da cidade: Jardim Áureo (bairro rico, a oeste) e Baixada (bairro pobre, a sudeste).
//   node tools/bairros.mjs      refaz SÓ as peças "ba..."; o resto do mapa não é tocado. Pode rodar de novo.
// Medidas dos bairros em src/world/relief.js (RICH, POOR). Peças prontas: src/look/props*.js.
// As ruas são a continuação das ruas da cidade (z 382, 428, 474, 520, 566); as casas ficam em fileiras coladas, como quarteirões.
// Cada casa é montada num "lote" com coordenadas próprias: a = para o lado, b = para a frente (rua).
// ---------------------------------------------------------------------------
import { abre, sorteio, NS } from './lib-mapa.mjs';
import { RICH, POOR } from '../src/world/relief.js';
const m = abre('ba', 'bairros'), { add, prop } = m, R = sorteio(4242), pick = (a) => a[Math.floor(R() * a.length)], rr = (a, b) => a + R() * (b - a);
const G0 = 0.22;
// lote: giro em graus (0 = frente para +z)
function lote(x, z, giro, y0 = 0) {
  const t = (giro * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), W = (a, b) => [x + a * c + b * s, z - a * s + b * c];
  return {
    W, box: (nome, look, a, b, y, w, h, d, color, o = {}) => { const [X, Z] = W(a, b); return add(nome, look, X, Z, y0 + y, w, h, d, { color, ...o, ry: giro + (o.ry || 0) }); },
    cil: (nome, look, a, b, y, w, h, color, o = {}) => { const [X, Z] = W(a, b); return add(nome, look, X, Z, y0 + y, w, h, w, { type: 'cylinder', color, ...o, ry: giro }); },
    bola: (nome, look, a, b, y, w, h, color, o = {}) => { const [X, Z] = W(a, b); return add(nome, look, X, Z, y0 + y, w, h, w, { type: 'sphere', color, ...o }); },
    rampa: (nome, look, a, b, y, w, h, d, color, ry = 0, o = {}) => { const [X, Z] = W(a, b); return add(nome, look, X, Z, y0 + y, w, h, d, { type: 'ramp', color, ...o, ry: giro + ry }); },
    peca: (id, a, b, y = 0, ry = 0, o = {}) => { const [X, Z] = W(a, b); return prop(id, X, Z, y0 + y, giro + ry, o); },
  };
}
const chao = (nome, look, x0, x1, z0, z1, h, color, y = 0) => add(nome, look, (x0 + x1) / 2, (z0 + z1) / 2, y, x1 - x0, h, z1 - z0, { type: 'floor', color, solid: h > 0.12 });
const ROUND = { type: 'cylinder' };
// peça de parede: lado 0 frente, 1 direita, 2 fundo, 3 esquerda; u = posição ao longo da parede, F = distância do centro até a parede
const parede = (L, id, lado, u, F, y, o = {}) => { const [a, b] = [[u, F], [F, u], [u, -F], [-F, u]][lado], ry = [0, 90, 180, -90][lado], q = (o.out || 0.15); return L.peca(id, a + (lado === 1 ? q : lado === 3 ? -q : 0), b + (lado === 0 ? q : lado === 2 ? -q : 0), y, ry, { ...NS, ...o, out: undefined }); };
// n peças iguais ao longo da parede
const fila = (L, id, lado, n, larg, F, y, o = {}) => { for (let i = 0; i < n; i++) parede(L, id, lado, (o.u0 || 0) + ((i + 0.5) / n - 0.5) * larg, F, y, { ...o, u0: undefined }); };
// peça de 3 m repetida e esticada para cobrir um trecho (gradil, balaústre): de (a0,b0) até (a1,b1)
function trecho(L, id, a0, b0, a1, b1, y, o = {}) { const C = Math.hypot(a1 - a0, b1 - b0), n = Math.max(1, Math.round(C / 3)), ry = (-Math.atan2(b1 - b0, a1 - a0) * 180) / Math.PI; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; L.peca(id, a0 + (a1 - a0) * t, b0 + (b1 - b0) * t, y, ry, { sx: C / n / 3, ...o }); } }

// =========================================================== JARDIM ÁUREO
const PEDRA = '#d9d0bd', CREME = ['#efe6d2', '#e8cfae', '#d9c4b8', '#c6d0cc', '#ecd9a8', '#e3b9a0', '#d5d8dc', '#e6dfd2'], OURO = '#c9a24a', ARD = ['#4a525c', '#3f4650', '#5a4a44', '#47555a'], CERCA = '#3f5f2c', BRANCO = '#f1f0ec', ROSA = ['#d8486a', '#f0e6ea', '#f0b84a', '#c8385a', '#e88a9a'], CARRO = ['#17181b', '#e9eaec', '#5a1216', '#1d2a44', '#c9b27a', '#3a4a42'];
const RUAX = [-190, -290], AVZ = 474, AW = 14, SW = 9, TRAV = [382, 428, 520, 566], MOS = '#e9e4d8', LX = -148;
{
  const { x0, x1, z0, z1 } = RICH; m.folder = 'Cidade/Jardim Áureo/Ruas';
  chao('Gramado do bairro', 'grama', x0 + 2, -150, z0 + 2, z1 - 2, 0.05, '#7fa24a', -0.03);
  chao('Avenida', 'asfalto', x0 + 9, LX, AVZ - AW / 2, AVZ + AW / 2, 0.06, '#45474c', -0.02);
  for (const x of RUAX) { const s = x === -190; chao('Rua', 'asfalto', x - SW / 2, x + SW / 2, z0 + (s ? 1 : 4), AVZ - AW / 2, 0.06, '#45474c', -0.02); chao('Rua', 'asfalto', x - SW / 2, x + SW / 2, AVZ + AW / 2, s ? z1 + 4.5 : z1 - 4, 0.06, '#45474c', -0.02); for (const [a, b] of [[z0 + 14, AVZ - 14], [AVZ + 14, z1 - 10]]) chao('Faixa', 'pintura', x - 0.08, x + 0.08, a, b, 0.02, '#e4dfd2', 0.035); }
  // travessas: as ruas leste-oeste da cidade continuam até a Rua dos Ipês (x = -190)
  for (const z of TRAV) { chao('Travessa', 'asfalto', -190 + SW / 2, LX, z - SW / 2, z + SW / 2, 0.06, '#45474c', -0.02); chao('Faixa', 'pintura', -182, -153, z - 0.08, z + 0.08, 0.02, '#e4dfd2', 0.035); chao('Faixa de pedestres', 'zebra2', -184, -181, z - SW / 2, z + SW / 2, 0.02, '#e4dfd2', 0.035); }
  for (const z of [464.5, 483.5]) for (const x of RUAX) chao('Faixa de pedestres', 'zebra', x - SW / 2, x + SW / 2, z - 1.5, z + 1.5, 0.02, '#e4dfd2', 0.035);
  // canteiro no meio da avenida: palmeiras imperiais, roseiras e postes
  for (const [a, b] of [[-322, -298], [-282, -259], [-221, -198], [-182, -156]]) {
    chao('Canteiro', 'calcada', a, b, AVZ - 1.3, AVZ + 1.3, 0.3, PEDRA); chao('Canteiro (terra)', 'grama', a + 0.35, b - 0.35, AVZ - 0.95, AVZ + 0.95, 0.08, '#6d8a3a', 0.25);
    const n = Math.floor((b - a) / 7.5); for (let i = 0; i < n; i++) { const x = a + ((i + 0.5) / n) * (b - a); prop('palmeira', x, AVZ, 0.28, x * 47, { s: 0.95 + (i % 3) * 0.06, ...ROUND }); } for (let x = a + 1.8; x < b - 1; x += 3) if (n) prop('roseira', x, AVZ, 0.26, (x * 90) % 14, { ...NS, color: pick(ROSA) });
  }
  // rotatória com fonte
  const cx = -240; add('Rotatória', 'asfalto', cx, AVZ, -0.015, 34, 0.062, 34, { ...ROUND, color: '#45474c', solid: false });
  add('Fonte (base)', 'mosaico', cx, AVZ, 0, 17, 0.24, 17, { ...ROUND, color: MOS }); add('Fonte (borda)', 'pedra', cx, AVZ, 0.2, 10, 0.9, 10, { ...ROUND, color: PEDRA }); add('Fonte (friso)', 'pedra', cx, AVZ, 0.98, 10.5, 0.16, 10.5, { ...ROUND, color: '#c9bfa8' }); add('Fonte (água)', 'agua', cx, AVZ, 1.08, 9.2, 0.12, 9.2, { ...ROUND, color: '#5fb4d6', solid: false });
  add('Fonte (coluna)', 'pedra', cx, AVZ, 1, 1.4, 2.4, 1.4, { ...ROUND, color: PEDRA }); add('Fonte (taça)', 'pedra', cx, AVZ, 3.2, 4.6, 0.4, 4.6, { ...ROUND, color: PEDRA }); add('Fonte (água)', 'agua', cx, AVZ, 3.56, 4.1, 0.08, 4.1, { ...ROUND, color: '#7fcdea', solid: false });
  add('Fonte (pilar)', 'pedra', cx, AVZ, 3.6, 0.7, 1.7, 0.7, { ...ROUND, color: PEDRA }); add('Fonte (esfera de ouro)', 'metal', cx, AVZ, 5.2, 1.5, 1.5, 1.5, { type: 'sphere', color: '#e0b24a' });
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + 0.26, X = cx + Math.cos(a) * 7.4, Z = AVZ + Math.sin(a) * 7.4; if (i % 3 === 1) prop('urna', X, Z, 0.24, 0, { ...ROUND }); else prop('roseira', X, Z, 0.24, -a * 57.3 + 90, { ...NS, color: ROSA[i % 5] }); }
  // mirante no fim da avenida
  m.folder = 'Cidade/Jardim Áureo/Mirante'; const M = lote(-329.5, AVZ, 90); chao('Mirante', 'mosaico', -333, -326, 463, 485, G0, MOS); trecho(M, 'balaustrada', -10.8, -3.2, 10.8, -3.2, G0); for (const s of [-1, 1]) { trecho(M, 'balaustrada', s * 10.8, -3.2, s * 10.8, 3.2, G0); M.peca('banco', s * 5, -1.8, G0, 0); M.peca('urna', s * 8.4, -1.6, G0, 0, ROUND); M.peca('cipreste', s * 9.4, 2, G0, 0, ROUND); } M.peca('estatua', 0, -0.6, G0, 0, { s: 1.25 });
  // portal de entrada do bairro (lado da cidade)
  m.folder = 'Cidade/Jardim Áureo/Portal';
  for (const s of [-1, 1]) { const z = AVZ + s * 9.6; add('Portal (base)', 'pedra', -150, z, 0, 3.4, 1.4, 3.4, { color: '#c9bfa8' }); add('Portal (pilar)', 'pedra', -150, z, 1.4, 2.7, 6.8, 2.7, { color: PEDRA }); add('Portal (capitel)', 'pedra', -150, z, 8.2, 3.6, 0.7, 3.6, { color: '#c9bfa8' }); add('Portal (esfera)', 'metal', -150, z, 8.9, 1.7, 1.7, 1.7, { type: 'sphere', color: '#e0b24a' }); for (const q of [-1, 1]) prop('coluna-nobre', -150 + q * 1.75, z - s * 0.4, 1.4, 0, { s: 0.7, sy: 1.6, ...NS }); prop('urna', -146.8, z, 0, 0, { ...ROUND, s: 1.2 }); prop('hera', -150, z + s * 1.5, 1.2, s > 0 ? 0 : 180, { ...NS, sx: 0.62, sy: 1.1 }); }
  add('Portal (viga)', 'pedra', -150, AVZ, 7.2, 1.6, 1.4, 17, { color: PEDRA }); add('Portal (cornija)', 'pedra', -150, AVZ, 8.6, 2.2, 0.35, 16.4, { color: '#c9bfa8' }); add('JARDIM ÁUREO', 'letreiro', -149.14, AVZ, 7.42, 0.06, 0.95, 9, { color: '#ffe2a0', solid: false }); add('BOA VIAGEM', 'letreiro', -150.86, AVZ, 7.48, 0.06, 0.8, 7, { color: '#ffe2a0', solid: false });
  // calçadas de pedra portuguesa, postes e árvores
  m.folder = 'Cidade/Jardim Áureo/Calçadas';
  for (const s of [-1, 1]) { const z = AVZ + s * (AW / 2 + 1.5); for (const [a, b] of [[-326, -294.5], [-285.5, -259], [-221, -194.5]]) { chao('Calçada', 'mosaico', a, b, z - 1.5, z + 1.5, G0, MOS); for (let x = a + 4; x < b; x += 13) prop('poste', x, z - s * 0.9, G0, 90, ROUND); } }
  for (const x of RUAX) for (const s of [-1, 1]) for (const [a, b] of [[z0 + 4, AVZ - AW / 2 - 3], [AVZ + AW / 2 + 3, z1 - 4]]) { if (x === -190 && s > 0) continue; const X = x + s * (SW / 2 + 1.1); chao('Calçada', 'mosaico', X - 1.1, X + 1.1, a, b, G0, MOS); for (let z = a + 6; z < b; z += 19) { prop('postinho', X - s * 0.6, z, G0, 0, ROUND); prop('arvore', X - s * 0.2, z + 9, 0.1, z * 9, { s: 0.8, ...ROUND, color: '#f6ffe8' }); } }
  // um quarteirão inteiro calçado por vez (como na cidade)
  for (const [a, b] of [[386.5, 423.5], [432.5, 467], [481, 515.5], [524.5, 561.5]]) { chao('Calçada', 'mosaico', -185.5, -150, a, b, G0, MOS); for (let z = a + 5; z < b - 2; z += 11.5) { prop(z % 23 < 11 ? 'postinho' : 'arvore2', -184.5, z, G0, z * 7, { s: 0.9, ...ROUND }); } }
  for (const z of TRAV.slice(0, 3)) for (const x of [-178, -166, -156]) prop('postinho', x, z - 5.6 + (z === 382 ? 11.2 : 0), G0, 0, ROUND);
  for (const [x, z, r, k] of [[-187, 400, 0, 'suv'], [-193, 441, 180, 'carro'], [-187, 498, 0, 'carro'], [-287, 414, 0, 'suv'], [-293, 508, 180, 'carro'], [-287, 548, 0, 'carro'], [-210, 479.4, 90, 'suv'], [-270, 468.8, -90, 'carro'], [-187, 545, 0, 'suv'], [-187, 451, 0, 'carro'], [-166, 431, 90, 'carro'], [-172, 523, 90, 'carro'], [-162, 379, -90, 'suv'], [-193, 536, 180, 'taxi']]) prop(k, x, z, 0.04, r, { color: pick(CARRO) });
}
// ---------- sobrado: fachada estreita, colada nas vizinhas, com loja ou entrada no térreo e mansarda ----------
let nk = 0;
function sobrado(x, z, giro, w, d, { n = 3, loja = null, pontas = [], fundo = true } = {}) {
  m.folder = `Cidade/Jardim Áureo/Sobrado ${++nk}`; const L = lote(x, z, giro, G0), f = d / 2, cor = pick(CREME), tel = pick(ARD), T = 3.9, A = 3.35, H = T + (n - 1) * A, c = Math.max(2, Math.round(w / 3.1)), W2 = w - 1.2;
  L.box('Térreo', 'pedra', 0, 0, 0, w, T, d, '#e2d9c6'); L.box('Andares', '', 0, 0, T, w, H - T, d, cor); L.box('Soco', 'pedra', 0, 0, 0, w, 0.7, d + 0.3, '#b9ae98', NS);
  L.box('Cornija', 'pedra', 0, 0, T - 0.12, w, 0.3, d + 0.55, PEDRA, NS); if (n > 2) L.box('Friso', 'pedra', 0, 0, T + A - 0.05, w, 0.16, d + 0.3, PEDRA, NS); L.box('Cornija', 'pedra', 0, 0, H - 0.1, w, 0.2, d + 0.6, '#cfc4ae', NS); L.box('Cornija', 'pedra', 0, 0, H + 0.1, w, 0.3, d + 1.1, PEDRA);
  for (const s of [-1, 1]) L.box('Pilastra', 'pedra', s * (w / 2 - 0.21), f - 0.15, T, 0.46, H - T, 0.55, PEDRA, NS);
  // térreo
  if (loja) { L.box('Vitrine', 'vitrine', 0, f, 0.5, w - 1.6, 2.5, 0.24, '#d8c8a8', NS); L.box('Letreiro (fundo)', 'metal', 0, f + 0.12, 3.05, w - 1.2, 0.72, 0.24, pick(['#1f3a34', '#4a1a22', '#1d2a44', '#2a2420']), NS); L.box(loja, 'letreiro', 0, f + 0.27, 3.14, Math.min(w - 2, loja.length * 0.5), 0.54, 0.05, '#ffe2a0', NS); for (const s of [-1, 1]) { parede(L, 'toldo', 0, s * w * 0.24, f, 2.25, { sx: (w * 0.46) / 4.4, color: pick(['#1f4f45', '#7a1f2a', '#1f3f6a', '#b98a3a']), out: 0.62 }); L.peca('vaso', s * (w / 2 - 0.6), f + 0.7, 0, 0, { ...NS, s: 0.9 }); } }
  else { const p = pick([-1, 0, 1]) * (w / 2 - 2.2) * (c > 2 ? 1 : 0.6); parede(L, 'porta-nobre', 0, p, f, 0.06, { out: 0.12 }); for (let i = 0; i < c; i++) { const u = ((i + 0.5) / c - 0.5) * W2; if (Math.abs(u - p) > 2.1) parede(L, 'janela-arco', 0, u, f, 0.62, { s: 0.86 }); } }
  // andares: janelas de pedra, sacadas e floreiras
  const sc = Math.floor(R() * 3); for (let k = 1; k < n; k++) { const y = T + (k - 1) * A + 0.42; fila(L, 'janela-nobre', 0, c, W2, f, y, { s: k > 1 ? 0.86 : 0.94 }); if (sc === 0 && k === 1) fila(L, 'sacada', 0, c, W2, f, y - 0.1, { s: 0.9, out: 0.34 }); else if (sc === 1) parede(L, 'sacada', 0, c % 2 ? 0 : -W2 / c / 2, f, y - 0.1, { s: 0.95, out: 0.36 }); else if (k === 2 || sc === 2) fila(L, 'floreira', 0, c, W2, f, y - 0.02, { out: 0.3 }); if (fundo) fila(L, 'janela-madeira', 2, c, W2, f, y + 0.2, { s: 1.15, out: 0.1, color: pick(['#3f5a4a', '#e8e4da', '#5a4a3a']) }); }
  if (fundo) parede(L, 'porta-ferro', 2, 0, f, 0, { out: 0.07, color: '#5a4a3a' });
  // mansarda com água-furtada, balaústres e chaminé
  const y = H + 0.4, hm = 2.5; L.rampa('Telhado', 'telhado', 0, f - 0.85, y, w, hm, 1.7, tel, 180); L.rampa('Telhado', 'telhado', 0, -f + 0.85, y, w, hm, 1.7, tel, 0); L.box('Sótão', '', 0, 0, y, w, hm, d - 3.4, cor); L.rampa('Telhado', 'telhado', 0, (d - 3.4) / 4 + 0.1, y + hm, w, 0.9, (d - 3.4) / 2 + 0.2, tel, 180); L.rampa('Telhado', 'telhado', 0, -(d - 3.4) / 4 - 0.1, y + hm, w, 0.9, (d - 3.4) / 2 + 0.2, tel, 0);
  const nd = c > 2 ? 2 : 1; for (let i = 0; i < nd; i++) L.peca('mansarda', ((i + 0.5) / nd - 0.5) * W2, f - 1.0, y + 0.25, 0, { ...NS, color: cor }); if (R() < 0.55) trecho(L, 'balaustrada', -w / 2 + 0.1, f + 0.28, w / 2 - 0.1, f + 0.28, y - 0.02, { ...NS, s: 0.8 });
  L.peca('chamine', w * 0.32 * pick([-1, 1]), -0.6, y + hm + 0.2, 0, { ...NS, s: 1.6 });
  for (const lado of pontas) { for (let k = 1; k < n; k++) fila(L, 'janela-nobre', lado, 2, d - 3, w / 2, T + (k - 1) * A + 0.42, { s: 0.86 }); fila(L, 'janela-arco', lado, 2, d - 3, w / 2, 0.62, { s: 0.86 }); }
  if (pontas.length && R() < 0.7) parede(L, 'hera', pontas[0], 0, w / 2, 0, { sy: 1.5, sx: 1.2 }); else if (R() < 0.3) parede(L, 'hera', 0, -w / 2 + 1.3, f, 0, { sx: 0.6, sy: 1.6 }); parede(L, 'tubo', 0, w / 2 - 0.62, f, 0.1, { sy: (H - 0.2) / 12, out: 0.12, color: '#3a3f44' });
}
{
  const LJ = ['CONFEITARIA', 'JOALHERIA', 'FLORES', 'ALFAIATE', 'LIVRARIA', 'CAFÉ ÁUREO', 'ANTIQUÁRIO', 'PERFUMES']; let q = 0;
  // fileira ao longo de uma rua norte-sul: x = eixo das casas, giro -90 olha para oeste e 90 para leste
  const rua = (x, giro, d, z0, z1, n, lojas, o = {}) => { const w = (z1 - z0) / n; for (let i = 0; i < n; i++) { const z = z0 + (i + 0.5) * w, p = []; if (i === 0) p.push(giro < 0 ? 3 : 1); if (i === n - 1) p.push(giro < 0 ? 1 : 3); sobrado(x, z, giro, w, d, { n: 2 + ((i * 2 + q) % 2) + (i === 1 ? 1 : 0), loja: lojas.includes(i) ? LJ[q++ % LJ.length] : null, pontas: p, ...o }); } };
  rua(-177, -90, 11, 389.5, 420.5, 3, [0]); rua(-178.4, -90, 8.4, 436, 464, 3, [1, 2], { fundo: false }); rua(-177, -90, 11, 484.5, 512.5, 3, [0, 2]); rua(-158.6, 90, 11, 484.5, 512.5, 3, [0, 1]); rua(-177, -90, 11, 527.5, 558.5, 3, [1]); rua(-158.6, 90, 11, 527.5, 558.5, 3, [0, 2]);
  // pátios arborizados entre as fileiras
  m.folder = 'Cidade/Jardim Áureo/Pátios';
  for (const [z0, z1] of [[486, 511], [529, 557]]) { chao('Jardim do pátio', 'grama', -170.6, -165, z0, z1, 0.05, '#7a9a4a', G0); for (let z = z0 + 3; z < z1; z += 6.5) { prop(z % 13 < 6.5 ? 'arvore2' : 'cipreste', -167.8, z, G0, z * 31, { s: 0.85, ...ROUND }); prop('roseira', -170, z + 3, G0, 90, { ...NS, color: pick(ROSA) }); } prop('banco', -165.6, (z0 + z1) / 2, G0, -90); }
  // pracinha da esquina com a cidade
  m.folder = 'Cidade/Jardim Áureo/Pracinha'; const P = lote(-160.5, 394, 0, G0); P.cil('Canteiro redondo', 'pedra', 0, 0, 0, 5, 0.45, PEDRA); P.cil('Canteiro (grama)', 'grama', 0, 0, 0.42, 4.5, 0.06, '#7a9a4a', NS); P.peca('estatua', 0, 0, 0.45, 0); for (let i = 0; i < 6; i++) { const a = i * 1.047; P.peca('roseira', Math.cos(a) * 1.6, Math.sin(a) * 1.6, 0.44, -a * 57.3 + 90, { ...NS, s: 0.62, color: ROSA[i % 5] }); } for (const s of [-1, 1]) { P.peca('banco', s * 4.4, 0, 0, s * -90); P.peca('arvore', s * 7, -4, -0.1, s * 40, { s: 0.85, ...ROUND }); P.peca('arvore2', s * 7, 4.6, -0.1, s * 70, { s: 0.85, ...ROUND }); P.peca('mesa', s * 3.6, 5, 0, s * 20, { color: '#1f4f45' }); } P.peca('lixeira', 4.4, 1.9, 0, 0); P.peca('jornal', -7.4, 0.6, 0, 90, { s: 0.9 });
  // fim do viaduto: mureta com jardim suspenso
  m.folder = 'Cidade/Jardim Áureo/Viaduto'; add('Pilar', 'concreto', -148.6, 520, 0, 1.6, 13, 3.2, { color: '#a3a19b' }); add('Mureta', 'concreto', -149.9, 520, 14.3, 0.4, 1.3, 11, { color: '#a3a19b' }); for (const q of [-3.4, 0, 3.4]) prop('hera', -150.1, 520 + q, 10.4, -90, { ...NS, sx: 0.9 }); for (const q of [-3, 0, 3]) prop('jardineira', -148.9, 520 + q, 14.3, 90, {});
}
// ---------- casas com jardim, a oeste ----------
const TOPO = (L, a, b, k = 1) => { const r = R(); if (r < 0.4) L.peca('urna', a, b, 0, 0, { ...ROUND, s: k }); else L.peca('cipreste', a, b, 0, a * 40, { ...ROUND, s: 0.62 * k }); };
function jardim(L, W, D, gate = 4.4) { // gradil com lanças na frente, cerca viva nos lados, portão, roseiras
  const f = D / 2, s = W / 2;
  for (const q of [-1, 1]) {
    L.box('Cerca viva', 'folhas', q * s, 0, 0, 0.9, 1.9, D, CERCA); const lw = s - gate / 2; L.box('Mureta', 'pedra', q * (gate / 2 + lw / 2), f, 0, lw, 0.6, 0.5, PEDRA); trecho(L, 'gradil', q * (gate / 2 + 0.6), f, q * (s - 0.3), f, 0.58); for (let a = gate / 2 + 2.2; a < s - 1.4; a += 2.9) L.peca('roseira', q * a, f - 1, 0, 0, { ...NS, color: pick(ROSA) });
    L.box('Portão (pilar)', 'pedra', q * (gate / 2 + 0.2), f, 0, 0.9, 2.6, 0.9, PEDRA); L.box('Portão (capitel)', 'pedra', q * (gate / 2 + 0.2), f, 2.6, 1.15, 0.2, 1.15, '#c9bfa8', NS); L.bola('Portão (luz)', 'int-parede', q * (gate / 2 + 0.2), f, 2.78, 0.55, 0.55, '#ffdf9a', NS);
  }
  L.box('Cerca viva', 'folhas', 0, -f, 0, W, 1.9, 0.9, CERCA);
}
function classica(x, z, giro, W, D) { // casarão: pórtico com colunas, cantaria, mansarda e jardim francês
  const L = lote(x, z, giro, 0), w = Math.min(W - 8, 19), d = Math.min(D - 15, 12), cb = -(D / 2 - d / 2 - 4), h = 7.9, y = 0.6, cor = pick(CREME), tel = pick(ARD), f = cb + d / 2, C = lote(...L.W(0, cb), giro, 0);
  jardim(L, W, D); L.box('Caminho', 'mosaico', 0, (D / 2 + f + 3) / 2, 0, 3.4, 0.08, D / 2 - f - 3, MOS, NS);
  L.box('Embasamento', 'pedra', 0, cb, 0, w + 1, y, d + 1, '#c9bfa8'); L.box('Casarão', '', 0, cb, y, w, h, d, cor); for (const p of [-1, 1]) for (const q of [-1, 1]) L.box('Cunhal', 'pedra', p * (w / 2 - 0.3), cb + q * (d / 2 - 0.3), y, 0.9, h, 0.9, PEDRA); L.box('Cornija', 'pedra', 0, cb, y + 3.8, w + 0.6, 0.3, d + 0.6, PEDRA, NS); L.box('Cornija', 'pedra', 0, cb, y + h - 0.3, w + 0.9, 0.3, d + 0.9, '#cfc4ae', NS); L.box('Cornija', 'pedra', 0, cb, y + h, w + 1.4, 0.3, d + 1.4, PEDRA);
  for (const u of [-1, 1]) for (const k of [0.36, 0.2]) { parede(C, 'janela-arco', 0, u * w * k * (k < 0.3 ? 1.06 : 1), d / 2, y + 0.5, {}); parede(C, 'janela-nobre', 0, u * w * k * (k < 0.3 ? 1.06 : 1), d / 2, y + 4.3, {}); } parede(C, 'janela-nobre', 0, 0, d / 2, y + 4.4, {}); fila(C, 'janela-arco', 2, 5, w - 2, d / 2, y + 0.5); fila(C, 'janela-nobre', 2, 5, w - 2, d / 2, y + 4.3); for (const l of [1, 3]) { fila(C, 'janela-arco', l, 3, d - 1.6, w / 2, y + 0.5); fila(C, 'janela-nobre', l, 3, d - 1.6, w / 2, y + 4.3); }
  const t = y + h + 0.3; for (const q of [1, -1]) { L.rampa('Telhado', 'telhado', 0, cb + q * (d / 2 - 1), t, w + 0.6, 2.7, 2.4, tel, q > 0 ? 180 : 0); L.rampa('Telhado', 'telhado', 0, cb + q * (d - 4.2) / 4, t + 2.7, w + 0.6, 1, (d - 4.2) / 2 + 0.1, tel, q > 0 ? 180 : 0); } L.box('Sótão', '', 0, cb, t, w, 2.7, d - 4.2, cor); for (const p of [-6, -2.6, 2.6, 6]) L.peca('mansarda', (p * w) / 19, f - 0.9, t + 0.25, 0, { ...NS, color: cor }); for (const p of [-1, 1]) L.peca('chamine', p * (w / 2 - 1.4), cb, t + 1.4, 0, { ...NS, s: 2 }); for (const p of [-1, 1]) parede(C, 'janela-nobre', p > 0 ? 1 : 3, 0, w / 2, t + 0.1, { s: 0.8 });
  // pórtico
  L.box('Degrau', 'pedra', 0, f + 2.2, 0, 7.6, 0.3, 3.8, PEDRA); L.box('Varanda', 'pedra', 0, f + 1.5, 0, 7, y, 3, PEDRA); for (const p of [-2.9, -1.2, 1.2, 2.9]) L.peca('coluna-nobre', p, f + 2.4, y, 0, { s: 0.68, sy: 1.3, ...ROUND }); L.box('Entablamento', 'pedra', 0, f + 1.6, y + 5.3, 7.4, 0.6, 3.1, '#e6dcc8'); for (const q of [-1, 1]) L.rampa('Frontão', 'pedra', q * 1.9, f + 1.6, y + 5.9, 3.3, 1.5, 3.8, '#e6dcc8', q * -90); parede(C, 'porta-nobre', 0, 0, d / 2, y, {});
  for (const p of [-1, 1]) { TOPO(L, p * 3, D / 2 - 3.6); TOPO(L, p * 3, f + 6, 1.2); L.peca('arvore', p * (W / 2 - 3.4), D / 2 - 6, 0, p * 40, { s: 0.85, ...ROUND }); for (const a of [4.6, 7.2]) L.peca('roseira', p * a, f + 0.9, 0, 0, { ...NS, color: pick(ROSA) }); L.box('Tapete de flores', 'folhas', p * 6.4, D / 2 - 7.4, 0, 4.6, 0.3, 5, '#5f8038', NS); L.peca('urna', p * 6.4, D / 2 - 7.4, 0.1, 0, { ...ROUND, s: 1.1 }); parede(C, 'hera', p > 0 ? 1 : 3, p * 3, w / 2, 0.3, { sy: 1.2 }); }
  L.peca('banco', 6, f + 3.4, 0, 0); L.peca('suv', -(W / 2 - 3), D / 2 - 5.8, 0.02, 0, { color: pick(CARRO) });
}
function moderna(x, z, giro, W, D) { // casa moderna: volumes brancos, vidro, ripado, pedra e piscina
  const L = lote(x, z, giro, 0), w = Math.min(W - 7, 20), d = 10, cb = -(D / 2 - d / 2 - 4), f = cb + d / 2, mad = pick(['#8a5a34', '#6a4630', '#a8744a']), C = lote(...L.W(w * 0.1, cb + 0.6), giro, 0);
  jardim(L, W, D, 5); L.box('Laje', 'concreto', 0, cb + 1, 0, w + 2, 0.4, d + 4, '#cfccc4'); L.box('Térreo', '', -w * 0.14, cb, 0.4, w * 0.72, 3.4, d, BRANCO); L.box('Muro de pedra', 'pedra', -w * 0.5 - 0.3, cb + 0.8, 0.4, 0.7, 4.6, d + 2, '#a89a86'); L.box('Garagem', '', w * 0.36, cb - 1, 0.4, w * 0.28, 3.1, d - 2, '#d5d2ca'); L.box('Portão da garagem', 'madeira', w * 0.36, f - 1.9, 0.4, w * 0.23, 2.6, 0.14, mad, NS);
  L.box('Vidro da sala', 'vidro-azul', -w * 0.2, f + 0.02, 0.6, w * 0.44, 2.9, 0.14, '#9cc4dc', NS); for (let i = 0; i <= 4; i++) L.box('Caixilho', 'metal', -w * 0.2 + (i / 4 - 0.5) * w * 0.44, f + 0.05, 0.6, 0.1, 2.9, 0.2, '#22252a', NS); L.box('Porta', 'madeira', w * 0.12, f, 0.4, 1.4, 2.7, 0.24, mad, NS);
  L.box('Laje do andar', 'concreto', w * 0.06, cb + 1.2, 3.8, w * 0.84, 0.35, d + 2.6, '#e2dfd8'); L.box('Andar de cima', '', w * 0.1, cb + 0.6, 4.15, w * 0.62, 3.1, d - 1, BRANCO); L.box('Vidro do quarto', 'vidro-azul', w * 0.1, cb + 0.6 + (d - 1) / 2 + 0.02, 4.4, w * 0.5, 2.4, 0.14, '#9cc4dc', NS); for (let i = 0; i < 9; i++) L.box('Ripa', 'madeira', w * 0.1 + w * 0.31 + 0.06, cb + 0.6 + (i / 8 - 0.5) * (d - 1.6), 4.15, 0.12, 3.1, 0.3, mad, NS);
  L.box('Cobertura', 'concreto', w * 0.1, cb + 1.2, 7.25, w * 0.7, 0.35, d + 2, '#e2dfd8'); L.box('Friso de luz', 'int-parede', w * 0.1, cb + 1.2 + (d + 2) / 2, 7.3, w * 0.66, 0.12, 0.06, '#ffe6b8', NS); L.box('Placas solares', 'vidro', w * 0.1, cb, 7.62, w * 0.4, 0.1, 4, '#1c2a44', NS); L.box('Guarda-corpo', 'vidro-azul', w * 0.06, cb + 1.2 + (d + 2.6) / 2 - 0.1, 4.15, w * 0.8, 0.95, 0.08, '#bcd8e6', NS);
  fila(C, 'janela-madeira', 3, 2, d - 3, w * 0.31, 5, { s: 1.2, color: '#3a3d42', out: 0.1 }); fila(C, 'janela-madeira', 2, 4, w * 0.56, (d - 1) / 2, 5, { s: 1.2, color: '#3a3d42', out: 0.1 }); for (const a of [-0.36, -0.1, 0.14]) L.peca('jardineira', w * a, cb + 1.2 + d / 2 + 0.6, 4.15, 0, { ...NS, s: 0.8 });
  const pb = f + 6.2; L.box('Deque', 'madeira', -w * 0.2, pb, 0, 11, 0.24, 7.2, mad); L.box('Piscina (borda)', 'calcada', -w * 0.2, pb, 0.2, 8.6, 0.16, 4.8, '#e8e4da'); L.box('Piscina', 'agua', -w * 0.2, pb, 0.3, 7.8, 0.1, 4, '#4fc4e6', NS); for (const p of [-1, 1]) { L.box('Espreguiçadeira', '', -w * 0.2 + p * 1.6, pb + 3, 0.24, 0.8, 0.3, 1.9, '#f4f2ec'); L.box('Encosto', '', -w * 0.2 + p * 1.6, pb + 2.2, 0.5, 0.8, 0.5, 0.14, '#f4f2ec', NS); } L.peca('mesa', w * 0.14, pb, 0.05, 0); L.peca('palmeira', -W / 2 + 2.4, pb + 3, 0, 0, { ...ROUND, s: 0.85 }); L.peca('palmeira', -W / 2 + 2, pb - 4.5, 0, 80, { ...ROUND, s: 0.72 });
  L.box('Entrada de carro', 'mosaico', w * 0.36, (D / 2 + f - 2) / 2, 0, 4.6, 0.08, D / 2 - f + 2, MOS, NS); L.peca('carro', w * 0.36, f + 3.4, 0.06, 180, { color: pick(['#8a1518', '#17181b', '#d8b23a']) }); L.peca('arvore2', W / 2 - 2.2, cb + 9, 0, 60, { s: 0.9, ...ROUND }); for (const p of [-1, 1]) TOPO(L, p * (W / 2 - 1.8), D / 2 - 2.6);
}
[[395.6, 28.6], [423.6, 27], [451, 27.4], [496.4, 26], [522.6, 26], [548.8, 26]].forEach(([z, W], i) => { m.folder = `Cidade/Jardim Áureo/Casa ${i + 1}`; (i % 2 ? moderna : classica)(-315, z, 90, W, 35); });

const jan = (L, a, b, y, lado, k = 1) => L.peca('janela-nobre', a + (lado === 1 ? 0.15 : lado === 3 ? -0.15 : 0), b + (lado === 0 ? 0.15 : lado === 2 ? -0.15 : 0), y - 0.42, [0, 90, 180, -90][lado], { ...NS, s: k });
// ---------- Mansão Valmont ----------
{
  m.folder = 'Cidade/Jardim Áureo/Mansão Valmont'; const x = -240, z = 420, L = lote(x, z, 0), W = 82, D = 74, f0 = D / 2, cor = '#e6cda2', ard = '#39424e';
  // muro com grade, portão
  for (const s of [-1, 1]) { L.box('Muro', 'pedra', s * W / 2, 0, 0, 0.9, 2.2, D, PEDRA); L.box('Muro', 'pedra', s * (W / 4 + 2.6), f0, 0, W / 2 - 5.2, 1.1, 0.8, PEDRA); trecho(L, 'gradil', s * 6, f0, s * (W / 2 - 0.4), f0, 1.08); for (let b = -30; b < f0 - 6; b += 12) L.peca('cipreste', s * (W / 2 - 1.6), b, 0, b * 9, ROUND); L.box('Muro (capa)', 'pedra', s * W / 2, 0, 2.2, 1.3, 0.2, D, '#c9bfa8', NS); L.box('Pilar do portão', 'pedra', s * 5, f0, 0, 1.8, 4.6, 1.8, PEDRA); L.bola('Esfera de ouro', 'metal', s * 5, f0, 4.6, 1.2, 1.2, '#e0b24a', NS); }
  L.box('Muro', 'pedra', 0, -f0, 0, W, 2.2, 0.9, PEDRA); L.box('Arco do portão', 'metal', 0, f0, 4.1, 8.4, 0.3, 0.3, OURO, NS); L.box('VALMONT', 'letreiro', 0, f0 + 0.2, 4.5, 4.6, 0.9, 0.06, '#ffe2a0', NS);
  L.box('Alameda', 'mosaico', 0, 18.5, 0, 8, 0.08, 36, MOS, NS); L.cil('Largo', 'mosaico', 0, 9, 0, 24, 0.09, MOS, NS); L.cil('Espelho d’água', 'pedra', 0, 9, 0, 7, 0.7, PEDRA); L.cil('Água', 'agua', 0, 9, 0.62, 6.3, 0.12, '#5fb4d6', NS); L.box('Estátua (base)', 'pedra', 0, 9, 0.6, 1.4, 1.6, 1.4, PEDRA); L.peca('estatua', 0, 9, 1.4, 0, { ...NS, s: 1.3 }); for (let i = 0; i < 8; i++) { const a = i * 0.785 + 0.39; L.peca('roseira', Math.cos(a) * 4.6, 9 + Math.sin(a) * 4.6, 0, -a * 57.3 + 90, { ...NS, color: ROSA[i % 5] }); }
  // casa: corpo central (oco, dá para entrar) e duas alas
  const cb = -14, h = 10, y = 0.8, w = 24, d = 16, t = 0.6;
  L.box('Embasamento', 'pedra', 0, cb, 0, 64, y - 0.02, d + 2, PEDRA);
  for (const s of [-1, 1]) {
    const a = s * 21; L.box('Ala', '', a, cb, y, 18, h - 1.4, d - 2, cor); for (const q of [-1, 1]) L.box('Cunhal', 'pedra', a + s * 8.6, cb + q * (d / 2 - 1.4), y, 1, h - 1.4, 1, PEDRA); for (const v of [4.6, h - 1.7]) L.box('Cornija', 'pedra', a, cb, y + v, 18.6, 0.45, d - 1.3, PEDRA);
    for (const v of [1, 5.4]) { for (let i = 0; i < 4; i++) for (const q of [1, -1]) jan(L, a + (i - 1.5) * 4, cb + q * (d / 2 - 1), y + v, q > 0 ? 0 : 2, 1.2); for (let i = 0; i < 3; i++) jan(L, s * 30, cb + (i - 1) * 4, y + v, s > 0 ? 1 : 3, 1.2); }
    for (const q of [1, -1]) trecho(L, 'balaustrada', a - 9.2, cb + q * (d / 2 - 0.5), a + 9.2, cb + q * (d / 2 - 0.5), y + h - 1.4, NS); for (const p of [-5.4, 0, 5.4]) L.peca('mansarda', a + p, cb + 5.2, y + h - 0.7, 0, { ...NS, color: cor, s: 1.1 }); L.peca('hera', a + s * 6, cb + d / 2 - 0.85, 0.4, 0, { ...NS, sy: 1.5 }); for (const p of [-6, -2, 2, 6]) L.peca('roseira', a + p, cb + d / 2 + 0.7, 0, 0, { ...NS, color: ROSA[(p + 6) >> 2] });
    L.rampa('Telhado', 'telhado', a, cb + 3.7, y + h - 1.3, 19, 3, 7.4, ard, 180); L.rampa('Telhado', 'telhado', a, cb - 3.7, y + h - 1.3, 19, 3, 7.4, ard, 0); L.box('Chaminé', 'pedra', a + s * 5, cb - 2, y + h - 1, 1.4, 4.2, 1.4, '#b59a80');
    // paredes do salão
    L.box('Parede', '', s * (w / 2 - t / 2), cb, y, t, h, d, cor); L.box('Parede da frente', '', s * (w / 4 + 0.9), cb + d / 2 - t / 2, y, w / 2 - 1.8, h, t, cor);
  }
  L.box('Parede do fundo', '', 0, cb - d / 2 + t / 2, y, w - 1.2, h, t, cor); L.box('Parede da frente', '', 0, cb + d / 2 - t / 2, y + 4, 3.6, h - 4, t, cor); L.box('Laje', 'concreto', 0, cb, y + h, w + 0.8, 0.5, d + 0.8, PEDRA); L.box('Friso de ouro', 'metal', 0, cb + d / 2 + 0.1, y + h - 0.5, w, 0.25, 0.3, OURO, NS);
  L.cil('Tambor da cúpula', 'pedra', 0, cb, y + h + 0.5, 11, 2.6, PEDRA); L.bola('Cúpula', 'metal', 0, cb, y + h - 0.6, 10.4, 9.4, '#7d8f86'); L.cil('Lanterna', 'metal', 0, cb, y + h + 8.4, 1.4, 2, OURO); L.bola('Lanterna', 'metal', 0, cb, y + h + 10.2, 1.2, 1.4, '#e0b24a', NS);
  for (const a of [-9.4, 9.4]) for (const v of [1, 5.8]) jan(L, a, cb + d / 2, y + v, 0, 1.2); for (const s of [-1, 1]) trecho(L, 'balaustrada', s * 7.6, cb + d / 2 + 0.1, s * 12.2, cb + d / 2 + 0.1, y + h + 0.5, NS); for (let i = 0; i < 8; i++) { const a = i * 0.785; L.peca('janela-arco', Math.sin(a) * 5.45, cb + Math.cos(a) * 5.45, y + h + 0.6, i * 45, { ...NS, s: 0.68 }); }
  // pórtico grande
  L.box('Escadaria', 'pedra', 0, cb + d / 2 + 4.4, 0, 15, 0.27, 3.4, PEDRA); L.box('Escadaria', 'pedra', 0, cb + d / 2 + 3.6, 0, 14.4, 0.54, 3.2, PEDRA); L.box('Varanda', 'pedra', 0, cb + d / 2 + 2, 0, 14, y, 4, PEDRA);
  for (const a of [-6, -3.4, 3.4, 6]) L.peca('coluna-nobre', a, cb + d / 2 + 3.2, y, 0, { ...ROUND, s: 1.15, sy: 1.232 }); for (const s of [-1, 1]) { L.peca('urna', s * 7.6, cb + d / 2 + 5.6, 0, 0, { ...ROUND, s: 1.3 }); L.peca('estatua', s * 9.6, cb + d / 2 + 3.4, 0, 0); }
  L.box('Entablamento', 'pedra', 0, cb + d / 2 + 2, y + 8.5, 14.6, 1, 4.4, '#e6dcc8'); L.rampa('Frontão', 'pedra', -3.7, cb + d / 2 + 2, y + 9.5, 4.8, 2.6, 7.4, '#e6dcc8', 90); L.rampa('Frontão', 'pedra', 3.7, cb + d / 2 + 2, y + 9.5, 4.8, 2.6, 7.4, '#e6dcc8', -90);
  // jardins
  for (const s of [-1, 1]) { for (const [a, b] of [[14, 24], [28, 24], [28, 8]]) { L.box('Canteiro', 'folhas', s * a, b, 0, 9, 0.7, 6, '#5a7a34', NS); for (const q of [-1, 1]) for (const p of [-2.9, 0, 2.9]) L.peca('roseira', s * a + p, b + q * 1.6, 0.35, 0, { ...NS, color: pick(ROSA) }); L.peca('urna', s * a, b, 0.4, 0, { ...NS, s: 1.2 }); } for (let b = 32; b > 12; b -= 5) TOPO(L, s * 6, b, 1.1); for (const [a, b, k] of [[37, 33, 1.1], [37, 16, 1], [36, -4, 1.15], [35, -31, 1.1], [20, -32, 1], [36, -18, 0.9]]) L.peca('arvore', s * a, b, 0, a * b, { s: k, type: 'cylinder' }); L.peca('banco', s * 13, 15, 0, 0); L.peca('banco', s * 20.6, 9, 0, 90); for (const b of [34, 22]) L.peca('postinho', s * 9, b, 0, 0, { type: 'cylinder' }); }
  // salão de entrada
  m.folder = 'Cidade/Interiores/Salão Valmont'; const iw = w - 1.2, id = d - 1.2, c = y + 8.4;
  L.box('Piso do salão', 'int-marmore', 0, cb, y - 0.02, iw, 0.07, id, '#e9dfce'); L.box('Teto', 'int-teto', 0, cb, c, iw, 0.2, id, '#f2ead8'); for (const s of [-1, 1]) L.box('Parede de dentro', 'int-parede', s * (iw / 2 - 0.04), cb, y + 0.05, 0.08, c - y, id, '#d8c6a2', NS); L.box('Parede de dentro', 'int-parede', 0, cb - id / 2 + 0.04, y + 0.05, iw, c - y, 0.08, '#d8c6a2', NS); for (const s of [-1, 1]) L.box('Parede de dentro', 'int-parede', s * (iw / 4 + 0.9), cb + id / 2 - 0.04, y + 0.05, iw / 2 - 1.8, c - y, 0.08, '#d8c6a2', NS); L.box('Parede de dentro', 'int-parede', 0, cb + id / 2 - 0.04, y + 4, 3.6, c - y - 4, 0.08, '#d8c6a2', NS);
  const I = y + 0.05; L.box('Tapete', 'int-carpete', 0, cb + 0.6, I, 3.2, 0.02, id - 2, '#7a1f2a', NS); L.peca('int-lustre', 0, cb + 0.4, c - 3.1, 0, { ...NS, s: 1.45 });
  // escada dupla e mezanino
  L.box('Mezanino', 'int-painel', 0, cb - id / 2 + 1.5, I + 3.7, iw, 0.3, 3, '#6a4028'); L.box('Tapete do mezanino', 'int-carpete', 0, cb - id / 2 + 1.5, I + 4, iw - 1, 0.02, 2, '#7a1f2a', NS); for (const s of [-1, 1]) { L.rampa('Escada', 'int-painel', s * 7.4, cb - id / 2 + 6, I, 2.4, 3.98, 6, '#6a4028', 180); L.box('Corrimão', 'int-painel', s * 3.1, cb - id / 2 + 2.95, I + 4, 6, 1, 0.12, '#4a2c1a'); L.box('Coluna', 'int-marmore', s * 4.4, cb - id / 2 + 3, I, 0.5, 3.7, 0.5, '#f2ecdf'); L.peca('int-sofa', s * 8.6, cb + 3.4, I, s * -90, { color: '#5a2430' }); L.peca('int-poltrona', s * 6, cb + 5, I, 180, { color: '#5a2430' }); L.peca('int-mesinha', s * 6.4, cb + 3.2, I, 90, {}); L.peca('int-planta', s * 10.4, cb + 6.3, I, 0, { s: 1.1 }); L.peca('int-quadro', s * (iw / 2 - 0.12), cb - 0.6, I + 1.9, s * -90, { ...NS, s: 1.9, color: s > 0 ? '#6a7a9a' : '#a8683a' }); for (const q of [-3.4, 2.2, 5.6]) L.peca('int-arandela', s * (iw / 2 - 0.1), cb + q, I + 2.5, s > 0 ? 180 : 0, { ...NS, s: 1.5 }); }
  L.peca('int-quadro', 0, cb - id / 2 + 0.14, I + 5.1, 0, { ...NS, s: 2, color: '#c9a25a' }); L.peca('int-estante', -1.6, cb - id / 2 + 0.4, I, 0, {}); L.peca('int-estante', 1.6, cb - id / 2 + 0.4, I, 0, {});
}
// ---------- Clube e Galeria (quarteirão sul do meio) ----------
{
  m.folder = 'Cidade/Jardim Áureo/Clube Áureo'; const L = lote(-240, 524, 180), W = 82, D = 78;
  jardim(L, W, D, 9); L.box('Alameda', 'mosaico', 0, 22, 0, 6, 0.08, 32, MOS, NS); L.box('Alameda', 'mosaico', 0, 6, 0, 66, 0.09, 7, MOS, NS);
  // lago ornamental com ponte e coreto
  L.cil('Lago (borda)', 'pedra', -21, 23, 0, 24, 0.5, PEDRA); L.cil('Lago', 'agua', -21, 23, 0.4, 22.8, 0.14, '#3f93b4', NS); for (const s of [-1, 1]) L.rampa('Ponte', 'pedra', -21 + s * 6.2, 23, 0.1, 3, 1.9, 12.4, '#e2d8c4', s > 0 ? -90 : 90); for (const s of [-1, 1]) for (const q of [-1, 1]) L.peca('int-pendente', -21 + s * 11.4, 23 + q * 2.4, 0.4, 0, NS);
  L.cil('Coreto (piso)', 'pedra', 21, 23, 0, 10, 0.6, PEDRA); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; L.peca('coluna-nobre', 21 + Math.cos(a) * 4.3, 23 + Math.sin(a) * 4.3, 0.6, 0, { ...ROUND, s: 0.6 }); if (i % 4) L.peca('balaustrada', 21 + Math.cos(a + 0.39) * 4.1, 23 + Math.sin(a + 0.39) * 4.1, 0.6, -(a + 0.39) * 57.3 + 90, { ...NS, sx: 0.95, sy: 0.8 }); } L.cil('Coreto (cornija)', 'pedra', 21, 23, 4.2, 10.4, 0.5, '#f2ecdf'); L.bola('Coreto (cúpula)', 'metal', 21, 23, 2.6, 9.4, 6.4, '#7d8f86', NS); for (const q of [-1, 1]) L.peca('banco', 21, 23 + q * 2.6, 0.6, q > 0 ? 180 : 0);
  // prédio do clube: vidro, pedra e torre do relógio
  const cb = -18; L.box('Clube (base)', 'pedra', 0, cb, 0, 56, 0.6, 24, PEDRA); L.box('Clube', 'vidro', 0, cb, 0.6, 52, 9, 20, '#6f90ab'); for (let i = 0; i < 14; i++) L.box('Clube (pilar)', 'pedra', (i - 6.5) * 4, cb + 10.2, 0.6, 0.9, 9.4, 1.2, '#e6dcc8'); L.box('Clube (cobertura)', 'pedra', 0, cb, 9.6, 55, 1, 23, '#e6dcc8'); trecho(L, 'balaustrada', -27.3, cb + 11.2, 27.3, cb + 11.2, 10.6, NS); for (const a of [-12, -4, 4, 12, 20]) L.peca('urna', a, cb + 11.1, 10.6, 0, { ...NS, s: 1.2 }); L.box('Clube (escada)', 'pedra', 0, cb + 13, 0, 14, 0.3, 2.6, PEDRA); for (const s of [-1, 1]) L.peca('estatua', s * 8.6, cb + 13, 0, 0, { s: 1.2 }); L.box('CLUBE ÁUREO', 'letreiro', 0, cb + 11.6, 9.7, 10, 0.85, 0.06, '#ffe2a0', NS);
  L.box('Torre do relógio', 'pedra', -20, cb, 10.6, 6.4, 13, 6.4, '#e2d8c4'); for (const [a, b, r] of [[-20, 3.25, 0], [-20, -3.25, 0], [-16.75, 0, 1], [-23.25, 0, 1]]) L.box('Relógio', 'int-parede', a, cb + b, 18.6, r ? 0.12 : 3.4, 3.4, r ? 3.4 : 0.12, '#fff0cc', NS); L.box('Torre (cornija)', 'pedra', -20, cb, 23.6, 7.4, 0.7, 7.4, PEDRA); L.bola('Torre (cúpula)', 'metal', -20, cb, 21.8, 6, 7, '#7d8f86'); L.cil('Torre (agulha)', 'metal', -20, cb, 28.4, 0.4, 3, OURO);
  for (const s of [-1, 1]) { for (const [a, b] of [[37, 34], [37, 20], [36, -2], [36, -30], [8, 34], [8, 20]]) L.peca(a > 20 ? 'arvore' : 'arvore2', s * a, b, 0, a * b, { s: 0.95, type: 'cylinder' }); for (let a = 7; a < 30; a += 7) { L.peca(a < 10 ? 'cipreste' : 'jardineira', s * (a + 3), cb + 13.6, 0, 0); L.peca('mesa', s * a, 1, 0, a * 20, { color: '#7a1f2a' }); } }
}


// =========================================================== BAIXADA
// Ruas: a cidade continua por z 474, 520 e 566; x = 179 margeia a cidade; vielas em z 491 e 543, x 205 e 287.
const TINTA = ['#7fb0a6', '#d9a850', '#c8705a', '#8fa866', '#c9a088', '#7f93b8', '#d8c49a', '#b8606a', '#5f9aa8', '#d88a4a'], ZINCO = ['#8d9194', '#9a6a4a', '#7a7e80', '#a4836a'], FERRO = ['#2f5a78', '#7a3426', '#3f6a44', '#d8d4ca', '#8a6a2a', '#5a4a6a'], LONA = ['#a8261f', '#1f4f8a', '#c8922a', '#2f6e42'], PARDE = '#5f8a3a';
const VX = [205, 287], VW = 5, X0 = 185.5, X1 = 318;
// lugares que precisam ficar livres: moradores, inimigos e baú
const LIVRE = [[192, 507], [285, 541], [246, 515.6], [236, 533], [205, 512], [209, 516], [223.9, 546.2], [238, 570], [270.4, 556], [300, 520], [300, 561.7], [312, 571], [223.4, 497], [310, 498], [294.6, 550.6], [316, 540]];
const VIELA = (x0, x1, z0, z1, look, color, y = 0.02) => { chao('Rua', look, x0, x1, z0, z1, 0.05, color, y); };
{
  const { z0, z1 } = POOR, G = '#8a857c'; m.folder = 'Cidade/Baixada/Chão';
  chao('Terra batida', 'terra', 174.8, 322, z0 + 2.5, z1 - 2, 0.05, '#8a7356', -0.035);
  VIELA(174.8, 184, 470, 582, 'asfalto', '#46484c', -0.025); chao('Faixa', 'pintura', 179.4, 179.56, 480, 580, 0.02, '#e4dfd2', 0.026); VIELA(184, 208, 470.5, 477.5, 'asfalto', '#4e4e4e', -0.02);
  VIELA(184, X1 + 3, 516, 524, 'paralelo', '#8f8a82'); VIELA(184, X1 + 3, 562.5, 569.5, 'paralelo', '#8f8a82'); VIELA(184, X1 + 3, 488.3, 493.7, 'concreto', '#8d877c'); VIELA(184, X1 + 3, 541, 545, 'concreto', '#857f74');
  for (const x of VX) { VIELA(x - VW / 2, x + VW / 2, 477.5, 516, 'concreto', '#8d877c', 0.03); VIELA(x - VW / 2, x + VW / 2, 524, 562.5, 'concreto', '#8d877c', 0.03); VIELA(x - VW / 2, x + VW / 2, 569.5, 579, 'concreto', '#8d877c', 0.03); }
  for (const z of [520, 566]) chao('Faixa de pedestres', 'zebra2', 180.6, 183.6, z - 4, z + 4, 0.02, '#e4dfd2', 0.03);
  // calçadinhas na frente das casas e a calçada que margeia a cidade
  for (const [a, b, c, d] of [[X0, X1, 514.4, 516], [X0, 227, 524, 525.6], [265, X1, 524, 525.6], [X0, X1, 561.2, 562.5], [X0, X1, 569.5, 570.8]]) for (const [p, q] of [[a, VX[0] - VW / 2], [VX[0] + VW / 2, VX[1] - VW / 2], [VX[1] + VW / 2, b]]) { const l = Math.max(a, p), r = Math.min(b, q); if (r - l > 1) chao('Calçadinha', 'concreto', l, r, c, d, 0.15, G); }
  for (const [a, b] of [[478, 488.3], [493.7, 516], [524, 541], [545, 562.5], [569.5, 581]]) chao('Calçada', 'calcada', 184, X0, a, b, 0.2, '#a9a49a');
}
// ---------- casa da Baixada: andares empilhados, cada um de um jeito ----------
let nb = 0;
function casa(x, z, giro, w, d, { n = 2, loja = 0, lado = [], fundo = false } = {}) {
  m.folder = `Cidade/Baixada/Casa ${++nb}`; const L = lote(x, z, giro), f = d / 2, H = 2.85; let y = 0, W2 = w, a = 0, F = f, topo = 0;
  const jan = (l, u, FF, yy, o = {}) => parede(L, R() < 0.62 ? 'janela-grade' : 'janela-madeira', l, u, FF, yy, { out: 0.08, color: pick(FERRO), ...o });
  for (let i = 0; i < n; i++) {
    const last = i === n - 1, q = R(), mat = q < (i ? 0.42 : 0.16) ? 'tijolinho' : q < 0.8 ? 'rebocado' : '', cor = mat === 'tijolinho' ? '#d8cfc4' : pick(TINTA), dd = last && i > 0 ? d * rr(0.66, 0.9) : d, bo = i ? 0.3 : 0; if (last && i > 1 && R() < 0.5) { W2 = w * rr(0.62, 0.8); a = ((w - W2) / 2) * pick([-1, 1]); }
    const cb = -(d - dd) / 2 + (last && dd < d ? 0 : bo / 2); F = cb + (dd + (last && dd < d ? 0 : bo)) / 2;
    L.box(i ? 'Andar' : 'Casa', mat, a, cb, y, W2, H, (F - cb) * 2, cor);
    if (!i) {
      if (loja) { parede(L, 'portao-enrolar', 0, -w * 0.18, F, 0.1, { out: 0.08, sx: Math.min(1.1, (w * 0.5) / 2.8), color: pick(FERRO) }); parede(L, 'porta-ferro', 0, w * 0.36, F, 0.08, { out: 0.06, s: 0.95, color: pick(FERRO) }); parede(L, 'toldo', 0, -w * 0.12, F, 2.3, { out: 0.62, sx: (w * 0.72) / 4.4, color: pick(LONA) }); L.box(loja, 'letreiro', 0, F + 0.08, 2.95, Math.min(w - 0.6, loja.length * 0.52), 0.55, 0.06, pick(['#ffd27a', '#9fe0ff', '#ffb0a0']), NS); L.peca(pick(['caixas', 'latas', 'vaso', 'paletes']), w * 0.1, F + 0.8, 0.1, 0, { ...NS, s: 0.9 }); }
      else { const p = pick([-1, 1]) * w * 0.27; parede(L, 'porta-ferro', 0, p, F, 0.1, { out: 0.06, color: pick(FERRO) }); jan(0, -p * 0.85, F, 1.0, { sx: 1.1 }); if (R() < 0.3) parede(L, 'medidor', 0, p * 0.25, F, 0.2, { out: 0.1, s: 0.8 }); }
    } else {
      const s2 = W2 > 5.6; for (const s of s2 ? [-1, 1] : [0]) { if (s > 0 && R() < 0.4) { parede(L, 'porta-ferro', 0, a + W2 * 0.25, F, y + 0.05, { out: 0.06, color: pick(FERRO) }); L.box('Laje da sacada', 'concreto', a + W2 * 0.25, F + 0.5, y - 0.12, W2 * 0.46, 0.16, 1.1, '#8f887c', NS); L.peca('grade', a + W2 * 0.25, F + 1, y, 0, { ...NS, sx: (W2 * 0.45) / 2, color: '#3a3c40' }); } else jan(0, a + s * W2 * 0.25, F, y + 0.85, { sx: 1.05 }); }
      const e = R(); if (e < 0.28) parede(L, 'ar', 0, a, F, y + 0.7, { out: 0.2 }); else if (e < 0.45) parede(L, 'varal', 0, a, F, y + 0.1, { out: 0.7, s: 0.9 }); else if (e < 0.55) parede(L, 'floreira', 0, a - W2 * 0.25 * (s2 ? 1 : 0), F, y + 0.5, { out: 0.24 });
    }
    for (const l of lado) for (const u of [-1, 1]) if (R() < 0.75) jan(l, u * d * 0.24, l === 1 ? a + W2 / 2 : W2 / 2 - a, y + 1);
    if (fundo && R() < 0.7) jan(2, a * 0.5 + rr(-1, 1), d / 2, y + 1);
    y += H; topo = F; if (!last || R() < 0.7) { L.box('Laje', 'concreto', last ? a : 0, last ? cb + 0.1 : 0.1, y, (last ? W2 : w) + 0.24, 0.2, (last ? (F - cb) * 2 : d) + 0.6, '#948d80'); y += 0.2; }
  }
  const cb = topo - (topo + f) / 2, D2 = topo + f, r = R();
  if (r < 0.42) { // laje com mureta: varal, caixa-d'água, ferragem à espera do próximo andar
    const c = pick(['#d8cfc4', '#d8cfc4', '#b8a890']); L.box('Mureta', 'tijolinho', a, topo - 0.08, y, W2, 0.8, 0.16, c); for (const s of [-1, 1]) L.box('Mureta', 'tijolinho', a + s * (W2 / 2 - 0.08), cb, y, 0.16, 0.8, D2 - 0.4, c, NS); L.peca('caixa-azul', a - W2 * 0.24, cb - D2 * 0.22, y, 0, { ...ROUND, color: pick(['#2f7ac0', '#2f7ac0', '#d8d4ca']) }); if (R() < 0.6) L.peca('varal', a + W2 * 0.12, cb + 0.4, y + 0.5, R() * 30, NS); for (const [s, q] of [[-1, 1], [1, 1], [1, -1]]) if (R() < 0.7) L.peca('vergalhao', a + s * (W2 / 2 - 0.2), cb + q * (D2 / 2 - 0.35), y, 0, NS); if (R() < 0.35) L.peca('antena', a + W2 * 0.28, cb - 1, y, R() * 90, { ...NS, s: 0.7 });
  } else if (r < 0.62) { // cobertura de zinco sobre pilares, churrasqueira e cadeiras
    for (const s of [-1, 1]) for (const q of [-1, 1]) L.box('Pilar', 'concreto', a + s * (W2 / 2 - 0.25), cb + q * (D2 / 2 - 0.4), y, 0.2, 2.1, 0.2, '#948d80', NS); L.rampa('Telhado de zinco', 'zinco', a, cb, y + 2.1, W2 + 0.5, 0.7, D2 + 0.5, pick(ZINCO), 180); L.box('Mureta', pick(['rebocado', 'tijolinho']), a, topo - 0.08, y, W2, 0.85, 0.16, pick(TINTA)); L.peca('int-mesabar', a, cb, y, 90, NS); L.peca('luzinhas', a, topo - 0.3, y + 1.4, 0, { ...NS, sx: W2 / 3.3 });
  } else { L.rampa('Telhado', R() < 0.72 ? 'zinco' : 'telhado', a, cb + 0.1, y, W2 + 0.6, rr(0.7, 1.2), D2 + 0.7, R() < 0.72 ? pick(ZINCO) : '#9a5a40', pick([0, 180])); if (R() < 0.45) L.peca('caixa-azul', a + W2 * 0.2, cb - D2 * 0.1, y + 0.55, 0, { ...NS, s: 0.85, color: '#2f7ac0' }); if (R() < 0.4) L.peca('antena', a - W2 * 0.25, cb, y + 0.5, R() * 90, { ...NS, s: 0.7 }); }
  for (const l of lado) { const FF = w / 2; if (R() < 0.5) L.box('Pichação', 'grafite', (l === 1 ? 1 : -1) * (FF + 0.03), 0, 0.4, 0.05, 2, d * 0.8, pick(['#d84a6a', '#4ab0d8', '#8ad84a', '#e8b83a']), NS); }
}
{
  const NOMES = ['MERCADINHO', 'BARBEARIA', 'PADARIA', 'OFICINA', 'BAZAR', 'AÇOUGUE', 'LANCHES', 'SALÃO', 'LOTÉRICA', 'PASTEL']; let nl = 0;
  // fileira: frente em z, giro 0 olha para +z e 180 para -z; tira = trechos de x sem casas
  const fileira = (frente, giro, d, tira = [], { loja = 0, fundo = false } = {}) => {
    const zc = frente + (giro ? d / 2 : -d / 2); for (const [a, b] of [[X0, VX[0] - VW / 2], [VX[0] + VW / 2, VX[1] - VW / 2], [VX[1] + VW / 2, X1]]) {
      const n = Math.round((b - a) / 7.4); let x = a; for (let i = 0; i < n; i++) {
        const w = (b - a) / n + (i < n - 1 ? rr(-0.7, 0.7) : 0), x1 = i === n - 1 ? b : x + w, xc = (x + x1) / 2, W = x1 - x; x = x1; if (tira.some(([p, q]) => xc + W / 2 > p && xc - W / 2 < q)) continue;
        if (LIVRE.some(([p, q]) => Math.abs(p - xc) < W / 2 + 1 && Math.abs(q - zc) < d / 2 + 1)) { quintal(xc, zc, giro, W, d); continue; }
        const beco = i && R() < 0.22, w2 = W - (beco ? 1.3 : 0.04), lado = []; if (i === 0) lado.push(giro ? 1 : 3); if (i === n - 1) lado.push(giro ? 3 : 1); const lj = R() < loja ? NOMES[nl++ % NOMES.length] : 0, alto = (xc - 185) / 133;
        casa(xc + (beco ? 0.6 : 0), zc, giro, w2, d, { n: Math.max(1, Math.min(4, Math.round(1.2 + alto * 1.2 + R() * 1.7 - 0.2))), loja: lj, lado, fundo });
      }
    }
  };
  // quintal: terreno sem casa (morador, inimigo ou baú precisa do espaço)
  function quintal(x, z, giro, W, d) { m.folder = 'Cidade/Baixada/Quintais'; const L = lote(x, z, giro), b = -d / 2 + 0.4; L.box('Muro do fundo', 'rebocado', 0, b - 0.2, 0, W, 2.3, 0.2, pick(TINTA)); L.peca('tanque', -W * 0.3, b + 0.4, 0, 0); L.peca('varal', W * 0.14, b + 0.9, 0.7, 0, NS); L.peca('vaso', W * 0.4, b + 0.5, 0, 0, NS); }
  fileira(488.3, 0, 8, [], { fundo: true }); fileira(493.7, 180, 8.4); fileira(514.4, 0, 8.6, [[238, 254]], { loja: 0.6 }); fileira(525.6, 180, 8, [[227, 285]], { loja: 0.6 });
  fileira(541, 0, 7.3, [[227, 285]]); fileira(545, 180, 8, []); fileira(561.2, 0, 8, [], { loja: 0.35 }); fileira(570.8, 180, 8, [], { loja: 0.25, fundo: true });
  // campinho com alambrado e arquibancada
  m.folder = 'Cidade/Baixada/Campinho'; const cx = 246, cz = 532.5, LX2 = 17, LZ = 8;
  chao('Campinho', 'terra', cx - 17, cx + 17, cz - LZ, cz + LZ, 0.06, '#a8875e', 0.03); for (const s of [-1, 1]) { chao('Risca de cal', 'pintura', cx - 17, cx + 17, cz + s * (LZ - 0.1) - 0.08, cz + s * (LZ - 0.1) + 0.08, 0.04, '#e8e2d2', 0.07); chao('Risca de cal', 'pintura', cx + s * 16.9 - 0.08, cx + s * 16.9 + 0.08, cz - LZ, cz + LZ, 0.04, '#e8e2d2', 0.07); for (const q of [-1.9, 1.9]) add('Trave', 'metal', cx + s * 16.6, cz + q, 0, 0.14, 2.2, 0.14, { ...ROUND, color: '#e0d8c4' }); add('Trave', 'metal', cx + s * 16.6, cz, 2.1, 0.14, 0.14, 4, { color: '#e0d8c4', solid: false }); } chao('Risca de cal', 'pintura', cx - 0.08, cx + 0.08, cz - LZ, cz + LZ, 0.04, '#e8e2d2', 0.07);
  for (const s of [-1, 1]) { for (let i = 0; i <= 8; i++) if (s > 0 || Math.abs(i - 4) > 1) add('Alambrado (poste)', 'metal', cx + (i / 8 - 0.5) * 36, cz + s * (LZ + 0.5), 0, 0.09, 3, 0.09, { ...ROUND, color: '#6a7074', solid: s > 0 }); for (const y of [1, 2, 2.95]) if (s > 0) add('Alambrado', 'metal', cx, cz + LZ + 0.5, y, 36, 0.05, 0.05, { color: '#6a7074', solid: false }); for (let i = 0; i < 3; i++) add('Arquibancada', 'degraus', cx + s * (18.4 + i * 0.8), cz, 0, 0.8, 0.45 * (i + 1), 13, { color: pick(['#a8b8a0', '#c8a86a']) }); }
  add('Bola', '', cx + 2.4, cz - 1.2, 0.09, 0.32, 0.32, 0.32, { type: 'sphere', color: '#e6dfcc', solid: false });
  // boteco
  m.folder = 'Cidade/Baixada/Boteco da Nega'; const B = lote(246, 511, 0); B.box('Boteco', 'rebocado', 0, -0.6, 0, 13, 3.5, 7, '#d0703a'); B.box('Barrado', 'pedra', 0, -0.6, 0, 13.1, 0.9, 7.1, '#8a4a34', NS); B.box('Vão do balcão', 'int-parede', 0, 2.92, 0.95, 7, 1.9, 0.1, '#ffcf87', NS); B.peca('int-garrafas', 0, 2.75, 0.75, 0, { ...NS, sx: 1.5, sy: 0.74 }); B.box('Balcão', 'madeira', 0, 3.4, 0, 7.4, 1.05, 0.8, '#6a4228'); B.box('Laje', 'concreto', 0, -0.4, 3.5, 13.6, 0.2, 7.8, '#948d80'); B.box('Casa da Nega', 'tijolinho', -2.4, -1.4, 3.7, 8, 2.8, 5.4, '#d8cfc4'); B.rampa('Telhado de zinco', 'zinco', -2.4, -1.4, 6.5, 8.6, 0.9, 6, '#9a6a4a', 0); for (const u of [-4.4, -0.6]) parede(B, 'janela-madeira', 0, u, 1.3, 4.5, { color: '#2f5a78', out: 0.1 }); B.peca('caixa-azul', 4.6, -2, 3.7, 0, { ...NS, color: '#2f7ac0' }); B.peca('varal', 3.6, 1.6, 4, 0, NS);
  for (const s of [-1, 1]) { parede(B, 'toldo', 0, s * 3.3, 2.9, 2.55, { sx: 1.46, sz: 1.35, out: 0.8, color: '#a8261f' }); B.peca('porta-ferro', s * 5.4, 2.97, 0, 0, { ...NS, color: '#2f5a78' }); } B.box('BOTECO DA NEGA', 'letreiro', 0, 3.0, 3.46, 6.6, 0.62, 0.06, '#ffd27a', NS); for (const a of [-2.4, 0, 2.4]) B.peca('int-banqueta', a, 4.4, 0, 0, {}); for (const [a, b] of [[-5, 5.4], [5.2, 5.2]]) B.peca('int-mesabar', a, b, 0, 90, {}); B.peca('moto', -7.8, 4.4, 0, 20, { color: '#a8261f' });
  // feira no largo ao lado do campinho
  m.folder = 'Cidade/Baixada/Feira'; chao('Largo da feira', 'paralelo', 268, 284.5, 524, 541, 0.05, '#8f8a82', 0.02); for (const [x, z, r, c] of [[272, 528, 0, '#c8922a'], [277, 528, 0, '#a8261f'], [282, 528, 0, '#2f6e42'], [272, 536.5, 180, '#1f4f8a'], [277, 536.5, 180, '#c8922a']]) prop('banca', x, z, 0, r, { color: c }); for (const z of [530.3, 533.8]) for (const x of [272, 277, 282]) prop('luzinhas', x, z, 3, 0, { ...NS, sx: 1.6 }); prop('carroca', 281.6, 538, 0, 30); prop('caixas', 269, 531, 0, 90);
  // postes de concreto, transformadores e emaranhado de fios
  m.folder = 'Cidade/Baixada/Fios'; for (const [z, zl, x0] of [[524.6, -1, 188], [562.9, 1, 188], [493.1, -1, 188]]) for (let x = x0, i = 0; x < 320; x += 17, i++) { if (VX.some((v) => Math.abs(v - x) < 2.4)) { prop('fios', x + 8.5, z, 5.9, 0, NS); continue; } prop('poste-fios', x, z, 0, zl > 0 ? 0 : 180, ROUND); if (x + 17 < 322) prop('fios', x + 8.5, z, 5.9, 0, NS); }
  [481, 497, 512.5, 528, 548, 560, 574].forEach((z, i, A) => { prop('poste-fios', 184.8, z, 0.2, -90, ROUND); if (A[i + 1]) prop('fios', 184.8, (z + A[i + 1]) / 2, 6.1, 90, { ...NS, sx: (A[i + 1] - z) / 17 }); });
  // varais e luzinhas cruzando as vielas
  for (let x = 190; x < 316; x += 8.5) { if (VX.some((v) => Math.abs(v - x) < 3)) continue; prop(pick(['varal', 'luzinhas', 'varal']), x, 491, rr(3.4, 4.4), 90, { ...NS, sx: 1.8 }); if (x < 227 || x > 285) prop(pick(['varal', 'luzinhas']), x + 3, 543, rr(3.2, 4.2), 90, { ...NS, sx: 1.33 }); }
  for (const v of VX) for (const z of [498, 505, 530, 537, 550, 556]) prop(pick(['varal', 'luzinhas']), v, z, rr(3.3, 4.6), 0, { ...NS, sx: 1.66 });
  // motos, carros velhos, lixo, fogueira de tambor
  m.folder = 'Cidade/Baixada/Ruas'; for (const [x, z, r] of [[199, 515.3, 80], [201, 515.3, 95], [221, 525, -85], [258, 515.3, 90], [294, 562, 80], [231, 569.9, 92], [290, 497, 0], [207.4, 552, 8], [190, 542, 90]]) prop('moto', x, z, 0.06, r, { color: pick(['#a8261f', '#1f4f8a', '#17181b', '#c8922a']) });
  for (const [x, z, r, k] of [[214, 522.9, 90, 'carro'], [310, 517.3, -92, 'carro'], [262, 568.2, 90, 'suv'], [198, 563.8, -90, 'carro'], [183, 500, 0, 'carro'], [183, 551, 0, 'suv'], [183, 533, 0, 'carro']]) prop(k, x, z, 0.02, r, { color: pick(['#7a5a44', '#8a8d90', '#5a6a74', '#8a3a2a', '#c8c4b8']) });
  for (const [x, z] of [[266, 522.6], [208.6, 540], [284.2, 552]]) { add('Tambor de fogo', 'metal', x, z, 0, 0.7, 1, 0.7, { ...ROUND, color: '#5a4030' }); add('Fogo', 'fogo', x, z, 0.75, 0.7, 1.1, 0.7, { type: 'sphere', color: '#ff7a1a', solid: false }); }
  for (const [x, z, r] of [[319.4, 517, 90], [203.4, 500, 90], [288.8, 574, 90], [202, 473, 0]]) { prop('cacamba', x, z, 0, r, { color: '#3a6a4a' }); prop('sacos', x + 0.4, z + 1.6, 0, 40, {}); }
  // muro do fundo com mato e bananeiras
  m.folder = 'Cidade/Baixada/Fundos'; for (let x = 188; x < 322; x += 6.4) add('Muro', pick(['rebocado', 'zinco', 'tijolinho', 'rebocado']), x, 579.7, 0, 6.4, rr(1.9, 2.7), 0.18, { color: pick([...ZINCO, ...TINTA]) }); for (let z = 482; z < 578; z += 6.4) if (Math.abs(z - 520) > 5) add('Muro', pick(['rebocado', 'zinco', 'tijolinho']), 321.6, z, 0, 0.18, rr(1.9, 2.7), 6.4, { color: pick([...ZINCO, ...TINTA]) });
  for (const [x, z, k] of [[320, 500, 0.8], [319.7, 533, 0.7], [319.8, 556, 0.85], [205, 577, 0.75], [230, 541, 0], [266, 540.3, 0]]) if (k) prop('palmeira', x, z, 0, x * 7, { ...ROUND, s: k, color: PARDE }); for (const [x, z] of [[320, 484], [319.6, 545], [267, 539], [225.6, 540], [184.7, 511], [184.7, 531]]) prop('arvore2', x, z, 0, x * 9, { s: 0.85, ...ROUND, color: '#ffeec4' });
  // entrada: arco de ferro sobre a rua e o viaduto inacabado
  m.folder = 'Cidade/Baixada/Entrada'; for (const s of [-1, 1]) { add('Arco (coluna)', 'rebocado', 184.6, 520 + s * 4.7, 0, 0.8, 5.2, 0.8, { color: '#d9a850' }); prop('vaso', 183.6, 520 + s * 5.2, 0.2, 0, NS); } for (const y of [4.3, 5.5]) add('Arco (viga)', 'metal', 184.6, 520, y, 0.22, 0.16, 9.2, { color: '#3a3c40', solid: false }); for (const s of [-1, 1]) add('BAIXADA', 'letreiro', 184.6 + s * 0.1, 520, 4.46, 0.06, 1, 6.4, { color: '#ffd27a', solid: false }); for (const q of [-3, 0, 3]) prop('luzinhas', 184.6, 520 + q, 3.6, 90, NS);
  add('Viaduto (ponta quebrada)', 'concreto', 173.4, 520, 12.6, 2.6, 1.7, 9, { color: '#a3a19b' }); add('Barreira', 'pintura', 171.6, 520, 14.3, 0.3, 1.1, 10.6, { color: '#d8a030' }); for (let i = 0; i < 9; i++) prop('vergalhao', 174.4, 516.4 + i * 0.9, 13.6, i * 40, { ...NS, s: 1.2 }); add('Pichação', 'grafite', 173, 520, 2, 0.05, 2.4, 3, { color: '#4ab0d8', solid: false });
}
m.grava();
