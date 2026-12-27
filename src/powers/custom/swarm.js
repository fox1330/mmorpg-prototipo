import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Enxame de luzes em órbita (camada "swarm"): centenas de pontos girando em volta do centro, com rastro,
// caindo em espiral. Tudo na placa de vídeo (a CPU só muda o tempo). Raio 1; a camada escala.
//   l: count (luzes), inner (raio de dentro 0..1), thick (espessura), spiral (queda), dot (tamanho em m),
//      tail (pontos do rastro), streak (comprimento do rastro x), swarmShape (disk | cloud | inflow), far (inflow: de onde vêm), shader.colorA/B/C, shader.speed (giro), shader.intensity, shader.opacity
// ---------------------------------------------------------------------------
const VS = /* glsl */ `
  attribute vec4 aOrb;   // fase, raio 0..1, altura -1..1, semente
  attribute float aTail; // 0 = cabeça, 1 = fim do rastro
  uniform float uTime, uInner, uThick, uSpiral, uDot, uPx, uLag, uHole, uMode, uFar;
  varying float vK; varying float vR; varying float vS;
  float gLife;
  // posição da luz no tempo tm (o rastro é a mesma luz um pouco antes: segue a espiral certinho)
  vec3 orbitAt(float tm) {
    float s = aOrb.w;
    float life = fract(aOrb.y - tm * uSpiral * (0.6 + 0.8 * s) * 0.25);     // 1 na borda → 0 no centro
    gLife = life;
    // sugadas (modo 2): nascem longe (uFar x o raio) e aceleram chegando no centro
    float r = uMode > 1.5 ? uInner + (uFar - uInner) * pow(life, 1.6) : uInner + (1.0 - uInner) * life;
    float w = 1.6 / pow(max(0.15, r), 1.5) * (0.8 + 0.4 * s);                // mais perto = mais rápido
    float a = aOrb.x + tm * w;
    float yaw = s * 40.0;
    vec2 ax = vec2(cos(yaw), sin(yaw));
    if (uMode < 0.5) {
      // disco: órbitas quase no mesmo plano, cada uma um pouco inclinada
      float tilt = (s - 0.5) * 2.0 * uThick * 1.6;
      vec3 p = vec3(cos(a) * r, aOrb.z * uThick * r * 0.4, sin(a) * r);
      float along = dot(p.xz, ax);
      p.y = p.y * cos(tilt) + along * sin(tilt);
      return p;
    }
    // nuvem / sugadas: plano da órbita sorteado em todas as direções (Espessura 1 = bola inteira)
    float tilt = asin(clamp(aOrb.z, -1.0, 1.0)) * 2.0 * uThick;
    vec3 p = vec3(cos(a) * r, 0.0, sin(a) * r);
    vec3 axv = vec3(ax.x, 0.0, ax.y);
    float along = dot(p, axv);
    return p - axv * along + axv * along * cos(tilt) + vec3(0.0, along * sin(tilt), 0.0);
  }
  void main() {
    float s = aOrb.w;
    vec3 p = orbitAt(uTime - aTail * uLag);
    float life = gLife;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uDot * (1.0 - 0.75 * aTail) * (0.6 + 0.8 * s) * uPx / max(0.1, -mv.z), 1.0, 64.0);
    vK = (1.0 - aTail) * smoothstep(0.0, 0.12, life) * smoothstep(1.0, 0.85, life);
    if (uMode > 1.5) vK *= 0.35 + 0.65 * (1.0 - life);                       // sugadas: acendem chegando perto
    vK *= smoothstep(1.0, 4.0, -mv.z);                                        // colada na câmera: some (não vira um borrão)
    if (uHole > 0.0 && length(p) < uHole * 1.03) vK = 0.0;                    // encostou no buraco negro: some
    vec3 c = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;                // atrás do centro escuro: some
    vec2 off = mv.xy / mv.z * c.z - c.xy;
    if (mv.z < c.z && length(off) < uHole * length(modelMatrix[0].xyz)) vK = 0.0;
    vR = uMode > 1.5 ? min(1.0, life * 1.6) : life; vS = s;
  }`;
const FS = /* glsl */ `
  uniform vec3 uA, uB, uC; uniform float uIntensity, uAlpha;
  varying float vK; varying float vR; varying float vS;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float g = pow(max(0.0, 1.0 - d), 2.0);
    vec3 c = mix(uA, mix(uB, uC, smoothstep(0.35, 0.65, vS)), smoothstep(0.0, 0.5, vR));
    gl_FragColor = vec4(c * uIntensity * g * vK * vK * uAlpha, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
let prog = null; // um material só (os valores vão antes de desenhar)
const material = () => (prog ||= new THREE.ShaderMaterial({
  vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: Object.fromEntries(['uTime', 'uInner', 'uThick', 'uSpiral', 'uDot', 'uPx', 'uLag', 'uHole', 'uMode', 'uFar', 'uIntensity', 'uAlpha'].map((k) => [k, { value: 0 }]).concat(['uA', 'uB', 'uC'].map((k) => [k, { value: new THREE.Color() }]))),
}));
const _v = new THREE.Vector2();
const MODES = { disk: 0, cloud: 1, inflow: 2 };

export function swarmMesh(l) {
  const T = Math.max(1, l.tail), n = l.count * T, orb = new Float32Array(n * 4), tail = new Float32Array(n);
  for (let i = 0; i < l.count; i++) {
    const v = [Math.random() * Math.PI * 2, Math.random(), Math.random() * 2 - 1, Math.random()];
    for (let j = 0; j < T; j++) { orb.set(v, (i * T + j) * 4); tail[i * T + j] = j / T; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aOrb', new THREE.BufferAttribute(orb, 4)); g.setAttribute('aTail', new THREE.BufferAttribute(tail, 1));
  const m = new THREE.Points(g, material());
  m.frustumCulled = false; m.renderOrder = 7;
  const t0 = performance.now() - Math.random() * 1e5;
  Object.assign(m.userData, { fade: 1, grow: 1, free: () => g.dispose() });
  m.onBeforeRender = (r, sc, cam) => {
    const u = m.material.uniforms, s = l.shader;
    u.uTime.value = ((performance.now() - t0) / 1000) * s.speed;
    u.uInner.value = l.inner; u.uThick.value = l.thick; u.uSpiral.value = l.spiral; u.uDot.value = l.dot; u.uHole.value = l.hole; u.uLag.value = 0.012 * T * (s.speed || 1) * (l.streak ?? 1);
    u.uMode.value = MODES[l.swarmShape] ?? 0; u.uFar.value = l.far ?? 3;
    u.uPx.value = r.getDrawingBufferSize(_v).y * 0.5 * cam.projectionMatrix.elements[5];
    u.uIntensity.value = s.intensity; u.uAlpha.value = s.opacity * m.userData.fade;
    u.uA.value.set(s.colorA); u.uB.value.set(s.colorB); u.uC.value.set(s.colorC);
    m.material.uniformsNeedUpdate = true;
  };
  return m;
}
