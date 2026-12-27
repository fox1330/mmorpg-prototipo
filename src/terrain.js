import * as THREE from 'three';

// Altura do terreno: planície com ondulações suaves + pequenos relevos (morrinhos,
// lombadas e covas) + bacias dos lagos. O vilarejo e os cercados ficam em terreno plano.
// A mesma fórmula existe em GLSL (TERRAIN_GLSL) para a grama e as folhas acompanharem o chão.
const VX = 0, VZ = 78; // centro do vilarejo (mesmo de village.js)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Cidade (greybox no editor de mapa): dentro deste retângulo o chão é plano na altura h,
// sem grama nem árvores soltas; fora dele volta ao relevo normal numa faixa de 'edge' metros.
export const CITY = { x0: -150, x1: 175, z0: 210, z1: 462, h: 0.5, edge: 25 };
// 1 dentro da cidade, 0 longe dela
export function cityK(x, z) {
  const dx = Math.max(CITY.x0 - x, 0, x - CITY.x1), dz = Math.max(CITY.z0 - z, 0, z - CITY.z1);
  return 1 - smooth(0, CITY.edge, Math.hypot(dx, dz));
}

function naturalHeight(x, z) {
  const base = Math.sin(x * 0.021) * Math.cos(z * 0.017) * 1.6 + Math.sin(x * 0.063 + z * 0.047) * 0.35;
  // morrinhos arredondados espalhados
  const m = Math.max(0, Math.sin(x * 0.031 + 0.4) * Math.sin(z * 0.027 + 2.0));
  const mounds = m * m * m * 5.5;
  // lombadas e covas médias
  const rolls = Math.sin(x * 0.047 + 1.3) * Math.sin(z * 0.041 + 0.7) * 1.4
              + Math.sin((x + z) * 0.11) * Math.cos((x - z) * 0.093) * 0.45;
  // detalhe fino
  const fine = Math.sin(x * 0.23 + z * 0.17) * Math.sin(z * 0.21 - x * 0.13) * 0.12;
  const relief = mounds + rolls + fine;
  // achata no vilarejo (+ cercados) e perto do ponto inicial
  const flat = smooth(68, 90, Math.hypot(x - VX, z - VZ)) * smooth(8, 22, Math.hypot(x, z));
  return base + relief * flat;
}

// Lagos: x, z, raio. O nível da água é calculado pela altura do terreno em volta.
export const LAKES = [
  { x: -72, z: -22, r: 18 },
  { x: 118, z: 30, r: 21 },
  { x: 58, z: -135, r: 28 },
  { x: -150, z: 150, r: 23 },
].map((l) => {
  let sum = 0;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    sum += naturalHeight(l.x + Math.cos(a) * l.r * 1.3, l.z + Math.sin(a) * l.r * 1.3);
  }
  return { ...l, level: sum / 24 - 0.25, depth: Math.min(3.2, l.r * 0.13) };
});

export function terrainHeight(x, z) {
  let h = naturalHeight(x, z);
  for (const l of LAKES) {
    const q = Math.hypot(x - l.x, z - l.z) / l.r;
    if (q >= 1.8) continue;
    // fundo em forma de tigela; fora da água, margem subindo devagar
    const target = q < 1 ? l.level - l.depth * (1 - q * q) : l.level + (q - 1) * l.r * 0.12;
    h += (target - h) * (1 - smooth(1.1, 1.8, q));
  }
  const k = cityK(x, z);
  return k > 0 ? h + (CITY.h - h) * k : h;
}

