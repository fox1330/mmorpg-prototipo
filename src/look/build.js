import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------------------
// Montador de peças: junta várias formas simples, cada uma com a sua cor, numa malha só (1 desenho).
//   const b = kit();  b.box(cor, w, h, d, x, y, z, { rx, ry, rz })  b.cyl(cor, r1, r2, h, ...)  b.ball / b.torus / b.cone
//   b.mesh(material?)  → THREE.Mesh (sombra ligada)     b.geo() → geometria com cor por vértice
//   MATTE / METAL  materiais com cor por vértice, os mesmos para tudo (nenhum shader novo)
// ---------------------------------------------------------------------------
export const MATTE = new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: true });
export const METAL = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.35, vertexColors: true });
const C = new THREE.Color(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), Z = new THREE.Vector3();
export function kit() {
  const list = [];
  const add = (g, color, x = 0, y = 0, z = 0, o = {}) => {
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute('uv'); g.deleteAttribute('uv1');
    g.applyMatrix4(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(o.rx || 0, o.ry || 0, o.rz || 0)), Z.set(o.sx ?? o.s ?? 1, o.sy ?? o.s ?? 1, o.sz ?? o.s ?? 1)));
    const n = g.attributes.position.count, a = new Float32Array(n * 3), p = g.attributes.position; C.set(color);
    // sombra suave de baixo para cima e uma variação leve, para a peça não ficar chapada
    for (let i = 0; i < n; i++) { const k = 1 - (o.ao ?? 0) * Math.max(0, 1 - p.getY(i) / (o.aoH || 1)); a[i * 3] = C.r * k; a[i * 3 + 1] = C.g * k; a[i * 3 + 2] = C.b * k; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); list.push(g); return api;
  };
  const api = {
    add,
    box: (c, w, h, d, x, y, z, o) => add(new THREE.BoxGeometry(w, h, d), c, x, y, z, o),
    cyl: (c, r1, r2, h, x, y, z, o = {}) => add(new THREE.CylinderGeometry(r1, r2, h, o.seg || 16, 1, !!o.open), c, x, y, z, o),
    cone: (c, r, h, x, y, z, o = {}) => add(new THREE.ConeGeometry(r, h, o.seg || 10), c, x, y, z, o),
    ball: (c, r, x, y, z, o = {}) => add(new THREE.SphereGeometry(r, o.seg || 14, o.seg2 || 10), c, x, y, z, o),
    ico: (c, r, x, y, z, o = {}) => add(new THREE.IcosahedronGeometry(r, o.det ?? 1), c, x, y, z, o),
    cap: (c, r, h, x, y, z, o = {}) => add(new THREE.CapsuleGeometry(r, h, 4, o.seg || 10), c, x, y, z, o),
    torus: (c, R, r, x, y, z, o = {}) => add(new THREE.TorusGeometry(R, r, o.seg2 || 8, o.seg || 28, o.arc || Math.PI * 2), c, x, y, z, o),
    // corpo contínuo: anéis [x, y, z, meia-largura, meia-altura] ligados por uma curva suave; tinta(u, lado, cima, ponto) → cor (0..1, -1..1, -1..1)
    loft(pts, tinta, o = {}) {
      const S = o.seg || 20, N = o.sub || 5, rows = [], pos = [], col = [], idx = [], T = new THREE.Vector3(), U = new THREE.Vector3(), X = new THREE.Vector3(), c2 = new THREE.Color();
      for (let i = 0; i < pts.length - 1; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)]; for (let k = 0; k < N; k++) { const t = k / N, t2 = t * t, t3 = t2 * t; rows.push(b.map((_, q) => { const v = 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3); return q > 2 ? Math.max(0.001, v) : v; })); } }
      rows.push(pts.at(-1)); const side = o.side || [1, 0, 0];
      rows.forEach((r, i) => {
        const a = rows[Math.max(0, i - 1)], b = rows[Math.min(rows.length - 1, i + 1)]; T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); X.set(...side).addScaledVector(T, -X.set(...side).dot(T)).normalize(); U.crossVectors(T, X).normalize();
        for (let j = 0; j <= S; j++) { const f = (j / S) * Math.PI * 2, s = Math.sin(f), c = Math.cos(f); pos.push(r[0] + X.x * s * r[3] + U.x * c * r[4], r[1] + X.y * s * r[3] + U.y * c * r[4], r[2] + X.z * s * r[3] + U.z * c * r[4]); c2.set(tinta(i / (rows.length - 1), s, U.y * c + X.y * s, pos.slice(-3))); col.push(c2.r, c2.g, c2.b); if (i && j < S) { const q = i * (S + 1) + j, u = q - S - 1; idx.push(u, q, u + 1, u + 1, q, q + 1); } }
      });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
      // costura: a primeira e a última coluna são o mesmo lugar
      const n = g.attributes.normal; for (let i = 0; i < rows.length; i++) { const a = i * (S + 1), b = a + S, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); }
      list.push(g.toNonIndexed()); return api;
    },
    geo: () => { const g = mergeGeometries(list); g.computeBoundingSphere(); return g; },
    mesh(mat = MATTE, shadow = true) { const m = new THREE.Mesh(api.geo(), mat); m.castShadow = shadow; m.receiveShadow = true; return m; },
    get empty() { return !list.length; },
  };
  return api;
}
