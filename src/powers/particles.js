import * as THREE from 'three';
import { terrainHeightFast, floorBulk } from '../terrain.js';
import { env } from '../env.js';
import { vortexField } from '../vortexfield.js';

// ---------------------------------------------------------------------------
// Sistema de partículas genérico para poderes (reutilizável por qualquer poder).
// Cada partícula tem: posição, velocidade, vida, tamanho inicial/final, uma
// "rampa" de cor (3 cores ao longo da vida, valores > 1 brilham com o bloom),
// opacidade, arrasto, empuxo (fogo sobe), turbulência e colisão com o chão.
//
//   const fire = new ParticleSystem({ max: 12000, additive: true });
//   fire.emit({ pos, vel, life, size: [0.5, 2], ramp: RAMPS.fire, alpha: 1, drag: 1, buoyancy: 4 });
// ---------------------------------------------------------------------------

export const RAMPS = {
  // fogo: branco-amarelado quente → laranja → vermelho escuro
  fire: [new THREE.Color(1.9, 0.78, 0.2), new THREE.Color(1.25, 0.3, 0.035), new THREE.Color(0.32, 0.04, 0.005)],
  fireHot: [new THREE.Color(2.6, 1.5, 0.55), new THREE.Color(1.8, 0.55, 0.07), new THREE.Color(0.45, 0.07, 0.01)],
  ember: [new THREE.Color(9.0, 5.0, 1.5), new THREE.Color(5.0, 1.4, 0.15), new THREE.Color(1.5, 0.2, 0.0)],
  // eletricidade: branco-azulado → azul → violeta escuro
  spark: [new THREE.Color(4.0, 4.4, 6.0), new THREE.Color(1.2, 1.8, 4.5), new THREE.Color(0.25, 0.3, 1.4)],
  plasma: [new THREE.Color(1.1, 1.4, 2.6), new THREE.Color(0.35, 0.55, 1.6), new THREE.Color(0.05, 0.08, 0.35)],
  smoke: [new THREE.Color(0.35, 0.3, 0.27), new THREE.Color(0.2, 0.18, 0.17), new THREE.Color(0.12, 0.11, 0.1)],
  // vento: branco → verde-água claro → azul acinzentado
  wind: [new THREE.Color(2.2, 2.6, 2.5), new THREE.Color(0.9, 1.7, 1.45), new THREE.Color(0.3, 0.55, 0.55)],
  steam: [new THREE.Color(0.9, 0.92, 0.95), new THREE.Color(0.8, 0.82, 0.85), new THREE.Color(0.7, 0.72, 0.75)],
};

