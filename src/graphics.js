import { LensPass, lensField } from './powers/lens.js';
import { AOPass } from './look/ao.js';
import { LEVELS, gfxPresets } from './settings/gfx-presets.js';
import * as THREE from 'three';
import { OK_GLSL, HDR_MAX } from './look/safe.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// ---------------------------------------------------------------------------
// Configuração gráfica + pós-processamento.
// Presets, do mais leve ao mais bonito:
// (ficam em settings/gfx-presets.js; o jogador escolhe e ajusta no menu: settings/quality.js)
//   'Mínimo'  → para PCs bem fracos: resolução baixa, sem sombras, sem pós, sem luzes extras,
//               grama curta e simples, poucas partículas
//   'Simples' → leve, sem pós · 'Equilibrado' → meio-termo · 'Cinematográfico' → tudo no máximo
// Cada preset também ajusta grama, partículas, luzes, folhas, poeira, nuvens e lagos.
// Qualquer ajuste manual muda o preset para 'Personalizado'.
//
// REGRA: nenhuma opção daqui pode mudar a ESTRUTURA dos shaders (quantidade de luzes, tipo de sombra, desenhar
// direto na tela ou numa textura). Tudo é número (uniform), tamanho de textura ou passe ligado/desligado, e todos
// os passes são preparados no carregamento. Assim trocar de qualidade não compila nada. Ver look/steady.js.
//
// Ordem do quadro: mundo (alvo com antisserrilhado e profundidade) → sombra de contato → nuvens → lente → efeitos
// → limpeza → raios de sol → brilho → tela (tom, cor e vinheta num passe só).
// ---------------------------------------------------------------------------

export const PRESETS = [...LEVELS, 'Personalizado'];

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
        s = min(s, vec3(1.8)); // ponto muito forte não vira um clarão que cobre a tela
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

// Protege os raios de sol e o brilho: um pixel NaN/infinito (efeito com conta inválida) vira um clarão branco na tela toda
// quando o bloom espalha ele; aqui ele é trocado por 0 e o brilho é limitado antes (look/safe.js)
const SanitizeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `${OK_GLSL} uniform sampler2D tDiffuse; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      gl_FragColor = vec4(clamp(ok3(c.rgb), 0.0, ${HDR_MAX.toFixed(1)}), 1.0);
    }`,
};

