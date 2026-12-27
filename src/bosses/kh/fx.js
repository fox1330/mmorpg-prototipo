import * as THREE from 'three';
import { RAMPS } from '../../powers/particles.js';
import { groundAt } from '../../terrain.js';
import { createTrail } from '../../combat/trail.js';

// ---------------------------------------------------------------------------
// Efeitos dos golpes do Kheigar (só navegador): aviso no chão que racha e explode, sopro de fogo, Sol Negro,
// rastro das garras e da lâmina, poeira das pisadas.
//   const F = createKhFx({ fx, scene, shake })
//   F.zone({ x, z, r, d, w })   aviso por d segundos, depois explode   ·   F.crackTrail(b, rig) · F.breath(b, rig, dt)
//   F.nova(corpo, d, r) · F.novaEnd(corpo, quebrou) · F.step(...) · F.update(dt) · F.warm() → função que desfaz
// Os desenhos do chão saem de uma reserva fixa: nada é criado no meio da luta.
// ---------------------------------------------------------------------------
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), TAU = Math.PI * 2;
// fogo do Kheigar: mais fundo que o dos poderes, para as chamas somadas não virarem um borrão branco
const BASE = [new THREE.Color(1.05, 0.33, 0.05), new THREE.Color(0.62, 0.115, 0.01), new THREE.Color(0.16, 0.016, 0.002)], FIRE = BASE.map((c) => c.clone());
const DUST = [new THREE.Color(0.5, 0.43, 0.33), new THREE.Color(0.38, 0.33, 0.27), new THREE.Color(0.24, 0.21, 0.18)];
const POOL = 34;

