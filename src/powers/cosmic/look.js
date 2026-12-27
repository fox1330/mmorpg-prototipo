import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Visual dos poderes do Cósmico (Aumento Gravitacional, Órbita Celestial, Campo Astral). Só placa de vídeo.
// Peças reutilizáveis, todas com o tempo no shader (nada é recalculado por partícula):
//   groundRings   anéis concêntricos no chão, acompanham o terreno
//   shafts        feixes verticais de luz virados para a câmera (instanciados)
//   curtain       cortina em cilindro com riscos verticais
//   strands       fitas de luz (anéis inclinados, espirais do funil) com cabeça e cauda de cometa
//   rocks         pedras escuras com borda roxa, subindo ou em órbita (instanciadas)
//   planet        esfera negra com borda brilhante e halo
//   dome          cúpula: nebulosa e estrelas por dentro, borda branca, chamas e riscos em volta
// Cada poder pega um conjunto pronto (takeSet) e devolve ao acabar: os programas da placa de vídeo nunca
// são apagados, então nada compila no meio do jogo. As cores vêm do shader do poder (editor): A claro, B cor, C escuro.
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2;
const NOISE = /* glsl */ `
  uniform float uTime, uFade, uGlow;
  uniform vec3 uA, uB, uC;
  float pw(float x, float k) { return pow(abs(x) + 1e-6, k); }   // base negativa (1e-7 de erro na borda) daria pixel inválido e o brilho espalharia
  float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float ns(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fb(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * ns(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
`;
const OUT = `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
function material(name, vertexShader, fragmentShader, uniforms, opts = {}) {
  return new THREE.ShaderMaterial({
    name: 'cosmico-' + name, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...opts,
    uniforms: { uTime: { value: 0 }, uFade: { value: 1 }, uGlow: { value: 1 }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() }, ...uniforms },
    vertexShader: NOISE + vertexShader, fragmentShader: NOISE + fragmentShader + OUT,
  });
}
const mesh = (geo, mat, order = 6) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; return m; };
// números "aleatórios" iguais para todos os navegadores
const seq = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

// ---------- anéis no chão ----------
const RA = 72, RR = 9;
function polarGeo() {
  const pos = [], ix = [];
  for (let j = 0; j <= RR; j++) for (let i = 0; i <= RA; i++) { const r = j / RR, a = (i / RA) * TAU; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
  for (let j = 0; j < RR; j++) for (let i = 0; i < RA; i++) { const a = j * (RA + 1) + i, b = a + RA + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix);
  return g;
}
export function groundRings({ n = 4, r0 = 0.3, r1 = 0.96, width = 0.012, glow = 1, spin = 0.7, core = 3 } = {}) {
  const m = mesh(polarGeo(), material('chao', `varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z -= 0.0006 * gl_Position.w; }`, `
    varying vec2 vP;
    uniform float uN, uR0, uR1, uW, uSpin, uCore, uShock;
    void main() {
      float r = length(vP), a = atan(vP.y, vP.x), L = 0.0, H = 0.0;
      for (int i = 0; i < 6; i++) {
        float f = float(i); if (f >= uN) break;
        float k = f / max(1.0, uN - 1.0), ri = mix(uR0, uR1, k), dir = mod(f, 2.0) < 0.5 ? 1.0 : -1.0;
        float u = fract((a * dir) / 6.2831853 - uTime * uSpin * (0.32 - 0.12 * k) + h1(f + 3.0));   // cabeça de cometa correndo o anel
        float tail = 0.22 + 0.78 * u * u * (1.0 - smoothstep(0.93, 1.0, u)); // a cabeça some suave (sem emenda no halo)
        float d = abs(r - ri - 0.006 * sin(a * 3.0 + uTime * 2.0 + f));
        float w = uW * (0.35 + tail);
        L += exp(-d * d / (w * w)) * tail * 1.5;
        H += exp(-d / (uW * 5.0)) * tail * 0.42;
      }
      float edge = 1.0 - smoothstep(0.9, 1.0, r);
      float rays = pw(ns(vec3(cos(a) * 9.0, sin(a) * 9.0, uTime * 0.6)), 3.0) * exp(-r * 2.6) * 1.4;   // luz escapando em raios
      float mid = exp(-r * r * uCore * 4.0) * 0.8;
      float s = uShock > 0.0 && uShock < 1.0 ? exp(-pw((r - uShock) / 0.05, 2.0)) * (1.0 - uShock) * 3.0 : 0.0; // onda da pancada
      vec3 c = uA * (L + s) + uB * (H + rays + mid + s) * 1.3;
      gl_FragColor = vec4(c * edge * uFade * uGlow, 1.0);`,
  { uN: { value: n }, uR0: { value: r0 }, uR1: { value: r1 }, uW: { value: width }, uSpin: { value: spin }, uCore: { value: core }, uShock: { value: 0 } }));
  m.userData.glow = glow;
  // acompanha o relevo: refeito só quando anda ou muda de tamanho
  let lx = 1e9, lz = 1e9, lr = 0;
  m.lay = (x, z, R, ground) => {
    const gy = ground(x, z);
    m.position.set(x, gy, z); m.scale.set(R, 1, R);
    if (Math.abs(x - lx) + Math.abs(z - lz) < 0.04 && Math.abs(R - lr) < 0.03) return;
    lx = x; lz = z; lr = R;
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, ground(x + p.getX(i) * R, z + p.getZ(i) * R) - gy + 0.05);
    p.needsUpdate = true;
  };
  return m;
}

// ---------- feixes verticais ----------
const QUAD = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
function instanced(base, n, attrs) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  for (const k of ['position', 'normal', 'uv']) if (base.attributes[k]) g.setAttribute(k, base.attributes[k]);
  for (const [k, [size, arr]] of Object.entries(attrs)) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(arr), size));
  g.instanceCount = n;
  return g;
}
export function shafts({ n = 26, center = false, seed = 7 } = {}) {
  const rnd = seq(seed), s = [], t = [];
  for (let i = 0; i < n; i++) {
    const thick = i % 4 === 0;
    s.push(rnd() * TAU, center ? 0 : 0.45 + Math.sqrt(rnd()) * 0.55, 0.45 + rnd() * 0.55, center ? 0.1 + i * 0.16 : thick ? 0.34 + rnd() * 0.3 : 0.05 + rnd() * 0.09);
    t.push(rnd() * 50, 0.6 + rnd() * 1.4, thick ? 0.38 : 1, rnd() < 0.5 ? -1 : 1);
  }
  return mesh(instanced(QUAD, n, { aS: [4, s], aT: [4, t] }), material('feixe', `
    attribute vec4 aS, aT; varying vec2 vU; varying vec4 vT; uniform float uR, uH, uTaper;
    void main() {
      float a = aS.x + uTime * 0.12 * aT.w;
      vec3 b = (modelMatrix * vec4(cos(a) * aS.y * uR, 0.0, sin(a) * aS.y * uR, 1.0)).xyz;
      vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - b));
      float y = position.y;
      float beat = 0.72 + 0.28 * sin(uTime * aT.y * 3.0 + aT.x);
      b += r * position.x * aS.w * (1.0 + uTaper * y) + vec3(0.0, y * aS.z * uH * (0.8 + 0.2 * beat), 0.0);
      vU = vec2(position.x * 2.0, y); vT = vec4(aT.xyz, beat);
      gl_Position = projectionMatrix * viewMatrix * vec4(b, 1.0);
    }`, `
    varying vec2 vU; varying vec4 vT; uniform float uFlow;
    void main() {
      float x = abs(vU.x), y = vU.y;
      float core = exp(-x * x * 26.0), body = exp(-x * x * 4.5) * (1.0 - smoothstep(0.75, 1.0, x));
      float v = (1.0 - smoothstep(0.15, 1.0, y)) * smoothstep(0.0, 0.03, y);
      float run = 0.55 + 0.75 * pw(ns(vec3(vT.x * 9.0, y * 5.0 - uTime * uFlow * vT.y * 3.0, vT.x)), 2.0) * 1.6;
      vec3 c = uA * core * vT.z * 1.7 + uB * body * 0.75;
      gl_FragColor = vec4(c * v * run * vT.w * uFade * uGlow, 1.0);`, { uR: { value: 1 }, uH: { value: 6 }, uTaper: { value: 0 }, uFlow: { value: 1 } }));
}

const CYL = new THREE.CylinderGeometry(1, 1, 1, 48, 1, true).translate(0, 0.5, 0);
export function curtain() {
  return mesh(CYL, material('cortina', `varying vec3 vP; varying float vF;
    void main() { vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * vec3(position.x, 0.0, position.z)); vF = abs(dot(n, normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }`, `
    varying vec3 vP; varying float vF; uniform float uFlow;
    void main() {
      float a = atan(vP.z, vP.x);
      vec3 q = vec3(cos(a), sin(a), 0.0);
      float s = pw(ns(q * 11.0 + vec3(0.0, 0.0, uTime * 0.7)), 3.0) * 2.4 + pw(ns(q * 34.0 + vec3(3.0, 0.0, -uTime)), 5.0) * 4.0;
      float run = 0.6 + 0.8 * ns(vec3(q.xy * 6.0, vP.y * 4.0 - uTime * uFlow * 2.5));
      float v = pw(1.0 - vP.y, 1.6) * smoothstep(0.0, 0.02, vP.y);
      float rim = mix(1.0, 0.45, vF);
      gl_FragColor = vec4((uB * 0.32 + uB * s * 0.55 + uA * s * 0.16) * run * v * rim * uFade * uGlow, 1.0);`, { uFlow: { value: 1 } }));
}

// ---------- fitas de luz ----------
// lista: { at(u, out) ponto da fita (u 0..1), width, speed, gain, spin (rad/s em volta do y), n }
export function strands(list) {
  const pos = [], tan = [], d = [], e = [], ix = [], p = new THREE.Vector3(), q = new THREE.Vector3();
  let base = 0;
  list.forEach((S, k) => {
    const N = S.n || 120;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      S.at(Math.max(0, u - 0.002), p); S.at(Math.min(1, u + 0.002), q); q.sub(p).normalize();
      S.at(u, p);
      for (const side of [-1, 1]) { pos.push(p.x, p.y, p.z); tan.push(q.x, q.y, q.z); d.push(side, u, S.width, S.open ? 1 : 0); e.push(S.speed, S.gain ?? 1, S.spin || 0, (k * 0.618) % 1); }
      if (i < N) { const j = base + i * 2; ix.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); }
    }
    base += (N + 1) * 2;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aTan', new THREE.Float32BufferAttribute(tan, 3));
  g.setAttribute('aD', new THREE.Float32BufferAttribute(d, 4)); g.setAttribute('aE', new THREE.Float32BufferAttribute(e, 4)); g.setIndex(ix);
  return mesh(g, material('fita', `
    attribute vec3 aTan; attribute vec4 aD, aE; varying vec4 vD; varying vec4 vE; uniform float uW;
    void main() {
      float a = uTime * aE.z, c = cos(a), s = sin(a);
      mat3 R = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
      vec4 w = modelMatrix * vec4(R * position, 1.0);
      vec3 t = normalize(mat3(modelMatrix) * (R * aTan)), v = cameraPosition - w.xyz;
      vec3 side = normalize(cross(t, v));
      float u = aD.y, head = fract(u - uTime * aE.x + aE.w);
      float fat = 0.35 + 0.65 * head * head;
      w.xyz += side * aD.x * aD.z * uW * fat * (0.8 + 0.4 * ns(vec3(u * 14.0, aE.w * 30.0, uTime)));
      vD = vec4(aD.x, u, head, aD.w); vE = aE;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`, `
    varying vec4 vD; varying vec4 vE;
    void main() {
      float x = abs(vD.x), h = vD.z;
      float tail = 0.16 + 0.84 * pw(h, 2.2);
      tail *= 1.0 - smoothstep(0.985, 1.0, h) * (1.0 - vD.w);
      float thread = 0.55 + 0.9 * ns(vec3(vD.x * 3.0 + vE.w * 40.0, vD.y * 46.0 - uTime * vE.x * 20.0, 1.0));
      float core = exp(-x * x * 30.0), body = exp(-x * x * 5.0) * (1.0 - smoothstep(0.7, 1.0, x));
      float ends = mix(1.0, smoothstep(0.0, 0.12, vD.y) * (1.0 - smoothstep(0.92, 1.0, vD.y)), vD.w);
      vec3 c = uA * core * 2.1 + uB * body * 1.05;
      gl_FragColor = vec4(c * tail * thread * ends * vE.y * uFade * uGlow, 1.0);`, { uW: { value: 1 } }));
}
// anel inclinado: raio, altura, inclinação (rad) e para que lado inclina
export const ring = (r, y, tilt, yaw, wob = 0) => (u, o) => {
  const a = u * TAU, x = Math.cos(a) * r, z = Math.sin(a) * r * (1 - wob * 0.12), ty = z * Math.sin(tilt), tz = z * Math.cos(tilt), c = Math.cos(yaw), s = Math.sin(yaw);
  return o.set(x * c + tz * s, y + ty + Math.sin(a * 2 + yaw) * wob * 0.12, -x * s + tz * c);
};

// ---------- pedras ----------
function rockGeo() {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 0.72 + 0.42 * Math.abs(Math.sin(v.x * 5.1 + v.y * 3.7) * Math.cos(v.z * 4.3 - v.y * 2.1));
    p.setXYZ(i, v.x * k, v.y * k * 0.85, v.z * k);
  }
  return g;
}
let ROCK = null;
// lista: { u, v (eixos do plano da órbita), r, a, spin, y, rise, size, sx, sy }
export function rocks(list) {
  ROCK ||= rockGeo();
  const U = [], V = [], A = [], B = [];
  for (const o of list) { U.push(...o.u, o.r); V.push(...o.v, o.a); A.push(o.spin, o.y, o.rise || 0, o.size); B.push(Math.random() * 50, o.sx || 1, o.sy || 1, o.sway || 0); }
  return mesh(instanced(ROCK, list.length, { aU: [4, U], aV: [4, V], aA: [4, A], aB: [4, B] }), material('pedra', `
    attribute vec4 aU, aV, aA, aB; varying vec3 vW; varying float vS; uniform float uR, uH;
    mat3 rot(vec3 k, float a) { float c = cos(a), s = sin(a), o = 1.0 - c; return mat3(c + k.x*k.x*o, k.y*k.x*o + k.z*s, k.z*k.x*o - k.y*s, k.x*k.y*o - k.z*s, c + k.y*k.y*o, k.z*k.y*o + k.x*s, k.x*k.z*o + k.y*s, k.y*k.z*o - k.x*s, c + k.z*k.z*o); }
    void main() {
      float th = aV.w + uTime * aA.x;
      vec3 c = (cos(th) * aU.xyz + sin(th) * aV.xyz) * aU.w * uR;
      float k = 1.0;
      if (aA.z > 0.0) { float f = fract(uTime * aA.z + aB.x); c.y += (aA.y + f) * uH; k = smoothstep(0.0, 0.12, f) * (1.0 - smoothstep(0.75, 1.0, f)); }
      else c.y += aA.y * uH + sin(uTime * 1.3 + aB.x) * 0.12;
      k *= smoothstep(2.0, 8.0, distance(cameraPosition, (modelMatrix * vec4(c, 1.0)).xyz)) * 0.85 + 0.15;   // perto da câmera encolhe: não tapa a luta
      vec3 p = rot(normalize(vec3(sin(aB.x), 0.6, cos(aB.x))), uTime * (0.6 + fract(aB.x) * 1.8) + aB.x) * (position * vec3(aB.y, aB.z, 1.0)) * aA.w * k * uFade;
      vec4 w = modelMatrix * vec4(c + p, 1.0); vW = w.xyz; vS = fract(aB.x * 7.0);
      gl_Position = projectionMatrix * viewMatrix * w;
    }`, `
    varying vec3 vW; varying float vS;
    void main() {
      vec3 n = normalize(cross(dFdx(vW), dFdy(vW))), v = normalize(cameraPosition - vW);
      float f = 1.0 - abs(dot(n, v)), up = 0.5 + 0.5 * n.y;
      float crack = smoothstep(0.06, 0.0, abs(ns(vW * 7.0 + vS * 9.0) - 0.5));
      vec3 c = uC * (0.03 + 0.12 * up) + uB * (pw(f, 3.4) * 1.1 + (1.0 - up) * 0.05) + uB * crack * 0.16 * uGlow;
      gl_FragColor = vec4(c, 1.0);`, { uR: { value: 1 }, uH: { value: 1 } }, { transparent: false, depthWrite: true, blending: THREE.NormalBlending, side: THREE.DoubleSide }), 5);
}

// ---------- planeta negro ----------
const BALL = new THREE.SphereGeometry(1, 40, 26), CARD = new THREE.PlaneGeometry(2, 2);
export function planet() {
  const body = mesh(BALL, material('planeta', `varying vec3 vN, vV, vP; void main() { vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`, `
    varying vec3 vN, vV, vP; uniform float uFlash;
    void main() {
      float f = 1.0 - max(0.0, dot(normalize(vN), normalize(vV)));
      float s = fb(vP * 2.4 + vec3(uTime * 0.15, 0.0, 0.0));
      vec3 c = mix(vec3(0.004, 0.002, 0.012), uC * 0.55, smoothstep(0.45, 0.8, s));
      c += uB * pw(f, 3.2) * 1.5 + uA * pw(f, 9.0) * 1.8 + uB * uFlash * (0.4 + s) * 2.5;
      gl_FragColor = vec4(c, 1.0);`, { uFlash: { value: 0 } }, { transparent: false, depthWrite: true, blending: THREE.NormalBlending, side: THREE.FrontSide }), 5);
  const halo = mesh(CARD, material('halo', `varying vec2 vU; void main() { vU = position.xy; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); float s = length(modelMatrix[0].xyz); c.xy += position.xy * s; gl_Position = projectionMatrix * c; }`, `
    varying vec2 vU; uniform float uFlash;
    void main() {
      float r = length(vU) * 1.7, d = r - 1.0;
      float g = d > 0.0 ? exp(-d * 6.0) : exp(d * 16.0);
      float a = atan(vU.y, vU.x), n = 0.6 + 0.7 * ns(vec3(cos(a) * 3.0, sin(a) * 3.0, uTime * 2.0));
      g *= 1.0 - smoothstep(1.4, 1.7, r);
      gl_FragColor = vec4((uB * g * n * 0.8 + uA * exp(-abs(d) * 26.0) * 0.7) * (1.0 + uFlash * 4.0) * uFade * uGlow, 1.0);`, { uFlash: { value: 0 } }));
  halo.scale.setScalar(1.7);
  body.add(halo);
  body.userData.halo = halo;
  return body;
}

// ---------- cúpula ----------
const DOME = new THREE.SphereGeometry(1, 72, 30, 0, TAU, 0, Math.PI * 0.56);
const domeV = `varying vec3 vP, vN, vV; void main() { vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
export function dome() {
  // fundo (paredes de trás): a nebulosa com estrelas, tapa o cenário. Quem está dentro da cúpula aparece na frente dela
  const back = mesh(DOME, material('nebulosa', domeV, `
    varying vec3 vP, vN, vV; uniform float uInside;
    vec2 star(vec3 p, float n, float s) {
      vec3 q = p * n, i = floor(q), f = fract(q) - 0.5; float h = h3(i + s);
      vec3 o = (vec3(h3(i + 1.7), h3(i + 5.3), h3(i + 9.1)) - 0.5) * 0.6;
      float d = length(f - o), on = step(0.86, h);
      return vec2(on * exp(-d * d * 160.0) * (0.5 + 0.5 * sin(uTime * (2.0 + h * 5.0) + h * 40.0)), on * exp(-d * d * 26.0) * 0.35);
    }
    void main() {
      vec3 p = vP; float t = uTime * 0.06;
      float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
      vec3 w = vec3(fb(p * 1.7 + t), fb(p * 1.7 + 4.0 - t), fb(p * 1.7 + 9.0));
      float a = fb(p * 2.1 + w * 2.0 + vec3(0.0, -t * 2.0, 0.0)), b = fb(p * 4.6 + w * 2.6 - t * 3.0);
      vec3 c = mix(uC * 0.16, uC * 0.85, smoothstep(0.3, 0.62, a));
      c = mix(c, uB * 0.8, smoothstep(0.5, 0.78, a * 0.62 + b * 0.45) * 0.85);
      c += uA * pw(smoothstep(0.52, 0.86, b * 0.72 + a * 0.36), 2.2) * 0.9;
      vec2 s = star(p, 11.0, 0.0) + star(p, 23.0, 3.0) * 0.8;
      c += (uA * s.x * 2.6 + uB * s.y * 1.6) * uGlow;
      float low = exp(-max(0.0, p.y) * 9.0);                                 // luz do encontro com o chão
      c += (uB * 1.5 + uA * 0.7) * low * uGlow;
      c += (uB * pw(f, 2.4) * 0.9 + uA * pw(f, 9.0) * 2.2) * uGlow;        // vai clareando até a borda
      float al = mix(0.9, 0.3, uInside);
      gl_FragColor = vec4(c, clamp(al + pw(f, 4.0) + low * 0.5, 0.0, 1.0) * uFade);`, { uInside: { value: 0 } }, { blending: THREE.NormalBlending, side: THREE.BackSide }), 4);
  // frente: só a película e a borda
  const front = mesh(DOME, material('pelicula', domeV, `
    varying vec3 vP, vN, vV; uniform vec4 uHit;
    void main() {
      float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
      float n = fb(vP * 3.0 + vec3(0.0, -uTime * 0.35, uTime * 0.1));
      float veins = smoothstep(0.05, 0.0, abs(n - 0.5)) * 0.22;
      float low = exp(-max(0.0, vP.y) * 11.0);
      float d = distance(normalize(vP), uHit.xyz), age = uHit.w;             // onda onde um golpe bateu
      float h = age < 1.0 ? (exp(-pw((d - age * 1.3) / 0.07, 2.0)) + exp(-d * d * 30.0)) * (1.0 - age) * 2.5 : 0.0;
      vec3 c = uB * (pw(f, 3.0) * 0.9 + veins * (0.3 + f) + low * 0.8) + uA * (pw(f, 11.0) * 2.6 + low * 0.35 + h) + uB * h;
      gl_FragColor = vec4(c * uFade * uGlow, 1.0);`, { uHit: { value: new THREE.Vector4(0, 1, 0, 9) } }, { side: THREE.FrontSide }), 7);
  // em volta da silhueta: linha branca, chamas e riscos de luz saindo
  const rim = mesh(CARD, material('chamas', `varying vec2 vU; uniform float uS; void main() { vU = position.xy * uS; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy * uS * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * c; }`, `
    varying vec2 vU; uniform float uEdge, uOut;
    void main() {
      float r = length(vU) / uEdge, d = r - 1.0, a = atan(vU.x, vU.y);
      if (d < -0.12) discard;
      vec2 q = vec2(cos(a), sin(a));
      float fl = fb(vec3(q * 4.5, d * 5.0 - uTime * 1.3)), hi = ns(vec3(q * 2.2, uTime * 0.7));
      float len = 0.05 + 0.24 * hi * hi;
      float flame = d > 0.0 ? smoothstep(0.32, 0.75, fl + 0.42 - d / len * 0.62) * exp(-d / len * 1.3) : exp(d * 30.0);
      float line = exp(-d * d * 2600.0) * 1.9 + exp(-abs(d) * 34.0) * 0.75;
      float ray = 0.0;                                                        // riscos: cada um nasce, dispara para fora e some
      for (int i = 0; i < 12; i++) {
        float f = float(i), c = uTime * (0.45 + 0.3 * h1(f)) + h1(f + 9.0), k = fract(c), an = (h1(floor(c) * 7.0 + f * 3.1) - 0.5) * 3.6;
        float da = atan(sin(a - an), cos(a - an)), head = 0.05 + k * 1.15, along = d - head;
        ray += exp(-pw(da * r / 0.0065, 2.0)) * smoothstep(-0.42, 0.0, along) * (1.0 - smoothstep(0.0, 0.03, along)) * (1.0 - k) * step(0.0, d);
      }
      vec3 c = uA * (line + ray * 1.6 + flame * flame * 0.7) + uB * (flame * 1.5 + ray + exp(-max(0.0, d) * 7.0) * 0.32 * step(0.0, d));
      float out1 = 1.0 - smoothstep(0.8, 1.0, length(vU) / uOut);
      gl_FragColor = vec4(c * uFade * uGlow * out1, 1.0);`, { uS: { value: 2.2 }, uEdge: { value: 1 }, uOut: { value: 2.2 } }), 8);
  return { back, front, rim };
}

// ---------- conjuntos prontos (reaproveitados) ----------
const pool = new Map();
export function takeSet(kind, make, colors) {
  const free = pool.get(kind) || pool.set(kind, []).get(kind);
  const set = free.pop() || (() => { const g = new THREE.Group(), s = make(g); s.group = g; s.mats = []; g.traverse((o) => { if (o.material) s.mats.push(o.material); }); return s; })();
  set.kind = kind;
  for (const m of set.mats) { m.uniforms.uA.value.set(colors.a); m.uniforms.uB.value.set(colors.b); m.uniforms.uC.value.set(colors.c); m.uniforms.uGlow.value = colors.glow; m.uniforms.uFade.value = 0; }
  set.t = Math.random() * 20;
  return set;
}
export function giveSet(set, scene) { if (!set) return; scene.remove(set.group); pool.get(set.kind).push(set); }
// tempo e transparência de todas as peças
export function tickSet(set, dt, fade) { set.t += dt; for (const m of set.mats) { m.uniforms.uTime.value = set.t; m.uniforms.uFade.value = fade; } }
export const colorsOf = (sh) => ({ a: sh.colorA, b: sh.colorB, c: sh.colorC || sh.colorB, glow: Math.max(0, sh.intensity) });
export { seq, TAU };