// Passe final, direto na tela: exposição + tom (ACES) + sRGB, e a cor (saturação, contraste, temperatura, vinheta).
// uGrade 0 = sem o tratamento de cor (qualidades leves)
const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSat: { value: 1.1 },
    uContrast: { value: 1.06 },
    uWarm: { value: 0.3 },
    uVignette: { value: 0.35 },
    uGrade: { value: 1 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    ${OK_GLSL}
    uniform sampler2D tDiffuse; uniform float uSat, uContrast, uWarm, uVignette, uGrade;
    varying vec2 vUv;
    void main() {
      gl_FragColor = vec4(max(ok3(texture2D(tDiffuse, vUv).rgb), 0.0), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      if (uGrade < 0.5) return;
      vec3 col = gl_FragColor.rgb;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat);
      // sombras frias, luzes quentes (cara de anime pintado)
      col += mix(vec3(-0.004, 0.0, 0.012), vec3(0.018, 0.008, -0.014), smoothstep(0.08, 0.72, l));
      col = (col - 0.5) * uContrast + 0.5;
      col *= mix(vec3(1.0), vec3(1.06, 1.0, 0.92), uWarm);
      float v = smoothstep(0.95, 0.3, length(vUv - 0.5) * 1.25);
      col *= mix(1.0, v, uVignette);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export function createGraphics({ wet = null, renderer, scene, fxScene = null, camera, sunLight, clouds, grass, leaves, lakes, fx = null, dust = null, setLampLights = null, drawDist = null, ground = null }) {
  const settings = {
    preset: 'Cinematográfico',
    pixelRatio: Math.min(devicePixelRatio, 2),
    shadows: true,
    shadowRes: 2048,
    softShadows: true,   // desligado: borda mais dura (4 leituras do mapa em vez de 16)
    shadowDistance: 30,  // área com sombra em volta do jogador (m): menor = sombra mais nítida e mais leve
    shadowEvery: 1,      // refaz a sombra a cada N quadros (2–4 alivia PCs fracos)
    msaa: 4,             // antisserrilhado do pós-processamento (0, 2, 4)
    lampLights: true,    // luz real dos lampiões da praça à noite (5 luzes)
    fxLights: 4,         // luzes dos poderes e explosões (0–4). Cada luz pesa em todo o cenário
    particles: 1,        // quantidade de partículas (x)
    maxParticles: 1,     // limite de partículas ao mesmo tempo (fração do máximo)
    drawDistance: 2000,  // objetos (casas, pedras, cercas, animais) mais longe que isso (m) não são desenhados
    terrainDetail: 480,  // quadrados por lado do chão (480 = 2,5 m; 160 = 7,5 m)
    exposure: 1.02,
    ao: true,            // sombra de contato (cantos, base dos prédios, dobras) — src/look/ao.js
    aoStrength: 0.95,
    wetReflections: true, // a rua molhada espelha a cidade (desenha o mundo de novo, em resolução menor)
    wetResolution: 0.5,
    bloom: true,
    bloomStrength: 0.35,
    bloomThreshold: 0.85,
    godRays: true,
    lens: true, // poderes que entortam a imagem (powers/lens.js)
    godRayIntensity: 0.7,
    grading: true,
    saturation: 1.1,
    contrast: 1.13,
    warmth: 0.3,
    vignette: 0.35,
  };

  const presets = gfxPresets();

  // ---------- Pós-processamento ----------
  const size = new THREE.Vector2();
  renderer.getDrawingBufferSize(size);
  // alvo do mundo: com a profundidade da cena (nuvens, sombra de contato, lente) e antisserrilhado
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  rt.depthTexture = new THREE.DepthTexture(size.x, size.y);
  rt.depthTexture.type = THREE.UnsignedIntType;
  // alvos dos passes de tela cheia: sem antisserrilhado nem profundidade (não precisam, e pesavam em dobro)
  const flat = () => new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, depthBuffer: false });
  const pA = flat(), pB = flat();
  const aoPass = new AOPass(camera);
  const lensPass = new LensPass(camera); // distorção em volta de buracos negros etc. (powers/lens.js)
  const quad = (sh, extra) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(sh.uniforms), vertexShader: sh.vertexShader, fragmentShader: sh.fragmentShader, depthTest: false, depthWrite: false, ...extra }));
  const godQ = quad(GodRaysShader), cleanQ = quad(SanitizeShader), finalQ = quad(FinalShader);
  const godU = godQ.material.uniforms, finalU = finalQ.material.uniforms;
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), settings.bloomStrength, 0.6, settings.bloomThreshold);
  function full(q, from, to) { q.material.uniforms.tDiffuse.value = from.texture; renderer.setRenderTarget(to); q.render(renderer); }

  // ---------- Aplicação ----------
  // contagem do que a última troca refez (tela F3 / medição)
  let shadowRes = 0, safe = null;
  function apply() {
    if (safe) { Object.assign(settings, safe.gfx); Object.assign(clouds.settings, safe.clouds || {}); }
    if (Math.abs(renderer.getPixelRatio() - settings.pixelRatio) > 1e-3) { renderer.setPixelRatio(settings.pixelRatio); resize(); }
    renderer.toneMappingExposure = settings.exposure;

    // sombra: sempre "ligada" para o shader; desligar = intensidade 0 e nenhum desenho do mapa
    sunLight.shadow.intensity = settings.shadows ? 1 : 0;
    sunLight.shadow.radius = settings.softShadows ? 1 : 0;
    const res = Math.max(256, Math.min(8192, Math.round(settings.shadowRes)));
    if (settings.shadows && res !== shadowRes) {
      shadowRes = res;
      if (sunLight.shadow.mapSize.x !== res) {
        sunLight.shadow.mapSize.set(res, res);
        sunLight.shadow.map?.dispose();
        sunLight.shadow.map = null;
      }
    }
    // área em volta do jogador e frequência
    const sc = sunLight.shadow.camera, D = Math.max(5, settings.shadowDistance);
    if (sc.right !== D) { sc.left = -D; sc.right = D; sc.top = D; sc.bottom = -D; sc.updateProjectionMatrix(); }
    // antisserrilhado: nuvens volumétricas e sombra de contato leem a profundidade e precisam de pelo menos 2
    const ms = Math.max(settings.ao || clouds.settings.mode === 'Volumétrica' ? 2 : 0, Math.min(8, settings.msaa | 0));
    if (rt.samples !== ms) { rt.samples = ms; rt.dispose(); }
    // luzes e partículas
    setLampLights?.(settings.lampLights);
    if (drawDist) drawDist.settings.distance = settings.drawDistance;
    ground?.userData.setDetail?.(settings.terrainDetail);
    if (fx) { fx.settings.lightCount = Math.round(settings.fxLights); fx.settings.quality = settings.particles; fx.settings.maxParticles = settings.maxParticles; }

    aoPass.settings.strength = settings.aoStrength;
    if (wet) { wet.settings.reflections = settings.wetReflections; wet.settings.resolution = settings.wetResolution; }
    lensPass.on = settings.lens;
    bloomPass.strength = settings.bloomStrength;
    bloomPass.threshold = settings.bloomThreshold;
    godU.uIntensity.value = settings.godRayIntensity;
    finalU.uGrade.value = settings.grading ? 1 : 0;
    finalU.uSat.value = settings.saturation;
    finalU.uContrast.value = settings.contrast;
    finalU.uWarm.value = settings.warmth;
    finalU.uVignette.value = settings.vignette;
  }

  // amostra do quadro pronto e efeitos proibidos neste aparelho (look/white-guard.js)
  let thumbAsk = null, envOff = false;
  const thumb = () => new Promise((ok, no) => { thumbAsk = { ok, no }; });
  function setSafe(s) { safe = s && (Object.keys(s.gfx).length || s.clouds) ? s : null; envOff = s?.env === false; if (safe) apply(); else if (presets[settings.preset]) applyPreset(settings.preset); }

  const look = {}; // cor da tela escolhida pelo jogador (settings/quality.js): vale por cima de qualquer preset
  function applyPreset(name) {
    const p = presets[name];
    if (!p) return;
    Object.assign(settings, p.gfx, look);
    Object.assign(clouds.settings, p.clouds);
    Object.assign(grass.settings, p.grass);
    Object.assign(leaves.settings, p.leaves);
    if (lakes && p.lakes) Object.assign(lakes.settings, p.lakes);
    if (dust && p.dust) Object.assign(dust.settings, p.dust);
    settings.preset = name;
    apply();
  }

  function resize() {
    renderer.getDrawingBufferSize(size);
    if (rt.width === size.x && rt.height === size.y) return;
    rt.setSize(size.x, size.y); pA.setSize(size.x, size.y); pB.setSize(size.x, size.y);
    bloomPass.setSize(size.x, size.y); lensPass.setSize(size.x, size.y);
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
  // Folga do processador: média do JavaScript por quadro. Perto do limite de 60 fps (16,6 ms) a sombra e o espelho da rua
  // passam a se revezar, um em cada quadro, em vez de derrubar o fps. Volta sozinho quando sobra tempo.
  const load = { ms: 0, tight: false, enter: 12.5, leave: 9.5, add(v) { load.ms += (Math.min(v, 40) - load.ms) * 0.06; if (load.ms > load.enter) load.tight = true; else if (load.ms < load.leave) load.tight = false; } };
  const shadowStep = () => Math.max(1, settings.shadowEvery | 0, load.tight ? 2 : 1);
  let all = false; // aquecimento: todos os passes, mesmo os desligados nesta qualidade
  let skyK = 1; // 0 = debaixo da terra (sem raios de sol)
  function render(sunDir, sunVisible) {
    pinShaders();
    const sh = renderer.shadowMap;
    sh.autoUpdate = false;
    if ((settings.shadows || all) && (all || (frameN++ % shadowStep()) === 0)) sh.needsUpdate = true;
    const ac = renderer.autoClear;
    renderer.autoClear = true;
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    if (settings.ao || all) aoPass.render(renderer, null, rt);
    if (clouds.pass.enabled || all) clouds.pass.render(renderer, pB, rt); // nuvens no espaço: antes dos raios de sol e do bloom
    lensPass.render(renderer, null, rt);
    // efeitos (poderes, partículas): depois das nuvens, no mesmo alvo (usa a profundidade do mundo)
    if (fxScene) { renderer.autoClear = false; renderer.setRenderTarget(rt); renderer.render(fxScene, camera); }
    renderer.autoClear = ac;
    let from = rt;
    if (settings.bloom || settings.godRays || all) { full(cleanQ, rt, pB); from = pB; } // valores inválidos param aqui
    if (settings.godRays || all) {
      // posição do sol na tela; some quando sai da tela ou está atrás da câmera
      sunWorld.copy(camera.position).addScaledVector(sunDir, 1000);
      sunNdc.copy(sunWorld).project(camera);
      camera.getWorldDirection(camDir);
      const facing = camDir.dot(sunDir);
      const off = Math.max(Math.abs(sunNdc.x), Math.abs(sunNdc.y));
      const vis = facing > 0 ? (1 - THREE.MathUtils.smoothstep(off, 1.0, 1.6)) * sunVisible * skyK : 0;
      if (vis > 0.001 || all) { // sol fora da tela: nem copia a imagem
        godU.uSun.value.set(sunNdc.x * 0.5 + 0.5, sunNdc.y * 0.5 + 0.5);
        godU.uVisible.value = vis;
        godU.uAspect.value = size.x / Math.max(size.y, 1);
        full(godQ, pB, pA); from = pA;
      }
    }
    if (settings.bloom || all) {
      bloomPass.render(renderer, null, from, 0, false);
    }
    full(finalQ, from, null);
    if (thumbAsk) { // 5 linhas do meio do quadro pronto (as bordas são escurecidas pela vinheta), lidas da própria tela (é o que o jogador vê)
      const f = thumbAsk, gl = renderer.getContext(), W = Math.max(4, Math.floor(size.x * 0.5)), px = new Uint8Array(W * 4 * 5); thumbAsk = null;
      try { for (let i = 0; i < 5; i++) gl.readPixels(size.x >> 2, Math.floor(size.y * (0.26 + i * 0.12)), W, 1, gl.RGBA, gl.UNSIGNED_BYTE, px.subarray(i * W * 4, (i + 1) * W * 4)); f.ok(px); } catch (e) { f.no(e); }
    }
  }

  // Compila agora os shaders do que está nas cenas, na MESMA variante que o render usa (desenhando numa textura).
  // Só olha o que ainda não foi preparado: o aquecimento chama isto dezenas de vezes. Efeitos que nascem escondidos
  // (neblina do tornado só aparece com a câmera dentro dele...) também entram: senão compilariam ao aparecer.
  let ready = new WeakMap(); // material → variantes já preparadas (instanciado, com esqueleto, recebe sombra...)
  const big = new WeakSet(); // galhos enormes (cidade, vila, aldeões) já vistos: o aquecimento não percorre de novo
  function compile(full = false) {
    clouds.pass.enabled = clouds.settings.mode === 'Volumétrica';
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    for (const sc of fxScene ? [scene, fxScene] : [scene]) {
      const fresh = [];
      const look = (o) => {
        if (!o.material || !(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
        const g = o.geometry, a = g?.attributes || {};
        const k = (o.isInstancedMesh ? 1 : 0) | (o.isSkinnedMesh ? 2 : 0) | (o.receiveShadow ? 4 : 0) | (o.instanceColor ? 8 : 0) | (a.color ? 16 : 0) | (g?.morphAttributes?.position ? 32 : 0) | (a.tangent ? 64 : 0) | (a.uv1 ? 128 : 0) | (o.isPoints ? 256 : 0) | (sc === scene ? 512 : 0);
        for (const m of [].concat(o.material)) {
          let s = ready.get(m); if (!s) ready.set(m, (s = new Map()));
          if (s.get(k) === m.version) continue;
          s.set(k, m.version); fresh.push(o); break;
        }
      };
      for (const c of sc.children) {
        if (!full && big.has(c)) continue;
        let n = 0; c.traverse((o) => { n++; look(o); });
        if (n > 400) big.add(c);
      }
      if (fresh.length) renderer.compile({ traverse: (f) => fresh.forEach(f), traverseVisible() {} }, camera, sc);
    }
    renderer.setRenderTarget(prev);
    pinShaders();
  }
  // passes de tela cheia (nuvens, sombra de contato, brilho, raios de sol...): na fila junto com os outros, em vez de
  // um por um, parando a página, no primeiro desenho
  function compilePasses() {
    const prev = renderer.getRenderTarget(), geo = new THREE.PlaneGeometry(2, 2), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const run = (mats, target) => { const sc = new THREE.Scene(); for (const m of mats) sc.add(new THREE.Mesh(geo, m)); renderer.setRenderTarget(target); renderer.compile(sc, cam); };
    run([...[aoPass.q1, aoPass.q2, lensPass.copy, lensPass.warp, ...clouds.pass.quads, godQ, cleanQ].map((q) => q.material),
      bloomPass.materialHighPassFilter, ...bloomPass.separableBlurMaterials, bloomPass.compositeMaterial, bloomPass.blendMaterial], pB);
    run([finalQ.material], null);
    renderer.setRenderTarget(prev); geo.dispose();
  }
  // espera os shaders ficarem prontos SEM parar a página (o navegador compila em outras linhas de execução): a tela de
  // carregamento continua andando. onStep(prontos, total)
  async function whenReady(onStep = null) {
    compile(true); compilePasses();
    const list = renderer.info.programs || [], t0 = performance.now();
    let last = -1;
    while (performance.now() - t0 < 120000) {
      let n = 0; for (const p of list) if (p.isReady()) n++;
      if (n !== last) { last = n; onStep?.(n, list.length); }
      if (n >= list.length) break;
      await new Promise((r) => setTimeout(r, 40));
    }
  }
  // modelo que chegou com o jogo rodando (criatura, personagem importado, peça do mapa): compila em segundo plano e manda as
  // texturas uma por vez; quem carregou só mostra o modelo depois disto
  const models = new Set(); // modelos carregados antes do 1º desenho: warmAll desenha uma vez, mesmo sem nenhum no mapa
  let warmed = false;
  async function prepare(root) {
    if (!warmed) models.add(root);
    const texs = new Set(), prev = renderer.getRenderTarget(), n0 = renderer.info.programs?.length || 0;
    root.traverse((o) => { for (const m of [].concat(o.material || [])) for (const v of Object.values(m)) if (v?.isTexture && v.image) texs.add(v); });
    renderer.setRenderTarget(rt); renderer.compile(root, camera, scene); renderer.setRenderTarget(prev);
    const list = (renderer.info.programs || []).slice(n0), t0 = performance.now();
    while (list.some((p) => !p.isReady()) && performance.now() - t0 < 15000) await new Promise((r) => setTimeout(r, 30));
    for (const t of texs) { renderer.initTexture(t); await new Promise((r) => setTimeout(r, 0)); }
    pinShaders();
  }
  // desenha UMA vez o mundo inteiro, até o que está fora da câmera: malhas, texturas e shaders vão para a
  // placa de vídeo na tela de carregamento, e não quando cada coisa aparece pela primeira vez
  function warmAll(sunDir) {
    compile(true);
    for (const p of renderer.info.programs || []) p.getUniforms(); // espera cada shader ficar pronto de verdade
    const off = [];
    scene.traverse((o) => { if (o.frustumCulled && (o.isMesh || o.isPoints || o.isLine)) { o.frustumCulled = false; off.push(o); } });
    // sombra de peça de dois lados (capa, pano, vidro quebrado) e de modelo com ossos: pode não haver nenhuma por perto
    // agora, e o shader dela compilaria jogando
    const casters = new THREE.Group(), two = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), one = new THREE.MeshBasicMaterial();
    // (0 = comum, 1 = com ossos, 2 = instanciada. O material da sombra é um só e o three.js só procura outro shader
    // quando o TIPO muda de uma peça para a seguinte: por isso a ordem alternada)
    for (const [mat, kind] of [[one, 0], [one, 1], [two, 0], [two, 1], [one, 2], [one, 0], [two, 2], [two, 0]]) {
      const geo = new THREE.BoxGeometry(0.01, 0.01, 0.01), n = geo.attributes.position.count; let o;
      if (kind === 2) { o = new THREE.InstancedMesh(geo, mat, 1); o.setMatrixAt(0, new THREE.Matrix4()); } else if (kind === 1) {
        geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
        geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
        const bone = new THREE.Bone(); o = new THREE.SkinnedMesh(geo, mat); o.add(bone); o.bind(new THREE.Skeleton([bone]));
      } else o = new THREE.Mesh(geo, mat);
      o.castShadow = true; o.frustumCulled = false; casters.add(o);
    }
    for (let r of models) { while (r.parent) r = r.parent; if (r !== scene && r !== fxScene && r !== casters) { casters.add(r); r.traverse((o) => { if (o.frustumCulled && o.isMesh) { o.frustumCulled = false; off.push(o); } }); } }
    casters.position.copy(sunLight.target.position); scene.add(casters);
    // começando numa qualidade baixa: nuvens volumétricas e sombra de contato também ficam prontas (precisam do alvo
    // antisserrilhado, que lá está desligado)
    const ms = rt.samples, mode = clouds.settings.mode;
    if (ms < 2) { rt.samples = 2; rt.dispose(); }
    clouds.settings.mode = 'Volumétrica'; clouds.pass.enabled = true;
    // lente de mentira na frente da câmera: prepara também o filtro que entorta a imagem (buraco negro)
    camera.updateMatrixWorld();
    const lens = lensField.add({ pos: camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(10).add(camera.position), radius: 1, power: 1, reach: 3 }), lensOn = lensPass.on; lensPass.on = true; all = true;
    // as duas gramas (completa e leve): a segunda volta já é a da qualidade atual, com o mundo todo
    try { if (grass.eachVariant) grass.eachVariant(() => render(sunDir, 1)); else render(sunDir, 1); } finally { all = false; lensPass.on = lensOn; for (const o of off) o.frustumCulled = true; lensField.remove(lens); scene.remove(casters); for (const o of [...casters.children]) if (o.isMesh && (o.material === one || o.material === two)) o.geometry.dispose(); else casters.remove(o); models.clear(); warmed = true; one.dispose(); two.dispose(); clouds.settings.mode = mode; if (rt.samples !== ms) { rt.samples = ms; rt.dispose(); } clouds.pass.enabled = mode === 'Volumétrica'; }
    pinShaders();
  }

  // a grama já nasce com lugar para a quantidade da melhor qualidade (crescer jogando dava um tranco)
  grass.reserve?.(Math.max(...Object.values(presets).map((p) => (p.grass.distance * 2) ** 2 * p.grass.density)));
  applyPreset(settings.preset);
  return { settings, load, thumb, setSafe, get envOff() { return envOff; }, setSky(k) { skyK = k; }, get shadowNext() { return settings.shadows && frameN % shadowStep() === 0; }, look, apply, applyPreset, render, resize, compile, prepare, whenReady, warmAll };
}
