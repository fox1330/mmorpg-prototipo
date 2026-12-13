import * as THREE from 'three';
import { terrainHeight } from './terrain.js';

// ---------------------------------------------------------------------------
// Vilarejo procedural: casas em anel em volta de uma praça com poço, barracas
// de feira, postes de lampião, barris/caixotes, hortas, cerca com portal e
// caminhos de terra. Tudo com colisão (caixas para casas, círculos para o resto)
// e com "clareiras" para a grama não nascer dentro das casas e nos caminhos.
// ---------------------------------------------------------------------------

export const VILLAGE = { x: 0, z: 78, radius: 44 };

// Noite: janelas e lampiões acendem (0 = dia, 1 = noite)
const lampLights = [];
export function setVillageLampLights(on) { for (const l of lampLights) l.visible = !!on; }
export function setVillageNight(n) {
  M.lantern.emissiveIntensity = 0.6 + n * 4.0;
  M.window.emissiveIntensity = 0.12 + n * 2.2;
  for (const l of lampLights) l.intensity = n * 14;
}

function makeRng(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// Materiais compartilhados
const M = {
  stone: new THREE.MeshStandardMaterial({ color: 0x8c8780, roughness: 0.95, flatShading: true }),
  plaster: new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.9 }),
  plaster2: new THREE.MeshStandardMaterial({ color: 0xd9c49a, roughness: 0.9 }),
  plank: new THREE.MeshStandardMaterial({ color: 0x9a6b40, roughness: 0.9 }),
  darkWood: new THREE.MeshStandardMaterial({ color: 0x4e3524, roughness: 0.9 }),
  roofRed: new THREE.MeshStandardMaterial({ color: 0x9c3b2a, roughness: 0.85, flatShading: true }),
  roofThatch: new THREE.MeshStandardMaterial({ color: 0xb8964e, roughness: 1, flatShading: true }),
  roofSlate: new THREE.MeshStandardMaterial({ color: 0x4f5a66, roughness: 0.8, flatShading: true }),
  window: new THREE.MeshStandardMaterial({ color: 0x2a3440, roughness: 0.3, emissive: 0xffb04a, emissiveIntensity: 0.12 }),
  dirt: new THREE.MeshStandardMaterial({ color: 0x8d7150, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  lantern: new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb84a, emissiveIntensity: 1.2 }),
  iron: new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.6, metalness: 0.4 }),
  hay: new THREE.MeshStandardMaterial({ color: 0xd9b45a, roughness: 1, flatShading: true }),
  crop: new THREE.MeshStandardMaterial({ color: 0x4f8f2a, roughness: 1, flatShading: true }),
  soil: new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 1 }),
  water: new THREE.MeshStandardMaterial({ color: 0x1d3b4f, roughness: 0.1, metalness: 0.2 }),
  clothA: new THREE.MeshStandardMaterial({ color: 0xb8322c, roughness: 0.9, side: THREE.DoubleSide }),
  clothB: new THREE.MeshStandardMaterial({ color: 0x2f6aa8, roughness: 0.9, side: THREE.DoubleSide }),
  clothC: new THREE.MeshStandardMaterial({ color: 0xd8a830, roughness: 0.9, side: THREE.DoubleSide }),
};

function mesh(geo, mat, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

// Prisma triangular (telhado / oitão): perfil no plano ZY, comprido no eixo X
function prism(width, height, length) {
  const s = new THREE.Shape();
  s.moveTo(-width / 2, 0);
  s.lineTo(width / 2, 0);
  s.lineTo(0, height);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: length, bevelEnabled: false });
  g.translate(0, 0, -length / 2);
  g.rotateY(Math.PI / 2); // extrusão passa a ser no eixo X
  return g;
}

