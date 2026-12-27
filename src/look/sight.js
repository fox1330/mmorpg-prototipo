import { CITY, pitY, caveAt } from '../world/relief.js';
import { terrainHeight } from '../terrain.js';
import { cameraClear } from '../collision.js';

// ---------------------------------------------------------------------------
// A câmera enxerga este ponto? Usado pelos nomes, marcas de quest e barras de vida: atrás de parede, de laje, do chão
// ou da montanha eles somem. Barato: cada alvo só é conferido umas 6 vezes por segundo, um pouco de cada vez.
//   sight.setup({ colliders, caves })       uma vez (main.js); sem isso tudo é visível
//   sight.sees(alvo, camPos, ponto)         true/false        sight.on = false desliga
// ---------------------------------------------------------------------------
const EVERY = 160, memo = new WeakMap(); let C = null, caves = null;
const under = (p) => p.y < CITY.h - 0.35 && pitY(p.x, p.z) !== null; // no subsolo de um prédio
function test(a, b) {
  if (under(a) !== under(b)) return false; // um no subsolo, outro na rua: tem laje no meio
  const inside = under(a), n = 9;
  if (!inside) for (let i = 1; i < n; i++) { const k = i / n, x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k, y = a.y + (b.y - a.y) * k; if (y < terrainHeight(x, z) - 0.15 && pitY(x, z) === null) return false; }
  if (caves && (caveAt(a.x, a.z) || caveAt(b.x, b.z)) && caves.clear(a, b) < 0.96) return false;
  return cameraClear(C, a, b, -0.03) > 0.97;
}
export const sight = {
  on: true, setup(o) { C = o.colliders; caves = o.caves || null; },
  sees(key, a, b) {
    if (!C || !this.on) return true;
    const now = performance.now(); let m = memo.get(key); if (!m) memo.set(key, (m = { t: 0, v: true }));
    if (now > m.t) { m.t = now + EVERY * (0.8 + Math.random() * 0.4); m.v = test(a, b); }
    return m.v;
  },
};