export class ParticleSystem {
  constructor({ max = 8000, additive = false, softness = 0.15, noise = 0.45, lit = false } = {}) {
    this.max = max;
    this.limit = max; // quantas podem existir ao mesmo tempo (fx.settings.maxParticles)
    const f = (n) => new Float32Array(max * n);
    this.p = f(3); this.v = f(3);
    this.age = f(1); this.life = f(1).fill(-1);
    this.s0 = f(1); this.s1 = f(1); this.a0 = f(1);
    this.drag = f(1); this.buoy = f(1); this.turb = f(1); this.ground = f(1);
    this.fl = f(1); // altura do chão embaixo de cada uma
    this.w = f(2); this._tick = 0; // vento guardado por partícula (a conta das ondas é cara: refeita a cada 4 quadros)
    this.rampIdx = new Uint8Array(max);
    this.ramps = [];
    this.cursor = 0;
    this.count = 0;
    this.wind = null; // função opcional (x, z, out) -> vento em m/s

    this.gPos = f(3); this.gCol = f(4); this.gSize = f(1);
    const geo = new THREE.BufferGeometry();
    const attr = (arr, n) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', attr(this.gPos, 3));
    geo.setAttribute('aColor', attr(this.gCol, 4));
    geo.setAttribute('aSize', attr(this.gSize, 1));
    geo.setDrawRange(0, 0);
    this.geo = geo;

    this.uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 500 } }]);
    this.uniforms.uLightTint = env.uniforms.uLightTint;
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      fog: !additive,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      defines: { ADDITIVE: additive ? 1 : 0, LIT: lit ? 1 : 0 },
      vertexShader: /* glsl */ `
        #include <common>
        #include <fog_pars_vertex>
        attribute vec4 aColor;
        attribute float aSize;
        uniform float uScale;
        varying vec4 vColor;
        varying float vSeed;
        void main() {
          vColor = aColor;
          vSeed = fract(position.x * 3.17 + position.y * 1.91 + position.z * 2.33);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aColor.a <= 0.0 ? 0.0 : aSize * uScale / max(-mvPosition.z, 0.1);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <fog_pars_fragment>
        uniform vec3 uLightTint;
        varying vec4 vColor;
        varying float vSeed;
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float vn(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
        }
        void main() {
          vec2 uv = gl_PointCoord * 2.0 - 1.0;
          float r = length(uv);
          if (r > 1.0) discard;
          float n = vn(gl_PointCoord * 3.5 + vSeed * 23.0) * 0.6 + vn(gl_PointCoord * 8.0 - vSeed * 11.0) * 0.4;
          float a = smoothstep(1.0, ${softness.toFixed(2)}, r) * (${(1 - noise).toFixed(2)} + ${noise.toFixed(2)} * n) * vColor.a;
          if (a < 0.004) discard;
          vec3 col = vColor.rgb;
          #if LIT == 1
            col *= uLightTint;
          #endif
          #if ADDITIVE == 1
            gl_FragColor = vec4(col * a, 1.0);
          #else
            gl_FragColor = vec4(col, a);
          #endif
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #if ADDITIVE == 0
            #include <fog_fragment>
          #endif
        }
      `,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 4 : 3;
    this._w = { x: 0, z: 0 };
  }

  rampId(ramp) {
    let i = this.ramps.indexOf(ramp);
    if (i < 0) { this.ramps.push(ramp); i = this.ramps.length - 1; }
    return i;
  }

  // Emite uma partícula. Valores omitidos usam os padrões.
  emit({ pos, vel = null, life = 1, size = [0.5, 1], ramp = RAMPS.fire, alpha = 1, drag = 0.5, buoyancy = 0, turbulence = 0, ground = true }) {
    const cap = Math.max(16, Math.min(this.max, this.limit | 0));
    if (this.cursor >= cap) this.cursor = 0;
    const i = this.cursor;
    this.cursor = (i + 1) % cap;
    if (i + 1 > this.count) this.count = i + 1;
    const j = i * 3;
    this.p[j] = pos.x; this.p[j + 1] = pos.y; this.p[j + 2] = pos.z;
    this.v[j] = vel ? vel.x : 0; this.v[j + 1] = vel ? vel.y : 0; this.v[j + 2] = vel ? vel.z : 0;
    this.age[i] = 0; this.life[i] = life;
    this.s0[i] = size[0]; this.s1[i] = size[1]; this.a0[i] = alpha;
    this.drag[i] = drag; this.buoy[i] = buoyancy; this.turb[i] = turbulence; this.ground[i] = ground ? 1 : 0;
    this.rampIdx[i] = this.rampId(ramp);
  }

  // apaga todas as partículas vivas (ex.: as do aquecimento ao carregar)
  clear() {
    this.life.fill(-1); this.count = 0; this.cursor = 0;
    this.geo.setDrawRange(0, 0);
  }

  update(dt, camera, renderer) {
    if (renderer && camera) {
      const v = ParticleSystem._tmp || (ParticleSystem._tmp = new THREE.Vector2());
      renderer.getDrawingBufferSize(v);
      this.uniforms.uScale.value = v.y * 0.5 * camera.projectionMatrix.elements[5];
    }
    const { p, v, gPos, gCol, gSize } = this;
    const W = this._w;
    let top = 0;
    const t0 = performance.now() * 0.001, tick = this._tick = (this._tick + 1) & 3, w = this.w;
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] < 0) { gCol[i * 4 + 3] = 0; continue; }
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { this.life[i] = -1; gCol[i * 4 + 3] = 0; }
    }
    const bulk = this.wind?.bulk, swirl = vortexField.list.length > 0;
    if (bulk) bulk(p, w, this.count, this.life, this.age, tick, dt);
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] < 0) continue;
      const j = i * 3;
      // arrasto (em direção ao vento, se houver)
      if (this.wind && !bulk && ((i & 3) === tick || this.age[i] <= dt)) { W.x = 0; W.z = 0; this.wind(p[j], p[j + 2], W); w[i * 2] = W.x; w[i * 2 + 1] = W.z; }
      const k = 1 - Math.exp(-this.drag[i] * dt);
      v[j] += (w[i * 2] - v[j]) * k;
      v[j + 1] += (0 - v[j + 1]) * k * 0.5 + this.buoy[i] * dt;
      v[j + 2] += (w[i * 2 + 1] - v[j + 2]) * k;
      // redemoinhos (Tornado): leva a partícula em espiral
      if (swirl) vortexField.applyAt(p, v, j, dt);
      // turbulência: redemoinhos baratos (senos com fase por partícula)
      const tb = this.turb[i];
      if (tb > 0) {
        const ph = i * 0.731 + t0 * 3;
        v[j] += Math.sin(ph + p[j + 1] * 0.7) * tb * dt;
        v[j + 2] += Math.cos(ph * 1.3 + p[j] * 0.5) * tb * dt;
        v[j + 1] += Math.sin(ph * 0.7) * tb * 0.5 * dt;
      }
      p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt;
      this.fl[i] = 0;
    }
    floorBulk(p, this.fl, this.count, this.ground);
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] < 0) continue;
      top = i + 1;
      const j = i * 3, t = this.age[i] / this.life[i];
      if (this.ground[i]) {
        const g = this.fl[i] + 0.05;
        if (p[j + 1] < g) { p[j + 1] = g; if (v[j + 1] < 0) v[j + 1] *= -0.2; v[j] *= 0.9; v[j + 2] *= 0.9; }
      }
      gPos[j] = p[j]; gPos[j + 1] = p[j + 1]; gPos[j + 2] = p[j + 2];
      // cor pela rampa (0 → 0.5 → 1)
      const r = this.ramps[this.rampIdx[i]];
      const c0 = t < 0.5 ? r[0] : r[1], c1 = t < 0.5 ? r[1] : r[2];
      const u = t < 0.5 ? t * 2 : (t - 0.5) * 2;
      gCol[i * 4] = c0.r + (c1.r - c0.r) * u;
      gCol[i * 4 + 1] = c0.g + (c1.g - c0.g) * u;
      gCol[i * 4 + 2] = c0.b + (c1.b - c0.b) * u;
      // aparece rápido e some suave
      gCol[i * 4 + 3] = this.a0[i] * Math.min(1, t / 0.06) * (1 - t) * (1 - t * 0.5);
      gSize[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * (1 - (1 - t) * (1 - t));
    }
    this.count = top;
    this.geo.setDrawRange(0, top);
    if (!top) return 0; // nada vivo: faixa de tamanho 0 faria o WebGL mandar o vetor INTEIRO (1 MB por quadro à toa)
    for (const name of ['position', 'aColor', 'aSize']) {
      const a = this.geo.attributes[name];
      a.clearUpdateRanges();
      a.addUpdateRange(0, top * a.itemSize);
      a.needsUpdate = true;
    }
    return top;
  }
}