// ---------------- Casa ----------------
// Frente (porta) olha para +Z local.
// Cada parte destrutível recebe userData.stage (a "vida" da casa em que ela se solta)
// e userData.frag (como se quebra em destroços: shell, roof, gable, bricks, single, children).
function buildHouse({ w, d, h, roof, plaster, twoStory }, rng) {
  const g = new THREE.Group();
  const base = 0.25;
  const parts = [];
  const tag = (m, stage, frag, extra = {}) => {
    m.userData.stage = stage + (rng() - 0.5) * 0.06;
    m.userData.frag = frag;
    Object.assign(m.userData, extra);
    parts.push(m);
    return m;
  };

  // Fundação de pedra (desce para esconder o desnível do terreno)
  mesh(new THREE.BoxGeometry(w + 0.5, 1.8, d + 0.5), M.stone, 0, base - 0.9, 0, g);

  // Paredes
  tag(mesh(new THREE.BoxGeometry(w, h, d), plaster, 0, base + h / 2, 0, g), 0.18, 'shell', { size: [w, h, d] });

  // Enxaimel: postes de canto e vigas
  const beam = 0.18;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    tag(mesh(new THREE.BoxGeometry(beam, h, beam), M.darkWood, sx * (w / 2), base + h / 2, sz * (d / 2), g), 0.28, 'bricks');
  }
  for (const sz of [-1, 1]) {
    tag(mesh(new THREE.BoxGeometry(w + 0.05, beam, beam), M.darkWood, 0, base + h - beam / 2, sz * (d / 2 + 0.01), g), 0.45, 'bricks');
    if (twoStory) tag(mesh(new THREE.BoxGeometry(w + 0.05, beam, beam), M.darkWood, 0, base + h * 0.5, sz * (d / 2 + 0.01), g), 0.45, 'bricks');
  }
  // Diagonais decorativas na frente
  if (twoStory) {
    for (const sx of [-1, 1]) {
      const len = Math.hypot(w * 0.22, h * 0.5);
      const b = mesh(new THREE.BoxGeometry(beam * 0.8, len, beam * 0.8), M.darkWood, sx * w * 0.36, base + h * 0.75, d / 2 + 0.02, g);
      b.rotation.z = sx * Math.atan2(w * 0.22, h * 0.5);
      tag(b, 0.5, 'single');
    }
  }

  // Telhado
  const rh = Math.min(w, d) * 0.55 + 0.4;
  const roofMesh = mesh(prism(d + 1.0, rh + 0.25, w + 0.9), roof, 0, base + h - 0.05, 0, g);
  tag(roofMesh, 0.62, 'roof', { prism: [d + 1.0, rh + 0.25, w + 0.9] });
  // Oitões (triângulos de parede sob o telhado)
  tag(mesh(prism(d, rh - 0.1, w), plaster, 0, base + h, 0, g), 0.38, 'gable', { prism: [d, rh - 0.1, w] });

  // Chaminé
  const cx = (rng() < 0.5 ? -1 : 1) * w * 0.28;
  tag(mesh(new THREE.BoxGeometry(0.6, rh + 1.2, 0.6), M.stone, cx, base + h + (rh + 1.2) / 2 - 0.2, -d * 0.18, g), 0.9, 'bricks');

  // Porta + degrau
  tag(mesh(new THREE.BoxGeometry(1.0, 1.9, 0.12), M.plank, 0, base + 0.95, d / 2 + 0.06, g), 0.75, 'single');
  tag(mesh(new THREE.BoxGeometry(1.25, 0.12, 0.12), M.darkWood, 0, base + 1.95, d / 2 + 0.07, g), 0.75, 'single');
  tag(mesh(new THREE.SphereGeometry(0.05, 6, 6), M.iron, 0.35, base + 0.95, d / 2 + 0.14, g), 0.75, 'single');
  mesh(new THREE.BoxGeometry(1.4, 0.2, 0.7), M.stone, 0, base - 0.05, d / 2 + 0.4, g);

  // Janelas com moldura
  const win = (x, y, z, ry) => {
    const wg = new THREE.Group();
    mesh(new THREE.BoxGeometry(0.8, 0.8, 0.06), M.window, 0, 0, 0, wg);
    mesh(new THREE.BoxGeometry(0.96, 0.1, 0.1), M.darkWood, 0, -0.45, 0.02, wg);
    mesh(new THREE.BoxGeometry(0.96, 0.1, 0.1), M.darkWood, 0, 0.45, 0.02, wg);
    mesh(new THREE.BoxGeometry(0.06, 0.8, 0.08), M.darkWood, 0, 0, 0.03, wg);
    wg.position.set(x, y, z);
    wg.rotation.y = ry;
    g.add(wg);
    tag(wg, 0.8, 'children');
  };
  const wy = base + Math.min(1.5, h * 0.55);
  win(-w * 0.3, wy, d / 2 + 0.03, 0);
  win(w * 0.3, wy, d / 2 + 0.03, 0);
  win(w / 2 + 0.03, wy, 0, Math.PI / 2);
  win(-w / 2 - 0.03, wy, 0, -Math.PI / 2);
  win(0, wy, -d / 2 - 0.03, Math.PI);
  if (twoStory) {
    win(-w * 0.3, base + h * 0.78, d / 2 + 0.03, 0);
    win(w * 0.3, base + h * 0.78, d / 2 + 0.03, 0);
  }
  g.userData.parts = parts;
  return g;
}

