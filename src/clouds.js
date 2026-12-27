import * as THREE from 'three';
import { wind } from './wind.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// ---------------------------------------------------------------------------
// Nuvens com 3 modos (trocáveis em tempo real):
//  - 'Simples':     tufos (billboards) instanciados em volta da câmera. Barato.
//  - 'Volumétrica': raymarching numa camada de nuvens com ruído 3D e luz do sol,
//                   no espaço do mundo (oclusão pela cena, atravessável), como pós-processo.
//  - 'Nenhuma'
// As duas se movem com o vento e usam as cores da hora do dia.
// ---------------------------------------------------------------------------

export const CLOUD_MODES = ['Nenhuma', 'Simples', 'Volumétrica'];

export function createClouds({ scene, sky }) {
  const settings = {
    mode: 'Volumétrica',
    coverage: 0.5,     // 0 = céu limpo, 1 = encoberto
    density: 1.0,
    speed: 1.0,        // multiplicador do vento
    // volumétrica
    bottom: 220,       // base da camada (m): baixa o bastante para os picos furarem e para voar até ela
    thickness: 380,    // espessura (m)
    maxDistance: 9000, // até onde as nuvens aparecem (m)
    shadows: true,     // sombra das nuvens no chão
    shadowStrength: 0.5,
    behindMountains: true, // montanhas distantes ficam atrás das nuvens (fundo de cenário)
    backdrop: 900,         // a partir dessa distância (m) o cenário conta como fundo
    scale: 1.0,        // tamanho das formações
    steps: 40,         // passos do raymarching (qualidade)
    lightSteps: 3,
    resolution: 0.5,   // fração da resolução da tela
    // simples
    simpleCount: 140,
    simpleHeight: 380,
    simpleSize: 1.0,
  };

  const offset = new THREE.Vector2();
  let time = 0;

  // ======================= SIMPLES =======================
  const AREA = 5000;
  const MAX_CLUSTERS = 400, PUFFS = 9;
  const sGeo = new THREE.InstancedBufferGeometry();
  sGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
  sGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  sGeo.setIndex([0, 1, 2, 2, 1, 3]);
  const cl = new Float32Array(MAX_CLUSTERS * PUFFS * 4);
  const pf = new Float32Array(MAX_CLUSTERS * PUFFS * 4);
  for (let c = 0; c < MAX_CLUSTERS; c++) {
    const cx = Math.random(), cz = Math.random(), visRank = Math.random(), sc = 0.6 + Math.random() * 0.9;
    const len = 1 + Math.random() * 1.2;
    for (let p = 0; p < PUFFS; p++) {
      const i = (c * PUFFS + p) * 4;
      cl.set([cx, cz, visRank, sc], i);
      const u = (p / (PUFFS - 1)) * 2 - 1; // ao longo da nuvem
      const bump = 1 - u * u;
      pf.set([u * 90 * len + (Math.random() - 0.5) * 30, bump * 25 + Math.random() * 15, (Math.random() - 0.5) * 50, 70 + bump * 60 + Math.random() * 30], i);
    }
  }
  sGeo.setAttribute('aCluster', new THREE.InstancedBufferAttribute(cl, 4));
  sGeo.setAttribute('aPuff', new THREE.InstancedBufferAttribute(pf, 4));

  const sUni = {
    uCam: { value: new THREE.Vector3() },
    uOffset: { value: offset },
    uArea: { value: AREA },
    uHeight: { value: settings.simpleHeight },
    uSize: { value: 1 },
    uCoverage: { value: settings.coverage },
    uOpacity: { value: 1 },
    uLit: { value: new THREE.Color(1, 1, 1) },
    uShade: { value: new THREE.Color(0.6, 0.65, 0.75) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uHorizon: { value: new THREE.Color() },
  };
  const sMat = new THREE.ShaderMaterial({
    uniforms: sUni,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 aCluster; // x,z (0..1), rank de visibilidade, escala
      attribute vec4 aPuff;    // offset xyz, tamanho
      uniform vec3 uCam; uniform vec2 uOffset; uniform float uArea, uHeight, uSize, uCoverage;
      uniform vec3 uSunDir;
      varying vec2 vUv; varying float vShade; varying float vFade; varying float vSun;
      void main() {
        vec2 base = aCluster.xy * uArea + uOffset;
        float hs = uArea * 0.5;
        vec2 rel = mod(base - uCam.xz + hs, uArea) - hs;
        float vis = smoothstep(aCluster.z - 0.05, aCluster.z, uCoverage);
        float edge = 1.0 - smoothstep(hs * 0.6, hs * 0.95, length(rel));
        vec3 center = vec3(uCam.x + rel.x, uHeight, uCam.z + rel.y) + aPuff.xyz * aCluster.w * uSize;
        float size = aPuff.w * aCluster.w * uSize * vis;
        // billboard: eixos direita/cima da câmera
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 wp = center + (right * position.x + up * position.y) * size;
        vUv = uv;
        vShade = clamp(0.35 + aPuff.y / 45.0 + position.y * 0.5, 0.0, 1.0);
        vFade = edge * vis;
        vec3 toC = normalize(center - cameraPosition);
        vSun = pow(max(dot(toC, uSunDir), 0.0), 6.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      uniform vec3 uLit, uShade, uHorizon; uniform float uOpacity;
      varying vec2 vUv; varying float vShade; varying float vFade; varying float vSun;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec2 c = vUv * 2.0 - 1.0;
        float r = length(c);
        float n = noise(vUv * 4.0) * 0.5 + noise(vUv * 9.0) * 0.25;
        float a = smoothstep(1.0, 0.25, r + (n - 0.35) * 0.5) * vFade * uOpacity;
        if (a < 0.01) discard;
        vec3 col = mix(uShade, uLit, vShade) + uLit * vSun * 0.15;
        gl_FragColor = vec4(col, a * 0.92);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const simpleMesh = new THREE.Mesh(sGeo, sMat);
  simpleMesh.frustumCulled = false;
  simpleMesh.renderOrder = 1;
  scene.add(simpleMesh);

  // ======================= VOLUMÉTRICA (no espaço) =======================
  // A camada de nuvens existe de verdade no mundo (entre 'bottom' e 'top'):
  //  1) raymarch em resolução reduzida, da câmera até o primeiro obstáculo da cena
  //     (usa a profundidade da cena): montanhas e casas na frente tapam as nuvens,
  //     os picos furam a camada e dá para voar por dentro e por cima dela;
  //  2) composição em resolução cheia (upsample que respeita a profundidade) sobre a
  //     cena, antes dos raios de sol e do bloom; + sombras das nuvens no chão.
  const NOISE_GLSL = /* glsl */ `
    uniform vec2 uOffset;
    uniform float uTime, uBottom, uTop, uCoverage, uDensity, uScale;
    float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    float vnoise(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
                 mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
    }
    float fbm(vec3 p, int oct) {
      float a = 0.5, s = 0.0;
      for (int i = 0; i < 5; i++) {
        if (i >= oct) break;
        s += a * vnoise(p);
        p = p * 2.03 + vec3(1.7, 9.2, 3.1);
        a *= 0.5;
      }
      return s;
    }
    float cloudDensity(vec3 p, int oct) {
      float h = (p.y - uBottom) / (uTop - uBottom);
      if (h < 0.0 || h > 1.0) return 0.0;
      vec3 q = vec3(p.x + uOffset.x, p.y * 1.6, p.z + uOffset.y) * uScale;
      q += vec3(0.0, uTime * 0.012, 0.0); // a forma evolui devagar
      float n = fbm(q, oct);
      // base mais reta e topo arredondado (cúmulos)
      float shape = smoothstep(0.0, 0.12, h) * smoothstep(1.0, 0.45, h);
      float d = n * shape - mix(0.72, 0.3, uCoverage);
      return max(d, 0.0) * uDensity * 3.0;
    }
  `;
  const DEPTH_GLSL = /* glsl */ `
    #include <packing>
    uniform sampler2D tDepth;
    uniform float uNear, uFar, uBackdrop;
    // profundidade real (para a sombra das nuvens no chão)
    float sceneViewZRaw(vec2 uv) {
      float d = texture2D(tDepth, uv).x;
      if (d >= 0.99999) return -1e7; // céu
      return perspectiveDepthToViewZ(d, uNear, uFar);
    }
    // profundidade para as nuvens: o que está além de uBackdrop (montanhas) conta como céu,
    // então as nuvens passam na frente das montanhas
    float sceneViewZ(vec2 uv) {
      float z = sceneViewZRaw(uv);
      return -z > uBackdrop ? -1e7 : z;
    }
  `;
  const common = {
    uOffset: { value: offset },
    uTime: { value: 0 },
    uBottom: { value: 220 },
    uTop: { value: 600 },
    uCoverage: { value: 0.5 },
    uDensity: { value: 1 },
    uScale: { value: 1 / 650 },
    tDepth: { value: null },
    uNear: { value: 0.1 },
    uFar: { value: 12000 },
    uBackdrop: { value: 900 },
    uCamWorld: { value: new THREE.Matrix4() },
    uProjInv: { value: new THREE.Matrix4() },
    uCamPos: { value: new THREE.Vector3() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  };
  const vUni = {
    ...common,
    uSteps: { value: 48 },
    uLightSteps: { value: 3 },
    uMaxDist: { value: 9000 },
    uLit: { value: new THREE.Color(1, 1, 1) },
    uAmbient: { value: new THREE.Color(0.5, 0.6, 0.8) },
    uHorizon: { value: new THREE.Color(0.7, 0.8, 0.9) },
  };
  const QUAD_VS = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const vMat = new THREE.ShaderMaterial({
    uniforms: vUni,
    depthTest: false,
    depthWrite: false,
    vertexShader: QUAD_VS,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform mat4 uCamWorld, uProjInv;
      uniform vec3 uSunDir, uLit, uAmbient, uHorizon, uCamPos;
      uniform float uSteps, uLightSteps, uMaxDist;
      varying vec2 vUv;
      ${NOISE_GLSL}
      ${DEPTH_GLSL}

      void main() {
        vec4 v = uProjInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
        vec3 vdir = normalize(v.xyz / v.w);
        vec3 dir = normalize((uCamWorld * vec4(vdir, 0.0)).xyz);
        vec3 ro = uCamPos;

        // até onde o raio pode ir: o primeiro obstáculo da cena
        float tScene = sceneViewZ(vUv) / vdir.z;
        float tLimit = min(tScene, uMaxDist);

        // intervalo do raio dentro da camada [uBottom, uTop]
        float t0, t1;
        if (abs(dir.y) < 1e-4) {
          if (ro.y < uBottom || ro.y > uTop) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
          t0 = 0.0; t1 = tLimit;
        } else {
          float ta = (uBottom - ro.y) / dir.y, tb = (uTop - ro.y) / dir.y;
          t0 = max(min(ta, tb), 0.0);
          t1 = min(max(ta, tb), tLimit);
        }
        if (t1 <= t0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }

        float stepLen = (t1 - t0) / uSteps;
        float jitter = hash13(vec3(gl_FragCoord.xy, 7.0));
        float mu = dot(dir, uSunDir);
        float phase = 0.6 + 0.16 * pow(max(mu, 0.0), 8.0) + 0.1 * pow(max(mu, 0.0), 2.0); // brilho contra o sol
        float lstep = (uTop - uBottom) * 0.1;
        float sunUp = smoothstep(-0.05, 0.1, uSunDir.y);

        float T = 1.0;
        vec3 L = vec3(0.0);
        for (int i = 0; i < 128; i++) {
          if (float(i) >= uSteps) break;
          float t = t0 + (float(i) + jitter) * stepLen;
          vec3 p = ro + dir * t;
          float d = cloudDensity(p, t < 1700.0 ? 5 : 4);
          if (d > 0.002) {
            float ls = 0.0;
            for (int k = 0; k < 6; k++) {
              if (float(k) >= uLightSteps) break;
              ls += cloudDensity(p + uSunDir * (float(k) + 0.5) * lstep, 2);
            }
            float beer = 0.12 + 0.88 * exp(-ls * lstep * 0.022);
            float powder = 1.0 - exp(-d * 4.0);
            float hfrac = clamp((p.y - uBottom) / (uTop - uBottom), 0.0, 1.0);
            vec3 col = uLit * beer * phase * mix(0.6, 1.0, powder) * sunUp + uAmbient * mix(0.32, 1.0, hfrac) * mix(1.0, 0.72, clamp(d * 1.4, 0.0, 1.0)); // miolo e base mais escuros: a nuvem tem volume
            // perspectiva aérea: nuvens distantes se misturam com o horizonte e somem
            float far = smoothstep(uMaxDist * 0.35, uMaxDist, t);
            col = mix(col, uHorizon, far * 0.7);
            float a = (1.0 - exp(-d * stepLen * 0.01)) * (1.0 - far);
            L += T * a * col;
            T *= 1.0 - a;
            if (T < 0.02) break;
          }
        }
        gl_FragColor = vec4(L, T);
      }
    `,
  });

  // Composição: cena * transmitância + luz das nuvens; sombra das nuvens no chão
  const cUni = {
    ...common,
    tDiffuse: { value: null },
    tCloud: { value: null },
    uLowRes: { value: new THREE.Vector2(1, 1) },
    uBoost: { value: 1.45 },
    uShadow: { value: 0.5 },
  };
  const cMat = new THREE.ShaderMaterial({
    uniforms: cUni,
    depthTest: false,
    depthWrite: false,
    vertexShader: QUAD_VS,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tDiffuse, tCloud;
      uniform vec2 uLowRes;
      uniform float uBoost, uShadow;
      uniform mat4 uCamWorld, uProjInv;
      uniform vec3 uCamPos, uSunDir;
      varying vec2 vUv;
      ${NOISE_GLSL}
      ${DEPTH_GLSL}
      void main() {
        float zC = -sceneViewZ(vUv);
        float zR = -sceneViewZRaw(vUv);
        float shade = 1.0;

        // upsample que respeita a profundidade: entre os 4 texels vizinhos da textura
        // reduzida, pesa mais os que "viram" a mesma profundidade deste pixel
        vec2 p = vUv * uLowRes - 0.5;
        vec2 f = fract(p);
        vec2 base = (floor(p) + 0.5) / uLowRes;
        vec4 acc = vec4(0.0);
        float wsum = 0.0;
        for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
          vec2 o = vec2(float(i), float(j));
          vec2 uv = base + o / uLowRes;
          float bil = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y);
          float z = -sceneViewZ(uv);
          float w = bil / (1e-3 + abs(z - zC) / max(min(z, zC), 1.0));
          acc += texture2D(tCloud, uv) * w;
          wsum += w;
        }
        vec4 c = acc / max(wsum, 1e-5);

        // sombra das nuvens no chão/objetos: densidade da camada na direção do sol
        if (uShadow > 0.0 && zR < 1e6 && uSunDir.y > 0.02) {
          vec4 v = uProjInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
          vec3 vdir = normalize(v.xyz / v.w);
          vec3 dir = normalize((uCamWorld * vec4(vdir, 0.0)).xyz);
          vec3 wp = uCamPos + dir * (sceneViewZRaw(vUv) / vdir.z);
          if (wp.y < uBottom) {
            float occ = 0.0;
            float th = uTop - uBottom;
            for (int k = 0; k < 3; k++) {
              float hy = uBottom + th * (0.2 + 0.3 * float(k));
              vec3 q = wp + uSunDir * ((hy - wp.y) / uSunDir.y);
              occ += cloudDensity(q, 3);
            }
            float sh = 1.0 - exp(-occ * th * 0.004);
            shade = 1.0 - sh * uShadow * smoothstep(0.02, 0.15, uSunDir.y);
          }
        }

        c.rgb *= uBoost; { float m = max(c.r, max(c.g, c.b)), e = 0.5; if (m > e) c.rgb *= (e + 0.3 * (1.0 - exp(-(m - e) / 0.3))) / m; } // nuvem nunca passa do branco: não estoura nem acende o brilho
        #ifdef IN_PLACE
          // desenhado por cima da própria cena com mistura: cena * alfa + cor (mantém a profundidade)
          gl_FragColor = vec4(c.rgb, c.a * shade);
        #else
          vec3 scene = texture2D(tDiffuse, vUv).rgb;
          gl_FragColor = vec4(scene * shade * c.a + c.rgb, 1.0);
        #endif
      }
    `,
  });

  // versão "no lugar": compõe direto no alvo da cena (sem trocar de buffer), assim a profundidade
  // do mundo continua lá e os efeitos podem ser desenhados por cima depois das nuvens
  const cMatIn = new THREE.ShaderMaterial({
    uniforms: cUni, defines: { IN_PLACE: 1 },
    depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: cMat.vertexShader, fragmentShader: cMat.fragmentShader,
  });
  const fsQuad = new FullScreenQuad(vMat);
  const compQuad = new FullScreenQuad(cMat);
  const compQuadIn = new FullScreenQuad(cMatIn);
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  rt.texture.minFilter = THREE.NearestFilter;
  rt.texture.magFilter = THREE.NearestFilter;
  sky.uniforms.uCloudOn.value = 0; // as nuvens não são mais "pintadas" no céu

  class CloudPass extends Pass {
    constructor() { super(); this.needsSwap = true; }
    render(renderer, writeBuffer, readBuffer) {
      const w = Math.max(1, Math.floor(readBuffer.width * settings.resolution));
      const h = Math.max(1, Math.floor(readBuffer.height * settings.resolution));
      if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
      common.tDepth.value = readBuffer.depthTexture;
      renderer.setRenderTarget(rt);
      fsQuad.render(renderer);
      cUni.tCloud.value = rt.texture;
      cUni.uLowRes.value.set(w, h);
      // alvo com MSAA: a textura de profundidade é só cópia, dá para ler e desenhar no mesmo alvo
      this.inPlace = readBuffer.samples > 0 && !this.renderToScreen;
      this.needsSwap = !this.inPlace;
      if (this.inPlace) {
        renderer.setRenderTarget(readBuffer);
        const ac = renderer.autoClear; renderer.autoClear = false;
        compQuadIn.render(renderer);
        renderer.autoClear = ac;
      } else {
        cUni.tDiffuse.value = readBuffer.texture;
        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
        compQuad.render(renderer);
      }
    }
  }
  const pass = new CloudPass();
  pass.quads = [fsQuad, compQuadIn]; // para o aquecimento dos shaders (graphics.js)

  // ======================= ATUALIZAÇÃO =======================
  function update(dt, camera, renderer, day) {
    time += dt;
    // nuvens andam com o vento (a direção atual; velocidade cresce com a força)
    const dir = wind.uniforms.uWindDir.value;
    const spd = (4 + wind.current * 10) * settings.speed;
    offset.x -= dir.x * spd * dt;
    offset.y -= dir.y * spd * dt;

    const mode = settings.mode;
    simpleMesh.visible = mode === 'Simples';
    sky.uniforms.uCloudOn.value = 0;
    pass.enabled = mode === 'Volumétrica';

    if (mode === 'Simples') {
      sUni.uCam.value.copy(camera.position);
      sUni.uHeight.value = settings.simpleHeight;
      sUni.uSize.value = settings.simpleSize;
      sUni.uCoverage.value = settings.coverage;
      sUni.uOpacity.value = Math.min(1, 0.4 + settings.density * 0.6);
      sUni.uLit.value.copy(day.cloudLit).multiplyScalar(1.15);
      sUni.uShade.value.copy(day.cloudAmbient).multiplyScalar(0.9).lerp(day.cloudLit, 0.25);
      sUni.uSunDir.value.copy(day.sunDir);
      sGeo.instanceCount = Math.min(MAX_CLUSTERS, Math.floor(settings.simpleCount)) * PUFFS;
    }

    if (mode === 'Volumétrica') {
      camera.updateMatrixWorld();
      common.uCamWorld.value.copy(camera.matrixWorld);
      common.uProjInv.value.copy(camera.projectionMatrixInverse);
      common.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
      common.uNear.value = camera.near;
      common.uFar.value = camera.far;
      common.uBackdrop.value = settings.behindMountains ? settings.backdrop : 1e9;
      common.uSunDir.value.copy(day.sunDir.y > -0.1 ? day.sunDir : day.moonDir);
      common.uTime.value = time;
      common.uBottom.value = settings.bottom;
      common.uTop.value = settings.bottom + Math.max(settings.thickness, 30);
      common.uCoverage.value = settings.coverage;
      common.uDensity.value = settings.density;
      common.uScale.value = 1 / (650 * Math.max(settings.scale, 0.05));
      vUni.uSteps.value = Math.max(4, Math.min(128, Math.round(settings.steps)));
      vUni.uLightSteps.value = Math.max(0, Math.min(6, Math.round(settings.lightSteps)));
      vUni.uMaxDist.value = settings.maxDistance;
      vUni.uLit.value.copy(day.cloudLit).multiplyScalar(1.1);
      vUni.uAmbient.value.copy(day.cloudAmbient).multiplyScalar(0.55);
      vUni.uHorizon.value.copy(sky.uniforms.uHorizon.value);
      cUni.uBoost.value = sky.uniforms.uBoost.value;
      cUni.uShadow.value = settings.shadows ? settings.shadowStrength : 0;
    }
  }

  return { settings, update, pass };
}
