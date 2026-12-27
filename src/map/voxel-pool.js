import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Prédios quebrados desenhados juntos. Antes cada objeto danificado virava uma malha própria: com a cidade destruída eram
// centenas de desenhos a mais (na tela, na sombra e no espelho da rua) e memória nova na placa de vídeo a cada golpe.
// Aqui as malhas quebradas do mesmo acabamento e do mesmo pedaço da cidade dividem um espaço só, já reservado:
// quebrar de novo troca apenas o trecho daquele objeto.
//   const pool = createVoxelPool(grupo)
//   pool.put(id, chave, material, sombra, geometria, matriz, tom)   põe ou troca (geometria: voxelGeometry, 4 cantos por face)
//   pool.dark(id, k)   luz do prédio (0 acesa .. 1 apagada) · pool.drop(id) tira · pool.clear()
// ---------------------------------------------------------------------------
const CAP = 24576; // cantos por malha (6144 faces)
const indexes = new Map();
function quads(cap) { // todas as faces usam a mesma ordem de cantos: um índice só para todas as malhas
  let ix = indexes.get(cap); if (ix) return ix;
  const n = cap / 4, A = cap > 65535 ? new Uint32Array(n * 6) : new Uint16Array(n * 6);
  for (let i = 0; i < n; i++) { const b = i * 4, k = i * 6; A[k] = b; A[k + 1] = b + 1; A[k + 2] = b + 2; A[k + 3] = b; A[k + 4] = b + 2; A[k + 5] = b + 3; }
  indexes.set(cap, (ix = new THREE.BufferAttribute(A, 1))); return ix;
}

export function createVoxelPool(group) {
  const pools = [], at = new Map(); // id → { P, start, room, count }

  function make(key, mat, cast, geo, cap) {
    const g = new THREE.BufferGeometry(); g.setIndex(quads(cap));
    const attr = (name, size) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(cap * size), size).setUsage(THREE.DynamicDrawUsage));
    for (const k of Object.keys(geo.attributes)) attr(k, geo.attributes[k].itemSize);
    attr('aOff', 1); attr('aTone', 3);
    g.boundingSphere = new THREE.Sphere();
    g.setDrawRange(0, 0);
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'mapa-quebrados'; mesh.castShadow = cast; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.raycast = () => {}; mesh.updateMatrixWorld = () => {};
    group.add(mesh);
    const P = { key, mesh, cap, end: 0, free: [], ids: new Set() };
    pools.push(P); return P;
  }
  function take(P, room) { // espaço livre que caiba; senão, no fim
    let best = -1;
    for (let i = 0; i < P.free.length; i++) if (P.free[i].room >= room && (best < 0 || P.free[i].room < P.free[best].room)) best = i;
    if (best >= 0) {
      const f = P.free[best]; const start = f.start;
      if (f.room > room) { f.start += room; f.room -= room; } else P.free.splice(best, 1);
      return start;
    }
    if (P.end + room > P.cap) return -1;
    const s = P.end; P.end += room; return s;
  }
  const mark = (a, s, n) => { a.addUpdateRange(s * a.itemSize, n * a.itemSize); a.needsUpdate = true; };
  function bounds(P) {
    const s = P.mesh.geometry.boundingSphere; let first = true;
    for (const id of P.ids) { const b = at.get(id).sphere; if (first) { s.copy(b); first = false; } else s.union(b); }
  }
  function release(id) {
    const e = at.get(id); if (!e) return;
    const { P } = e, p = P.mesh.geometry.attributes.position;
    p.array.fill(0, e.start * 3, (e.start + e.count) * 3); if (e.count) mark(p, e.start, e.count);
    at.delete(id); P.ids.delete(id);
    // junta os vazios vizinhos
    P.free.push({ start: e.start, room: e.room }); P.free.sort((a, b) => a.start - b.start);
    for (let i = P.free.length - 1; i > 0; i--) { const a = P.free[i - 1], b = P.free[i]; if (a.start + a.room === b.start) { a.room += b.room; P.free.splice(i, 1); } }
    const last = P.free[P.free.length - 1]; if (last && last.start + last.room === P.end) { P.end = last.start; P.free.pop(); }
    P.mesh.geometry.setDrawRange(0, (P.end / 4) * 6);
    P.mesh.visible = P.ids.size > 0;
  }

  return {
    has: (id) => at.has(id),
    put(id, key, mat, cast, geo, M, tone, off = 0) {
      const n = geo.attributes.position.count;
      let e = at.get(id);
      if (e && (e.P.key !== key || e.room < n)) { release(id); e = null; }
      if (!n) { if (e) release(id); return; }
      if (!e) {
        const room = Math.ceil((n * 1.3) / 64) * 64; // folga: a cratera costuma crescer
        let P = null, start = -1;
        for (const q of pools) if (q.key === key && (start = take(q, room)) >= 0) { P = q; break; }
        if (!P) { P = make(key, mat, cast, geo, Math.max(CAP, Math.ceil(room / 4096) * 4096)); start = take(P, room); }
        e = { P, start, room, count: 0, sphere: new THREE.Sphere() }; at.set(id, e); P.ids.add(id);
      }
      const G = e.P.mesh.geometry, m = M.elements, s = e.start, was = e.count;
      const p = geo.attributes.position.array, nr = geo.attributes.normal.array, dp = G.attributes.position.array, dn = G.attributes.normal.array;
      for (let i = 0, k = s * 3; i < n * 3; i += 3, k += 3) {
        const x = p[i], y = p[i + 1], z = p[i + 2], a = nr[i], b = nr[i + 1], c = nr[i + 2];
        dp[k] = m[0] * x + m[4] * y + m[8] * z + m[12]; dp[k + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; dp[k + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        dn[k] = m[0] * a + m[4] * b + m[8] * c; dn[k + 1] = m[1] * a + m[5] * b + m[9] * c; dn[k + 2] = m[2] * a + m[6] * b + m[10] * c;
      }
      if (was > n) dp.fill(0, (s + n) * 3, (s + was) * 3);
      mark(G.attributes.position, s, Math.max(n, was)); mark(G.attributes.normal, s, n);
      for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') { const d = G.attributes[k]; d.array.set(geo.attributes[k].array, s * d.itemSize); mark(d, s, n); }
      const T = G.attributes.aTone; for (let i = s * 3, z = (s + n) * 3; i < z; i += 3) { T.array[i] = tone[0]; T.array[i + 1] = tone[1]; T.array[i + 2] = tone[2]; } mark(T, s, n);
      G.attributes.aOff.array.fill(off, s, s + n); mark(G.attributes.aOff, s, n);
      e.count = n; e.sphere.copy(geo.boundingSphere).applyMatrix4(M);
      G.setDrawRange(0, (e.P.end / 4) * 6); e.P.mesh.visible = true; bounds(e.P);
    },
    dark(id, k) { const e = at.get(id); if (!e) return; const a = e.P.mesh.geometry.attributes.aOff; a.array.fill(k, e.start, e.start + e.count); mark(a, e.start, e.count); },
    drop: release,
    clear() { for (const P of pools) { group.remove(P.mesh); P.mesh.geometry.index = null; P.mesh.geometry.dispose(); } pools.length = 0; at.clear(); },
    get stats() { return { meshes: pools.length, objects: at.size, corners: pools.reduce((a, P) => a + P.end, 0) }; },
  };
}
