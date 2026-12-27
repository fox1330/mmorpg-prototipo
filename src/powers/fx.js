import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { wind } from '../wind.js';
import { ParticleSystem, RAMPS } from './particles.js';
import { createBolts } from './bolts.js';

// ---------------------------------------------------------------------------
// Caixa de ferramentas de efeitos para os poderes (reutilizável):
//   fx.fire / fx.smoke / fx.embers  - sistemas de partículas
//   fx.flash(pos, r, color, dur)    - esfera de luz que cresce e some
//   fx.ring(pos, r, dur, color)     - onda de choque no chão
//   fx.light(pos, color, int, dist, dur, follow?) - luz pontual temporária (pool fixo)
//   fx.burn(posRef, opts)           - deixa algo pegando fogo por um tempo
//   fx.scorch(x, z, r)              - marca de queimado no chão
//   fx.explosion(pos, r, scale)     - explosão completa (combina os de cima)
// ---------------------------------------------------------------------------

const rnd = (a, b) => a + Math.random() * (b - a);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// vento do mundo (global + ondas de choque) em m/s
function windFn(x, z, out) {
  const d = wind.uniforms.uWindDir.value;
  out.x = d.x * wind.current * 4;
  out.z = d.y * wind.current * 4;
  wind.blastFast(x, z, out);
}
// o mesmo para todas as partículas da vez (ver wind.blastBulk)
windFn.bulk = (pos, out, n, life, age, tick, dt) => {
  const d = wind.uniforms.uWindDir.value, x = d.x * wind.current * 4, z = d.y * wind.current * 4;
  for (let i = 0; i < n; i++) { if (life[i] < 0 || ((i & 3) !== tick && age[i] > dt)) continue; out[i * 2] = x; out[i * 2 + 1] = z; }
  wind.blastBulk(pos, out, n, life, age, tick, dt);
};

function scorchTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grd.addColorStop(0, 'rgba(10,8,6,0.95)');
  grd.addColorStop(0.55, 'rgba(18,14,10,0.8)');
  grd.addColorStop(1, 'rgba(25,20,15,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  // manchas irregulares
  for (let i = 0; i < 60; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * 56;
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`;
    g.beginPath();
    g.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 3 + Math.random() * 9, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// casca esférica brilhante (shell): usada aqui e na lista de shaders do editor (shader-lib.js)
export function shellMaterial(color, power) {
  return new THREE.ShaderMaterial({ name: 'casca',
    uniforms: { uColor: { value: color }, uOpacity: { value: 1 }, uPower: { value: power } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        // sem normalize aqui: com a câmera exatamente na casca (esferas grandes) daria 0/0 = NaN
        vV = cameraPosition - wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity; uniform float uPower;
      varying vec3 vN; varying vec3 vV;
      void main() {
        // NaN aqui vira tela preta piscando (o bloom espalha): protege divisão e pow de negativo
        vec3 n = vN / max(length(vN), 1e-5), v = vV / max(length(vV), 1e-5);
        float rim = pow(clamp(1.0 - abs(dot(n, v)), 0.0, 1.0), uPower);
        // perto da câmera a casca some (ela está passando por você)
        float nearFade = smoothstep(0.5, 6.0, length(vV));
        gl_FragColor = vec4(uColor * (rim * 0.75 + 0.02) * uOpacity * nearFade, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// scene: cena dos efeitos (desenhada depois das nuvens); worldScene: luzes e marcas no chão
export function createFX(scene, worldScene = scene) {
  const fire = new ParticleSystem({ max: 16000, additive: true });
  const embers = new ParticleSystem({ max: 5000, additive: true, softness: 0.0, noise: 0.0 });
  const smoke = new ParticleSystem({ max: 7000, additive: false, lit: true, noise: 0.55 });
  fire.wind = windFn; embers.wind = windFn; smoke.wind = windFn;
  const sparks = new ParticleSystem({ max: 6000, additive: true, softness: 0.0, noise: 0.0 });
  sparks.wind = windFn;
  scene.add(smoke.points, fire.points, embers.points, sparks.points);
  const bolts = createBolts(scene);
  const ELECTRIC = new THREE.Color(1.1, 1.6, 3.4);
  // raio entre dois pontos (galhos, tremor, brilho); ver bolts.js
  function bolt(from, to, opts = {}) { return bolts.add(from, to, { color: ELECTRIC, ...opts }); }
  // arco curto e rápido saindo de um ponto
  function arc(center, len = 1.5, opts = {}) {
    const d = V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
    return bolts.add(center.clone(), center.clone().addScaledVector(d, len * rnd(0.6, 1.2)),
      { color: ELECTRIC, width: 0.05, glow: 5, dur: rnd(0.06, 0.14), branches: 0, jag: 0.25, seg: 0.15, ...opts });
  }
  function sparkBurst(pos, n = 30, speed = 10, life = 0.5) {
    for (let i = 0; i < n * settings.quality; i++) {
      const d = V(rnd(-1, 1), rnd(-0.5, 1), rnd(-1, 1)).normalize();
      sparks.emit({ pos, vel: d.multiplyScalar(rnd(0.3, 1) * speed), life: rnd(0.3, 1) * life, size: [0.1, 0.03], ramp: RAMPS.spark, drag: 1.5, buoyancy: -6 });
    }
  }

  const settings = { quality: 1, maxParticles: 1, lightCount: 4, lights: true, burnTime: 1, scorch: true, scorchDark: 0.5, scorchMax: 2, scorchLife: 15, scorchSize: 6, screenFlash: true, electric: 1.6, alive: 0 };

  // ---------- flashes (esferas aditivas) ----------
  const flashGeo = new THREE.SphereGeometry(1, 24, 16);
  const flashes = [];
  function flash(pos, radius, color = new THREE.Color(8, 3.5, 1.2), dur = 0.35) {
    const m = new THREE.Mesh(flashGeo, new THREE.MeshBasicMaterial({
      color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: true,
    }));
    m.position.copy(pos);
    m.renderOrder = 5;
    scene.add(m);
    flashes.push({ m, t: 0, dur, r: radius });
  }

  // ---------- casca esférica (borda brilhante de uma explosão em expansão) ----------
  const shellGeo = new THREE.SphereGeometry(1, 48, 32);
  const shells = [];
  function shell(pos, radius, dur = 0.7, color = new THREE.Color(2.2, 0.8, 0.15), { power = 2.2, follow = null, reach = 0, implode = false } = {}) {
    const mat = shellMaterial(color, power);
    const m = new THREE.Mesh(shellGeo, mat);
    m.position.copy(pos);
    m.renderOrder = 5;
    scene.add(m);
    const s = { m, t: 0, dur, r: radius, follow, reach, implode };
    shells.push(s);
    return s;
  }

  // ---------- anéis de choque no chão ----------
  const ringGeo = new THREE.RingGeometry(0.82, 1, 64, 1);
  ringGeo.rotateX(-Math.PI / 2);
  const rings = [];
  function ring(pos, radius, dur = 0.5, color = new THREE.Color(1.6, 0.6, 0.15)) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
      color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    // perto do chão o anel deita no chão; no ar ele fica na altura da explosão
    const g = terrainHeight(pos.x, pos.z);
    m.position.set(pos.x, pos.y - g < 2.5 ? g + 0.25 : pos.y, pos.z);
    m.renderOrder = 5;
    scene.add(m);
    rings.push({ m, t: 0, dur, r: radius });
  }

  // ---------- luzes (pool fixo: o número de luzes da cena não muda) ----------
  const lights = [];
  for (let i = 0; i < 4; i++) {
    const l = new THREE.PointLight(0xff8a3a, 0, 30, 1.6);
    worldScene.add(l); // luz ilumina o mundo
    lights.push({ l, t: 0, dur: 0, peak: 0, follow: null, busy: false });
  }
  // opts: attack (s até o pico), fade (curva: 1 = linear, maior = cai rápido e fica um brilho),
  //       flicker (0..1 tremulação)
  function light(pos, color = 0xff7a2a, intensity = 300, distance = 35, dur = 0.8, follow = null, opts = null) {
    if (!settings.lights) return null;
    const pool = lights.slice(0, Math.max(0, Math.min(lights.length, settings.lightCount | 0)));
    if (!pool.length) return null;
    let s = pool.find((x) => !x.busy) || pool.reduce((a, b) => (a.t / a.dur > b.t / b.dur ? a : b));
    s.busy = true; s.t = 0; s.dur = dur; s.peak = intensity; s.follow = follow;
    s.attack = opts?.attack ?? 0; s.fade = opts?.fade ?? 1; s.flicker = opts?.flicker ?? 0.3;
    s.l.color.set(color);
    s.l.distance = distance;
    s.l.position.copy(pos);
    s.l.intensity = intensity;
    return s;
  }

  // ---------- coisas pegando fogo ----------
  const burning = [];
  function burn(posRef, { duration = 6, radius = 0.6, height = 1.6, offY = 0.3, rate = 1 } = {}) {
    const ex = burning.find((b) => b.pos === posRef);
    const dur = duration * settings.burnTime;
    if (ex) { ex.left = Math.max(ex.left, dur); ex.total = Math.max(ex.total, dur); return; }
    burning.push({ pos: posRef, left: dur, total: dur, radius, height, offY, rate, acc: 0, sacc: 0 });
  }

  // ---------- marcas de queimado ----------
  const scorchTex = scorchTexture();
  const scorches = [];
  function scorch(x, z, r, life = 0, o = null) { // max: quantas marcas podem se somar no mesmo lugar
    if (!settings.scorch) return;
    const { dark = settings.scorchDark, max = settings.scorchMax, glow = 1 } = o || {}; life = life || settings.scorchLife;
    if (!o) r = Math.min(r, settings.scorchSize); // poderes gigantes não pintam o campo inteiro de preto
    if (max && scorches.filter((o) => Math.hypot(o.m.position.x - x, o.m.position.z - z) < (o.r + r) * 0.6).length >= max) return;
    const N = Math.max(12, Math.min(36, Math.round(r * 3)));
    const geo = new THREE.PlaneGeometry(r * 2, r * 2, N, N);
    geo.rotateX(-Math.PI / 2);
    // gira o desenho, não a malha: a malha já está moldada no terreno (girada, metade entrava no chão)
    { const uv = geo.attributes.uv, a = Math.random() * 6.28, c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < uv.count; i++) { const u = uv.getX(i) - 0.5, v = uv.getY(i) - 0.5; uv.setXY(i, 0.5 + u * c - v * s, 0.5 + u * s + v * c); } }
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, terrainHeight(x + p.getX(i), z + p.getZ(i)) + 0.13);
    const mat = new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: true });
    const glowMat = new THREE.MeshBasicMaterial({ map: scorchTex, color: new THREE.Color(1.1, 0.3, 0.04), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
    const m = new THREE.Mesh(geo, mat);
    const g = new THREE.Mesh(geo, glowMat);
    m.position.set(x, 0, z); g.position.set(x, 0.01, z);
    worldScene.add(m, g); // marca de queimado é parte do chão
    scorches.push({ m, g, t: 0, life, r, dark, glow });
    if (scorches.length > 20) { const o = scorches.shift(); kill(o); }
  }
  function kill(o) { worldScene.remove(o.m, o.g); o.m.geometry.dispose(); } // material não é descartado: o shader fica pronto na GPU (descartar = recompilar no próximo poder = travada)

  // ---------- coisas eletrocutadas (faíscas e arcos pelo corpo) ----------
  const shocked = [];
  function shock(posRef, { duration = 2.5, radius = 0.4, height = 1.8, offY = 0.2 } = {}) {
    const ex = shocked.find((b) => b.pos === posRef);
    if (ex) { ex.left = Math.max(ex.left, duration); return; }
    shocked.push({ pos: posRef, left: duration, radius, height, offY, acc: 0, aacc: 0 });
  }

  // ---------- clarão na tela (relâmpagos) ----------
  const flashEl = document.createElement('div');
  flashEl.className = 'cs-keep'; // continua aparecendo nas cutscenes
  flashEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:4;background:#e8f0ff;opacity:0;mix-blend-mode:screen';
  document.body.appendChild(flashEl);
  let sfT = 0, sfDur = 0, sfPeak = 0;
  // color/blend: clarão (screen) ou escurecer a tela (multiply com cor escura)
  function screenFlash(opacity = 0.5, dur = 0.2, color = '#e8f0ff', blend = 'screen') {
    if (!settings.screenFlash) return;
    flashEl.style.background = color;
    flashEl.style.mixBlendMode = blend;
    sfPeak = Math.max(opacity, sfPeak * (1 - sfT / Math.max(sfDur, 1e-3))); sfDur = dur; sfT = 0;
  }

  // ---------- arcos rastejando pelo chão ----------
  function groundArcs(center, radius, n = 4, { dur = [0.1, 0.25], width = 0.06, minR = 0 } = {}) {
    const g0 = terrainHeight(center.x, center.z);
    if (center.y - g0 > radius) return; // longe demais do chão
    for (let i = 0; i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      const r0 = minR + rnd(0, 0.3) * (radius - minR), r1 = minR + rnd(0.5, 1) * (radius - minR);
      const x0 = center.x + Math.cos(a) * r0, z0 = center.z + Math.sin(a) * r0;
      const b = a + rnd(-0.5, 0.5);
      const x1 = center.x + Math.cos(b) * r1, z1 = center.z + Math.sin(b) * r1;
      bolts.add(V(x0, terrainHeight(x0, z0) + 0.15, z0), V(x1, terrainHeight(x1, z1) + 0.15, z1),
        { color: ELECTRIC, width, glow: 6, dur: rnd(dur[0], dur[1]), branches: 2, jag: 0.16, seg: 0.25 });
    }
  }

  // ---------- eletricidade que fica no lugar por um tempo (arcos no chão e no ar) ----------
  const residual = [];
  function residualCharge(pos, duration = 1.2, radius = 3) {
    residual.push({ pos: pos.clone(), left: duration, total: duration, radius, acc: 0 });
  }

  // ---------- explosão elétrica ----------
  function electricBurst(pos, radius = 6, scale = 1) {
    const q = settings.quality;
    flash(pos, radius * 0.5, new THREE.Color(1.6, 2.0, 3.2), 0.22);
    ring(pos, radius * 1.5, 0.45, new THREE.Color(0.7, 1.0, 2.4));
    light(pos, 0x9cc8ff, 260 * scale, radius * 5, 0.6);
    const E = settings.electric;
    groundArcs(pos, radius * 1.6, Math.round(6 * E * scale), { width: 0.07 * Math.sqrt(scale), dur: [0.15, 0.4] });
    residualCharge(pos, 1.0 + 0.4 * E, radius * 0.7);
    for (let i = 0; i < Math.round(8 * scale * E); i++) {
      const a = rnd(0, Math.PI * 2), r = radius * rnd(0.5, 1.1);
      const x = pos.x + Math.cos(a) * r, z = pos.z + Math.sin(a) * r;
      const to = V(x, Math.max(terrainHeight(x, z), pos.y + rnd(-r, r) * 0.5), z);
      bolts.add(pos.clone(), to, { color: ELECTRIC, width: 0.08 * scale, glow: 6, dur: rnd(0.15, 0.35), branches: 2, jag: 0.2, seg: 0.3 });
    }
    sparkBurst(pos, 220 * scale * E, 22 * Math.sqrt(scale), 1.2);
    for (let i = 0; i < Math.round(140 * scale * q); i++) {
      const d = V(rnd(-1, 1), rnd(-0.3, 1), rnd(-1, 1)).normalize();
      fire.emit({ pos: pos.clone().addScaledVector(d, rnd(0, radius * 0.3)), vel: d.multiplyScalar(rnd(4, 14) * scale),
        life: rnd(0.25, 0.6), size: [rnd(1, 2) * scale, rnd(2.5, 4) * scale], ramp: RAMPS.plasma, alpha: 0.22, drag: 3, turbulence: 4 });
    }
    for (let i = 0; i < Math.round(50 * scale * q); i++) {
      const d = V(rnd(-1, 1), rnd(0, 1), rnd(-1, 1)).normalize();
      smoke.emit({ pos: pos.clone().addScaledVector(d, rnd(0, radius * 0.3)), vel: d.multiplyScalar(rnd(1, 5) * scale),
        life: rnd(2, 4), size: [rnd(1.5, 3) * scale, rnd(5, 8) * scale], ramp: RAMPS.smoke, alpha: 0.3, drag: 1.1, buoyancy: 1.2, turbulence: 2 });
    }
  }

  // ---------- explosão completa ----------
  function explosion(pos, radius = 6, scale = 1) {
    const q = settings.quality;
    flash(pos, radius * 0.55, new THREE.Color(2.4, 1.0, 0.3), 0.26);
    ring(pos, radius * 1.5, 0.5);
    light(pos, 0xff8030, 200 * scale, radius * 5, 0.9);
    const n = Math.round(240 * scale * q);
    for (let i = 0; i < n; i++) {
      const d = V(rnd(-1, 1), rnd(-0.2, 1), rnd(-1, 1)).normalize();
      const sp = rnd(4, 15) * scale;
      fire.emit({ pos: pos.clone().addScaledVector(d, rnd(0, radius * 0.25)), vel: d.multiplyScalar(sp),
        life: rnd(0.45, 1.1), size: [rnd(1.2, 2.4) * scale, rnd(2.5, 4.5) * scale], ramp: Math.random() < 0.3 ? RAMPS.fireHot : RAMPS.fire,
        alpha: 0.22, drag: 2.6, buoyancy: 5, turbulence: 5 });
    }
    for (let i = 0; i < Math.round(90 * scale * q); i++) {
      const d = V(rnd(-1, 1), rnd(0, 1), rnd(-1, 1)).normalize();
      smoke.emit({ pos: pos.clone().addScaledVector(d, rnd(0, radius * 0.4)), vel: d.multiplyScalar(rnd(2, 7) * scale),
        life: rnd(2.5, 5), size: [rnd(1.5, 3) * scale, rnd(5, 9) * scale], ramp: RAMPS.smoke, alpha: 0.45,
        drag: 1.1, buoyancy: 1.6, turbulence: 2 });
    }
    for (let i = 0; i < Math.round(140 * scale * q); i++) {
      const d = V(rnd(-1, 1), rnd(0.1, 1.2), rnd(-1, 1)).normalize();
      embers.emit({ pos: pos.clone(), vel: d.multiplyScalar(rnd(7, 22) * scale), life: rnd(1, 2.4),
        size: [0.14, 0.05], ramp: RAMPS.ember, alpha: 1, drag: 0.5, buoyancy: -7 });
    }
  }

  // ---------- atualização ----------
  const tmp = V();
  function update(dt, camera, renderer) {
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i];
      f.t += dt;
      const k = f.t / f.dur;
      if (k >= 1) { scene.remove(f.m); flashes.splice(i, 1); continue; }
      f.m.scale.setScalar(f.r * (0.35 + 0.65 * Math.sqrt(k)));
      f.m.material.opacity = (1 - k) * (1 - k);
    }
    for (let i = shells.length - 1; i >= 0; i--) {
      const s = shells[i];
      s.t += dt;
      const k = s.t / s.dur;
      if (k >= 1) { scene.remove(s.m); shells.splice(i, 1); continue; }
      if (s.follow) s.m.position.copy(s.follow);
      // reach > 0: cresce em velocidade constante até o raio total nessa fração do tempo
      if (s.implode) {
        // implosão: encolhe acelerando até sumir no centro, ficando mais forte
        s.m.scale.setScalar(s.r * Math.max(0.02, 1 - k * k));
        s.m.material.uniforms.uOpacity.value = Math.min(1, k * 4) * (0.4 + 0.6 * k) * (k > 0.92 ? (1 - k) / 0.08 : 1);
        continue;
      }
      s.m.scale.setScalar(s.r * Math.max(0.02, s.reach > 0 ? Math.min(1, k / s.reach) : 1 - (1 - k) * (1 - k) * (1 - k)));
      const fadeK = s.reach > 0 ? Math.max(0, (k - s.reach) / (1 - s.reach)) : k;
      s.m.material.uniforms.uOpacity.value = Math.min(1, k * 8) * (1 - fadeK) * (1 - fadeK * 0.5);
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) { scene.remove(r.m); rings.splice(i, 1); continue; }
      r.m.scale.setScalar(r.r * (0.1 + 0.9 * (1 - (1 - k) * (1 - k))));
      r.m.material.opacity = 1 - k;
    }
    // limite de partículas e luzes (PCs fracos). Luz fora do limite fica com intensidade 0: o shader pula o cálculo
    // dela (look/steady.js). NUNCA esconder a luz: mudar a quantidade recompila tudo e trava o jogo.
    for (const ps of [fire, embers, smoke, sparks]) ps.limit = Math.round(ps.max * Math.max(0.05, Math.min(1, settings.maxParticles)));
    const nl = settings.lights ? Math.max(0, Math.min(lights.length, settings.lightCount | 0)) : 0;
    lights.forEach((s, i) => { if (i >= nl && s.busy) { s.busy = false; s.follow = null; } });
    for (const s of lights) {
      if (!s.busy) { s.l.intensity = 0; continue; }
      s.t += dt;
      if (s.follow) s.l.position.copy(s.follow);
      if (s.dur > 0 && s.t >= s.dur) { s.busy = false; s.follow = null; s.l.intensity = 0; continue; }
      const k = s.dur > 0 ? s.t / s.dur : 0;
      const atk = s.attack > 0 ? Math.min(1, s.t / s.attack) : 1;
      const fl = 1 - s.flicker * 0.5 + Math.random() * s.flicker; // tremula
      s.l.intensity = s.peak * atk * Math.pow(1 - k, s.fade) * fl;
    }
    for (let i = scorches.length - 1; i >= 0; i--) {
      const s = scorches[i];
      s.t += dt;
      if (s.t > s.life) { kill(s); scorches.splice(i, 1); continue; }
      s.m.material.opacity = Math.min(1, (s.life - s.t) / Math.min(8, s.life * 0.5)) * s.dark;
      s.g.material.opacity = Math.max(0, 1 - s.t / 7) * (0.6 + Math.random() * 0.25) * s.glow;
    }
    // fogo nas coisas queimando
    const q = settings.quality;
    for (let i = burning.length - 1; i >= 0; i--) {
      const b = burning[i];
      b.left -= dt;
      if (b.left <= 0) { burning.splice(i, 1); continue; }
      const strength = Math.min(1, b.left / Math.min(2.5, b.total)); // apaga aos poucos
      b.acc += dt * 70 * b.rate * strength * q;
      b.sacc += dt * 9 * b.rate * q;
      while (b.acc >= 1) {
        b.acc -= 1;
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * b.radius;
        tmp.set(b.pos.x + Math.cos(a) * r, b.pos.y + b.offY + Math.random() * b.height * 0.35, b.pos.z + Math.sin(a) * r);
        fire.emit({ pos: tmp, vel: V(rnd(-0.4, 0.4), rnd(1.2, 3), rnd(-0.4, 0.4)), life: rnd(0.45, 0.9),
          size: [rnd(0.6, 1.1) * (0.6 + b.radius * 0.4), 0.15], ramp: RAMPS.fire, alpha: 0.5, drag: 1.5, buoyancy: 3, turbulence: 3 });
        if (Math.random() < 0.08) embers.emit({ pos: tmp, vel: V(rnd(-1, 1), rnd(2, 5), rnd(-1, 1)), life: rnd(0.8, 1.8), size: [0.1, 0.04], ramp: RAMPS.ember, drag: 0.8, buoyancy: 1 });
      }
      while (b.sacc >= 1) {
        b.sacc -= 1;
        tmp.set(b.pos.x + rnd(-1, 1) * b.radius, b.pos.y + b.offY + b.height * 0.6, b.pos.z + rnd(-1, 1) * b.radius);
        smoke.emit({ pos: tmp, vel: V(0, rnd(1.5, 3), 0), life: rnd(2.5, 4.5), size: [b.radius * 1.5, b.radius * 4 + 2], ramp: RAMPS.smoke, alpha: 0.32, drag: 0.8, buoyancy: 0.8, turbulence: 1.5 });
      }
    }
    for (let i = shocked.length - 1; i >= 0; i--) {
      const b = shocked[i];
      b.left -= dt;
      if (b.left <= 0) { shocked.splice(i, 1); continue; }
      b.acc += dt * 50 * q;
      while (b.acc >= 1) {
        b.acc -= 1;
        tmp.set(b.pos.x + rnd(-1, 1) * b.radius, b.pos.y + b.offY + Math.random() * b.height, b.pos.z + rnd(-1, 1) * b.radius);
        sparks.emit({ pos: tmp, vel: V(rnd(-3, 3), rnd(-1, 4), rnd(-3, 3)), life: rnd(0.15, 0.4), size: [0.08, 0.02], ramp: RAMPS.spark, drag: 2, buoyancy: -5 });
      }
      b.aacc += dt;
      if (b.aacc > 0.07) {
        b.aacc = 0;
        tmp.set(b.pos.x, b.pos.y + b.offY + Math.random() * b.height, b.pos.z);
        arc(tmp, b.radius * 2 + 0.4);
      }
    }
    for (let i = residual.length - 1; i >= 0; i--) {
      const r = residual[i];
      r.left -= dt;
      if (r.left <= 0) { residual.splice(i, 1); continue; }
      const k = r.left / r.total;
      r.acc += dt * 22 * settings.electric * k;
      while (r.acc >= 1) {
        r.acc -= 1;
        if (Math.random() < 0.5) groundArcs(r.pos, r.radius * rnd(0.6, 1.4), 1, { width: 0.045, dur: [0.06, 0.15] });
        else arc(tmp.copy(r.pos).add(V(rnd(-1, 1) * r.radius * 0.5, rnd(0, 1.5), rnd(-1, 1) * r.radius * 0.5)), rnd(1, 2.5));
      }
    }
    bolts.update(dt, camera);
    sfT += dt;
    flashEl.style.opacity = sfT < sfDur ? (sfPeak * (1 - sfT / sfDur) * (0.8 + Math.random() * 0.2)).toFixed(3) : '0';
    settings.alive = sparks.update(dt, camera, renderer) + fire.update(dt, camera, renderer) + embers.update(dt, camera, renderer) + smoke.update(dt, camera, renderer);
  }

  return { settings, fire, smoke, embers, sparks, flash, ring, shell, light, burn, shock, scorch, explosion, electricBurst,
    bolt, arc, sparkBurst, screenFlash, groundArcs, residualCharge, update, burning, shocked, bolts,
    // fim do aquecimento: apaga as partículas e tudo que ainda as solta (coisas pegando fogo, choques, marcas)
    clearParticles() {
      burning.length = 0; shocked.length = 0; residual.length = 0;
      for (const sc of scorches) kill(sc);
      scorches.length = 0;
      for (const l of lights) { l.busy = false; l.follow = null; l.l.intensity = 0; }
      for (const ps of [sparks, fire, embers, smoke]) ps.clear?.();
      settings.alive = 0;
    } };
}
