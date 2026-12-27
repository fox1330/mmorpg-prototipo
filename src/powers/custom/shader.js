import * as THREE from 'three';
import { OK_GLSL } from '../../look/safe.js';

// ---------------------------------------------------------------------------
// Efeito de shader dos poderes criados no editor (núcleo e camadas). Um material por código (guardado:
// o mesmo shader não é compilado de novo a cada lançamento). Cada objeto que usa o material tem os
// próprios valores (powerMesh → mesh.userData.fade / seed / sh / grow), postos logo antes de desenhar.
//
// Três jeitos, do mais simples ao mais livre:
//   preset     PRESETS abaixo, com cores A/B/C, ruído, velocidade, borda...
//   'custom'   o corpo de uma função que preenche  vec3 col; float alpha;  (e, se quiser, "vert": corpo que
//              mexe em  vec3 pos  no vertex shader). Pode usar: vUv, vPos (no objeto), vN, fres (0 meio → 1 borda),
//              t (tempo × velocidade), time, uA, uB, uC (cores), uNoise, uFres, uGrow (0..1 crescimento), seed,
//              noise(vec3), fbm(vec3), ro/rd (câmera e direção do olhar no espaço do objeto: raymarching)
//   'full'     vertex e fragment shader INTEIROS (ex.: copiados de um poder do jogo, shader-lib.js)
// Valores próprios (uniforms): sh.uniforms = [{ n: 'uForca', v: 1.5 }, { n: 'uCor', v: [1, 0.5, 0] }]
// ---------------------------------------------------------------------------
export const GLSL_EXAMPLE = `// listras que giram em volta do poder
float a = atan(vPos.z, vPos.x);
float s = sin(a * 6.0 + vPos.y * uNoise * 3.0 - t * 4.0);
col = mix(uB, uA, smoothstep(0.2, 1.0, s));
alpha = smoothstep(-0.2, 0.8, s) * (0.4 + fres);`;
export const VERT_EXAMPLE = `// superfície ondulando (pos: ponto do objeto; normal: para fora)
pos += normal * (fbm(pos * uNoise + vec3(0.0, -t, seed)) - 0.5) * 0.4;`;

