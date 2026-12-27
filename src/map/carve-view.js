import * as THREE from 'three';
import { terrainHeight, terrainHeightFast } from '../terrain.js';
import { cellCenterWorld, suctionForce } from './carve.js';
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
        const sg = c > 0 ? 1 : -1, N = [0, 0, 0]; N[d] = sg;
        // os 4 cantos sempre na mesma ordem de desenho (0 1 2, 0 2 3): face virada para trás troca o 2º com o 4º (voxel-pool.js conta com isto)
        const E = sg > 0 ? du : dv, F = sg > 0 ? dv : du;
        pos.push(A[0], A[1], A[2], A[0] + E[0], A[1] + E[1], A[2] + E[2], A[0] + du[0] + dv[0], A[1] + du[1] + dv[1], A[2] + du[2] + dv[2], A[0] + F[0], A[1] + F[1], A[2] + F[2]);
        const ac = Math.abs(c) - 1; // aCut: 0 fora, 1 cratera, 2 interior
        for (let q = 0; q < 4; q++) { nor.push(N[0], N[1], N[2]); cut.push(ac); }
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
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
// · 3 explosão (o volume que saiu vira blocos de vários tamanhos, lançados na direção do poder) · 4 engolido pelo buraco negro
// (o que saiu some; só as ilhas soltas viram pedaços, que são puxados).
// Pedaço grande batendo forte no chão chama hooks.onLand(x, y, z, tamanho) (poeirinha; no máximo alguns por quadro).
// Ao encostar no centro de um ralo o pedaço some NA HORA.
// Redemoinhos (vortexField.list com .debris > 0) carregam os pedaços em espiral; ralos (vortexField.sinks)
// puxam tudo para o centro e engolem.
const CAP = 1600;
export function createDebris(scene, settings) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), CAP);
  mesh.name = 'mapa-destrocos';
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0, new THREE.Color()); // cria a cor por pedaço
  scene?.add(mesh);
  const items = new Array(CAP).fill(null);
  let next = 0, alive = 0, lands = 0;
  const hooks = { onLand: null };
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color(), _w = { x: 0, y: 0, z: 0 };

  const none = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < CAP; i++) mesh.setMatrixAt(i, none);
  function add(it, shade) {
    items[next] = it;
    mesh.setColorAt(next, _c.clone().multiplyScalar(shade));
    next = (next + 1) % CAP;
    mesh.count = Math.max(mesh.count, next === 0 ? CAP : next);
  }

  // pedaços de um golpe: alguns dos cubinhos apagados (cor do objeto), jogados para fora da cratera
  function burst(st, info, color) {
    if (!settings.debris) return;
    let mode = info.mode | 0;
    if (mode === 4) { if (!info.loose.length) return; info = { ...info, removed: [] }; mode = 2; } // engolido: só o que ficou solto
    const list = info.removed.concat(info.loose);
    if (!list.length) return;
    if (mode === 3) return blastBurst(st, info, list, color);
    const size = Math.min(st.sx, st.sy, st.sz);
    _c.set(color);
    if (mode === 2) {
      // o que foi arrancado se QUEBRA: blocos de até chunkMax (m) cada, um pedaço por bloco (os maiores),
      // mais farelos — nunca sai um prédio inteiro de uma vez só
      const cs = Math.min(st.sx, st.sy, st.sz), B = Math.max(1, Math.round((settings.chunkMax || 5) / cs));
      const buckets = new Map();
      for (const i of list) {
        const ix = i % st.nx, iz = Math.floor(i / st.nx) % st.nz, iy = Math.floor(i / (st.nx * st.nz));
        const key = ((ix / B) | 0) + 1024 * (((iy / B) | 0) + 1024 * ((iz / B) | 0));
        let b = buckets.get(key);
        if (!b) buckets.set(key, (b = { x0: ix, x1: ix, y0: iy, y1: iy, z0: iz, z1: iz, n: 0 }));
        if (ix < b.x0) b.x0 = ix; if (ix > b.x1) b.x1 = ix; if (iy < b.y0) b.y0 = iy; if (iy > b.y1) b.y1 = iy; if (iz < b.z0) b.z0 = iz; if (iz > b.z1) b.z1 = iz;
        b.n++;
      }
      const blocks = [...buckets.values()].sort((a, b) => b.n - a.n).slice(0, 12);
      const o = st.o, vol = st.sx * st.sy * st.sz;
      for (const b of blocks) {
        if (b.n < 2 && blocks.length > 1) continue; // cubinho solto: vira farelo
        const bw = (b.x1 - b.x0 + 1) * st.sx, bh = (b.y1 - b.y0 + 1) * st.sy, bd = (b.z1 - b.z0 + 1) * st.sz;
        // oco (parede de 1 cubinho): o volume real é bem menor que a caixa → afina
        const fill = Math.min(1, b.n * vol / Math.max(0.01, bw * bh * bd));
        const k = 0.85 * Math.cbrt(Math.max(0.15, fill));
        const lx = (b.x0 + b.x1 + 1) / 2, lz = (b.z0 + b.z1 + 1) / 2;
        const px = -o.w / 2 + lx * st.sx, pz = -o.d / 2 + lz * st.sz;
        const jx = (Math.random() - 0.5) * 3, jz = (Math.random() - 0.5) * 3; // os blocos se separam um pouco
        add({ x: o.x + px * st.cos + pz * st.sin, y: st.base + (b.y0 + b.y1 + 1) / 2 * st.sy, z: o.z - px * st.sin + pz * st.cos,
          vx: jx, vy: 1 + Math.random() * 2.5, vz: jz,
          rx: (Math.random() - 0.5) * 0.3, ry: st.rot, rz: (Math.random() - 0.5) * 0.3, wx: (Math.random() - 0.5) * 2.5, wy: (Math.random() - 0.5) * 2.5,
          sx: bw * k, sy: bh * k, sz: bd * k,
          age: 0, life: settings.debrisLife * 2.5, rest: false, big: true }, 0.8 + Math.random() * 0.2);
      }
    }
    const nMax = mode === 1 ? Math.min(3, list.length) : mode === 2 ? Math.min(list.length > 40 ? 16 : 6, list.length)
      : Math.min(settings.debrisMax | 0, list.length + (info.loose.length ? 8 : 0));
    for (let k = 0; k < nMax; k++) {
      const i = list[Math.floor(Math.random() * list.length)];
      cellCenterWorld(st, i, _w);
      const fromLoose = info.loose.length && k % 3 === 0;
      const dx = _w.x - info.x, dy = _w.y - info.y, dz = _w.z - info.z, dl = Math.hypot(dx, dy, dz) || 1;
      const sp = mode === 2 || fromLoose ? 1 : 4 + Math.random() * 8;
      const fv = mode === 0 && !fromLoose && info.vel ? Math.min(1, 40 / (Math.hypot(info.vel.x, info.vel.y, info.vel.z) || 1)) * (settings.blastFollow ?? 0.8) * (0.3 + Math.random() * 0.4) : 0; // segue o poder
      const sc = size * (0.25 + Math.random() * 0.55);
      add({
        x: _w.x + (Math.random() - 0.5) * size, y: _w.y + (Math.random() - 0.5) * size, z: _w.z + (Math.random() - 0.5) * size,
        vx: (dx / dl) * sp + (Math.random() - 0.5) * 3 + (fv ? info.vel.x * fv : 0), vy: (dy / dl) * sp + 2 + Math.random() * 4 + (fv ? info.vel.y * fv * 0.5 : 0), vz: (dz / dl) * sp + (Math.random() - 0.5) * 3 + (fv ? info.vel.z * fv : 0),
        rx: Math.random() * 6, ry: Math.random() * 6, rz: 0, wx: (Math.random() - 0.5) * 10, wy: (Math.random() - 0.5) * 10,
        sx: sc * (0.7 + Math.random() * 0.6), sy: sc * (0.7 + Math.random() * 0.6), sz: sc * (0.7 + Math.random() * 0.6),
        age: 0, life: settings.debrisLife * (0.6 + Math.random() * 0.6), rest: false,
      }, 0.75 + Math.random() * 0.3);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  // explosão: o volume que saiu do prédio vira pedaços DE VERDADE (blocos de vários tamanhos, juntando os
  // cubinhos vizinhos, quase o mesmo volume que sumiu) + farelos. Com a velocidade do poder (bola de fogo,
  // lança...) tudo segue a direção dele, como na vida real: o lado de dentro do prédio é empurrado para a
  // frente, mais forte perto do centro; o que ficou solto em cima desaba quase parado.
  // Sem velocidade: para fora da parede (do centro do objeto para a cratera).
  function blastBurst(st, info, list, color) {
    _c.set(color);
    const o = st.o, cell = Math.min(st.sx, st.sy, st.sz), cvol = st.sx * st.sy * st.sz;
    const kD = settings.blastDebris ?? 1, kS = settings.blastSpeed ?? 1, fk = settings.blastFollow ?? 0.8;
    // direção do golpe
    const v = info.vel, vl = v ? Math.hypot(v.x, v.y, v.z) : 0, follow = vl > 1 && fk > 0;
    let ux, uy = 0, uz;
    if (follow) { ux = v.x / vl; uy = v.y / vl; uz = v.z / vl; }
    else { ux = info.x - o.x; uz = info.z - o.z; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l; }
    const R = Math.max(1.5, info.r || 3);
    const many = Math.min(3, Math.sqrt(list.length) / 12);
    const spd = 11 * kS * (1 + many * 0.2);                     // empurrão da explosão
    const fwd = follow ? Math.min(vl, 70) * fk * 0.55 : 0;       // o que o projétil passa para os pedaços
    const fw = follow ? Math.min(0.85, 0.45 + fk * 0.35) : 0.55; // quanto a direção do golpe manda (resto: para fora do centro)

    // junta os cubinhos em blocos (B x B x B cubinhos) até ~maxN blocos
    const blocks = (cells, maxN) => {
      if (!cells.length) return [];
      const B = Math.max(1, Math.ceil(Math.cbrt(cells.length / maxN)));
      const m = new Map();
      for (const i of cells) {
        const ix = i % st.nx, iz = Math.floor(i / st.nx) % st.nz, iy = Math.floor(i / (st.nx * st.nz));
        const key = ((ix / B) | 0) + 4096 * (((iy / B) | 0) + 4096 * ((iz / B) | 0));
        let b = m.get(key);
        if (!b) m.set(key, (b = { x: 0, y: 0, z: 0, n: 0, B }));
        cellCenterWorld(st, i, _w); b.x += _w.x; b.y += _w.y; b.z += _w.z; b.n++;
      }
      const out = [...m.values()];
      for (const b of out) { b.x /= b.n; b.y /= b.n; b.z /= b.n; }
      return out.sort((a, b) => b.n - a.n).slice(0, maxN);
    };
    const looseSet = new Set(info.loose);
    const removed = info.loose.length ? list.filter((i) => !looseSet.has(i)) : list;
    const nChunks = Math.min(170, Math.round((40 + many * 40) * kD));
    const piece = (b, slow) => {
      // tamanho: volume dos cubinhos do bloco (parede oca = menos volume que a caixa), sem passar do bloco
      const s = Math.min(b.B * cell * 1.1, Math.cbrt(b.n * cvol) * (0.85 + Math.random() * 0.3));
      if (s < cell * 0.3) return;
      let rx = b.x - info.x, ry = b.y - info.y, rz = b.z - info.z;
      const d = Math.hypot(rx, ry, rz) || 1; rx /= d; ry /= d; rz /= d;
      const q = Math.max(0, 1 - d / (R * 1.3));                     // perto do centro = mais forte
      const ahead = Math.max(0, rx * ux + ry * uy + rz * uz);       // do lado para onde o golpe ia: empurrado junto
      const heavy = 1 / (1 + s * 0.22);                              // bloco grande é pesado: vai menos
      let dx, dy, dz, sp;
      if (slow) { // solto em cima do buraco: desaba, só um empurrãozinho
        dx = ux * 0.4 + (Math.random() - 0.5) * 0.6; dy = 0; dz = uz * 0.4 + (Math.random() - 0.5) * 0.6;
        sp = (1 + fwd * 0.12 + Math.random() * 2) * heavy;
      } else {
        dx = ux * fw + rx * (1 - fw); dy = uy * fw + ry * (1 - fw); dz = uz * fw + rz * (1 - fw);
        const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
        // espalha num cone (mais aberto longe do centro)
        const j = 0.35 + 0.4 * (1 - q);
        dx += (Math.random() - 0.5) * j; dy += (Math.random() - 0.5) * j * 0.6; dz += (Math.random() - 0.5) * j;
        sp = ((spd * (0.35 + q) + fwd * (0.4 + ahead * 0.8 + q * 0.4)) * (0.65 + Math.random() * 0.6)) * heavy;
      }
      add({ x: b.x, y: b.y, z: b.z,
        vx: dx * sp, vy: dy * sp + (slow ? 0 : 1.5 + Math.random() * 3.5 * (0.4 + q)), vz: dz * sp,
        rx: Math.random() * 6, ry: Math.random() * 6, rz: 0,
        wx: (Math.random() - 0.5) * (slow ? 2 : 10) * heavy, wy: (Math.random() - 0.5) * (slow ? 2 : 10) * heavy,
        sx: s * (0.75 + Math.random() * 0.5), sy: s * (0.6 + Math.random() * 0.5), sz: s * (0.75 + Math.random() * 0.5),
        age: 0, life: settings.debrisLife * (s > 1.2 ? 1.6 : 1) * (0.8 + Math.random() * 0.4), rest: false, big: s > 0.9 }, 0.68 + Math.random() * 0.35);
    };
    for (const b of blocks(removed, nChunks)) piece(b, false);
    for (const b of blocks(info.loose, Math.min(70, Math.round(30 * kD)))) piece(b, true);
    // farelos: pequenos e rápidos, na frente de tudo
    const nf = Math.min(Math.round((30 + many * 30) * kD), list.length + 10, 120);
    for (let k = 0; k < nf; k++) {
      cellCenterWorld(st, list[Math.floor(Math.random() * list.length)], _w);
      let rx = _w.x - info.x, ry = _w.y - info.y, rz = _w.z - info.z;
      const d = Math.hypot(rx, ry, rz) || 1; rx /= d; ry /= d; rz /= d;
      let dx = ux * fw + rx * (1 - fw) + (Math.random() - 0.5) * 0.9, dy = uy * fw + ry * (1 - fw) + (Math.random() - 0.3) * 0.6, dz = uz * fw + rz * (1 - fw) + (Math.random() - 0.5) * 0.9;
      const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      const sp = (spd * 1.1 + fwd) * (0.6 + Math.random() * 0.8);
      const sc = cell * (0.15 + Math.random() * 0.4);
      add({ x: _w.x, y: _w.y, z: _w.z, vx: dx * sp, vy: dy * sp + 2 + Math.random() * 3, vz: dz * sp,
        rx: Math.random() * 6, ry: Math.random() * 6, rz: 0, wx: (Math.random() - 0.5) * 16, wy: (Math.random() - 0.5) * 16,
        sx: sc * (0.7 + Math.random() * 0.6), sy: sc * (0.7 + Math.random() * 0.6), sz: sc * (0.7 + Math.random() * 0.6),
        age: 0, life: settings.debrisLife * (0.5 + Math.random() * 0.5), rest: false }, 0.7 + Math.random() * 0.35);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  // pedaços de chão (terra e pedra) jogados por uma explosão perto do chão; k = quantidade (x)
  const GROUND = [new THREE.Color(0.36, 0.3, 0.22), new THREE.Color(0.42, 0.4, 0.37), new THREE.Color(0.3, 0.26, 0.2)];
  function spray(center, radius, k = 1) {
    if (!settings.debris || !(k > 0)) return;
    const n = Math.min(60, Math.round((8 + radius * 2.2) * k));
    const gy = terrainHeight(center.x, center.z);
    const spd = (8 + Math.min(14, radius * 1.4)) * (settings.blastSpeed ?? 1);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r0 = Math.random() * radius * 0.35;
      const x = center.x + Math.cos(a) * r0, z = center.z + Math.sin(a) * r0;
      const sc = 0.15 + Math.random() * Math.random() * 0.9;
      const sp = spd * (0.4 + Math.random() * 0.8) / (0.6 + sc);
      _c.copy(GROUND[i % 3]);
      add({ x, y: Math.max(gy, terrainHeight(x, z)) + 0.2, z,
        vx: Math.cos(a) * sp * 0.75, vy: sp * (0.6 + Math.random() * 0.7), vz: Math.sin(a) * sp * 0.75,
        rx: Math.random() * 6, ry: Math.random() * 6, rz: 0, wx: (Math.random() - 0.5) * 16, wy: (Math.random() - 0.5) * 16,
        sx: sc * (0.7 + Math.random() * 0.6), sy: sc * (0.6 + Math.random() * 0.5), sz: sc * (0.7 + Math.random() * 0.6),
        age: 0, life: settings.debrisLife * (0.4 + Math.random() * 0.5), rest: false, big: sc > 0.7 }, 0.8 + Math.random() * 0.3);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  // redemoinhos e ralos: devolve quanto o pedaço está preso (0 = solto; gravidade normal)
  function pullOf(it, dt) {
    let held = 0;
    const w = it.big ? 1 + (it.sx * it.sy * it.sz) * 0.04 : 1; // grande = mais pesado (demora a pegar)
    for (const o of vortexField.list) {
      if (!(o.debris > 0)) continue;
      const dx = it.x - o.x, dz = it.z - o.z, d2 = dx * dx + dz * dz, R = o.debrisRadius || o.radius;
      if (d2 > R * R) continue;
      const dy = it.y - o.y;
      if (dy < -3 || dy > o.height) continue;
      const d = Math.sqrt(d2) || 0.01, nx = dx / d, nz = dz / d, f = 1 - d / R, up = 1 - Math.max(0, dy) / o.height;
      const S = o.debris;
      // gira forte, puxa até uma parede de destroços em volta do funil e sobe; lá no alto é cuspido
      const ring = R * 0.3, toRing = d > ring ? 1 : -0.6;
      // força por distância: ajuste do poder (prof) ou a curva padrão
      const F = o.prof ? suctionForce(o.prof, f) : 0.3 + 0.5 * f + 1.2 * f * f;
      const sp = o.spin * 1.4 * (0.35 + 0.65 * f), pl = o.pull * 1.2 * toRing * F; // perto = puxa muito mais
      const tx = -nz * sp - nx * pl, tz = nx * sp - nz * pl, ty = (o.lift * 1.3 + 4) * up * (0.3 + f) * (o.prof ? Math.max(0.5, F) : 1) - (up < 0.15 ? 6 : 0);
      const k = 1 - Math.exp(-dt * 2.2 * S * (o.prof ? F * 1.2 : 0.3 + f + 1.5 * f * f) / (o.prof ? Math.sqrt(w) : w)); // com força ajustada, pedaço pesado também vai
      it.vx += (tx - it.vx) * k; it.vz += (tz - it.vz) * k; it.vy += (ty - it.vy) * k;
      held = Math.max(held, Math.min(1, S * (0.3 + f) * up / w));
    }
    for (const o of vortexField.sinks) {
      const dx = o.x - it.x, dy = o.y - it.y, dz = o.z - it.z, d = Math.hypot(dx, dy, dz);
      if (d > o.radius) continue;
      if (d < o.eat + Math.max(it.sx, it.sy, it.sz) * 0.3) { it.eaten = true; return 1; } // engolido: some na hora
      const f = 1 - d / o.radius, n = 1 / (d || 1);
      // puxa para o centro (MUITO mais forte perto) com um pouco de giro em volta
      const F = o.prof ? suctionForce(o.prof, f) : 0.2 + 0.4 * f + 1.4 * f * f;
      const sp = o.pull * F + 2;
      const tx = dx * n * sp - dz * n * sp * 0.35, tz = dz * n * sp + dx * n * sp * 0.35, ty = dy * n * sp;
      const k = 1 - Math.exp(-dt * (o.prof ? 1 + 3 * F : 1.2 + 2 * f + 6 * f * f) / Math.sqrt(w * (1 - 0.7 * f))); // perto: até pedaço pesado vai
      it.vx += (tx - it.vx) * k; it.vy += (ty - it.vy) * k; it.vz += (tz - it.vz) * k;
      held = Math.max(held, Math.min(1, 0.7 + f)); // quase sem gravidade: até pedaço grande sai do chão
    }
    return held;
  }

  function update(dt) {
    if (!mesh.count) return;
    alive = 0; lands = 0;
    let top = 0;
    const fields = vortexField.sinks.length > 0 || vortexField.list.some((o) => o.debris > 0);
    for (let i = 0; i < mesh.count; i++) {
      const it = items[i];
      if (!it) continue; // já apagado
      it.age += dt;
      const held = fields ? pullOf(it, dt) : 0;
      if (it.eaten || it.age > it.life) { items[i] = null; _m.makeScale(0, 0, 0); mesh.setMatrixAt(i, _m); continue; }
      alive++; top = i + 1;
      if (held > 0.05) { it.rest = it.still = false; if (it.age > it.life - 2) it.age = it.life - 2; it.wx += (Math.random() - 0.5) * dt * 4; }
      if (!it.rest) {
        it.vy -= 22 * dt * (1 - held);
        it.x += it.vx * dt; it.y += it.vy * dt; it.z += it.vz * dt;
        it.rx += it.wx * dt; it.ry += it.wy * dt;
        const g = terrainHeightFast(it.x, it.z) + it.sy * 0.5;
        if (it.y < g) {
          it.y = g;
          if (it.sx + it.sz > 1.3 && it.vy < -7 && !it.landed && lands < 4 && hooks.onLand) { it.landed = true; lands++; hooks.onLand(it.x, g - it.sy * 0.5, it.z, Math.max(it.sx, it.sz)); }
          if (held > 0.05) it.vy = Math.max(0, it.vy);
          else if (Math.abs(it.vy) < 2.5) { it.rest = true; it.vx = it.vz = it.vy = 0; }
          else { it.vy *= -0.3; it.vx *= 0.55; it.vz *= 0.55; it.wx *= 0.5; it.wy *= 0.5; }
        }
      }
      const fade = Math.min(1, (it.life - it.age) / 1.2);
      if (it.still && fade >= 1) continue; // parado no chão: já está desenhado no lugar
      it.still = it.rest;
      _q.setFromEuler(_e.set(it.rx, it.ry, it.rz));
      _s.set(it.sx * fade, it.sy * fade, it.sz * fade);
      mesh.setMatrixAt(i, _m.compose(_p.set(it.x, it.y, it.z), _q, _s));
    }
    mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, Math.max(1, mesh.count) * 16); mesh.instanceMatrix.needsUpdate = true;
    mesh.count = top; // tudo que está vivo fica abaixo de top
    if (!alive) next = 0;
  }
  function clear() { items.fill(null); for (let i = 0; i < CAP; i++) mesh.setMatrixAt(i, none); mesh.count = 0; next = 0; }
  return { mesh, hooks, burst, spray, update, clear, get alive() { return alive; } };
}
