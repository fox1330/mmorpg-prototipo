// ---------------------------------------------------------------------------
// Casas térreas da cidade: jardim com cerca, alpendre, floreiras, caixa de correio, telhado com calha e cores variadas.
//   node tools/casas-cidade.mjs      refaz SÓ as peças "cj..." (e a cor das casas que ainda têm a cor de fábrica)
// ---------------------------------------------------------------------------
import { abre, sorteio, NS } from './lib-mapa.mjs';
const m = abre('cj', 'casas-cidade'), { add, prop } = m, R = sorteio(515), pick = (a) => a[Math.floor(R() * a.length)], ob = m.map.objects, G0 = 0.22;
const FABRICA = ['#b8a27a', '#c9bb9c', '#b89f8c', '#a9ad9c'], CORES = ['#e3cf9e', '#d99f86', '#a9c0b4', '#e6dccb', '#9fb4c6', '#d6b0a8', '#c8c79a', '#e2b98a'], BR = '#efe9dc', PORTA = ['#8a3a2c', '#2f5a48', '#33506e', '#7a5a2c'];
const casas = ob.filter((o) => o.name === 'Casa' && /^c\d+$/.test(o.id)), blocos = ob.filter((o) => o.name === 'Calçada' && /^c\d+$/.test(o.id));
casas.forEach((h, i) => {
  const cor = CORES[(i * 3) % CORES.length]; if (FABRICA.includes(h.color)) h.color = cor;
  const b = blocos.find((q) => Math.abs(q.x - h.x) < q.w / 2 && Math.abs(q.z - h.z) < q.d / 2), s = b && h.z > b.z + 1 ? 1 : -1, face = h.z + (s * h.d) / 2, ry = s > 0 ? 0 : 180, x = h.x, W = h.w, top = h.y + h.h, por = PORTA[i % 4], Z = (d) => face + s * d;
  m.folder = 'Cidade/Casas/Jardins';
  // alpendre com telhadinho, dois pilares e degrau
  add('Alpendre (piso)', 'pedra', x, Z(0.8), G0, 2.6, 0.16, 1.6, { color: '#bdb3a0' }); add('Alpendre (telhado)', 'telhado', x, Z(0.85), top - 0.95, 3, 0.6, 1.8, { type: 'ramp', color: i % 2 ? '#8a4630' : '#4a525c', ry: s > 0 ? 180 : 0, solid: false }); add('Alpendre (viga)', 'madeira', x, Z(1.6), top - 1.08, 2.9, 0.16, 0.16, { color: BR, solid: false });
  for (const q of [-1.2, 1.2]) add('Alpendre (pilar)', 'madeira', x + q, Z(1.6), G0 + 0.1, 0.15, top - 1.1 - G0, 0.15, { color: BR }); prop('int-luz', x, Z(0.8), top - 1.02, ry, { s: 0.4, solid: false });
  for (const q of [-1.6, 1.6]) if (R() < 0.75) prop('vaso', x + q * 0.62, Z(0.4), G0 + 0.16, 0, { s: 0.62, solid: false });
  // jardins dos dois lados do caminho
  const Dg = 2.5, Lg = W / 2 - 1.45; for (const q of [-1, 1]) {
    const cx = x + q * (1.45 + Lg / 2); add('Jardim (gramado)', 'grama', cx, Z(Dg / 2), G0 - 0.02, Lg, 0.09, Dg, { type: 'floor', color: '#7a9a48', solid: false });
    const n = Math.round(Lg / 0.34); void n; add('Cerquinha (travessa)', 'madeira', cx, Z(Dg), G0 + 0.24, Lg, 0.07, 0.05, { color: BR, solid: false }); prop('gradil', cx, Z(Dg), G0, 0, { sx: Lg / 3, sy: 0.46, color: BR }); prop('gradil', x + q * (W / 2), Z(Dg / 2), G0, 90, { sx: Dg / 3, sy: 0.46 });
    prop('roseira', cx + q * 0.4, Z(0.62), G0, ry, { sx: 0.95, color: pick(['#d8506a', '#f0d060', '#f3efe6', '#d878b0', '#e8803a']), solid: false }); if (R() < 0.6) prop('arbusto', cx + q * (Lg / 2 - 0.8), Z(1.75), G0, R() * 360, { s: 0.75, solid: false }); else prop('urna', cx + q * (Lg / 2 - 0.8), Z(1.7), G0, 0, { s: 0.7, type: 'cylinder' });
    prop('floreira', x + q * 3.25, Z(0.16), h.y + 0.62, ry, { sx: 1.1, solid: false });
  }
  add('Caixa de correio (poste)', 'madeira', x + 1.7, Z(Dg + 0.12), G0, 0.09, 1.05, 0.09, { color: BR, solid: false }); add('Caixa de correio', 'metal', x + 1.7, Z(Dg + 0.12), G0 + 1.02, 0.24, 0.24, 0.42, { color: por, solid: false });
  // calha, canos de chuva, antena e lateral com coisas de casa
  for (const q of [-1, 1]) { add('Calha', 'metal', x, h.z + q * (h.d / 2 + 0.33), top - 0.06, W + 0.7, 0.12, 0.13, { color: '#d9d4c8', solid: false }); add('Cano da calha', 'metal', x + q * (W / 2 - 0.12), h.z + q * (h.d / 2 + 0.1), G0, 0.09, top - G0, 0.09, { color: '#d9d4c8', solid: false }); }
  prop('antena', x + 2.6, h.z + 1.4, top + 0.9, R() * 360, { s: 0.55, solid: false }); const lat = h.x > (b?.x ?? h.x) ? -1 : 1, lx = x + lat * (W / 2 + 0.45); if (R() < 0.6) prop('bici', lx, h.z + 1.5, G0, 90, { solid: false }); else prop('latas', lx, h.z - 1, G0, 90, { solid: false }); if (R() < 0.5) prop('hera', x + lat * (W / 2 + 0.12), h.z - 2, G0, lat * 90, { sx: 0.7, sy: 0.55, solid: false }); prop('ar', x + lat * (W / 2 + 0.22), h.z + 3.2, G0 + 2.1, lat * 90, { solid: false });
});
m.grava();
