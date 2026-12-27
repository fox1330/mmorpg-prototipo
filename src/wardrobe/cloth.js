import * as THREE from 'three';
import { wind } from '../wind.js';

// ---------------------------------------------------------------------------
// Pano que balança (capa, cauda do sobretudo, cachecol): uma malha de pontos presos por distância (Verlet), simulada
// no mundo. Sente: o vento do jogo (força e direção), as rajadas e ondas de choque dos poderes, o ar da própria
// corrida/voo/queda, a gravidade, o corpo (tronco, braços e pernas empurram o pano) e o chão.
//
//   const pano = createCloth(model, 'capa', { pano, forro, bordado })   prende no boneco (src/player.js)
//   updateCloths(dt, camera, floorOf)   um passo de todos (depois das poses do quadro, antes de desenhar)
//   pano.update(dt, { floor, breeze })  um passo só deste (prévias)       pano.dispose()
//   CLOTH = ajustes (painel dev → Personagem → Roupas)
// Longe da câmera o pano para de ser simulado e segue o corpo com a última forma (não custa nada).
// ---------------------------------------------------------------------------
export const CLOTH_DEFAULTS = {
  wind: 1,          // quanto o vento do mundo empurra (x)
  motion: 1,        // quanto o ar da corrida, do voo e da queda empurra (x)
  flutter: 1,       // ondulação (x)
  breeze: 0.7,      // brisa que nunca para (m/s): a capa nunca fica dura
  gravity: 1,       // peso (x)
  distance: 45,     // m: além disso não simula
};
export const CLOTH = { ...CLOTH_DEFAULTS };

const V = THREE.Vector3, lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// cada pano: pontos (colunas × linhas), onde prende (junta tronco), largura e comprimento
const KINDS = {
  capa: { nx: 19, ny: 22, len: 1.27, back: true, drag: 0.34, body: true, stiff: 5, wide: true, epic: true,
    pin(u, o) { const a = (u - 0.5) * 2.7, c = Math.cos(a), s = Math.sin(a); return o.set(s * 0.232, 0.59 + 0.012 * c - Math.abs(s) * 0.004, -c * 0.128 - 0.022 + (1 - c) * 0.04); },
    width: (v) => lerp(0.6, 1.28, Math.pow(v, 0.8)), tail: (u) => 1 + 0.05 * Math.sin(u * Math.PI) },
  // a maior: arrasta no chão e termina em pontas rasgadas (cut = até onde cada coluna vai, 0..1)
  eclipse: { nx: 23, ny: 25, len: 1.72, back: true, drag: 0.33, body: true, stiff: 5, wide: true, epic: true,
    pin(u, o) { const a = (u - 0.5) * 2.8, c = Math.cos(a), s = Math.sin(a); return o.set(s * 0.244, 0.592 + 0.012 * c - Math.abs(s) * 0.004, -c * 0.134 - 0.022 + (1 - c) * 0.045); },
    width: (v) => lerp(0.64, 1.95, Math.pow(v, 0.85)), tail: (u) => 0.93 + 0.07 * Math.sin(u * Math.PI),
    cut(i, n) { const T = [0, 3, 7, 10, 14, 17, 21, 24, 27, 31, 34, 38, 41, 45, 48], D = [0.98, 0.8, 0.95, 0.77, 1, 0.83, 0.97, 0.79, 1, 0.82, 0.96, 0.76, 0.99, 0.81, 0.97], x = i / (n - 1) * 48; for (let k = 0; k < T.length - 1; k++) if (x <= T[k + 1]) return lerp(D[k], D[k + 1], (x - T[k]) / (T[k + 1] - T[k])); return 1; } },
  viagem: { nx: 17, ny: 18, len: 1.0, back: true, drag: 0.3, body: true, stiff: 5,
    pin(u, o) { const a = (u - 0.5) * 2.7, c = Math.cos(a), s = Math.sin(a); return o.set(s * 0.196, 0.59 + 0.01 * c - Math.abs(s) * 0.012, -c * 0.112 - 0.018 + (1 - c) * 0.05); },
    width: (v) => lerp(0.54, 1.08, v), tail: () => 1 },
  cauda: { nx: 25, ny: 14, len: 0.66, back: false, drag: 0.26, body: true, stiff: 5,
    pin(u, o) { const a = Math.PI - (u - 0.5) * 5.35, c = Math.cos(a), s = Math.sin(a); return o.set(s * 0.184, 0.012, c * (c > 0 ? 0.144 : 0.148)); },
    width: (v) => lerp(0.9, 1.75, v), tail: () => 1 },
  cachecol: { nx: 4, ny: 20, len: 1.12, back: true, drag: 0.6, body: false, stiff: 6,
    pin(u, o) { return o.set((u - 0.5) * 0.09 + 0.02, 0.6, -0.098); }, width: (v) => lerp(0.09, 0.17, v), tail: () => 1 },
};
export const CLOTH_KINDS = Object.keys(KINDS);

