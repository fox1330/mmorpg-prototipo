// ---------------------------------------------------------------------------
// Formas grandes do mundo, fora o relevo comum (arquivo puro: jogo, servidor e tools/ usam igual).
//   CITY / CITY_ZONES   retângulos planos da cidade: centro, Jardim Áureo (rico) e Baixada (pobre)
//   PITS                buracos de prédio: quem está lá embaixo pisa em y (altura contada do chão da cidade)
//   MOUNTS              montanhas; a mesma conta existe em GLSL (MOUNT_GLSL) para a grama e as folhas
//   CAVES               cavernas dentro das montanhas. O terreno é aberto até o piso da caverna (assim tudo que
//                       pergunta a altura do chão funciona lá dentro) e o teto é uma malha à parte (src/world/caves-view.js)
//     openings [[x, z, até onde o sol entra]] (padrão: a boca)   rock 0 cinza-azulada · 1 parda · 2 basalto escuro
//     nodes [x, z, raio, altura do teto]   links [a, b, raio] túneis entre os salões   mouth: [x, z] na boca (dá a altura do piso)
//
//   cityK(x, z)            1 dentro da cidade, 0 longe      cityDeep(x, z, m)  dentro e a mais de m da borda
//   mountHeight(x, z)      altura somada pelas montanhas
//   caveAt(x, z)           { cave, d, h } perto de uma caverna (d > 0 = dentro, em metros até a parede; h = altura do teto) ou null
//   caveWall(cave, x, z)   direção para dentro { x, z }
// ---------------------------------------------------------------------------
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- cidade ----------
export const CITY = { x0: -150, x1: 175, z0: 330, z1: 582, h: 0.5, edge: 25 };
export const RICH = { id: 'jardim', name: 'Jardim Áureo', x0: -335, x1: -140, z0: 376, z1: 566 };
export const POOR = { id: 'baixada', name: 'Baixada', x0: 165, x1: 325, z0: 476, z1: 582 };
export const CITY_ZONES = [CITY, RICH, POOR];
export function cityK(x, z) {
  let best = 1e9;
  for (const c of CITY_ZONES) {
    const dx = Math.max(c.x0 - x, 0, x - c.x1), dz = Math.max(c.z0 - z, 0, z - c.z1), d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return best === 0 ? 1 : 1 - smooth(0, CITY.edge, Math.sqrt(best));
}
export const cityDeep = (x, z, m) => CITY_ZONES.some((c) => x > c.x0 + m && x < c.x1 - m && z > c.z0 + m && z < c.z1 - m);

// ---------- buracos de prédio ----------
export const PITS = [
  { x0: 10, x1: 30, z0: 437, z1: 465, y: -6.2 },   // subsolo da Torre Áurea (src/world/tower.js)
  { x0: -68, x1: 10, z0: 431, z1: 471, y: -6.2 },  // Centro de Treino (src/world/dojo.js)
];
export function pitY(x, z) { for (const p of PITS) if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) return p.y; return null; }

