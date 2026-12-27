import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// ---------------------------------------------------------------------------
// Sombra de contato (oclusão de ambiente) em espaço de tela: escurece cantos, base dos prédios, embaixo
// de carros e dobras da roupa. Usa só a profundidade que o jogo já desenha: metade da resolução,
// poucas amostras, borrada respeitando a profundidade e multiplicada por cima da cena.
//   const ao = new AOPass(camera)   ao.settings { strength, radius, resolution }
// ---------------------------------------------------------------------------
const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DEPTH = `uniform sampler2D tDepth; uniform float uNear, uFar; uniform vec2 uProj;
float vz(vec2 uv) { float d = texture2D(tDepth, uv).x; return uNear * uFar / (uFar - d * (uFar - uNear)); }
vec3 vp(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * uProj * z, z); }`;
export class AOPass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera; this.needsSwap = false;
    this.settings = { strength: 0.95, radius: 0.85, resolution: 0.5 };
    this.u = { tDepth: { value: null }, uNear: { value: 0.1 }, uFar: { value: 1000 }, uProj: { value: new THREE.Vector2() }, uRadius: { value: 0.8 }, uTexel: { value: new THREE.Vector2() }, tAO: { value: null }, uStrength: { value: 1 } };
    const mk = (fs, extra = {}) => new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false, ...extra });
    this.q1 = new FullScreenQuad(mk(`varying vec2 vUv; ${DEPTH} uniform float uRadius; uniform vec2 uTexel;
      void main() {
        float z = vz(vUv); if (z > 160.0) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; }
        vec3 P = vp(vUv, z);
        // normal pela profundidade: usa o vizinho mais parecido (não erra na borda dos objetos)
        vec2 tx = vec2(uTexel.x, 0.0), ty = vec2(0.0, uTexel.y);
        vec3 r = vp(vUv + tx, vz(vUv + tx)) - P, l = P - vp(vUv - tx, vz(vUv - tx));
        vec3 t = vp(vUv + ty, vz(vUv + ty)) - P, b = P - vp(vUv - ty, vz(vUv - ty));
        vec3 N = normalize(cross(abs(t.z) < abs(b.z) ? t : b, abs(r.z) < abs(l.z) ? r : l));
        float R = uRadius * (1.0 + z * 0.012), sr = clamp(R / (z * uProj.y * 2.0), 0.004, 0.16);
        vec2 c4 = mod(floor(gl_FragCoord.xy), 4.0); // 16 giros num quadrado de 4x4, o mesmo do borrão: some por inteiro (antes sobravam listras)
        float an = mod(c4.x * 5.0 + c4.y * 4.0, 16.0) / 16.0 * 6.2831853;
        float occ = 0.0;
        for (int i = 0; i < 10; i++) {
          float f = (float(i) + 0.5) / 10.0, a = an + float(i) * 2.39996;
          vec2 uv = vUv + vec2(cos(a) * uProj.y / uProj.x, sin(a)) * sr * f;
          vec3 d = vp(uv, vz(uv)) - P; float dl = length(d);
          occ += max(0.0, dot(N, d) / (dl + 1e-4) - 0.12) * (1.0 - smoothstep(R * 0.6, R * 1.6, dl));
        }
        gl_FragColor = vec4(clamp(1.0 - occ * 0.24, 0.0, 1.0), z, 0.0, 1.0);
      }`));
    this.q2 = new FullScreenQuad(mk(`varying vec2 vUv; ${DEPTH} uniform sampler2D tAO; uniform vec2 uTexel; uniform float uStrength;
      void main() {
        float z = vz(vUv); if (z > 150.0) { gl_FragColor = vec4(1.0); return; }
        float s = 0.0, w = 0.0; vec2 inc = clamp(vec2(dFdx(z), dFdy(z)) * 2.0, -0.04 * z, 0.04 * z); float folga = (abs(inc.x) + abs(inc.y)) * 0.6; // inclinação da superfície: parede de raspão também borra por inteiro
        for (int j = -1; j <= 2; j++) for (int i = -1; i <= 2; i++) {
          vec4 a = texture2D(tAO, vUv + (vec2(float(i), float(j)) - 0.5) * uTexel);
          float k = 1.0 / (0.02 + max(0.0, abs(a.y - z - dot(vec2(float(i), float(j)) - 0.5, inc)) - folga) / z * 6.0); s += a.x * k; w += k;
        }
        float o = mix(1.0, s / w, uStrength * (1.0 - smoothstep(90.0, 150.0, z)));
        gl_FragColor = vec4(mix(vec3(o), vec3(1.0), vec3(0.0, 0.02, 0.05) * (1.0 - o)), 1.0);
      }`, { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }));
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  }
  render(renderer, writeBuffer, readBuffer) {
    if (!readBuffer.depthTexture || !(readBuffer.samples > 0)) return; // sem MSAA não dá para ler e desenhar no mesmo alvo
    const s = this.settings, cam = this.camera, w = Math.max(2, Math.round(readBuffer.width * s.resolution)), h = Math.max(2, Math.round(readBuffer.height * s.resolution));
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    const u = this.u, t = Math.tan((cam.fov * Math.PI) / 360);
    u.tDepth.value = readBuffer.depthTexture; u.uNear.value = cam.near; u.uFar.value = cam.far; u.uProj.value.set(t * cam.aspect, t);
    u.uRadius.value = s.radius; u.uTexel.value.set(1 / w, 1 / h); u.uStrength.value = s.strength; u.tAO.value = null;
    renderer.setRenderTarget(this.rt); this.q1.render(renderer);
    u.tAO.value = this.rt.texture;
    renderer.setRenderTarget(readBuffer);
    const ac = renderer.autoClear; renderer.autoClear = false; this.q2.render(renderer); renderer.autoClear = ac;
  }
}
