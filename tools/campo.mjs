// ---------------------------------------------------------------------------
// Gerador do campo (node tools/campo.mjs): aqueduto em ruínas, colunas, rochedos e arbustos nos prados,
// como objetos do mapa na pasta "Campo/..." (rodar de novo refaz só ela). Dá para mexer em tudo no editor (F4).
// Não põe nada em cima de árvores, pedras, lagos, vila, cidade ou treino.
// ---------------------------------------------------------------------------
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import '../server/headless.js';
const { buildWorldLayout } = await import('../src/world/layout.js');
const { LAKES, terrainHeight, cityK } = await import('../src/terrain.js');
const { normalizeMap } = await import('../src/map/defaults.js');
const { PROP_SIZE } = await import('../src/look/prop-size.js');
const { PENS } = await import('../src/animals.js');
const { CAMP } = await import('../src/world/districts.js');
const MAPF = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'map', 'map.json');
const raw = JSON.parse(fs.readFileSync(MAPF, 'utf8')), W = buildWorldLayout();
let s = 20261; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, r2 = (v) => +v.toFixed(2);
const out = []; let n = 0;
const free = (x, z, r, lake = 1.35) => !W.colliders.some((c) => Math.hypot(c.x - x, c.z - z) < r + (c.r ?? Math.hypot(c.hx, c.hz))) && !LAKES.some((l) => Math.hypot(l.x - x, l.z - z) < l.r * lake + r) && Math.hypot(x, z - 78) > 50 + r && cityK(x, z) <= 0
  && Math.hypot(x, z) > 11 + r && !(x > 12 - r && x < 82 + r && z > 12 - r && z < 56 + r) && !PENS.some((p) => Math.hypot(p.x - x, p.z - z) < 14 + r) && Math.hypot(CAMP.x - x, CAMP.z - z) > CAMP.r + 8 && !(Math.abs(x) < 4 + r && z > 0 && z < 220);