// ---------- montanhas ----------
// r = raio do pé, h = altura do topo, top = raio do mirante plano lá em cima
export const MOUNTS = [
  { id: 'vigia', name: 'Pico do Vigia', x: -330, z: -330, r: 172, h: 118, top: 11 },
  { id: 'corcova', name: 'Corcova de Ferro', x: 336, z: -268, r: 118, h: 60, top: 8 },
  { id: 'agulha', name: 'Agulha do Vento', x: 436, z: 74, r: 124, h: 108, top: 2, crag: 1.7 },
  { id: 'serra', name: 'Serra Partida', x: 128, z: -434, r: 134, h: 88, top: 2, crag: 1.8 },
  { id: 'espinhaco', name: 'Espinhaço', x: -92, z: -458, r: 104, h: 82, top: 2, crag: 1.8 },
  { id: 'garra', name: 'Garra do Poente', x: -458, z: 384, r: 104, h: 92, top: 2, crag: 1.7 },
  { id: 'presa', name: 'Presa Cinzenta', x: -408, z: -196, r: 142, h: 158, top: 3, crag: 1.9 },  // o esconderijo fica lá em cima, virado para a mata
];
export function mountHeight(x, z) {
  let y = 0;
  for (const m of MOUNTS) {
    const dx = x - m.x, dz = z - m.z, d2 = dx * dx + dz * dz, R = m.r * 1.2;
    if (d2 >= R * R) continue;
    const d = Math.sqrt(d2) + 1e-3, s = dz / d, c = dx / d;
    const e = 1 + 0.12 * s * (3 - 4 * s * s) + 0.07 * c * (4 * c * c - 3) * s;       // contorno irregular
    const k = 1 - d / (m.r * e);
    if (k <= 0) continue;
    const prof = 0.5 * k * k * (3 - 2 * k) + 0.5 * k * Math.min(1, k * 4);
    const rg = 2 - Math.abs(Math.sin(dx * 0.045 + Math.sin(dz * 0.031) * 1.7)) - Math.abs(Math.sin(dz * 0.052 + Math.sin(dx * 0.027) * 1.9)); // cristas
    const cg = m.crag ? 0.03 * m.crag * smooth(0.04, 0.3, k) * (1 - Math.abs(Math.sin(dx * 0.128 + Math.sin(dz * 0.091) * 1.8)) - 0.6 * Math.abs(Math.sin(dz * 0.171 + Math.sin(dx * 0.113) * 1.5)) ) : 0; // arestas e canaletas da rocha
    const raw = m.h * (cg + prof * 0.94 + (rg - 0.8) * 0.055 * (m.crag || 1) * smooth(0, 0.3, k));
    const v = m.h + (raw - m.h) * smooth(m.top, m.top * 2.6, d), a = y * y, b = v * v; y = Math.sqrt(Math.sqrt(a * a + b * b)); // montanhas encostadas se juntam sem somar as alturas
  }
  return y;
}
const f = (v) => { const s = String(+(+v).toFixed(4)); return /[.e]/.test(s) ? s : s + '.0'; };
export const MOUNT_GLSL = `
float mountHeight(vec2 p) {
  float y = 0.0;
${MOUNTS.map((m) => `  { vec2 q = p - vec2(${f(m.x)}, ${f(m.z)}); float d = length(q) + 0.001;
    if (d < ${f(m.r * 1.2)}) { float s = q.y / d, c = q.x / d, e = 1.0 + 0.12 * s * (3.0 - 4.0 * s * s) + 0.07 * c * (4.0 * c * c - 3.0) * s, k = 1.0 - d / (${f(m.r)} * e);
      if (k > 0.0) { float prof = 0.5 * k * k * (3.0 - 2.0 * k) + 0.5 * k * min(1.0, k * 4.0);
        float rg = 2.0 - abs(sin(q.x * 0.045 + sin(q.y * 0.031) * 1.7)) - abs(sin(q.y * 0.052 + sin(q.x * 0.027) * 1.9));
        float raw = ${f(m.h)} * (${m.crag ? `${f(0.03 * m.crag)} * smoothstep(0.04, 0.3, k) * (1.0 - abs(sin(q.x * 0.128 + sin(q.y * 0.091) * 1.8)) - 0.6 * abs(sin(q.y * 0.171 + sin(q.x * 0.113) * 1.5))) + ` : ''}prof * 0.94 + (rg - 0.8) * ${f(0.055 * (m.crag || 1))} * smoothstep(0.0, 0.3, k));
        float v = mix(${f(m.h)}, raw, smoothstep(${f(m.top)}, ${f(m.top * 2.6)}, d)); y = sqrt(sqrt(y * y * y * y + v * v * v * v)); } } }`).join('\n')}
  return y;
}`;

