// Trilha e efeitos do trailer, feitos por conta (sem arquivos de som). Lê as batidas anotadas em cada cena
// (<pasta>/<cena>.json) e grava <pasta>/trilha.wav (48 kHz, estéreo).
//   node tools/trailer-som.mjs <pasta>
import fs from 'node:fs';
import path from 'node:path';

const SR = 48000, DUR = 91.2, N = Math.ceil(DUR * SR), TAU = Math.PI * 2;
const pasta = path.resolve(process.argv[2] || '.');
const cenas = fs.readdirSync(pasta).filter((f) => /^[a-e]\d?\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(pasta, f), 'utf8')));

// ---------- base ----------
let sd = 7; const rnd = () => { sd = (sd + 0x6d2b79f5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const wn = () => rnd() * 2 - 1, hz = (m) => 440 * 2 ** ((m - 69) / 12), cl = (v, a, b) => Math.max(a, Math.min(b, v)), sm = (a, b, v) => { v = cl((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const bus = () => ({ L: new Float32Array(N), R: new Float32Array(N), sL: new Float32Array(N), sR: new Float32Array(N) });
const mus = bus(), fx = bus();
// soma um som no barramento: b, começo (s), amostras, volume, lado (-1..1), quanto vai para o eco
function poe(b, t, s, g = 1, pan = 0, eco = 0.3) {
  const o = Math.round(t * SR), l = Math.cos((pan + 1) * Math.PI / 4) * g * 1.2, r = Math.sin((pan + 1) * Math.PI / 4) * g * 1.2;
  for (let i = Math.max(0, -o); i < s.length && o + i < N; i++) { const v = s[i]; b.L[o + i] += v * l; b.R[o + i] += v * r; b.sL[o + i] += v * l * eco; b.sR[o + i] += v * r * eco; }
}
const faz = (d, f) => { const n = Math.round(d * SR), a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = f(i / SR, i); return a; };
// filtro de dois polos (Chamberlin/TPT): devolve { lp, bp, hp }
function filtro() { let a = 0, b = 0; const o = { lp: 0, bp: 0, hp: 0 }; return (x, f, q = 0.7) => { const g = Math.tan(Math.PI * Math.min(f, 20000) / SR), k = 1 / q, h = 1 / (1 + g * (g + k)), v3 = x - b, v1 = h * (a + g * v3), v2 = b + g * v1; a = 2 * v1 - a; b = 2 * v2 - b; o.lp = v2; o.bp = v1; o.hp = x - k * v1 - v2; return o; }; }
function serra(f0, fase = rnd()) { let p = fase; return (f = f0) => { const d = f / SR; p += d; if (p >= 1) p -= 1; let v = 2 * p - 1; if (p < d) { const t = p / d; v -= t + t - t * t - 1; } else if (p > 1 - d) { const t = (p - 1) / d; v -= t * t + t + t + 1; } return v; }; }
const env = (t, d, a, r) => Math.min(1, t / a) * Math.min(1, Math.max(0, d - t) / r);

// ---------- instrumentos ----------
// cordas: várias serras desafinadas; forte = quanto o filtro abre
function cordas(m, d, { a = 0.35, r = 0.6, corte = 1400, abre = 0, voz = 6, trem = 0 } = {}) {
  const f = hz(m), os = Array.from({ length: voz }, (_, i) => [serra(f), 1 + (i - (voz - 1) / 2) * 0.0032, rnd() * 6, 4.6 + rnd()]), F = filtro();
  return faz(d + r, (t) => { let s = 0; for (const [o, k, p, v] of os) s += o(f * k * (1 + 0.0028 * Math.sin(TAU * v * t + p) * Math.min(1, t * 1.5))); const e = env(t, d + r, a, r) * (trem ? 1 - trem * (0.5 + 0.5 * Math.sin(TAU * 11 * t)) : 1); return F(s / voz, corte + abre * (t / d) , 0.6).lp * e; });
}
const stac = (m, forte = 1) => { const f = hz(m), os = [0.996, 1, 1.0045].map((k) => [serra(f), k]), F = filtro(); return faz(0.26, (t) => { let s = 0; for (const [o, k] of os) s += o(f * k); return F(s / 3 + wn() * 0.12 * Math.exp(-t * 90), 500 + 3600 * forte * Math.exp(-t * 16), 0.9).lp * Math.min(1, t / 0.004) * Math.exp(-t * 13); }); };
// metais: o filtro abre com a força, um pouco de distorção
const metal = (m, d, { forte = 1, a = 0.07, r = 0.35 } = {}) => { const f = hz(m), os = [0.9965, 1, 1.0038, 0.5].map((k) => [serra(f), k]), F = filtro(); return faz(d + r, (t) => { let s = 0; for (const [o, k] of os) s += o(f * k * (1 + 0.003 * Math.sin(TAU * 5 * t) * sm(0.3, 0.9, t) - 0.02 * Math.exp(-t * 28))) * (k === 0.5 ? 0.5 : 1); const e = env(t, d + r, a, r); return Math.tanh(F(s / 3.2, 260 + forte * 2100 * sm(0, a * 2.5, t) * (0.62 + 0.38 * Math.exp(-t * 2.2)), 0.8).lp * 1.9) * 0.62 * e; }); };
const braam = (m, d, forte = 1) => { const os = [0, 0, 12, 12, 19, 24].map((k, i) => [serra(hz(m + k)), hz(m + k) * (1 + (i % 2 ? 1 : -1) * 0.004)]), F = filtro(), G = filtro(); return faz(d, (t) => { let s = 0; for (const [o, f] of os) s += o(f * (1 - 0.035 * sm(0.2, d, t))); const e = Math.min(1, t / 0.03) * Math.exp(-t * 2.1 / d) * sm(0, 0.25, d - t); return Math.tanh(F(Math.tanh(s * 0.9), 180 + 1700 * forte * Math.exp(-t * 1.6 / d) , 1.1).lp * 2.3 + G(s, 90, 1).lp * 0.8) * 0.7 * e; }); };
// coro em "a/o"
const coro = (m, d, { a = 0.6, r = 1, o = 0.4 } = {}) => { const f = hz(m), os = Array.from({ length: 6 }, (_, i) => [serra(f), 1 + (i - 2.5) * 0.004, rnd() * 6, 4.8 + rnd() * 1.2]), F = [filtro(), filtro(), filtro(), filtro()], fr = [mixa(720, 440, o), mixa(1150, 820, o), 2750, 3500], g = [1, 0.62, 0.24, 0.12]; return faz(d + r, (t) => { let s = wn() * 0.08; for (const [q, k, p, v] of os) s += q(f * k * (1 + 0.005 * Math.sin(TAU * v * t + p))) / 6; let y = 0; for (let i = 0; i < 4; i++) y += F[i](s, fr[i], 7).bp * g[i]; return y * 1.5 * env(t, d + r, a, r); }); };
function mixa(a, b, k) { return a + (b - a) * k; }
const piano = (m, forte = 0.7, d = 4) => { const f = hz(m), P = Array.from({ length: 9 }, (_, i) => { const n = i + 1; return [f * n * Math.sqrt(1 + 0.00035 * n * n), Math.pow(n, -1.5 + forte * 0.5), 0.55 + n * 0.42, rnd() * 6]; }); return faz(d, (t) => { let s = 0; for (const [q, g, k, p] of P) if (q < 14000) s += Math.sin(TAU * q * t + p) * g * Math.exp(-t * k); return (s * 0.4 + wn() * 0.05 * Math.exp(-t * 130)) * Math.min(1, t / 0.003) * Math.min(1, (d - t) * 4); }); };
const taiko = (f = 62, d = 1.1, forte = 1) => { let p = 0; const F = filtro(); return faz(d, (t) => { p += f * (1 + 1.5 * Math.exp(-t * 34)) / SR; return Math.tanh((Math.sin(TAU * p) * Math.exp(-t * 5.2 / d) * 1.25 + F(wn(), 900 + 2600 * forte, 0.7).lp * Math.exp(-t * 46) * 0.9) * (0.8 + forte * 0.6)) * Math.min(1, t / 0.001) * Math.min(1, (d - t) * 20); }); };
const caixa = (forte = 1) => { const F = filtro(), G = filtro(); return faz(0.3, (t) => { const x = wn(); return (F(x, 2300, 0.8).bp * 0.9 * Math.exp(-t * 20) + G(x, 330, 5).bp * 0.8 * Math.exp(-t * 26)) * forte; }); };
const prato = (d = 3, forte = 1) => { const F = filtro(), P = Array.from({ length: 14 }, () => [2400 + rnd() * 8200, rnd() * 6]); return faz(d, (t) => { let s = F(wn(), 5200, 0.5).hp * 0.55; for (const [f, p] of P) s += Math.sin(TAU * f * t + p) * 0.03; return s * Math.exp(-t * 2.6 / d * 1.6) * Math.min(1, t / 0.002) * forte * Math.min(1, (d - t) * 6); }); };
const reverso = (d) => prato(d, 1).reverse();
const sube = (d, { de = 200, ate = 5200, tom = 0 } = {}) => { const F = filtro(), o = serra(100), G = filtro(); return faz(d, (t) => { const k = t / d; return (F(wn(), de * (ate / de) ** k, 1.6).bp * 0.9 + (tom ? G(o(tom * 2 ** (k * 2)), 400 + 3500 * k * k, 0.8).lp * 0.35 : 0)) * k * k * k; }); };
const boom = (d = 3, f = 46, forte = 1) => { let p = 0; const F = filtro(); return faz(d, (t) => { p += (f * 0.55 + f * 1.3 * Math.exp(-t * 7)) / SR; return Math.tanh((Math.sin(TAU * p) * Math.exp(-t * 3.4 / d * 1.4) * 1.5 + F(wn(), 130 + 2400 * Math.exp(-t * 9), 0.6).lp * Math.exp(-t * 4.5 / d * 1.5) * 1.1 * forte)) * Math.min(1, t / 0.002) * Math.min(1, (d - t) * 5); }); };
// ---------- efeitos ----------
const zum = (d, f0 = 300, f1 = 1600, q = 1.4) => { const F = filtro(); return faz(d, (t) => { const k = t / d, e = Math.sin(Math.PI * k) ** 1.6; return F(wn(), f0 + (f1 - f0) * Math.sin(Math.PI * Math.min(1, k * 1.15)), q).bp * e; }); };
const soco = (forte = 1) => { let p = 0; const F = filtro(); return faz(0.28, (t) => { p += (70 + 190 * Math.exp(-t * 50)) / SR; return Math.tanh(Math.sin(TAU * p) * Math.exp(-t * 17) * 1.6 + F(wn(), 1700, 0.8).lp * Math.exp(-t * 42) * 1.8 * forte); }); };
const lamina = () => { const P = [1, 1.51, 2.27, 2.9, 3.71, 4.63, 5.8].map((k) => [k * (1350 + rnd() * 260), rnd() * 6, 4 + k * 1.6 + rnd() * 2]); return faz(0.9, (t) => { let s = 0; for (const [f, p, d] of P) s += Math.sin(TAU * f * t + p) * Math.exp(-t * d); return (s * 0.16 + wn() * 0.55 * Math.exp(-t * 75)) * Math.min(1, t / 0.001); }); };
const trovao = (d = 2.6) => { const F = filtro(), G = filtro(); let c = 0; return faz(d, (t) => { if (rnd() < 0.004 * Math.exp(-t * 2.4) * 8) c = 1; c *= 0.9965; const x = wn(); return Math.tanh(F(x, 3800, 0.6).hp * (Math.exp(-t * 24) * 1.6 + c * 0.55 * Math.exp(-t * 3)) + G(x, 170, 0.8).lp * 3.4 * Math.exp(-t * 1.7) * (0.7 + 0.3 * Math.sin(t * 23))) * Math.min(1, (d - t) * 3); }); };
const fogo = (d, forte = 1) => { const F = filtro(), G = filtro(); let c = 0; return faz(d, (t) => { const x = wn(); if (rnd() < 0.0007) c = rnd(); c *= 0.985; return (F(x, 420 + 160 * Math.sin(t * 9), 0.7).lp * 1.5 + G(x, 2600, 0.7).bp * c * 1.4) * env(t, d, 0.15, 0.35) * forte; }); };
const vento = (d, forte = 1, f = 420) => { const F = filtro(), G = filtro(); return faz(d, (t) => { const u = 0.55 + 0.3 * Math.sin(t * 0.9 + 1) + 0.15 * Math.sin(t * 2.3); const x = wn(); return (F(x, f * (0.7 + u * 0.8), 1.7).bp + G(x, f * 2.6 * (0.6 + u), 3).bp * 0.22) * u * env(t, d, Math.min(1.5, d * 0.3), Math.min(1.5, d * 0.3)) * forte; }); };
// rosnado / rugido: cordas vocais irregulares passando pela garganta
const urro = (d, { f = 58, sobe = 1.35, aspero = 1, forma = 1 } = {}) => { let p = 0, j = 0; const F = [filtro(), filtro(), filtro(), filtro()]; return faz(d, (t, i) => { if (i % 160 === 0) j += (wn() * 0.17 * aspero - j) * 0.6; const k = t / d, tom = f * (1 + (sobe - 1) * Math.sin(Math.PI * Math.min(1, k * 1.25))) * (1 + j); p += tom / SR; p %= 1; const g = Math.pow(1 - p, 2.2) * 2 - 0.6, am = 0.62 + 0.38 * Math.sin(TAU * 23 * t + 2 * Math.sin(t * 9)), s = g * am + wn() * 0.42 * aspero * (0.4 + g * 0.5); const abre = Math.sin(Math.PI * Math.min(1, k * 1.1)); return Math.tanh((F[0](s, (260 + 260 * abre) * forma, 3.2).bp * 1.8 + F[1](s, (640 + 500 * abre) * forma, 4).bp * 1.1 + F[2](s, 1900 * forma, 4).bp * 0.45 * abre + F[3](s, 120, 1).lp * 0.9) * 2.1) * sm(0, 0.14, t) * sm(0, d * 0.42, d - t); }); };
const passo = (forte = 1) => { const F = filtro(); let p = 0; return faz(0.5, (t) => { p += (38 + 46 * Math.exp(-t * 26)) / SR; return Math.tanh(Math.sin(TAU * p) * Math.exp(-t * 9) * 1.5 * forte + F(wn(), 620, 0.7).lp * Math.exp(-t * 28) * 0.8 * forte); }); };
const coracao = () => { const a = taiko(46, 0.5, 0), n = Math.round(0.24 * SR), s = new Float32Array(a.length + n); for (let i = 0; i < a.length; i++) { s[i] += a[i]; s[i + n] += a[i] * 0.65; } return s; };

// ---------------------------------------------------------------------------
// MÚSICA: ré menor, 100 batidas por minuto (compasso de 2,4 s)
// ---------------------------------------------------------------------------
const B = 0.6, C = 2.4;
const AC = { Dm: [38, 50, 57, 62, 65], Bb: [34, 46, 53, 62, 65], F: [41, 53, 57, 60, 65], C: [36, 48, 55, 60, 64], Eb: [39, 51, 58, 63, 67], A: [33, 45, 52, 61, 64], Gm: [43, 55, 58, 62, 67], D: [38, 50, 57, 62, 66] };
const TEMA = [[62, 0, 2], [69, 2, 2], [74, 4, 1.5], [72, 5.5, 0.5], [70, 6, 2], [69, 8, 2], [65, 10, 1], [69, 11, 1], [67, 12, 3], [64, 15, 1]]; // nota, batida, duração

// 1. calmaria (0 a 21,6)
poe(mus, 0, cordas(38, 21, { a: 4, r: 1.2, corte: 260, abre: 500 }), 0.34, 0, 0.5); poe(mus, 0.4, cordas(45, 20.5, { a: 5, r: 1, corte: 300, abre: 500 }), 0.17, 0.2, 0.5);
['Dm', 'Bb', 'F', 'C', 'Dm', 'Bb', 'F', 'A'].forEach((c, i) => { const t = C * (i + 1), f = 0.5 + i * 0.075; AC[c].slice(1).forEach((m, k) => { poe(mus, t, cordas(m + 12 * (k > 2), C, { a: 0.8, r: 1.1, corte: 700 + i * 190 }), 0.115 * f, [-0.6, 0.5, -0.25, 0.3][k], 0.55); }); if (i >= 4) poe(mus, t, coro(AC[c][3], C, { a: 0.9 }), 0.16 * f, -0.2, 0.7), poe(mus, t, coro(AC[c][2], C, { a: 0.9 }), 0.16 * f, 0.25, 0.7); });
[[74, 1, 0], [69, 1, 2], [77, 2, 0], [74, 2, 2], [72, 3, 0], [69, 3, 1.5], [67, 4, 0], [64, 4, 2], [74, 5, 0], [81, 5, 2], [77, 6, 0], [74, 6, 1], [82, 6, 2], [81, 7, 0], [77, 7, 1.5], [72, 7, 2.5], [76, 8, 0], [73, 8, 1], [69, 8, 2]].forEach(([m, c, b]) => { poe(mus, c * C + b * B, piano(m, 0.35 + c * 0.05, 4.5), 0.27, (m - 73) * 0.03, 0.75); if (c > 4) poe(mus, c * C + b * B, piano(m - 12, 0.4, 3.5), 0.13, -0.2, 0.6); });
for (let c = 5; c < 9; c++) for (let b = 0; b < 4; b += c < 7 ? 2 : 1) poe(mus, c * C + b * B, taiko(52, 1.2, 0.1 + (c - 5) * 0.13), 0.2 + (c - 5) * 0.08, 0, 0.45);
poe(mus, 19.2, sube(2.4, { tom: 110 }), 0.42, 0, 0.35); poe(mus, 19.9, reverso(1.7), 0.34, 0, 0.3);

// 2. ação (21,6 a 45,6)
const impacto = (t, g = 1) => { poe(mus, t, boom(3.4, 48), 0.72 * g, 0, 0.35); poe(mus, t, prato(3.4), 0.24 * g, 0.15, 0.4); poe(mus, t, braam(26, 2.6), 0.5 * g, 0, 0.4); };
const PAD = [0, 0, 7, 0, 12, 0, 7, 3, 0, 0, 7, 0, 12, 10, 7, 3];
const osti = (t, c, g = 1, oit = 0) => { const r = AC[c][1], maior = 'BbFC'.includes(c) || c === 'Eb' || c === 'A'; for (let i = 0; i < 16; i++) { let k = PAD[i]; if (k === 3 && maior) k = 4; if (k === 10 && maior) k = 9; const a = i % 4 === 0 ? 1 : 0.62; poe(mus, t + i * 0.15, stac(r + k + oit, a), 0.36 * g * a, -0.4, 0.25); poe(mus, t + i * 0.15, stac(r + k + 12 + oit, a * 0.9), 0.17 * g * a, 0.45, 0.3); } };
const bat = (t, n = 1, g = 1) => { for (const [b, f, v] of [[0, 56, 1], [0.75, 74, 0.5], [1.5, 60, 0.8], [2, 56, 0.9], [2.75, 74, 0.55], [3, 66, 0.7], [3.5, 80, 0.6]]) poe(mus, t + b * B, taiko(f, 0.95, v), 0.5 * v * g, (f - 65) * 0.02, 0.28); if (n > 1) { for (let i = 0; i < 16; i++) poe(mus, t + i * 0.15, caixa(i % 4 === 2 ? 0.9 : 0.35), 0.16 * g, 0.2, 0.25); poe(mus, t + 2 * B, caixa(1), 0.3 * g, 0, 0.35); poe(mus, t + 1 * B, caixa(1), 0.24 * g, 0, 0.35); } };
const bloco = (t, c, d, g = 1, forte = 1) => { AC[c].forEach((m, k) => { poe(mus, t, cordas(m + (k > 2 ? 12 : 0), d - 0.1, { a: 0.06, r: 0.25, corte: 1500 + 900 * forte }), 0.1 * g, [0, -0.5, 0.4, -0.3, 0.5][k], 0.35); if (k < 4) poe(mus, t, metal(m, d - 0.15, { forte }), (k ? 0.13 : 0.19) * g, [0, -0.25, 0.25, 0][k], 0.35); }); };
const tema = (t0, g = 1, oit = 0, ate = 99) => TEMA.forEach(([m, b, d]) => { if (b >= ate) return; poe(mus, t0 + b * B, metal(m + oit, d * B - 0.05, { forte: 1.25, a: 0.05 }), 0.3 * g, -0.1, 0.5); poe(mus, t0 + b * B, cordas(m + 12 + oit, d * B, { a: 0.06, r: 0.25, corte: 3400 }), 0.17 * g, 0.2, 0.5); });
impacto(21.6);
['Dm', 'Bb', 'F', 'C', 'Dm', 'Bb', 'F', 'C'].forEach((c, i) => { const t = 21.6 + i * C; osti(t, c, i < 2 ? 0.85 : 1); bat(t, i >= 4 ? 2 : 1, i < 2 ? 0.85 : 1); if (i >= 2) bloco(t, c, C, i < 4 ? 0.75 : 1, i < 4 ? 0.7 : 1); else poe(mus, t, metal(AC[c][0] + 12, C - 0.2, { forte: 0.7 }), 0.2); if (i === 4) impacto(t, 0.75); });
tema(21.6 + 4 * C, 1);
for (let i = 0; i < 4; i++) { poe(mus, 31.2 + i * C, coro(AC[['Dm', 'Bb', 'F', 'C'][i]][3] + 12, C, { a: 0.15, r: 0.4, o: 0.1 }), 0.2, -0.3, 0.6); poe(mus, 31.2 + i * C, coro(AC[['Dm', 'Bb', 'F', 'C'][i]][4], C, { a: 0.15, r: 0.4, o: 0.1 }), 0.2, 0.3, 0.6); }
// subida do Power Up
poe(mus, 40.8, boom(3, 44), 0.5, 0, 0.4); poe(mus, 40.8, cordas(38, 4.6, { a: 0.2, r: 0.15, corte: 400, abre: 2600, trem: 0.55 }), 0.42, 0, 0.35); [50, 57, 62, 65].forEach((m, k) => poe(mus, 40.8, cordas(m, 4.6, { a: 1.8, r: 0.1, corte: 500, abre: 3800, trem: 0.4 }), 0.15, [-0.5, 0.4, -0.2, 0.5][k], 0.4));
for (let t = 0, i = 0; t < 4.55; i++) { const k = t / 4.8; poe(mus, 40.8 + t, k < 0.5 ? taiko(60, 0.8, 0.3 + k) : caixa(0.35 + k * 0.7), k < 0.5 ? 0.42 : 0.24 + 0.22 * k, (i % 2 ? 0.2 : -0.2), 0.3); t += k < 0.25 ? 0.6 : k < 0.5 ? 0.3 : k < 0.75 ? 0.15 : 0.075; }
poe(mus, 41.6, sube(3.9, { tom: 73 }), 0.5, 0, 0.3); poe(mus, 43.4, reverso(2.1), 0.36, 0, 0.3);

// 3. o Colosso (45,6 a 67,2)
impacto(45.6, 1.15); poe(mus, 45.6, braam(26, 3.6, 1.3), 0.5, 0, 0.5); poe(mus, 48, braam(27, 2.3, 1.2), 0.55, 0, 0.5); poe(mus, 48, boom(2.6, 44), 0.5, 0, 0.4);
[50, 56, 62].forEach((m, k) => poe(mus, 46.2, cordas(m, 4, { a: 1.4, r: 0.3, corte: 600, abre: 1500, trem: 0.5 }), 0.13, (k - 1) * 0.5, 0.5)); for (const b of [2, 3, 3.5, 6, 7, 7.25, 7.5, 7.75]) poe(mus, 45.6 + b * B, taiko(50, 1.2, 0.9), 0.5, 0, 0.4);
['Dm', 'Eb', 'Dm', 'C', 'A'].forEach((c, i) => { const t = 50.4 + i * C; osti(t, c, 1.05, i > 2 ? 12 : 0); bat(t, 2, 1.12); bloco(t, c, C, 1.05, 1.15); poe(mus, t, braam(AC[c][0] - 12, 1.7, 1), 0.36, 0, 0.35); [0, 2].forEach((b) => poe(mus, t + b * B, taiko(44, 1.3, 1), 0.42, 0, 0.35)); poe(mus, t, coro(AC[c][3], C, { a: 0.1, r: 0.3, o: 0 }), 0.24, -0.3, 0.55); poe(mus, t, coro(AC[c][4] + 12, C, { a: 0.1, r: 0.3, o: 0 }), 0.2, 0.3, 0.55); });
TEMA.filter(([, b]) => b < 8).forEach(([m, b, d]) => poe(mus, 55.2 + b * B, metal(m === 70 ? 67 : m, d * B - 0.05, { forte: 1.3, a: 0.04 }), 0.26, 0.1, 0.45)); poe(mus, 60, sube(2.35, { tom: 82 }), 0.42, 0, 0.3);
// a queda: a bateria some, fica o coro
impacto(62.4, 1.1); [['Bb', 62.4], ['C', 64.8]].forEach(([c, t], i) => AC[c].forEach((m, k) => { poe(mus, t, coro(m + (k > 0 ? 12 : 12), C, { a: 0.35, r: 0.8, o: 0.2 }), 0.2, [0, -0.5, 0.5, -0.2, 0.3][k], 0.8); poe(mus, t, cordas(m + (k > 1 ? 12 : 0), C, { a: 0.3, r: 0.7, corte: 1500 + i * 900 }), 0.13, [0, 0.5, -0.5, 0.2, -0.3][k], 0.6); }));
[[74, 0, 2], [77, 2, 2], [79, 4, 2], [76, 6, 2]].forEach(([m, b, d]) => poe(mus, 62.4 + b * B, cordas(m, d * B, { a: 0.2, r: 0.4, corte: 3000 }), 0.22, 0.1, 0.7)); poe(mus, 65, sube(2.2, { tom: 98 }), 0.4, 0, 0.3); poe(mus, 65.2, reverso(2), 0.4, 0, 0.3);
// título
impacto(67.2, 1.25); ['Dm', 'Bb'].forEach((c, i) => { const t = 67.2 + i * C; bloco(t, c, C, 1, 1); AC[c].forEach((m, k) => poe(mus, t, coro(m + 12, C, { a: 0.1, r: i ? 2.4 : 0.4, o: 0.1 }), 0.17, (k - 2) * 0.25, 0.8)); }); tema(67.2, 1.05, 0, 8); poe(mus, 69.6, boom(3, 44), 0.5, 0, 0.5); poe(mus, 72, cordas(38, 1.2, { a: 0.1, r: 2.4, corte: 420 }), 0.3, 0, 0.7); for (const b of [2, 3, 3.5]) poe(mus, 67.2 + b * B, taiko(54, 1.1, 0.8), 0.45, 0, 0.4);

// 4. o que vem aí (73,2 em diante)
poe(mus, 73.6, cordas(26, 11.4, { a: 3, r: 0.12, corte: 150, abre: 420 }), 0.6, 0, 0.4); poe(mus, 74, cordas(38, 11, { a: 3, r: 0.12, corte: 170, abre: 300 }), 0.24, 0, 0.5);
for (let t = 74.2, i = 0; t < 82.4; t += 1.2 - i * 0.035, i++) poe(mus, t, coracao(), 0.34 + i * 0.045, 0, 0.3);
[62, 63, 68, 69].forEach((m, k) => poe(mus, 78, cordas(m + 12, 4.7, { a: 3.6, r: 0.05, corte: 900, abre: 3800, trem: 0.5 }), 0.1, (k - 1.5) * 0.5, 0.7)); [[86, 75], [87, 76.8], [81, 79.2]].forEach(([m, t]) => poe(mus, t, piano(m, 0.25, 5), 0.16, 0.4, 1.4));
poe(mus, 79.6, sube(3.1, { de: 120, ate: 3200, tom: 55 }), 0.4, 0, 0.4);
// os olhos acendem
poe(mus, 82.75, boom(3, 40), 0.85, 0, 0.6); poe(mus, 82.75, braam(26, 2.5, 1.5), 0.62, 0, 0.6); [74, 75, 80, 81].forEach((m, k) => poe(mus, 82.75, cordas(m, 2.35, { a: 0.02, r: 0.06, corte: 4200, trem: 0.6 }), 0.13, (k - 1.5) * 0.5, 0.6)); poe(mus, 83.6, reverso(1.6), 0.32, 0, 0.2);
// tela preta
poe(mus, 85.2, boom(4.5, 38), 0.95, 0, 0.9); poe(mus, 88.7, braam(26, 2.4, 0.7), 0.42, 0, 0.9); poe(mus, 88.7, boom(2.4, 40), 0.5, 0, 0.7); poe(mus, 88.72, piano(74, 0.4, 2.4), 0.2, 0, 1.2);

// ---------------------------------------------------------------------------
// EFEITOS
// ---------------------------------------------------------------------------
const longe = (d) => 1 / (1 + Math.max(0, (d || 6) - 5) * 0.05);
const PODER = { 'fogo-projetil-3': (t) => { poe(fx, t, fogo(1.5, 1), 0.7, -0.1, 0.2); poe(fx, t + 1.05, zum(0.9, 200, 1500), 0.8, 0, 0.3); }, fireball: (t) => poe(fx, t, fogo(1, 0.8), 0.4, 0.2, 0.2), wtornado: () => {}, cp_poder_2: (t) => { poe(fx, t, urro(2, { f: 40, aspero: 0.2, forma: 0.7 }), 0.22, 0, 0.5); }, lstrike: (t) => poe(fx, t, sube(0.5, { de: 900, ate: 7000 }), 0.4, 0, 0.2), lspear: (t) => poe(fx, t, trovao(1.6), 0.35, 0.4, 0.3), windpalm: (t) => poe(fx, t + 0.5, zum(0.8, 300, 2200), 0.6, -0.2, 0.3) };
let nEv = 0; const conta = {};
for (const c of cenas) {
  let ultTremor = -1, ultGolpe = -1, ultChefe = {};
  for (const e of c.eventos) {
    const t = c.ini + e.t; if (e.t < 0 || e.t > c.dur) continue; nEv++; conta[e.k] = (conta[e.k] || 0) + 1;
    if (e.k === 'tremor') { const a = Math.min(1, e.a); if (a < 0.12 || e.t - ultTremor < (a > 0.5 ? 0.14 : 0.3)) continue; ultTremor = e.t; poe(fx, t, boom(1 + a * 2, 54 - a * 12, 1.2), 0.25 + a * 0.55, 0, 0.35); }
    else if (e.k === 'golpe') { if (e.t - ultGolpe < 0.05) continue; ultGolpe = e.t; const g = longe(e.d); poe(fx, t, soco(1), 0.85 * g, 0, 0.18); if (e.arma === 'sword') poe(fx, t, lamina(), 0.5 * g, 0.15, 0.4); }
    else if (e.k === 'poder') (PODER[e.id] || ((q) => poe(fx, q, zum(0.7), 0.5)))(t);
    else if (e.k === 'chefe' && e.e && e.t - (ultChefe[e.e] ?? -9) > 0.35) ultChefe[e.e] = e.t;
  }
}
// ambiente e gestos de cada cena
poe(fx, 0, vento(7, 0.8, 380), 0.34, -0.3, 0.3); poe(fx, 0.5, vento(6, 0.6, 620), 0.2, 0.5, 0.3);
for (let i = 0; i < 9; i++) { const t0 = 1.2 + i * 0.85 + rnd() * 0.5, f = 2900 + rnd() * 1500; poe(fx, t0, faz(0.22, (t) => Math.sin(TAU * (f * t + 26 * Math.sin(TAU * 19 * t))) * Math.sin(Math.PI * t / 0.22) ** 2), 0.035, rnd() * 1.6 - 0.8, 0.8); } // pássaros
for (let i = 0; i < 6; i++) poe(fx, 6.2 + i * 0.52, passo(0.35), 0.13, i % 2 ? 0.2 : -0.2, 0.2);
for (let i = 0; i < 12; i++) poe(fx, 9.7 + i * 0.29, passo(0.6), 0.26, (i % 3 - 1) * 0.4, 0.25);
poe(fx, 13.2, vento(8.6, 1, 480), 0.36, 0.3, 0.3); poe(fx, 21.7, zum(1.4, 250, 1500), 0.6, 0.2, 0.3); poe(fx, 22.4, vento(4, 1.4, 760), 0.5, 0, 0.25); poe(fx, 23.9, zum(1.3, 300, 2400), 0.7, -0.5, 0.3); poe(fx, 25.2, zum(1.1, 300, 2200), 0.6, 0.5, 0.3);
[26.6, 27.28, 28.1].forEach((t, i) => poe(fx, t, zum(0.32, 700, 3400), 0.5, i % 2 ? 0.4 : -0.4, 0.3)); [28.92, 29.48, 30.9].forEach((t) => poe(fx, t, zum(0.3, 400, 1900), 0.4, 0, 0.2));
poe(fx, 31.2, fogo(2.4, 1.1), 0.5, 0, 0.25); poe(fx, 31.5, zum(1.0, 160, 1300), 0.8, 0, 0.3);
poe(fx, 33.5, vento(2.9, 2.2, 300), 0.75, -0.2, 0.3); poe(fx, 33.5, vento(2.9, 2, 900), 0.45, 0.4, 0.3);
poe(fx, 36, faz(2.5, (t) => Math.tanh(Math.sin(TAU * (34 + 5 * Math.sin(t * 5)) * t) * 1.4 + Math.sin(TAU * 51 * t) * 0.6) * env(t, 2.5, 0.1, 0.3)), 0.4, 0, 0.5); poe(fx, 36, zum(2.4, 180, 900, 3), 0.7, 0, 0.6);
poe(fx, 39.0, trovao(2.6), 1.05, 0, 0.4); poe(fx, 40.8, vento(4.8, 1.6, 420), 0.4, 0, 0.3); poe(fx, 42.8, trovao(2.4), 0.8, -0.2, 0.4); poe(fx, 43.7, trovao(1.8), 0.4, 0.5, 0.4);
poe(fx, 47.8, urro(2.7, { f: 52, sobe: 1.5 }), 1.0, 0, 0.6); poe(fx, 47.8, urro(2.7, { f: 78, sobe: 1.35, forma: 1.25 }), 0.42, 0.2, 0.6);
poe(fx, 50.6, urro(0.9, { f: 60 }), 0.4, -0.2, 0.4); poe(fx, 51.0, zum(0.9, 200, 1100), 0.7, 0.3, 0.3); poe(fx, 52.9, urro(1.1, { f: 56 }), 0.5, 0, 0.4); [55.4, 56.1, 56.8].forEach((t) => { poe(fx, t, zum(0.3, 700, 3200), 0.5, 0, 0.3); poe(fx, t + 0.16, lamina(), 0.42, 0.1, 0.4); poe(fx, t + 0.16, soco(1), 0.6, 0, 0.25); });
poe(fx, 32.63, trovao(1.8), 0.45, -0.3, 0.4); poe(fx, 54.5, trovao(1.4), 0.35, 0.1, 0.4);
poe(fx, 57.6, fogo(1.7, 2), 0.9, 0, 0.3); poe(fx, 57.6, faz(1.6, (t) => Math.tanh(Math.sin(TAU * 73 * t + 3 * Math.sin(TAU * 31 * t)) * 1.5) * env(t, 1.6, 0.05, 0.4)), 0.3, 0, 0.3);
poe(fx, 60, sube(0.85, { de: 300, ate: 5000 }), 0.55, 0, 0.3); poe(fx, 62.5, urro(3, { f: 60, sobe: 0.62 }), 0.8, 0, 0.7); poe(fx, 65.83, boom(1.8, 42, 1.4), 0.8, 0, 0.5);
poe(fx, 73.2, vento(12, 1, 330), 0.4, -0.2, 0.4); poe(fx, 74.5, vento(9, 0.8, 700), 0.16, 0.5, 0.5);
for (let t = 79.0, i = 0; t < 82.3; t += 0.82, i++) { poe(fx, t, passo(1.2), 0.45 + i * 0.13, i % 2 ? 0.15 : -0.15, 0.6); poe(fx, t, boom(1, 40, 0.8), 0.16 + i * 0.07, 0, 0.5); }
poe(fx, 80.6, urro(1.6, { f: 38, sobe: 1.1, aspero: 0.8, forma: 0.75 }), 0.28, 0, 0.6); poe(fx, 82.85, urro(2.4, { f: 44, sobe: 1.2, forma: 0.85 }), 0.72, 0, 0.6); poe(fx, 85.9, urro(2.6, { f: 36, sobe: 1.12, aspero: 0.8, forma: 0.72 }), 0.5, 0, 1.0);

// ---------------------------------------------------------------------------
// eco de sala grande (convolução por FFT), mistura e acabamento
// ---------------------------------------------------------------------------
function fft(re, im, inv) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let len = 2; len <= n; len <<= 1) { const h = len >> 1, a = (inv ? 1 : -1) * TAU / len, cw = new Float64Array(h), sw = new Float64Array(h); for (let k = 0; k < h; k++) { cw[k] = Math.cos(a * k); sw[k] = Math.sin(a * k); } for (let i = 0; i < n; i += len) for (let k = 0; k < h; k++) { const p = i + k, q = p + h, x = re[q] * cw[k] - im[q] * sw[k], y = re[q] * sw[k] + im[q] * cw[k]; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } } if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; } }
function eco(x, sem) {
  const L = Math.round(2.9 * SR), M = 1 << 18, bl = M - L, hr = new Float64Array(M), hi = new Float64Array(M), F = filtro(), H = filtro(); sd = sem; let s2 = 0;
  for (let i = 0; i < L; i++) { const t = i / SR, v = H(F(wn(), 7600 * Math.exp(-t * 0.9) + 700, 0.6).lp, 130, 0.7).hp * Math.exp(-t * 2.35) * sm(0, 0.03, t); hr[i] = v; s2 += v * v; } const g = 1 / Math.sqrt(s2); for (let i = 0; i < L; i++) hr[i] *= g; fft(hr, hi);
  const y = new Float32Array(N); for (let o = 0; o < N; o += bl) { const re = new Float64Array(M), im = new Float64Array(M); for (let i = 0; i < bl && o + i < N; i++) re[i] = x[o + i]; fft(re, im); for (let i = 0; i < M; i++) { const a = re[i], b = im[i]; re[i] = a * hr[i] - b * hi[i]; im[i] = a * hi[i] + b * hr[i]; } fft(re, im, true); for (let i = 0; i < M && o + i < N; i++) y[o + i] += re[i]; } return y;
}
const sL = new Float32Array(N), sR = new Float32Array(N); for (let i = 0; i < N; i++) { sL[i] = mus.sL[i] + fx.sL[i]; sR[i] = mus.sR[i] + fx.sR[i]; }
const eL = eco(sL, 11), eR = eco(sR, 23), L = new Float32Array(N), R = new Float32Array(N), hp = [filtro(), filtro()];
// os efeitos abaixam um pouco a música quando batem forte
let ab = 0; for (let i = 0; i < N; i++) { const p = Math.max(Math.abs(fx.L[i]), Math.abs(fx.R[i])); ab = p > ab ? ab + (p - ab) * 0.01 : ab * 0.99994; const d = 1 - Math.min(0.38, ab * 0.45), t = i / SR; const seco = t > 73.2 && t < 73.3 ? 0.9 : 1; L[i] = hp[0]((mus.L[i] * d + fx.L[i] * 0.95 + eL[i] * 0.8) * seco, 26, 0.7).hp; R[i] = hp[1]((mus.R[i] * d + fx.R[i] * 0.95 + eR[i] * 0.8) * seco, 26, 0.7).hp; }
// volume de cada parte (contraste entre calma e ação)
const CURVA = [[0, 1.9], [13, 1.5], [21.5, 1.25], [21.6, 1], [40.7, 1], [41, 0.85], [45.5, 1.1], [45.6, 1.05], [62.4, 1.05], [67.2, 1.15], [73, 1], [73.3, 0.62], [78, 0.62], [82.6, 0.85], [82.75, 1.15], [85.2, 1.15], [91.2, 1.1]];
for (let i = 0, j = 0; i < N; i++) { const t = i / SR; while (j < CURVA.length - 2 && t > CURVA[j + 1][0]) j++; const [a, x] = CURVA[j], [b, y] = CURVA[j + 1], k = x + (y - x) * cl((t - a) / (b - a), 0, 1); L[i] *= k; R[i] *= k; }
// brilho: realça os agudos
{ const A = filtro(), B2 = filtro(); for (let i = 0; i < N; i++) { L[i] += A(L[i], 2600, 0.6).hp * 0.95; R[i] += B2(R[i], 2600, 0.6).hp * 0.95; } }
// limitador: olha 5 ms à frente e nunca passa do teto
const ALVO = +(process.env.VOLUME || 0.5), TETO = 0.89, LA = 240, ganho = new Float32Array(N); for (let i = 0; i < N; i++) { const p = Math.max(Math.abs(L[i]), Math.abs(R[i])) * ALVO; ganho[i] = p > TETO ? TETO / p : 1; }
const mn = new Float32Array(N); { const dq = []; let h = 0; for (let i = 0; i < N + LA; i++) { if (i < N) { while (dq.length > h && ganho[dq[dq.length - 1]] >= ganho[i]) dq.pop(); dq.push(i); } const o = i - LA; if (o >= 0) { while (dq[h] < o) h++; mn[o] = ganho[dq[h]]; } } }
let g = 1; let redu = 0; for (let i = 0; i < N; i++) { g = mn[i] < g ? g + (mn[i] - g) * 0.025 : g + (mn[i] - g) * 0.00016; const k = Math.min(g, 1) * ALVO, fim = sm(0, 1.2, DUR - i / SR), c = (v) => Math.max(-0.93, Math.min(0.93, v)); redu = Math.max(redu, 1 - g); L[i] = c(L[i] * k) * fim; R[i] = c(R[i] * k) * fim; }
const w = Buffer.alloc(44 + N * 4); w.write('RIFF', 0); w.writeUInt32LE(36 + N * 4, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(2, 22); w.writeUInt32LE(SR, 24); w.writeUInt32LE(SR * 4, 28); w.writeUInt16LE(4, 32); w.writeUInt16LE(16, 34); w.write('data', 36); w.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) { w.writeInt16LE(Math.round(L[i] * 32767), 44 + i * 4); w.writeInt16LE(Math.round(R[i] * 32767), 46 + i * 4); }
fs.writeFileSync(path.join(pasta, 'trilha.wav'), w);
// relatório: volume por trecho, estouros
const db = (v) => (20 * Math.log10(v + 1e-9)).toFixed(1); const rms = (a, b) => { let s = 0, p = 0; for (let i = a * SR | 0; i < Math.min(N, b * SR); i++) { s += L[i] * L[i] + R[i] * R[i]; p = Math.max(p, Math.abs(L[i]), Math.abs(R[i])); } return `${db(Math.sqrt(s / 2 / ((b - a) * SR)))} dB (pico ${db(p)})`; };
let nan = 0, est = 0; for (let i = 0; i < N; i++) { if (!(L[i] === L[i])) nan++; if (Math.abs(L[i]) > 0.925 || Math.abs(R[i]) > 0.925) est++; }
console.log('eventos', nEv, JSON.stringify(conta), 'cenas', cenas.length, 'nan', nan, 'cortes', est, 'redução máx', db(1 - redu));
for (const [n, a, b] of [['calmaria', 0, 10], ['torre', 13, 21.6], ['ação', 21.6, 31.2], ['poderes', 31.2, 40.8], ['subida', 40.8, 45.6], ['colosso', 45.6, 50.4], ['batalha', 50.4, 62.4], ['queda', 62.4, 67.2], ['título', 67.2, 73.2], ['torre à noite', 73.2, 78], ['silhueta', 78, 82.7], ['olhos', 82.7, 85.2], ['fim', 85.2, 91.2]]) console.log(n.padEnd(14), rms(a, b));

const faixa = (a, b) => { const F = [80, 250, 2000, 6000].map(() => filtro()), e = [0, 0, 0, 0, 0]; for (let i = a * SR | 0; i < Math.min(N, b * SR); i++) { let x = (L[i] + R[i]) / 2; [80, 250, 2000, 6000].forEach((f, k) => { const o = F[k](x, f, 0.7); e[k] += o.lp * o.lp; x = o.hp; }); e[4] += x * x; } const n = (b - a) * SR; return e.map((v) => db(Math.sqrt(v / n))).join(' / '); };
console.log('faixas (sub / grave / médio / presença / brilho)'); for (const [n, a, b] of [['calmaria', 2, 12], ['ação', 26, 40], ['batalha', 50.4, 62.4], ['título', 67.2, 72], ['silhueta', 78, 82.7]]) console.log(n.padEnd(10), faixa(a, b));