const spots = [], free2 = (x, z, r) => free(x, z, r) && !spots.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] + r);
function add(folder, name, type, x, z, w, h, d, color, e = {}) { out.push({ id: 'k' + (++n), name, type, x: r2(x), z: r2(z), y: 0, ry: 0, w: r2(w), h: r2(h), d: r2(d), color, grid: false, solid: true, shape: 'auto', look: '', folder: 'Campo/' + folder, ...e }); }
function prop(folder, name, look, x, z, ry, k, color, e = {}) { const [w, h, d] = PROP_SIZE[look]; add(folder, name, 'cylinder', x, z, w * k, h * k, d * k, color, { ry: Math.round(ry), look, ...e }); }
const PEDRA = '#b3a994';
// aqueduto: pilares de 8 em 8 m numa linha; arcos em cima; alguns caíram
function aqueduto(x0, z0, ang, N, falta) {
  const dx = Math.cos(ang), dz = -Math.sin(ang), ry = (ang * 180) / Math.PI, H = Math.max(...Array.from({ length: N }, (_, i) => terrainHeight(x0 + dx * 8 * i, z0 + dz * 8 * i))) + 5.2;
  const ok = Array.from({ length: N }, (_, i) => free(x0 + dx * 8 * i, z0 + dz * 8 * i, 1.4, 1.1));
  for (let i = 0; i < N; i++) {
    const x = x0 + dx * 8 * i, z = z0 + dz * 8 * i; if (!ok[i]) continue; spots.push([x, z, 3]);
    const g = terrainHeight(x, z), low = falta.includes(i) && falta.includes(i - 1), h = low ? 2.2 + rnd() * 1.5 : H - g;
    add('Aqueduto', 'Pilar', 'box', x, z, 1.9, h + 0.8, 1.9, PEDRA, { y: -0.8, ry: r2(ry), look: 'pedra' });
    if (!low) add('Aqueduto', 'Capitel', 'box', x, z, 2.4, 0.4, 2.3, PEDRA, { y: r2(h - 0.4), ry: r2(ry), look: 'pedra' });
    if (i < N - 1 && ok[i + 1]) { const mx = x + dx * 4, mz = z + dz * 4, my = r2(H - terrainHeight(mx, mz));
      if (!falta.includes(i)) add('Aqueduto', 'Arco', 'box', mx, mz, 8, 4, 2, PEDRA, { y: my, ry: r2(ry), look: 'peca-arco' });
      else if (!low) add('Aqueduto', 'Arco quebrado', 'box', mx, mz, 8, 4, 2, PEDRA, { y: my, ry: r2(ry), look: 'peca-arco2' });
      if (falta.includes(i)) for (let k = 0; k < 5; k++) { const a = mx + (rnd() - 0.5) * 7, b = mz + (rnd() - 0.5) * 7; add('Aqueduto', 'Bloco caído', 'box', a, b, 0.9 + rnd(), 0.5 + rnd() * 0.5, 0.7 + rnd() * 0.5, PEDRA, { y: -0.1, ry: Math.round(rnd() * 180), look: 'pedra' }); } }
  }
}
aqueduto(-52, -66, 1.92, 19, [4, 5, 6, 11, 15, 16]);
aqueduto(150, -60, 0.35, 12, [3, 4, 8]);
// ruínas: círculos de colunas
for (const [cx, cz, R, N] of [[30, -78, 8, 8], [-150, 20, 10, 9], [-210, -170, 9, 8], [180, 120, 9, 8], [20, -230, 11, 10]]) {
  add('Ruínas', 'Piso', 'cylinder', cx, cz, R * 2 + 3, 0.5, R * 2 + 3, PEDRA, { y: -0.25, look: 'pedra' }); spots.push([cx, cz, R + 3]);
  for (let i = 0; i < N; i++) { const a = (i / N) * 6.283, x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R; if (rnd() < 0.72) prop('Ruínas', 'Coluna', 'peca-coluna', x, z, rnd() * 360, 0.85 + rnd() * 0.3, PEDRA); else add('Ruínas', 'Tambor caído', 'box', x, z, 2.4, 0.8, 0.8, PEDRA, { ry: Math.round(rnd() * 180), look: 'pedra' }); }
}
for (let i = 0, k = 0; i < 900 && k < 80; i++) { const a = rnd() * 6.283, R = 22 + Math.pow(rnd(), 0.8) * 330, x = Math.cos(a) * R, z = Math.sin(a) * R, q = 0.45 + rnd() * rnd() * 2.2; if (!free2(x, z, q * 1.4)) continue; prop('Rochedos', 'Rochedo', 'peca-pedra', x, z, rnd() * 360, q, ['#a29c90', '#948f86', '#aca292'][k % 3], { y: r2(-0.2 * q) }); spots.push([x, z, q * 1.3]); k++; }
for (let i = 0, k = 0; i < 1600 && k < 170; i++) { const a = rnd() * 6.283, R = 16 + Math.pow(rnd(), 0.75) * 320, x = Math.cos(a) * R, z = Math.sin(a) * R; if (!free(x, z, 0.8)) continue; prop('Arbustos', 'Arbusto', 'peca-arbusto', x, z, rnd() * 360, 0.55 + rnd() * 0.9, ['#ffffff', '#ffefc8', '#e6ffe0'][k % 3], { solid: false }); k++; }
const objects = (raw.objects || []).filter((o) => !(o.folder || '').startsWith('Campo')), used = new Set(objects.map((o) => o.id)); for (const o of out) { while (used.has(o.id)) o.id += 'x'; used.add(o.id); }
fs.writeFileSync(MAPF, JSON.stringify(normalizeMap({ version: 1, folders: (raw.folders || []).filter((f) => !f.startsWith('Campo')), objects: [...objects, ...out], terrain: raw.terrain }), null, 2));
console.log('campo:', out.length, 'objetos ·', objects.length + out.length, 'no mapa'); process.exit(0);
