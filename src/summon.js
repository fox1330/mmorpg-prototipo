import { terrainHeight } from './terrain.js';
import { WEREWOLF_ENABLED } from './werewolf-switch.js';

// ---------------------------------------------------------------------------
// Invocar criaturas de verdade (quests e cutscenes). Mesmo código no navegador (solo) e no
// servidor (multiplayer: quem manda é o servidor; os navegadores só desenham).
//
//   invocação = { ref, count, at: 'near'|'point', x, z, dist, spread }
//     ref:    id de uma criatura do catálogo (editor → Criaturas)
//             · 'game:boss:<id>' (boss do jogo) · 'game:kheigar' · 'game:werewolf' (traz o lobisomem)
//     count:  quantas · spread: espalha num círculo (m)
//     at:     'near' = na frente do jogador, a dist metros · 'point' = no ponto x, z do mapa
//
//   normalizeSummon(o) · summonAt(o, pos, facing, world) → quantas surgiram
//   summonFor(o, player, world)   (player = { pos, facing }: resolve 'near' / 'point')
//   world = { creatures, bosses, kheigars, werewolf, wolfLife, health }
// ---------------------------------------------------------------------------
const num = (v, d) => (Number.isFinite(+v) ? +v : d);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const SUMMON_MAX = 20;          // por invocação
export const SUMMON_AT = [['near', 'Perto do jogador'], ['point', 'Num ponto do mapa']];

export function normalizeSummon(o) {
  return {
    ref: String(o?.ref || '').slice(0, 60),
    count: clamp(num(o?.count, 1) | 0, 1, SUMMON_MAX),
    at: o?.at === 'point' ? 'point' : 'near',
    x: num(o?.x, 0), z: num(o?.z, 0),
    dist: clamp(num(o?.dist, 8), 0, 80),
    spread: clamp(num(o?.spread, 2.5), 0, 40),
  };
}
export const normalizeSummons = (list) => (Array.isArray(list) ? list : []).map(normalizeSummon).filter((s) => s.ref).slice(0, 8);

// lista para o editor: catálogo + criaturas do jogo que dá para invocar
export function summonOptions(creatureDefs = [], bossTypes = []) {
  return [
    ...[...creatureDefs].map((c) => [c.id, `🐉 ${c.name}${c.boss?.enabled ? ' (boss)' : ''}`]),
    ...bossTypes.map((b) => ['game:boss:' + b.id, `👹 ${b.name} (boss do jogo)`]),
    ['game:kheigar', '🐯 Kheigar (boss do jogo)'],
    ...(WEREWOLF_ENABLED ? [['game:werewolf', '🐺 Lobisomem (traz para cá)']] : []),
  ];
}

// posições espalhadas num círculo em volta do centro (a primeira no centro)
function spots(cx, cz, n, spread) {
  const out = [];
  for (let i = 0; i < n; i++) {
    if (i === 0 || spread <= 0) { out.push([cx, cz]); continue; }
    const a = i * 2.399963, r = spread * Math.sqrt(i / Math.max(1, n - 1)); // espiral (não se amontoam)
    out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  return out;
}

export function summonAt(o, pos, facing, w) {
  const s = normalizeSummon(o);
  if (!s.ref) return 0;
  let n = 0;
  const face = facing;
  for (const [x, z] of spots(pos.x, pos.z, s.count, s.spread)) {
    const p = { x, z };
    if (s.ref.startsWith('game:boss:')) { const id = s.ref.slice(10); if (w.bosses?.types?.[id] && w.bosses.spawn(id, p, face)) n++; }
    else if (s.ref === 'game:kheigar') { if (w.kheigars?.spawn(p, face)) n++; }
    else if (s.ref === 'game:werewolf') {
      // só existe um: volta à vida (se preciso) e vem para cá
      const wolf = w.werewolf;
      if (!wolf || !WEREWOLF_ENABLED) break;
      if (w.wolfLife && !w.wolfLife.alive) w.health?.revive(w.wolfLife);
      wolf.state.dead = false;
      wolf.state.position.set(x, terrainHeight(x, z), z);
      wolf.state.velocity?.set(0, 0, 0);
      wolf.state.facing = face;
      n++;
      break;
    } else if (w.creatures?.defs?.has?.(s.ref) && w.creatures.spawnTest(s.ref, p, face)) n++;
  }
  return n;
}

// player = { pos: {x,z}, facing }: 'near' = na frente dele, olhando para ele
export function summonFor(o, player, w) {
  const s = normalizeSummon(o);
  const f = player?.facing || 0;
  if (s.at === 'point') return summonAt(s, { x: s.x, z: s.z }, Math.atan2((player?.pos?.x ?? s.x) - s.x, (player?.pos?.z ?? s.z) - s.z), w);
  const p = player.pos;
  return summonAt(s, { x: p.x + Math.sin(f) * s.dist, z: p.z + Math.cos(f) * s.dist }, f + Math.PI, w);
}
