import * as THREE from 'three';
import { terrainHeight, WORLD_HALF, WORLD_ZMAX } from './terrain.js';
import { VILLAGE } from './village.js';
import { flyMove } from './combat/fly.js';

// ---------------------------------------------------------------------------
// Cercados com animais, encostados nas aberturas da cerca do vilarejo:
//   leste = vacas, nordeste = bois (fora da estrada da cidade), oeste = ovelhas.
// Os animais pastam (cabeça baixa), andam devagar pelo cercado e se assustam
// (correm) com o lobisomem por perto ou com vento muito forte.
// ---------------------------------------------------------------------------

const C = VILLAGE;
export const PENS = [
  { kind: 'cow', x: C.x + 58, z: C.z, hx: 7, hz: 10, count: 5 },
  { kind: 'ox', x: C.x + 30, z: C.z + 60, hx: 10, hz: 7, count: 3 },
  { kind: 'sheep', x: C.x - 58, z: C.z, hx: 7, hz: 10, count: 8 },
];
// nome de cada tipo de animal (vida, quests: id 'animal:<tipo>')
export const ANIMAL_NAMES = { cow: 'Vaca', ox: 'Boi', sheep: 'Ovelha' };

const mat = (c, r = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
const M = {
  wood: mat(0x6b4a2b), darkWood: mat(0x4a3220),
  white: mat(0xf2efe8), black: mat(0x1d1b19), brown: mat(0x7a4a2a), darkBrown: mat(0x3f2a1c),
  pink: mat(0xe8a5a0), horn: mat(0xe6dcc0, 0.6), hoof: mat(0x2a2420),
  wool: mat(0xeeeae0, 1), woolGray: mat(0xb9b4aa, 1), face: mat(0x2a2522),
  hay: mat(0xd9b65a, 1), water: mat(0x3a6f8a, 0.2),
};

function part(geo, material, parent, x, y, z) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// Pernas com pivô no quadril (para animar o passo)
function legs(root, material, hoof, w, l, y, len, thick) {
  const out = [];
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const g = new THREE.Group();
    g.position.set(sx * w, y, sz * l);
    root.add(g);
    part(new THREE.BoxGeometry(thick, len, thick), material, g, 0, -len / 2, 0);
    part(new THREE.BoxGeometry(thick * 1.1, 0.08, thick * 1.1), hoof, g, 0, -len + 0.04, 0);
    out.push(g);
  }
  return out;
}

function buildCow(rng) {
  const root = new THREE.Group();
  const brownCow = rng() < 0.4;
  const base = brownCow ? M.brown : M.white;
  part(new THREE.BoxGeometry(0.85, 0.8, 1.7), base, root, 0, 1.05, 0);
  if (!brownCow) {
    // manchas pretas
    for (let i = 0; i < 4; i++) {
      const s = 0.25 + rng() * 0.3;
      const side = rng() < 0.5 ? -1 : 1;
      part(new THREE.BoxGeometry(0.02, s, s * 1.3), M.black, root, side * 0.43, 0.9 + rng() * 0.3, (rng() - 0.5) * 1.2);
    }
    part(new THREE.BoxGeometry(0.6, 0.02, 0.5), M.black, root, 0, 1.46, (rng() - 0.5) * 0.8);
  }
  part(new THREE.BoxGeometry(0.3, 0.16, 0.3), M.pink, root, 0, 0.6, -0.45); // úbere
  const legsArr = legs(root, base, M.hoof, 0.3, 0.6, 0.7, 0.68, 0.16);
  const head = new THREE.Group(); head.position.set(0, 1.3, 0.85); root.add(head);
  part(new THREE.BoxGeometry(0.42, 0.42, 0.55), base, head, 0, 0, 0.25);
  part(new THREE.BoxGeometry(0.36, 0.26, 0.16), M.pink, head, 0, -0.1, 0.58);
  for (const s of [-1, 1]) {
    part(new THREE.ConeGeometry(0.04, 0.18, 6), M.horn, head, s * 0.17, 0.27, 0.15).rotation.z = -s * 0.5;
    part(new THREE.BoxGeometry(0.16, 0.06, 0.1), base, head, s * 0.28, 0.1, 0.12); // orelhas
    part(new THREE.SphereGeometry(0.035, 6, 6), M.black, head, s * 0.15, 0.07, 0.5);
  }
  const tail = new THREE.Group(); tail.position.set(0, 1.35, -0.85); root.add(tail);
  part(new THREE.BoxGeometry(0.05, 0.6, 0.05), base, tail, 0, -0.3, 0);
  return { root, legs: legsArr, head, tail, size: 1, radius: 0.75, headDown: 0.75 };
}

