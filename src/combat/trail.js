import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Rastro de lâmina reutilizável: uma fita entre a base e a ponta da arma que some com o tempo.
//   const t = createTrail(scene, { color, life, max });
//   t.push(baseWorld, tipWorld)  (todo quadro enquanto o golpe corta)
//   t.update(dt)                 (todo quadro)
// ---------------------------------------------------------------------------
export function createTrail(scene, { color = new THREE.Color(1.6, 1.7, 2.0), life = 0.16, max = 32, opacity = 0.75, soft = 0 } = {}) {
  const pos = new Float32Array(max * 2 * 3);
  const age = new Float32Array(max * 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAge', new THREE.BufferAttribute(age, 1).setUsage(THREE.DynamicDrawUsage));
  const idx = [];
  for (let i = 0; i < max - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: color.clone() }, uOpacity: { value: opacity }, uSoft: { value: soft } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `attribute float aAge; varying float vA; varying float vEdge;
      void main() { vA = aAge; vEdge = float(gl_VertexID % 2); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity, uSoft; varying float vA; varying float vEdge;
      float h1(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + 1.0), f.x), f.y); }
      void main() {
        float a = clamp(1.0 - vA, 0.0, 1.0);
        float e = clamp(vEdge, 0.0, 1.0);
        // uSoft: rastro de fogo riscado no sentido do corte, só forte na ponta, sem borda reta
        float k = pow(e, 2.5) * smoothstep(1.0, 0.94, e) * (0.25 + 1.5 * n2(vec2(e * 22.0, vA * 2.2)) * n2(vec2(e * 9.0 + 7.0, vA * 3.0 + 3.0)));
        a *= a * mix(0.35 + 0.65 * e, k * 1.6, uSoft);      // mais forte na ponta da lâmina
        gl_FragColor = vec4(uColor * a * uOpacity, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  scene.add(mesh);
  const samples = []; // { b: Vector3, t: Vector3, age }
  return {
    settings: { life, opacity },
    get mesh() { return mesh; },
    setColor(c) { mat.uniforms.uColor.value.copy(c); },
    push(base, tip, age = 0) { // age: idade de uma amostra intermediária (movimento muito rápido)
      const s = samples.length >= max ? samples.shift() : { b: new THREE.Vector3(), t: new THREE.Vector3(), age: 0 };
      s.b.copy(base); s.t.copy(tip); s.age = age;
      samples.push(s);
    },
    update(dt) {
      const L = Math.max(0.02, this.settings.life);
      for (const s of samples) s.age += dt;
      while (samples.length && samples[0].age > L) samples.shift();
      mat.uniforms.uOpacity.value = this.settings.opacity;
      const n = samples.length;
      mesh.visible = n >= 2;
      if (!mesh.visible) return;
      for (let i = 0; i < max; i++) {
        const s = samples[Math.min(i, n - 1)];
        pos[i * 6] = s.b.x; pos[i * 6 + 1] = s.b.y; pos[i * 6 + 2] = s.b.z;
        pos[i * 6 + 3] = s.t.x; pos[i * 6 + 4] = s.t.y; pos[i * 6 + 5] = s.t.z;
        const a = i < n ? s.age / L : 1;
        age[i * 2] = a; age[i * 2 + 1] = a;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aAge.needsUpdate = true;
      geo.setDrawRange(0, Math.max(0, (n - 1) * 6));
    },
    clear() { samples.length = 0; mesh.visible = false; },
  };
}