// ---------- cavernas ----------
export const CAVES = [
  { id: 'cristais', name: 'Gruta dos Cristais', mouth: [-231, -209], tint: '#7fd8ff',
    nodes: [[-231, -209, 5, 7], [-258, -243, 4.2, 5.5], [-284, -272, 14, 12], [-322, -258, 10.5, 9], [-296, -314, 9, 8], [-352, -292, 2.4, 3.4], [-376, -330, 17, 15]],
    links: [[0, 1, 3.6], [1, 2, 3.4], [2, 3, 3.2], [2, 4, 2.8], [3, 5, 2.1], [5, 6, 2.3]],
    rock: 0, rooms: { 6: { id: 'lago', name: 'Lago Subterrâneo', tint: '#7fd8ff' } } },
  { id: 'mina', name: 'Mina Abandonada', mouth: [262, -198], tint: '#ffb060',
    nodes: [[262, -198, 4.5, 6], [286, -222, 3.6, 5], [308, -244, 11, 8], [342, -232, 8.5, 7], [334, -276, 13, 10]],
    links: [[0, 1, 3], [1, 2, 3], [2, 3, 2.6], [2, 4, 2.8], [3, 4, 2.4]], rock: 1, rooms: {} },
  // esconderijo: no alto da Presa Cinzenta, com a boca larga virada para a mata e para o pôr do sol (src/world/lair.js)
  { id: 'covil', name: 'Fortaleza do Manto Cinzento', mouth: [-405, -121], tint: '#b7a6d8', openings: [[-405, -124, 24]], rock: 2,
    nodes: [[-405, -121, 11, 14], [-407, -158, 25, 19], [-409, -196, 15, 18], [-446, -171, 11.5, 8.5], [-369, -173, 11.5, 8.5], [-440, -206, 9.5, 7], [-375, -210, 9.5, 7]],
    links: [[0, 1, 9.5], [1, 2, 9], [1, 3, 3.2], [1, 4, 3.2], [3, 5, 2.7], [4, 6, 2.7], [5, 2, 2.4], [6, 2, 2.4]],
    rooms: { 1: { id: 'nave', name: 'Nave da Presa', tint: '#b7a6d8' }, 2: { id: 'manto', name: 'Salão do Manto Cinzento', tint: '#b7a6d8' }, 3: { id: 'guerra', name: 'Sala de Guerra', tint: '#ffb070' }, 4: { id: 'arsenal', name: 'Arsenal', tint: '#ffb070' }, 5: { id: 'cofre', name: 'Cofre e Celas', tint: '#ffb070' }, 6: { id: 'arquivo', name: 'Arquivo dos Encapuzados', tint: '#b7a6d8' } } },
];
for (const c of CAVES) {
  const P = 12;
  c.x0 = Math.min(...c.nodes.map((n) => n[0] - n[2])) - P; c.x1 = Math.max(...c.nodes.map((n) => n[0] + n[2])) + P;
  c.z0 = Math.min(...c.nodes.map((n) => n[1] - n[2])) - P; c.z1 = Math.max(...c.nodes.map((n) => n[1] + n[2])) + P;
}
export const CAVE_CUT = 2.6;   // o corte no terreno começa isto para fora da parede (a sobra fica escondida atrás dela)
export const CAVE_SKIN = 10;  // a pele da montanha por cima da caverna vai até aqui para fora da parede
const WOB = (x, z) => (Math.sin(x * 0.61 + z * 0.23) + Math.sin(z * 0.53 - x * 0.31)) * 0.42; // parede irregular
const hit = { cave: null, d: 0, h: 0 };
function field(c, x, z) {
  let d = -1e9, w = 0, h = 0;
  const add = (v, r, H) => { const q = r - v; if (q > d) d = q; const k = Math.max(0, q + 3); if (k > 0) { const kk = k * k; w += kk; h += kk * H; } };
  for (const n of c.nodes) add(Math.hypot(x - n[0], z - n[1]), n[2], n[3]);
  for (const [a, b, r] of c.links) {
    const A = c.nodes[a], B = c.nodes[b], ux = B[0] - A[0], uz = B[1] - A[1], L2 = ux * ux + uz * uz;
    const t = Math.min(1, Math.max(0, ((x - A[0]) * ux + (z - A[1]) * uz) / L2));
    add(Math.hypot(x - A[0] - ux * t, z - A[1] - uz * t), r, r * 1.05 + 2.2);
  }
  hit.d = d + (d > -6 ? WOB(x, z) * Math.min(1, 0.35 + Math.max(0, d) * 0.1) : 0);
  hit.h = w > 0 ? h / w : 3;
}
export function caveAt(x, z) {
  for (const c of CAVES) {
    if (x < c.x0 || x > c.x1 || z < c.z0 || z > c.z1) continue;
    field(c, x, z);
    if (hit.d < -CAVE_SKIN) continue;
    hit.cave = c; return hit;
  }
  return null;
}
// altura do teto (acima do piso) a d metros da parede: abóbada
export const vault = (d, h) => (d <= 0 ? 0 : h * Math.pow(1 - Math.pow(1 - Math.min(1, d / Math.max(2.4, h * 0.62)), 2.2), 0.6));
export function caveWall(c, x, z, out = { x: 0, z: 0 }) {
  const e = 0.35; field(c, x + e, z); const a = hit.d; field(c, x - e, z); const b = hit.d; field(c, x, z + e); const p = hit.d; field(c, x, z - e); const q = hit.d;
  const gx = a - b, gz = p - q, l = Math.hypot(gx, gz) || 1; out.x = gx / l; out.z = gz / l; return out;
}
// 1 = o chão comum não é desenhado aqui (quem desenha é caves-view.js, com malha mais fina)
export const CAVE_HOLE_GLSL = `
float caveHole(vec2 p) {
  vec2 q; float t;
${CAVES.map((c) => `  if (p.x > ${f(c.x0)} && p.x < ${f(c.x1)} && p.y > ${f(c.z0)} && p.y < ${f(c.z1)}) {
${c.nodes.map((n) => `    if (distance(p, vec2(${f(n[0])}, ${f(n[1])})) < ${f(n[2] + 6.6)}) return 1.0;`).join('\n')}
${c.links.map(([a, b, r]) => { const A = c.nodes[a], B = c.nodes[b], u = [B[0] - A[0], B[1] - A[1]], L = u[0] ** 2 + u[1] ** 2; return `    q = p - vec2(${f(A[0])}, ${f(A[1])}); t = clamp(dot(q, vec2(${f(u[0])}, ${f(u[1])})) / ${f(L)}, 0.0, 1.0); if (length(q - vec2(${f(u[0])}, ${f(u[1])}) * t) < ${f(r + 6.6)}) return 1.0;`; }).join('\n')}
  }`).join('\n')}
  return 0.0;
}`;
// grama e folhas não nascem dentro nem na trincheira da boca (GLSL: 1 = livre)
export const CAVE_MASK_GLSL = `
float caveMask(vec2 p) {
  float m = 1.0; vec2 q; float t;
${CAVES.map((c) => `  if (p.x > ${f(c.x0)} && p.x < ${f(c.x1)} && p.y > ${f(c.z0)} && p.y < ${f(c.z1)}) {
${c.nodes.map((n) => `    m = min(m, smoothstep(${f(n[2] + 2)}, ${f(n[2] + 5)}, distance(p, vec2(${f(n[0])}, ${f(n[1])}))));`).join('\n')}
${c.links.map(([a, b, r]) => { const A = c.nodes[a], B = c.nodes[b], u = [B[0] - A[0], B[1] - A[1]], L = u[0] ** 2 + u[1] ** 2; return `    q = p - vec2(${f(A[0])}, ${f(A[1])}); t = clamp(dot(q, vec2(${f(u[0])}, ${f(u[1])})) / ${f(L)}, 0.0, 1.0); m = min(m, smoothstep(${f(r + 2)}, ${f(r + 5)}, length(q - vec2(${f(u[0])}, ${f(u[1])}) * t)));`; }).join('\n')}
  }`).join('\n')}
  return m;
}`;
