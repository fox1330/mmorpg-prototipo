import { LensPass, lensField } from './powers/lens.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';

// ---------------------------------------------------------------------------
// Configuração gráfica + pós-processamento.
// Presets, do mais leve ao mais bonito:
//   'Mínimo'  → para PCs bem fracos: resolução baixa, sem sombras, sem pós, sem luzes extras,
//               grama curta e simples, poucas partículas
//   'Simples' → leve, sem pós · 'Equilibrado' → meio-termo · 'Cinematográfico' → tudo no máximo
// Cada preset também ajusta grama, partículas, luzes, folhas, poeira, nuvens e lagos.
// Qualquer ajuste manual muda o preset para 'Personalizado'.
// ---------------------------------------------------------------------------

export const PRESETS = ['Mínimo', 'Simples', 'Equilibrado', 'Cinematográfico', 'Personalizado'];

// Raios de sol (god rays) em espaço de tela: borra radialmente as partes claras
// perto do sol em direção a ele. Árvores/casas na frente do sol escurecem os raios.
const GodRaysShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSun: { value: new THREE.Vector2(0.5, 0.5) },
    uAspect: { value: 1 },
    uIntensity: { value: 0.6 },
    uVisible: { value: 0 },
    uThreshold: { value: 1.0 },
    uDecay: { value: 0.965 },
    uDensity: { value: 0.85 },
    uTint: { value: new THREE.Color(1, 0.95, 0.85) },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uSun; uniform float uAspect, uIntensity, uVisible, uThreshold, uDecay, uDensity;
    uniform vec3 uTint;
    varying vec2 vUv;
    #define SAMPLES 64
    void main() {
      vec3 base = texture2D(tDiffuse, vUv).rgb;
      if (uVisible <= 0.001) { gl_FragColor = vec4(base, 1.0); return; }
      vec2 delta = (vUv - uSun) * uDensity / float(SAMPLES);
      vec2 c = vUv;
      float illum = 1.0;
      vec3 acc = vec3(0.0);
      for (int i = 0; i < SAMPLES; i++) {
        c -= delta;
        vec3 s = texture2D(tDiffuse, c).rgb;
        float lum = max(dot(s, vec3(0.299, 0.587, 0.114)) - uThreshold, 0.0);
        vec2 dd = (c - uSun) * vec2(uAspect, 1.0);
        float near = 1.0 - smoothstep(0.0, 0.35, length(dd));
        acc += s * lum * near * illum;
        illum *= uDecay;
      }
      gl_FragColor = vec4(base + acc * (1.0 / float(SAMPLES)) * 2.0 * uIntensity * uVisible * uTint, 1.0);
    }
  `,
};

// Color grading final (em sRGB): saturação, contraste, temperatura e vinheta
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSat: { value: 1.1 },
    uContrast: { value: 1.06 },
    uWarm: { value: 0.3 },
    uVignette: { value: 0.35 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uSat, uContrast, uWarm, uVignette;
    varying vec2 vUv;
    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat);
      col = (col - 0.5) * uContrast + 0.5;
      col *= mix(vec3(1.0), vec3(1.06, 1.0, 0.92), uWarm);
      float v = smoothstep(0.95, 0.3, length(vUv - 0.5) * 1.25);
      col *= mix(1.0, v, uVignette);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export function createGraphics({ renderer, scene, fxScene = null, camera, sunLight, clouds, grass, leaves, lakes, fx = null, dust = null, setLampLights = null, drawDist = null, ground = null }) {
  const settings = {
    preset: 'Cinematográfico',
    pixelRatio: Math.min(devicePixelRatio, 2),
    shadows: true,
    shadowRes: 2048,
    softShadows: true,
    shadowDistance: 30,  // área com sombra em volta do jogador (m): menor = sombra mais nítida e mais leve
    shadowEvery: 1,      // refaz a sombra a cada N quadros (2–4 alivia PCs fracos)
    msaa: 4,             // antisserrilhado do pós-processamento (0, 2, 4)
    lampLights: true,    // luz real dos lampiões da praça à noite (5 luzes)
    fxLights: 4,         // luzes dos poderes e explosões (0–4). Cada luz pesa em todo o cenário
    particles: 1,        // quantidade de partículas (x)
    maxParticles: 1,     // limite de partículas ao mesmo tempo (fração do máximo)
    drawDistance: 2000,  // objetos (casas, pedras, cercas, animais) mais longe que isso (m) não são desenhados
    terrainDetail: 480,  // quadrados por lado do chão (480 = 2,5 m; 160 = 7,5 m)
    exposure: 0.9,
    bloom: true,
    bloomStrength: 0.35,
    bloomThreshold: 0.85,
    godRays: true,
    lens: true, // poderes que entortam a imagem (powers/lens.js)
    godRayIntensity: 0.7,
    grading: true,
    saturation: 1.1,
    contrast: 1.06,
    warmth: 0.3,
    vignette: 0.35,
  };

  const presets = {
    'Mínimo': {
      gfx: { pixelRatio: 0.6, shadows: false, softShadows: false, bloom: false, godRays: false, grading: false, lens: false, msaa: 0,
        lampLights: false, fxLights: 0, particles: 0.35, maxParticles: 0.3, shadowEvery: 3, shadowDistance: 20, drawDistance: 110, terrainDetail: 160 },
      clouds: { mode: 'Simples', simpleCount: 40 },
      grass: { enabled: true, quality: 'Leve', segments: 1, width: 1.6, height: 0.8, distance: 24, density: 11, castShadows: false, shadows: false },
      lakes: { reflections: false },
      leaves: { count: 400 },
      dust: { burst: 0.4, dirtRate: 0.3 },
    },
    'Simples': {
      gfx: { pixelRatio: 1, shadows: true, shadowRes: 1024, softShadows: false, bloom: false, godRays: false, grading: false, lens: false, msaa: 0,
        lampLights: false, fxLights: 2, particles: 0.6, maxParticles: 0.6, shadowEvery: 2, shadowDistance: 25, drawDistance: 180, terrainDetail: 240 },
      clouds: { mode: 'Simples', simpleCount: 110 },
      grass: { enabled: true, quality: 'Leve', segments: 2, width: 1.3, height: 1, distance: 30, density: 12, castShadows: false, shadows: true },
      lakes: { reflections: false },
      leaves: { count: 2000 },
      dust: { burst: 0.7, dirtRate: 0.6 },
    },
    // meio-termo: boa aparência, bem mais leve (sem raios de sol, nuvens e reflexos em resolução menor)
    'Equilibrado': {
      gfx: { pixelRatio: 1, shadows: true, shadowRes: 2048, softShadows: false, bloom: true, bloomStrength: 0.3, godRays: false, grading: true, lens: true, vignette: 0.3, saturation: 1.08, contrast: 1.04, warmth: 0.25,
        msaa: 2, lampLights: true, fxLights: 3, particles: 0.85, maxParticles: 0.85, shadowEvery: 1, shadowDistance: 30, drawDistance: 400, terrainDetail: 480 },
      clouds: { mode: 'Volumétrica', steps: 28, lightSteps: 2, resolution: 0.33 },
      grass: { enabled: true, quality: 'Alta', segments: 3, width: 1.1, height: 1, distance: 40, density: 18, castShadows: false, shadows: true },
      lakes: { reflections: true, resolution: 0.33 },
      leaves: { count: 3500 },
      dust: { burst: 1, dirtRate: 1 },
    },
    'Cinematográfico': {
      gfx: { pixelRatio: Math.min(devicePixelRatio, 2), shadows: true, shadowRes: 4096, softShadows: true, bloom: true, bloomStrength: 0.35, godRays: true, godRayIntensity: 0.7, grading: true, lens: true, vignette: 0.35, saturation: 1.1, contrast: 1.06, warmth: 0.3,
        msaa: 4, lampLights: true, fxLights: 4, particles: 1, maxParticles: 1, shadowEvery: 1, shadowDistance: 30, drawDistance: 2000, terrainDetail: 480 },
      clouds: { mode: 'Volumétrica', steps: 56, lightSteps: 3, resolution: 0.5 },
      grass: { enabled: true, quality: 'Alta', segments: 4, width: 1, height: 1, distance: 50, density: 22, castShadows: true, castDistance: 25, shadows: true },
      lakes: { reflections: true, resolution: 0.5 },
      leaves: { count: 5000 },
      dust: { burst: 1, dirtRate: 1 },
    },
  };

  // ---------- Pós-processamento ----------
  const size = new THREE.Vector2();
  renderer.getSize(size);
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  // profundidade da cena disponível para as nuvens volumétricas (oclusão no espaço)
  rt.depthTexture = new THREE.DepthTexture(size.x, size.y);
  rt.depthTexture.type = THREE.UnsignedIntType;
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(clouds.pass); // nuvens no espaço: antes dos raios de sol e do bloom
  // efeitos (poderes, partículas): depois das nuvens, no mesmo alvo (usa a profundidade do mundo)
  class FxPass extends Pass {
    constructor() { super(); this.needsSwap = false; }
    render(renderer, writeBuffer, readBuffer) {
      if (!fxScene) return;
      const ac = renderer.autoClear;
      renderer.autoClear = false;
      renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
      renderer.render(fxScene, camera);
      renderer.autoClear = ac;
    }
  }
  const lensPass = new LensPass(camera); // distorção em volta de buracos negros etc. (powers/lens.js)
  composer.addPass(lensPass);
  composer.addPass(new FxPass());
  const godPass = new ShaderPass(GodRaysShader);
  composer.addPass(godPass);
  // proteção: um pixel NaN/infinito (efeito com conta inválida) vira uma tela preta piscando
  // quando o bloom espalha ele; aqui ele é trocado por 0 e o brilho é limitado antes do bloom
  const sanitizePass = new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
      void main() {
        vec4 c = texture2D(tDiffuse, vUv);
        if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0);
        gl_FragColor = vec4(min(c.rgb, vec3(2000.0)), c.a);
      }`,
  });
  composer.addPass(sanitizePass);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), settings.bloomStrength, 0.6, settings.bloomThreshold);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  const gradePass = new ShaderPass(GradeShader);
  composer.addPass(gradePass);

  // ---------- Aplicação ----------
  let appliedShadowKey = '';
  function refreshMaterials() {
    (fxScene ? [scene, fxScene] : [scene]).forEach((sc) => sc.traverse((o) => {
      const m = o.material;
      if (!m) return;
      (Array.isArray(m) ? m : [m]).forEach((mm) => { mm.needsUpdate = true; });
    }));
  }

  function apply() {
    if (Math.abs(renderer.getPixelRatio() - settings.pixelRatio) > 1e-3) {
      renderer.setPixelRatio(settings.pixelRatio);
      composer.setPixelRatio(settings.pixelRatio);
      resize();
    }
    renderer.toneMappingExposure = settings.exposure;

    const key = `${settings.shadows}|${settings.shadowRes}|${settings.softShadows}`;
    if (key !== appliedShadowKey) {
      const typeChanged = appliedShadowKey && appliedShadowKey.split('|')[2] !== String(settings.softShadows);
      appliedShadowKey = key;
      renderer.shadowMap.enabled = settings.shadows;
      renderer.shadowMap.type = settings.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
      sunLight.castShadow = settings.shadows;
      const res = Math.max(256, Math.min(8192, Math.round(settings.shadowRes)));
      if (sunLight.shadow.mapSize.x !== res) {
        sunLight.shadow.mapSize.set(res, res);
        sunLight.shadow.map?.dispose();
        sunLight.shadow.map = null;
      }
      if (typeChanged) refreshMaterials();
    }

    // sombra: área em volta do jogador e frequência
    const sc = sunLight.shadow.camera, D = Math.max(5, settings.shadowDistance);
    if (sc.right !== D) { sc.left = -D; sc.right = D; sc.top = D; sc.bottom = -D; sc.updateProjectionMatrix(); }
    renderer.shadowMap.autoUpdate = (settings.shadowEvery | 0) <= 1;
    // antisserrilhado do pós (o da tela sem pós vale ao recarregar a página)
    const ms = Math.max(0, Math.min(8, settings.msaa | 0));
    if (rt.samples !== ms) { rt.samples = ms; rt.dispose(); }
    try { localStorage.setItem('mmorpg.aa', ms > 0 ? '1' : '0'); } catch { /* sem espaço */ }
    // luzes e partículas
    setLampLights?.(settings.lampLights);
    if (drawDist) drawDist.settings.distance = settings.drawDistance;
    ground?.userData.setDetail?.(settings.terrainDetail);
    if (fx) { fx.settings.lightCount = Math.round(settings.fxLights); fx.settings.quality = settings.particles; fx.settings.maxParticles = settings.maxParticles; }

    lensPass.on = settings.lens;
    bloomPass.enabled = settings.bloom;
    bloomPass.strength = settings.bloomStrength;
    bloomPass.threshold = settings.bloomThreshold;
    godPass.enabled = settings.godRays;
    godPass.uniforms.uIntensity.value = settings.godRayIntensity;
    gradePass.enabled = settings.grading;
    gradePass.uniforms.uSat.value = settings.saturation;
    gradePass.uniforms.uContrast.value = settings.contrast;
    gradePass.uniforms.uWarm.value = settings.warmth;
    gradePass.uniforms.uVignette.value = settings.vignette;
  }

  // live: troca no meio do jogo (qualidade automática). Fica de fora tudo que mudaria os shaders do cenário
  // inteiro (número de luzes, tipo de sombra, desenhar com ou sem pós): recompilar trava o jogo por segundos.
  const LIVE_KEEP = ['fxLights', 'lampLights', 'shadows', 'softShadows', 'grading', 'terrainDetail'];
  function applyPreset(name, { live = false } = {}) {
    const p = presets[name];
    if (!p) return;
    const keep = live ? Object.fromEntries(LIVE_KEEP.map((k) => [k, settings[k]])) : null;
    const grassQ = grass.settings.quality;
    Object.assign(settings, p.gfx, keep);
    Object.assign(clouds.settings, p.clouds);
    Object.assign(grass.settings, p.grass, live ? { quality: grassQ } : null);
    Object.assign(leaves.settings, p.leaves);
    if (lakes && p.lakes) Object.assign(lakes.settings, p.lakes);
    if (dust && p.dust) Object.assign(dust.settings, p.dust);
    settings.preset = name;
    apply();
  }

  function resize() {
    renderer.getSize(size);
    composer.setSize(size.x, size.y);
  }

  const sunWorld = new THREE.Vector3();
  const sunNdc = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  let frameN = 0;
  // shaders prontos ficam na memória para sempre: o three.js apaga o shader quando o último efeito que o usa
  // some, e o próximo efeito igual travaria o jogo compilando tudo de novo
  let pinned = 0;
  function pinShaders() {
    const list = renderer.info.programs;
    if (!list || list.length === pinned) return;
    for (const p of list) if (!p._pinned) { p._pinned = true; p.usedTimes++; }
    pinned = list.length;
  }
  function render(sunDir, sunVisible) {
    pinShaders();
    if (!renderer.shadowMap.autoUpdate && (frameN++ % Math.max(1, settings.shadowEvery | 0)) === 0) renderer.shadowMap.needsUpdate = true;
    // nuvens volumétricas precisam da profundidade da cena: sempre pelo compositor
    const usePost = settings.bloom || settings.godRays || settings.grading || clouds.pass.enabled || lensPass.active;
    if (!usePost) {
      renderer.render(scene, camera);
      if (fxScene) {
        const ac = renderer.autoClear; renderer.autoClear = false;
        renderer.render(fxScene, camera);
        renderer.autoClear = ac;
      }
      return;
    }
    if (settings.godRays) {
      // posição do sol na tela; some quando sai da tela ou está atrás da câmera
      sunWorld.copy(camera.position).addScaledVector(sunDir, 1000);
      sunNdc.copy(sunWorld).project(camera);
      camera.getWorldDirection(camDir);
      const facing = camDir.dot(sunDir);
      const off = Math.max(Math.abs(sunNdc.x), Math.abs(sunNdc.y));
      const vis = facing > 0 ? (1 - THREE.MathUtils.smoothstep(off, 1.0, 1.6)) * sunVisible : 0;
      godPass.uniforms.uSun.value.set(sunNdc.x * 0.5 + 0.5, sunNdc.y * 0.5 + 0.5);
      godPass.uniforms.uVisible.value = vis;
      godPass.uniforms.uAspect.value = size.x / Math.max(size.y, 1);
    }
    composer.render();
  }

  // Compila agora os shaders do que está nas cenas, na MESMA variante que o render usa
  // (com pós-processamento o jogo desenha numa textura, e o shader é outro). Evita travadas.
  function compile() {
    const usePost = settings.bloom || settings.godRays || settings.grading || clouds.pass.enabled || lensPass.active;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(usePost ? rt : null);
    // efeitos que nascem escondidos (neblina do tornado só aparece com a câmera dentro dele...) também:
    // senão o shader deles compila na hora em que aparecem e o jogo trava
    const shown = [];
    fxScene?.traverse((o) => { if (!o.visible && o.material) { o.visible = true; shown.push(o); } });
    for (const sc of fxScene ? [scene, fxScene] : [scene]) renderer.compile(sc, camera, sc === fxScene ? fxScene : scene);
    for (const o of shown) o.visible = false;
    renderer.setRenderTarget(prev);
    pinShaders();
  }
  // desenha UMA vez o mundo inteiro, até o que está fora da câmera: malhas, texturas e shaders vão para a
  // placa de vídeo na tela de carregamento, e não quando cada coisa aparece pela primeira vez
  function warmAll(sunDir) {
    compile();
    for (const p of renderer.info.programs || []) p.getUniforms(); // espera cada shader ficar pronto de verdade
    const off = [];
    scene.traverse((o) => { if (o.frustumCulled && (o.isMesh || o.isPoints || o.isLine)) { o.frustumCulled = false; off.push(o); } });
    // lente de mentira na frente da câmera: prepara também o filtro que entorta a imagem (buraco negro)
    camera.updateMatrixWorld();
    const lens = settings.lens ? lensField.add({ pos: camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(10).add(camera.position), radius: 1, power: 1, reach: 3 }) : null;
    try { render(sunDir, 1); } finally { for (const o of off) o.frustumCulled = true; if (lens) lensField.remove(lens); }
    pinShaders();
  }

  applyPreset(settings.preset);
  return { settings, apply, applyPreset, render, resize, compile, warmAll };
}
