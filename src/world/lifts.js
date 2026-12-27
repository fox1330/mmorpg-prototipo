import { terrainHeight } from '../terrain.js';

// ---------------------------------------------------------------------------
// Elevadores do mapa (editor → Mapa → 🛗 Elevador). Arquivo puro: jogo e servidor usam igual.
// Objeto do mapa type 'lift' (frente = porta = +z do objeto, girado por ry):
//   cabin   true = o elevador já vem com cabine e poço; false = o prédio tem a cabine dele (Torre Áurea)
//   stops   andares: { n: letra/número do botão, name, sub, y: altura do piso (m, a partir da base do objeto),
//           door: tem cabine e porta neste andar, ex: null = sai na porta | { x, z, y, ry } = sai neste ponto
//           (x = para o lado, z = para a frente, y = altura, ry = para onde olha: tudo a partir do elevador) }
//   setLifts(objetos)             monta a lista LIFTS (chame quando o mapa ou o terreno mudar)
//   liftNear(pos, alcance?, id?)  → { lift, floor, inside } de quem está na porta, na cabine ou no ponto de saída
//   liftGo(pos, id, f)            → põe pos na saída do andar f (só se estiver num andar do elevador): o andar ou null
//   liftParts(objeto)             paredes, pisos e tetos da cabine como caixas do mapa (desenho e colisão)
// ---------------------------------------------------------------------------
export const LIFT_SIZE = { w: 2.8, h: 2.9, d: 2.8 };
const DOOR = 1.3;       // porta: distância do meio da cabine
const OUT = 0.95;       // quem sai fica a esta distância da porta
export const LIFT_MAX = 40; // andares por elevador
export const DEFAULT_STOPS = () => [{ n: 'T', name: 'Térreo', sub: '', y: 0, door: true, ex: null }, { n: '1', name: '1º andar', sub: '', y: 3.4, door: true, ex: null }];

const num = (v, d, a, b) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(b, Math.max(a, +v)) : d);
const str = (v, n) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001f<>]/g, '').slice(0, n) : '');
export function normalizeStops(list) {
  if (!Array.isArray(list) || !list.length) return DEFAULT_STOPS();
  return list.slice(0, LIFT_MAX).map((s, i) => ({
    n: str(s?.n, 4) || String(i), name: str(s?.name, 40) || 'Andar ' + i, sub: str(s?.sub, 60), y: num(s?.y, 0, -60, 500), door: s?.door !== false,
    ex: s?.ex && typeof s.ex === 'object' ? { x: num(s.ex.x, 0, -2000, 2000), z: num(s.ex.z, 2.3, -2000, 2000), y: num(s.ex.y, 0, -60, 600), ry: num(s.ex.ry, 0, -360, 360) } : null,
  }));
}