// ---------------- Adereços ----------------
function buildWell() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(1.2, 1.3, 1.0, 14, 1, true), M.stone, 0, 0.5, 0, g).material = M.stone;
  mesh(new THREE.TorusGeometry(1.2, 0.15, 6, 16), M.stone, 0, 1.0, 0, g).rotation.x = Math.PI / 2;
  mesh(new THREE.CircleGeometry(1.15, 16), M.water, 0, 0.6, 0, g).rotation.x = -Math.PI / 2;
  mesh(new THREE.CylinderGeometry(1.3, 1.4, 0.6, 14), M.stone, 0, -0.2, 0, g);
  for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.16, 2.2, 0.16), M.darkWood, s * 1.1, 1.6, 0, g);
  mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.3, 8), M.darkWood, 0, 2.2, 0, g).rotation.z = Math.PI / 2;
  mesh(prism(1.9, 0.9, 2.8), M.roofRed, 0, 2.7, 0, g).rotation.y = Math.PI / 2;
  mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.3, 10), M.plank, 0.3, 1.6, 0, g);
  return g;
}

function buildStall(cloth) {
  const g = new THREE.Group();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(new THREE.BoxGeometry(0.12, 2.3, 0.12), M.darkWood, sx * 1.2, 1.15, sz * 0.7, g);
  mesh(new THREE.BoxGeometry(2.4, 0.12, 1.3), M.plank, 0, 0.9, 0, g);
  mesh(new THREE.BoxGeometry(2.3, 0.8, 0.08), M.plank, 0, 0.45, 0.62, g);
  const roof = mesh(new THREE.PlaneGeometry(2.8, 1.9), cloth, 0, 2.4, 0.1, g);
  roof.rotation.x = -Math.PI / 2 + 0.3;
  // mercadorias
  const goods = [M.crop, M.hay, M.clothC, M.roofRed];
  for (let i = 0; i < 5; i++) mesh(new THREE.SphereGeometry(0.16, 8, 6), goods[i % goods.length], -0.9 + i * 0.45, 1.05, -0.1, g);
  return g;
}

function buildLamp() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.08, 0.11, 3.2, 8), M.darkWood, 0, 1.6, 0, g);
  mesh(new THREE.BoxGeometry(0.7, 0.08, 0.08), M.darkWood, 0.3, 3.1, 0, g);
  mesh(new THREE.BoxGeometry(0.26, 0.34, 0.26), M.lantern, 0.6, 2.85, 0, g);
  mesh(new THREE.ConeGeometry(0.22, 0.18, 4), M.iron, 0.6, 3.1, 0, g).rotation.y = Math.PI / 4;
  return g;
}

function buildBarrel() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.95, 12), M.plank, 0, 0.47, 0, g);
  for (const y of [0.15, 0.8]) mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 12), M.iron, 0, y, 0, g);
  return g;
}

function buildCrate(s = 0.8) {
  const g = new THREE.Group();
  mesh(new THREE.BoxGeometry(s, s, s), M.plank, 0, s / 2, 0, g);
  mesh(new THREE.BoxGeometry(s + 0.02, 0.08, s + 0.02), M.darkWood, 0, s - 0.04, 0, g);
  return g;
}

