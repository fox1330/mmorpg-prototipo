import * as THREE from 'three';
import { FIT_LOOKS, isGlass, facesOf, packFace, packVidro, glassFaces } from './facade-grid.js';

// ---------------------------------------------------------------------------
// Põe na malha de um prédio as medidas de cada face (facade-grid.js), que o shader da fachada lê.
//   fitGeometry(geo, o, objetos)  → cópia com os atributos (ou a própria geo, se o acabamento não precisa)
//   fitVoxels(geo, o, objetos)    → mesma coisa na malha quebrada (medidas em metros)
// aFu (posição na face, m) · aFa/aFb/aFc (números da face inteira, iguais em todos os cantos)
// ---------------------------------------------------------------------------
export const FIT_ATTRS = ['aFu', 'aFa', 'aFb', 'aFc'];
const ZERO = { a: [0, 0, 0, 0], b: [3.5, 3, 0, 0], c: [0, 0, 0, 0] };
function fill(g, o, objs, unit) {
  const P = g.attributes.position, N = g.attributes.normal, U = unit ? g.attributes.uv : null, n = P.count, fu = new Float32Array(n * 2), A = { a: new Float32Array(n * 4), b: new Float32Array(n * 4), c: new Float32Array(n * 4) };
  const sx = unit ? o.w : 1, sy = unit ? o.h : 1, sz = unit ? o.d : 1, glass = isGlass(o.look), round = unit && (o.type === 'cylinder' || o.type === 'sphere') && U;
  const gf = glass ? glassFaces(o) : null, faces = glass || o.type === 'sphere' ? null : facesOf(round || o.type !== 'cylinder' ? o : { ...o, type: 'box' }, objs), pack = o.look === 'vidro' ? (f) => packVidro(o, f) : packFace, packed = faces?.map(pack);
  for (let i = 0; i < n; i++) {
    const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i), x = P.getX(i) * sx, y = P.getY(i) * sy, z = P.getZ(i) * sz; let u = 0, v = y, d = ZERO;
    if (glass) {
      if (round && (o.type === 'sphere' || Math.abs(ny) < 0.5)) { const L = Math.PI * o.w; u = U.getX(i) * L; v = U.getY(i) * o.h; d = { a: [L, o.h, Math.max(3, Math.round(L / 1.4)), Math.max(1, Math.round(o.h / 3.5))], b: [0.5, 0, 0, 0], c: ZERO.c }; }
      else { const f = gf.of(nx, ny, nz); if (f.ax === 'y') { u = x + o.w / 2; v = z + o.d / 2; } else u = x * nz - z * nx + f.L / 2; d = { a: [f.L, f.H, f.cols, f.rows], b: [(o.type === 'ramp' ? 0 : f.kind) + 0.5, 0, 0, 0], c: ZERO.c }; }
    } else if (faces && Math.abs(ny) < 0.5) {
      const k = faces[0].round ? 0 : Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? 0 : 1) : nz > 0 ? 2 : 3; d = packed[k]; u = faces[k].round ? U.getX(i) * faces[k].L : x * (Math.abs(nz) > Math.abs(nx) ? Math.sign(nz) : 0) - z * (Math.abs(nx) >= Math.abs(nz) ? Math.sign(nx) : 0) + faces[k].L / 2;
    }
    fu[i * 2] = u; fu[i * 2 + 1] = v; for (const q of ['a', 'b', 'c']) A[q].set(d[q], i * 4);
  }
  g.setAttribute('aFu', new THREE.BufferAttribute(fu, 2)); g.setAttribute('aFa', new THREE.BufferAttribute(A.a, 4)); g.setAttribute('aFb', new THREE.BufferAttribute(A.b, 4)); g.setAttribute('aFc', new THREE.BufferAttribute(A.c, 4)); return g;
}
export const fitGeometry = (geo, o, objs) => (FIT_LOOKS.includes(o.look) ? fill(geo.clone(), o, objs, true) : geo);
export const fitVoxels = (geo, o, objs) => (FIT_LOOKS.includes(o.look) ? fill(geo, o, objs, false) : geo);
// vidro azul: a segunda malha (a mesma geometria, vista por trás) é o que se enxerga de dentro
export function glassInner(mesh) {
  const im = mesh.material.userData.inner; if (!im) return null;
  let k = mesh.userData.innerMesh; if (!k) { k = mesh.userData.innerMesh = new THREE.Mesh(mesh.geometry, im); k.renderOrder = 3; k.userData.mapId = mesh.userData.mapId; mesh.add(k); }
  k.geometry = mesh.geometry; return k;
}
