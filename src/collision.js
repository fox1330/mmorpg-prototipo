import { terrainHeight, groundAt, insideCave, caveWall } from './terrain.js';

// Colisão 2D (plano XZ) entre um círculo (jogador/NPC) e os colisores do mundo.
// Colisores:
//   círculo: { x, z, r }
//   caixa:   { type: 'box', x, z, hx, hz, rot }  (meia-largura/profundidade, rotação Y em rad)
// Empurra `pos` para fora e devolve a normal { nx, nz } (ou null se não colidiu).
export function pushOut(pos, radius, c) {
  if (c.type === 'box') {
    const cos = Math.cos(c.rot || 0), sin = Math.sin(c.rot || 0);
    const dx = pos.x - c.x, dz = pos.z - c.z;
    // mundo → local da caixa (inverso de rotation.y do three.js)
    let lx = dx * cos - dz * sin;
    let lz = dx * sin + dz * cos;
    const qx = Math.max(-c.hx, Math.min(c.hx, lx));
    const qz = Math.max(-c.hz, Math.min(c.hz, lz));
    let ex = lx - qx, ez = lz - qz;
    const d2 = ex * ex + ez * ez;
    let nlx, nlz;
    if (d2 > 1e-10) {
      if (d2 >= radius * radius) return null;
      const d = Math.sqrt(d2);
      nlx = ex / d; nlz = ez / d;
      lx = qx + nlx * radius; lz = qz + nlz * radius;
    } else {
      // centro dentro da caixa: sai pelo lado mais próximo
      const px = c.hx - Math.abs(lx), pz = c.hz - Math.abs(lz);
      if (px < pz) { nlx = Math.sign(lx) || 1; nlz = 0; lx = nlx * (c.hx + radius); }
      else { nlx = 0; nlz = Math.sign(lz) || 1; lz = nlz * (c.hz + radius); }
    }
    // local → mundo
    pos.x = c.x + lx * cos + lz * sin;
    pos.z = c.z - lx * sin + lz * cos;
    return { nx: nlx * cos + nlz * sin, nz: -nlx * sin + nlz * cos };
  }

  const dx = pos.x - c.x, dz = pos.z - c.z;
  const min = c.r + radius;
  const d2 = dx * dx + dz * dz;
  if (d2 >= min * min) return null;
  const d = Math.sqrt(d2) || 1e-4;
  const nx = d2 > 1e-10 ? dx / d : 1, nz = d2 > 1e-10 ? dz / d : 0;
  pos.x = c.x + nx * min;
  pos.z = c.z + nz * min;
  return { nx, nz };
}

// ---------------------------------------------------------------------------
// Índice espacial (grade) para consultar só os colisores perto de um ponto.
// A grade é guardada na própria lista de colisores e refeita quando ela muda de tamanho
// (ou quando alguém chama invalidate(lista)). Colisores que se mexem (npc/dyn) ficam
// numa lista pequena à parte, sempre testada.
// Altura: c.h = altura acima do chão (m). Acima do topo o colisor não bloqueia e dá para
// subir em cima (cercas, caixotes, pedras). Colisores desligados: x > 1e5 ou casa destruída.
// Objetos do mapa (src/map/): c.lift = altura da base acima do chão (passa por baixo se couber),
// c.ramp = caixa em rampa (o topo sobe de -hz até +hz no eixo local z; c.hh = altura da rampa).
// ---------------------------------------------------------------------------
const CELL = 8;
const DEFAULT_H = { low: 1.0, other: 9 };
const BODY_PUSH = 0.16; // m por passada: quanto um corpo empurra o outro no máximo
const out = [];
let stamp = 1;

export function invalidate(list) { list._grid = null; }
// troca só alguns colisores (prédio quebrado) sem refazer a grade inteira: tira os que `gone(c)` aponta e põe os de `add`
export function swapColliders(list, gone, add) {
  const g = list._grid && list._grid.n === list.length ? list._grid : null, old = [];
  let w = 0;
  for (let i = 0; i < list.length; i++) { const c = list[i]; if (gone(c)) old.push(c); else list[w++] = c; }
  list.length = w;
  for (const c of add) list.push(c);
  if (!g || old.some((c) => c.npc || c.dyn)) { list._grid = null; return; }
  for (const c of old) eachCell(c, (k) => { const a = g.cells.get(k), i = a ? a.indexOf(c) : -1; if (i >= 0) a.splice(i, 1); });
  for (const c of add) put(g, c);
  g.n = list.length;
}
function eachCell(c, f) {
  const r = radiusOf(c), x0 = Math.floor((c.x - r) / CELL), x1 = Math.floor((c.x + r) / CELL), z0 = Math.floor((c.z - r) / CELL), z1 = Math.floor((c.z + r) / CELL);
  for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) f(i * 100003 + j);
}
function put(g, c) {
  if (c.npc || c.dyn) { g.dyn.push(c); return; }
  eachCell(c, (k) => { const a = g.cells.get(k); if (a) a.push(c); else g.cells.set(k, [c]); });
}

