// ---------------------------------------------------------------------------
// Detalhes da cidade (npm run cidade-detalhes): enche fachadas, calçadas e telhados com peças prontas
// (ar-condicionado, escadas de incêndio, sacadas, toldos, placas acesas, mesas de café, bicicletas, banca de
// jornal, vasos...), olhando os prédios que JÁ estão no mapa. Tudo vai para a pasta "Cidade/Detalhes": rodar de
// novo refaz só essa pasta; o resto do mapa não é tocado. Depois dá para mexer em cada peça pelo editor (F4).
// Uso: node tools/cidade-detalhes.mjs [semente]     node tools/cidade-detalhes.mjs limpar
// Depois rode SEMPRE: node tools/detalhes-2.mjs (alinha estas peças com as janelas e refaz becos, telhados e vidro azul)
// ---------------------------------------------------------------------------
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeMap } from '../src/map/defaults.js';
import { PROP_SIZE } from '../src/look/prop-size.js';
const MAPF = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'map', 'map.json');
const FOLDER = 'Cidade/Detalhes', CURB = 0.22, AVX = -5, GF = 4.2, FH = 3.2; // GF/FH: térreo e andar do desenho das fachadas
let s = +(process.argv[2]) || 4242;
const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(rnd() * a.length)], r2 = (v) => +v.toFixed(2);
const map = normalizeMap(JSON.parse(fs.readFileSync(MAPF, 'utf8')));
map.objects = map.objects.filter((o) => !o.folder.startsWith(FOLDER));
const city = map.objects.filter((o) => o.folder.startsWith('Cidade/')), out = [];
const base = city.filter((o) => o.name === 'Prédio' && ['janelas', 'vidro'].includes(o.look));
const walks = city.filter((o) => o.name === 'Calçada'), solids = city.filter((o) => o.solid && o.type !== 'floor' && o.y < 3);
let n = 0;
function add(group, name, look, x, z, ry = 0, y = CURB, color = '#ffffff', { solid = false } = {}) {
  const [w, h, d] = PROP_SIZE[look];
  out.push({ id: 'cd' + (++n), name, type: 'box', x: r2(x), z: r2(z), y: r2(y), ry, w, h, d, color, grid: false, solid, shape: 'auto', look, folder: `${FOLDER}/${group}` });
}
// lugar livre na calçada? (não encosta em postes, árvores, bancos, prédios nem em outro detalhe)
const free = (x, z, r) => ![...solids, ...out.filter((o) => o.y < 1)].some((o) => { const q = Math.abs(((o.ry % 180) + 180) % 180 - 90) < 45, hx = (q ? o.d : o.w) / 2, hz = (q ? o.w : o.d) / 2; return Math.abs(o.x - x) < hx + r && Math.abs(o.z - z) < hz + r; });
const inside = (x, z) => base.some((b) => Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2);
const TOLDO = ['#a8261f', '#1f4f8a', '#c8922a', '#2f6e42', '#7a2f4f', '#2b6f74'], NEON = ['#ff5a4a', '#4affc0', '#5ab4ff', '#ffb43a', '#ff6ad0'];
let cafes = 0, boards = 0, escapes = 0;
for (const b of base) {
  const stone = b.look === 'janelas', floors = Math.floor((b.h - GF - 1) / FH);
  for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const half = nx ? b.w / 2 : b.d / 2, L = nx ? b.d : b.w, ry = nx ? nx * 90 : nz > 0 ? 0 : 180;
    if (inside(b.x + nx * (half + 2.6), b.z + nz * (half + 2.6))) continue; // vão entre dois prédios: ninguém vê
    const at = (u, off) => [b.x + nx * (half + off) + (nx ? 0 : u), b.z + nz * (half + off) + (nx ? u : 0)];
    const avenue = Math.abs(b.x + nx * half - AVX) < 17 && nx;
    const walk = walks.find((w) => Math.abs(b.x - w.x) < w.w / 2 && Math.abs(b.z - w.z) < w.d / 2);
    const gap = walk ? (nx ? walk.w / 2 - Math.abs(b.x + nx * half - walk.x) : walk.d / 2 - Math.abs(b.z + nz * half - walk.z)) : 0; // largura da calçada nesse lado
    if (stone) {
      // escada de incêndio nos prédios médios; nos outros, sacadas em alguns andares
      let ladder = null;
      if (!avenue && L > 12 && floors >= 3 && floors <= 11 && rnd() < 0.42 && escapes < 11) { escapes++; ladder = (rnd() - 0.5) * (L - 9); for (let f = 0; f < Math.min(floors, 6); f++) { const [x, z] = at(ladder, 0.6); add('Escadas', 'Escada de incêndio', 'peca-escada', x, z, ry, CURB + GF + f * FH + 0.1); } }
      else if (L > 10 && floors >= 2 && rnd() < 0.42) for (let f = 0; f < Math.min(floors, 5); f += 1 + (rnd() < 0.5 ? 1 : 0)) for (const u of [-L / 4, L / 4]) if (rnd() < 0.5) { const [x, z] = at(u, 0.4); add('Sacadas', 'Sacada', 'peca-sacada', x, z, ry, CURB + GF + f * FH + 0.12); }
      // ar-condicionado entre as janelas
      const N = Math.min(5, Math.round(L * Math.min(floors, 7) / 48)); for (let i = 0; i < N; i++) { const u = (rnd() - 0.5) * (L - 3), f = 1 + Math.floor(rnd() * Math.min(floors - 1, 7)); if (f < 1 || f >= floors || (ladder !== null && Math.abs(u - ladder) < 3)) continue; const [x, z] = at(u, 0.2); add('Ar-condicionado', 'Ar-condicionado', 'peca-ar', x, z, ry, CURB + GF + f * FH - 0.62); }
      // toldos sobre as vitrines e placas acesas
      const have = city.some((o) => o.name === 'Toldo' && Math.hypot(o.x - at(0, 0.7)[0], o.z - at(0, 0.7)[1]) < 2);
      if (!have && gap > 2.5) { const k = Math.floor(L / 6), c = pick(TOLDO); for (let i = 0; i < k; i++) if (rnd() < 0.5) { const [x, z] = at((i - (k - 1) / 2) * 5.6, 0.62); add('Toldos', 'Toldo listrado', 'peca-toldo', x, z, ry, CURB + 2.42, c); } }
      if (L > 9 && rnd() < 0.7) { const side = rnd() < 0.5 ? -1 : 1, look = pick(['peca-placa', 'peca-placa2', 'peca-placa2', 'peca-placa3']); const [x, z] = at(side * (L / 2 - 0.7), 0.56); add('Placas', 'Placa acesa', look, x, z, ry, look === 'peca-placa3' ? CURB + GF + 0.5 : CURB + 3.35, look === 'peca-placa' ? '#3aff9a' : pick(NEON)); }
    }
    // calçada larga: café com mesas; portas: vasos
    if (avenue && gap > 5 && cafes < 6 && rnd() < 0.8) { cafes++; const c = pick(TOLDO), u0 = (rnd() - 0.5) * (L - 11); for (let i = -1; i <= 1; i++) { const [x, z] = at(u0 + i * 3, 1.15); if (free(x, z, 0.9)) add('Cafés', 'Mesa de café', 'peca-mesa', x, z, Math.round(rnd() * 90), CURB, c, { solid: true }); } }
    else if (gap > 3 && rnd() < 0.26) for (const u of [-1, 1]) { const [x, z] = at(u * (1.4 + rnd() * 0.2) + (rnd() < 0.5 ? L / 5 : -L / 5), 0.42); if (free(x, z, 0.25)) add('Vasos', 'Vaso de planta', 'peca-vaso', x, z, Math.round(rnd() * 360), CURB, '#ffffff', { solid: true }); }
    if (!avenue && gap > 2.5 && rnd() < 0.4) { const [x, z] = at((rnd() < 0.5 ? -1 : 1) * (L / 2 - 1.4), 0.6); if (free(x, z, 0.7)) add('Rua', 'Sacos de lixo', 'peca-sacos', x, z, ry); }
  }
  if (floors >= 5 && floors < 14 && boards < 5 && rnd() < 0.35 && !city.some((o) => o.y > b.h && o.h > 4 && Math.abs(o.x - b.x) < 2 && Math.abs(o.z - b.z) < 2)) { boards++; const f = b.x < AVX ? 1 : -1; add('Telhados', 'Painel', 'peca-outdoor', b.x + f * (b.w / 2 - 1.6), b.z, f * 90, CURB + b.h + 0.7, pick(['#b8322a', '#1f5f9a', '#c8862a', '#2a7a5a'])); }
}
// bicicletas, caixas de correio e bancas de jornal na beira das calçadas
let kiosk = 0;
for (const w of walks) {
  if (w.z > 440) continue;
  for (const [ex, dir] of [[w.x - w.w / 2, 1], [w.x + w.w / 2, -1]]) {
    const av = Math.abs(ex - AVX) < 10;
    for (let t = 0; t < 9; t++) { const z = w.z + (rnd() - 0.5) * (w.d - 12), x = ex + dir * 1.25; const q = rnd(); const look = av && kiosk < 3 && q < 0.3 ? 'peca-jornal' : q < 0.62 ? 'peca-bicicletas' : 'peca-correio';
      if (!free(x + (look === 'peca-jornal' ? dir * 0.5 : 0), z, look === 'peca-correio' ? 0.4 : 1.35)) continue;
      if (look === 'peca-jornal') { kiosk++; add('Rua', 'Banca de jornal', look, x + dir * 0.35, z, dir * 90, CURB, '#ffffff', { solid: true }); } else if (rnd() < (av ? 0.9 : 0.45)) add('Rua', look === 'peca-bicicletas' ? 'Bicicletas' : 'Caixa de correio', look, x, z, look === 'peca-correio' ? dir * -90 : dir * 90, CURB, '#ffffff', { solid: true }); break; }
  }
}
if (process.argv[2] !== 'limpar') map.objects.push(...out);
fs.writeFileSync(MAPF, JSON.stringify(normalizeMap(map), null, 1));
const c = {}; for (const o of out) c[o.look] = (c[o.look] || 0) + 1;
console.log(map.objects.length, 'objetos no mapa;', out.length, 'detalhes', c);
