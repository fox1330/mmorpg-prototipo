import { createRocks, LAKES } from '../terrain.js';
import { createVillage, VILLAGE } from '../village.js';
import { createTrees } from '../trees.js';
import { PENS } from '../animals.js';

// ---------------------------------------------------------------------------
// Montagem fixa do mundo: vilarejo, pedras e árvores, sempre iguais (sementes fixas).
// O navegador usa para desenhar; o servidor usa só para as colisões. Assim os dois
// enxergam exatamente o mesmo mundo.
// ---------------------------------------------------------------------------
export function buildWorldLayout() {
  // vilarejo antes de pedras/árvores, para elas não nascerem dentro dele
  const village = createVillage();
  const villageArea = { x: VILLAGE.x, z: VILLAGE.z, r: VILLAGE.radius + 2 };
  // a estrada de entrada sai do spawn: mantém ela livre também
  const roadAvoid = [];
  for (let z = 8; z < VILLAGE.z - VILLAGE.radius; z += 4) roadAvoid.push({ x: VILLAGE.x, z, r: 2 });
  const lakeAvoid = LAKES.map((l) => ({ x: l.x, z: l.z, r: l.r * 1.25 }));
  lakeAvoid.push(...PENS.map((p) => ({ x: p.x, z: p.z, r: Math.hypot(p.hx, p.hz) + 2 }))); // cercados
  const rocks = createRocks(60, [villageArea, ...roadAvoid, ...lakeAvoid]);
  const trees = createTrees({ avoid: [...rocks.colliders, villageArea, ...roadAvoid, ...lakeAvoid] });
  // lista única de colisores do mundo (NPCs, jogadores e modelos importados entram aqui também)
  const colliders = [...rocks.colliders, ...trees.colliders, ...village.colliders];
  return { village, villageArea, rocks, trees, colliders };
}

// ponto de nascimento dos jogadores (perto do início da estrada), espalhado por índice
export function spawnPoint(i = 0) {
  const a = i * 2.39996, r = i ? 1.5 + Math.sqrt(i) * 1.2 : 0;
  return { x: Math.cos(a) * r, z: Math.sin(a) * r };
}
