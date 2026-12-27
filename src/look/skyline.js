import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE_PARS, NOISE_U, noiseTex } from './noise.js';

// ---------------------------------------------------------------------------
// Cenário distante (só visual, fora do alcance do jogador): a metrópole de vidro atrás da cidade, com a
// torre-agulha, e o castelo com o anel no horizonte dos campos. Duas malhas ao todo.
//   const sk = createSkyline()   scene.add(sk.group)   sk.update(day, fog, sunDir)
// ---------------------------------------------------------------------------
export function createSkyline() {
  noiseTex();
  let seed = 4711; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const U = { tNoise: NOISE_U, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uHaze: { value: new THREE.Color() }, uZen: { value: new THREE.Color() }, uNight: { value: 0 }, uAmt: { value: 0.6 } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: `attribute vec3 aCol; varying vec3 vW, vN, vC; varying float vD;
    void main() { vC = aCol; vN = normal; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 m = viewMatrix * w; vD = -m.z; gl_Position = projectionMatrix * m; }`,
  fragmentShader: `varying vec3 vW, vN, vC; varying float vD; uniform vec3 uSun, uSunC, uAmb, uHaze, uZen; uniform float uNight, uAmt; ${NOISE_PARS}
    void main() {
      vec3 n = normalize(vN), c = vC, V = normalize(cameraPosition - vW), g = vec3(0.0); float glass = step(vC.r, vC.b * 0.86);
      if (glass > 0.5 && abs(n.y) < 0.5) {
        vec2 t = normalize(vec2(-n.z, n.x)); vec2 q = vec2(dot(vW.xz, t), vW.y) / vec2(5.0, 7.0), f = fract(q), aa = fwidth(q); float id = h21(floor(q));
        float k = 1.0 - clamp(max(aa.x, aa.y) * 0.9, 0.0, 1.0), fr = max(1.0 - smoothstep(0.08, 0.2, f.x), 1.0 - smoothstep(0.14, 0.3, f.y));
        vec3 R = reflect(-V, n); vec3 sky = mix(uHaze, uZen, clamp(R.y * 1.3 + 0.2 + (id - 0.5) * 0.1, 0.0, 1.0));
        c = mix(c * 0.35, sky, 0.62) * mix(1.0, 1.0 - fr * 0.5, k); g = vec3(1.0, 0.75, 0.45) * step(0.62, id) * (1.0 - fr) * k * uNight * 0.7; g += uSunC * pow(max(dot(R, uSun), 0.0), 40.0) * 0.5;
      } else { c *= 0.7 + nz(vec2(vW.x + vW.z, vW.y), 60.0).r * 0.5; c *= uAmb + uSunC * max(dot(n, uSun), 0.0) * 0.55; if (vC.g > 0.9) g = vC * (0.35 + uNight); }
      float a = clamp(1.0 - exp(-pow(vD / 1500.0, 1.15) * 1.5), 0.0, 0.9); a = mix(a, 0.94, (1.0 - smoothstep(-10.0, 110.0, vW.y)) * 0.75);
      gl_FragColor = vec4(mix(c + g, uHaze, a), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const geos = [];
  const put = (g, col, x, y, z, ry = 0) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); g.rotateY(ry); g.translate(x, y, z); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(col, i * 3); g.setAttribute('aCol', new THREE.BufferAttribute(a, 3)); geos.push(g); };
  const box = (w, h, d, col, x, z, y = 0, ry = 0) => put(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), col, x, y - 20, z, ry);
  const glass = () => { const k = 0.75 + rnd() * 0.4; return [0.22 * k, 0.33 * k, 0.46 * k]; };
  // ---- metrópole: camadas cada vez mais altas e longe
  for (let L = 0; L < 4; L++) for (let i = 0; i < 26; i++) {
    const z = 760 + L * 210 + rnd() * 130, x = -5 + (i - 12.5) * (44 + L * 13) + (rnd() - 0.5) * 30, mid = Math.exp(-((x + 5) ** 2) / (2 * 330 ** 2));
    if (L === 0 && Math.abs(x + 5) < 26) continue; // a avenida enxerga a torre-agulha
    const w = 26 + rnd() * 26, h = (60 + rnd() * 90 + L * 45) * (0.45 + mid), c = glass(), ry = (rnd() - 0.5) * 0.5, k = rnd();
    box(w, h, w * (0.7 + rnd() * 0.5), c, x, z, 0, ry);
    if (k > 0.35) box(w * 0.72, h * 0.28, w * 0.66, c, x, z, h, ry);
    if (k > 0.62) box(w * 0.42, h * 0.16, w * 0.4, c, x, z, h * 1.28, ry);
    if (k > 0.8) put(new THREE.ConeGeometry(w * 0.12, h * 0.4, 5), c, x, h * 1.6 - 20, z);
  }
  // ---- braços da metrópole para os lados (vista da varanda da torre), fora do alcance do jogador
  for (const s of [-1, 1]) for (let L = 0; L < 3; L++) for (let i = 0; i < 13; i++) {
    const x = s * (610 + L * 150 + rnd() * 90), z = 400 + i * (40 + L * 6) + (rnd() - 0.5) * 24, w = 26 + rnd() * 26, h = (46 + rnd() * 70 + L * 38) * (0.75 + i * 0.045), c = glass(), ry = (rnd() - 0.5) * 0.5, k = rnd();
    box(w, h, w * (0.7 + rnd() * 0.5), c, x, z, 0, ry); if (k > 0.35) box(w * 0.72, h * 0.28, w * 0.66, c, x, z, h, ry); if (k > 0.65) box(w * 0.42, h * 0.16, w * 0.4, c, x, z, h * 1.28, ry);
  }
  { // torre-agulha
    const c = [0.24, 0.36, 0.5], x = 34, z = 1050; const prof = [[34, 0], [30, 60], [27, 150], [20, 170], [19, 260], [13, 280], [12, 350], [6, 372], [5, 440], [1.4, 452], [0.4, 560]];
    const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 10); g.computeVertexNormals(); put(g, c, x, -20, z);
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4; box(9, 210 - k * 30, 9, c, x + Math.cos(a) * 30, z + Math.sin(a) * 30); }
  }
  // ---- castelo no horizonte dos campos (para o poente), com o anel em volta da agulha
  {
    const st = [0.5, 0.47, 0.5], x = -330, z = -930, T = (r, h, dx, dz, cone = 1.9) => { put(new THREE.CylinderGeometry(r * 0.86, r, h, 10).translate(0, h / 2, 0), st, x + dx, 0, z + dz); put(new THREE.ConeGeometry(r * 1.12, r * cone * 1.6, 10), [0.36, 0.34, 0.42], x + dx, h + r * cone * 0.8, z + dz); };
    put(new THREE.ConeGeometry(230, 190, 9), [0.34, 0.33, 0.36], x, 20, z);
    T(26, 300, 0, 0, 4.2); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283, R = 48 + (i % 3) * 16; T(10 + (i % 2) * 4, 130 + ((i * 53) % 90), Math.cos(a) * R, Math.sin(a) * R, 2.6); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.4; put(new THREE.BoxGeometry(62, 90, 12), st, x + Math.cos(a) * 58, 120, z + Math.sin(a) * 58, -a + Math.PI / 2); }
    const ring = new THREE.TorusGeometry(120, 3.4, 6, 64); ring.rotateX(Math.PI / 2 - 0.42); put(ring, [1, 0.95, 0.8], x, 292, z, 0.6);
  }
  const mesh = new THREE.Mesh(mergeGeometries(geos.map((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'aCol'].includes(k)) g.deleteAttribute(k); return g; })), mat);
  geos.forEach((g) => g.dispose()); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.name = 'horizonte';
  return { mesh, group: mesh, update(ds) { U.uSun.value.copy(ds.lightDir); U.uSunC.value.copy(ds.lightColor).multiplyScalar(ds.lightIntensity * 0.45); U.uHaze.value.copy(ds.horizon).multiplyScalar(1.12); U.uZen.value.copy(ds.zenith).multiplyScalar(1.3); U.uAmb.value.copy(ds.horizon).multiplyScalar(0.55); U.uNight.value = ds.night; } };
}
