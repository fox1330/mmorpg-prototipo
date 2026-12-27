import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BODY, UNIFORM, loft, tone } from '../look/body.js';

// ---------------------------------------------------------------------------
// Desenho das roupas (só geometria). Cada roupa é uma função que recebe as cores e devolve:
//   { shirt, pants, sleeve?   cores do corpo por baixo (camisa, calça)
//     parts: { torso | head | arm | elbow | leg | knee: { tecido | couro | metal | fosco | aco | brilho: geometria ou [esq, dir] } }
//     cloth: nome do pano que balança (./cloth.js) }
// As peças vão presas nas juntas do boneco (src/player.js), então seguem todas as animações. As medidas são as de
// src/look/body.js: x = lado, y = cima, z = frente; quadril em y = 0 no tronco, ombro/cotovelo/joelho em y = 0 no membro.
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2, V = THREE.Vector3, lerp = (a, b, t) => a + (b - a) * t;
const flat = (g) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); return g; };
const merge = (l) => mergeGeometries(l.flat(3).filter(Boolean).map(flat));
// pinta: multiplica o sombreado que já está nos vértices pela cor (c pode ser função(x, y, z) → cor)
function paint(g, c) {
  const n = g.attributes.position.count, p = g.attributes.position; if (!g.attributes.color) tone(g, 1);
  const a = g.attributes.color, k = new THREE.Color(); if (typeof c !== 'function') k.set(c);
  for (let i = 0; i < n; i++) { if (typeof c === 'function') k.set(c(p.getX(i), p.getY(i), p.getZ(i))); a.setXYZ(i, a.getX(i) * k.r, a.getY(i) * k.g, a.getZ(i) * k.b); }
  return g;
}
const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
const box = (w, h, d, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => tone(new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z), c);
const ball = (r, c, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, seg = 12) => tone(new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.7 | 0)).scale(sx, sy, sz).translate(x, y, z), c);

