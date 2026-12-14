import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Efeito de shader dos poderes criados no editor. Um material por configuração (guardado:
// o mesmo shader não é compilado de novo a cada lançamento). Cada objeto que usa o material
// tem a própria transparência/tempo (powerMesh → mesh.userData.fade / seed).
//
// GLSL próprio (predefinição "custom"): o corpo de uma função que precisa preencher
//   vec3 col;  float alpha;
// Pode usar: vUv, vPos (posição no objeto, -1..1), vN (normal), fres (0 no meio → 1 na borda),
//   t (tempo × velocidade), uA, uB (cores), uNoise (escala do ruído), noise(vec3), fbm(vec3), seed.
// ---------------------------------------------------------------------------
export const GLSL_EXAMPLE = `// listras que giram em volta do poder
float a = atan(vPos.z, vPos.x);
float s = sin(a * 6.0 + vPos.y * uNoise * 3.0 - t * 4.0);
col = mix(uB, uA, smoothstep(0.2, 1.0, s));
alpha = smoothstep(-0.2, 0.8, s) * (0.4 + fres);`;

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
};

const VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vPos;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    vUv = uv;
    vPos = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragOf = (body, additive) => /* glsl */ `
  uniform float uTime, uSpeed, uNoise, uFres, uIntensity, uAlpha, uSeed;
  uniform vec3 uA, uB;
  varying vec2 vUv;
  varying vec3 vPos;
  varying vec3 vN;
  varying vec3 vView;
  float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
  void main() {
    float t = uTime * uSpeed;
    float seed = uSeed;
    float fres = 1.0 - abs(dot(normalize(vN), normalize(vView)));
    vec3 col = uA;
    float alpha = 1.0;
    {
// ---corpo---
${body}
    }
    alpha = clamp(alpha, 0.0, 1.0) * uAlpha;
    if (alpha < 0.003) discard;
    ${additive ? 'gl_FragColor = vec4(col * uIntensity * alpha, 1.0);' : 'gl_FragColor = vec4(col * uIntensity, alpha);'}
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// número da linha de um erro de compilação → linha no texto do usuário (null se não for do corpo)
export function bodyLine(source, glLine) {
  const i = source.split('\n').findIndex((l) => l.includes('// ---corpo---'));
  return i < 0 ? null : glLine - (i + 1);
}

const cache = new Map(); // chave da configuração → material
const _c = new THREE.Color();
const t0 = performance.now();

// shader (do poder) → material; o mesmo para a mesma configuração
export function powerMaterial(sh) {
  const body = sh.preset === 'custom' ? (sh.glsl || GLSL_EXAMPLE) : PRESETS[sh.preset] || PRESETS.glow;
  const key = (sh.additive ? 'a' : 'n') + body;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uSpeed: { value: 1 }, uNoise: { value: 2 }, uFres: { value: 2 }, uIntensity: { value: 1 }, uAlpha: { value: 1 }, uSeed: { value: 0 },
        uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() },
      },
      vertexShader: VERT, fragmentShader: fragOf(body, sh.additive),
      transparent: true, depthWrite: false, side: THREE.FrontSide, // só a frente: as duas faces somariam luz e estourariam em branco
      blending: sh.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    m.userData.own = false;
    cache.set(key, m);
  }
  return m;
}

// Objeto com o efeito: mesh.userData.fade (0..1) e .seed mudam por objeto; sh pode mudar ao vivo (editor).
export function powerMesh(geo, sh) {
  const mesh = new THREE.Mesh(geo, powerMaterial(sh));
  mesh.renderOrder = 6;
  mesh.frustumCulled = false;
  mesh.userData.fade = 1;
  mesh.userData.seed = Math.random() * 50;
  mesh.userData.sh = sh;
  mesh.onBeforeRender = () => {
    const m = mesh.material, u = m.uniforms, s = mesh.userData.sh;
    u.uTime.value = (performance.now() - t0) / 1000;
    u.uSpeed.value = s.speed; u.uNoise.value = s.noise; u.uFres.value = s.fresnel;
    u.uIntensity.value = s.intensity; u.uAlpha.value = s.opacity * mesh.userData.fade; u.uSeed.value = mesh.userData.seed;
    u.uA.value.copy(_c.set(s.colorA)); u.uB.value.copy(_c.set(s.colorB));
    m.uniformsNeedUpdate = true; // vários objetos com o mesmo material, cada um com seus valores
  };
  return mesh;
}

// formas (tamanho 1; o poder escala)
export const GEO = {
  sphere: new THREE.SphereGeometry(1, 32, 20),
  // cilindro de altura 1 com a base em y=0 (feixe e coluna)
  column: new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0),
  ring: new THREE.RingGeometry(0.75, 1, 64).rotateX(-Math.PI / 2),
};
