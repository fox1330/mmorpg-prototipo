import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { cellCenterWorld } from './carve.js';
import { vortexField } from '../vortexfield.js';

// ---------------------------------------------------------------------------
// Desenho da destruição do mapa (src/map/carve.js) no navegador.
//   voxelGeometry(estado)  malha do objeto quebrado: só as faces que dão para o ar, mescladas
//                          em retângulos grandes (parede inteira = 2 triângulos). Atributo aCut = 1
//                          nas faces de dentro da cratera (o material pinta de concreto, sem janelas);
//                          aCut = 2 no interior do prédio oco (reboco nas paredes, piso, teto claro).
//   createDebris(scene)    pedaços voando: UMA malha instanciada para todos (cor por pedaço),
//                          gravidade, quique no chão, giro e somem encolhendo.
// ---------------------------------------------------------------------------

export function voxelGeometry(st) {
  const { nx, ny, nz, cells, orig, o } = st, hollow = !!st.hollow;
  const n = [nx, ny, nz], s = [st.sx, st.sy, st.sz], off = [-o.w / 2, 0, -o.d / 2];
  const at = (a, x, y, z) => a[x + nx * (z + nz * y)];
  const pos = [], nor = [], cut = [], idx = [];
  const p = [0, 0, 0];
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, v = (d + 2) % 3, nu = n[u], nv = n[v];
    const mask = new Int8Array(nu * nv);
    for (let k = 0; k <= n[d]; k++) {
      // máscara do plano k: face para +d (sinal +) ou -d (sinal -); 1 = fora, 2 = cratera, 3 = interior (prédio oco)
      const inA = k > 0, inB = k < n[d];
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        p[u] = i; p[v] = j;
        p[d] = k - 1; const a = inA ? at(cells, p[0], p[1], p[2]) : 0, ao = inA ? at(orig, p[0], p[1], p[2]) : 0;
        p[d] = k; const b = inB ? at(cells, p[0], p[1], p[2]) : 0, bo = inB ? at(orig, p[0], p[1], p[2]) : 0;
        mask[i + j * nu] = a && !b ? (bo ? 2 : hollow && inB ? 3 : 1) : b && !a ? (ao ? -2 : hollow && inA ? -3 : -1) : 0;
      }
      // retângulos gulosos
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu;) {
        const c = mask[i + j * nu];
        if (!c) { i++; continue; }
        let w = 1; while (i + w < nu && mask[i + w + j * nu] === c) w++;
        let h = 1;
        grow: while (j + h < nv) { for (let q = 0; q < w; q++) if (mask[i + q + (j + h) * nu] !== c) break grow; h++; }
        for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) mask[i + q + (j + y) * nu] = 0;
        // 4 cantos
        const base = pos.length / 3, A = [0, 0, 0], du = [0, 0, 0], dv = [0, 0, 0];
        A[d] = off[d] + k * s[d]; A[u] = off[u] + i * s[u]; A[v] = off[v] + j * s[v];
        du[u] = w * s[u]; dv[v] = h * s[v];
        pos.push(A[0], A[1], A[2], A[0] + du[0], A[1] + du[1], A[2] + du[2], A[0] + du[0] + dv[0], A[1] + du[1] + dv[1], A[2] + du[2] + dv[2], A[0] + dv[0], A[1] + dv[1], A[2] + dv[2]);
        const sg = c > 0 ? 1 : -1, N = [0, 0, 0]; N[d] = sg;
        const ac = Math.abs(c) - 1; // aCut: 0 fora, 1 cratera, 2 interior
        for (let q = 0; q < 4; q++) { nor.push(N[0], N[1], N[2]); cut.push(ac); }
        if (sg > 0) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
        i += w;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aCut', new THREE.Float32BufferAttribute(cut, 1));
  g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

