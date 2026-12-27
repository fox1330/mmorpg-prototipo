import * as THREE from 'three';
import { SHIELD, shieldTouch } from './shield.js';

// ---------------------------------------------------------------------------
// Desenho do campo de força da Torre Áurea: invisível parado; onde um golpe encosta acendem favos de
// luz que se espalham pela superfície e somem. Um material só, criado no carregamento (nada compila jogando).
//   const fx = createShieldFX({ scene, onHit })     fx.touch(centro, raio)     fx.update(dt)
//   fx.pulse()   pisca o campo inteiro de leve (alguém tentou atacar lá dentro)
// ---------------------------------------------------------------------------
const N = 8, LIFE = 1.5;

export function createShieldFX({ scene, onHit = null }) {
  const settings = { enabled: true, strength: 1, color: '#6fc8ff' };
  const hits = Array.from({ length: N }, () => new THREE.Vector4(0, 0, 0, -99)), power = new Float32Array(N);
  const U = { uHits: { value: hits }, uPow: { value: power }, uTime: { value: 0 }, uAll: { value: 0 }, uColor: { value: new THREE.Color(settings.color) }, uK: { value: 1 } };
  const pos = [], nor = [], ix = [];
  for (const b of SHIELD.boxes) {
    const y0 = Math.max(b.y0, 0.45);
    const quad = (p, n) => { const s = pos.length / 3; pos.push(...p.flat()); for (let i = 0; i < 4; i++) nor.push(...n); ix.push(s, s + 1, s + 2, s, s + 2, s + 3); };
    quad([[b.x0, y0, b.z0], [b.x0, y0, b.z1], [b.x0, b.y1, b.z1], [b.x0, b.y1, b.z0]], [-1, 0, 0]);
    quad([[b.x1, y0, b.z1], [b.x1, y0, b.z0], [b.x1, b.y1, b.z0], [b.x1, b.y1, b.z1]], [1, 0, 0]);
    quad([[b.x1, y0, b.z0], [b.x0, y0, b.z0], [b.x0, b.y1, b.z0], [b.x1, b.y1, b.z0]], [0, 0, -1]);
    quad([[b.x0, y0, b.z1], [b.x1, y0, b.z1], [b.x1, b.y1, b.z1], [b.x0, b.y1, b.z1]], [0, 0, 1]);
    quad([[b.x0, b.y1, b.z1], [b.x1, b.y1, b.z1], [b.x1, b.y1, b.z0], [b.x0, b.y1, b.z0]], [0, 1, 0]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setIndex(ix);
  const mat = new THREE.ShaderMaterial({
    name: 'campo-de-forca', uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vP; varying vec3 vN; void main() { vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec4 uHits[${N}]; uniform float uPow[${N}]; uniform float uTime, uAll, uK; uniform vec3 uColor; varying vec3 vP; varying vec3 vN;
      // distância até a borda do favo (0 = na linha) e um número por favo
      vec2 favo(vec2 p) {
        const vec2 r = vec2(1.0, 1.7320508); vec2 h = r * 0.5;
        vec2 a = mod(p, r) - h, b = mod(p - h, r) - h; vec2 g = dot(a, a) < dot(b, b) ? a : b; vec2 id = p - g; g = abs(g);
        return vec2(0.5 - max(dot(g, normalize(r)), g.x), fract(sin(dot(id, vec2(12.99, 78.23))) * 43758.5453));
      }
      void main() {
        vec2 uv = abs(vN.x) > 0.5 ? vP.zy : abs(vN.z) > 0.5 ? vP.xy : vP.xz;
        vec2 f = favo(uv * 0.9); float line = 1.0 - smoothstep(0.02, 0.075, f.x), cell = f.y, a = 0.0;
        for (int i = 0; i < ${N}; i++) {
          float t = (uTime - uHits[i].w) / ${LIFE.toFixed(2)}; if (t < 0.0 || t > 1.0) continue;
          float R = uPow[i], d = distance(vP, uHits[i].xyz) , k = (1.0 - t) * (1.0 - t);
          float spot = exp(-d * d / (R * R * 0.32)), front = R * 2.1 * (1.0 - pow(1.0 - t, 2.2)), ring = exp(-pow((d - front) / (0.35 + R * 0.13), 2.0));
          a += k * (spot * (0.28 + line * 1.5 + step(0.72, cell) * 0.5) + ring * (0.25 + line * 1.35) * (1.0 - smoothstep(R * 1.3, R * 2.2, d)));
        }
        a += uAll * (line * 0.32 + 0.025 + 0.12 * step(0.86, cell));
        a = min(a, 2.6) * uK; if (a < 0.004) discard;
        gl_FragColor = vec4(mix(uColor, vec3(1.0), clamp(a * 0.28, 0.0, 0.75)) * a, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'campo-de-forca'; mesh.renderOrder = 6; mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; mesh.visible = true; // visível no aquecimento; depois só com golpe
  scene.add(mesh);
  let next = 0, time = 0, warm = 3, last = null;
  function touch(center, radius, k = 1) {
    if (!settings.enabled) return null;
    const p = shieldTouch(center, radius); if (!p) return null;
    // golpe contínuo no mesmo lugar: não acende de novo a cada quadro
    if (last && time - last.t < 0.22 && Math.hypot(last.x - p.x, last.y - p.y, last.z - p.z) < 2.5) return p;
    last = { x: p.x, y: p.y, z: p.z, t: time };
    const i = next = (next + 1) % N, R = Math.min(11, Math.max(2.2, (radius - p.d) * 1.1 + 1.6)) * k;
    hits[i].set(p.x, p.y, p.z, time); power[i] = R;
    onHit?.(p, R);
    return p;
  }
  return {
    settings, mesh, touch, pulse(k = 1) { U.uAll.value = Math.max(U.uAll.value, k); },
    update(dt) {
      time += dt; U.uTime.value = time; U.uK.value = settings.strength; U.uAll.value = Math.max(0, U.uAll.value - dt * 0.9);
      if (warm > 0) { warm--; return; }
      mesh.visible = settings.enabled && (U.uAll.value > 0 || hits.some((h) => time - h.w < LIFE));
    },
  };
}