// Altura APROXIMADA (erro de poucos cm), dezenas de vezes mais barata: tabela de 2 em 2 m preenchida
// conforme é usada, com interpolação. Só para efeitos (partículas, poeira, destroços): são milhares por
// quadro. Corpos, colisões e o servidor continuam na conta exata.
const HM = 2, HR = 640, HN = (HR * 2) / HM + 1;
let hTab = null;
function hAt(i, j) {
  const k = i + j * HN;
  let v = hTab[k];
  if (v !== v) v = hTab[k] = terrainHeight(i * HM - HR, j * HM - HR); // NaN = ainda não calculado
  return v;
}
export function terrainHeightFast(x, z) {
  const fx = (x + HR) / HM, fz = (z + HR) / HM;
  if (!(fx >= 0 && fz >= 0 && fx < HN - 1 && fz < HN - 1)) return terrainHeight(x, z);
  if (!hTab) hTab = new Float32Array(HN * HN).fill(NaN);
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j;
  const a = hAt(i, j), b = hAt(i + 1, j), c = hAt(i, j + 1), d = hAt(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const f = (v) => v.toFixed(3);
export const TERRAIN_GLSL = /* glsl */ `
// cidade: 1 dentro, 0 longe (igual a cityK do JS)
float cityK(vec2 p) {
  vec2 d = max(max(vec2(${f(CITY.x0)}, ${f(CITY.z0)}) - p, vec2(0.0)), p - vec2(${f(CITY.x1)}, ${f(CITY.z1)}));
  return 1.0 - smoothstep(0.0, ${f(CITY.edge)}, length(d));
}
float terrainHeight(vec2 p) {
  float base = sin(p.x * 0.021) * cos(p.y * 0.017) * 1.6 + sin(p.x * 0.063 + p.y * 0.047) * 0.35;
  float m = max(0.0, sin(p.x * 0.031 + 0.4) * sin(p.y * 0.027 + 2.0));
  float mounds = m * m * m * 5.5;
  float rolls = sin(p.x * 0.047 + 1.3) * sin(p.y * 0.041 + 0.7) * 1.4
              + sin((p.x + p.y) * 0.11) * cos((p.x - p.y) * 0.093) * 0.45;
  float fine = sin(p.x * 0.23 + p.y * 0.17) * sin(p.y * 0.21 - p.x * 0.13) * 0.12;
  float flatK = smoothstep(68.0, 90.0, length(p - vec2(${VX.toFixed(1)}, ${VZ.toFixed(1)}))) * smoothstep(8.0, 22.0, length(p));
  float h = base + (mounds + rolls + fine) * flatK;
  float q, tgt;
${LAKES.map((l) => `  q = length(p - vec2(${f(l.x)}, ${f(l.z)})) / ${f(l.r)};
  if (q < 1.8) {
    tgt = q < 1.0 ? ${f(l.level)} - ${f(l.depth)} * (1.0 - q * q) : ${f(l.level)} + (q - 1.0) * ${f(l.r * 0.12)};
    h += (tgt - h) * (1.0 - smoothstep(1.1, 1.8, q));
  }`).join('\n')}
  h += (${f(CITY.h)} - h) * cityK(p);
  return h;
}
// 0 dentro da água dos lagos, 1 fora (a grama some debaixo da água)
float lakeMask(vec2 p) {
  float m = 1.0;
${LAKES.map((l) => `  m = min(m, smoothstep(0.9, 1.0, length(p - vec2(${f(l.x)}, ${f(l.z)})) / ${f(l.r)}));`).join('\n')}
  return m;
}
`;

export const WORLD_HALF = 480; // limite jogável (metros a partir do centro)

export function createGround() {
  const size = 1200;
  // seg = quadrados por lado. 480 → 2,5 m por quadrado (o chão acompanha os relevos sem a grama flutuar);
  // menos é mais leve (PCs fracos), com o chão um pouco menos fiel ao relevo
  const groundGeo = (seg) => {
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, terrainHeight(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    return geo;
  };
  let curSeg = 480;
  const geo = groundGeo(curSeg);

  const mat = new THREE.MeshStandardMaterial({ color: 0x4f8a26, roughness: 1, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;

  // Anel de chão em baixa resolução até o pé das montanhas: visto do alto (voando)
  // o mundo não termina numa borda quadrada. Fica 0,3 m abaixo para o chão principal ganhar onde se sobrepõem.
  const RINGS = 48, SEGS = 192, R0 = 560, R1 = 3600;
  const rp = [], ri = [];
  for (let i = 0; i <= RINGS; i++) {
    const r = R0 + (R1 - R0) * Math.pow(i / RINGS, 1.6);
    for (let j = 0; j <= SEGS; j++) {
      const a = (j / SEGS) * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      rp.push(x, terrainHeight(x, z) - 0.3 - Math.max(0, r - 1100) * 0.02, z);
    }
  }
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < SEGS; j++) {
    const a = i * (SEGS + 1) + j, b = a + SEGS + 1;
    ri.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  rg.setIndex(ri);
  rg.computeVertexNormals();
  const outer = new THREE.Mesh(rg, mat);
  outer.receiveShadow = true;
  mesh.add(outer);
  // troca o detalhe do chão (graphics.js: terrainDetail)
  mesh.userData.setDetail = (seg) => {
    seg = Math.max(60, Math.min(600, Math.round(seg)));
    if (seg === curSeg) return;
    curSeg = seg;
    mesh.geometry.dispose();
    mesh.geometry = groundGeo(seg);
  };
  return mesh;
}

// Pedras espalhadas (dão referência de movimento e têm colisão simples).
export function createRocks(count = 60, avoid = []) {
  const group = new THREE.Group();
  const colliders = [];
  const mat = new THREE.MeshStandardMaterial({ color: 0x8a8578, roughness: 0.95, flatShading: true });
  let seed = 1337;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  for (let i = 0; i < count; i++) {
    const x = (rnd() - 0.5) * WORLD_HALF * 1.6;
    const z = (rnd() - 0.5) * WORLD_HALF * 1.6;
    if (Math.hypot(x, z) < 12) continue; // área livre no spawn
    if (avoid.some((a) => Math.hypot(a.x - x, a.z - z) < a.r + 3)) continue;
    const r = 0.6 + rnd() * 1.8;
    const geo = new THREE.DodecahedronGeometry(r, 0);
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) {
      p.setXYZ(k, p.getX(k) * (0.8 + rnd() * 0.4), p.getY(k) * (0.55 + rnd() * 0.3), p.getZ(k) * (0.8 + rnd() * 0.4));
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, terrainHeight(x, z) + r * 0.15, z);
    m.rotation.y = rnd() * Math.PI * 2;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    colliders.push({ x, z, r: r * 0.95, h: r * 0.8 });
  }
  return { group, colliders };
}