function buildOx(rng) {
  const root = new THREE.Group();
  const coat = rng() < 0.5 ? M.darkBrown : M.brown;
  part(new THREE.BoxGeometry(1.0, 0.95, 1.9), coat, root, 0, 1.2, 0);
  part(new THREE.BoxGeometry(0.8, 0.35, 0.6), coat, root, 0, 1.75, 0.5); // corcova
  const legsArr = legs(root, coat, M.hoof, 0.36, 0.7, 0.78, 0.76, 0.2);
  const head = new THREE.Group(); head.position.set(0, 1.45, 0.95); root.add(head);
  part(new THREE.BoxGeometry(0.5, 0.48, 0.6), coat, head, 0, 0, 0.28);
  part(new THREE.BoxGeometry(0.42, 0.3, 0.18), M.face, head, 0, -0.1, 0.63);
  for (const s of [-1, 1]) {
    const horn = part(new THREE.ConeGeometry(0.06, 0.55, 8), M.horn, head, s * 0.42, 0.22, 0.18);
    horn.rotation.z = -s * 1.15;
    part(new THREE.SphereGeometry(0.04, 6, 6), M.black, head, s * 0.18, 0.08, 0.56);
  }
  const tail = new THREE.Group(); tail.position.set(0, 1.5, -0.95); root.add(tail);
  part(new THREE.BoxGeometry(0.06, 0.7, 0.06), coat, tail, 0, -0.35, 0);
  return { root, legs: legsArr, head, tail, size: 1.15, radius: 0.9, headDown: 0.7 };
}

function buildSheep(rng) {
  const root = new THREE.Group();
  const wool = rng() < 0.2 ? M.woolGray : M.wool;
  // lã: bolinhas agrupadas
  const puff = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 9; i++) {
    const r = 0.26 + rng() * 0.1;
    const m = part(puff, wool, root, (rng() - 0.5) * 0.35, 0.72 + rng() * 0.18, (rng() - 0.5) * 0.7);
    m.scale.setScalar(r);
  }
  const legsArr = legs(root, M.face, M.face, 0.17, 0.28, 0.5, 0.5, 0.08);
  const head = new THREE.Group(); head.position.set(0, 0.85, 0.45); root.add(head);
  part(new THREE.BoxGeometry(0.22, 0.24, 0.34), M.face, head, 0, -0.02, 0.15);
  part(new THREE.IcosahedronGeometry(0.15, 1), wool, head, 0, 0.12, 0.02);
  for (const s of [-1, 1]) part(new THREE.BoxGeometry(0.16, 0.05, 0.08), M.face, head, s * 0.16, 0.04, 0.05).rotation.z = s * 0.4;
  const tail = new THREE.Group(); tail.position.set(0, 0.8, -0.45); root.add(tail);
  part(new THREE.IcosahedronGeometry(0.09, 0), wool, tail, 0, -0.04, 0);
  return { root, legs: legsArr, head, tail, size: 0.7, radius: 0.45, headDown: 0.9 };
}

// junta as peças que se mexem juntas (corpo, cada perna, cabeça, rabo) numa malha só, com a cor em cada vértice:
// o bicho fica igual e passa de ~24 para 7 chamadas de desenho (e o mesmo tanto a menos na sombra)
const COAT = new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true });
function fuse(body) {
  for (const g of [body.root, body.head, body.tail, ...body.legs]) {
    const parts = g.children.filter((o) => o.isMesh), pos = [], nor = [], col = [];
    const n3 = new THREE.Matrix3(), v = new THREE.Vector3();
    for (const o of parts) {
      o.updateMatrix(); n3.getNormalMatrix(o.matrix);
      const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, p = geo.attributes.position, n = geo.attributes.normal, c = o.material.color;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.matrix); pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(n, i).applyMatrix3(n3).normalize(); nor.push(v.x, v.y, v.z);
        col.push(c.r, c.g, c.b);
      }
      g.remove(o);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    part(geo, COAT, g, 0, 0, 0);
  }
  return body;
}

const BUILDERS = { cow: buildCow, ox: buildOx, sheep: buildSheep };
const SPEED = { cow: 0.9, ox: 0.75, sheep: 1.1 };