// ---------- pedaços voando ----------
// modo do golpe (carve.js): 0 normal · 1 onda (poucos pedaços por cratera: são muitas) · 2 arrancado
// (tornado/buraco negro: UM pedaço do tamanho do que saiu + farelos, nascem quase parados para serem puxados)
// Redemoinhos (vortexField.list com .debris > 0) carregam os pedaços em espiral; ralos (vortexField.sinks)
// puxam tudo para o centro e engolem.
const CAP = 900;
export function createDebris(scene, settings) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), CAP);
  mesh.name = 'mapa-destrocos';
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0, new THREE.Color()); // cria a cor por pedaço
  scene?.add(mesh);
  const items = new Array(CAP).fill(null);
  let next = 0, alive = 0;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color(), _w = { x: 0, y: 0, z: 0 };

  function add(it, shade) {
    items[next] = it;
    mesh.setColorAt(next, _c.clone().multiplyScalar(shade));
    next = (next + 1) % CAP;
    mesh.count = Math.max(mesh.count, next === 0 ? CAP : next);
  }

  // pedaços de um golpe: alguns dos cubinhos apagados (cor do objeto), jogados para fora da cratera
  function burst(st, info, color) {
    if (!settings.debris) return;
    const list = info.removed.concat(info.loose);
    if (!list.length) return;
    const mode = info.mode | 0;
    const size = Math.min(st.sx, st.sy, st.sz);
    _c.set(color);
    if (mode === 2) {
      // o pedaço arrancado inteiro: caixa do tamanho dos cubinhos que saíram (limitada)
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const i of list) {
        const ix = i % st.nx, iz = Math.floor(i / st.nx) % st.nz, iy = Math.floor(i / (st.nx * st.nz));
        if (ix < x0) x0 = ix; if (ix > x1) x1 = ix; if (iy < y0) y0 = iy; if (iy > y1) y1 = iy; if (iz < z0) z0 = iz; if (iz > z1) z1 = iz;
      }
      const bw = (x1 - x0 + 1) * st.sx, bh = (y1 - y0 + 1) * st.sy, bd = (z1 - z0 + 1) * st.sz;
      // oco (parede de 1 cubinho): o volume real é bem menor que a caixa → afina o lado mais fino
      const fill = Math.min(1, list.length * st.sx * st.sy * st.sz / Math.max(0.01, bw * bh * bd));
      const k = 0.85 * Math.cbrt(Math.max(0.15, fill)), M = settings.chunkMax || 5;
      const lx = (x0 + x1 + 1) / 2, lz = (z0 + z1 + 1) / 2, o = st.o;
      const px = -o.w / 2 + lx * st.sx, pz = -o.d / 2 + lz * st.sz;
      add({ x: o.x + px * st.cos + pz * st.sin, y: st.base + (y0 + y1 + 1) / 2 * st.sy, z: o.z - px * st.sin + pz * st.cos,
        vx: (Math.random() - 0.5) * 2, vy: 1 + Math.random() * 2, vz: (Math.random() - 0.5) * 2,
        rx: 0, ry: st.rot, rz: 0, wx: (Math.random() - 0.5) * 1.5, wy: (Math.random() - 0.5) * 1.5,
        sx: Math.min(M, bw * k), sy: Math.min(M, bh * k), sz: Math.min(M, bd * k),
        age: 0, life: settings.debrisLife * 2.5, rest: false, big: true }, 0.85 + Math.random() * 0.15);
    }
    const nMax = mode === 1 ? Math.min(3, list.length) : mode === 2 ? Math.min(5, list.length)
      : Math.min(settings.debrisMax | 0, list.length + (info.loose.length ? 8 : 0));
    for (let k = 0; k < nMax; k++) {
      const i = list[Math.floor(Math.random() * list.length)];
      cellCenterWorld(st, i, _w);
      const fromLoose = info.loose.length && k % 3 === 0;
      const dx = _w.x - info.x, dy = _w.y - info.y, dz = _w.z - info.z, dl = Math.hypot(dx, dy, dz) || 1;
      const sp = mode === 2 || fromLoose ? 1 : 4 + Math.random() * 8;
      const sc = size * (0.25 + Math.random() * 0.55);
      add({
        x: _w.x + (Math.random() - 0.5) * size, y: _w.y + (Math.random() - 0.5) * size, z: _w.z + (Math.random() - 0.5) * size,
        vx: (dx / dl) * sp + (Math.random() - 0.5) * 3, vy: (dy / dl) * sp + 2 + Math.random() * 4, vz: (dz / dl) * sp + (Math.random() - 0.5) * 3,
        rx: Math.random() * 6, ry: Math.random() * 6, rz: 0, wx: (Math.random() - 0.5) * 10, wy: (Math.random() - 0.5) * 10,
        sx: sc * (0.7 + Math.random() * 0.6), sy: sc * (0.7 + Math.random() * 0.6), sz: sc * (0.7 + Math.random() * 0.6),
        age: 0, life: settings.debrisLife * (0.6 + Math.random() * 0.6), rest: false,
      }, 0.75 + Math.random() * 0.3);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  // redemoinhos e ralos: devolve quanto o pedaço está preso (0 = solto; gravidade normal)
  function pullOf(it, dt) {
    let held = 0;
    const w = it.big ? 1 + (it.sx * it.sy * it.sz) * 0.04 : 1; // grande = mais pesado (demora a pegar)
    for (const o of vortexField.list) {
      if (!(o.debris > 0)) continue;
      const dx = it.x - o.x, dz = it.z - o.z, d2 = dx * dx + dz * dz, R = o.radius;
      if (d2 > R * R) continue;
      const dy = it.y - o.y;
      if (dy < -3 || dy > o.height) continue;
      const d = Math.sqrt(d2) || 0.01, nx = dx / d, nz = dz / d, f = 1 - d / R, up = 1 - Math.max(0, dy) / o.height;
      const S = o.debris;
      // gira forte, puxa até uma parede de destroços em volta do funil e sobe; lá no alto é cuspido
      const ring = R * 0.3, toRing = d > ring ? 1 : -0.6;
      const sp = o.spin * 1.4 * (0.35 + 0.65 * f), pl = o.pull * 1.2 * toRing * (0.4 + f);
      const tx = -nz * sp - nx * pl, tz = nx * sp - nz * pl, ty = (o.lift * 1.3 + 4) * up * (0.3 + f) - (up < 0.15 ? 6 : 0);
      const k = 1 - Math.exp(-dt * 2.2 * S * (0.4 + f) / w);
      it.vx += (tx - it.vx) * k; it.vz += (tz - it.vz) * k; it.vy += (ty - it.vy) * k;
      held = Math.max(held, Math.min(1, S * (0.3 + f) * up / w));
    }
    for (const o of vortexField.sinks) {
      const dx = o.x - it.x, dy = o.y - it.y, dz = o.z - it.z, d = Math.hypot(dx, dy, dz);
      if (d > o.radius) continue;
      if (d < o.eat + Math.max(it.sx, it.sy, it.sz) * 0.3) { it.eaten = true; held = 1; continue; } // engolido
      const f = 1 - d / o.radius, n = 1 / (d || 1);
      // puxa para o centro (mais forte perto) com um pouco de giro em volta
      const sp = o.pull * (0.25 + 0.75 * f * f) + 2;
      const tx = dx * n * sp - dz * n * sp * 0.35, tz = dz * n * sp + dx * n * sp * 0.35, ty = dy * n * sp;
      const k = 1 - Math.exp(-dt * (1.4 + 3 * f) / Math.sqrt(w));
      it.vx += (tx - it.vx) * k; it.vy += (ty - it.vy) * k; it.vz += (tz - it.vz) * k;
      held = Math.max(held, Math.min(1, 0.7 + f)); // quase sem gravidade: até pedaço grande sai do chão
    }
    return held;
  }

  function update(dt) {
    if (!mesh.count) return;
    alive = 0;
    let top = 0;
    const fields = vortexField.sinks.length > 0 || vortexField.list.some((o) => o.debris > 0);
    for (let i = 0; i < mesh.count; i++) {
      const it = items[i];
      if (!it) { _m.makeScale(0, 0, 0); mesh.setMatrixAt(i, _m); continue; }
      it.age += dt;
      if (it.eaten) it.shrink = (it.shrink ?? 1) - dt * 5;
      if (it.age > it.life || it.shrink <= 0) { items[i] = null; _m.makeScale(0, 0, 0); mesh.setMatrixAt(i, _m); continue; }
      alive++; top = i + 1;
      const held = fields && !it.eaten ? pullOf(it, dt) : it.eaten ? 1 : 0;
      if (held > 0.05) { it.rest = false; if (it.age > it.life - 2) it.age = it.life - 2; it.wx += (Math.random() - 0.5) * dt * 4; }
      if (!it.rest) {
        it.vy -= 22 * dt * (1 - held);
        it.x += it.vx * dt; it.y += it.vy * dt; it.z += it.vz * dt;
        it.rx += it.wx * dt; it.ry += it.wy * dt;
        const g = terrainHeight(it.x, it.z) + it.sy * 0.5;
        if (it.y < g) {
          it.y = g;
          if (held > 0.05) it.vy = Math.max(0, it.vy);
          else if (Math.abs(it.vy) < 2.5) { it.rest = true; it.vx = it.vz = it.vy = 0; }
          else { it.vy *= -0.3; it.vx *= 0.55; it.vz *= 0.55; it.wx *= 0.5; it.wy *= 0.5; }
        }
      }
      const fade = Math.min(1, (it.life - it.age) / 1.2) * Math.max(0, it.shrink ?? 1);
      _q.setFromEuler(_e.set(it.rx, it.ry, it.rz));
      _s.set(it.sx * fade, it.sy * fade, it.sz * fade);
      mesh.setMatrixAt(i, _m.compose(_p.set(it.x, it.y, it.z), _q, _s));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.count = top; // tudo que está vivo fica abaixo de top
    if (!alive) next = 0;
  }
  function clear() { items.fill(null); mesh.count = 0; next = 0; }
  return { mesh, burst, update, clear, get alive() { return alive; } };
}