const PRESETS = {
  glow: `
    float k = pow(1.0 - fres, 1.6);
    float n = fbm(vPos * uNoise + vec3(0.0, -t, seed));
    col = mix(uB, uA, k * (0.7 + 0.3 * n));
    alpha = 0.25 + 0.75 * k;`,
  plasma: `
    float n = fbm(vPos * uNoise + vec3(t * 0.7, -t, t * 0.3 + seed));
    col = mix(uB, uA, smoothstep(0.35, 0.8, n));
    alpha = smoothstep(0.25, 0.7, n) * (0.5 + 0.5 * (1.0 - fres)) + fres * 0.3;`,
  shield: `
    float e = pow(fres, uFres);
    float n = noise(vPos * uNoise * 2.0 + vec3(0.0, t, seed));
    col = mix(uB, uA, e);
    alpha = clamp(e * (0.7 + 0.6 * n) + 0.04, 0.0, 1.0);`,
  rings: `
    // faixas que correm ao longo do poder (eixo y do objeto: a altura do feixe/coluna)
    float s = 0.5 + 0.5 * sin(vPos.y * uNoise * 3.0 - t * 6.0);
    s = pow(s, 4.0);
    col = mix(uB, uA, s);
    alpha = s * (0.4 + 0.6 * (1.0 - fres)) + 0.08;`,
  flame: `
    float h = vPos.y * 0.5 + 0.5;
    float n = fbm(vPos * uNoise + vec3(0.0, -t * 2.0, seed));
    float m = smoothstep(0.15, 0.9, n + (1.0 - h) * 0.45 - h * 0.25);
    col = mix(uB, uA, m * m);
    alpha = m * (1.0 - fres * 0.6);`,
  electric: `
    float n = fbm(vPos * uNoise + vec3(t, -t * 0.5, seed));
    float v = 1.0 - smoothstep(0.0, 0.06, abs(n - 0.5));
    col = mix(uB, uA, v);
    alpha = clamp(v + fres * 0.25 + 0.05, 0.0, 1.0);`,
  // feixe forte saindo do centro (coluna: forte na base, some na ponta)
  jet: `
    float k = pow(1.0 - fres, 1.5);
    float n = noise(vec3(vPos.x * 3.0, vPos.y * uNoise * 6.0 - t * 5.0, vPos.z * 3.0 + seed));
    float tip = pow(1.0 - clamp(vPos.y, 0.0, 1.0), uFres);
    col = mix(mix(uC, uB, tip), uA, k * tip);
    alpha = k * tip * (0.75 + 0.4 * n);`,
  // disco girando (anel ou disco): faixas em espiral, quente por dentro
  accretion: `
    float r = length(vPos.xz);
    float a = atan(vPos.z, vPos.x);
    float w = a + t * 1.6 / max(0.15, r) ;
    float n = fbm(vec3(cos(w) * r, sin(w) * r, seed) * uNoise * 1.6);
    float f = fbm(vec3(r * uNoise * 9.0, w * 0.6, seed + 3.0));
    float body = smoothstep(0.25, 0.36, r) * (1.0 - smoothstep(0.6, 1.0, r));
    float d = body * smoothstep(0.25, 0.75, n * 0.6 + f * 0.6);
    col = mix(mix(uC, uB, 1.0 - smoothstep(0.45, 0.95, r)), uA, 1.0 - smoothstep(0.28, 0.55, r));
    alpha = d;`,
  // sombra: preto sólido com borda fina brilhante
  void: `
    float e = pow(fres, uFres * 2.0);
    col = mix(vec3(0.0), uA, e);
    alpha = 1.0;`,
  // Buraco negro de verdade: cada raio do olhar é curvado pela gravidade (raymarching na esfera de raio 1).
  // O raio que cai no centro fica preto; os que passam perto dão a volta e mostram o disco por cima e por
  // baixo (o "anel" do horizonte). Cores: A = dentro do disco, B = meio, C = borda. Borda (fresnel) = nitidez
  // do anel; Ruído = riscos do disco. A sombra ocupa ~26% do raio da esfera.
  blackhole: `
    const float RS = 0.1;                       // raio do horizonte (a sombra parece 2,6x maior)
    vec3 p = ro + rd * max(0.0, hitNear(ro, rd, 1.0));
    vec3 v = rd;
    vec3 hv = cross(p, v);
    float h2 = dot(hv, hv);
    vec3 light = vec3(0.0);
    float trans = 1.0, minR = 1e3;
    bool fell = false, got = false;
    vec3 minP = p;
    p += v * 0.03 * hash3(vec3(gl_FragCoord.xy, 1.0));       // esconde as faixas dos passos
    for (int i = 0; i < 72; i++) {
      float r = length(p);
      if (r < RS) { fell = true; if (!got) hitP = p; got = true; break; }
      if (r > 1.02 && dot(p, v) > 0.0) break;
      if (r < minR) { minR = r; minP = p; }
      float stp = clamp((r - RS) * 0.22, 0.008, 0.06);
      vec3 q = p + v * stp;
      if (p.y * q.y < 0.0) {                                  // passou pelo plano do disco
        vec3 c = mix(p, q, abs(p.y) / max(1e-5, abs(p.y) + abs(q.y)));
        float d = length(c.xz);
        if (d > 0.21 && d < 0.95) {
          float w = atan(c.z, c.x) + t * 0.22 / pow(d, 1.5);  // por dentro gira mais rápido
          vec2 cs = vec2(cos(w), sin(w));
          float n = fbm(vec3(cs * d * uNoise * 2.2, seed));
          float f = fbm(vec3(d * uNoise * 14.0, cs * 1.2 + seed));
          float edge = smoothstep(0.21, 0.27, d) * (1.0 - smoothstep(0.42, 0.95, d));
          float dens = edge * smoothstep(0.18, 0.8, n * 0.55 + f * 0.65);
          vec3 dc = mix(mix(uC, uB, 1.0 - smoothstep(0.42, 0.8, d)), uA, 1.0 - smoothstep(0.22, 0.42, d));
          vec3 spin = normalize(vec3(c.z, 0.0, -c.x));
          float beam = pow(1.0 + 0.5 * dot(spin, -v), 3.0);   // o lado que vem na direção do olhar brilha mais
          float hot = 0.5 + 2.4 * pow(0.24 / d, 2.2);
          light += trans * dc * dens * beam * hot;
          if (!got && dens > 0.05) { hitP = c; got = true; }   // profundidade: onde a luz do disco aparece primeiro
          trans *= 1.0 - clamp(dens * 0.85, 0.0, 0.95);
        }
      }
      v += -1.5 * RS * h2 * p / pow(r, 5.0) * stp;            // curva da luz
      v = normalize(v);
      p = q;
    }
    // anel de fótons: linha fina e muito forte em volta da sombra
    float ring = exp(-pow(max(0.0, minR - RS * 1.5) / (RS * 0.16), 1.0) * uFres * 0.5);
    if (!fell) light += trans * mix(uA, vec3(1.0), 0.35) * ring * 2.2;
    // brilho suave em volta (só fora da sombra)
    float halo = exp(-max(0.0, minR - RS * 1.5) * 7.0) * (1.0 - smoothstep(0.55, 1.0, minR));
    if (!fell) light += trans * mix(uC, uB, halo) * halo * 0.22;
    if (!got) hitP = minP;                                    // só anel/brilho: o ponto mais perto do centro
    col = light;
    alpha = fell ? 1.0 : 1.0 - trans;`,
};