function buildPen(pen, group, colliders) {
  const at = (x, z) => terrainHeight(x, z);
  const postGeo = new THREE.BoxGeometry(0.16, 1.3, 0.16);
  const railGeo = new THREE.BoxGeometry(0.07, 0.1, 1);
  const corners = [[-pen.hx, -pen.hz], [pen.hx, -pen.hz], [pen.hx, pen.hz], [-pen.hx, pen.hz]];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(len / 2.2);
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n;
      const x0 = pen.x + ax + (bx - ax) * t0, z0 = pen.z + az + (bz - az) * t0;
      const x1 = pen.x + ax + (bx - ax) * t1, z1 = pen.z + az + (bz - az) * t1;
      part(postGeo, M.darkWood, group, x0, at(x0, z0) + 0.65, z0);
      for (const hy of [0.45, 1.0]) {
        const r = part(railGeo, M.wood, group, (x0 + x1) / 2, (at(x0, z0) + at(x1, z1)) / 2 + hy, (z0 + z1) / 2);
        r.scale.z = Math.hypot(x1 - x0, z1 - z0);
        r.rotation.y = Math.atan2(x1 - x0, z1 - z0);
      }
      for (let t = 0; t < 1; t += 0.25) colliders.push({ x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, r: 0.25, low: true, h: 1.1 });
    }
  }
  // cocho de água e monte de feno
  const tx = pen.x + (pen.hx - 1.4) * Math.sign(pen.x - C.x || 1), tz = pen.z + (pen.hz - 1.2) * (pen.z > C.z ? 1 : -1);
  const trough = new THREE.Group();
  part(new THREE.BoxGeometry(2.2, 0.5, 0.7), M.darkWood, trough, 0, 0.25, 0);
  part(new THREE.BoxGeometry(2.0, 0.05, 0.5), M.water, trough, 0, 0.47, 0);
  trough.position.set(tx, at(tx, tz), tz);
  group.add(trough);
  colliders.push({ type: 'box', x: tx, z: tz, hx: 1.2, hz: 0.45, rot: 0, h: 0.5 });
  const hx = pen.x - (pen.hx - 1.8) * Math.sign(pen.x - C.x || 1), hz = pen.z - (pen.hz - 1.8) * (pen.z > C.z ? 1 : -1);
  const hay = part(new THREE.CylinderGeometry(0.9, 1.1, 1.0, 10), M.hay, group, hx, at(hx, hz) + 0.5, hz);
  hay.rotation.y = 0.4;
  colliders.push({ x: hx, z: hz, r: 1.1, h: 1.0 });
  return [{ x: tx, z: tz, r: 1.3 }, { x: hx, z: hz, r: 1.2 }];
}