// ---------- superfície por anéis, inteira ou aberta (a0..a1; ângulo 0 = frente, + = lado direito do boneco) ----------
// anel: [y, x, zFrente, zCostas, sombra, cz]
const ringAt = (R, y) => {
  if (y <= R[0][0]) return R[0]; for (let i = 0; i < R.length - 1; i++) if (y <= R[i + 1][0]) { const a = R[i], b = R[i + 1], t = (y - a[0]) / (b[0] - a[0] || 1), s = t * t * (3 - 2 * t) * 0.35 + t * 0.65; return [y, lerp(a[1], b[1], s), lerp(a[2], b[2], s), lerp(a[3] ?? a[2], b[3] ?? b[2], s), lerp(a[4] ?? 1, b[4] ?? 1, t), lerp(a[5] ?? 0, b[5] ?? 0, t)]; }
  return R[R.length - 1];
};
const E = 2 / 2.25;
function onRing(r, a, off = 0, out = new V()) {
  const s = Math.sin(a), c = Math.cos(a), x = Math.sign(s) * Math.pow(Math.abs(s), E), z = Math.sign(c) * Math.pow(Math.abs(c), E);
  return out.set(x * (r[1] + off), r[0], z * ((c > 0 ? r[2] : r[3] ?? r[2]) + off) + (r[5] ?? 0));
}
const at = (R, a, y, off = 0) => onRing(ringAt(R, y), a, off);
function wrap(R, col, { a0 = 0, a1 = TAU, seg = 24, sub = 3 } = {}) {
  const pos = [], cl = [], ix = [], rows = [], k = new THREE.Color(col), q = new V(), shut = a1 - a0 > TAU - 0.01, n = shut ? seg : seg + 1;
  for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < sub; j++) rows.push(ringAt(R, lerp(R[i][0], R[i + 1][0], j / sub)));
  rows.push(R[R.length - 1]);
  for (const r of rows) for (let j = 0; j < n; j++) { onRing(r, lerp(a0, a1, j / seg), 0, q); pos.push(q.x, q.y, q.z); const s = r[4] ?? 1; cl.push(k.r * s, k.g * s, k.b * s); }
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * n + j, b = i * n + (j + 1) % n; ix.push(a, b, a + n, b, b + n, a + n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
// friso (tubo fino) por uma lista de pontos
const pipe = (pts, r, c, shut = false, n = 0) => tone(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, shut), n || pts.length * 2, r, 5, shut), c);
const rim = (R, y, r, c, a0 = 0, a1 = TAU, off = 0) => { const N = 18, shut = a1 - a0 > TAU - 0.01, l = []; for (let i = 0; i < N + (shut ? 0 : 1); i++) l.push(at(R, lerp(a0, a1, i / N), y, off)); return pipe(l, r, c, shut, 28); };
// fita costurada na superfície: caminho [[ângulo, y], ...], largura e altura do relevo
function ribbon(R, path, w, c, off = 0.004, thick = 0.004) {
  const N = 14, pos = [], ix = [], P = [], up = new V(), T = new V(), S = new V(), nrm = new V();
  const len = path.length - 1; for (let i = 0; i <= N; i++) { const t = i / N * len, k = Math.min(len - 1, Math.floor(t)), f = t - k; P.push([lerp(path[k][0], path[k + 1][0], f), lerp(path[k][1], path[k + 1][1], f)]); }
  const Q = P.map(([a, y]) => at(R, a, y, off)); const wAt = (t) => (typeof w === 'function' ? w(t) : w) / 2;
  for (let i = 0; i <= N; i++) {
    T.subVectors(Q[Math.min(N, i + 1)], Q[Math.max(0, i - 1)]).normalize(); nrm.subVectors(at(R, P[i][0], P[i][1], off + 0.02), Q[i]).normalize(); S.crossVectors(nrm, T).normalize(); const h = wAt(i / N);
    for (const [u, v] of [[-1, 0], [-0.82, 1], [0.82, 1], [1, 0]]) { up.copy(Q[i]).addScaledVector(S, u * h).addScaledVector(nrm, v * thick); pos.push(up.x, up.y, up.z); }
    if (i < N) for (let j = 0; j < 3; j++) { const a = i * 4 + j; ix.push(a, a + 4, a + 1, a + 1, a + 4, a + 5); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return tone(g, c);
}
// pedaço da superfície com contorno variável: meia largura (em ângulo) por altura
function patch(R, y0, y1, half, c, off = 0.003) {
  const NY = 12, NX = 8, pos = [], ix = []; for (let i = 0; i <= NY; i++) { const y = lerp(y0, y1, i / NY), h = half(i / NY); for (let j = 0; j <= NX; j++) { const q = at(R, lerp(-h, h, j / NX), y, off); pos.push(q.x, q.y, q.z); } }
  for (let i = 0; i < NY; i++) for (let j = 0; j < NX; j++) { const a = i * (NX + 1) + j; ix.push(a, a + 1, a + NX + 1, a + 1, a + NX + 2, a + NX + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return tone(g, c);
}

// superfície livre: f(u, v) → ponto; cor fixa ou cor(u, v)
function skin(f, nu, nv, col) {
  const pos = [], cl = [], ix = [], k = new THREE.Color();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = f(i / nu, j / nv); pos.push(...(p.isVector3 ? [p.x, p.y, p.z] : p)); k.set(typeof col === 'function' ? col(i / nu, j / nv) : col); cl.push(k.r, k.g, k.b); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; ix.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
// placa encaixada na superfície, com chanfro na borda (é o chanfro mais claro que desenha a quina no material fosco)
//   y0 (baixo) .. y1 (cima); esquerda e direita em ângulo, por altura (v = 0..1)
function slab(R, y0, y1, a0, a1, col, edge, off = 0.003, th = 0.01) {
  const b = 0.07, U = [0, b * 0.55, b, 0.3, 0.5, 0.7, 1 - b, 1 - b * 0.55, 1], H = [-0.4, 0.9, 1, 1.12, 1.2, 1.12, 1, 0.9, -0.4], pos = [], cl = [], ix = [], n = U.length, A = new THREE.Color(col), B = new THREE.Color(edge), q = new V(), rev = a1(0.5) < a0(0.5);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = U[j], y = lerp(y0, y1, v), a = lerp(a0(v), a1(v), rev ? 1 - U[i] : U[i]), h = Math.min(H[i], H[j]); onRing(ringAt(R, y), a, off + th * h, q); pos.push(q.x, q.y, q.z); const e = i === 1 || j === 1 || i === n - 2 || j === n - 2 ? B : A, d = i === 0 || j === 0 || i === n - 1 || j === n - 1 ? 0.35 : 1; cl.push(e.r * d, e.g * d, e.b * d); }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; ix.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
// faces retas, como chapa batida
const facet = (g) => { g = g.toNonIndexed(); g.computeVertexNormals(); return g; };
// lâmina, espinho ou pena: de a até b, curvada para 'up' (bend: quanto, ou um vetor), com seção em losango. fat = onde é mais larga (0 = base)
function blade(a, b, up, bend, w, th, col, fat = 0.2, edge = null) {
  const bv = bend.isVector3, N = 6, T = b.clone().sub(a), side = new V().crossVectors(T, up).normalize(), nrm = new V().crossVectors(side, T).normalize(), ring = [], pos = [], cl = [], A = new THREE.Color(col), B = new THREE.Color(edge || col), tri = (p, q, r, c, d, e) => { for (const [x, k] of [[p, c], [q, d], [r, e]]) { pos.push(x.x, x.y, x.z); cl.push(k.r, k.g, k.b); } };
  for (let i = 0; i <= N; i++) { const t = i / N, k = t < fat ? lerp(0.6, 1, t / fat) : Math.pow(Math.max(0, 1 - (t - fat) / (1 - fat)), 0.85), c = a.clone().addScaledVector(T, t).addScaledVector(bv ? bend : nrm, (bv ? 1 : bend) * Math.sin(t * Math.PI)); ring.push([c.clone().addScaledVector(side, -w / 2 * k), c.clone().addScaledVector(nrm, th / 2 * k + 0.0005), c.clone().addScaledVector(side, w / 2 * k), c.clone().addScaledVector(nrm, -th / 2 * k - 0.0005)]); }
  for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) { const n = (j + 1) % 4, p = ring[i], q = ring[i + 1], x = j % 2 ? A : B, y = n % 2 ? A : B; tri(p[j], p[n], q[j], x, y, x); tri(p[n], q[n], q[j], y, y, x); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.computeVertexNormals(); return g;
}

// ---------- medidas do corpo, com folga ----------
const BASE = [[-0.115, 0.128, 0.1, 0.108, 0.8], [-0.06, 0.15, 0.112, 0.12], [0.02, 0.152, 0.111, 0.114], [0.1, 0.151, 0.109, 0.109], [0.17, 0.146, 0.106, 0.106], [0.27, 0.158, 0.112, 0.113], [0.38, 0.177, 0.125, 0.123], [0.452, 0.187, 0.12, 0.121], [0.52, 0.187, 0.103, 0.109], [0.565, 0.159, 0.086, 0.095, 1, -0.004], [0.597, 0.106, 0.068, 0.075, 0.9, -0.006]];
const torso = (off, y0 = -0.04, y1 = 0.597, tail = []) => [...tail, ...BASE.filter((r) => r[0] >= y0 && r[0] <= y1).map((r) => [r[0], r[1] + off, r[2] + off, r[3] + off, r[4] ?? 1, r[5] ?? 0])];
const both = (f) => [f(-1), f(1)]; // peças diferentes para cada lado
// manga até o cotovelo + do cotovelo ao punho
const upper = (s, c, k = 0) => paint(loft([{ y: -0.322, x: 0.0535 + k, z: 0.0565 + k, c: 0.85 }, { y: -0.27, x: 0.0585 + k, z: 0.0625 + k, w: 0.03 }, { y: -0.18, x: 0.0605 + k, z: 0.065 + k, w: 0.03 }, { y: -0.08, x: 0.0635 + k, z: 0.069 + k, w: 0.015 }, { y: 0.0, x: 0.0635 + k, z: 0.071 + k, cx: -s * 0.008 }, { y: 0.05, x: 0.044 + k, z: 0.054 + k, cx: -s * 0.024 }], 16, { bot: false }), c);
const lower = (c, k = 0, end = -0.245) => paint(loft([{ y: end, x: 0.043 + k, z: 0.046 + k, c: 0.72 }, { y: end + 0.03, x: 0.045 + k, z: 0.048 + k, w: 0.03 }, { y: -0.12, x: 0.05 + k, z: 0.053 + k, w: 0.035 }, { y: -0.03, x: 0.055 + k, z: 0.058 + k, w: 0.03 }, { y: 0.035, x: 0.0545 + k, z: 0.058 + k, c: 0.9 }], 16, { bot: false }), c);
const cuff = (c, y = -0.245, h = 0.03, k = 0.002) => paint(loft([{ y: y - 0.004, x: 0.04 + k, z: 0.043 + k, c: 0.7 }, { y, x: 0.044 + k, z: 0.047 + k }, { y: y + h, x: 0.047 + k, z: 0.05 + k }, { y: y + h + 0.003, x: 0.043 + k, z: 0.046 + k, c: 0.7 }], 14, { sub: 1, top: false, bot: false }), c);
// folga só da metade da coxa para baixo: em cima quem cobre é a barra do casaco
const thigh = (s, c, k) => { const g = BODY.thigh[s < 0 ? 0 : 1].clone(), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = 1 + k * THREE.MathUtils.smoothstep(-p.getY(i), 0.1, 0.32); p.setXYZ(i, p.getX(i) * f, p.getY(i), p.getZ(i) * f); } g.computeVertexNormals(); return paint(g, c); };
const shin = (c, k) => paint(BODY.shin.clone().scale(1 + k, 1, 1 + k), c);
const foot = (k, c) => paint(BODY.foot.clone().translate(0, 0.44, -0.04).scale(k, k, k).translate(0, -0.44, 0.04), c);
const boots = (c) => paint(UNIFORM.boot.clone(), (x, y, z) => c);
const solid = (g, c) => tone(g.clone(), c);

// ========================================================= as roupas
export const OUTFITS = {
  moletom(c) {
    const R = torso(0.02, 0.02, 0.597, [[-0.078, 0.186, 0.13, 0.136, 0.7], [-0.045, 0.19, 0.136, 0.142]]), d = c.detalhe, t = [];
    t.push(wrap(R, c.tecido), wrap([[-0.09, 0.182, 0.126, 0.132, 0.7], [-0.085, 0.191, 0.134, 0.14], [-0.046, 0.194, 0.139, 0.145], [-0.042, 0.186, 0.131, 0.137, 0.7]], d, { sub: 1 }));
    // capuz caído nas costas, em volta do pescoço
    const hood = new THREE.TorusGeometry(0.094, 0.034, 10, 24).rotateX(Math.PI / 2 - 0.32).scale(1.1, 1, 0.98).translate(0, 0.598, -0.022); t.push(tone(hood, c.tecido));
    t.push(ball(0.1, shade(c.tecido, 0.94), 0, 0.53, -0.098, 1.25, 0.85, 0.42, 18), ball(0.07, shade(c.tecido, 0.4), 0, 0.597, -0.082, 1.1, 0.2, 0.5));
    // bolso canguru e cordões
    t.push(patch(R, 0.0, 0.135, (k) => lerp(0.98, 0.6, k), shade(c.tecido, 0.86), 0.008), rim(R, 0.135, 0.0028, d, -0.6, 0.6, 0.009));
    for (const s of [-1, 1]) t.push(pipe([at(R, s * 0.32, 0.575, 0.012), at(R, s * 0.3, 0.52, 0.007), at(R, s * 0.26, 0.45, 0.006)], 0.0038, '#e9e4d8'), ball(0.0062, '#e9e4d8', ...at(R, s * 0.26, 0.445, 0.006).toArray()));
    return { shirt: c.tecido, pants: c.calca, parts: { torso: { tecido: merge(t) }, arm: { tecido: both((s) => upper(s, c.tecido, 0.008)) }, elbow: { tecido: merge([lower(c.tecido, 0.006), cuff(d, -0.256, 0.03, 0.004)]) },
      leg: { tecido: both((s) => thigh(s, c.calca, 0.06)) }, knee: { tecido: merge([shin(c.calca, 0.08), foot(1.06, (x, y) => (y < -0.452 ? '#f6f4ee' : c.tenis)), box(0.045, 0.012, 0.05, shade(c.tenis, 0.55), 0, -0.405, 0.075, 0.5)]) } } };
  },

  jaqueta(c) {
    const R = torso(0.016, 0.02, 0.597, [[-0.02, 0.166, 0.126, 0.128, 0.7]]), t = [], m = [], F = 0.34;
    t.push(wrap(R, c.couro, { a0: F, a1: TAU - F }), wrap([[-0.03, 0.162, 0.122, 0.125, 0.6], [-0.026, 0.171, 0.131, 0.134], [0.022, 0.173, 0.132, 0.135], [0.026, 0.166, 0.125, 0.128, 0.6]], c.forro, { a0: F, a1: TAU - F, sub: 1 }));
    for (const s of [-1, 1]) {
      t.push(ribbon(R, [[s * 0.36, 0.3], [s * 0.42, 0.44], [s * 0.72, 0.56]], (k) => 0.018 + 0.05 * Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.8), shade(c.couro, 1.25), 0.006, 0.006)); // lapela
      m.push(pipe([[s * F, -0.02], [s * F, 0.1], [s * F, 0.2], [s * F, 0.3]].map(([a, y]) => at(R, a, y, 0.002)), 0.0042, '#b8bcc4'), pipe([at(R, s * 1.0, 0.11, 0.004), at(R, s * 0.72, 0.17, 0.004)], 0.0036, '#b8bcc4'), pipe([at(R, s * 0.98, 0.4, 0.004), at(R, s * 0.62, 0.42, 0.004)], 0.0034, '#b8bcc4'));
      t.push(ribbon(R, [[s * 1.9, 0.02], [s * 2.0, 0.3], [s * 2.3, 0.46]], 0.007, shade(c.couro, 0.55), 0.001, 0.002));
    }
    t.push(rim(R, 0.44, 0.0026, shade(c.couro, 0.5), 1.8, TAU - 1.8, 0.001));
    t.push(paint(loft([{ y: 0.585, x: 0.09, zf: 0.078, zb: 0.084, cz: -0.008 }, { y: 0.642, x: 0.076, zf: 0.074, zb: 0.074, cz: -0.012 }, { y: 0.646, x: 0.068, zf: 0.066, zb: 0.066, cz: -0.012, c: 0.6 }, { y: 0.6, x: 0.066, zf: 0.06, zb: 0.064, cz: -0.008, c: 0.5 }], 20, { sub: 1, top: false, bot: false }), c.forro));
    return { shirt: c.camisa, pants: c.calca, parts: { torso: { couro: merge(t), metal: merge(m) }, arm: { couro: both((s) => merge([upper(s, c.couro, 0.006), box(0.012, 0.05, 0.075, shade(c.couro, 1.2), s * 0.066, -0.02, 0, 0, 0, s * 0.12)])) },
      elbow: { couro: merge([lower(c.couro, 0.005), cuff(c.forro, -0.254, 0.028, 0.004)]) }, knee: { couro: merge([boots('#1c1715'), foot(1.03, '#241b17')]) } } };
  },

  quimono(c) {
    const R = torso(0.018, 0.02, 0.58, [[-0.17, 0.222, 0.158, 0.17, 0.75], [-0.1, 0.206, 0.148, 0.156], [-0.05, 0.19, 0.136, 0.144]]), t = [], T = c.tecido;
    t.push(wrap(R, T));
    t.push(ribbon(R, [[1.0, 0.585], [0.5, 0.47], [0.0, 0.32], [-0.5, 0.17], [-0.78, 0.07]], 0.05, c.gola, 0.009, 0.006), ribbon(R, [[-1.0, 0.585], [-0.5, 0.47], [-0.06, 0.345]], 0.05, c.gola, 0.004, 0.006)); // gola cruzada
    t.push(patch(R, 0.36, 0.59, (k) => 0.02 + k * 0.62, '#1d1a1a', 0.0025)); t.push(paint(loft([{ y: 0.565, x: 0.108, zf: 0.05, zb: 0.09, cz: -0.012 }, { y: 0.625, x: 0.075, zf: 0.02, zb: 0.07, cz: -0.016 }, { y: 0.628, x: 0.066, zf: 0.016, zb: 0.06, cz: -0.016, c: 0.6 }], 18, { sub: 1, top: false, bot: false }), c.gola));
    // faixa com nó e pontas
    t.push(wrap([[0.03, 0.17, 0.128, 0.132, 0.7], [0.036, 0.179, 0.137, 0.141], [0.088, 0.178, 0.136, 0.14], [0.094, 0.169, 0.127, 0.131, 0.7]], c.faixa, { sub: 1 }), ball(0.026, c.faixa, 0.02, 0.06, 0.145, 1.15, 0.85, 0.7), box(0.034, 0.2, 0.008, c.faixa, -0.005, -0.05, 0.156, -0.05, 0, -0.16), box(0.034, 0.17, 0.008, shade(c.faixa, 0.85), 0.05, -0.035, 0.154, -0.05, 0, 0.22));
    for (const y of [0.06]) t.push(rim(R, y, 0.002, shade(c.faixa, 0.6), 0, TAU, 0.021));
    const wideU = (s) => paint(loft([{ y: -0.32, x: 0.074, z: 0.084, c: 0.8 }, { y: -0.2, x: 0.073, z: 0.082, w: 0.03 }, { y: -0.06, x: 0.071, z: 0.078, w: 0.015 }, { y: 0.0, x: 0.068, z: 0.075, cx: -s * 0.008 }, { y: 0.05, x: 0.046, z: 0.056, cx: -s * 0.024 }], 16, { bot: false }), T);
    const wideL = merge([paint(loft([{ y: -0.15, x: 0.074, zf: 0.078, zb: 0.112, c: 0.55 }, { y: -0.146, x: 0.08, zf: 0.084, zb: 0.12 }, { y: -0.06, x: 0.073, zf: 0.077, zb: 0.096, w: 0.02 }, { y: 0.045, x: 0.067, z: 0.075 }], 18, { bot: false }), T), paint(loft([{ y: -0.156, x: 0.078, zf: 0.082, zb: 0.118, c: 0.8 }, { y: -0.128, x: 0.0815, zf: 0.0855, zb: 0.119 }], 18, { sub: 1, top: false, bot: false }), c.gola)]);
    const calca = paint(loft([{ y: -0.375, x: 0.094, zf: 0.09, zb: 0.1, c: 0.6 }, { y: -0.37, x: 0.1, zf: 0.096, zb: 0.106, w: 0.05 }, { y: -0.2, x: 0.088, zf: 0.084, zb: 0.096, w: 0.04 }, { y: 0.02, x: 0.076, z: 0.086 }], 18, { bot: false }), c.calca);
    return { shirt: T, pants: c.calca, parts: { torso: { tecido: merge(t) }, arm: { tecido: both(wideU) }, elbow: { tecido: wideL }, leg: { tecido: both((s) => thigh(s, c.calca, 0.13)) }, knee: { tecido: merge([calca, foot(1.02, '#1a1718')]) } } };
  },

  terno(c) {
    const T = c.tecido, R = torso(0.014, 0.02, 0.597, [[-0.15, 0.203, 0.142, 0.156, 0.6], [-0.09, 0.193, 0.134, 0.146, 0.9], [-0.04, 0.18, 0.127, 0.135]]), t = [], v = (k) => 0.03 + k * 0.5;
    t.push(wrap(R, T), patch(R, 0.25, 0.594, v, c.camisa, 0.003));
    for (const s of [-1, 1]) { t.push(ribbon(R, [[s * 0.06, 0.235], [s * 0.3, 0.42], [s * 0.56, 0.592]], (k) => 0.012 + 0.052 * Math.sin(Math.min(1, k * 1.1) * Math.PI * 0.72), c.lapela, 0.006, 0.005)); t.push(ribbon(R, [[s * 0.62, 0.06], [s * 1.12, 0.065]], 0.024, shade(T, 0.82), 0.004, 0.004)); }
    t.push(ribbon(R, [[0, 0.24], [0, 0.4], [0, 0.565]], (k) => 0.046 - 0.026 * k, c.gravata, 0.007, 0.006), ball(0.018, c.gravata, ...at(R, 0, 0.578, 0.012).toArray(), 1, 0.85, 0.7)); // gravata e nó
    for (const y of [0.2, 0.12]) t.push(ball(0.0085, '#0a0b0f', ...at(R, 0.05, y, 0.004).toArray(), 1, 1, 0.5));
    t.push(ribbon(R, [[0.02, -0.14], [0.05, 0.05], [0.04, 0.24]], 0.005, shade(T, 0.5), 0.0015, 0.0015), box(0.045, 0.014, 0.006, c.camisa, 0.112, 0.418, 0.124, 0, 0.6, 0.06)); // lenço no bolso
    t.push(paint(loft([{ y: 0.59, x: 0.079, zf: 0.07, zb: 0.074, cz: -0.006 }, { y: 0.64, x: 0.064, zf: 0.062, zb: 0.063, cz: -0.008 }, { y: 0.643, x: 0.057, zf: 0.055, zb: 0.056, cz: -0.008, c: 0.7 }], 20, { sub: 1, top: false, bot: false }), c.camisa), paint(loft([{ y: 0.58, x: 0.105, zf: 0.04, zb: 0.09, cz: -0.012 }, { y: 0.626, x: 0.078, zf: 0.0, zb: 0.074, cz: -0.012 }, { y: 0.6, x: 0.1, zf: 0.03, zb: 0.092, cz: -0.014 }], 20, { sub: 1, top: false, bot: false }), c.lapela));
    return { shirt: c.camisa, pants: shade(T, 0.95), parts: { torso: { tecido: merge(t) }, arm: { tecido: both((s) => upper(s, T, 0.004)) }, elbow: { tecido: merge([lower(T, 0.002, -0.235), cuff(c.camisa, -0.252, 0.018, 0), ...both((s) => ball(0.005, '#d8b25a', s * 0.047, -0.222, 0))]) },
      knee: { couro: foot(1.03, (x, y) => (y < -0.46 ? '#0a0808' : '#17110f')) } } };
  },

  sombra(c) {
    const T = c.tecido, R = torso(0.01, -0.05, 0.597), t = [], m = [], f = c.faixa;
    t.push(wrap(R, T), ribbon(R, [[0.9, 0.56], [0.3, 0.4], [-0.35, 0.22], [-1.0, 0.07]], 0.04, f, 0.006, 0.006), ribbon(R, [[Math.PI - 0.9, 0.56], [Math.PI, 0.38], [Math.PI + 0.9, 0.1]], 0.04, f, 0.006, 0.006));
    t.push(wrap([[0.0, 0.158, 0.118, 0.122, 0.7], [0.004, 0.166, 0.126, 0.13], [0.06, 0.166, 0.125, 0.129], [0.064, 0.158, 0.117, 0.121, 0.7]], f, { sub: 1 }));
    for (const a of [1.3, 1.75, -1.3]) t.push(box(0.055, 0.07, 0.034, shade(f, 0.7), Math.sin(a) * 0.182, 0.02, Math.cos(a) * 0.14, 0, a));
    // peitoral de placas pequenas
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) m.push(ribbon(R, [[s * 0.1, 0.46 - i * 0.055], [s * 0.72, 0.475 - i * 0.055]], 0.046, shade(c.metal, 1 - i * 0.12), 0.006, 0.008));
    m.push(box(0.05, 0.036, 0.01, c.metal, 0, 0.032, 0.132));
    // cachecol enrolado no pescoço
    t.push(tone(new THREE.TorusGeometry(0.074, 0.03, 10, 22).rotateX(Math.PI / 2 - 0.16).scale(1.08, 0.95, 1).translate(0, 0.622, -0.004), c.cachecol), tone(new THREE.TorusGeometry(0.082, 0.026, 10, 22).rotateX(Math.PI / 2 + 0.1).scale(1.06, 0.95, 1).translate(0, 0.59, -0.002), shade(c.cachecol, 0.82)));
    // máscara: a parte de baixo da cabeça, um pouco maior
    const h = flat(BODY.head.clone()), p = h.attributes.position, keep = []; for (let i = 0; i < p.count; i += 3) { let ok = true; for (let j = 0; j < 3; j++) if (p.getY(i + j) > 0.083 - Math.max(0, -p.getZ(i + j)) * 0.12 || Math.abs(p.getX(i + j)) > 0.099) ok = false; if (ok) for (let j = 0; j < 3; j++) keep.push(p.getX(i + j) * 1.045, (p.getY(i + j) - 0.05) * 1.03 + 0.05, p.getZ(i + j) * 1.05); }
    const mk = new THREE.BufferGeometry(); mk.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3)); mk.computeVertexNormals(); tone(mk, shade(T, 1.15));
    const wraps = [-0.06, -0.1, -0.14, -0.18, -0.22].map((y, i) => paint(loft([{ y: y - 0.017, x: 0.047 - i * 0.001, z: 0.05 - i * 0.001, c: 0.7 }, { y, x: 0.0535 - i * 0.0022, z: 0.0565 - i * 0.0022 }, { y: y + 0.02, x: 0.05 - i * 0.001, z: 0.053 - i * 0.001, c: 0.8 }], 14, { sub: 1, top: false, bot: false }).rotateZ((i % 2 ? 1 : -1) * 0.07), f));
    const sw = [-0.36, -0.31, -0.26, -0.21, -0.16].map((y, i) => paint(loft([{ y: y - 0.022, x: 0.062, z: 0.068, c: 0.7 }, { y, x: 0.069, zf: 0.07, zb: 0.077 }, { y: y + 0.026, x: 0.066, zf: 0.067, zb: 0.077, c: 0.8 }], 14, { sub: 1, top: false, bot: false }).rotateZ((i % 2 ? 1 : -1) * 0.06), f));
    return { shirt: T, pants: T, parts: { torso: { tecido: merge(t), metal: merge(m) }, head: { tecido: mk }, arm: { tecido: both((s) => upper(s, T, 0.001)), metal: both((s) => ball(0.075, c.metal, s * 0.018, 0.015, 0, 0.9, 0.72, 1.05, 14)) },
      elbow: { tecido: merge([lower(T, -0.002), wraps]), couro: [solid(UNIFORM.glove[0], shade(T, 0.8)), solid(UNIFORM.glove[1], shade(T, 0.8))], metal: merge([ribbon([[-0.24, 0.05, 0.053], [0.0, 0.058, 0.061]], [[0, -0.2], [0, -0.05]], 0.04, c.metal, 0.002, 0.007)]) },
      leg: { tecido: both((s) => merge([thigh(s, T, 0.03), box(0.05, 0.1, 0.03, shade(f, 0.75), s * 0.095, -0.2, 0.0, 0, Math.PI / 2)])) }, knee: { tecido: merge([sw, foot(1.02, '#14151b')]), metal: ball(0.055, c.metal, 0, 0.0, 0.052, 1, 1.15, 0.62) } }, cloth: 'cachecol' };
  },

  sobretudo(c) {
    const T = c.tecido, R = torso(0.024, 0.02, 0.597, [[-0.02, 0.182, 0.142, 0.146, 0.8]]), I = torso(0.008, -0.05, 0.56), t = [], m = [], F = 0.42;
    t.push(wrap(R, T, { a0: F, a1: TAU - F }), wrap(I, c.colete, { a0: -0.75, a1: 0.75, seg: 12 }), patch(I, 0.4, 0.565, (k) => 0.04 + k * 0.34, '#d8d2c4', 0.004));
    for (let i = 0; i < 4; i++) m.push(ball(0.0075, c.metal, ...at(I, 0, 0.36 - i * 0.075, 0.004).toArray(), 1, 1, 0.5));
    for (const s of [-1, 1]) {
      t.push(ribbon(R, [[s * 0.43, 0.06], [s * 0.45, 0.28], [s * 0.56, 0.46], [s * 0.86, 0.585]], (k) => 0.02 + 0.062 * Math.pow(Math.max(0, Math.sin(k * Math.PI * 0.86)), 0.8), shade(T, 1.22), 0.006, 0.008));
      for (const y of [0.13, 0.22]) m.push(ball(0.0095, c.metal, ...at(R, s * 0.72, y, 0.004).toArray(), 1, 1, 0.5));
      // dragona com botão
      t.push(box(0.1, 0.012, 0.05, shade(T, 1.25), s * 0.15, 0.603, -0.004, 0, 0, -s * 0.42)); m.push(ball(0.008, c.metal, s * 0.118, 0.624, -0.004, 1, 0.6, 1));
    }
    // cinto e gola alta
    t.push(wrap([[0.0, 0.176, 0.136, 0.14, 0.6], [0.005, 0.185, 0.145, 0.149], [0.048, 0.184, 0.143, 0.147], [0.053, 0.174, 0.133, 0.137, 0.6]], '#241a16', { sub: 1 })); m.push(rim([[0.02, 0.185, 0.145, 0.149], [0.03, 0.185, 0.145, 0.149]], 0.026, 0.001, c.metal), box(0.056, 0.05, 0.008, c.metal, 0, 0.026, 0.147)); t.push(box(0.036, 0.03, 0.01, '#241a16', 0, 0.026, 0.148));
    const gola = loft([{ y: 0.575, x: 0.118, zf: 0.075, zb: 0.1, cz: -0.012 }, { y: 0.63, x: 0.1, zf: 0.06, zb: 0.1, cz: -0.018 }, { y: 0.69, x: 0.108, zf: 0.05, zb: 0.112, cz: -0.022 }, { y: 0.694, x: 0.1, zf: 0.045, zb: 0.104, cz: -0.022, c: 0.7 }, { y: 0.61, x: 0.082, zf: 0.05, zb: 0.084, cz: -0.012, c: 0.45 }], 26, { sub: 2, top: false, bot: false });
    { const p = gola.attributes.position, d = gola.index.array, k = []; for (let i = 0; i < d.length; i += 3) { let z = 0, y = 0; for (let j = 0; j < 3; j++) { z += p.getZ(d[i + j]) / 3; y += p.getY(d[i + j]) / 3; } if (z < 0.055 - Math.max(0, y - 0.6) * 0.75) k.push(d[i], d[i + 1], d[i + 2]); } gola.setIndex(k); gola.computeVertexNormals(); } t.push(paint(gola, shade(T, 1.1)));
    return { shirt: c.colete, pants: c.calca, parts: { torso: { tecido: merge(t), metal: merge(m) }, arm: { tecido: both((s) => upper(s, T, 0.01)) }, elbow: { tecido: merge([lower(T, 0.009), cuff(shade(T, 1.25), -0.252, 0.062, 0.011)]), couro: [solid(UNIFORM.glove[0], '#1a1413'), solid(UNIFORM.glove[1], '#1a1413')] },
      knee: { couro: merge([boots('#1a1413'), foot(1.03, '#1f1714')]) } }, cloth: 'cauda' };
  },

  armadura(c) {
    const P = c.placa, D = c.escuro, O = c.ouro, t = [], g = [];
    // peitoral
    const R = [[0.225, 0.168, 0.124, 0.126, 0.75], [0.25, 0.174, 0.135, 0.13], [0.31, 0.186, 0.152, 0.136], [0.385, 0.202, 0.166, 0.142], [0.45, 0.209, 0.164, 0.144], [0.51, 0.204, 0.143, 0.134], [0.56, 0.176, 0.112, 0.115, 1, -0.003], [0.592, 0.13, 0.09, 0.092, 0.9, -0.005]];
    t.push(wrap(R, P, { seg: 32 }), rim(R, 0.228, 0.0055, O, 0, TAU, 0.002));
    // quilha do peito, frisos dourados e o sol gravado
    t.push(ribbon(R, [[0, 0.24], [0, 0.36]], 0.012, shade(P, 1.1), 0.0, 0.01));
    for (const s of [-1, 1]) {
      t.push(ribbon(R, [[s * 0.12, 0.262], [s * 0.62, 0.3], [s * 1.12, 0.4], [s * 1.3, 0.5]], 0.0085, O, 0.002, 0.004), ribbon(R, [[s * 0.2, 0.545], [s * 0.7, 0.5], [s * 1.18, 0.51]], 0.0085, O, 0.002, 0.004), ribbon(R, [[s * 0.08, 0.3], [s * 0.42, 0.335], [s * 0.78, 0.42]], 0.005, shade(D, 0.8), 0.001, 0.002));
      t.push(ribbon(R, [[s * 1.75, 0.26], [s * 1.9, 0.4], [s * 2.3, 0.52]], 0.0085, O, 0.002, 0.004)); }
    { const cy = 0.435, on = (dx, dy, off) => { const r = ringAt(R, cy + dy); return onRing(r, Math.asin(Math.max(-1, Math.min(1, dx / r[1]))), off); };
      const pos = [], tri = (a, b, d) => pos.push(...a.toArray(), ...b.toArray(), ...d.toArray());
      for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, L = i % 2 ? 0.052 : 0.082, w = i % 2 ? 0.13 : 0.17, A = on(Math.sin(a - w) * 0.03, Math.cos(a - w) * 0.03, 0.003), B = on(Math.sin(a + w) * 0.03, Math.cos(a + w) * 0.03, 0.003), T = on(Math.sin(a) * L, Math.cos(a) * L, 0.003), M = on(Math.sin(a) * 0.036, Math.cos(a) * 0.036, 0.011); tri(A, M, T); tri(M, B, T); }
      const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); s.computeVertexNormals(); t.push(tone(s, O));
      const q = at(R, 0, cy, 0.004); t.push(tone(new THREE.TorusGeometry(0.029, 0.0062, 8, 24).translate(q.x, q.y, q.z), O)); g.push(ball(0.024, '#ffffff', q.x, q.y, q.z - 0.002, 1, 1, 0.55, 16)); }
    // barriga em lâminas que se sobrepõem
    for (let i = 0; i < 4; i++) { const y = 0.225 - i * 0.05, k = i * 0.003; const L = [[y - 0.048, 0.166 + k, 0.125 + k, 0.125 + k, 0.62], [y - 0.044, 0.169 + k, 0.128 + k, 0.128 + k], [y + 0.016, 0.158 + k, 0.117 + k, 0.118 + k, 0.8]]; t.push(wrap(L, i % 2 ? shade(D, 1.12) : D, { sub: 1, seg: 28 }), rim(L, y - 0.045, 0.0026, O, 0, TAU, 0.001)); }
    // gorjal
    { const L = [[0.578, 0.128, 0.094, 0.1, 0.8, -0.006], [0.606, 0.092, 0.082, 0.082, 1, -0.006], [0.64, 0.077, 0.075, 0.073, 1, -0.006], [0.654, 0.081, 0.079, 0.079, 1, -0.008]]; t.push(wrap(L, P), rim(L, 0.654, 0.0048, O), rim(L, 0.606, 0.0032, O, 0, TAU, 0.001)); }
    // cinto e saiote de placas
    { const L = [[-0.004, 0.17, 0.129, 0.132, 0.6], [0.0, 0.18, 0.139, 0.142], [0.042, 0.179, 0.138, 0.141], [0.046, 0.169, 0.128, 0.131, 0.6]]; t.push(wrap(L, '#2a1c16', { sub: 1 }), rim(L, 0.002, 0.0034, O), rim(L, 0.041, 0.0034, O)); }
    t.push(tone(new THREE.CylinderGeometry(0.034, 0.034, 0.012, 6).rotateX(Math.PI / 2).translate(0, 0.021, 0.143), O), tone(new THREE.TorusGeometry(0.03, 0.004, 6, 6).translate(0, 0.021, 0.15), shade(O, 1.2))); g.push(ball(0.017, '#ffffff', 0, 0.021, 0.149, 1, 1, 0.5));
    for (const [a0, a1, y1] of [[0.1, 0.84, -0.1], [0.92, 2.02, -0.185], [2.1, 3.06, -0.135]]) for (const s of [-1, 1]) for (let i = 1; i >= 0; i--) {
      const yb = lerp(0.0, y1, (i + 1) / 2), L = [[yb, 0.206 + i * 0.016 + 0.006, 0.15 + i * 0.013 + 0.006, 0.156 + i * 0.013 + 0.006], [yb + 0.03, 0.2 + i * 0.015, 0.146 + i * 0.012, 0.152 + i * 0.012], [yb + 0.075, 0.178 + i * 0.014, 0.131 + i * 0.012, 0.135 + i * 0.012, 0.7]], A = s > 0 ? [a0, a1] : [-a1, -a0];
      t.push(wrap(L, i ? D : P, { a0: A[0], a1: A[1], seg: 10, sub: 2 }), rim(L, yb, 0.0036, O, A[0], A[1])); }

    // ombreiras: três conchas com bico para fora e aba junto ao pescoço
    const dome = (s, r, sy, y, x, col, tip) => { const G = new THREE.SphereGeometry(r, 26, 12, 0, TAU, 0, 1.62), p = G.attributes.position; for (let i = 0; i < p.count; i++) { let X = p.getX(i), Y = p.getY(i) * sy, Z = p.getZ(i); const o = Math.max(0, X * s / r), k = Math.pow(o, 3) * (1 - Math.min(1, Math.abs(Z) / r)); X += s * k * tip; Y += k * tip * 0.25; p.setXYZ(i, X, Y, Z * 1.08); } G.computeVertexNormals(); G.translate(s * x, y, 0).rotateZ(-s * 0.22); return tone(G, col); };
    const lip = (s, r, sy, y, x, tip) => { const l = []; for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; let X = Math.cos(a) * r * Math.sin(1.62), Y = Math.cos(1.62) * r * sy, Z = Math.sin(a) * r; const o = Math.max(0, X * s / r), k = Math.pow(o, 3) * (1 - Math.min(1, Math.abs(Z) / r)); l.push(new V(X + s * k * tip, Y + k * tip * 0.25, Z * 1.08).add(new V(s * x, y, 0)).applyAxisAngle(new V(0, 0, 1), -s * 0.22)); } return pipe(l, 0.0045, O, true, 40); };
    const arm = both((s) => { const l = [];
      for (const [r, sy, y, x, col, tip] of [[0.088, 0.9, -0.085, 0.006, D, 0.012], [0.099, 0.92, -0.045, 0.01, shade(P, 0.9), 0.024], [0.112, 0.86, 0.0, 0.012, P, 0.04]]) l.push(dome(s, r, sy, y, x, col, tip), lip(s, r, sy, y, x, tip));
      l.push(ribbon([[-0.3, 0.07, 0.074], [0.0, 0.072, 0.076]], [[s * 0.9, -0.14], [s * 1.57, -0.2], [s * 2.2, -0.14]], 0.006, O, 0.0, 0.003), paint(loft([{ y: -0.262, x: 0.063, z: 0.067, c: 0.7 }, { y: -0.256, x: 0.068, z: 0.072 }, { y: -0.13, x: 0.069, z: 0.074 }, { y: -0.08, x: 0.07, z: 0.075 }], 18, { sub: 1, top: false, bot: false }), D)); return merge(l); });
    const armG = both((s) => ball(0.014, '#ffffff', s * 0.098, 0.058, 0, 0.7, 1, 1));
    // cotoveleira, braçal e manopla
    const el = both((s) => { const B = [[-0.262, 0.056, 0.06, 0.06, 0.8], [-0.25, 0.054, 0.058, 0.058], [-0.2, 0.0475, 0.0515, 0.0515], [-0.09, 0.0585, 0.062, 0.062], [-0.045, 0.06, 0.064, 0.064, 0.8]]; return merge([wrap(B, P, { seg: 18 }), rim(B, -0.258, 0.0038, O), rim(B, -0.05, 0.0034, O), ribbon(B, [[s * 1.57, -0.23], [s * 1.57, -0.07]], (k) => 0.008 + 0.018 * Math.sin(k * Math.PI), O, 0.0, 0.005), ball(0.064, D, 0, 0.0, -0.006, 0.98, 0.86, 1.05, 16), tone(new THREE.CylinderGeometry(0.03, 0.036, 0.012, 14).rotateZ(-s * Math.PI / 2).translate(s * 0.063, 0, -0.004), O), tone(new THREE.ConeGeometry(0.02, 0.05, 6).rotateX(-Math.PI / 2 - 0.3).translate(0, 0.012, -0.083), P),
      paint(UNIFORM.glove[s < 0 ? 0 : 1].clone(), () => '#ffffff'), box(0.014, 0.05, 0.062, P, s * 0.021, -0.292, 0.0, 0, 0, s * 0.04), box(0.012, 0.014, 0.066, O, s * 0.024, -0.322, 0, 0, 0, s * 0.04)]); });
    // pernas: coxote, joelheira, greva e sapato de aço
    const C = [[-0.385, 0.071, 0.079, 0.079, 0.7], [-0.37, 0.0755, 0.084, 0.083], [-0.25, 0.088, 0.096, 0.094], [-0.19, 0.094, 0.102, 0.099], [-0.165, 0.095, 0.104, 0.101, 0.8]];
    const leg = both((s) => merge([wrap(C, P, { a0: s * 0.45 - 1.75, a1: s * 0.45 + 1.75, seg: 20 }), rim(C, -0.38, 0.0036, O, s * 0.45 - 1.75, s * 0.45 + 1.75), ribbon(C, [[s * 0.2, -0.18], [s * 0.75, -0.25], [s * 0.2, -0.35]], 0.0075, O, 0.001, 0.003)]));
    const K = [[-0.408, 0.07, 0.076, 0.074, 0.8], [-0.39, 0.0665, 0.07, 0.07], [-0.32, 0.064, 0.068, 0.0705], [-0.2, 0.0685, 0.073, 0.084], [-0.1, 0.0725, 0.082, 0.085], [-0.06, 0.071, 0.083, 0.08, 0.8]];
    const knee = merge([wrap(K, P), rim(K, -0.404, 0.0038, O), rim(K, -0.066, 0.0034, O), ribbon(K, [[0, -0.38], [0, -0.09]], (k) => 0.01 + 0.006 * k, shade(P, 1.12), 0.0, 0.011), ribbon(K, [[-0.8, -0.1], [0, -0.17], [0.8, -0.1]], 0.007, O, 0.001, 0.003), ball(0.076, D, 0, 0.0, 0.012, 0.92, 0.95, 0.95, 16),
      tone(new THREE.ConeGeometry(0.044, 0.07, 4).rotateY(Math.PI / 4).scale(1, 1, 0.55).rotateX(0.35).translate(0, 0.05, 0.074), P), tone(new THREE.TorusGeometry(0.034, 0.0045, 6, 18).translate(0, 0.0, 0.082), O), ...[-1, 1].map((s) => tone(new THREE.CylinderGeometry(0.026, 0.034, 0.014, 12).rotateZ(-s * Math.PI / 2).translate(s * 0.07, 0, 0.0), O)),
      foot(1.12, (x, y, z) => (y < -0.468 ? '#2a2c34' : z > 0.14 ? O : D)), ...[0.05, 0.1].map((z) => tone(new THREE.TorusGeometry(0.05, 0.0035, 5, 12, Math.PI).scale(1.12, 0.78 - z * 2.4, 1).translate(0, -0.452, z), O))]);
    return { shirt: c.malha, pants: c.malha, parts: { torso: { metal: merge(t), brilho: merge(g) }, arm: { metal: arm, brilho: armG }, elbow: { metal: el }, leg: { metal: leg }, knee: { metal: knee, brilho: ball(0.02, '#ffffff', 0, 0, 0.08, 1, 1, 0.5) } }, gema: c.gema };
  },

  // Armadura do Eclipse: placas foscas de quina viva, sem espinhos, gola de penas e um anel de luz no peito
  eclipse(c) {
    const P = c.placa, D = c.escuro, A = c.aco, t = [], m = [], g = [], HI = shade(P, 3.6);
    const R = [[0.215, 0.164, 0.121, 0.124, 0.75], [0.25, 0.172, 0.132, 0.13], [0.31, 0.187, 0.15, 0.137], [0.385, 0.204, 0.165, 0.143], [0.45, 0.211, 0.163, 0.145], [0.51, 0.206, 0.143, 0.135], [0.56, 0.177, 0.112, 0.116, 1, -0.003], [0.592, 0.13, 0.09, 0.092, 0.9, -0.005]];
    t.push(wrap(R, D, { seg: 32 }));
    // peitoral: duas placas em asa, costelas em lâmina e quilha
    for (const s of [-1, 1]) {
      const two = (f, k) => (v) => s * f(v) * k;
      t.push(slab(R, 0.372, 0.552, two((v) => (v < 0.45 ? lerp(0.62, 0.4, v / 0.45) : lerp(0.4, 0.1, (v - 0.45) / 0.55)), 1), two((v) => 1.44 - 0.4 * Math.pow(v, 2.2), 1), P, HI, 0.004, 0.015));
      t.push(slab(R, 0.315, 0.363, two((v) => lerp(0.62, 0.42, v), 1), two((v) => lerp(1.3, 1.46, v), 1), P, HI, 0.003, 0.011));
      t.push(slab(R, 0.262, 0.306, two((v) => lerp(0.8, 0.68, v), 1), two((v) => lerp(1.2, 1.36, v), 1), P, HI, 0.003, 0.01));
      t.push(slab(R, 0.27, 0.55, two((v) => lerp(1.72, 1.85, v), 1), two((v) => lerp(2.75, 2.95, v), 1), P, HI, 0.003, 0.011));
      m.push(ribbon(R, [[s * 0.33, 0.367], [s * 0.9, 0.369], [s * 1.44, 0.374]], 0.006, A, 0.004, 0.006));
      g.push(ribbon(R, [[s * 0.5, 0.311], [s * 0.9, 0.3105], [s * 1.4, 0.31]], (k) => 0.006 * (1 - k), '#ffffff', 0.004, 0.003)); }
    t.push(slab(R, 0.23, 0.385, (v) => -0.02 - 0.46 * v, (v) => 0.02 + 0.46 * v, P, HI, 0.004, 0.017));
    // o eclipse: disco negro, anel de luz e a coroa de raios de aço
    { const cy = 0.45, on = (dx, dy, off) => { const r = ringAt(R, cy + dy); return onRing(r, Math.asin(Math.max(-1, Math.min(1, dx / r[1]))), off); }, pos = [], tri = (...l) => l.forEach((v) => pos.push(v.x, v.y, v.z));
      for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, L = i % 8 === 0 ? 0.108 : i % 4 === 0 ? 0.088 : i % 2 ? 0.05 : 0.066, w = i % 2 ? 0.1 : 0.15, q = (an, r, o) => on(Math.sin(an) * r, Math.cos(an) * r, o); const X = q(a - w, 0.035, 0.016), Y = q(a + w, 0.035, 0.016), T = q(a, L, 0.017), M = q(a, 0.04, 0.028); tri(X, M, T); tri(M, Y, T); }
      const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.computeVertexNormals(); m.push(tone(b, A));
      const q = at(R, 0, cy, 0.019); m.push(tone(new THREE.TorusGeometry(0.038, 0.0052, 8, 28).translate(q.x, q.y, q.z), shade(A, 0.8))); g.push(tone(new THREE.TorusGeometry(0.0305, 0.0046, 8, 28).translate(q.x, q.y, q.z + 0.001), '#ffffff')); t.push(ball(0.028, shade(D, 0.5), q.x, q.y, q.z - 0.002, 1, 1, 0.42, 18)); }
    // barriga: lâminas em bico
    for (let i = 0; i < 4; i++) { const y = 0.222 - i * 0.05, k = i * 0.003, L = [[y - 0.05, 0.167 + k, 0.126 + k, 0.126 + k, 0.55], [y - 0.044, 0.169 + k, 0.128 + k, 0.128 + k], [y + 0.016, 0.158 + k, 0.117 + k, 0.118 + k, 0.7]]; t.push(wrap(L, i % 2 ? shade(D, 1.25) : D, { sub: 1, seg: 28 }), ...[-1, 1].map((s) => slab(L, y - 0.043, y + 0.0, (v) => s * (0.03 + 0.05 * v), (v) => s * (0.72 + 0.1 * v), P, HI, 0.001, 0.008)), ...[-1, 1].map((s) => slab(L, y - 0.043, y - 0.004, (v) => s * (0.86 + 0.1 * v), (v) => s * (1.7 + 0.1 * v), shade(D, 1.5), HI, 0.0, 0.006))); }
    // gola alta em lâminas, aberta na frente
    const gola = (r0, r1, h, a0, k) => skin((u, v) => { const a = lerp(a0, TAU - a0, u), b = Math.sin(u * Math.PI), H = h * (0.45 + 0.55 * Math.pow(b, 0.6)) * (1 + 0.1 * Math.abs(Math.sin(u * Math.PI * 5))); const r = lerp(r0, r1, v * v * 0.5 + v * 0.5); return [Math.sin(a) * r * 1.08, 0.588 + H * v, Math.cos(a) * r - 0.006 - 0.012 * v * b]; }, 40, 5, (u, v) => shade(k, 0.75 + v * 0.7));
    t.push(gola(0.094, 0.128, 0.115, 0.62, P), gola(0.088, 0.112, 0.08, 0.42, D), wrap([[0.575, 0.13, 0.096, 0.102, 0.8, -0.006], [0.603, 0.094, 0.084, 0.084, 1, -0.006], [0.634, 0.078, 0.076, 0.074, 1, -0.006]], D));
    // penas negras por cima do começo da capa
    for (const [n, y, r, L, out, w] of [[15, 0.545, 0.15, 0.15, 0.62, 0.056], [14, 0.572, 0.125, 0.13, 0.78, 0.053], [11, 0.596, 0.098, 0.1, 0.95, 0.048]]) for (let i = 0; i < n; i++) {
      const u = i / (n - 1), a = lerp(1.62, TAU - 1.62, u), j = Math.sin(i * 12.9 + n) * 0.5 + 0.5, sx = Math.sin(a), cz = Math.cos(a), l = L * (0.82 + 0.3 * j), p0 = new V(sx * r * 1.32, y, cz * r - 0.004), d = new V(sx * out, -0.55 - 0.25 * j, cz * out).normalize();
      t.push(blade(p0, p0.clone().addScaledVector(d, l), new V(sx, 0.6, cz).normalize(), 0.022, w, 0.005, j > 0.5 ? shade(D, 1.35) : shade(P, 0.9), 0.62)); }
    // cinto e saiote de placas em ponta
    { const L = [[-0.004, 0.17, 0.129, 0.132, 0.6], [0.0, 0.18, 0.139, 0.142], [0.042, 0.179, 0.138, 0.141], [0.046, 0.169, 0.128, 0.131, 0.6]]; t.push(wrap(L, shade(D, 0.8), { sub: 1 })); m.push(rim(L, 0.002, 0.003, A), rim(L, 0.041, 0.003, A), tone(new THREE.TorusGeometry(0.027, 0.0055, 6, 6).translate(0, 0.021, 0.147), A)); g.push(tone(new THREE.OctahedronGeometry(0.017).scale(0.75, 1.15, 0.5).translate(0, 0.021, 0.149), '#ffffff')); }
    const SK = [[-0.26, 0.232, 0.172, 0.182], [-0.15, 0.216, 0.16, 0.168], [-0.06, 0.196, 0.147, 0.152], [0.01, 0.178, 0.135, 0.139]];
    for (const s of [-1, 1]) for (const [a0, a1, y1, lo] of [[0.12, 0.8, -0.13, 0.0], [0.86, 1.98, -0.215, 0.0], [2.05, 3.05, -0.17, 0.0]]) for (const k of [0, 1]) {
      const y0 = k ? 0.008 : y1 * 0.42, yb = k ? y1 * 0.52 : y1, mid = (a0 + a1) / 2, h = (a1 - a0) / 2;
      const half = (v) => h * (v < 0.3 ? 0.05 + 0.95 * v / 0.3 : 1); // ponta embaixo
      t.push(slab(SK, yb, y0, (v) => s * (mid - half(v)), (v) => s * (mid + half(v)), k ? P : shade(D, 1.3), HI, k ? 0.012 : 0.002, 0.009)); }

    // ombreiras: três cascos de quina viva com uma faixa em relevo por cima
    const casco = (s, r, sy, y, x, col, tip, up, drop) => { const f = (u, th) => { const a = u * TAU; let X = Math.cos(a) * r * Math.sin(th), Z = Math.sin(a) * r * Math.sin(th), Y = Math.cos(th) * r * sy; const o = Math.max(0, X * s / r), z = Math.min(1, Math.abs(Z) / r), k = Math.pow(o, 2.4) * Math.pow(1 - z, 1.5); X += s * k * tip; Y += k * up + Math.pow(1 - z, 2) * r * 0.24 - drop * Math.pow(o, 2) * (th > 1.2 ? (th - 1.2) / 0.45 : 0) * (1 - z); return new V(X + s * x, Y + y, Z * 1.1).applyAxisAngle(new V(0, 0, 1), -s * 0.2); };
      const l = []; for (let i = 0; i < 28; i++) l.push(f(i / 28, 1.65)); const band = (w, h) => (u, v) => { const th = 0.42 + v * 1.22, d = (u - 0.5) * 2; return f((s > 0 ? 1 : 0.5) + Math.asin(d * w * 5.2 / Math.sin(th)) / TAU, th).add(new V(s * 0.5, 0.86, 0).multiplyScalar(h * (Math.abs(d) > 0.96 ? -0.4 : 1))); };
      const crest = [skin((u, v) => band(0.062, 0.009)(u, v), 10, 10, (u) => (u < 0.15 || u > 0.85 ? HI : col))];
      return [merge([crest, facet(skin((u, v) => f(u, 0.02 + v * 1.63), 16, 5, (u, v) => shade(col, v > 0.95 ? 2.6 : 0.9 + 0.5 * v)))]), pipe(l, 0.0036, A, true, 44)]; };
    const armP = [], armM = []; for (const s of [-1, 1]) { const f = [], a = [];
      for (const q of [[0.09, 0.9, -0.095, 0.006, shade(D, 1.2), 0.01, 0.0, 0.022], [0.103, 0.92, -0.05, 0.01, P, 0.02, 0.004, 0.02], [0.118, 0.84, 0.002, 0.012, P, 0.03, 0.012, 0.0]]) { const [x, y] = casco(s, ...q); f.push(x); a.push(y); }
      f.push(paint(loft([{ y: -0.262, x: 0.063, z: 0.067, c: 0.7 }, { y: -0.256, x: 0.068, z: 0.072 }, { y: -0.13, x: 0.069, z: 0.074 }, { y: -0.08, x: 0.07, z: 0.075 }], 18, { sub: 1, top: false, bot: false }), shade(D, 1.15)));
      const U = [[-0.26, 0.068, 0.072], [-0.12, 0.069, 0.074]]; f.push(slab(U, -0.255, -0.15, () => s * 0.75, () => s * 2.4, P, HI, 0.002, 0.008)); armP.push(merge(f)); armM.push(merge(a)); }
    // antebraço: braçal liso
    const B = [[-0.262, 0.056, 0.06, 0.06, 0.8], [-0.25, 0.054, 0.058, 0.058], [-0.2, 0.0475, 0.0515, 0.0515], [-0.09, 0.0585, 0.062, 0.062], [-0.045, 0.06, 0.064, 0.064, 0.8]];
    const elP = both((s) => merge([lower(c.malha, -0.0015, -0.2), wrap(B, D, { seg: 18 }), slab(B, -0.255, -0.05, (v) => s * (0.55 - 0.15 * v), (v) => s * (2.6 + 0.15 * v), P, HI, 0.002, 0.008), ball(0.063, D, 0, 0, -0.006, 0.98, 0.86, 1.05, 16), paint(UNIFORM.glove[s < 0 ? 0 : 1].clone(), () => shade(D, 1.1)), box(0.014, 0.05, 0.062, P, s * 0.021, -0.292, 0.0, 0, 0, s * 0.04)]));
    const elM = both((s) => merge([rim(B, -0.258, 0.0032, A), rim(B, -0.05, 0.003, A), box(0.012, 0.012, 0.066, A, s * 0.024, -0.322, 0, 0, 0, s * 0.04)])), elG = both((s) => ribbon(B, [[s * 1.0, -0.235], [s * 1.0, -0.07]], (k) => 0.008 * Math.sin(k * Math.PI), '#ffffff', 0.0125, 0.002));
    // pernas
    const C = [[-0.385, 0.071, 0.079, 0.079, 0.7], [-0.37, 0.0755, 0.084, 0.083], [-0.25, 0.088, 0.096, 0.094], [-0.19, 0.094, 0.102, 0.099], [-0.165, 0.095, 0.104, 0.101, 0.8]];
    const legP = both((s) => merge([wrap(C, D, { a0: s * 0.45 - 1.75, a1: s * 0.45 + 1.75, seg: 20 }), slab(C, -0.372, -0.18, (v) => s * 0.3 - (0.25 + 0.55 * v), (v) => s * 0.3 + (0.25 + 0.55 * v), P, HI, 0.002, 0.009), slab(C, -0.36, -0.2, () => s * 1.28, () => s * 2.05, P, HI, 0.002, 0.007)])), legM = both((s) => rim(C, -0.38, 0.0032, A, s * 0.45 - 1.75, s * 0.45 + 1.75));
    const K = [[-0.408, 0.07, 0.076, 0.074, 0.8], [-0.39, 0.0665, 0.07, 0.07], [-0.32, 0.064, 0.068, 0.0705], [-0.2, 0.0685, 0.073, 0.084], [-0.1, 0.0725, 0.082, 0.085], [-0.06, 0.071, 0.083, 0.08, 0.8]];
    const kneeP = merge([wrap(K, D), slab(K, -0.392, -0.085, (v) => -(0.32 + 0.45 * v), (v) => 0.32 + 0.45 * v, P, HI, 0.002, 0.012), ...[-1, 1].map((s) => slab(K, -0.38, -0.11, () => s * 1.15, () => s * 2.5, P, HI, 0.002, 0.007)), ball(0.075, D, 0, 0, 0.012, 0.92, 0.95, 0.95, 16),
      paint(new THREE.SphereGeometry(0.05, 10, 6, 0, TAU, 0, 1.5).rotateX(Math.PI / 2).scale(1.1, 1.2, 0.62).translate(0, 0.004, 0.062), P),
      foot(1.12, (x, y, z) => (y < -0.468 ? '#0c0d10' : z > 0.13 ? P : D))]);
    const kneeM = merge([rim(K, -0.404, 0.0034, A), rim(K, -0.066, 0.003, A), ...[0.05, 0.1].map((z) => tone(new THREE.TorusGeometry(0.05, 0.003, 5, 12, Math.PI).scale(1.12, 0.78 - z * 2.4, 1).translate(0, -0.452, z), A))]);
    return { shirt: c.malha, pants: c.malha, parts: { torso: { fosco: merge(t), aco: merge(m), brilho: merge(g) }, arm: { fosco: armP, aco: armM }, elbow: { fosco: elP, aco: elM, brilho: elG }, leg: { fosco: legP, aco: legM }, knee: { fosco: kneeP, aco: kneeM, brilho: ribbon(K, [[0, -0.33], [0, -0.13]], (k) => 0.009 * Math.sin(k * Math.PI), '#ffffff', 0.0172, 0.002) } }, gema: c.gema };
  },
};
