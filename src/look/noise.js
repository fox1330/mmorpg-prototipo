import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Textura de ruído única do jogo (256², repete sem emenda, com mipmaps): todas as superfícies leem dela
// em vez de calcular ruído no shader (bem mais barato, e não cintila de longe).
//   R = nuvens suaves (fbm)   G = manchas médias   B = grão fino   A = riscos (só numa direção)
//   noiseTex()     cria na primeira vez (só no navegador)
//   NOISE_PARS     uniform + função  vec4 nz(vec2 metros, float tamanho)
// ---------------------------------------------------------------------------
const N = 256;
let tex = null;
export const NOISE_U = { value: null };

function layer(freqX, freqY, seed) {
  const g = new Float32Array(freqX * freqY);
  let s = seed;
  for (let i = 0; i < g.length; i++) { s = (s * 16807) % 2147483647; g[i] = s / 2147483647; }
  return (x, y) => {
    const fx = (x / N) * freqX, fy = (y / N) * freqY, ix = fx | 0, iy = fy | 0;
    let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const x1 = (ix + 1) % freqX, y1 = (iy + 1) % freqY;
    const a = g[ix + iy * freqX], b = g[x1 + iy * freqX], c = g[ix + y1 * freqX], d = g[x1 + y1 * freqX];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
export function noiseTex() {
  if (tex) return tex;
  const fbm = (fs, seed) => { const L = fs.map((f, i) => layer(f, f, seed + i * 977)); return (x, y) => { let s = 0, a = 0.5, t = 0; for (const l of L) { s += l(x, y) * a; t += a; a *= 0.55; } return s / t; }; };
  const r = fbm([4, 8, 16, 32, 64], 11), g = fbm([16, 32, 64], 707), b = fbm([128, 64], 4242);
  const a0 = layer(128, 4, 99), a1 = layer(64, 8, 1234);
  const d = new Uint8Array(N * N * 4), st = (v) => Math.max(0, Math.min(255, ((v - 0.5) * 1.7 + 0.5) * 255));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (x + y * N) * 4;
    d[i] = st(r(x, y)); d[i + 1] = st(g(x, y)); d[i + 2] = st(b(x, y)); d[i + 3] = st(a0(x, y) * 0.6 + a1(x, y) * 0.4);
  }
  tex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
  NOISE_U.value = tex;
  return tex;
}

export const NOISE_PARS = /* glsl */ `
uniform sampler2D tNoise;
vec4 nz(vec2 p, float s) { return texture2D(tNoise, p / s); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// relevo a partir de uma altura (sem textura de normal); some de longe para não cintilar
vec3 bumpN(vec3 N, vec3 vp, float h, float k) {
  vec3 dx = dFdx(vp), dy = dFdy(vp); float hx = dFdx(h) * k, hy = dFdy(h) * k;
  vec3 r1 = cross(dy, N), r2 = cross(N, dx); float det = dot(dx, r1);
  return normalize(abs(det) * N - sign(det) * (hx * r1 + hy * r2));
}
`;