export function createAnimals({ scene, colliders }) {
  const settings = { visible: true, speed: 1, panic: true, panicDistance: 28, windPanic: 1.8 };
  const group = new THREE.Group();
  scene.add(group);
  let seed = 9876;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const animals = [];

  for (const pen of PENS) {
    const blocks = buildPen(pen, group, colliders);
    for (let i = 0; i < pen.count; i++) {
      const body = fuse(BUILDERS[pen.kind](rng));
      const pos = new THREE.Vector3(pen.x + (rng() - 0.5) * pen.hx * 1.4, 0, pen.z + (rng() - 0.5) * pen.hz * 1.4);
      body.root.rotation.y = rng() * Math.PI * 2;
      group.add(body.root);
      const collider = { x: pos.x, z: pos.z, r: body.radius * 0.8, h: 1.3 * body.size, dyn: true };
      colliders.push(collider);
      animals.push({
        kind: pen.kind, pen, body, pos, collider, blocks,
        facing: body.root.rotation.y, vel: new THREE.Vector3(), target: null,
        state: 'graze', timer: rng() * 6, phase: rng() * 10, headT: 1, rng, hopY: 0, hopV: 0,
      });
    }
  }

  const tmp = new THREE.Vector3();
  function pickTarget(a, far) {
    const p = a.pen, m = 1.2;
    const t = new THREE.Vector3(p.x + (a.rng() * 2 - 1) * (p.hx - m), 0, p.z + (a.rng() * 2 - 1) * (p.hz - m));
    if (!far && t.distanceTo(a.pos) > 6) t.lerp(a.pos, 0.5);
    return t;
  }

  // ---------- vida ----------
  const HP_SCALE = { cow: 1.6, ox: 2.2, sheep: 0.7 };
  const NAMES = ANIMAL_NAMES;
  function attachHealth(health) {
    for (const a of animals) {
      a.life = health.register({
        kind: 'animal', typeId: 'animal:' + a.kind, name: NAMES[a.kind] || a.kind, hpScale: HP_SCALE[a.kind] || 1,
        maxHp: health.baseHp('animal', HP_SCALE[a.kind] || 1), pos: a.pos, height: 1.4 * a.body.size, radius: a.body.radius,
        getRoot: () => a.body.root, active: () => settings.visible,
        // arremessado por um lutador: voa em arco até cair
        fling(vx, vy, vz) { a.fly = { vx, vy, vz }; a.state = 'run'; a.panic = true; a.timer = 2 + a.rng() * 2; },
        knock(vx, vy, vz) {
          a.vel.x += vx * 0.6; a.vel.z += vz * 0.6;
          a.hopV = Math.min(14, vy * 0.6);
          a.state = 'run'; a.target = pickTarget(a, true); a.timer = 2 + a.rng() * 2;
        },
        onDeath() { a.dead = true; a.collider.x = 1e6; a.hopY = 0; a.body.root.position.y = a.pos.y; },
        onRevive() {
          a.dead = false;
          const t = pickTarget(a, true);
          a.pos.set(t.x, terrainHeight(t.x, t.z), t.z);
          a.vel.set(0, 0, 0); a.hopV = 0; a.hopY = 0;
          a.state = 'graze'; a.timer = 2;
          a.body.root.position.copy(a.pos);
          a.body.root.rotation.set(0, a.facing, 0);
        },
      });
    }
  }

  function update(dt, { werewolfPos, windStrength = 0, time = 0 }) {
    group.visible = settings.visible;
    if (!settings.visible) return;
    for (const a of animals) {
      if (a.dead) { a.skin?.update(dt, 'death'); continue; }
      // preso (combat/hold.js): quem prende move a.pos; a altura vira "pulo" (vai pela rede assim)
      if (a.life?.held) {
        const g = terrainHeight(a.pos.x, a.pos.z);
        a.hopY = Math.max(0, a.pos.y - g); a.hopV = 0;
        a.pos.y = g;
        a.vel.set(0, 0, 0);
        a.collider.x = 1e6;
        a.state = 'run'; a.panic = true;
        render(a, dt, time);
        continue;
      }
      if (a.fly) {
        const f = a.fly;
        f.vy -= 20 * dt;
        // voo com colisão de verdade (combat/fly.js): bate nas paredes, impacto ao bater forte, atravessa prédios
        const fb = (a._fly ??= { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 } });
        fb.pos.x = a.pos.x; fb.pos.y = terrainHeight(a.pos.x, a.pos.z) + a.hopY; fb.pos.z = a.pos.z;
        fb.vel.x = f.vx; fb.vel.y = f.vy; fb.vel.z = f.vz;
        const fr = flyMove(fb, dt, colliders, { radius: a.body.radius * 0.8, crash: a.life?.crash, ignore: (c) => c === a.collider || c.dyn || c.npc || c.body, mid: 0.6 * a.body.size });
        f.vx = fb.vel.x; f.vy = fb.vel.y; f.vz = fb.vel.z;
        a.pos.x = THREE.MathUtils.clamp(fb.pos.x, -WORLD_HALF, WORLD_HALF); a.pos.z = THREE.MathUtils.clamp(fb.pos.z, -WORLD_HALF, WORLD_ZMAX);
        a.pos.y = terrainHeight(a.pos.x, a.pos.z);
        a.hopY = Math.max(0, fb.pos.y - a.pos.y);
        if (Math.hypot(f.vx, f.vz) > 0.1) a.facing = Math.atan2(f.vx, f.vz);
        if (fr.landed || (a.hopY <= 0 && f.vy < 0)) { a.hopY = 0; a.hopV = 0; a.fly = null; a.vel.set(0, 0, 0); a.collider.x = a.pos.x; a.collider.z = a.pos.z; }
        a.collider.x = 1e6;
        render(a, dt, time);
        continue;
      }
      const wolfD = werewolfPos ? Math.hypot(werewolfPos.x - a.pos.x, werewolfPos.z - a.pos.z) : 1e9;
      const panic = settings.panic && (wolfD < settings.panicDistance || windStrength > settings.windPanic);

      a.timer -= dt;
      if (panic && (a.state !== 'run' || a.timer <= 0)) {
        a.state = 'run'; a.target = pickTarget(a, true); a.timer = 1 + a.rng() * 1.5;
      } else if (!panic && a.state === 'run') {
        a.state = 'idle'; a.timer = 1 + a.rng() * 2;
      } else if (a.timer <= 0) {
        const r = a.rng();
        if (r < 0.45) { a.state = 'graze'; a.timer = 4 + a.rng() * 8; }
        else if (r < 0.8) { a.state = 'walk'; a.target = pickTarget(a, false); a.timer = 12; }
        else { a.state = 'idle'; a.timer = 2 + a.rng() * 4; }
      }

      let moving = false;
      if ((a.state === 'walk' || a.state === 'run') && a.target) {
        tmp.set(a.target.x - a.pos.x, 0, a.target.z - a.pos.z);
        const d = tmp.length();
        if (d < 0.4) {
          if (a.state === 'walk') { a.state = 'graze'; a.timer = 3 + a.rng() * 6; } else a.target = pickTarget(a, true);
        } else {
          const sp = SPEED[a.kind] * settings.speed * (a.state === 'run' ? 3.2 : 1);
          tmp.multiplyScalar(sp / d);
          moving = true;
        }
      }
      const k = 1 - Math.exp(-4 * dt);
      if (moving) a.vel.lerp(tmp, k); else a.vel.multiplyScalar(1 - k);

      // separação entre os animais e dos obstáculos do cercado
      for (const o of animals) {
        if (o === a || o.pen !== a.pen) continue;
        const dx = a.pos.x - o.pos.x, dz = a.pos.z - o.pos.z, d = Math.hypot(dx, dz);
        const min = a.body.radius + o.body.radius;
        if (d > 1e-3 && d < min) { a.pos.x += (dx / d) * (min - d) * 0.5; a.pos.z += (dz / d) * (min - d) * 0.5; }
      }
      for (const b of a.blocks) {
        const dx = a.pos.x - b.x, dz = a.pos.z - b.z, d = Math.hypot(dx, dz), min = b.r + a.body.radius;
        if (d > 1e-3 && d < min) { a.pos.x += (dx / d) * (min - d); a.pos.z += (dz / d) * (min - d); }
      }
      a.pos.addScaledVector(a.vel, dt);
      // não sai do cercado (jogado para fora: volta aos poucos, depois de cair)
      const p = a.pen, m = a.body.radius + 0.3;
      const cx = THREE.MathUtils.clamp(a.pos.x, p.x - p.hx + m, p.x + p.hx - m);
      const cz = THREE.MathUtils.clamp(a.pos.z, p.z - p.hz + m, p.z + p.hz - m);
      const out = Math.hypot(cx - a.pos.x, cz - a.pos.z);
      if (out < 0.3) { a.pos.x = cx; a.pos.z = cz; }
      else if (a.hopY <= 0) { const kb = Math.min(1, (SPEED[a.kind] * settings.speed * 2.5 * dt) / out); a.pos.x += (cx - a.pos.x) * kb; a.pos.z += (cz - a.pos.z) * kb; }
      a.pos.y = terrainHeight(a.pos.x, a.pos.z);
      a.collider.x = a.pos.x; a.collider.z = a.pos.z;

      const hs = Math.hypot(a.vel.x, a.vel.z);
      if (hs > 0.15) {
        let diff = Math.atan2(a.vel.x, a.vel.z) - a.facing;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        a.facing += diff * (1 - Math.exp(-3 * dt));
      }
      // pulo de susto/explosão
      a.hopV -= 20 * dt;
      a.hopY = Math.max(0, a.hopY + a.hopV * dt);
      if (a.hopY <= 0) a.hopV = Math.max(0, a.hopV);
      a.panic = panic;
      render(a, dt, time);
    }
  }

  // desenho de um animal a partir do estado (pos, facing, vel, state, hopY): passo, cabeça, rabo
  function render(a, dt, time) {
    {
      const hs = Math.hypot(a.vel.x, a.vel.z), panic = a.panic;
      const b = a.body;
      b.root.position.copy(a.pos);
      b.root.rotation.y = a.facing;

      // animação: passo, cabeça pastando, rabo abanando
      a.phase += dt * (2 + hs * 3.2);
      const sw = Math.sin(a.phase) * Math.min(hs / 1.2, 1) * 0.55;
      b.legs[0].rotation.x = sw; b.legs[3].rotation.x = sw;
      b.legs[1].rotation.x = -sw; b.legs[2].rotation.x = -sw;
      const headWant = a.state === 'graze' ? b.headDown : a.state === 'run' ? -0.15 : Math.sin(time * 0.4 + a.phase) * 0.15;
      b.head.rotation.x += (headWant - b.head.rotation.x) * (1 - Math.exp(-3 * dt));
      if (a.state === 'graze') b.head.rotation.y = Math.sin(time * 1.3 + a.phase) * 0.12;
      b.tail.rotation.z = Math.sin(time * (panic ? 9 : 2.5) + a.phase) * 0.35;
      b.root.position.y += Math.abs(Math.cos(a.phase)) * 0.04 * Math.min(hs / 2, 1);
      b.root.position.y += a.hopY;
      b.root.rotation.z = a.hopY > 0 ? Math.sin(a.phase * 3) * 0.3 : 0;
      // modelo importado (editor → Criaturas do jogo): a.skin é ligado pelo navegador (main.js)
      if (a.skin) {
        const slot = a.hopY > 0.2 || a.life?.held ? 'air' : a.state === 'graze' ? 'graze' : hs > 0.2 ? (a.state === 'run' ? 'run' : 'walk') : 'idle';
        a.skin.update(dt, slot, { speed: slot === 'walk' || slot === 'run' ? Math.max(0.6, Math.min(1.8, hs / (SPEED[a.kind] * (slot === 'run' ? 3.2 : 1)))) : 1 });
      }
    }
  }

  // Explosões/poderes: empurra, faz pular e assusta os animais no raio
  function blast(center, radius, force, { dir = null, coneCos = -2, minR = 0, sphere = false, vTol = Infinity } = {}) {
    const hits = [];
    for (const a of animals) {
      const dx = a.pos.x - center.x, dz = a.pos.z - center.z, dy = a.pos.y + 0.7 - (center.y ?? a.pos.y + 0.7);
      if (Math.abs(dy) > vTol) continue;
      const d = sphere ? Math.hypot(dx, dy, dz) : Math.hypot(dx, dz);
      if (d > radius || d < minR) continue;
      const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0;
      if (dir && coneCos > -1.5 && d > 1 && nx * dir.x + nz * dir.z < coneCos) continue;
      const f = 1 - (d / radius) * 0.6;
      a.vel.x += nx * force * f * 0.6; a.vel.z += nz * force * f * 0.6;
      a.hopV = 3 + force * 0.25 * f;
      a.state = 'run'; a.target = pickTarget(a, true); a.timer = 2 + a.rng() * 2;
      hits.push(a.pos);
    }
    return hits;
  }

  // ---------- rede (multiplayer: o servidor simula, o navegador só desenha) ----------
  const STATES = ['graze', 'idle', 'walk', 'run'];
  const q = (v) => Math.round(v * 100) / 100;
  // por animal: x z virada vx vz pulo estado(+8 = pânico)
  function netState() {
    const out = [];
    for (const a of animals) out.push(q(a.pos.x), q(a.pos.z), q(a.facing), q(a.vel.x), q(a.vel.z), q(a.hopY), STATES.indexOf(a.state) + (a.panic ? 8 : 0));
    return out;
  }
  const N = 7;
  function applyNet(A, B, k, dt, time) {
    group.visible = settings.visible;
    if (!B || B.length !== animals.length * N) return;
    if (!A || A.length !== B.length) { A = B; k = 1; }
    animals.forEach((a, i) => {
      const o = i * N, L = (j) => A[o + j] + (B[o + j] - A[o + j]) * k;
      a.pos.set(L(0), 0, L(1));
      a.pos.y = terrainHeight(a.pos.x, a.pos.z);
      a.facing = A[o + 2] + Math.atan2(Math.sin(B[o + 2] - A[o + 2]), Math.cos(B[o + 2] - A[o + 2])) * k;
      a.vel.set(B[o + 3], 0, B[o + 4]);
      a.hopY = L(5);
      a.state = STATES[B[o + 6] & 7] || 'idle'; a.panic = B[o + 6] >= 8;
      a.collider.x = a.dead ? 1e6 : a.pos.x; a.collider.z = a.pos.z;
      if (!a.dead) render(a, dt, time); else a.skin?.update(dt, 'death');
    });
  }
  return { settings, animals, update, blast, attachHealth, netState, applyNet, group };
}

// Modelo solto de um animal (cutscenes): { root, legs, head, tail, size }
export function buildAnimal(kind, seed = 1) {
  let s = seed >>> 0 || 1;
  const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  return (BUILDERS[kind] || buildCow)(rng);
}
