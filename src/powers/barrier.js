// ---------------------------------------------------------------------------
// Barreiras de poderes (Órbita Celestial, Campo Astral...): param projéteis dos outros e protegem o dono.
// Ficam guardadas na lista de colisores do mundo (uma por sala no servidor): list._barriers.
//
//   const b = addBarrier(colisores, { owner, body, center, r, dome, uses, onBlock })
//     center   Vector3 vivo (anda com o dono)      r  raio
//     dome     true: meia esfera fechada (só para o que vem de FORA) · false: anel de esferas
//     uses()   quantos projéteis ainda aguenta (0 = passa)       onBlock(ponto, força)  parou um golpe (força = dano dele)
//     brokeT   > 0: acabou de quebrar com este golpe (cover = quanto dele passa)
//     cover    fração do golpe parado que ainda passa (0..1)
//   removeBarrier(colisores, b)
//
// Quem consulta:
//   shotColliders (world/shield.js)  todo projétil dos poderes: a barreira entra como colisor
//   stopShot(colisores, ponto, raio, deOnde, dano)   projéteis de criaturas e bosses → true = parou
//   coverOf(colisores, centro, vida)           powers.hit: o golpe estourou na barreira → quanto passa
// withCaster(corpo, fn): enquanto um poder roda, os projéteis dele atravessam a própria barreira.
// ---------------------------------------------------------------------------
let caster = null;
export function withCaster(body, fn) { const was = caster; caster = body; try { return fn(); } finally { caster = was; } }

const listOf = (cols) => cols?._barriers;
export function addBarrier(cols, b) {
  if (!cols) return b;
  Object.assign(b, { dome: !!b.dome, cover: b.cover ?? 0.1, hitT: 0 });
  // discos empilhados: a meia esfera (ou o anel, do chão até onde as esferas passam)
  const bands = b.dome ? [[0, 0.45, 0.97], [0.45, 0.75, 0.82], [0.75, 1, 0.55]] : [[0, 0.8, 1]];
  b.cols = bands.map(([y0, y1, k]) => ({ barrier: b, y0, y1, k, x: 0, z: 0, r: 1, y: 0, h: 1 }));
  (cols._barriers ||= []).push(b);
  return b;
}
export function removeBarrier(cols, b) { const L = listOf(cols), i = L ? L.indexOf(b) : -1; if (i >= 0) L.splice(i, 1); }

const dist = (b, p) => Math.hypot(p.x - b.center.x, (p.y ?? b.center.y) - b.center.y, p.z - b.center.z);
// este poder atravessa a barreira? (é do dono, ou quem lançou já está dentro)
const passes = (b, from) => !from || from === b.body || dist(b, from.position || from) < b.r * 0.98 || (b.uses && b.uses() <= 0);

export function barrierColliders(cols, out, x, z, r) {
  const L = listOf(cols);
  if (!L || !L.length || !caster) return;
  for (const b of L) {
    if (passes(b, caster)) continue;
    if (Math.hypot(x - b.center.x, z - b.center.z) > b.r + r + 1) continue;
    for (const c of b.cols) { c.x = b.center.x; c.z = b.center.z; c.r = b.r * c.k; c.y = b.center.y + b.r * c.y0 - (c.y0 ? 0 : 1); c.h = b.r * (c.y1 - c.y0) + (c.y0 ? 0 : 1); out.push(c); }
  }
}
function block(b, p, amount = 0) { b.onBlock?.(p, amount); }

export function stopShot(cols, p, r, from, amount = 0) {
  const L = listOf(cols);
  if (L) for (const b of L) {
    if (passes(b, from) || dist(b, p) > b.r + r || p.y > b.center.y + b.r * (b.dome ? 1 : 0.8)) continue;
    block(b, p, amount);
    return true;
  }
  return false;
}
// golpe em área: estourou na barreira de alguém? devolve quanto do dano passa para quem ela protege
export function coverOf(cols, center, life, radius = 1) {
  const L = listOf(cols);
  if (L && life) for (const b of L) {
    if (b.owner !== life || !caster || caster === b.body) continue;
    const d = dist(b, center);
    if (b.dome ? d > b.r - 0.7 && (b.brokeT > 0 || !b.uses || b.uses() > 0) : Math.abs(d - b.r) < 1.3 && !(b.uses && b.uses() <= 0)) return b.cover;
  }
  return 1;
}
// chamado uma vez por golpe em área de um projétil (powers.hit): gasta/pisca a barreira onde ele bateu
// devolve os donos das barreiras tocadas (o golpe já foi cobrado deles)
export function touchBarriers(cols, center, radius, amount = 0) {
  const L = listOf(cols), out = [];
  if (L) for (const b of L) if (!passes(b, caster) && Math.abs(dist(b, center) - b.r) < 1.3) { block(b, center, amount); out.push(b.owner); }
  return out;
}
