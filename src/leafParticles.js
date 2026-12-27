import * as THREE from 'three';
import { TERRAIN_GLSL, TERRAIN_U } from './terrain.js';
import { makeLeafTexture } from './trees.js';
import { wind } from './wind.js';
import { env } from './env.js';

// Folhas voando com o vento, simuladas inteiramente na GPU.
// As partículas ocupam uma "caixa" em volta do jogador e dão a volta nela (como a grama),
// então existem em todo o ambiente para onde o jogador for.
// Quanto mais o vento passa do limite mínimo, mais folhas aparecem.
const MAX_PARTICLES = 12000;

export function createLeafParticles(sunDir) {
  const settings = {
    enabled: true,
    minWind: 1.2,      // vento a partir do qual as folhas começam a voar
    fullWind: 2.4,     // vento em que todas as folhas (da quantidade) estão no ar
    count: 5000,       // quantidade máxima
    size: 0.22,        // tamanho da folha (m)
    speed: 1.0,        // multiplicador da velocidade de arrasto
    area: 120,         // largura da caixa em volta do jogador (m)
    height: 14,        // altura máxima de voo (m)
    turbulence: 1.0,   // quanto as folhas "dançam"
    autumn: 0.35,      // proporção de folhas secas (amarelas/marrons)
    active: 0,         // (só leitura) fração das folhas no ar agora
  };

  // Quad da folha
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  geo.setIndex([0, 1, 2, 2, 1, 3]);

  const seeds = new Float32Array(MAX_PARTICLES * 4);
  const extra = new Float32Array(MAX_PARTICLES * 4);
  for (let i = 0; i < MAX_PARTICLES; i++) {
    seeds.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    extra.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
  }
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  geo.setAttribute('aExtra', new THREE.InstancedBufferAttribute(extra, 4));
  geo.instanceCount = settings.count;

  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uMap: { value: null },
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
      uDrift: { value: new THREE.Vector2() },
      uActive: { value: 0 },
      uSize: { value: settings.size },
      uArea: { value: settings.area },
      uHeight: { value: settings.height },
      uTurb: { value: settings.turbulence },
      uAutumn: { value: settings.autumn },
      uSunDir: { value: sunDir.clone() },
    },
  ]);
  uniforms.uMap.value = makeLeafTexture();
  Object.assign(uniforms, wind.uniforms, env.uniforms, TERRAIN_U);

  const mat = new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      ${TERRAIN_GLSL}
      attribute vec4 aSeed;   // xyz: posição base, w: limiar de visibilidade
      attribute vec4 aExtra;  // x: velocidade, y: giro, z: fase, w: cor
      uniform float uTime, uActive, uSize, uArea, uHeight, uTurb, uWindStrength;
      uniform vec3 uCenter;
      uniform vec2 uDrift, uWindDir;
      uniform vec3 uSunDir;
      varying vec2 vUv;
      varying float vLight;
      varying float vTone;

      mat3 rotXYZ(vec3 a) {
        float cx = cos(a.x), sx = sin(a.x), cy = cos(a.y), sy = sin(a.y), cz = cos(a.z), sz = sin(a.z);
        mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx);
        mat3 ry = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
        mat3 rz = mat3(cz, sz, 0.0, -sz, cz, 0.0, 0.0, 0.0, 1.0);
        return rz * ry * rx;
      }

      void main() {
        float ph = aExtra.z * 6.2831;
        float spd = 0.55 + aExtra.x * 0.9;

        // Posição horizontal: base + arrasto do vento, com "dança" (turbulência)
        vec2 p = aSeed.xz * uArea + uDrift * spd;
        vec2 side = vec2(-uWindDir.y, uWindDir.x);
        p += side * sin(uTime * (0.7 + aExtra.y) + ph) * 1.6 * uTurb;
        p += uWindDir * sin(uTime * 1.9 + ph * 2.0) * 0.6 * uTurb;

        // Dá a volta na caixa em torno do jogador
        float hs = 0.5 * uArea;
        vec2 rel = mod(p - uCenter.xz + hs, uArea) - hs;
        vec2 wp = uCenter.xz + rel;

        // Altura: sobe e desce em rajadas, nunca abaixo do chão
        float y = 0.3 + aSeed.y * uHeight;
        y += sin(uTime * (0.9 + aExtra.x) + ph) * 1.2 * uTurb;
        y += sin(uTime * 3.1 + ph * 3.0) * 0.25 * uTurb;
        y = max(y, 0.15);
        vec3 world = vec3(wp.x, terrainHeight(wp) + y, wp.y);

        // Visível se a fração ativa passar do limiar dela (aparece/some suavemente)
        float vis = smoothstep(aSeed.w - 0.04, aSeed.w, uActive);
        float edge = 1.0 - smoothstep(hs * 0.8, hs, max(abs(rel.x), abs(rel.y)));
        float s = uSize * (0.7 + aExtra.w * 0.6) * vis * edge;

        // Giro 3D (folha "capotando")
        float spin = (2.0 + aExtra.y * 6.0) * (0.5 + uWindStrength * 0.5);
        vec3 ang = vec3(uTime * spin + ph, uTime * spin * 0.7 + ph * 2.0, uTime * spin * 0.4);
        mat3 R = rotXYZ(ang);
        vec3 local = R * (position * vec3(0.7, 1.0, 1.0)) * s;
        vec3 n = R * vec3(0.0, 0.0, 1.0);

        vLight = 0.55 + 0.55 * abs(dot(n, normalize(uSunDir))); // brilha ao virar pro sol
        vUv = uv;
        vTone = aExtra.w;

        vec4 mvPosition = viewMatrix * vec4(world + local, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D uMap;
      uniform float uAutumn;
      uniform vec3 uLightTint;
      varying vec2 vUv;
      varying float vLight;
      varying float vTone;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.5) discard;
        vec3 green = mix(vec3(0.16, 0.36, 0.08), vec3(0.35, 0.55, 0.12), fract(vTone * 7.3));
        vec3 dry = mix(vec3(0.75, 0.55, 0.12), vec3(0.45, 0.25, 0.08), fract(vTone * 3.7));
        vec3 col = mix(green, dry, step(1.0 - uAutumn, vTone));
        col *= tex.rgb * vLight * uLightTint;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  let time = 0;
  let active = 0;

  return {
    mesh,
    settings,
    maxParticles: MAX_PARTICLES,
    setSun(dir) { uniforms.uSunDir.value.copy(dir); },
    update(dt, center) {
      time += dt;
      // Fração ativa alvo segundo o vento; transição suave para não "estourar" folhas de uma vez
      const target = settings.enabled
        ? THREE.MathUtils.smoothstep(wind.current, settings.minWind, Math.max(settings.fullWind, settings.minWind + 0.01))
        : 0;
      active += (target - active) * (1 - Math.exp(-1.5 * dt));
      settings.active = Math.round(active * 100) / 100;

      // Arrasto acumulado na direção do vento (velocidade cresce com a força)
      const v = (1.5 + wind.current * 4) * settings.speed * dt;
      uniforms.uDrift.value.addScaledVector(wind.uniforms.uWindDir.value, v);

      uniforms.uTime.value = time;
      uniforms.uCenter.value.copy(center);
      uniforms.uActive.value = active;
      uniforms.uSize.value = settings.size;
      uniforms.uArea.value = settings.area;
      uniforms.uHeight.value = settings.height;
      uniforms.uTurb.value = settings.turbulence;
      uniforms.uAutumn.value = settings.autumn;
      geo.instanceCount = Math.min(Math.floor(settings.count), MAX_PARTICLES);
      mesh.visible = active > 0.001 && geo.instanceCount > 0;
    },
  };
}