const COMMON = /* glsl */ `
  uniform float uTime, uSpeed, uNoise, uFres, uIntensity, uAlpha, uSeed, uGrow;
  uniform vec3 uA, uB, uC;
  float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
`;
const declOf = (list) => list.map(({ n, v }) => `uniform ${Array.isArray(v) ? 'vec' + v.length : 'float'} ${n};`).join('\n');

const vertOf = (body, decl) => /* glsl */ `
  #include <common>
  #include <skinning_pars_vertex>
  varying vec2 vUv;
  varying vec3 vPos;
  varying vec3 vN;
  varying vec3 vView;
  varying vec3 vCam;
  ${COMMON}
  ${decl}
  void main() {
    vUv = uv;
    vec3 transformed = position;
    vec3 objectNormal = normal;
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <skinning_vertex>
    vec3 pos = transformed;
    float t = uTime * uSpeed, time = uTime, seed = uSeed;
    {
// ---corpo---
${body}
    }
    vPos = pos;
    vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    vN = normalize(normalMatrix * objectNormal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

// modo da luz: add = soma · light = soma a luz e tapa o fundo pelo alpha · normal = cor opaca
// depth: o corpo diz em  hitP  (no objeto) onde está o que desenhou; a profundidade sai de lá, não da casca
// (assim quem está entre a câmera e o buraco negro fica na frente, mesmo dentro da esfera)
const fragOf = (body, mode, decl, depth) => /* glsl */ `${OK_GLSL}
  ${depth ? 'uniform mat4 uMVP;' : ''}
  varying vec2 vUv;
  varying vec3 vPos;
  varying vec3 vN;
  varying vec3 vView;
  varying vec3 vCam;
  ${COMMON}
  ${decl}
  // distância até entrar na esfera de raio R (0 = já está dentro)
  float hitNear(vec3 o, vec3 d, float R) { float b = dot(o, d), c = dot(o, o) - R * R, h = b * b - c; return h < 0.0 ? 0.0 : max(0.0, -b - sqrt(h)); }
  void main() {
    float t = uTime * uSpeed, time = uTime;
    float seed = uSeed;
    float fres = 1.0 - abs(dot(normalize(vN), normalize(vView)));
    vec3 ro = vCam, rd = normalize(vPos - vCam);
    vec3 col = uA;
    float alpha = 1.0;
    vec3 hitP = vPos;
    {
// ---corpo---
${body}
    }
    if (ruim3(col) || ruim3(vec3(alpha))) discard;
    ${depth ? 'vec4 cp = uMVP * vec4(hitP, 1.0); gl_FragDepth = cp.w > 0.0 ? clamp((cp.z / cp.w) * 0.5 + 0.5, 0.0, 1.0) : 0.0;' : ''}
    alpha = clamp(alpha, 0.0, 1.0) * uAlpha;
    ${mode === 'add' ? 'if (alpha < 0.003) discard;\n    gl_FragColor = vec4(col * uIntensity * alpha, 1.0);'
    : mode === 'light' ? 'gl_FragColor = vec4(col * uIntensity * uAlpha, alpha);'
      : 'if (alpha < 0.003) discard;\n    gl_FragColor = vec4(col * uIntensity, alpha);'}
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// número da linha de um erro de compilação → linha no texto do usuário (null se não for do corpo)
export function bodyLine(source, glLine) {
  const i = source.split('\n').findIndex((l) => l.includes('// ---corpo---'));
  return i < 0 ? null : glLine - (i + 1);
}

const cache = new Map(); // chave do código → material
const _c = new THREE.Color(), _s = new THREE.Vector3();
const t0 = performance.now();
export const shaderTime = () => (performance.now() - t0) / 1000;

const blendOf = (sh) => (sh.blend && sh.blend !== 'auto' ? sh.blend : sh.preset === 'blackhole' ? 'light' : sh.additive === false ? 'normal' : 'add');
const SIDES = { front: THREE.FrontSide, back: THREE.BackSide, double: THREE.DoubleSide };
// raymarching (buraco negro): desenha pela face de trás (aparece também com a câmera dentro da esfera)
// e calcula a própria profundidade (fragOf → depth)
const marches = (sh) => sh.preset === 'blackhole';
const toVal = (v) => (Array.isArray(v) ? new [null, null, THREE.Vector2, THREE.Vector3, THREE.Vector4][v.length](...v) : v);
export const defaultSide = (sh) => (marches(sh) ? THREE.BackSide : SIDES[sh.side] ?? THREE.FrontSide);

// shader (do poder ou de uma camada) → material; o mesmo para o mesmo código
export function powerMaterial(sh) {
  const mode = blendOf(sh), list = sh.uniforms || [], side = defaultSide(sh);
  const full = sh.preset === 'full' && sh.glsl && sh.vert;
  const body = full ? sh.glsl : sh.preset === 'custom' ? (sh.glsl || GLSL_EXAMPLE) : PRESETS[sh.preset] || PRESETS.glow;
  const vbody = full || sh.preset === 'custom' ? sh.vert || '' : '';
  const depth = marches(sh);
  const key = [mode, side, depth ? 'D' : '', full ? 'F' : '', list.map((u) => u.n + (Array.isArray(u.v) ? u.v.length : '')).join(','), vbody, body].join('|');
  let m = cache.get(key);
  if (m) return m;
  const uniforms = {
    uTime: { value: 0 }, uSpeed: { value: 1 }, uNoise: { value: 2 }, uFres: { value: 2 }, uIntensity: { value: 1 }, uAlpha: { value: 1 }, uSeed: { value: 0 }, uGrow: { value: 1 },
    uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() },
  };
  for (const u of list) uniforms[u.n] = { value: toVal(u.v) };
  if (depth) uniforms.uMVP = { value: new THREE.Matrix4() };
  const fog = !!full && /fog_pars_fragment/.test(sh.glsl);
  if (full) for (const [n, v] of [['uOpacity', 1], ['uBottom', [0, 0, 0]], ['uTop', [0, 1, 0]], ['uCenter', [0, 0, 0]]]) uniforms[n] ||= { value: toVal(v) };
  if (fog) Object.assign(uniforms, THREE.UniformsUtils.clone(THREE.UniformsLib.fog));
  const decl = declOf(list);
  m = new THREE.ShaderMaterial({
    uniforms, fog,
    vertexShader: full ? sh.vert : vertOf(vbody, decl), fragmentShader: full ? sh.glsl : fragOf(body, mode, decl, depth),
    transparent: true, depthWrite: false, side, // padrão: só a frente (as duas faces somariam luz e estourariam em branco)
    blending: mode === 'add' ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  if (mode === 'light') { m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; }
  m.userData.own = false;
  m.userData.sky = full;
  cache.set(key, m);
  return m;
}

// põe os valores do objeto no material logo antes de desenhar (vários objetos usam o mesmo material)
export function bindShader(mesh) {
  mesh.onBeforeRender = (r, sc, cam) => {
    const m = mesh.material, u = m.uniforms, d = mesh.userData, s = d.sh;
    if (!u?.uTime) return;
    if (u.uMVP && cam) u.uMVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(mesh.matrixWorld);
    u.uTime.value = shaderTime();
    u.uSpeed.value = s.speed; u.uNoise.value = s.noise; u.uFres.value = s.fresnel; u.uGrow.value = d.grow ?? 1;
    u.uIntensity.value = s.intensity; u.uAlpha.value = s.opacity * d.fade; u.uSeed.value = d.seed;
    u.uA.value.copy(_c.set(s.colorA)); u.uB.value.copy(_c.set(s.colorB)); u.uC.value.copy(_c.set(s.colorC || s.colorB));
    for (const { n, v } of s.uniforms || []) if (u[n]) { if (Array.isArray(v)) u[n].value.fromArray(v); else u[n].value = v; }
    if (m.userData.sky) {
      // shaders copiados do jogo: o que o poder original mudava todo quadro vem do lugar/tamanho da camada
      const own = (n) => s.uniforms?.find((x) => x.n === n)?.v;
      u.uOpacity.value = (own('uOpacity') ?? 1) * s.opacity * d.fade;
      if (own('uSeed') !== undefined) u.uSeed.value = own('uSeed') + d.seed;
      const e = mesh.matrixWorld.elements;
      _s.set(e[4], e[5], e[6]);
      u.uBottom.value.set(e[12], e[13], e[14]); u.uTop.value.copy(u.uBottom.value).add(_s); u.uCenter.value.copy(u.uBottom.value);
    }
    m.uniformsNeedUpdate = true;
  };
  return mesh;
}

// Objeto com o efeito: mesh.userData.fade (0..1), .grow e .seed mudam por objeto; sh pode mudar ao vivo (editor).
export function powerMesh(geo, sh) {
  const mesh = new THREE.Mesh(geo, powerMaterial(sh));
  mesh.renderOrder = 6;
  mesh.frustumCulled = false;
  Object.assign(mesh.userData, { fade: 1, grow: 1, seed: Math.random() * 50, sh });
  return bindShader(mesh);
}

// lâmina em meia-lua (a da Palma Cortante): uv.x ao longo, uv.y da borda de trás para a da frente
function arcGeometry() {
  const N = 48, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const k = i / N, a = (k - 0.5) * 2.2, w = Math.sin(Math.PI * k) * 0.16 + 0.01;
    for (const [v, r] of [[0, 1 - w], [1, 1 + w * 0.3]]) { pos.push(Math.sin(a) * r, 0, Math.cos(a) * r); uv.push(k, v); }
    if (i < N) { const j = i * 2; idx.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// formas (tamanho 1; o poder escala)
const MAKE = {
  sphere: () => new THREE.SphereGeometry(1, 48, 32),
  column: () => new THREE.CylinderGeometry(1, 1, 1, 32, 12, true).translate(0, 0.5, 0), // base em y=0 (feixe e coluna)
  ring: () => new THREE.RingGeometry(0.75, 1, 64).rotateX(-Math.PI / 2),
  disc: () => new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2),
  cone: () => new THREE.CylinderGeometry(1, 0.05, 1, 40, 24, true).translate(0, 0.5, 0),
  funnel: () => new THREE.CylinderGeometry(1, 1, 1, 56, 80, true).translate(0, 0.5, 0), // a malha do funil do Tornado
  torus: () => new THREE.TorusGeometry(1, 0.12, 20, 96).rotateX(Math.PI / 2),
  box: () => new THREE.BoxGeometry(1, 1, 1, 8, 8, 8),
  plane: () => new THREE.PlaneGeometry(2, 2, 32, 32),                             // quadro em pé (com "vira para a câmera": sprite)
  ground: () => new THREE.PlaneGeometry(2, 2, 64, 64).rotateX(-Math.PI / 2),      // plano deitado (a malha da nuvem do Tornado)
  arc: arcGeometry,
  rock: () => new THREE.IcosahedronGeometry(1, 1),
  spike: () => new THREE.ConeGeometry(0.5, 1, 8, 4).translate(0, 0.5, 0),
};
export const GEO = {};
for (const [k, f] of Object.entries(MAKE)) { let g = null; Object.defineProperty(GEO, k, { enumerable: true, get: () => (g ||= f()) }); }