function buildHaystack() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(1.0, 1.2, 1.2, 10), M.hay, 0, 0.6, 0, g);
  mesh(new THREE.ConeGeometry(1.05, 1.0, 10), M.hay, 0, 1.7, 0, g);
  return g;
}

function buildGarden(w, d, rng) {
  const g = new THREE.Group();
  mesh(new THREE.BoxGeometry(w, 0.25, d), M.soil, 0, 0.05, 0, g);
  for (let x = -w / 2 + 0.5; x < w / 2; x += 0.8) {
    for (let z = -d / 2 + 0.5; z < d / 2; z += 0.7) {
      const c = mesh(new THREE.IcosahedronGeometry(0.22 + rng() * 0.1, 0), M.crop, x, 0.35, z, g);
      c.scale.y = 1.3;
    }
  }
  return g;
}

// Faixa de caminho de terra que acompanha o relevo
function pathStrip(ax, az, bx, bz, width) {
  const len = Math.hypot(bx - ax, bz - az);
  const segs = Math.max(2, Math.ceil(len / 1.5));
  const geo = new THREE.PlaneGeometry(width, len, 2, segs);
  geo.rotateX(-Math.PI / 2);
  const ang = Math.atan2(bx - ax, bz - az);
  geo.rotateY(ang);
  const mx = (ax + bx) / 2, mz = (az + bz) / 2;
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + mx, z = p.getZ(i) + mz;
    p.setXYZ(i, x, terrainHeight(x, z) + 0.05, z);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, M.dirt);
  m.receiveShadow = true;
  return m;
}

function discPatch(cx, cz, r) {
  const geo = new THREE.RingGeometry(0.01, r, 48, 10);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + cx, z = p.getZ(i) + cz;
    p.setXYZ(i, x, terrainHeight(x, z) + 0.06, z);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, M.dirt);
  m.receiveShadow = true;
  return m;
}