// ---------- textura: pano, barra bordada e (na capa épica) o sol nas costas ----------
const texs = new Map();
function clothTex(kind, c) {
  const key = kind + JSON.stringify(c); if (texs.has(key)) return texs.get(key);
  const ecl = kind === 'eclipse', W = kind === 'cachecol' ? 64 : ecl ? 720 : 512, H = kind === 'cachecol' ? 512 : ecl ? 960 : 640, cv = document.createElement('canvas'), mv = document.createElement('canvas'); cv.width = mv.width = W; cv.height = mv.height = H;
  const g = cv.getContext('2d'), m = mv.getContext('2d'); // m: azul = metal, verde = aspereza
  const epic = kind === 'capa', gold = c.bordado || c.pano;
  g.fillStyle = c.pano; g.fillRect(0, 0, W, H); m.fillStyle = epic ? 'rgb(0,150,0)' : ecl ? 'rgb(0,232,0)' : 'rgb(0,215,0)'; m.fillRect(0, 0, W, H);
  { const q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, 'rgba(0,0,0,.28)'); q.addColorStop(0.2, 'rgba(0,0,0,0)'); q.addColorStop(0.62, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.42)'); g.fillStyle = q; g.fillRect(0, 0, W, H); }
  let s = 77; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < (W * H) / 90; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.05)'; const x = r() * W, y = r() * H; if (r() < 0.5) g.fillRect(x, y, 1.4, 5 + r() * 14); else g.fillRect(x, y, 4 + r() * 10, 1.2); }
  const both = (f) => { f(g, gold); f(m, 'rgb(0,85,215)'); };
  if (epic) {
    both((k, col) => { k.strokeStyle = col; k.fillStyle = col; k.lineJoin = 'round';
      k.lineWidth = 9; k.strokeRect(7, -20, W - 14, H + 11); k.lineWidth = 2.5; k.strokeRect(40, -20, W - 80, H - 24);
      // barra: losangos e pontos entre as duas linhas
      const dia = (x, y, a) => { k.beginPath(); k.moveTo(x, y - a); k.lineTo(x + a * 0.72, y); k.lineTo(x, y + a); k.lineTo(x - a * 0.72, y); k.closePath(); k.fill(); };
      for (let y = 24; y < H - 40; y += 34) for (const x of [25, W - 25]) { dia(x, y, 9); k.beginPath(); k.arc(x, y + 17, 2.4, 0, 7); k.fill(); }
      for (let x = 58; x < W - 40; x += 36) { dia(x, H - 24, 9); k.beginPath(); k.arc(x + 18, H - 24, 2.4, 0, 7); k.fill(); }
      // raios da barra de baixo subindo pelo pano
      for (let i = 0; i < 13; i++) { const x = 62 + i * ((W - 124) / 12), L = i % 2 ? 40 : 72; k.beginPath(); k.moveTo(x - 6, H - 45); k.quadraticCurveTo(x - 1.5, H - 45 - L * 0.5, x, H - 45 - L); k.quadraticCurveTo(x + 1.5, H - 45 - L * 0.5, x + 6, H - 45); k.fill(); }
      // o sol do Alvorecer
      const X = W / 2, Y = 262; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, L = i % 2 ? 92 : 128, w = i % 2 ? 0.055 : 0.075, R0 = 58; k.beginPath(); k.moveTo(X + Math.sin(a - w) * R0, Y - Math.cos(a - w) * R0); if (i % 2) k.lineTo(X + Math.sin(a) * L, Y - Math.cos(a) * L); else { k.quadraticCurveTo(X + Math.sin(a - 0.09) * 92, Y - Math.cos(a - 0.09) * 92, X + Math.sin(a) * L, Y - Math.cos(a) * L); } k.lineTo(X + Math.sin(a + w) * R0, Y - Math.cos(a + w) * R0); k.fill(); }
      k.lineWidth = 6; k.beginPath(); k.arc(X, Y, 50, 0, 7); k.stroke(); k.lineWidth = 2; k.beginPath(); k.arc(X, Y, 41, 0, 7); k.stroke();
      dia(X, Y, 30); for (const [x, y] of [[-26, 0], [26, 0], [0, -34], [0, 34]]) { k.beginPath(); k.arc(X + x, Y + y, 3, 0, 7); k.fill(); }
    });
    g.fillStyle = c.pano; g.beginPath(); g.arc(W / 2, 262, 10, 0, 7); g.fill();
  } else if (ecl) {
    // o eclipse é desenhado em medida real e depois entortado linha a linha: a capa é mais estreita em cima e o círculo sairia torto
    const px = H / 1.72, W1 = Math.round(1.95 * px), X = W1 / 2, Y = 318; let z = 5; const rr = () => (z = (z * 48271) % 2147483647) / 2147483647;
    // brasa: o vermelho sobe das pontas rasgadas e acende em volta do eclipse
    { let q = g.createLinearGradient(0, H * 0.5, 0, H); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(1, c.forro); g.globalAlpha = 0.75; g.fillStyle = q; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    const layer = (to, f) => { const e = document.createElement('canvas'); e.width = W1; e.height = H; f(e.getContext('2d')); for (let y = 0; y < H; y += 2) { const w = Math.min(W1, KINDS.eclipse.width(y / H) * px); to.drawImage(e, X - w / 2, y, w, 2, 0, y, W, 2); } };
    layer(g, (k) => { const q = k.createRadialGradient(X, Y, 80, X, Y, 330); q.addColorStop(0, gold); q.addColorStop(0.3, c.forro); q.addColorStop(1, 'rgba(0,0,0,0)'); k.globalAlpha = 0.5; k.fillStyle = q; k.fillRect(0, 0, W1, H); });
    const spike = (k, a, r0, r1, w) => { k.beginPath(); k.moveTo(X + Math.sin(a - w) * r0, Y - Math.cos(a - w) * r0); k.quadraticCurveTo(X + Math.sin(a - w * 0.2) * (r0 + (r1 - r0) * 0.4), Y - Math.cos(a - w * 0.2) * (r0 + (r1 - r0) * 0.4), X + Math.sin(a) * r1, Y - Math.cos(a) * r1); k.quadraticCurveTo(X + Math.sin(a + w * 0.2) * (r0 + (r1 - r0) * 0.4), Y - Math.cos(a + w * 0.2) * (r0 + (r1 - r0) * 0.4), X + Math.sin(a + w) * r0, Y - Math.cos(a + w) * r0); k.fill(); };
    const RAY = []; for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; RAY.push([a, i % 20 === 0 ? 300 : i % 10 === 0 ? 235 : i % 5 === 0 ? 200 : 142 + rr() * 38, i % 5 === 0 ? 0.075 : 0.05]); }
    const thorn = (k, x, y, dx, dy, w) => { const n = Math.hypot(dx, dy), px = -dy / n * w, py = dx / n * w; k.beginPath(); k.moveTo(x - px, y - py); k.quadraticCurveTo(x + dx * 0.4, y + dy * 0.2, x + dx, y + dy); k.quadraticCurveTo(x + dx * 0.2, y + dy * 0.4, x + px, y + py); k.fill(); };
    const sun = (col) => (k) => { k.strokeStyle = k.fillStyle = col; for (const [a, L, w] of RAY) spike(k, a, 112, L, w); k.lineWidth = 10; k.beginPath(); k.arc(X, Y, 112, 0, 7); k.stroke(); k.lineWidth = 2; k.beginPath(); k.arc(X, Y, 131, 0, 7); k.stroke(); };
    const draw = (k, col) => { layer(k, sun(col)); k.strokeStyle = k.fillStyle = col; k.lineJoin = 'round';
      // barra lateral de espinhos
      for (const s of [-1, 1]) { const x = s < 0 ? 12 : W - 12; k.lineWidth = 7; k.beginPath(); k.moveTo(x, 0); k.lineTo(x, H); k.stroke(); k.lineWidth = 2; k.beginPath(); k.moveTo(x - s * 14, 0); k.lineTo(x - s * 14, H); k.stroke(); for (let y = 40, i = 0; y < H; y += 46, i++) thorn(k, x - s * 14, y, -s * (i % 2 ? 26 : 46), -34, 6); }
      // chamas finas subindo das pontas
      for (let i = 0; i < 25; i++) { const x = 40 + i * (W - 80) / 24, L = i % 2 ? 120 : 210; k.beginPath(); k.moveTo(x - 7, H); k.quadraticCurveTo(x - 3, H - L * 0.55, x + (i % 4 < 2 ? 7 : -7), H - L); k.quadraticCurveTo(x + 2, H - L * 0.5, x + 7, H); k.fill(); } };
    draw(g, gold); draw(m, 'rgb(0,150,90)');
    // a lua na frente do sol
    const moon = (col) => (k) => { k.fillStyle = col; k.beginPath(); k.arc(X, Y, 107, 0, 7); k.fill(); }; layer(m, moon('rgb(0,240,0)')); layer(g, moon('#050506')); layer(g, (k) => { k.strokeStyle = 'rgba(255,190,180,.8)'; k.lineWidth = 3; k.beginPath(); k.arc(X, Y, 110, -2.5, -0.4); k.stroke(); });
  } else if (kind === 'viagem') {
    both((k, col) => { k.strokeStyle = col; k.lineWidth = 5; k.setLineDash([16, 10]); k.strokeRect(16, -20, W - 32, H + 2); }); m.fillStyle = 'rgb(0,215,0)'; m.fillRect(0, 0, W, H); // costura de lã: sem metal
    g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(330, 420, 92, 84); g.strokeStyle = gold; g.setLineDash([7, 6]); g.lineWidth = 3; g.strokeRect(334, 424, 84, 76); // remendo
  } else if (kind === 'cachecol') {
    g.fillStyle = 'rgba(255,255,255,.13)'; for (const y of [H - 70, H - 46, H - 120]) g.fillRect(0, y, W, 9); g.fillStyle = 'rgba(0,0,0,.4)'; for (let x = 0; x < W; x += 6) g.fillRect(x, H - 24, 2.4, 24);
  } else { g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; g.strokeRect(6, -10, W - 12, H - 2); g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke(); }
  const T = (e, srgb) => { const t = new THREE.CanvasTexture(e); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; };
  const out = { map: T(cv, true), mr: T(mv, false) }; texs.set(key, out); return out;
}
const mats = new Map(); // materiais compartilhados: duas pessoas com a mesma capa não criam shader nem textura nova
function clothMats(kind, c) {
  const key = kind + JSON.stringify(c); if (mats.has(key)) return mats.get(key);
  const t = clothTex(kind, c), inner = clothTex(KINDS[kind].epic ? 'liso' : kind + 'f', { pano: c.forro || c.pano });
  const mk = (x, side) => new THREE.MeshStandardMaterial({ map: x.map, metalnessMap: x.mr, roughnessMap: x.mr, metalness: 1, roughness: 1, side });
  const o = { out: mk(t, THREE.FrontSide), in: mk(inner, THREE.BackSide) }; mats.set(key, o); return o;
}