// uK 0..1 = aviso enchendo · depois uA 0..1 = chão rachado em brasa apagando
const decalMat = () => new THREE.ShaderMaterial({
  uniforms: { uK: { value: 0 }, uA: { value: -1 }, uT: { value: 0 }, uSeed: { value: 0 }, uBig: { value: 0 } },
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: false,
  vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform float uK, uA, uT, uSeed, uBig; varying vec2 vP;
    vec2 h2(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p + uSeed) * 43758.5453); }
    float crack(vec2 p){ // distância até a borda das placas (Voronoi)
      vec2 n = floor(p), f = fract(p), mr = vec2(0.0); float md = 8.0;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)), r = g + h2(n + g) - f; float d = dot(r, r); if (d < md) { md = d; mr = r; } }
      float e = 8.0;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)), r = g + h2(n + g) - f, q = r - mr; if (dot(q, q) > 1e-4) e = min(e, dot(0.5 * (mr + r), normalize(q))); }
      return e;
    }
    void main(){
      float r = length(vP); if (r > 1.0) discard;
      float c = crack(vP * mix(2.6, 6.0, uBig) + uSeed), line = 1.0 - smoothstep(0.0, 0.055, c), fade = 1.0 - smoothstep(0.55, 1.0, r);
      if (uA < 0.0) { // aviso: as rachaduras acendem do meio para fora
        float edge = smoothstep(0.9, 0.97, r) * (1.0 - smoothstep(0.97, 1.0, r)), in1 = 1.0 - smoothstep(uK - 0.08, uK, r);
        float pulse = 0.8 + 0.2 * sin(uT * 22.0);
        float a = edge * (0.45 + 0.4 * uK) + in1 * (0.14 + 0.75 * line) + 0.05;
        gl_FragColor = vec4(mix(vec3(1.5, 0.28, 0.04), vec3(3.2, 1.5, 0.4), line * uK) * pulse, a);
      } else { // depois: queimado, brasas nas rachaduras
        float hot = (1.0 - uA) * (1.0 - uA);
        gl_FragColor = vec4(vec3(3.4, 0.9, 0.12) * line * hot, max(line * hot, 0.55 * fade * (1.0 - uA)) * fade);
      }
    }`,
});

// borda do aviso em pé (uma cerca baixa de brasa): aparece por cima da grama
const wallMat = () => new THREE.ShaderMaterial({
  uniforms: { uK: { value: 0 }, uT: { value: 0 }, uOn: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
  vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform float uK, uT, uOn; varying vec2 vU;
    void main(){
      float w = 0.55 + 0.45 * sin(vU.x * 75.0 + uT * 9.0) * sin(vU.x * 31.0 - uT * 5.0), h = 1.0 - vU.y / (0.35 + 0.65 * w * (0.4 + 0.6 * uK));
      if (h <= 0.0 || uOn < 0.5) discard;
      gl_FragColor = vec4(mix(vec3(0.9, 0.14, 0.02), vec3(1.5, 0.55, 0.12), h * uK) * h * (0.35 + 0.65 * uK), 1.0);
    }`,
});
// parede de fogo do Sol Negro: línguas de chama que correm até a borda (cheia de cor mesmo de dia)
const fireWallMat = () => new THREE.ShaderMaterial({
  uniforms: { uT: { value: 0 }, uA: { value: 0 }, uN: { value: 44 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
  vertexShader: 'uniform float uN; varying vec2 vU; varying float vD, vF; void main(){ vU = uv; vec3 p = position; p.xz *= uN < 20.0 ? 1.0 - 0.5 * uv.y : 1.0 + 0.1 * uv.y * uv.y; vec4 q = modelViewMatrix * vec4(p, 1.0); vD = length(q.xyz); vF = uN < 20.0 ? abs(dot(normalize(normalMatrix * normal), normalize(q.xyz))) : 1.0; gl_Position = projectionMatrix * q; }',
  fragmentShader: /* glsl */ `
    uniform float uT, uA, uN; varying vec2 vU; varying float vD, vF;
    float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n2(vec2 p, float w){ vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); float a = mod(i.x, w), b = mod(i.x + 1.0, w); return mix(mix(h1(vec2(a, i.y)), h1(vec2(b, i.y)), f.x), mix(h1(vec2(a, i.y + 1.0)), h1(vec2(b, i.y + 1.0)), f.x), f.y); }
    void main(){
      float y = vU.y, n = n2(vec2(vU.x * uN, y * 2.2 - uT * 4.2), uN) * 0.6 + n2(vec2(vU.x * uN * 2.5, y * 5.0 - uT * 7.5), uN * 2.5) * 0.4;
      float f = n * 1.25 + 0.42 - y * 1.35 - (1.0 - uA) * 0.75; f -= (1.0 - smoothstep(0.1, 0.75, vF)) * 0.9; f *= mix(1.0, smoothstep(0.0, 0.1, y), step(uN, 20.0)); if (f <= 0.02) discard; // visto de lado some aos poucos: não mostra o cilindro
      vec3 c = mix(vec3(0.42, 0.03, 0.0), vec3(1.35, 0.3, 0.02), smoothstep(0.0, 0.35, f)); c = mix(c, vec3(1.75, 0.8, 0.16), smoothstep(0.5, 1.15, f));
      gl_FragColor = vec4(c, smoothstep(0.02, 0.2, f) * 0.96 * smoothstep(2.0, 8.0, vD)); // passando pela câmera, some
    }`,
});
export function createKhFx({ fx, scene, shake = null, settings = null }) {
  const geo = new THREE.PlaneGeometry(2, 2, 6, 6).rotateX(-Math.PI / 2), wallGeo = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, 0.5, 0), pool = [], live = [], dead = new Map();
  const q = () => fx.settings.quality ?? 1;
  const flameGeo = new THREE.CylinderGeometry(0.55, 0.8, 1, 24, 4, true).translate(0, 0.5, 0); // labareda da fenda
  function newDecal() {
    const m = new THREE.Mesh(geo.clone(), decalMat()), w = new THREE.Mesh(wallGeo.clone(), wallMat()); m.renderOrder = 4; w.renderOrder = 5; m.visible = false; m.add(w); m.userData.wall = w;
    const f = m.userData.flame = new THREE.Mesh(flameGeo, fireWallMat()); f.material.uniforms.uN.value = 8; f.visible = false; f.renderOrder = 6; m.add(f); scene?.add(m); return m;
  }
  function decal() {
    let m = pool.pop();
    if (!m) { if (live.length >= POOL) return null; m = newDecal(); }
    return m;
  }
  // fy: altura do piso em que acontece (telhado, laje). Perto do terreno: acompanha o relevo
  const floorY = (x, z, y0, fy) => { const g = groundAt(x, z, y0); return fy != null && fy > g + 1.2 ? fy : g; };
  function lay(m, x, z, r, y0, fy) { // assenta no terreno
    const roof = fy != null && fy > groundAt(x, z, y0) + 1.2, groundAt0 = roof ? () => fy : groundAt;
    const p = m.geometry.attributes.position; m.position.set(x, 0, z); m.scale.set(r, 1, r);
    for (let i = 0; i < p.count; i++) p.setY(i, groundAt0(x + p.getX(i) * r, z + p.getZ(i) * r, y0) + 0.06);
    p.needsUpdate = true; m.geometry.computeBoundingSphere();
    const g = m.userData.wall.geometry, w = g.attributes.position, h = Math.min(0.95, 0.35 + r * 0.16);
    for (let i = 0; i < w.count; i++) w.setY(i, groundAt0(x + w.getX(i) * r * 0.93, z + w.getZ(i) * r * 0.93, y0) + (g.attributes.uv.getY(i) > 0.5 ? h : 0));
    m.userData.wall.scale.set(0.93, 1, 0.93); w.needsUpdate = true; g.computeBoundingSphere();
  }
  const flame = (p, v, size, life, ramp = FIRE, turb = 1) => fx.fire.emit({ pos: p, vel: v, life, size: [size, size * 0.25], ramp, drag: 0.9, buoyancy: 3, turbulence: turb });
  const ember = (p, v, k = 1) => fx.embers.emit({ pos: p, vel: v, life: rnd(0.5, 1.2), size: [0.12 * k, 0.03], ramp: RAMPS.ember, drag: 0.8, buoyancy: 1.5 });
  const puff = (p, v, size, life, alpha = 0.4) => fx.smoke.emit({ pos: p, vel: v, life, size: [size, size * 3], ramp: DUST, alpha, drag: 2.4, buoyancy: 0.3, turbulence: 1.2 });

  let lightT = 0;
  const fw = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 96, 6, true).translate(0, 0.5, 0), fireWallMat()); fw.visible = false; fw.renderOrder = 6; fw.frustumCulled = false; scene?.add(fw);
  const rings = []; // parede de fogo que corre até a borda do Sol Negro
  function fireWall(dt) {
    for (let i = rings.length; i--;) {
      const w = rings[i]; w.t += dt; const u = Math.min(1, w.t / 0.75), R = w.r * (1 - (1 - u) * (1 - u)), up = 1 - u * 0.35;
      for (w.n += dt * (w.t < 0.8 ? 160 + 260 * u : 0) * q(); w.n > 1; w.n--) { const a = rnd(0, TAU), c = Math.cos(a), s = Math.sin(a), x = w.x + c * R, zz = w.z + s * R; flame(V(x, groundAt(x, zz, w.y + 3) + rnd(0, 0.8), zz), V(c * rnd(3, 9), rnd(7, 17) * up, s * rnd(3, 9)), rnd(1.5, 2.8), rnd(0.35, 0.7)); if (Math.random() < 0.3) ember(V(x, w.y + 1, zz), V(c * rnd(4, 14), rnd(6, 16), s * rnd(4, 14)), 1.4); }
      { const k = Math.min(1, w.t / 1.1), a = Math.min(1, w.t / 0.08) * (1 - THREE.MathUtils.smoothstep(k, 0.55, 1)); fw.visible = true; fw.position.set(w.x, w.y - 1.2, w.z); fw.scale.set(Math.max(0.5, R), 9.5 - 2.5 * u, Math.max(0.5, R)); fw.material.uniforms.uA.value = a; fw.material.uniforms.uT.value = w.t; }
      if (w.t > 1.1) { rings.splice(i, 1); fw.visible = false; }
    }
  }
  function burst(z) {
    const g = floorY(z.x, z.z, (z.y0 ?? 0) + 3, z.fy), Q = q(), big = z.w === 'nova', n = Math.round((big ? 240 : z.w === 'crack' ? 17 : 20) * Q), H = z.w === 'crack' ? 15 : 15;
    for (let i = 0; i < n; i++) {
      const a = rnd(0, TAU), r = big ? z.r * Math.sqrt(Math.random()) : rnd(0, z.r * 0.5), c = Math.cos(a), s = Math.sin(a);
      if (big) flame(V(z.x + c * r * 0.4, g + rnd(0.2, 2), z.z + s * r * 0.4), V(c * rnd(12, 26), rnd(2, 16), s * rnd(12, 26)), rnd(1.6, 3), rnd(0.5, 1));
      else flame(V(z.x + c * r, g + rnd(0, 0.5), z.z + s * r), V(c * rnd(0, 3), rnd(H * 0.35, H), s * rnd(0, 3)), rnd(0.7, 1.3) * (z.w === 'crack' ? 1.25 : Math.min(1.3, z.r / 2)), rnd(0.3, 0.65));
    }
    for (let i = 0; i < n * 0.8; i++) { const a = rnd(0, TAU); ember(V(z.x, g + 0.4, z.z), V(Math.cos(a) * rnd(2, big ? 26 : 8), rnd(4, 14), Math.sin(a) * rnd(2, big ? 26 : 8)), 1.3); }
    for (let i = 0; i < n * 0.35; i++) { const a = rnd(0, TAU); puff(V(z.x + Math.cos(a) * z.r * 0.6, g + 0.2, z.z + Math.sin(a) * z.r * 0.6), V(Math.cos(a) * rnd(2, 6), rnd(1, 4), Math.sin(a) * rnd(2, 6)), rnd(0.5, 1), rnd(0.7, 1.5)); }
    const c = V(z.x, g + 1, z.z);
    if (big) { rings.push({ x: z.x, z: z.z, y: g, r: z.r, t: 0, n: 0 }); fx.flash(c, 3.5, new THREE.Color(3, 1, 0.2), 0.25); fx.shell?.(c, z.r * 0.55, 0.5, new THREE.Color(0.7, 0.16, 0.02), { reach: 0.4 }); fx.light(c, 0xff6a20, 1600, 50, 1.2); shake?.(3, c); }
    else { shake?.(z.w === 'crack' ? 0.5 : 0.85, c); if (lightT <= 0) { lightT = 0.12; fx.light(c, 0xff6a20, 420, 22, 0.45); } }
  }
  function zone(z) { const m = decal(); const o = { ...z, t: 0, m, boom: false }; if (m) { lay(m, z.x, z.z, z.r * 1.08, (z.y0 ?? 0) + 3, z.fy); const u = m.material.uniforms; u.uA.value = -1; u.uK.value = 0; u.uSeed.value = Math.random() * 40; u.uBig.value = z.w === 'nova' ? 1 : 0; m.visible = true; } live.push(o); return o; }

  // ---------- Sol Negro ----------
  const sun = new THREE.Group(); { // núcleo escuro com coroa de fogo
    const g = new THREE.IcosahedronGeometry(1, 4);
    sun.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x0a0302 })));
    // beirada em brasa: lê como esfera, não como um disco recortado
    const cu = { uT: { value: 0 } }, NOISE = 'float h3(vec3 p){ return fract(sin(dot(p, vec3(17.1, 113.5, 71.7))) * 43758.5); } float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + 1.0), f.x), f.y), f.z); }';
    const VS = 'varying vec3 vN, vW, vO; void main(){ vN = normalize(normalMatrix * normal); vO = position; vec4 p = modelViewMatrix * vec4(position, 1.0); vW = normalize(-p.xyz); gl_Position = projectionMatrix * p; }';
    sun.children[0].material = new THREE.ShaderMaterial({ uniforms: cu, vertexShader: VS, toneMapped: false,
      fragmentShader: 'uniform float uT; varying vec3 vN, vW, vO;' + NOISE + 'void main(){ float f = 1.0 - clamp(dot(vN, vW), 0.0, 1.0); float n = n3(vO * 4.0 + vec3(0.0, -uT * 1.3, uT * 0.6)) * 0.65 + n3(vO * 9.0 + vec3(uT, -uT * 2.0, 0.0)) * 0.35; float v = smoothstep(0.62, 0.8, n); gl_FragColor = vec4(vec3(0.02, 0.004, 0.002) + vec3(2.4, 0.5, 0.05) * pow(f, 2.6) * (0.6 + 0.8 * n) + vec3(1.5, 0.22, 0.02) * v * 0.7, 1.0); }' });
    const layer = (k, pw, amp, sc) => { const o = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: cu, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, toneMapped: false, vertexShader: VS,
      fragmentShader: 'uniform float uT; varying vec3 vN, vW, vO;' + NOISE + 'void main(){ float f = clamp(-dot(vN, vW), 0.0, 1.0); float n = n3(vO * ' + sc.toFixed(1) + ' + vec3(uT * 0.7, -uT * 2.2, 0.0)); float a = pow(f, ' + pw.toFixed(1) + ') * smoothstep(0.15, 0.85, n + f * 0.55) * ' + amp.toFixed(2) + '; gl_FragColor = vec4(mix(vec3(1.6, 0.2, 0.01), vec3(2.6, 0.95, 0.16), a) * a, a); }' })); o.scale.setScalar(k); sun.add(o); };
    layer(1.25, 1.1, 1.2, 5); layer(1.85, 2.4, 0.9, 3);
    const cor = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 } }, visible: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, toneMapped: false,
      vertexShader: 'varying vec3 vN, vW; void main(){ vN = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.0); vW = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform float uT; varying vec3 vN, vW; void main(){ float f = clamp(-dot(vN, vW), 0.0, 1.0); float a = pow(f, 2.2) * (0.85 + 0.15 * sin(uT * 30.0)); gl_FragColor = vec4(vec3(5.0, 1.5, 0.22) * a, a); }' })); cor.scale.setScalar(1.75); sun.add(cor); sun.userData.cor = cor;
    sun.visible = false; scene?.add(sun);
  }
  let nv = null;
  // o dia escurece enquanto o Sol Negro cresce
  const shadeEl = typeof document === 'undefined' || !scene ? null : document.createElement('div');
  if (shadeEl) { shadeEl.className = 'cs-keep'; shadeEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:3;opacity:0;transition:opacity .9s;mix-blend-mode:multiply;background:radial-gradient(circle at 50% 42%, #c98a6a 0%, #5a2b22 55%, #2a1014 100%)'; document.body.appendChild(shadeEl); }
  // crava a lâmina no chão ao lado dele enquanto carrega (as duas mãos seguram o sol)
  let planted = null;
  function plant(ch) {
    const h = ch.model.weaponHolder; if (!h?.armed || h.stowed) return;
    const src = h.mesh(), o = src.clone(true), f = ch.object.rotation.y, s = ch.model.root.scale.x, x = ch.position.x + Math.cos(f) * 0.75 * s + Math.sin(f) * 0.35 * s, z = ch.position.z - Math.sin(f) * 0.75 * s + Math.cos(f) * 0.35 * s;
    o.scale.setScalar(s); o.rotation.set(Math.PI / 2 - 0.14, 0.12, 0); o.position.set(x, 0, z); scene.add(o); h.stow(true); src.visible = false;
    planted = { o, h, src, t: 0, y: groundAt(x, z, ch.position.y + 2) + 0.95 * s, s, x, z };
  }
  function unplant() { if (!planted) return; planted.o.removeFromParent(); planted.src.visible = true; if (planted.h.stowed) planted.h.stow(false); planted = null; }
  function nova(ch, d, r) { const p = ch.position; unplant(); plant(ch); if (shadeEl) shadeEl.style.opacity = 0.5; nv = { ch, d, r, t: 0, z: zone({ x: p.x, z: p.z, r, d: d + 0.05, w: 'nova', y0: p.y, fy: p.y }) }; }
  function novaEnd(broke) { if (!nv) return; if (broke) { const o = nv.z; o.t = 1e9; o.boom = true; if (o.m) { o.m.visible = false; pool.push(o.m); o.m = null; } fx.flash(sun.position.clone(), 5, new THREE.Color(5, 4, 3), 0.3); for (let i = 0; i < 90 * q(); i++) ember(sun.position.clone(), V(rnd(-9, 9), rnd(-2, 9), rnd(-9, 9)), 1.4); } nv = null; sun.visible = false; unplant(); if (shadeEl) shadeEl.style.opacity = 0; }

  // ---------- rastros ----------
  const tipL = V(), dirS = V(), hS = V(), A = V(), B = V(), C = V(), D = V(), O = new THREE.Quaternion();
  function body(ch, rig) { // rastros de um corpo: 3 riscos por mão + lâmina
    const mk = (life, color, op, max = 26, soft = 0) => createTrail(scene, { life, color, max, opacity: op, soft });
    const t = { L: [0, 1, 2].map(() => mk(0.2, new THREE.Color(4.2, 1.3, 0.2), 0.8)), R: [0, 1, 2].map(() => mk(0.2, new THREE.Color(4.2, 1.3, 0.2), 0.8)), blade: mk(0.14, new THREE.Color(4.4, 1.35, 0.2), 0.8, 110, 1), h0: V(), d0: V(), cut: false, last: { L: V(), R: V() }, breathT: 0, on: false };
    dead.set(ch, t); return t;
  }
  function trails(ch, rig, dt, cutting) {
    const t = dead.get(ch) || body(ch, rig), m = ch.model, s = m.root.scale.x, sword = m.weaponHolder?.armed && !m.weaponHolder.stowed;
    for (const side of ['L', 'R']) {
      const el = m['elbow' + side]; el.getWorldQuaternion(O); A.set(0, side === 'R' && sword ? -0.36 : -0.38, 0.02); el.localToWorld(A);
      const sp = dt > 0 ? A.distanceTo(t.last[side]) / dt : 0; t.last[side].copy(A);
      const go = cutting && sp > 7 * s && sp < 220;
      if (go && !(side === 'R' && sword)) { D.set(0, -1, 0).applyQuaternion(O); C.set(0, 0, 1).applyQuaternion(O); t[side].forEach((tr, i) => { B.copy(A).addScaledVector(C, (i - 1) * 0.075 * s); tr.push(B.clone().addScaledVector(D, -0.02), B.addScaledVector(D, 0.09 * s)); }); }
      if (go && Math.random() < 0.7 * q()) ember(A.clone(), V(rnd(-1, 1), rnd(0, 2), rnd(-1, 1)), 1.2);
      if (side === 'R' && sword) { const b = m.weaponHolder.edgeWorld('base', B), e = m.weaponHolder.edgeWorld('tip', C); if (rig?.blade?.drag && Math.hypot(ch.velocity?.x || 0, ch.velocity?.z || 0) + (cutting ? 9 : 0) > 3 && Math.random() < dt * 60 * q()) ember(e.clone(), V(rnd(-3, 3), rnd(2, 6), rnd(-3, 3)), 1.1);
        // fita fina (só o terço da ponta), com amostras no meio do quadro: o corte vira um arco de verdade
        D.subVectors(e, b); const len = D.length() || 1; D.multiplyScalar(1 / len);
        const tipSp = dt > 0 ? tipL.copy(t.h0).addScaledVector(t.d0, len).distanceTo(e) / dt : 0, on = cutting && tipSp > 9 * s && tipSp < 400;
        if (on && t.cut) { const an = Math.acos(Math.max(-1, Math.min(1, D.dot(t.d0)))), n = Math.max(1, Math.min(8, Math.ceil(an / 0.09)));
          for (let i = 1; i <= n; i++) { const k = i / n, sn = Math.sin(an) || 0; if (sn > 0.02) dirS.copy(t.d0).multiplyScalar(Math.sin((1 - k) * an) / sn).addScaledVector(D, Math.sin(k * an) / sn); else dirS.lerpVectors(t.d0, D, k); hS.lerpVectors(t.h0, b, k); t.blade.push(tipL.copy(hS).addScaledVector(dirS, len * 0.58).clone(), hS.addScaledVector(dirS, len * 1.03), (1 - k) * dt); } }
        t.cut = on; t.h0.copy(b); t.d0.copy(D);
        if (on) { for (let i = 0; i < 3; i++) if (Math.random() < q()) flame(b.clone().lerp(e, Math.random()), V(rnd(-1, 1), rnd(0.5, 2.5), rnd(-1, 1)), rnd(0.35, 0.6) * s * 0.6, rnd(0.2, 0.4)); } else if (Math.random() < dt * 26 * q()) flame(b.lerp(e, Math.random()), V(0, 1.4, 0), 0.26 * s, 0.35); }
    }
  }
  function drop(ch) { const t = dead.get(ch); if (!t) return; for (const x of [...t.L, ...t.R, t.blade]) { x.mesh.removeFromParent(); x.mesh.geometry.dispose(); x.mesh.material.dispose(); } dead.delete(ch); }

  // ---------- sopro ----------
  function breath(ch, rig, dt) {
    const J = rig?.joints; if (!J?.jaw) return; J.jaw.getWorldPosition(A); const s = ch.model.root.scale.x, f = ch.object.rotation.y; { const down = -Math.min(0.75, (A.y - ch.position.y) / 7); B.set(Math.sin(f), down, Math.cos(f)).normalize(); } A.addScaledVector(B, 0.16 * s);
    const n = 150 * dt * q(), N = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
    for (let i = 0; i < N; i++) { const v = B.clone().multiplyScalar(rnd(15, 21)).add(V(rnd(-3.4, 3.4), rnd(-1.6, 2.4), rnd(-3.4, 3.4))); fx.fire.emit({ pos: A.clone().addScaledVector(B, rnd(0, 0.4)), vel: v, life: rnd(0.4, 0.68), size: [0.24 * s, 1.15 * s], ramp: FIRE, drag: 0.7, buoyancy: 2.2, turbulence: 1.6 }); }
    if (Math.random() < dt * 60 * q()) ember(A.clone(), B.clone().multiplyScalar(rnd(9, 17)).add(V(rnd(-3, 3), rnd(-1, 3), rnd(-3, 3))), 1.4);
    // onde o jato bate no chão, as labaredas correm para fora
    { const L = Math.max(2, (A.y - ch.position.y) / Math.max(0.12, -B.y)); C.copy(A).addScaledVector(B, L); for (let i = 0, k = 46 * dt * q(); i < k; i++) if (i + 1 <= k || Math.random() < k % 1) { const x = C.x + rnd(-1.4, 1.4), z = C.z + rnd(-1.4, 1.4); flame(V(x, groundAt(x, z, ch.position.y + 2) + 0.15, z), V(B.x * rnd(3, 9) + rnd(-3, 3), rnd(1, 4), B.z * rnd(3, 9) + rnd(-3, 3)), rnd(0.7, 1.4), rnd(0.35, 0.7)); } }
    if (Math.random() < dt * 14) puff(A.clone().addScaledVector(B, rnd(4, 8)), B.clone().multiplyScalar(4).setY(2), 0.7, 1.2, 0.22);
  }

  // onda de ar no chão: a poeira corre para fora (rugido, pousos)
  function gust(x, y, z, r, n = 40) {
    for (let i = 0, N = Math.round(n * q()); i < N; i++) { const a = rnd(0, TAU), c = Math.cos(a), s = Math.sin(a), v = r * rnd(1.4, 2.4); puff(V(x + c * 2.6, y + 0.12, z + s * 2.6), V(c * v, rnd(0.1, 0.8), s * v), rnd(0.3, 0.6), rnd(0.36, 0.72), 0.14); }
  }

  // ---------- pisadas ----------
  function step(x, y, z, k, kind) {
    const n = Math.round((kind === 'hand' ? 5 : 4) * (0.3 + k * 1.4) * q());
    for (let i = 0; i < n; i++) { const a = rnd(0, TAU); puff(V(x + Math.cos(a) * 0.2, y + 0.08, z + Math.sin(a) * 0.2), V(Math.cos(a) * rnd(0.6, 2.4), rnd(0.3, 1.4), Math.sin(a) * rnd(0.6, 2.4)), rnd(0.2, 0.4) * (0.6 + k), rnd(0.4, 0.8), 0.3); }
    if (k > 0.55) shake?.(0.1 * k, C.set(x, y, z));
  }

  function update(dt) {
    fireWall(dt); lightT -= dt; const glow = settings?.glow ?? 1; FIRE.forEach((c, i) => c.copy(BASE[i]).multiplyScalar(glow));
    for (let i = live.length; i--;) {
      const o = live[i]; o.t += dt; const u = o.m?.material.uniforms, after = o.w === 'nova' ? 3.2 : 1.9;
      if (!o.boom && o.t >= o.d) { o.boom = true; burst(o); if (o.w === 'nova') { nv = null; sun.visible = false; unplant(); if (shadeEl) shadeEl.style.opacity = 0; } }
      if (u) { const wu = o.m.userData.wall.material.uniforms; wu.uOn.value = o.boom ? 0 : 1; wu.uK.value = Math.min(1, o.t / o.d); wu.uT.value += dt; u.uT.value += dt; { const f = o.m.userData.flame, t = o.t - o.d, on = o.boom && o.w !== 'nova' && t < 0.7; f.visible = on; if (on) { const k = t / 0.7; f.scale.y = (o.w === 'crack' ? 4.8 : 6) * (0.7 + 0.6 * Math.abs(Math.sin(o.x * 7.3 + o.z * 3.1))) * Math.min(1, t / 0.09); f.position.y = groundAt(o.x, o.z, (o.y0 ?? 0) + 3) - 0.3; f.material.uniforms.uT.value = o.t + o.x; f.material.uniforms.uA.value = 1 - k * k; } }
        if (o.boom) u.uA.value = Math.min(1, (o.t - o.d) / after); else u.uK.value = o.t / o.d; }
      if (!o.boom && o.w !== 'nova' && Math.random() < dt * 16 * q()) { const a = rnd(0, TAU), r = rnd(0, o.r); ember(V(o.x + Math.cos(a) * r, groundAt(o.x, o.z, (o.y0 ?? 0) + 3) + 0.1, o.z + Math.sin(a) * r), V(0, rnd(2, 5), 0)); }
      if (o.t > o.d + after || (!o.m && o.boom)) { if (o.m) { o.m.visible = false; pool.push(o.m); } live.splice(i, 1); }
    }
    for (const t of dead.values()) { for (const x of t.L) x.update(dt); for (const x of t.R) x.update(dt); t.blade.update(dt); }
    if (planted) { // cai de pé e crava: faíscas quando entra no chão
      const P0 = planted, k = Math.min(1, (P0.t += dt) / 0.32); P0.o.position.y = P0.y + (1 - k * k) * 2.4 * P0.s;
      if (k >= 1 && !P0.hit) { P0.hit = true; for (let i = 0; i < 26 * q(); i++) ember(V(P0.x, P0.y - 0.9 * P0.s, P0.z), V(rnd(-4, 4), rnd(3, 9), rnd(-4, 4)), 1.4); gust(P0.x, P0.y - 0.95 * P0.s, P0.z, 3, 16); shake?.(0.6, P0.o.position); }
    }
    if (nv) {
      nv.t += dt; const k = Math.min(1, nv.t / nv.d), ch = nv.ch, s = ch.model.root.scale.x, r = 0.15 + 1.35 * k * k * s * 0.6;
      ch.handPos('L', A); ch.handPos('R', B); sun.position.copy(A).lerp(B, 0.5); sun.position.y += r * 0.9 + 0.2; sun.scale.setScalar(r * (1 + Math.sin(nv.t * 34) * 0.03)); sun.visible = true; sun.userData.cor.material.uniforms.uT.value = nv.t;
      const n = dt * (60 + 160 * k) * q(); for (let i = 0; i < n; i++) { const a = rnd(0, TAU), R = rnd(4, nv.r), p = V(sun.position.x + Math.cos(a) * R, ch.position.y + rnd(0.1, 3), sun.position.z + Math.sin(a) * R), v = sun.position.clone().sub(p).multiplyScalar(rnd(1.3, 2)); ember(p, v, 1.5); if (Math.random() < 0.3) flame(p.clone(), v, 0.5, 0.5); }
      if (!nv.light || !nv.light.busy || nv.light.follow !== sun.position) nv.light = fx.light(sun.position, 0xff5a18, 300, 30, 0.5, sun.position); if (nv.light) { nv.light.t = 0; nv.light.peak = 200 + 900 * k; }
      shake?.(0.25 * k * dt * 10, ch.position);
    }
  }
  // aquecimento: um de cada longe do mundo; devolve a função que limpa
  function warm() {
    const m = decal(); lay(m, 3000, 3000, 2, 1e3); m.visible = true; m.userData.flame.visible = true; sun.position.set(3000, 5, 3000); sun.visible = true; fw.position.set(3000, 0, 3000); fw.visible = true; const t = createTrail(scene); t.push(V(3000, 1, 3000), V(3000, 2, 3000)); t.push(V(3001, 1, 3000), V(3001, 2, 3000)); t.update(0);
    for (let i = 1; i < POOL; i++) { pool.push(newDecal()); }
    return () => { m.userData.flame.visible = false; fw.visible = false; m.visible = false; pool.push(m); sun.visible = false; t.mesh.removeFromParent(); };
  }
  return { FIRE, zone, nova, novaEnd, trails, breath, gust, step, drop, update, warm, get nova_() { return nv; } };
}
