import * as THREE from 'three';
import { makeLeafTexture } from './trees.js';
import { env } from './env.js';

// Redemoinho de folhas em volta de um ponto (usado no lobisomem).
// Cada folha gira em espiral, sobe e reaparece embaixo; tudo calculado na GPU.
const MAX = 2000;

export function createVortex() {
  const settings = { count: 350, radius: 3.5, height: 4, spin: 1.0, size: 0.2 };

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  const seeds = new Float32Array(MAX * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));

  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uMap: { value: null },
    uTime: { value: 0 },
    uCenter: { value: new THREE.Vector3() },
    uRadius: { value: settings.radius },
    uHeight: { value: settings.height },
    uSpin: { value: settings.spin },
    uSize: { value: settings.size },
    uPower: { value: 0 },
  }]);
  uniforms.uMap.value = makeLeafTexture();
  Object.assign(uniforms, env.uniforms);

  const mat = new THREE.ShaderMaterial({
    uniforms, fog: true, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      attribute vec4 aSeed;
      uniform float uTime, uRadius, uHeight, uSpin, uSize, uPower;
      uniform vec3 uCenter;
      varying vec2 vUv;
      varying float vTone;
      varying float vLight;
      void main() {
        float life = fract(aSeed.x + uTime * (0.12 + aSeed.y * 0.1) * uSpin); // 0..1 subindo
        float r = uRadius * (0.35 + 0.65 * aSeed.z) * (0.7 + 0.5 * life);
        float ang = aSeed.w * 6.2831 + uTime * uSpin * (1.5 + aSeed.y * 1.5) / max(r, 0.5) * 2.0;
        vec3 p = uCenter + vec3(cos(ang) * r, 0.1 + life * uHeight, sin(ang) * r);
        float fade = smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.8, 1.0, life));
        float s = uSize * (0.7 + aSeed.z * 0.6) * fade * uPower;
        float a1 = uTime * (4.0 + aSeed.y * 6.0) + aSeed.x * 20.0;
        float a2 = uTime * (3.0 + aSeed.z * 5.0);
        mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cos(a1), sin(a1), 0.0, -sin(a1), cos(a1));
        mat3 ry = mat3(cos(a2), 0.0, -sin(a2), 0.0, 1.0, 0.0, sin(a2), 0.0, cos(a2));
        vec3 local = ry * rx * (position * vec3(0.7, 1.0, 1.0)) * s;
        vLight = 0.6 + 0.5 * abs((ry * rx * vec3(0.0, 0.0, 1.0)).y);
        vUv = uv;
        vTone = aSeed.y;
        vec4 mvPosition = viewMatrix * vec4(p + local, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying float vTone;
      varying float vLight;
      uniform vec3 uLightTint;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.5) discard;
        vec3 col = vTone > 0.55 ? mix(vec3(0.7, 0.5, 0.12), vec3(0.42, 0.24, 0.08), vTone) : mix(vec3(0.18, 0.38, 0.08), vec3(0.35, 0.55, 0.12), vTone * 1.8);
        gl_FragColor = vec4(col * tex.rgb * vLight * uLightTint, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  let time = 0;
  return {
    mesh, settings, max: MAX,
    // power: 0..1 (quanto do redemoinho aparece)
    update(dt, center, power) {
      time += dt;
      uniforms.uTime.value = time;
      uniforms.uCenter.value.copy(center);
      uniforms.uRadius.value = settings.radius;
      uniforms.uHeight.value = settings.height;
      uniforms.uSpin.value = settings.spin;
      uniforms.uSize.value = settings.size;
      uniforms.uPower.value = power;
      geo.instanceCount = Math.min(MAX, Math.max(0, Math.floor(settings.count)));
      mesh.visible = power > 0.001 && geo.instanceCount > 0;
    },
  };
}