const LIVE = new Set(); // WeakRef: boneco que saiu do jogo (ator de cena, prévia) não fica preso na memória
const _m = new THREE.Matrix4(), _im = new THREE.Matrix4(), _p = new V(), _w = { x: 0, y: 0, z: 0 }, _q = new V();

export function createCloth(model, kind, colors) {
  const K = KINDS[kind], NX = K.nx, NY = K.ny, N = NX * NY, S = 2; // S: a malha desenhada tem S× mais pontos (curva suave)
  const pos = new Float32Array(N * 3), prev = new Float32Array(N * 3), nor = new Float32Array(N * 3), pin = new Float32Array(NX * 3), pin0 = new Float32Array(NX * 3), acc = new Float32Array(N * 3);
  const rowW = [], rowL = []; for (let j = 0; j < NY; j++) { rowW.push(K.width(j / (NY - 1)) / (NX - 1)); rowL.push(K.len / (NY - 1)); }
  const colK = []; for (let i = 0; i < NX; i++) colK.push(K.tail(i / (NX - 1)));
  // distância máxima de cada ponto até onde a coluna prende: o pano nunca estica
  // ---------- malha ----------
  const GX = (NX - 1) * S + 1, GY = (NY - 1) * S + 1, geo = new THREE.BufferGeometry(), P = new Float32Array(GX * GY * 3), NN = new Float32Array(GX * GY * 3), uv = [], ix = [];
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) uv.push(i / (GX - 1), 1 - j / (GY - 1));
  for (let j = 0; j < GY - 1; j++) for (let i = 0; i < GX - 1; i++) { const a = j * GX + i; ix.push(a, a + 1, a + GX, a + 1, a + GX + 1, a + GX); }
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('normal', new THREE.BufferAttribute(NN, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(ix);
  geo.boundingSphere = new THREE.Sphere(new V(0, 1, 0), 2.6);
  const cut = K.cut ? Float32Array.from({ length: GX }, (_, i) => K.cut(i, GX)) : null; if (cut) { const a = geo.attributes.uv; for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) a.setY(j * GX + i, 1 - j * cut[i] / (GY - 1)); }
  const M = clothMats(kind, colors), group = [];
  for (const [mat, sh] of [[M.out, true], [M.in, false]]) { const o = new THREE.Mesh(geo, mat); o.name = 'pano'; o.castShadow = sh; o.receiveShadow = true; o.userData.base = true; model.root.add(o); group.push(o); }
  const mesh = group[0], root = model.root, torso = model.torso;
  // cápsulas do corpo: [de, até, raio]
  const caps = [[model.legL, model.kneeL, 0.1], [model.legR, model.kneeR, 0.1], [model.kneeL, 'pe', 0.085], [model.kneeR, 'pe', 0.085], [model.armL, model.elbowL, 0.085], [model.armR, model.elbowR, 0.085], [model.elbowL, 'mao', 0.066], [model.elbowR, 'mao', 0.066]].map(([a, b, r], i) => ({ a, b, r, arm: i > 3, A: new V(), B: new V() }));
  let ready = false, t = Math.random() * 50, phase = Math.random() * 6, rx = 0, ry = 0, rz = 0, vx = 0, vy = 0, vz = 0, skip = 0, asleep = false;

  function pins() {
    torso.updateWorldMatrix(true, false); const e = torso.matrixWorld;
    for (let i = 0; i < NX; i++) { K.pin(i / (NX - 1), _p).applyMatrix4(e); pin[i * 3] = _p.x; pin[i * 3 + 1] = _p.y; pin[i * 3 + 2] = _p.z; }
    root.updateWorldMatrix(true, false);
  }
  function reset() { // forma de descanso: pendurado, um pouco para trás
    pins(); const e = root.matrixWorld.elements, bx = -e[8], bz = -e[10], sx = e[0], sz = e[2];
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = (j * NX + i) * 3, u = i / (NX - 1) - 0.5, v = j / (NY - 1), w = (rowW[j] - rowW[0]) * (NX - 1) * u * 0.55, c = i * 3;
      pos[k] = pin[c] + (K.back ? bx * v * 0.12 - sx * w * 0 + sx * w : 0) + (K.back ? 0 : (pin[c] - e[12]) * v * 0.6); pos[k + 1] = pin[c + 1] - v * K.len * 0.97; pos[k + 2] = pin[c + 2] + (K.back ? bz * v * 0.12 + sz * w : (pin[c + 2] - e[14]) * v * 0.6); }
    prev.set(pos); pin0.set(pin); rx = e[12]; ry = e[13]; rz = e[14]; vx = vy = vz = 0; ready = true; asleep = false;
  }
  // voltou a ser simulado (estava longe, transformado ou teleportou): recomeça da forma que estava no corpo
  function wake() {
    pins(); const e = root.matrixWorld; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = (j * NX + i) * 3, g = (j * S * GX + i * S) * 3; _p.set(P[g], P[g + 1], P[g + 2]).applyMatrix4(e); pos[k] = _p.x; pos[k + 1] = _p.y; pos[k + 2] = _p.z; }
    prev.set(pos); pin0.set(pin); rx = e.elements[12]; ry = e.elements[13]; rz = e.elements[14]; vx = vy = vz = 0; asleep = false;
  }
  function normals() {
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const k = (j * NX + i) * 3, l = (j * NX + Math.max(0, i - 1)) * 3, r = (j * NX + Math.min(NX - 1, i + 1)) * 3, u = (Math.max(0, j - 1) * NX + i) * 3, d = (Math.min(NY - 1, j + 1) * NX + i) * 3;
      const ax = pos[r] - pos[l], ay = pos[r + 1] - pos[l + 1], az = pos[r + 2] - pos[l + 2], bx = pos[d] - pos[u], by = pos[d + 1] - pos[u + 1], bz = pos[d + 2] - pos[u + 2];
      const x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax, n = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); nor[k] = x * n; nor[k + 1] = y * n; nor[k + 2] = z * n;
    }
  }
  const link = (a, b, L, soft) => { // a e b: índices × 3; a linha 0 é presa
    const dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6; let f = (d - L) / d * soft; const pa = a < NX * 3, pb = b < NX * 3; if (pa && pb) return;
    if (pa) { pos[b] -= dx * f; pos[b + 1] -= dy * f; pos[b + 2] -= dz * f; } else if (pb) { pos[a] += dx * f; pos[a + 1] += dy * f; pos[a + 2] += dz * f; } else { f *= 0.5; pos[a] += dx * f; pos[a + 1] += dy * f; pos[a + 2] += dz * f; pos[b] -= dx * f; pos[b + 1] -= dy * f; pos[b + 2] -= dz * f; }
  };
  // tecido encorpado: não dobra em quina para o lado (senão as camadas se atravessam e a capa fica manchada)
  const open = (a, b, L) => { const dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2], d2 = dx * dx + dy * dy + dz * dz; if (d2 >= L * L) return; const d = Math.sqrt(d2) || 1e-6, f = (d - L) / d * 0.2; pos[a] += dx * f; pos[a + 1] += dy * f; pos[a + 2] += dz * f; pos[b] -= dx * f; pos[b + 1] -= dy * f; pos[b + 2] -= dz * f; };
  function collide(floor) { // no espaço do tronco: placa das costas, pernas e braços só empurram para trás
    _m.copy(torso.matrixWorld); _im.copy(_m).invert(); const e = _im.elements, f = _m.elements;
    const arma = K.back && model.back?.visible && model.back.children.length ? 0.075 : 0; // arma guardada nas costas: a capa passa por fora dela
    if (K.body) for (const c of caps) { c.A.setFromMatrixPosition(c.a.matrixWorld); if (c.b === 'pe') c.B.set(0, -0.44, 0).applyMatrix4(c.a.matrixWorld); else if (c.b === 'mao') c.B.set(0, -0.3, 0).applyMatrix4(c.a.matrixWorld); else c.B.setFromMatrixPosition(c.b.matrixWorld); c.A.applyMatrix4(_im); c.B.applyMatrix4(_im); }
    for (let k = NX * 3; k < N * 3; k += 3) {
      const X = pos[k], Y = pos[k + 1], Z = pos[k + 2]; let x = e[0] * X + e[4] * Y + e[8] * Z + e[12], y = e[1] * X + e[5] * Y + e[9] * Z + e[13], z = e[2] * X + e[6] * Y + e[10] * Z + e[14], hit = false;
      const row = k / 3 / NX | 0;
      if (K.back) { // costas: nunca passa para a frente do corpo
        const low = K.wide ? 0.212 : 0.178, ex = y < 0.05 && K.wide ? 0.262 : 0.215, ez = K.body ? (y < 0.1 ? lerp(low, 0.146, Math.max(0, y) * 10) : 0.146) : 0.13, q = Math.min(1, Math.abs(x) / ex), lim = (y > -0.2 ? -ez * Math.sqrt(1 - q * q * 0.86) : -0.085 + 0.05 * q) - 0.004 - arma * clamp((0.56 - y) * 6, 0, 1); if (z > lim) { z = lim; hit = true; }
      } else { const a = 0.176, b = 0.14, q = (x * x) / (a * a) + (z * z) / (b * b); if (q < 1 && y > -0.16) { const m = 1 / Math.sqrt(q || 1e-4); x *= m; z *= m; hit = true; } }
      if (K.body) for (const c of caps) {
        if (c.arm && !K.back && row < 3) continue;
        const dx = c.B.x - c.A.x, dy = c.B.y - c.A.y, dz = c.B.z - c.A.z, tt = clamp(((x - c.A.x) * dx + (y - c.A.y) * dy + (z - c.A.z) * dz) / (dx * dx + dy * dy + dz * dz || 1), 0, 1), cx = c.A.x + dx * tt, cy = c.A.y + dy * tt, cz = c.A.z + dz * tt, ox = x - cx, oy = y - cy, oz = z - cz, r = c.r;
        const h = ox * ox + oy * oy, d2 = h + oz * oz; if (d2 >= r * r) continue; hit = true;
        if (K.back) z = cz - Math.sqrt(Math.max(0, r * r - h)); else { const d = r / (Math.sqrt(d2) || 1e-4); x = cx + ox * d; y = cy + oy * d; z = cz + oz * d; }
      }
      if (hit) { const nx = f[0] * x + f[4] * y + f[8] * z + f[12], ny = f[1] * x + f[5] * y + f[9] * z + f[13], nz = f[2] * x + f[6] * y + f[10] * z + f[14];
        // encostou: perde parte da velocidade (senão treme)
        prev[k] += (nx - pos[k]) + (nx - prev[k] - (nx - pos[k])) * 0.25; prev[k + 1] += (ny - pos[k + 1]) + (ny - prev[k + 1] - (ny - pos[k + 1])) * 0.25; prev[k + 2] += (nz - pos[k + 2]) + (nz - prev[k + 2] - (nz - pos[k + 2])) * 0.25; pos[k] = nx; pos[k + 1] = ny; pos[k + 2] = nz; }
      if (pos[k + 1] < floor) { pos[k + 1] = floor; prev[k] += (pos[k] - prev[k]) * 0.6; prev[k + 1] = floor; prev[k + 2] += (pos[k + 2] - prev[k + 2]) * 0.6; }
    }
  }
  function solve(it) {
    for (let n = 0; n < it; n++) {
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = (j * NX + i) * 3; if (j) link(k - NX * 3, k, rowL[j] * colK[i], 1); if (i && j) link(k - 3, k, rowW[j], 0.9); if (i && j && n === 0) { link(k - (NX + 1) * 3, k, Math.hypot(rowL[j], rowW[j]), 0.25); link(k - NX * 3 - 3 + 3 * 1, k - 3, Math.hypot(rowL[j], rowW[j]), 0.25); } if (j > 1 && n === 0) link(k - NX * 6, k, rowL[j] * 2 * colK[i], 0.12); if (j && K.body) { if (i > 1) open(k - 6, k, rowW[j] * 1.72); if (i > 4 && n === 0) open(k - 15, k, rowW[j] * 3.4); } }
    }
    for (let j = 1; j < NY; j++) for (let i = 0; i < NX; i++) { const k = (j * NX + i) * 3, a = i * 3, L = rowL[j] * colK[i] * j * 1.03, dx = pos[k] - pos[a], dy = pos[k + 1] - pos[a + 1], dz = pos[k + 2] - pos[a + 2], d2 = dx * dx + dy * dy + dz * dz; if (d2 > L * L) { const f = L / Math.sqrt(d2); pos[k] = pos[a] + dx * f; pos[k + 1] = pos[a + 1] + dy * f; pos[k + 2] = pos[a + 2] + dz * f; } }
  }

  function write() { // mundo → espaço do boneco, com curva suave entre os pontos
    _im.copy(root.matrixWorld).invert(); const e = _im.elements, L = write.l || (write.l = new Float32Array(N * 3)), Q = write.q || (write.q = new Float32Array(GX * NY * 3));
    for (let k = 0; k < N * 3; k += 3) { const x = pos[k], y = pos[k + 1], z = pos[k + 2]; L[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; L[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; L[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
    const mid = (a, b, c, d) => (9 * (b + c) - a - d) / 16;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = (j * NX + i) * 3, o = (j * GX + i * 2) * 3; for (let c = 0; c < 3; c++) { Q[o + c] = L[a + c]; if (i < NX - 1) { const p0 = i ? a - 3 : a, p3 = i < NX - 2 ? a + 6 : a + 3; Q[o + 3 + c] = mid(L[p0 + c], L[a + c], L[a + 3 + c], L[p3 + c]); } } }
    const G = GX * 3; for (let j = 0; j < NY; j++) for (let k = 0; k < G; k++) { const a = j * G + k, o = j * 2 * G + k; P[o] = Q[a]; if (j < NY - 1) P[o + G] = mid(Q[j ? a - G : a], Q[a], Q[a + G], Q[j < NY - 2 ? a + 2 * G : a + G]); }
    // pontas rasgadas: cada coluna termina numa altura (de baixo para cima, no mesmo vetor)
    if (cut) for (let j = GY - 1; j > 0; j--) for (let i = 0; i < GX; i++) { const y = j * cut[i], a = Math.min(GY - 2, y | 0), f = y - a, o = (j * GX + i) * 3, p = (a * GX + i) * 3; for (let c = 0; c < 3; c++) P[o + c] = P[p + c] + (P[p + G + c] - P[p + c]) * f; }
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      const k = (j * GX + i) * 3, l = i ? k - 3 : k, r = i < GX - 1 ? k + 3 : k, u = j ? k - G : k, d = j < GY - 1 ? k + G : k, ax = P[r] - P[l], ay = P[r + 1] - P[l + 1], az = P[r + 2] - P[l + 2], bx = P[d] - P[u], by = P[d + 1] - P[u + 1], bz = P[d + 2] - P[u + 2];
      const x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax, n = -1 / (Math.sqrt(x * x + y * y + z * z) || 1); NN[k] = x * n; NN[k + 1] = y * n; NN[k + 2] = z * n;
    }
    geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
  }

  let hOld = 1 / 90, wait = 0;
  function update(dt, { floor = -1e9, breeze = null, detail = 1 } = {}) {
    if (!mesh.visible) { asleep = true; return; }
    dt += wait; if (!(dt > 0.0015)) { wait = Math.max(0, dt || 0); return; } wait = 0; // tempo quase parado (menu, câmera lenta): espera juntar
    if (!ready) { reset(); write(); }
    if (asleep) wake();
    dt = Math.min(dt, 1 / 20); pins(); for (const c of caps) c.a.updateWorldMatrix(true, false); // braços e pernas do quadro
    const e = root.matrixWorld.elements; let mx = e[12] - rx, my = e[13] - ry, mz = e[14] - rz; rx = e[12]; ry = e[13]; rz = e[14];
    if (mx * mx + my * my + mz * mz > 25) { for (let k = 0; k < N * 3; k += 3) { pos[k] += mx; pos[k + 1] += my; pos[k + 2] += mz; prev[k] += mx; prev[k + 1] += my; prev[k + 2] += mz; } for (let k = 0; k < NX * 3; k += 3) { pin0[k] += mx; pin0[k + 1] += my; pin0[k + 2] += mz; } mx = my = mz = 0; } // teleporte
    const kv = 1 - Math.exp(-14 * dt); vx += (mx / dt - vx) * kv; vy += (my / dt - vy) * kv; vz += (mz / dt - vz) * kv;
    // o pano anda junto com o corpo (75%); o resto é inércia. O ar da corrida entra como vento contrário
    const IN = 0.75; for (let k = NX * 3; k < N * 3; k += 3) { const a = mx * IN, b = my * IN, c = mz * IN; pos[k] += a; pos[k + 1] += b; pos[k + 2] += c; prev[k] += a; prev[k + 1] += b; prev[k + 2] += c; }
    // vento no ponto: global + rajada local + ondas de choque
    const C = CLOTH; t += dt; _w.x = _w.z = 0; wind.blastAt(rx, rz, _w); const bl = Math.hypot(_w.x, _w.z), bk = bl > 55 ? 55 / bl : 1; let wx = _w.x * bk, wz = _w.z * bk, wy = bl > 1 ? Math.min(8, bl * 0.18) : 0;
    { const a = wind.currentDir * Math.PI / 180, s = breeze ? 0 : wind.current * 2.6 * C.wind + C.breeze; wx = wx * C.wind + Math.cos(a) * s; wz = wz * C.wind + Math.sin(a) * s;
      const u = wind.uniforms, gp = u.uGustPos.value, gs = wind.gustAt(root.position); if (gs > 0.01) { const dx = rx - gp.x, dz = rz - gp.z, d = Math.hypot(dx, dz) || 1, q = Math.min(30, gs * 5) * C.wind; wx += (dx / d * 0.8 - dz / d * 0.6) * q; wz += (dz / d * 0.8 + dx / d * 0.6) * q; }
      if (breeze) { wx += breeze.x; wy += breeze.y; wz += breeze.z; } }
    const vk = C.motion, sp = Math.hypot(vx, vy, vz), cap = sp > 42 ? 42 / sp : 1; let hx = wx - vx * IN * vk * cap, hy = wy - vy * IN * vk * cap, hz = wz - vz * IN * vk * cap;
    // caindo de pé: o corpo faz sombra no vento, então a capa abre para trás em vez de subir reta e tampar a cabeça
    if (K.back && hy > 0) { const m = torso.matrixWorld.elements, s = Math.max(0, m[5]) * hy; hx -= m[8] * s * 0.55; hz -= m[10] * s * 0.55; hy -= s * 0.62; }
    const flow = Math.hypot(hx, hy, hz);
    const steps = clamp(Math.round(dt * 90), 1, 5) * detail | 0 || 1, h = dt / steps, damp = Math.pow(0.985, h * 60) * Math.min(2, h / hOld), hO = hOld, G = 9.8 * C.gravity; phase += dt * (3.2 + flow * 1.25); hOld = h;
    const live = Math.min(1, flow / 7) * C.flutter;
    for (let n = 1; n <= steps; n++) {
      normals(); const u = n / steps, hp = n === 1 ? hO : h, dm = n === 1 ? damp : Math.pow(0.985, h * 60);
      for (let j = 1; j < NY; j++) { const v = j / (NY - 1); for (let i = 0; i < NX; i++) {
        const k = (j * NX + i) * 3, px = pos[k], py = pos[k + 1], pz = pos[k + 2], ax = (px - prev[k]), ay = (py - prev[k + 1]), az = (pz - prev[k + 2]);
        const rX = hx - ax / hp, rY = hy - ay / hp, rZ = hz - az / hp, nx = nor[k], ny = nor[k + 1], nz = nor[k + 2], fl = Math.min(34, Math.sqrt(rX * rX + rY * rY + rZ * rZ));
        const c = i / (NX - 1) - 0.5, wave = Math.sin(v * 7.5 - phase + c * 2.4) * 0.6 + Math.sin(v * 12.1 - phase * 1.63 + c * 6.1 + 1.7) * 0.4;
        let q = ((nx * rX + ny * rY + nz * rZ) + wave * fl * 0.42 * live * (0.25 + v)) * K.drag * fl; q = clamp(q, -95, 95);
        const s = K.drag * fl * 0.13; // atrito do ar ao longo do pano: é o que faz ele esticar para trás
        acc[k] = nx * q + rX * s; acc[k + 1] = ny * q + rY * s - G; acc[k + 2] = nz * q + rZ * s;
        prev[k] = px; prev[k + 1] = py; prev[k + 2] = pz; pos[k] = px + ax * dm + acc[k] * h * h; pos[k + 1] = py + ay * dm + acc[k + 1] * h * h; pos[k + 2] = pz + az * dm + acc[k + 2] * h * h;
      } }
      for (let k = 0; k < NX * 3; k++) pos[k] = prev[k] = lerp(pin0[k], pin[k], u);
      solve(K.stiff); collide(floor);
    }
    pin0.set(pin); let bad = false; for (let k = 0; k < N * 3; k += 7) if (!(Math.abs(pos[k]) < 1e6)) { bad = true; break; } if (bad) reset(); // nunca deixa um número quebrado na tela
    write();
  }

  const cloth = { kind, model, meshes: group, update, reset, wake,
    setVisible(v) { for (const o of group) o.visible = v; },
    skip() { asleep = true; }, get k() { return skip; }, set k(v) { skip = v; },
    dispose() { LIVE.delete(ref); for (const o of group) o.removeFromParent(); geo.dispose(); } };
  const ref = new WeakRef(cloth); reset(); write(); LIVE.add(ref);
  return cloth;
}

// todos os panos vivos. floorOf(model) → altura do chão embaixo do boneco
export function updateCloths(dt, camera, floorOf = () => -1e9) {
  for (const ref of LIVE) {
    const c = ref.deref(); if (!c) { LIVE.delete(ref); continue; }
    if (c.manual) continue;
    const r = c.model.root; let o = r, on = true; while (o) { if (!o.visible) { on = false; break; } if (!o.parent) { on = !!o.isScene; break; } o = o.parent; }
    const d = on ? camera.position.distanceTo(_q.setFromMatrixPosition(r.matrixWorld)) : 1e9;
    if (d > CLOTH.distance) { c.skip(); continue; }
    if (d > 20 && (c.k ^= 1)) { c.rest = (c.rest || 0) + dt; continue; } // meio longe: um quadro sim, outro não
    c.update(dt + (c.rest || 0), { floor: floorOf(c.model), breeze: c.breeze || null, detail: d > 20 ? 0.6 : 1 }); c.rest = 0;
  }
}
export const clothCount = () => LIVE.size;
