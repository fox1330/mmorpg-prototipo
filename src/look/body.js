import * as THREE from 'three';
import { keepShader } from './keep-shader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------------------
// Corpo dos personagens (jogador, NPCs, bandidos): malhas lisas feitas por anéis, cabeça estilo anime com o
// rosto pintado em textura, cabelo em mechas e uniforme. Só GEOMETRIA e materiais: quem monta o boneco é
// buildModel (src/player.js), com as mesmas juntas e medidas de antes (animações e armas não mudam).
//   BODY            geometrias prontas (cópia única para todo mundo)
//   faceMaterial()  rosto: cor do material = cor dos olhos
//   hairGeo(estilo) cabelo; hairMaterial()
//   UNIFORM         peças do uniforme do jogador por junta: { torso, torsoGold, glove(lado), boot }
// ---------------------------------------------------------------------------
const DRAW = typeof HTMLCanvasElement !== 'undefined'; // servidor: sem textura
const HEAD_Y = 0.11, R = 0.108;
const V = THREE.Vector3, lerp = (a, b, t) => a + (b - a) * t, sst = THREE.MathUtils.smoothstep;
const rngOf = (s) => { s = s * 7919 + 17; const f = () => (s = (s * 16807) % 2147483647) / 2147483647; f(); f(); return f; };

// superfície por anéis (de baixo para cima): { y, x, z | zf/zb (frente/costas), cx, cz, c: tom 0..1, w: rugas, h: canto vivo }
export function loft(rings, seg = 14, { sub = 3, sq = 2.25, top = true, bot = true } = {}) {
  const K = ['y', 'x', 'zf', 'zb', 'cx', 'cz', 'c', 'w'];
  const L = rings.map((r) => ({ y: r.y, x: r.x, zf: r.zf ?? r.z ?? r.x, zb: r.zb ?? r.z ?? r.x, cx: r.cx || 0, cz: r.cz || 0, c: r.c ?? 1, w: r.w || 0, h: r.h }));
  const out = [];
  for (let i = 0; i < L.length - 1; i++) {
    const a = L[i], b = L[i + 1], p = L[i - 1] && !a.h ? L[i - 1] : a, n = L[i + 2] && !b.h ? L[i + 2] : b, S = Math.abs(b.y - a.y) < 0.012 ? 1 : sub;
    for (let k = 0; k < S; k++) { const t = k / S, o = {}; for (const q of K) { const m0 = (b[q] - p[q]) / 2, m1 = (n[q] - a[q]) / 2, t2 = t * t, t3 = t2 * t; o[q] = q === 'c' || q === 'w' ? lerp(a[q], b[q], t) : (2 * t3 - 3 * t2 + 1) * a[q] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * b[q] + (t3 - t2) * m1; } out.push(o); }
  }
  out.push(L[L.length - 1]);
  const pos = [], col = [], ix = [], e = 2 / sq;
  for (const o of out) for (let j = 0; j < seg; j++) {
    const a = (j / seg) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), k = 1 + o.w * Math.sin(a * 5 + o.y * 60) * Math.sin(a * 3 - o.y * 38);
    pos.push(o.cx + Math.sign(s) * Math.pow(Math.abs(s), e) * o.x * k, o.y, o.cz + Math.sign(c) * Math.pow(Math.abs(c), e) * (c > 0 ? o.zf : o.zb) * k);
    col.push(o.c, o.c, o.c);
  }
  for (let i = 0; i < out.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg; ix.push(a, b, a + seg, b, b + seg, a + seg); }
  const capAt = (i, up) => { const o = out[i], n = pos.length / 3; pos.push(o.cx, o.y, o.cz + (o.zf - o.zb) / 2); col.push(o.c, o.c, o.c); for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg; up ? ix.push(a, b, n) : ix.push(b, a, n); } };
  if (top) capAt(out.length - 1, true); if (bot) capAt(0, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(ix); g.computeVertexNormals();
  return g;
}
export function tone(g, c = 1) { // cor por vértice numa geometria pronta (c = número ou '#cor')
  const n = g.attributes.position.count, a = new Float32Array(n * 3), k = typeof c === 'number' ? { r: c, g: c, b: c } : new THREE.Color(c);
  for (let i = 0; i < n; i++) { a[i * 3] = k.r; a[i * 3 + 1] = k.g; a[i * 3 + 2] = k.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g;
}
const merge = (l) => mergeGeometries(l.map((g) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); return g; }));
const boxT = (w, h, d, c, x, y, z, rx = 0, ry = 0, rz = 0) => tone(new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z), c);