function radiusOf(c) { return c.type === 'box' ? Math.hypot(c.hx, c.hz) : c.r; }
export function isOff(c) { return c.x > 1e5 || (c.house && c.house.health <= 0.15); }
// topo do colisor (altura absoluta)
export function topOf(c) {
  const h = c.h ?? (c.low ? DEFAULT_H.low : DEFAULT_H.other);
  if (c.y !== undefined) return c.y + h; // corpo (jogador, Kheigar, boneco): a altura dos pés dele
  if (c.npc || c.dyn) return terrainHeight(c.x, c.z) + h;
  if (c._top === undefined) c._top = terrainHeight(c.x, c.z) + h;
  return c._top;
}

function build(list) {
  const g = { cells: new Map(), dyn: [], n: list.length };
  for (const c of list) put(g, c);
  return (list._grid = g);
}

// Colisores perto de (x, z) num raio r. Devolve um array reaproveitado (use antes da próxima consulta).
export function nearby(list, x, z, r = 1) {
  let g = list._grid;
  if (!g || g.n !== list.length) g = build(list);
  let n = 0; // reaproveita o vetor: esvaziar e encher de novo criava lixo a cada consulta (centenas por quadro)
  const s = ++stamp;
  const D = g.dyn, q = r + CELL;
  for (let i = 0; i < D.length; i++) { const c = D[i], R = c.type === 'box' ? q + c.hx + c.hz : q + c.r, dx = c.x - x, dz = c.z - z; if (dx < R && dx > -R && dz < R && dz > -R && !isOff(c)) out[n++] = c; } // corpos: só os de perto
  const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
  const z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
  for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
    const a = g.cells.get(i * 100003 + j);
    if (!a) continue;
    for (const c of a) {
      if (c._q === s || isOff(c)) continue;
      c._q = s;
      out[n++] = c;
    }
  }
  if (out.length !== n) out.length = n;
  return out;
}

// O ponto (x, z) está em cima da área do colisor?
export function inside(c, x, z, pad = 0) {
  if (c.type === 'box') {
    const cos = Math.cos(c.rot || 0), sin = Math.sin(c.rot || 0);
    const dx = x - c.x, dz = z - c.z;
    const lx = dx * cos - dz * sin, lz = dx * sin + dz * cos;
    return Math.abs(lx) <= c.hx + pad && Math.abs(lz) <= c.hz + pad;
  }
  return Math.hypot(x - c.x, z - c.z) <= c.r + pad;
}

// Altura do piso embaixo do ponto (terreno, laje ou telhado), sem mover ninguém. y = altura de quem pergunta.
export function floorAt(list, x, z, y, step = 0.5) {
  let f = terrainHeight(x, z);
  for (const c of nearby(list, x, z, 0.5)) {
    if (c.body || c.npc || c.dyn || !inside(c, x, z)) continue;
    const top = c.ramp ? rampTop(c, x, z) : topOf(c); if (top > f && top <= y + step) f = top;
  }
  return f;
}

// O colisor ocupa a altura y? (projéteis: passam por cima e por baixo de vãos/buracos)
export function solidAt(c, y, pad = 0.2) {
  const top = topOf(c);
  if (y > top + pad) return false;
  return !(c.lift > 0.3 && y < top - (c.hh ?? c.h) - pad);
}

// câmera dentro de prédio: de "a" até "b", quanto do caminho está livre (0..1)? Só paredes e lajes.
export function cameraClear(list, a, b, pad = 0.22) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; let best = 1;
  const L = [...nearby(list, (a.x + b.x) / 2, (a.z + b.z) / 2, Math.hypot(dx, dz) / 2 + 1)];
  for (const c of L) {
    if (!c.mapObj || c.type !== 'box' || c.ramp || !(c.hh >= 1.9 || c.hx * c.hz > 1.5)) continue;
    const cos = Math.cos(c.rot || 0), sin = Math.sin(c.rot || 0), top = topOf(c), base = top - c.hh;
    const ox = a.x - c.x, oz = a.z - c.z, o = [ox * cos - oz * sin, a.y - (top + base) / 2, ox * sin + oz * cos], d = [dx * cos - dz * sin, dy, dx * sin + dz * cos], h = [c.hx + pad, c.hh / 2 + pad, c.hz + pad];
    let t0 = 0, t1 = 1;
    for (let i = 0; i < 3 && t0 <= t1; i++) {
      if (Math.abs(d[i]) < 1e-6) { if (Math.abs(o[i]) > h[i]) t1 = -1; continue; }
      const p = (-h[i] - o[i]) / d[i], q = (h[i] - o[i]) / d[i]; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
    }
    if (t0 <= t1 && t0 > 0 && t0 < best) best = t0;
  }
  return best;
}

