import { nearby } from '../collision.js';
import { barrierColliders } from '../powers/barrier.js';

// ---------------------------------------------------------------------------
// Zona protegida da Torre Áurea (prédio principal). Arquivo puro: jogo e servidor usam igual.
//   Dentro do volume ninguém usa poderes nem golpeia, e ninguém leva dano. A torre não quebra.
//   Golpes e poderes vindos de fora param no campo de força (o desenho: src/world/shield-fx.js).
//   inShield(pos, folga?)        está dentro da zona? (corpo, ponto de impacto...)
//   guardedObject(objeto)        objeto do mapa que não quebra (src/map/carve.js)
//   shieldTouch(centro, raio)    esfera vinda de fora encosta no campo? → ponto do campo mais perto (ou null)
//   shieldRay(de, até)           fração 0..1 do caminho em que o segmento entra no campo (1 = não entra)
//   shieldClamp(de, até)         traz o alvo para a superfície do campo (mira de quem está fora)
//   shieldPush(pos, raio)        empurra um poder que anda (tornado, esfera) para fora do campo
//   shotColliders(lista, x, z, r) colisores perto + o campo: use nos projéteis no lugar de nearby()
//                                 (inclui as barreiras de poderes: src/powers/barrier.js)
// Alturas absolutas (a cidade fica em y 0,5). Medidas da torre: src/world/tower.js.
// ---------------------------------------------------------------------------
const M = 0.6; // folga entre a parede e o campo (m)
export const SHIELD = {
  on: true, name: 'Torre Áurea',
  boxes: [
    { x0: 10 - M, x1: 30 + M, y0: -8, y1: 13.6, z0: 437 - M, z1: 465 + M },       // pódio, recepção e subsolo
    { x0: 10.2 - M, x1: 31.8 + M, y0: 12, y1: 74.5, z0: 441 - M, z1: 461 + M },   // torre com as varandas e o telhado
  ],
  // salas de treino embaixo da rua: protegidas por dentro, mas sem campo de força (não param golpes dados na rua)
  inner: [{ x0: -40.6, x1: 10 - M, y0: -8, y1: -0.8, z0: 431, z1: 471 }],
  // lugares onde ninguém usa poderes, mas a luta corpo a corpo vale (sala de combate do Centro de Treino)
  noPowers: [{ x0: -68, x1: -40.6, y0: -8, y1: -0.8, z0: 431, z1: 471 }],
};
const FOLDER = /^Cidade\/Torre(\/|$)/;
// caixas no formato de src/collision.js (y = base absoluta); só os projéteis enxergam (shotColliders)
const COL = SHIELD.boxes.map((b) => ({ type: 'box', shield: true, x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, hx: (b.x1 - b.x0) / 2, hz: (b.z1 - b.z0) / 2, rot: 0,
  y: b.y0, h: b.y1 - b.y0, hh: b.y1 - b.y0, lift: Math.max(0, b.y0) }));

export function inShield(p, pad = 0) {
  if (!SHIELD.on || !p) return false;
  for (const b of SHIELD.boxes) if (p.x > b.x0 - pad && p.x < b.x1 + pad && p.z > b.z0 - pad && p.z < b.z1 + pad && p.y > b.y0 - pad && p.y < b.y1 + pad) return true;
  for (const b of SHIELD.inner) if (p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1 && p.y > b.y0 && p.y < b.y1) return true;
  return false;
}
// aqui ninguém lança poderes (zona protegida ou sala só de luta)
export function noPowersAt(p) {
  if (inShield(p)) return true;
  for (const b of SHIELD.noPowers) if (p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1 && p.y > b.y0 && p.y < b.y1) return true;
  return false;
}
export function guardedObject(o) {
  if (!SHIELD.on) return false;
  return FOLDER.test(o.folder || '') || inShield({ x: o.x, y: 0.5 + o.y + o.h * 0.5, z: o.z }, -M);
}
export function shieldTouch(c, r) {
  if (!SHIELD.on || !c || !(r > 0)) return null;
  let best = null, bd = r;
  for (const b of SHIELD.boxes) {
    const x = Math.max(b.x0, Math.min(b.x1, c.x)), y = Math.max(b.y0, Math.min(b.y1, c.y ?? 1)), z = Math.max(b.z0, Math.min(b.z1, c.z));
    let d = Math.hypot(x - c.x, y - (c.y ?? 1), z - c.z);
    if (d > bd) continue;
    bd = d; best = { x, y, z, d };
    if (d === 0) { // centro já dentro: a face mais perto
      const f = [[c.x - b.x0, 'x', b.x0], [b.x1 - c.x, 'x', b.x1], [c.z - b.z0, 'z', b.z0], [b.z1 - c.z, 'z', b.z1], [b.y1 - y, 'y', b.y1]].sort((p, q) => p[0] - q[0])[0];
      best[f[1]] = f[2]; best.d = 0; break;
    }
  }
  return best;
}
export function shieldRay(a, b) {
  if (!SHIELD.on || inShield(a)) return 1;
  let best = 1;
  for (const B of SHIELD.boxes) {
    let t0 = 0, t1 = 1;
    for (const [o, d, lo, hi] of [[a.x, b.x - a.x, B.x0, B.x1], [a.y, b.y - a.y, B.y0, B.y1], [a.z, b.z - a.z, B.z0, B.z1]]) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { t1 = -1; break; } continue; }
      const p = (lo - o) / d, q = (hi - o) / d;
      t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
    }
    if (t0 <= t1 && t0 < best) best = t0;
  }
  return best;
}
export function shieldClamp(from, to) {
  const t = shieldRay(from, to);
  if (t < 1) { to.x = from.x + (to.x - from.x) * t; to.y = from.y + (to.y - from.y) * t; to.z = from.z + (to.z - from.z) * t; }
  return to;
}
export function shieldPush(p, r = 0) {
  if (!SHIELD.on) return false;
  const b = SHIELD.boxes[0], x0 = b.x0 - r, x1 = b.x1 + r, z0 = b.z0 - r, z1 = b.z1 + r;
  if (p.x <= x0 || p.x >= x1 || p.z <= z0 || p.z >= z1 || p.y > SHIELD.boxes[1].y1 + r) return false;
  const l = p.x - x0, q = x1 - p.x, n = p.z - z0, s = z1 - p.z, m = Math.min(l, q, n, s);
  if (m === l) p.x = x0; else if (m === q) p.x = x1; else if (m === n) p.z = z0; else p.z = z1;
  return true;
}
export function shotColliders(list, x, z, r = 1) {
  const L = nearby(list, x, z, r);
  if (SHIELD.on) for (const c of COL) if (Math.abs(x - c.x) < c.hx + r && Math.abs(z - c.z) < c.hz + r) L.push(c);
  barrierColliders(list, L, x, z, r);
  return L;
}