// ---------------- Montagem ----------------
export function createVillage() {
  const C = VILLAGE;
  const rng = makeRng(424242);
  const group = new THREE.Group();
  const colliders = [];
  const clearCircles = []; // {x, z, r}
  const clearSegs = [];    // {ax, az, bx, bz}
  const at = (x, z) => terrainHeight(x, z);
  // Navegação para NPCs: tudo no vilarejo é radial (caminhos das portas até a praça)
  const nav = { cx: 0, cz: 0, plaza: 9, ring: 4.3, doors: [], stalls: [], entry: -Math.PI / 2 };

  const place = (obj, x, z, rot = 0, sink = 0) => {
    obj.position.set(x, at(x, z) - sink, z);
    obj.rotation.y = rot;
    group.add(obj);
    return obj;
  };
  const polar = (a, r) => [C.x + Math.cos(a) * r, C.z + Math.sin(a) * r];
  const facingCenter = (a) => Math.atan2(-Math.cos(a), -Math.sin(a)); // frente (+Z local) para o centro
  const ENTRY = -Math.PI / 2; // entrada do vilarejo voltada para o spawn (-Z)
  const angDist = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

  // Praça central com poço
  const PLAZA = 9;
  nav.cx = C.x; nav.cz = C.z; nav.plaza = PLAZA;
  group.add(discPatch(C.x, C.z, PLAZA));
  clearCircles.push({ x: C.x, z: C.z, r: PLAZA + 0.5 });
  place(buildWell(), C.x, C.z);
  colliders.push({ x: C.x, z: C.z, r: 1.45, h: 2.6 });

  // Casas: anel interno e externo
  const roofs = [M.roofRed, M.roofThatch, M.roofSlate];
  const plasters = [M.plaster, M.plaster2];
  const houses = [];
  const houseList = []; // casas destrutíveis
  const ring = (n, R, offset, skipWidth) => {
    for (let i = 0; i < n; i++) {
      const a = offset + (i / n) * Math.PI * 2;
      if (angDist(a, ENTRY) < skipWidth) continue;
      houses.push({ a, R: R + (rng() - 0.5) * 2 });
    }
  };
  // anel externo fica nos ângulos intermediários do interno: os caminhos radiais não cruzam casas
  ring(9, 20, ENTRY, 0.45);
  ring(9, 33, ENTRY + Math.PI / 9, 0.4);

  for (const hs of houses) {
    const twoStory = rng() < 0.35;
    const spec = {
      w: 5 + rng() * 2.5,
      d: 4.2 + rng() * 1.6,
      h: twoStory ? 4.6 : 2.8 + rng() * 0.6,
      roof: roofs[Math.floor(rng() * roofs.length)],
      plaster: plasters[Math.floor(rng() * plasters.length)],
      twoStory,
    };
    const [x, z] = polar(hs.a, hs.R);
    const rot = facingCenter(hs.a);
    const houseObj = place(buildHouse(spec, rng), x, z, rot);
    houseList.push({ obj: houseObj, x, z, health: 1, resistance: 0.8 + rng() * 0.5 });
    // a casa deixa de bloquear quando é destruída (house.health)
    colliders.push({ type: 'box', x, z, hx: spec.w / 2 + 0.3, hz: spec.d / 2 + 0.3, rot, h: spec.h + 2.4, house: houseList[houseList.length - 1] });
    clearCircles.push({ x, z, r: Math.max(spec.w, spec.d) * 0.62 });

    // Caminho da porta até a praça
    const [dx, dz] = polar(hs.a, hs.R - spec.d / 2 - 0.8);
    const [px, pz] = polar(hs.a, PLAZA - 0.5);
    group.add(pathStrip(dx, dz, px, pz, 1.6));
    clearSegs.push({ ax: dx, az: dz, bx: px, bz: pz, halfWidth: 0.8 });
    nav.doors.push({ a: hs.a, x: dx, z: dz, house: houseList.length - 1 });

    // Barris/caixotes ao lado de algumas casas
    if (rng() < 0.7) {
      const side = rng() < 0.5 ? -1 : 1;
      const lx = side * (spec.w / 2 + 1.0), lz = spec.d / 2 - 0.3;
      const c = Math.cos(rot), s = Math.sin(rot);
      const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
      const prop = rng() < 0.5 ? buildBarrel() : buildCrate(0.7 + rng() * 0.3);
      place(prop, wx, wz, rng() * 6);
      colliders.push({ x: wx, z: wz, r: 0.5, h: 1.0 });
      if (rng() < 0.6) {
        const wx2 = wx + (rng() - 0.5) * 0.4 + s * 0.9, wz2 = wz + c * 0.9;
        place(buildBarrel(), wx2, wz2);
        colliders.push({ x: wx2, z: wz2, r: 0.45, h: 1.0 });
      }
    }
  }

  // Estrada de entrada: do spawn até a praça
  const [ex, ez] = polar(ENTRY, PLAZA - 0.5);
  group.add(pathStrip(C.x, 6, ex, ez, 2.6));
  clearSegs.push({ ax: C.x, az: 6, bx: ex, bz: ez, halfWidth: 1.3 });

  // Barracas da feira na borda da praça
  const cloths = [M.clothA, M.clothB, M.clothC];
  [0.5, 2.6, 3.9].forEach((a, i) => {
    const aa = ENTRY + a;
    const [x, z] = polar(aa, PLAZA - 2.2);
    const rot = facingCenter(aa);
    place(buildStall(cloths[i % 3]), x, z, rot);
    nav.stalls.push({ a: aa });
    colliders.push({ type: 'box', x, z, hx: 1.35, hz: 0.8, rot, h: 2.4 });
  });

  // Lampiões em volta da praça e ao longo da estrada
  const lamps = [];
  // na praça: entre as bocas dos caminhos (que chegam a cada PI/9)
  for (let j = 0; j < 9; j += 2) lamps.push(polar(ENTRY + ((2 * j + 0.5) * Math.PI) / 9, PLAZA + 0.6));
  // ao longo da estrada, longe do portal
  const gateZ = C.z - (C.radius - 1);
  for (let zz = 12; zz < C.z - PLAZA - 4; zz += 9) {
    for (const [x, z] of [[C.x + 2.2, zz], [C.x - 2.2, zz + 4.5]]) if (Math.abs(z - gateZ) > 2.5) lamps.push([x, z]);
  }
  lamps.forEach(([x, z], i) => {
    // luz real só nos lampiões da praça (luzes pontuais custam caro)
    if (i < 5) {
      const pl = new THREE.PointLight(0xffb45a, 0, 16, 2);
      pl.position.set(x, at(x, z) + 2.9, z);
      group.add(pl);
      lampLights.push(pl);
    }
  });
  for (const [x, z] of lamps) {
    const l = place(buildLamp(), x, z);
    l.rotation.y = Math.atan2(C.x - x, C.z - z) - Math.PI / 2; // lanterna para o lado do caminho
    colliders.push({ x, z, r: 0.2, h: 3.2 });
  }

  // Montes de feno e hortas entre as casas externas
  // atrás das casas internas (lá não passa caminho)
  for (let j = 1; j < 9; j++) {
    if (rng() < 0.25) continue;
    const a = ENTRY + (2 * j * Math.PI) / 9;
    const [x, z] = polar(a, 27.5);
    if (rng() < 0.5) {
      place(buildHaystack(), x, z, rng() * 6);
      colliders.push({ x, z, r: 1.15, h: 1.5 });
    } else {
      const w = 3 + rng() * 2, d = 2.4 + rng() * 1.2;
      const rot = facingCenter(a);
      place(buildGarden(w, d, rng), x, z, rot);
      colliders.push({ type: 'box', x, z, hx: w / 2, hz: d / 2, rot, low: true, h: 0.35 });
      clearCircles.push({ x, z, r: Math.max(w, d) * 0.55 });
    }
  }

  // Cerca em volta (com aberturas) + portal na entrada
  const FR = C.radius - 1;
  const gaps = [ENTRY, 0, Math.PI / 2, Math.PI];
  const postGeo = new THREE.BoxGeometry(0.16, 1.2, 0.16);
  const railGeo = new THREE.BoxGeometry(0.08, 0.1, 1);
  const step = 2.2 / FR;
  for (let a = 0; a < Math.PI * 2; a += step) {
    if (gaps.some((g) => angDist(a, g) < (g === ENTRY ? 0.07 : 0.05))) continue;
    const [x, z] = polar(a, FR);
    const y = at(x, z);
    mesh(postGeo, M.darkWood, x, y + 0.6, z, group);
    const a2 = a + step;
    if (gaps.some((g) => angDist(a2, g) < (g === ENTRY ? 0.07 : 0.05))) continue;
    const [x2, z2] = polar(a2, FR);
    const y2 = at(x2, z2);
    const len = Math.hypot(x2 - x, z2 - z);
    for (const hy of [0.45, 0.95]) {
      const r = mesh(railGeo, M.plank, (x + x2) / 2, (y + y2) / 2 + hy, (z + z2) / 2, group);
      r.scale.z = len;
      r.rotation.y = Math.atan2(x2 - x, z2 - z);
    }
    // colisão: círculos encostados ao longo da cerca (baixa: o lobisomem passa por cima)
    for (let t = 0; t < 1; t += 0.34) colliders.push({ x: x + (x2 - x) * t, z: z + (z2 - z) * t, r: 0.25, low: true, h: 1.05 });
  }
  // Portal
  {
    const [gx, gz] = polar(ENTRY, FR);
    const gate = new THREE.Group();
    for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.4, 4, 0.4), M.darkWood, s * 2.3, 2, 0, gate);
    mesh(new THREE.BoxGeometry(5.6, 0.4, 0.5), M.darkWood, 0, 4.0, 0, gate);
    mesh(prism(1.2, 0.6, 6.2), M.roofRed, 0, 4.2, 0, gate);
    mesh(new THREE.BoxGeometry(2.2, 0.7, 0.1), M.plank, 0, 3.3, 0.3, gate);
    place(gate, gx, gz, 0);
    for (const s of [-1, 1]) colliders.push({ x: gx + s * 2.3, z: gz, r: 0.35, h: 4.4 });
  }

  return { group, colliders, clearCircles, clearSegs, center: C, houses: houseList, nav };
}
