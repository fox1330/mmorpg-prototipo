import * as THREE from 'three';

// Céu procedural: gradiente que muda com a hora, disco/halo do sol, lua, estrelas
// e (no modo volumétrico) composição das nuvens renderizadas numa textura à parte.
export function createSky() {
  const uniforms = {
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
    uZenith: { value: new THREE.Color(0x2f6fd0) },
    uHorizon: { value: new THREE.Color(0xa8cdf0) },
    uSunColor: { value: new THREE.Color(0xfff4d8) },
    uSunVis: { value: 1 },
    uMoonVis: { value: 0 },
    uNight: { value: 0 },
    uSunset: { value: 0 },
    uTime: { value: 0 },
    uBoost: { value: 1.45 }, // compensa o tone mapping (ACES escurece/dessatura)
    uCloudTex: { value: null },
    uCloudOn: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
        gl_Position = p.xyww; // sempre no fundo
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      uniform vec3 uSunDir, uMoonDir, uZenith, uHorizon, uSunColor;
      uniform float uSunVis, uMoonVis, uNight, uSunset, uTime, uBoost, uCloudOn;
      uniform sampler2D uCloudTex;
      uniform vec2 uResolution;
      varying vec3 vDir;

      float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }

      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.5));
        col = mix(col, uHorizon * 0.8, smoothstep(0.0, -0.1, h));

        // brilho do pôr do sol no horizonte, do lado do sol
        float sd = max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);
        col += uSunColor * pow(sd, 6.0) * uSunset * 0.45 * (1.0 - smoothstep(0.0, 0.35, h));

        // estrelas: tamanho mínimo de ~1,5 pixel (senão somem/cintilam entre pixels), brilho e piscar suaves
        if (uNight > 0.01) {
          vec3 sp = d * 150.0;
          vec3 cell = floor(sp);
          float r = hash13(cell);
          if (r > 0.972) {
            float b = (r - 0.972) / 0.028;  // 0..1: estrelas fracas e algumas fortes
            vec3 off = vec3(hash13(cell + 1.7), hash13(cell + 5.3), hash13(cell + 9.1)) - 0.5;
            float dist = length(fract(sp) - 0.5 - off * 0.6);
            float px = length(fwidth(sp));  // tamanho de um pixel em unidades da grade
            float rad = max(0.035 + 0.05 * b, px * 0.9);
            float tw = 0.88 + 0.12 * sin(uTime * (0.8 + r * 1.6) + r * 80.0);
            vec3 tint = mix(vec3(1.0, 0.92, 0.8), vec3(0.8, 0.9, 1.0), hash13(cell + 3.3));
            col += tint * smoothstep(rad, rad * 0.25, dist) * (0.7 + 1.3 * b) * tw * uNight * smoothstep(0.0, 0.12, h) * 1.8;
          }
        }

        // sol
        float s = max(dot(d, uSunDir), 0.0);
        col += uSunColor * (pow(s, 8.0) * 0.22 + pow(s, 120.0) * 0.6) * uSunVis;
        col = mix(col, uSunColor * 2.2, smoothstep(0.9993, 0.9996, s) * uSunVis);

        // lua
        float m = max(dot(d, uMoonDir), 0.0);
        col += vec3(0.6, 0.7, 1.0) * pow(m, 60.0) * 0.12 * uMoonVis;
        col = mix(col, vec3(0.92, 0.94, 1.0) * 1.4, smoothstep(0.99955, 0.9997, m) * uMoonVis);

        col *= uBoost;

        // nuvens volumétricas (rgb = luz espalhada, a = transmitância)
        if (uCloudOn > 0.5) {
          vec4 c = texture2D(uCloudTex, gl_FragCoord.xy / uResolution);
          col = col * c.a + c.rgb * uBoost;
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;

  return {
    mesh,
    uniforms,
    setState(s) {
      uniforms.uSunDir.value.copy(s.sunDir);
      uniforms.uMoonDir.value.copy(s.moonDir);
      uniforms.uZenith.value.copy(s.zenith);
      uniforms.uHorizon.value.copy(s.horizon);
      uniforms.uSunColor.value.copy(s.sunColor);
      uniforms.uSunVis.value = s.sunVisible;
      uniforms.uMoonVis.value = s.moonVisible;
      uniforms.uNight.value = s.night;
      uniforms.uSunset.value = s.sunset;
    },
  };
}