// ---------- cabeça ----------
const bump = (dx, dy, sx, sy) => Math.exp(-((dx / sx) ** 2 + (dy / sy) ** 2));
function headPoint(d, k = 1, out = new V()) {
  let x = d.x * 0.93, y = d.y * 1.1, z = d.z * (d.z > 0 ? 0.97 : 1.06);
  if (d.y < 0) { const t = -d.y, f = Math.max(d.z, 0); x *= 1 - 0.5 * Math.pow(t, 1.7); z *= d.z > 0 ? 1 - 0.16 * t * t : 1 - 0.62 * Math.pow(t, 1.15); y *= 1 + 0.1 * f + 0.02; z += 0.1 * t * t; }
  if (d.z > 0) z += 0.13 * bump(d.x, d.y + 0.2, 0.085, 0.13) - 0.035 * (bump(d.x - 0.36, d.y + 0.02, 0.2, 0.16) + bump(d.x + 0.36, d.y + 0.02, 0.2, 0.16)) + 0.03 * bump(d.x, d.y + 0.52, 0.18, 0.07);
  return out.set(x * R * k, HEAD_Y + y * R * k, z * R * k);
}
const dirOf = (a, b, out = new V()) => out.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b));
function headGeo() {
  const g = new THREE.SphereGeometry(1, 36, 28), p = g.attributes.position, d = new V(), q = new V();
  for (let i = 0; i < p.count; i++) { d.fromBufferAttribute(p, i).normalize(); headPoint(d, 1, q); p.setXYZ(i, q.x, q.y, q.z); }
  g.computeVertexNormals(); tone(g);
  const ears = [-1, 1].map((s) => tone(new THREE.SphereGeometry(0.026, 10, 8).scale(0.42, 1.15, 0.75).rotateY(s * 0.35).translate(s * 0.1, HEAD_Y - 0.008, -0.008), 0.95));
  return merge([g, ...ears]);
}
const FA = 1.15, FB0 = -0.95, FB1 = 0.55; // pedaço do rosto que recebe a pintura
function faceGeo() {
  const NX = 22, NY = 16, pos = [], uv = [], ix = [], d = new V(), q = new V();
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { headPoint(dirOf(lerp(-FA, FA, i / NX), lerp(FB0, FB1, j / NY), d), 1.006, q); pos.push(q.x, q.y, q.z); uv.push(i / NX, j / NY); }
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i; ix.push(a, a + 1, a + NX + 1, a + 1, a + NX + 2, a + NX + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
// pintura: tons de cinza valem como estão; o que é vermelho (r > g) recebe a cor dos olhos
let faceT = null;
function faceTex() {
  if (faceT) return faceT;
  const W = 1024, S = W / (2 * FA), H = Math.round((FB1 - FB0) * S), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d'), X = (a) => (a + FA) * S, Y = (b) => (FB1 - b) * S;
  const eye = (s) => {
    c.save(); c.translate(X(s * 0.37), Y(-0.055)); c.scale(s * 1.72, 1.66);
    const scl = () => { c.beginPath(); c.moveTo(-45, 9); c.bezierCurveTo(-36, -20, -8, -31, 20, -28); c.bezierCurveTo(38, -26, 48, -16, 51, -7); c.bezierCurveTo(48, 12, 32, 25, 6, 25); c.bezierCurveTo(-16, 25, -34, 18, -45, 9); c.closePath(); };
    scl(); const g = c.createLinearGradient(0, -30, 0, 24); g.addColorStop(0, '#8d8d8d'); g.addColorStop(0.35, '#e6e6e6'); g.addColorStop(1, '#f7f7f7'); c.fillStyle = g; c.fill();
    c.save(); scl(); c.clip();
    const ir = c.createLinearGradient(0, -30, 0, 26); ir.addColorStop(0, '#380000'); ir.addColorStop(0.5, '#8a0000'); ir.addColorStop(1, '#ff0000');
    c.fillStyle = '#240000'; c.beginPath(); c.ellipse(4, -3, 23, 28, 0, 0, 7); c.fill(); c.fillStyle = ir; c.beginPath(); c.ellipse(4, -3, 20.5, 25.5, 0, 0, 7); c.fill();
    c.fillStyle = '#0a0404'; c.beginPath(); c.ellipse(4, -4, 8.5, 12, 0, 0, 7); c.fill();
    c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(-60, -36, 130, 15);
    c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(-s * 7 + 4, -14, 6.5, 7.5, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(s * 8 + 4, 9, 3.4, 4, 0, 0, 7); c.fill(); c.restore();
    c.fillStyle = '#120f0f'; c.beginPath(); c.moveTo(-50, 13); c.bezierCurveTo(-40, -20, -10, -35, 20, -33); c.bezierCurveTo(40, -31, 52, -22, 64, -19); c.bezierCurveTo(58, -12, 56, -8, 53, -2); c.bezierCurveTo(48, -15, 36, -22, 19, -24); c.bezierCurveTo(-8, -26, -32, -14, -50, 13); c.fill();
    c.strokeStyle = 'rgba(30,20,20,.75)'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(-14, 27); c.bezierCurveTo(8, 30, 34, 24, 47, 8); c.stroke();
    c.strokeStyle = 'rgba(60,40,36,.45)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-30, -26); c.bezierCurveTo(-8, -42, 24, -42, 44, -33); c.stroke();
    c.fillStyle = '#1d1614'; c.beginPath(); c.moveTo(-46, -46); c.bezierCurveTo(-14, -62, 26, -72, 60, -62); c.bezierCurveTo(28, -64, -6, -54, -42, -35); c.closePath(); c.fill();
    c.restore();
  };
  eye(-1); eye(1);
  c.lineCap = 'round'; c.strokeStyle = 'rgba(96,60,50,.6)'; c.lineWidth = 4; c.beginPath(); c.moveTo(X(-0.03), Y(-0.285)); c.lineTo(X(0.028), Y(-0.292)); c.stroke();
  c.strokeStyle = 'rgba(66,34,30,.9)'; c.lineWidth = 4.5; c.beginPath(); c.moveTo(X(-0.125), Y(-0.485)); c.quadraticCurveTo(X(0), Y(-0.515), X(0.125), Y(-0.478)); c.stroke();
  c.strokeStyle = 'rgba(110,70,60,.3)'; c.lineWidth = 6; c.beginPath(); c.moveTo(X(-0.05), Y(-0.6)); c.lineTo(X(0.05), Y(-0.6)); c.stroke();
  faceT = new THREE.CanvasTexture(cv); faceT.anisotropy = 4; faceT.colorSpace = THREE.NoColorSpace; return faceT;
}
export function faceMaterial(color = 0x5a3a22) {
  if (!DRAW) return new THREE.MeshStandardMaterial({ color });
  const m = new THREE.MeshStandardMaterial({ color, map: faceTex(), transparent: true, depthWrite: false, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'vec4 ft = texture2D(map, vMapUv); diffuseColor.a *= ft.a; float irK = max(ft.r - ft.g, 0.0); irK = irK > 0.12 || ft.r < 0.2 ? irK : 0.0; diffuseColor.rgb = mix(ft.rgb, vec3(ft.g) + irK * (diffuse * 2.1 + 0.03), step(0.001, irK));'); };
  m.customProgramCacheKey = () => 'rosto1';
  keepShader(m);
  return m;
}

// ---------- cabelo ----------
// mecha: fita grossa que afina, saindo de p na direção d e curvando para g
function lock(p, d, len, wid, g, bend, out, side = null, flat = 0.5) {
  const N = 6, pos = new V().copy(p), dir = new V().copy(d).normalize(), up = new V().subVectors(p, new V(0, HEAD_Y, 0)).normalize(), b = out.pos.length / 3, S = new V(), Un = new V();
  for (let i = 0; i <= N; i++) {
    const t = i / N, w = wid * (t < 0.3 ? lerp(0.75, 1, t / 0.3) : Math.pow(1 - (t - 0.3) / 0.7, 0.85)) * 0.5 + 0.0006, sh = lerp(0.5, 1.2, Math.pow(t, 0.8));
    S.crossVectors(dir, side || up).normalize(); Un.crossVectors(S, dir).normalize();
    for (const [a, c] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { out.pos.push(pos.x + S.x * a * w + Un.x * c * w * flat, pos.y + S.y * a * w + Un.y * c * w * flat, pos.z + S.z * a * w + Un.z * c * w * flat); const q = sh * (c > 0 ? 1.08 : c < 0 ? 0.72 : 0.92); out.col.push(q, q, q); }
    if (i < N) for (let k = 0; k < 4; k++) { const A = b + i * 4 + k, B = b + i * 4 + (k + 1) % 4; out.ix.push(A, A + 4, B, B, A + 4, B + 4); }
    pos.addScaledVector(dir, len / N); dir.addScaledVector(g, bend / N).normalize();
  }
}
const line = (a) => { a = Math.abs(a); return a < 0.9 ? 0.62 - a * 0.12 : a < 1.45 ? lerp(0.5, -0.1, (a - 0.9) / 0.55) : a < 1.9 ? lerp(-0.1, -0.2, (a - 1.45) / 0.45) : lerp(-0.2, -0.62, Math.min(1, (a - 1.9) / 0.6)); };
const hairCache = new Map();
export function hairGeo(style = 'curto') {
  if (hairCache.has(style)) return hairCache.get(style);
  if (style === 'careca') { hairCache.set(style, null); return null; }
  const o = { pos: [], col: [], ix: [] }, r = rngOf(style.length * 31 + style.charCodeAt(0)), d = new V(), p = new V(), q = new V(), DOWN = new V(0, -1, 0);
  // touca (o que estiver abaixo da linha do cabelo fica por dentro da cabeça)
  { const g = new THREE.SphereGeometry(1, 30, 20), P = g.attributes.position, thin = style === 'moicano' ? 1.012 : style === 'touca' ? 1.05 : 1.045;
    for (let i = 0; i < P.count; i++) { d.fromBufferAttribute(P, i).normalize(); const a = Math.atan2(d.x, d.z), b = Math.asin(d.y); headPoint(d, lerp(0.95, thin, sst(b - line(a), -0.06, 0.06)), q); o.pos.push(q.x, q.y, q.z); const c = style === 'moicano' ? 0.35 : 0.5 + 0.3 * r(); o.col.push(c, c, c); }
    o.ix.push(...g.index.array); }
  const at = (a, b, k = 1.02) => { dirOf(a, b, d); return headPoint(d, k, p); };
  const fringe = (n, len, wid, sweep) => { for (let i = 0; i < n; i++) { const a = lerp(-1.0, 1.0, (i + 0.5) / n) + (r() - 0.5) * 0.12, s = a > sweep ? 1 : -1; at(a, 0.72 + r() * 0.12, 1.03); lock(p, new V(d.x * 0.8 + s * 0.16, 0.12, d.z + 0.45), len * (0.8 + r() * 0.4), wid, new V(s * 0.25 + d.x * 0.3, -1.25, -0.12), 2.5, o); } for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { at(s * (1.2 + i * 0.17), 0.22, 1.04); lock(p, new V(s * 0.5, -0.5, 0.25), len * 0.85, wid * 0.9, new V(-s * 0.2, -1, 0.05), 1.6, o); } };
  // mechas espalhadas pela cabeça: f(a, b, dir) → [direção, tamanho, largura, curva, quanto]
  const spread = (n, f) => { for (let i = 0; i < n; i++) { const y = 1 - (i + 0.5) / n * 1.62, a = ((i * 2.39996 + 9.42478) % 6.28318) - Math.PI, b = Math.asin(Math.max(-0.99, Math.min(1, y))); if (b < line(a) + 0.08) continue; at(a, b); const v = f(a, b, d); if (v) lock(p, ...v, o); } };
  if (style === 'espetado') {
    // mechas grossas varridas para trás e para cima, com tamanhos bem diferentes (poucas compridas por cima de muitas curtas)
    for (const [n, L, W, up] of [[96, 0.075, 0.05, 0.25], [58, 0.125, 0.056, 0.55]]) spread(n, (a, b, v) => {
      const low = 1 - sst(b, -0.3, 0.45), side = Math.abs(v.x), tw = Math.sin(a * 3 + b * 5) * 0.35;
      return [new V(v.x * 0.75 + tw * (1 - side) + (r() - 0.5) * 0.3, v.y * 0.55 + up * (1 - low) - 0.45 * low, v.z * 0.6 - 0.42 * (1 - low) + (r() - 0.5) * 0.25), L * lerp(1, 0.72, low) * (0.7 + r() * 0.65), W * (0.8 + r() * 0.4), new V(v.x * 0.5 + tw, lerp(0.15, -0.5, low), -0.75 + low * 0.3), 1.25];
    });
    fringe(8, 0.092, 0.036, 0.15);
  } else if (style === 'curto') {
    spread(120, (a, b, v) => [new V(v.x * 0.5 + (r() - 0.5) * 0.3, v.y * 0.35 + 0.12 - (1 - sst(b, -0.2, 0.6)) * 0.7, v.z * 0.5 + (b > 0.7 ? 0.35 : -0.35) + (r() - 0.5) * 0.3), 0.052 * (0.8 + r() * 0.5), 0.038, new V(v.x * 0.2, -0.9, 0.1), 1.1]);
    fringe(7, 0.062, 0.034, -0.1);
  } else if (style === 'longo') {
    spread(80, (a, b, v) => [new V(v.x * 0.6, v.y * 0.2 - 0.1, v.z * 0.6 - 0.2), 0.075, 0.046, new V(v.x * 0.3, -1.3, -0.1), 1.8]);
    for (let i = 0; i < 34; i++) { const a = lerp(1.35, Math.PI * 2 - 1.35, (i + 0.5) / 34), b = 0.15 - (i % 3) * 0.2; at(a, Math.max(b, line(a > Math.PI ? a - 6.283 : a)), 1.05); lock(p, new V(d.x * 0.5, -0.6, d.z * 0.5 - 0.25), 0.27 + r() * 0.09, 0.05, new V(d.x * 0.1, -1.4, 0.02), 1.7, o); }
    fringe(8, 0.08, 0.034, 0);
  } else if (style === 'rabo') {
    spread(90, (a, b, v) => [new V(-v.x * 0.35, 0.25, -0.9).addScaledVector(v, 0.35), 0.075, 0.046, new V(-v.x * 0.5, -0.1, -0.6), 0.8]);
    at(Math.PI, 0.45, 1.12); const base = p.clone(); for (let i = 0; i < 16; i++) lock(base.clone().add(new V((r() - 0.5) * 0.03, (r() - 0.5) * 0.03, 0)), new V((r() - 0.5) * 0.5, 0.35 + r() * 0.3, -1), 0.26 + r() * 0.1, 0.042, new V((r() - 0.5) * 0.3, -1.7, 0.12), 2.9, o);
    fringe(7, 0.082, 0.032, 0.2);
  } else if (style === 'moicano') {
    for (let i = 0; i < 26; i++) { const t = i / 25, th = lerp(0.72, 3.5, t), a = th > Math.PI / 2 ? Math.PI : 0, b = th > Math.PI / 2 ? Math.PI - th : th; at(a, b, 1.0); p.x += (r() - 0.5) * 0.03; lock(p, new V((r() - 0.5) * 0.25, d.y + 0.35, d.z - 0.25), 0.105 * (0.85 + r() * 0.35) * (1 - t * 0.35), 0.044, new V(0, 0.1, -0.6), 0.7, o); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3)); g.setIndex(o.ix); g.computeVertexNormals();
  hairCache.set(style, g); return g;
}
export const hairMaterial = (color = 0x2a1c14) => new THREE.MeshStandardMaterial({ color, vertexColors: true, roughness: 0.5, side: THREE.DoubleSide });

// ---------- mão ----------
function handGeo(s, y0 = -0.26, fat = 0) { // s: -1 esquerda, 1 direita; dedos fecham para dentro
  const L = [loft([{ y: y0 - 0.068, x: 0.013 + fat, z: 0.031 + fat }, { y: y0 - 0.04, x: 0.0165 + fat, z: 0.037 + fat }, { y: y0 - 0.012, x: 0.017 + fat, z: 0.031 + fat }, { y: y0 + 0.012, x: 0.02 + fat, z: 0.024 + fat }], 10, { sub: 1 })];
  const seg = (len, r, ry0) => loft([{ y: -len, x: r * 0.82 }, { y: -len * 0.5, x: r }, { y: 0, x: r }], 6, { sub: 1, sq: 2 });
  for (let i = 0; i < 4; i++) {
    const z = 0.0275 - i * 0.0182, r = 0.0088 + fat, l1 = [0.03, 0.033, 0.031, 0.026][i], c1 = 0.32 + i * 0.05, c2 = 1.0 + i * 0.08, y = y0 - 0.064;
    const a = seg(l1, r), b = seg(l1 * 0.95, r * 0.92); // dobra para o lado do corpo (-s em x)
    a.rotateZ(-s * c1); b.rotateZ(-s * c2); const ex = -s * Math.sin(c1) * l1, ey = -Math.cos(c1) * l1;
    a.translate(0, y, z); b.translate(ex * 0.96, y + ey * 0.96, z); L.push(a, b);
  }
  const t = seg(0.042, 0.0102 + fat); t.rotateX(-0.6).rotateZ(-s * 0.35).translate(-s * 0.004, y0 - 0.02, 0.027); L.push(t);
  return merge(L);
}

// ---------- geometrias do corpo ----------
const HIPK = 0.48; // do joelho ao chão
function make() {
  const B = {};
  B.pelvis = loft([{ y: -0.115, x: 0.1, z: 0.085, c: 0.8 }, { y: -0.06, x: 0.142, zf: 0.1, zb: 0.112 }, { y: 0.0, x: 0.15, zf: 0.102, zb: 0.112 }, { y: 0.06, x: 0.144, z: 0.103, c: 0.8 }], 18);
  B.torso = merge([loft([
    { y: 0.02, x: 0.146, z: 0.104, c: 0.62, h: 1 }, { y: 0.065, x: 0.149, z: 0.107, c: 0.75, w: 0.03 }, { y: 0.1, x: 0.15, z: 0.108, w: 0.035, c: 0.95 }, { y: 0.17, x: 0.143, z: 0.103, w: 0.028 }, { y: 0.27, x: 0.157, zf: 0.111, zb: 0.112, w: 0.012 },
    { y: 0.38, x: 0.176, zf: 0.124, zb: 0.122 }, { y: 0.452, x: 0.185, zf: 0.118, zb: 0.12 }, { y: 0.458, x: 0.186, zf: 0.118, zb: 0.12, c: 0.8 }, { y: 0.464, x: 0.187, zf: 0.117, zb: 0.12 }, { y: 0.52, x: 0.186, zf: 0.102, zb: 0.108 }, { y: 0.565, x: 0.158, zf: 0.084, zb: 0.094, cz: -0.004 }, { y: 0.595, x: 0.105, zf: 0.066, zb: 0.074, cz: -0.006 }, { y: 0.615, x: 0.066, zf: 0.055, zb: 0.058, cz: -0.006, c: 0.7 }], 24, { top: false })]);
  B.neck = loft([{ y: 0.56, x: 0.058, z: 0.054, cz: -0.006, c: 0.7 }, { y: 0.61, x: 0.047, z: 0.049, cz: -0.003, c: 0.75 }, { y: 0.66, x: 0.044, z: 0.047, c: 0.72 }, { y: 0.71, x: 0.046, z: 0.052, c: 0.8 }], 14);
  B.head = headGeo(); B.face = faceGeo();
  // coxa e canela (tecido com dobras no joelho e na barra)
  B.thigh = [-1, 1].map((s) => loft([{ y: -0.468, x: 0.058, z: 0.063, c: 0.75 }, { y: -0.43, x: 0.0645, z: 0.071, w: 0.04 }, { y: -0.36, x: 0.0685, z: 0.076, w: 0.025 }, { y: -0.22, x: 0.0835, z: 0.091 }, { y: -0.1, x: 0.093, z: 0.103, cx: -s * 0.004 }, { y: -0.01, x: 0.088, z: 0.104, cx: -s * 0.006, c: 0.95 }, { y: 0.045, x: 0.06, z: 0.08, cx: -s * 0.012, c: 0.8 }], 16));
  B.shin = loft([{ y: -0.4, x: 0.055, z: 0.058, c: 0.65, w: 0.05 }, { y: -0.37, x: 0.063, zf: 0.062, zb: 0.066, w: 0.07 }, { y: -0.32, x: 0.057, zf: 0.058, zb: 0.064, w: 0.03 }, { y: -0.2, x: 0.061, zf: 0.06, zb: 0.075 }, { y: -0.1, x: 0.065, zf: 0.066, zb: 0.078 }, { y: -0.02, x: 0.0645, zf: 0.074, zb: 0.067, w: 0.03 }, { y: 0.03, x: 0.054, z: 0.06, c: 0.8 }], 16);
  // sapato/bota: cano, corpo e sola
  { const up = loft([{ y: -0.085, x: 0.043, zf: 0.05, zb: 0.05, cz: -0.012 }, { y: -0.045, x: 0.05, z: 0.054, cz: -0.012 }, { y: 0.0, x: 0.054, z: 0.058, cz: -0.008, c: 1.15 }], 14, { bot: false });
    // corpo do pé: anéis ao longo de z (de trás para a frente)
    const f = loft([{ y: -0.078, x: 0.03, z: 0.026, cz: 0.0 }, { y: -0.06, x: 0.042, z: 0.036, cz: 0.003 }, { y: 0.0, x: 0.047, z: 0.042, cz: 0.008 }, { y: 0.06, x: 0.05, z: 0.036, cz: 0.0 }, { y: 0.12, x: 0.053, z: 0.028, cz: -0.008 }, { y: 0.165, x: 0.044, z: 0.022, cz: -0.013 }, { y: 0.188, x: 0.024, z: 0.014, cz: -0.018 }], 12, { sq: 2.6 });
    f.rotateX(Math.PI / 2).scale(1, -1, 1); { const ix = f.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } } f.computeVertexNormals(); f.translate(0, -HIPK + 0.046, 0);
    up.translate(0, -HIPK + 0.13, 0);
    const sole = new THREE.Shape(); sole.moveTo(-0.04, -0.075); sole.quadraticCurveTo(0, -0.1, 0.04, -0.075); sole.lineTo(0.05, 0.05); sole.quadraticCurveTo(0.06, 0.15, 0.02, 0.198); sole.quadraticCurveTo(0, 0.208, -0.02, 0.198); sole.quadraticCurveTo(-0.06, 0.15, -0.05, 0.05); sole.closePath();
    const sg = tone(new THREE.ExtrudeGeometry(sole, { depth: 0.022, bevelEnabled: false, curveSegments: 5 }).rotateX(Math.PI / 2).translate(0, -HIPK + 0.024, 0), 0.45);
    B.foot = merge([up, f, sg]); }
  // manga até o cotovelo com a dobra, antebraço e mão
  B.sleeve = [-1, 1].map((s) => loft([{ y: -0.278, x: 0.05, z: 0.053, c: 0.62, h: 1 }, { y: -0.274, x: 0.0565, z: 0.06, c: 0.9 }, { y: -0.235, x: 0.0575, z: 0.061 }, { y: -0.232, x: 0.0515, z: 0.055, c: 0.68 }, { y: -0.2, x: 0.0525, z: 0.056, w: 0.04 }, { y: -0.12, x: 0.056, z: 0.061, w: 0.03 }, { y: -0.04, x: 0.0605, z: 0.066, cx: -s * 0.004, w: 0.012 }, { y: 0.01, x: 0.0565, z: 0.064, cx: -s * 0.012 }, { y: 0.045, x: 0.036, z: 0.046, cx: -s * 0.026 }], 14));
  B.fore = [-1, 1].map((s) => merge([loft([{ y: -0.268, x: 0.0205, z: 0.0255 }, { y: -0.2, x: 0.027, z: 0.0315 }, { y: -0.1, x: 0.0385, z: 0.041 }, { y: -0.04, x: 0.0415, z: 0.0435 }, { y: 0.01, x: 0.039, z: 0.0405 }, { y: 0.04, x: 0.034, z: 0.036, c: 0.7 }], 12), handGeo(s)]));
  return B;
}
export const BODY = make();

// ---------- uniforme do jogador ----------
const BLK = '#15161a', BLK2 = '#24262c', WHT = '#ffffff';
export const UNIFORM = (() => {
  const T = [], G = [];
  // cinto com passadores e bolsas de couro
  T.push(tone(loft([{ y: 0.018, x: 0.153, z: 0.111, h: 1 }, { y: 0.02, x: 0.157, z: 0.115 }, { y: 0.062, x: 0.158, z: 0.116 }, { y: 0.064, x: 0.154, z: 0.112 }], 24, { top: false, bot: false }), BLK));
  for (const [a, w] of [[1.2, 0.07], [-1.2, 0.07], [2.35, 0.062], [-2.35, 0.062]]) {
    const x = Math.sin(a) * 0.17, z = Math.cos(a) * 0.132; T.push(boxT(w, 0.078, 0.036, BLK2, 0, 0, 0, 0, a).translate(x, 0.012, z), boxT(w + 0.006, 0.032, 0.042, BLK, 0, 0, 0, 0, a).translate(x * 1.01, 0.043, z * 1.01));
    G.push(new THREE.CylinderGeometry(0.0055, 0.0055, 0.004, 8).rotateX(Math.PI / 2).rotateY(a).translate(x * 1.135, 0.032, z * 1.175));
  }
  G.push(new THREE.BoxGeometry(0.05, 0.036, 0.008).translate(0, 0.041, 0.12)); T.push(boxT(0.034, 0.02, 0.01, BLK, 0, 0.041, 0.12));
  // dragonas pretas com debrum dourado
  for (const s of [-1, 1]) {
    const put = (g) => g.scale(1, 1.3, 1.08).rotateZ(-s * 0.4).translate(s * 0.158, 0.588, -0.004);
    T.push(put(boxT(0.098, 0.016, 0.082, BLK, 0, 0, 0))); T.push(put(boxT(0.05, 0.017, 0.05, BLK2, -s * 0.014, 0.002, 0)));
    for (const z of [-0.041, 0.041]) G.push(put(new THREE.BoxGeometry(0.1, 0.019, 0.006).translate(0, 0, z))); G.push(put(new THREE.BoxGeometry(0.007, 0.019, 0.086).translate(s * 0.049, 0, 0)));
    G.push(put(new THREE.CylinderGeometry(0.007, 0.007, 0.006, 8).translate(-s * 0.03, 0.011, 0)));
    G.push(put(new THREE.BoxGeometry(0.02, 0.003, 0.004).rotateY(s * 0.8).translate(s * 0.02, 0.0095, 0.008)), put(new THREE.BoxGeometry(0.02, 0.003, 0.004).rotateY(-s * 0.8).translate(s * 0.02, 0.0095, -0.008)));
  }
  // colarinho aberto (branco, com o lado de dentro mais escuro) e carcela com botões
  { const g = loft([{ y: 0.592, x: 0.079, zf: 0.07, zb: 0.07, cz: -0.006, c: 0.75, h: 1 }, { y: 0.598, x: 0.083, zf: 0.078, zb: 0.074, cz: -0.006 }, { y: 0.645, x: 0.064, zf: 0.064, zb: 0.064, cz: -0.007 }, { y: 0.647, x: 0.058, zf: 0.058, zb: 0.058, cz: -0.007, c: 0.7 }, { y: 0.61, x: 0.055, zf: 0.05, zb: 0.055, cz: -0.006, c: 0.45 }], 22, { sub: 1, top: false, bot: false });
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = sst(z, 0.02, 0.07) * sst(y, 0.6, 0.645); p.setXYZ(i, x + Math.sign(x || 1) * k * 0.012, y - k * 0.034, z + k * 0.006); } g.computeVertexNormals(); T.push(g); }
  T.push(boxT(0.026, 0.36, 0.006, '#e9e9e9', 0, 0.35, 0.1235, -0.035)); for (let i = 0; i < 4; i++) T.push(tone(new THREE.SphereGeometry(0.0055, 6, 5).scale(1, 1, 0.5).translate(0, 0.2 + i * 0.09, 0.1275 + (i === 3 ? 0 : i * 0.001)), '#3a3d45'));
  // bolsos do peito
  for (const s of [-1, 1]) T.push(boxT(0.07, 0.062, 0.005, '#ececec', s * 0.082, 0.37, 0.1165, -0.03, s * 0.28), boxT(0.074, 0.02, 0.008, '#dcdcdc', s * 0.082, 0.402, 0.1165, -0.03, s * 0.28));
  // costura e prega das costas
  T.push(boxT(0.012, 0.36, 0.004, '#cfcfcf', 0, 0.27, -0.1155, 0.03));
  const patch = []; { const g = tone(new THREE.CylinderGeometry(0.0605, 0.0605, 0.066, 10, 1, true, Math.PI / 2 - 0.55, 1.1).scale(1, 1, 1.02).translate(0, -0.085, 0), BLK); patch.push(g); }
  const crest = new THREE.Shape(); crest.moveTo(0, 0.02); crest.lineTo(0.014, 0.004); crest.lineTo(0, -0.02); crest.lineTo(-0.014, 0.004); crest.closePath();
  const glove = [-1, 1].map((s) => merge([tone(handGeo(s, -0.26, 0.0016), BLK), tone(loft([{ y: -0.262, x: 0.024, z: 0.029 }, { y: -0.222, x: 0.029, z: 0.034 }, { y: -0.216, x: 0.031, z: 0.036 }, { y: -0.212, x: 0.028, z: 0.033 }], 12), BLK2)]));
  const boot = merge([tone(loft([{ y: -0.4, x: 0.058, z: 0.06, cz: -0.006 }, { y: -0.34, x: 0.063, zf: 0.064, zb: 0.068 }, { y: -0.24, x: 0.066, zf: 0.066, zb: 0.079 }, { y: -0.225, x: 0.068, zf: 0.068, zb: 0.081 }, { y: -0.218, x: 0.063, zf: 0.063, zb: 0.075 }], 14), BLK), ...[-0.37, -0.32, -0.27].map((y) => boxT(0.05, 0.007, 0.006, '#4a4c54', 0, y, 0.066))]);
  const flat = (g) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); return g; };
  return { torso: merge(T), gold: mergeGeometries(G.map(flat)), patch: merge(patch), crest: new THREE.ShapeGeometry(crest).rotateY(Math.PI / 2).translate(0.0612, -0.085, 0), glove, boot };
})();
let uMat = null, gMat = null;
export const uniformMaterial = () => (uMat ||= new THREE.MeshStandardMaterial({ color: 0xe6e6e6, vertexColors: true, roughness: 0.62, side: THREE.DoubleSide }));
export const goldMaterial = () => (gMat ||= new THREE.MeshStandardMaterial({ color: 0xd2a24a, metalness: 0.75, roughness: 0.34 }));