// topo de uma rampa no ponto (x, z)
export function rampTop(c, x, z) {
  const cos = Math.cos(c.rot || 0), sin = Math.sin(c.rot || 0);
  const lz = (x - c.x) * sin + (z - c.z) * cos;
  const k = Math.min(1, Math.max(0, (lz + c.hz) / (2 * c.hz || 1)));
  return topOf(c) - c.hh * (1 - k);
}

// Empurra um corpo (pés em pos.y) para fora dos colisores que ele não consegue passar por cima.
// Devolve a altura do chão embaixo dele (terreno ou topo de algo em que ele subiu).
//   step: quanto ele sobe sozinho (degrau); onPush(n) para corrigir a velocidade.
//   prevY: altura dos pés ANTES do movimento deste passo. Caindo rápido, o pé pode passar do topo
//   mais que um degrau num passo só; se no passo anterior ele estava acima do topo, é pouso (não empurra).
//   info: objeto opcional; info.c = colisor que virou o chão (null = terreno)
const _cw = { x: 0, z: 0 };
export function resolve(list, pos, radius, { step = 0.35, skip = null, onPush = null, filter = null, prevY = null, info = null } = {}) {
  let caveTop = Infinity;
  { // caverna (src/world/relief.js): parede e teto de pedra
    const cv = insideCave(pos.x, pos.z, pos.y);
    if (cv) {
      const gap = radius + 0.25 - cv.d, cave = cv.cave; caveTop = Math.max(cv.floor, cv.floor + cv.h - 1.78);
      if (gap > 0) { caveWall(cave, pos.x, pos.z, _cw); const g = Math.min(gap, 1.2); pos.x += _cw.x * g; pos.z += _cw.z * g; onPush?.({ nx: _cw.x, nz: _cw.z }, null); }
    }
  }
  const ground = groundAt(pos.x, pos.z, pos.y), under = ground < terrainHeight(pos.x, pos.z) - 1; // under: no subsolo
  let floor = ground;
  if (info) { info.c = null; info.ceil = false; }
  if (pos.y > caveTop) { pos.y = caveTop; if (info) info.ceil = true; }
  for (let pass = 0; pass < 2; pass++) {
    const cand = nearby(list, pos.x, pos.z, radius + 1);
    for (const c of cand) {
      if (c === skip || (filter && !filter(c))) continue;
      const top = c.ramp ? rampTop(c, pos.x, pos.z) : topOf(c);
      // suspenso (ponte, arco, plataforma): quem cabe embaixo passa
      // corpo de alguém: quem está bem acima ou abaixo passa; ninguém fica em pé na cabeça do outro.
      // Sobreposição grande (caiu em cima): desliza para o lado aos poucos, sem tranco
      if (c.body) {
        if (pos.y >= top - 0.1 || pos.y + 1.6 < c.y) continue;
        const ox = pos.x, oz = pos.z, n = pushOut(pos, radius, c);
        const dx = pos.x - ox, dz = pos.z - oz, d = Math.hypot(dx, dz);
        if (d > BODY_PUSH) { pos.x = ox + dx / d * BODY_PUSH; pos.z = oz + dz / d * BODY_PUSH; }
        else if (n && onPush) onPush(n, c);
        continue;
      }
      const landed = prevY !== null && prevY >= top - Math.max(step, 0.05);
      // subiu e bateu a cabeça embaixo de uma laje: para no teto (antes era jogado para fora do prédio)
      if (prevY !== null && (c.lift > 0.3 || under) && !c.ramp) {
        const base = topOf(c) - (c.hh ?? c.h);
        if (prevY + 1.75 <= base + 0.02 && pos.y + 1.75 > base && inside(c, pos.x, pos.z, 0)) { pos.y = base - 1.76; if (info) info.ceil = true; continue; }
      }
      if (!landed && (c.lift > 0.3 || under) && pos.y + 1.75 < topOf(c) - (c.hh ?? c.h)) continue;
      if (pos.y >= top - step || (landed && inside(c, pos.x, pos.z, radius * 0.5))) {
        // em cima (ou quase): vira chão se estiver sobre a área dele
        if (pass === 1 && top > floor && inside(c, pos.x, pos.z, radius * 0.5)) { floor = top; if (info) info.c = c; }
        continue;
      }
      const n = pushOut(pos, radius, c);
      if (n && onPush) onPush(n, c);
    }
  }
  return floor;
}