export const LIFTS = [];
export const lifts = { version: 0 };
export function setLifts(objects) {
  LIFTS.length = 0; lifts.version++;
  for (const o of objects || []) {
    if (o.type !== 'lift') continue;
    const a = (o.ry * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), base = terrainHeight(o.x, o.z) + o.y;
    const W = (x, z) => ({ x: o.x + x * c + z * s, z: o.z - x * s + z * c });
    LIFTS.push({ id: o.id, name: o.name, x: o.x, z: o.z, base, a, c, s, cabin: o.cabin,
      floors: (o.stops || []).map((f) => {
        const e = f.ex ? { ...W(f.ex.x, f.ex.z), y: base + f.ex.y, face: a + (f.ex.ry * Math.PI) / 180 } : { ...W(0, DOOR + OUT), y: base + f.y, face: a };
        return { n: f.n, name: f.name, sub: f.sub, y: base + f.y, door: f.door, exit: e };
      }).sort((p, q) => p.y - q.y) });
  }
  return LIFTS;
}
export function liftNear(p, reach = 2.4, id = null) {
  for (const l of LIFTS) {
    if (id && l.id !== id) continue;
    const dx = p.x - l.x, dz = p.z - l.z;
    if (Math.abs(dx) < 6 && Math.abs(dz) < 6) {
      const side = dx * l.c - dz * l.s, front = dx * l.s + dz * l.c - DOOR; // front > 0: do lado de fora da porta
      if (front <= reach && front >= -2.6 && Math.abs(side) <= 1.5) {
        const i = l.floors.findIndex((f) => f.door && Math.abs(p.y - f.y) < 1.2);
        if (i >= 0) return { lift: l, floor: i, inside: front < 0.1 };
      }
    }
    // andar sem porta: chama o elevador no próprio ponto de saída
    const j = l.floors.findIndex((f) => !f.door && Math.hypot(p.x - f.exit.x, p.z - f.exit.z) < Math.max(1.4, reach - 0.8) && Math.abs(p.y - f.exit.y) < 1.4);
    if (j >= 0) return { lift: l, floor: j, inside: false };
  }
  return null;
}
export function liftGo(pos, id, f) {
  const at = liftNear(pos, 3.4, id), to = at && at.lift.floors[f];
  if (!to || f === at.floor) return null;
  pos.set(to.exit.x, to.exit.y + 0.02, to.exit.z); return to;
}
export const liftDoor = (l, f, m) => { const z = DOOR; return { x: l.x + m * l.c + z * l.s, y: f.y, z: l.z - m * l.s + z * l.c }; };

// cabine e poço: caixas no formato dos objetos do mapa (giram junto com o elevador)
export function liftParts(o) {
  if (o.type !== 'lift' || !o.cabin) return [];
  const a = (o.ry * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), out = [], D = o.stops.filter((f) => f.door).sort((p, q) => p.y - q.y);
  if (!D.length) return out;
  const box = (look, x0, x1, z0, z1, y0, y1, color, solid = true, extra = null) => { const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    out.push({ id: `${o.id}~${out.length}`, name: '', type: 'box', look, grid: false, solid, shape: 'auto', color, folder: o.folder, ry: o.ry, model: '', size: 1, x: o.x + x * c + z * s, z: o.z - x * s + z * c, y: o.y + y0, w: x1 - x0, h: y1 - y0, d: z1 - z0, lx: x, lz: z, ly: y0, ...extra }); };
  const lo = D[0].y - 0.1, hi = D[D.length - 1].y + 2.9, M = o.color;
  box('int-metal', -1.4, 1.4, -1.3, -1.1, lo, hi, M); // fundo
  for (const k of [-1, 1]) { box('int-metal', k * 1.3 - 0.1, k * 1.3 + 0.1, -1.1, 1.2, lo, hi, M); box('int-metal', k < 0 ? -1.4 : 0.9, k < 0 ? -0.9 : 1.4, 1.2, 1.4, lo, hi, M); } // lados e batentes
  D.forEach((f, i) => {
    const F = f.y, next = i + 1 < D.length ? D[i + 1].y - 0.1 : hi;
    box('int-marmore', -1.2, 1.2, -1.1, 1.4, F - 0.1, F + 0.02, '#b8a78c');
    if (next > F + 2.4) box('int-metal', -0.9, 0.9, 1.2, 1.4, F + 2.4, next, M); // acima da porta
    if (next > F + 2.62) box('int-teto', -1.2, 1.2, -1.1, 1.2, F + 2.6, F + 2.7, '#e8dcc6');
    box('int-metal', -0.8, 0.8, -1.1, -1.06, F + 0.95, F + 2.2, '#dfe6ea', false);  // espelho
    box('int-metal', -1, 1, -1.04, -0.98, F + 0.85, F + 0.91, '#c9a25a', false);     // corrimão
    out.push({ prop: 'peca-int-luz', lx: 0, ly: F + 2.5, lz: 0, k: 0.8, solid: false }, { prop: 'peca-int-lifte', lx: 0, ly: F, lz: 1.48, k: 1, solid: false });
  });
  return out;
}
