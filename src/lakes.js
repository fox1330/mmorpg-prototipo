import * as THREE from 'three';
import { OK_GLSL } from './look/safe.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { LAKES } from './terrain.js';
import { wind } from './wind.js';
import { env } from './env.js';

// ---------------------------------------------------------------------------
// Lagos: superfície com reflexo planar de verdade (Reflector: a cena é renderizada
// espelhada numa textura), ondas procedurais que distorcem o reflexo, fresnel
// (mais espelho olhando rasante, mais transparente/escuro olhando de cima) e
// brilho especular do sol/lua com "faíscas" nas ondas.
// Sem reflexo (modo simples ou lago longe) a água reflete só o gradiente do céu.
// ---------------------------------------------------------------------------

const WaterShader = {
  uniforms: THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      uTime: { value: 0 },
      uReflOn: { value: 1 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color(1, 1, 1) },
      uZenith: { value: new THREE.Color(0.2, 0.4, 0.8) },
      uHorizon: { value: new THREE.Color(0.6, 0.75, 0.9) },
      uBoost: { value: 1.45 },
      uDeep: { value: new THREE.Color(0x0e2a33) },
      uShallow: { value: new THREE.Color(0x2c6b6a) },
      uWind: { value: 1 },
      uWindDir: { value: new THREE.Vector2(1, 0) },
      uWaveScale: { value: 1 },
      uDistort: { value: 0.035 },
      uReflectivity: { value: 1 },
      uSpecular: { value: 1 },
      uShininess: { value: 220 },
      uLightTint: { value: new THREE.Color(1, 1, 1) },
      uCenter: { value: new THREE.Vector3() },
      uRadius: { value: 20 },
    },
  ]),
  vertexShader: /* glsl */ `
    #include <common>
    #include <fog_pars_vertex>
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      vec4 mvPosition = viewMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    #include <common>
    ${OK_GLSL}
    #include <fog_pars_fragment>
    uniform sampler2D tDiffuse;
    uniform float uTime, uReflOn, uBoost, uWind, uWaveScale, uDistort, uReflectivity, uSpecular, uShininess, uRadius;
    uniform vec3 uSunDir, uSunColor, uZenith, uHorizon, uDeep, uShallow, uLightTint, uCenter;
    uniform vec2 uWindDir;
    varying vec4 vUv;
    varying vec3 vWorld;

    // soma de ondas direcionais: devolve o gradiente da altura (para a normal)
    vec2 wave(vec2 p, vec2 d, float k, float a, float s) {
      float ph = dot(d, p) * k + uTime * s;
      return d * (k * a * cos(ph));
    }
    vec3 waterNormal(vec2 p) {
      vec2 wd = normalize(uWindDir + vec2(1e-4));
      vec2 wp = vec2(-wd.y, wd.x);
      float amp = (0.25 + uWind * 0.55) * uWaveScale;
      p /= max(uWaveScale, 0.05);
      vec2 g = vec2(0.0);
      g += wave(p, wd, 0.55, 0.10, 1.3);
      g += wave(p, normalize(wd + wp * 0.6), 0.9, 0.06, 1.9);
      g += wave(p, normalize(wd - wp * 0.7), 1.4, 0.04, 2.4);
      g += wave(p, normalize(-wd * 0.3 + wp), 2.3, 0.025, 3.1);
      g += wave(p, normalize(wd * 0.8 - wp * 0.2), 3.7, 0.014, 4.2);
      g += wave(p, normalize(wp * 0.9 + wd * 0.1), 5.9, 0.008, 5.6);
      return normalize(vec3(-g.x * amp, 1.0, -g.y * amp));
    }

    void main() {
      vec3 n = waterNormal(vWorld.xz);
      vec3 V = normalize(cameraPosition - vWorld);
      float ndv = max(dot(n, V), 0.0);
      float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);

      // reflexo: textura espelhada com distorção das ondas, ou só o céu
      vec3 R = reflect(-V, n);
      vec3 skyRefl = mix(uHorizon, uZenith, clamp(R.y * 1.6, 0.0, 1.0)) * uBoost;
      vec3 refl = skyRefl;
      if (uReflOn > 0.003) {
        vec4 uv = vUv;
        uv.xy += n.xz * uDistort * uv.w;
        refl = mix(skyRefl, min(ok3(texture2DProj(tDiffuse, uv).rgb), vec3(8.0)), uReflOn); // entra aos poucos ao chegar perto
      }

      // corpo da água: mais claro/esverdeado na margem, escuro no meio
      float edge = smoothstep(0.55, 1.0, length(vWorld.xz - uCenter.xz) / uRadius);
      vec3 body = mix(uDeep, uShallow, edge * 0.7 + 0.15) * uLightTint;
      // luz atravessando a crista das ondas (dá um verde-claro contra o sol)
      float back = pow(max(dot(-V, normalize(uSunDir)), 0.0), 4.0) * smoothstep(0.0, 0.2, uSunDir.y);
      body += uShallow * uSunColor * back * 0.25;

      vec3 col = mix(body, refl, clamp(fres * uReflectivity + 0.12 * uReflectivity, 0.0, 1.0));

      // especular do sol/lua + faíscas nas ondas
      vec3 L = normalize(uSunDir);
      vec3 H = normalize(L + V);
      float nh = max(dot(n, H), 0.0);
      float up = smoothstep(-0.02, 0.08, L.y);
      float spec = pow(nh, uShininess) * 2.5 + pow(nh, uShininess * 6.0) * 14.0;
      col += uSunColor * (spec / (1.0 + spec / 1.6)) * uSpecular * up; // com limite: não estoura a tela

      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }
  `,
};

