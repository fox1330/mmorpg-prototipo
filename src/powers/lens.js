import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// ---------------------------------------------------------------------------
// Lente: entorta a imagem em volta de um ponto do mundo (buraco negro, portal, onda de calor...).
//   const L = lensField.add({ pos: Vector3, radius: 2, power: 1, reach: 3 })   pode mudar todo quadro
//   lensField.remove(L)
//   radius = raio do horizonte (m) · reach = até quantas vezes o raio a imagem entorta · power = força
// LensPass: passe do EffectComposer (graphics.js e prévia do editor). Vem ANTES dos efeitos dos poderes
// e não troca de buffer (os efeitos usam a profundidade da cena). Sem lentes não custa nada.
// Coisas na frente da lente (mais perto da câmera) não entortam.
// ---------------------------------------------------------------------------
export const MAX_LENSES = 4;
export const lensField = {
  list: [],
  add(l) { this.list.push(l); return l; },
  remove(l) { const i = this.list.indexOf(l); if (i >= 0) this.list.splice(i, 1); },
};

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const COPY = /* glsl */ `
  uniform sampler2D tDiffuse, tDepth; uniform float near, far, hasDepth; varying vec2 vUv;
  #include <packing>
  void main() {
    float d = far;
    if (hasDepth > 0.5) d = -perspectiveDepthToViewZ(texture2D(tDepth, vUv).x, near, far);
    gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb, d);   // alpha = distância até a câmera (m)
  }`;
const WARP = /* glsl */ `
  uniform sampler2D tCopy; uniform float aspect; varying vec2 vUv;
  uniform int count; uniform vec4 uL[${MAX_LENSES}]; uniform vec2 uP[${MAX_LENSES}];  // L: centro xy (uv), raio na tela, distância · P: força, alcance
  void main() {
    vec2 uv = vUv; float hit = 0.0;
    for (int i = 0; i < ${MAX_LENSES}; i++) {
      if (i >= count) break;
      vec2 q = (vUv - uL[i].xy) * vec2(aspect, 1.0);
      float r = length(q), R = uL[i].z, E = R * uP[i].y;
      if (r > E || r < 1e-5) continue;
      if (texture2D(tCopy, vUv).a < uL[i].w - 0.5) continue;       // está na frente
      float edge = 1.0 - smoothstep(0.55, 1.0, r / E);             // some suave na borda
      // ângulo de Einstein: perto do raio a imagem dobra (chega a virar do avesso)
      float bend = uP[i].x * R * R / max(r, R * 0.35) * edge;
      vec2 dir = q / r;
      vec2 tw = vec2(-dir.y, dir.x) * bend * 0.35;                 // arrasto girando
      uv -= (dir * bend + tw) / vec2(aspect, 1.0);
      hit = max(hit, edge);
    }
    if (hit <= 0.0) discard;
    uv = abs(uv); uv = 1.0 - abs(1.0 - uv);                        // fora da tela: espelha
    vec4 c = texture2D(tCopy, clamp(uv, 0.001, 0.999));
    gl_FragColor = vec4(min(c.rgb, vec3(60.0)), 1.0);
  }`;

const _c = new THREE.Vector3(), _v = new THREE.Vector3();
export class LensPass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.needsSwap = false;
    this.on = true;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.copy = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: COPY, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, near: { value: 0.1 }, far: { value: 1000 }, hasDepth: { value: 0 } } }));
    this.warp = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: WARP, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { tCopy: { value: this.rt.texture }, aspect: { value: 1 }, count: { value: 0 },
        uL: { value: Array.from({ length: MAX_LENSES }, () => new THREE.Vector4()) }, uP: { value: Array.from({ length: MAX_LENSES }, () => new THREE.Vector2()) } } }));
  }
  get active() { return this.on && lensField.list.length > 0; }
  setSize(w, h) { this.rt.setSize(w, h); }
  render(renderer, writeBuffer, readBuffer) {
    if (!this.active) return;
    const cam = this.camera, u = this.warp.material.uniforms, c = this.copy.material.uniforms;
    let n = 0;
    for (const l of lensField.list) {
      if (n >= MAX_LENSES || !(l.power > 0) || !(l.radius > 0)) continue;
      _v.copy(l.pos).applyMatrix4(cam.matrixWorldInverse);
      if (_v.z > -l.radius * 0.5 - cam.near) continue;             // atrás da câmera
      const dist = -_v.z;
      _c.copy(_v).applyMatrix4(cam.projectionMatrix);
      const R = (l.radius / dist) * cam.projectionMatrix.elements[5] * 0.5;
      if (Math.abs(_c.x) > 1 + R * l.reach * 2 || Math.abs(_c.y) > 1 + R * l.reach * 2) continue;
      u.uL.value[n].set(_c.x * 0.5 + 0.5, _c.y * 0.5 + 0.5, Math.min(R, 1.5), dist);
      u.uP.value[n].set(l.power, l.reach);
      n++;
    }
    if (!n) return;
    u.count.value = n; u.aspect.value = cam.aspect || 1;
    c.tDiffuse.value = readBuffer.texture;
    c.tDepth.value = readBuffer.depthTexture || null; c.hasDepth.value = readBuffer.depthTexture ? 1 : 0;
    c.near.value = cam.near; c.far.value = cam.far;
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.rt); this.copy.render(renderer);
    renderer.setRenderTarget(readBuffer); this.warp.render(renderer);
    renderer.autoClear = ac;
  }
  dispose() { this.rt.dispose(); this.copy.dispose(); this.warp.dispose(); }
}
