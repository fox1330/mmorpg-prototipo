import * as THREE from 'three';

// ---------------------------------------------------------------------------
// "Escultura": junta volumes simples (elipsoides, cápsulas) num corpo liso, com os músculos fundidos uns nos
// outros, e devolve uma malha com normais e sombra nas dobras calculadas do próprio volume.
//   const f = shape([ell(cx,cy,cz, rx,ry,rz, {k, rx, rz, cut}), cap(x0,y0,z0, x1,y1,z1, r0,r1, {k}), ...])   k = maciez da junção
//   cast(f, a, b, { rings, seg, ends })   malha em volta do eixo a→b (com pontas redondas)
//   strokes(lista)  pinceladas sobre a pele: distância até a borda da tinta (negativo = dentro)
// Só geometria: feito uma vez no carregamento.
// ---------------------------------------------------------------------------
const V = THREE.Vector3;
export function ell(cx, cy, cz, rx, ry, rz, o = {}) {
  const inv = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(o.ax || 0, o.ay || 0, o.az || 0)).invert().elements, rot = o.ax || o.ay || o.az;
  return { k: o.k ?? 0.03, cut: !!o.cut, d(x, y, z) {
    x -= cx; y -= cy; z -= cz;
    if (rot) { const a = inv[0] * x + inv[4] * y + inv[8] * z, b = inv[1] * x + inv[5] * y + inv[9] * z; z = inv[2] * x + inv[6] * y + inv[10] * z; x = a; y = b; }
    const px = x / rx, py = y / ry, pz = z / rz, k0 = Math.sqrt(px * px + py * py + pz * pz), k1 = Math.sqrt((px / rx) ** 2 + (py / ry) ** 2 + (pz / rz) ** 2);
    return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  } };
}
export function cap(x0, y0, z0, x1, y1, z1, r0, r1 = r0, o = {}) {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, L = dx * dx + dy * dy + dz * dz || 1e-9;
  return { k: o.k ?? 0.03, cut: !!o.cut, d(x, y, z) {
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy + (z - z0) * dz) / L));
    return Math.hypot(x - x0 - dx * t, y - y0 - dy * t, z - z0 - dz * t) - (r0 + (r1 - r0) * t);
  } };
}
// mirror: o lado -x é igual ao +x (as peças ficam só no lado +x)
export function shape(list, { mirror = false, extra = null } = {}) {
  return (x, y, z) => {
    const ax = mirror ? Math.abs(x) : x;
    let d = 1e3;
    for (const p of list) {
      const e = p.d(ax, y, z), k = p.k;
      if (p.cut) { const h = Math.max(k - Math.abs(-e - d), 0) / k; d = Math.max(d, -e) + h * h * k * 0.25; }
      else { const h = Math.max(k - Math.abs(e - d), 0) / k; d = Math.min(d, e) - h * h * k * 0.25; }
    }
    return extra ? d - extra(x, y, z) : d;
  };
}
// de fora para dentro até encostar na superfície
function hit(f, o, dir, R, out) {
  let t = R;
  for (let i = 0; i < 70 && t > 0.002; i++) { const d = f(o.x + dir.x * t, o.y + dir.y * t, o.z + dir.z * t); if (d < 0.0004) break; t -= Math.max(d * 0.8, 0.0006); }
  return out.set(o.x + dir.x * t, o.y + dir.y * t, o.z + dir.z * t);
}
// a (ponta de baixo) → b (de cima). ends: quantos anéis em cada ponta redonda (0 = aberta)
export function cast(f, a, b, { rings = 40, seg = 40, endA = 8, endB = 8, R = 0.5, paint = null, ao = 0.045, bias = 0 } = {}) {
  const A = new V(...a), B = new V(...b), ax = new V().subVectors(B, A), up = ax.lengthSq() > 1e-9 ? ax.clone().normalize() : new V(0, 1, 0);
  const side = Math.abs(up.y) > 0.9 ? new V(1, 0, 0) : new V(0, 1, 0), fw = new V().crossVectors(side, up).normalize(); side.crossVectors(up, fw).normalize();
  const rows = [];
  for (let i = 0; i < endA; i++) rows.push([A, -Math.PI / 2 + (i / endA) * Math.PI / 2]);
  for (let i = 0; i <= rings; i++) rows.push([new V().lerpVectors(A, B, rings ? i / rings : 0), 0]);
  for (let i = 1; i <= endB; i++) rows.push([B, (i / endB) * Math.PI / 2]);
  const n = rows.length, pos = new Float32Array(n * (seg + 1) * 3), nor = new Float32Array(pos.length), fur = new Float32Array(pos.length), ix = [], dir = new V(), p = new V(), g = new V(), e = 0.0025;
  for (let i = 0; i < n; i++) for (let j = 0; j <= seg; j++) {
    const [o, el] = rows[i]; let th = (j / seg) * Math.PI * 2; if (bias) th -= Math.sin(th) * bias; // bias: mais detalhe na frente (+z)
    const ce = Math.max(1e-4, Math.cos(el));
    dir.set(0, 0, 0).addScaledVector(fw, Math.cos(th) * ce).addScaledVector(side, Math.sin(th) * ce).addScaledVector(up, Math.sin(el)).normalize();
    hit(f, o, dir, R, p);
    g.set(f(p.x + e, p.y, p.z) - f(p.x - e, p.y, p.z), f(p.x, p.y + e, p.z) - f(p.x, p.y - e, p.z), f(p.x, p.y, p.z + e) - f(p.x, p.y, p.z - e)).normalize();
    const q = (i * (seg + 1) + j) * 3;
    pos[q] = p.x; pos[q + 1] = p.y; pos[q + 2] = p.z; nor[q] = g.x; nor[q + 1] = g.y; nor[q + 2] = g.z;
    let occ = 0; for (const s of [0.35, 1]) occ += Math.max(0, Math.min(1, f(p.x + g.x * ao * s, p.y + g.y * ao * s, p.z + g.z * ao * s) / (ao * s)));
    const c = paint ? paint(p, g) : [1, -1];
    fur[q] = c[0]; fur[q + 1] = c[1]; fur[q + 2] = (occ / 2) * (c[2] ?? 1);
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a0 = i * (seg + 1) + j, b0 = a0 + seg + 1; ix.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('aFur', new THREE.BufferAttribute(fur, 3)); geo.setIndex(ix);
  // confere o lado das faces (o eixo pode estar em qualquer direção)
  { const m = Math.floor(n / 2) * (seg + 1), v = (k) => new V(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]), t = new V().subVectors(v(m + 1), v(m)).cross(new V().subVectors(v(m + seg + 1), v(m)));
    if (t.x * nor[m * 3] + t.y * nor[m * 3 + 1] + t.z * nor[m * 3 + 2] < 0) for (let i = 0; i < ix.length; i += 3) { const s = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = s; } geo.setIndex(ix); }
  return geo;
}
// cópia do outro lado (x → -x)
export function flipX(g) {
  const o = g.clone(), p = o.attributes.position.array, n = o.attributes.normal.array, ix = [...g.index.array];
  for (let i = 0; i < p.length; i += 3) { p[i] *= -1; n[i] *= -1; }
  for (let i = 0; i < ix.length; i += 3) { const s = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = s; }
  o.setIndex(ix); return o;
}
// ponto da pele visto de um lado: from = direção de onde vem o raio; o = ponto de partida
export const onSkin = (f, o, dir, R = 0.5) => hit(f, new V(...o), new V(...dir).normalize(), R, new V());
// pinceladas: [{ p: [V, V, ...], w: largura }] → distância até a borda, afinando nas duas pontas
export function strokes(list) {
  const S = [];
  for (const s of list) { const N = s.p.length - 1; for (let i = 0; i < N; i++) S.push({ a: s.p[i], d: new V().subVectors(s.p[i + 1], s.p[i]), t0: i / N, dt: 1 / N, w: s.w, e: s.e ?? 0.15 }); }
  for (const s of S) s.L = s.d.lengthSq() || 1e-9;
  return (p) => {
    let m = 1;
    for (const s of S) {
      const x = p.x - s.a.x, y = p.y - s.a.y, z = p.z - s.a.z, t = Math.max(0, Math.min(1, (x * s.d.x + y * s.d.y + z * s.d.z) / s.L));
      const u = s.t0 + s.dt * t, w = s.w * (s.e + (1 - s.e) * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u * 0.94 + 0.03))), 0.7));
      const d = Math.hypot(x - s.d.x * t, y - s.d.y * t, z - s.d.z * t) - w; if (d < m) m = d;
    }
    return m;
  };
}