export function createLakes({ scene, renderer, sky, hideInReflection = [], cullInReflection = [] }) {
  const settings = {
    reflections: true,       // reflexo planar (renderiza a cena espelhada)
    resolution: 0.4,         // resolução do reflexo (fração da tela)
    reflectDistance: 45,     // a que distância da beira o lago começa a refletir o mundo (mais longe: só o céu)
    every: 2,                // refaz o reflexo 1 a cada N quadros
    onlyNearest: true,       // só o lago mais perto reflete o mundo (cada reflexo desenha a cena de novo)
    objectRange: 90,         // bonecos/casas/objetos mais longe que isso da beira do lago não entram no reflexo
    reflectGrass: false,     // grama/folhas no reflexo (bonito, mas pesa)
    reflectivity: 1,
    distortion: 0.035,
    waveScale: 1,
    specular: 1,
    shininess: 220,
  };

  const pr = renderer.getPixelRatio();
  const lakes = [];
  let rendering = false; // evita um lago renderizar o reflexo do outro dentro do próprio reflexo
  const camPos = new THREE.Vector3();
  let nearestLake = null;
  // esconde, só durante o reflexo, o que está longe do lago (filhos diretos dos grupos pesados;
  // grupos parados na origem com muitos filhos são abertos mais um nível)
  function cullFar(l, out) {
    const max = l.r * 1.22 + settings.objectRange, m2 = max * max;
    const test = (o, depth) => {
      // luz NUNCA é escondida: mudar o número de luzes recompila todos os shaders da cena (trava de segundos)
      if (!o.visible || o.isLight) return;
      const p = o.position;
      if (depth < 2 && o.children.length > 6 && Math.abs(p.x) + Math.abs(p.z) < 1) { for (const c of o.children) test(c, depth + 1); return; }
      const dx = p.x - l.x, dz = p.z - l.z;
      if (dx * dx + dz * dz > m2) { o.visible = false; out.push(o); }
    };
    for (const g of cullInReflection) if (g && g.visible) for (const c of g.children) test(c, 1);
  }

  for (const l0 of LAKES) {
    const l = { ...l0 }; // cópia: não mexe na lista do terreno
    const geo = new THREE.CircleGeometry(l.r * 1.22, 96);
    const water = new Reflector(geo, {
      shader: WaterShader,
      textureWidth: Math.max(64, innerWidth * pr * settings.resolution),
      textureHeight: Math.max(64, innerHeight * pr * settings.resolution),
      clipBias: 0.003,
      multisample: 0,
    });
    water.material.fog = true;
    water.rotation.x = -Math.PI / 2;
    water.position.set(l.x, l.level, l.z);
    const u = water.material.uniforms;
    u.uCenter.value.set(l.x, l.level, l.z);
    u.uRadius.value = l.r;
    u.uLightTint = env.uniforms.uLightTint;

    const reflect = water.onBeforeRender;
    let tick = 0;
    water.onBeforeRender = function (rend, scn, cam) {
      cam.getWorldPosition(camPos);
      const away = Math.hypot(camPos.x - l.x, camPos.z - l.z) - l.r, D = settings.reflectDistance;
      const near = settings.reflections && away < D && (!settings.onlyNearest || nearestLake === l);
      u.uReflOn.value = near ? Math.min(1, (D - away) / Math.max(1, D * 0.35)) : 0;
      if (rendering) return;
      if (!near) { tick = 0; return; }
      if (tick++ % Math.max(1, settings.every | 0)) return; // usa o reflexo do quadro anterior
      rendering = true;
      const cloudOn = sky.uniforms.uCloudOn.value;
      sky.uniforms.uCloudOn.value = 0; // nuvens volumétricas são compostas para a câmera principal
      const hidden = [];
      if (!settings.reflectGrass) for (const o of hideInReflection) if (o.visible) { o.visible = false; hidden.push(o); }
      cullFar(l, hidden);
      reflect.call(this, rend, scn, cam);
      hidden.forEach((o) => { o.visible = true; });
      sky.uniforms.uCloudOn.value = cloudOn;
      rendering = false;
    };
    scene.add(water);
    l.water = water;
    lakes.push(l);
  }

  let lastRes = settings.resolution;
  function resize() {
    const p = renderer.getPixelRatio();
    for (const l of lakes) l.water.getRenderTarget().setSize(Math.max(64, innerWidth * p * settings.resolution), Math.max(64, innerHeight * p * settings.resolution));
  }

  return {
    settings,
    lakes,
    cullInReflection, // grupos pesados (main.js põe NPCs, animais, vila e objetos do mapa)
    resize,
    update(dt, day, skyUniforms) {
      if (settings.resolution !== lastRes) { lastRes = settings.resolution; resize(); }
      // lago mais perto da câmera (pela beira): é o único que reflete o mundo
      nearestLake = null;
      let best = Infinity;
      for (const l of lakes) { const d = Math.hypot(camPos.x - l.x, camPos.z - l.z) - l.r; if (d < best) { best = d; nearestLake = l; } }
      for (const l of lakes) {
        const u = l.water.material.uniforms;
        u.uTime.value += dt;
        u.uSunDir.value.copy(day.lightDir);
        u.uSunColor.value.copy(day.lightColor).multiplyScalar(day.lightIntensity / 2.6);
        u.uZenith.value.copy(skyUniforms.uZenith.value);
        u.uHorizon.value.copy(skyUniforms.uHorizon.value);
        u.uBoost.value = skyUniforms.uBoost.value;
        u.uWind.value = wind.current;
        u.uWindDir.value.copy(wind.uniforms.uWindDir.value);
        u.uWaveScale.value = settings.waveScale;
        u.uDistort.value = settings.distortion;
        u.uReflectivity.value = settings.reflectivity;
        u.uSpecular.value = settings.specular;
        u.uShininess.value = settings.shininess;
      }
    },
  };
}
