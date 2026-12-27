import { powerIcon } from '../ui/icons.js';
import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { RAMPS } from './particles.js';
import { scaleSettings } from './scale.js';

// ---------------------------------------------------------------------------
// Power Up: segurar a tecla para juntar poder (vale para todos os elementos). Não causa dano.
//
//   1. preparação: a tela treme, um vento sai do corpo, cada vez mais forte e mais longe
//   2. feixe: um feixe vertical de energia violenta sai do corpo; de longe se vê um clarão
//   3. no máximo (maxHold s) explode sozinho. Soltando antes, fica mais fraco.
// Depois o corpo fica mais forte por um tempo: poderes maiores e mais fortes, golpes mais fortes.
//
// O mesmo código roda no navegador (com efeitos) e no servidor (sem efeitos: só tempo, buff e vento).
//   const pu = createPowerUp({ powers, scene })   // scene: cena dos efeitos (navegador)
//   pu.start(corpo, { element })       começa a carregar (corpo = Player)
//   pu.release(corpo, { level, explode })  solta (level/explode: força o resultado, ex.: do servidor)
//   pu.update(dt)
//   pu.buffOf(corpo) → { dmg, size, left, total, level, element } | null
//   pu.scaleSettings(settings, buff) → cópia com dano/tamanho multiplicados (para lançar o poder)
//   pu.hooks.onStart(corpo, element) / onRelease(corpo, level, explode) / onBuff(corpo, buff|null)
// ---------------------------------------------------------------------------
const rnd = (a, b) => a + Math.random() * (b - a);
const smooth = THREE.MathUtils.smoothstep;


export const COLORS = { // cores do Power Up por elemento (elementos do editor entram aqui: custom/index.js)
  fire: { beam: new THREE.Color(2.6, 1.05, 0.25), core: new THREE.Color(3.2, 2.2, 1.1), flare: new THREE.Color(3.0, 1.5, 0.5), light: 0xff8a3a },
  lightning: { beam: new THREE.Color(0.8, 1.35, 3.4), core: new THREE.Color(2.4, 2.8, 4.0), flare: new THREE.Color(1.9, 2.5, 4.2), light: 0x8ab8ff },
  wind: { beam: new THREE.Color(1.1, 2.3, 1.9), core: new THREE.Color(2.6, 3.2, 3.0), flare: new THREE.Color(2.0, 2.9, 2.6), light: 0xb8ffe8 },
  other: { beam: new THREE.Color(2.4, 2.1, 1.2), core: new THREE.Color(3, 3, 2.6), flare: new THREE.Color(3, 2.7, 1.8), light: 0xfff0c0 },
};
const colorsOf = (el) => COLORS[el] || COLORS.other;
// partículas de energia de cada elemento: { sys (nome no fx), ramp }
const HOT = { fire: ['embers', 'ember'], lightning: ['sparks', 'spark'], wind: ['sparks', 'wind'] };
const hotOf = (fx, el) => { const [s, r] = HOT[el] || HOT.fire; return { hot: fx[s], ramp: RAMPS[r] }; };
const EXPLODE = ['fire', 'lightning', 'wind'];

export function createPowerUp({ powers, scene = null }) {
  const ctx = powers.ctx;
  const fx = ctx.fx;
  const headless = !!ctx.world.headless || !scene;
  const settings = {
    enabled: true,
    maxHold: 10,      // segurando no máximo (s): depois explode sozinho
    minHold: 0.4,     // soltando antes disso: cancela, sem buff
    beamAt: 0.2,     // fração do tempo máximo em que o feixe começa
    maxDamage: 2,     // dano no máximo (x)
    maxSize: 3,     // tamanho dos poderes no máximo (x)
    buffMin: 6,       // duração do buff segurando pouco (s)
    buffMax: 20,      // duração do buff segurando tudo (s)
    cooldown: 2,      // espera depois de soltar (s)
    shake: 1,         // tremor da tela (x)
    wind: 8,          // força do vento no máximo
    windRange: 40,    // alcance do vento no máximo (m)
    beamHeight: 130,   // altura do feixe (m)
    beamWidth: 10,   // raio do feixe (m)
    flare: 1,         // tamanho do clarão (x)
    particles: 5,     // partículas (x)
  };
  const hooks = { onStart: null, onRelease: null, onBuff: null };
  const charges = new Map(); // corpo → carga
  const buffs = new Map();   // corpo → buff
  const cool = new Map();    // corpo → tempo de espera

  // ---------- visual (só no navegador) ----------
  const beamGeo = headless ? null : new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0);
  const flareGeo = headless ? null : new THREE.PlaneGeometry(2, 2);
  const beamMat = (soft) => new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color() }, uOpacity: { value: 0 }, uTime: { value: 0 }, uSoft: { value: soft } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = cameraPosition - wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity, uTime, uSoft;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec3 nn = vN / max(length(vN), 1e-5), v = vV / max(length(vV), 1e-5);
        float face = clamp(abs(dot(nn, v)), 0.0, 1.0);           // meio do feixe (de frente) mais forte
        float body = pow(face, mix(1.6, 0.6, uSoft));
        // riscos de energia subindo
        float s = n(vec2(vUv.x * 18.0, vUv.y * 6.0 - uTime * 7.0)) * 0.6 + n(vec2(vUv.x * 41.0, vUv.y * 14.0 - uTime * 13.0)) * 0.4;
        float streak = mix(0.55, 1.6, smoothstep(0.35, 0.85, s));
        float fadeTop = pow(1.0 - vUv.y, 0.8), fadeBottom = smoothstep(0.0, 0.03, vUv.y);
        float a = body * streak * fadeTop * fadeBottom * uOpacity;
        if (a < 0.002) discard;
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
  // clarão: quadrado virado para a câmera, com brilho, raios e risco horizontal
  const flareMat = () => new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color() }, uSize: { value: 1 }, uOpacity: { value: 0 }, uSpin: { value: 0 } },
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uSize; varying vec2 vP;
      void main() {
        vP = position.xy;
        vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mv.z += min(2.0, uSize * 0.4);
        mv.xy += position.xy * vec2(2.2, 1.0) * uSize;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity, uSpin; varying vec2 vP;
      void main() {
        vec2 p = vP * vec2(2.2, 1.0);
        float r = length(p);
        float glow = exp(-r * 4.5) * 1.6 + exp(-r * 1.6) * 0.35;
        float a = atan(p.y, p.x) + uSpin;
        float rays = pow(abs(cos(a * 4.0)), 18.0) * exp(-r * 2.2) * 0.7;
        float streak = exp(-abs(p.y) * 40.0) * exp(-abs(p.x) * 0.9) * 0.9;
        float v = (glow + rays + streak) * uOpacity;
        if (v < 0.003) discard;
        gl_FragColor = vec4(uColor * v, v);
      }`,
  });
  // um conjunto de malhas por corpo carregando (reaproveitado: não cria material novo a cada uso)
  const visPool = [];
  function takeVis() {
    let v = visPool.find((x) => !x.used);
    if (!v) {
      const outer = new THREE.Mesh(beamGeo, beamMat(1)), inner = new THREE.Mesh(beamGeo, beamMat(0));
      const flare = new THREE.Mesh(flareGeo, flareMat());
      for (const m of [outer, inner, flare]) { m.frustumCulled = false; m.renderOrder = 6; m.visible = false; scene.add(m); }
      v = { outer, inner, flare, used: false };
      visPool.push(v);
    }
    v.used = true;
    return v;
  }
  function freeVis(v) { if (!v) return; v.used = false; v.outer.visible = v.inner.visible = v.flare.visible = false; }

  // ---------- pose (segurando o poder: base aberta, punhos fechados, corpo tremendo) ----------
  function playPose(body, c) {
    if (headless || !body.playAction) return; // servidor: a pose é do navegador
    body.playAction({
      dur: 1e9, lockMove: true, blendIn: 0.25, blendOut: 0.3,
      pose(m, t, w) {
        const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
        const k = c.k, beam = c.beamK;
        const j = (a) => (Math.random() - 0.5) * a * (0.3 + k);
        const set = smooth(t, 0, 0.4);
        L(m.torso.position, 'y', (m.hipY ?? 0.82) - (0.1 + 0.05 * k) * set + j(0.015));
        L(m.torso.rotation, 'x', (0.22 * (1 - beam) - 0.14 * beam) * set + j(0.06));
        L(m.armL.rotation, 'x', (0.3 - 0.15 * beam) * set + j(0.1));
        L(m.armR.rotation, 'x', (0.3 - 0.15 * beam) * set + j(0.1));
        L(m.armL.rotation, 'z', (-0.4 - 0.55 * beam) * set + j(0.08));
        L(m.armR.rotation, 'z', (0.4 + 0.55 * beam) * set + j(0.08));
        L(m.legL.rotation, 'x', 0.38 * set);
        L(m.legR.rotation, 'x', -0.32 * set);
      },
    });
    c.action = body.action;
  }

  // ---------- carga ----------
  function start(body, { element = 'fire' } = {}) {
    if (!settings.enabled || !body || charges.has(body)) return false;
    if ((cool.get(body) || 0) > 0) return false;
    const c = { t: 0, k: 0, beamK: 0, element, action: null, vis: headless ? null : takeVis(), light: null,
      windAcc: 0, ringAcc: 0, arcAcc: 0, pos: new THREE.Vector3() };
    charges.set(body, c);
    playPose(body, c);
    hooks.onStart?.(body, element);
    return true;
  }

  // level: 0..1 (fração do tempo máximo); explode: chegou no máximo
  function release(body, { level = null, explode = null } = {}) {
    const c = charges.get(body);
    if (!c) return null;
    charges.delete(body);
    freeVis(c.vis);
    if (c.light) c.light.dur = Math.min(c.light.dur, c.light.t + 0.3);
    if (body.action && body.action === c.action) body.action.dur = body.action.t + 0.3; // sai suave da pose
    cool.set(body, settings.cooldown);
    const lv = THREE.MathUtils.clamp(level ?? c.t / settings.maxHold, 0, 1);
    const ex = explode ?? lv >= 0.97;
    const cancelled = level === null && c.t < settings.minHold;
    if (cancelled) { hooks.onRelease?.(body, 0, false); return 0; }
    burst(body, c, lv, ex);
    const b = {
      level: lv, element: c.element,
      pu: true, // avisa os tetos de tamanho e dano (scale.js)
      dmg: 1 + (settings.maxDamage - 1) * lv,
      size: 1 + (settings.maxSize - 1) * lv,
      total: settings.buffMin + (settings.buffMax - settings.buffMin) * lv,
    };
    b.left = b.total;
    buffs.set(body, b);
    hooks.onBuff?.(body, b);
    hooks.onRelease?.(body, lv, ex);
    return lv;
  }

  // cancela sem buff (morreu, foi interrompido)
  function cancel(body) {
    const c = charges.get(body);
    if (!c) return;
    charges.delete(body);
    freeVis(c.vis);
    if (c.light) c.light.dur = Math.min(c.light.dur, c.light.t + 0.2);
    if (body.action && body.action === c.action) body.action.dur = body.action.t + 0.2;
    hooks.onRelease?.(body, 0, false);
  }

  // soltando: estouro proporcional; no máximo, a explosão
  function burst(body, c, lv, ex) {
    const p = body.position;
    const center = new THREE.Vector3(p.x, p.y + 1.1, p.z);
    const col = colorsOf(c.element);
    const R = ex ? settings.windRange * 1.1 : 5 + settings.windRange * 0.5 * lv;
    ctx.blast({ x: center.x, y: center.y, z: center.z, radius: R, strength: settings.wind * (ex ? 1.6 : 0.4 + 0.8 * lv), speed: ex ? 45 : 30, duration: 1.2, width: 10 });
    if (headless) return;
    ctx.shake((ex ? 4 : 0.8 + 2 * lv) * settings.shake, center);
    const g = terrainHeight(p.x, p.z);
    if (ex) {
      ctx.explode(center, { radius: 14, element: EXPLODE.includes(c.element) ? c.element : 'fire', power: 1.4 });
      fx.shell(center, R * 0.8, 1.3, col.beam.clone().multiplyScalar(0.7), { reach: 0.7 });
      fx.flash(center, 9, col.core.clone(), 0.5);
      fx.light(center, col.light, 900, 90, 1.6);
      if (c.element === 'lightning') fx.electricBurst?.(center, 14, 1.4);
    } else {
      fx.flash(center, 2 + 4 * lv, col.core.clone(), 0.3);
      fx.light(center, col.light, 120 + 400 * lv, 30 + 40 * lv, 0.6);
    }
    fx.ring(new THREE.Vector3(p.x, g + 0.2, p.z), R * 0.9, ex ? 1.1 : 0.7, col.beam.clone().multiplyScalar(0.8));
    const q = fx.settings.quality * settings.particles * (ex ? 1 : 0.3 + 0.7 * lv);
    for (let i = 0; i < 140 * q; i++) {
      const a = rnd(0, Math.PI * 2), sp = rnd(10, 30);
      fx.smoke.emit({ pos: new THREE.Vector3(p.x + Math.cos(a), g + rnd(0.1, 1), p.z + Math.sin(a)),
        vel: new THREE.Vector3(Math.cos(a) * sp, rnd(0, 3), Math.sin(a) * sp), life: rnd(1, 2.4), size: [rnd(1.5, 3), rnd(5, 9)],
        ramp: RAMPS.steam, alpha: 0.16, drag: 1.4, buoyancy: 0.5, turbulence: 2 });
    }
    const { hot, ramp } = hotOf(fx, c.element);
    for (let i = 0; i < 160 * q; i++) {
      const d = new THREE.Vector3(rnd(-1, 1), rnd(-0.2, 1.4), rnd(-1, 1)).normalize();
      hot.emit({ pos: center.clone(), vel: d.multiplyScalar(rnd(10, 36)), life: rnd(0.8, 2), size: [0.16, 0.05], ramp, drag: 0.5, buoyancy: -6 });
    }
  }

  // efeitos de uma carga em andamento (navegador)
  const tmp = new THREE.Vector3();
  function visuals(body, c, dt) {
    const p = body.position, col = colorsOf(c.element);
    const g = terrainHeight(p.x, p.z);
    const k = c.k, beam = c.beamK;
    const q = fx.settings.quality * settings.particles;
    // tremor da tela (mais forte perto do corpo)
    ctx.shake((0.02 + 0.06 * k + 0.08 * beam) * settings.shake * dt * 60, p);
    // luz no corpo
    if (!c.light || c.light.t >= c.light.dur - 0.2) c.light = fx.light(tmp.set(p.x, p.y + 1.2, p.z), col.light, 1, 30, 1e9, p, { flicker: 0.4 });
    if (c.light) { c.light.peak = 40 + 260 * k + 900 * beam; c.light.l.distance = 18 + 40 * k + 40 * beam; c.light.follow = p; }

    // vento saindo do corpo: anéis no chão e ar empurrado para fora
    c.ringAcc += dt;
    const ringEvery = 0.75 - 0.45 * k;
    if (c.ringAcc >= ringEvery) {
      c.ringAcc = 0;
      const R = 4 + settings.windRange * 0.6 * k;
      fx.ring(new THREE.Vector3(p.x, g + 0.15, p.z), R, 0.55 + 0.4 * k, col.beam.clone().multiplyScalar(0.25 + 0.5 * k));
    }
    const nAir = Math.round((6 + 40 * k) * q * dt * 60 / 6);
    for (let i = 0; i < nAir; i++) {
      const a = rnd(0, Math.PI * 2), r = rnd(0.6, 2), sp = 6 + 26 * k;
      fx.smoke.emit({ pos: tmp.set(p.x + Math.cos(a) * r, g + rnd(0.05, 0.6 + 1.5 * k), p.z + Math.sin(a) * r),
        vel: new THREE.Vector3(Math.cos(a) * sp, rnd(0, 1.5), Math.sin(a) * sp), life: rnd(0.6, 1.2) * (0.6 + k),
        size: [rnd(0.6, 1.2), rnd(2.5, 4.5) * (0.6 + k)], ramp: RAMPS.steam, alpha: 0.07 + 0.08 * k, drag: 0.9, buoyancy: 0.2, turbulence: 1.5 });
    }
    // energia em volta do corpo
    const { hot, ramp } = hotOf(fx, c.element);
    const nHot = Math.round((2 + 10 * k + 30 * beam) * q * dt * 60 / 4);
    for (let i = 0; i < nHot; i++) {
      const a = rnd(0, Math.PI * 2), r = rnd(0.3, 1.2 + 1.5 * beam);
      hot.emit({ pos: tmp.set(p.x + Math.cos(a) * r, p.y + rnd(0, 2), p.z + Math.sin(a) * r),
        vel: new THREE.Vector3(Math.cos(a) * rnd(0, 2), rnd(4, 10 + 30 * beam), Math.sin(a) * rnd(0, 2)),
        life: rnd(0.4, 1), size: [0.14, 0.04], ramp, drag: 0.6, buoyancy: 2 });
    }
    if (c.element === 'fire' && beam > 0) {
      const nF = Math.round(10 * beam * q * dt * 60 / 2);
      for (let i = 0; i < nF; i++) {
        fx.fire.emit({ pos: tmp.set(p.x + rnd(-0.8, 0.8), p.y + rnd(0, 2), p.z + rnd(-0.8, 0.8)), vel: new THREE.Vector3(rnd(-1, 1), rnd(14, 34), rnd(-1, 1)),
          life: rnd(0.35, 0.7), size: [rnd(0.8, 1.6), rnd(0.4, 1)], ramp: RAMPS.fireHot, alpha: 0.35, drag: 0.6, buoyancy: 2, turbulence: 3 });
      }
    }
    // vento: redemoinho de ar girando em volta do corpo
    if (c.element === 'wind') {
      c.spin = (c.spin || 0) + dt * (3 + 9 * k + 6 * beam);
      const nW = Math.round((3 + 14 * k + 12 * beam) * q * dt * 60 / 3);
      for (let i = 0; i < nW; i++) {
        const a = c.spin + rnd(-0.4, 0.4) + (i % 3) * 2.1, r = 1 + 1.6 * k + rnd(0, 0.6), y = rnd(0, 2.4 + 2 * beam);
        const sp = 5 + 12 * k, ca = Math.cos(a), sa = Math.sin(a);
        fx.smoke.emit({ pos: tmp.set(p.x + ca * r, p.y + y, p.z + sa * r), vel: new THREE.Vector3(-sa * sp - ca * 2, rnd(1, 4 + 10 * beam), ca * sp - sa * 2),
          life: rnd(0.35, 0.7), size: [rnd(0.3, 0.6), rnd(1.2, 2.2)], ramp: RAMPS.steam, alpha: 0.1 + 0.08 * k, drag: 0.4, buoyancy: 0.3, turbulence: 1 });
      }
    }
    if (c.element === 'lightning' && fx.arc) {
      c.arcAcc += dt * (2 + 10 * k + 25 * beam);
      while (c.arcAcc >= 1) { c.arcAcc -= 1; fx.arc(tmp.set(p.x + rnd(-0.5, 0.5), p.y + rnd(0.3, 2), p.z + rnd(-0.5, 0.5)), 1.2 + 2.5 * beam); }
    }

    // feixe vertical + clarão
    const v = c.vis, soft = body?.auraGlow ?? 1; // brilho menor em quem precisa continuar visível (Kheigar)
    if (!v) return;
    const time = c.t;
    const H = settings.beamHeight * (0.25 + 0.75 * smooth(beam, 0, 1));
    const W = settings.beamWidth * (0.6 + 0.7 * k) * rnd(0.85, 1.2); // largura tremendo (violento)
    // câmera dentro/perto do feixe (quem está carregando): mais fraco, senão a tela fica toda branca
    const cam = ctx.camera;
    const dc = cam ? Math.hypot(cam.position.x - p.x, cam.position.z - p.z) : 1e3;
    const inside = 0.12 + 0.88 * smooth(dc / Math.max(0.5, W), 0.6, 1.6);
    for (const [m, wk, ck, op] of [[v.outer, 1, col.beam, 0.55], [v.inner, 0.35, col.core, 1]]) {
      m.visible = beam > 0.001;
      m.position.set(p.x, g - 0.5, p.z);
      m.scale.set(W * wk, H, W * wk);
      m.material.uniforms.uColor.value.copy(ck);
      m.material.uniforms.uOpacity.value = beam * op * inside * soft * rnd(0.8, 1.1);
      m.material.uniforms.uTime.value = time;
    }
    // clarão: no peito; fica do mesmo tamanho na tela de longe (todo mundo vê)
    const dist = cam ? cam.position.distanceTo(p) : 10;
    const f = v.flare;
    f.visible = k > 0.02;
    f.position.set(p.x, p.y + 1.2, p.z);
    f.material.uniforms.uColor.value.copy(col.flare);
    f.material.uniforms.uSize.value = settings.flare * ((0.6 + 1.2 * k + 2.5 * beam) + dist * (0.004 + 0.02 * beam)) * rnd(0.92, 1.08);
    // o clarão é para quem vê de longe: de perto fica discreto
    f.material.uniforms.uOpacity.value = (0.25 + 0.5 * k + 0.9 * beam) * (0.25 + 0.75 * smooth(dist, 6, 40)) * soft;
    f.material.uniforms.uSpin.value = time * 0.6;
  }

  // ---------- passo ----------
  function update(dt) {
    for (const [body, t] of cool) { const n = t - dt; if (n <= 0) cool.delete(body); else cool.set(body, n); }
    for (const [body, c] of charges) {
      // interrompido (outra ação tomou o corpo: golpe, morte...) → cancela
      if (c.action && body.action !== c.action) { cancel(body); continue; }
      c.t += dt;
      c.k = Math.min(1, c.t / settings.maxHold);
      const beamStart = settings.beamAt * settings.maxHold;
      c.beamK = THREE.MathUtils.clamp((c.t - beamStart) / 0.5, 0, 1);
      // vento (também no servidor: empurra o que estiver perto)
      c.windAcc += dt;
      if (c.windAcc >= 0.35) {
        c.windAcc = 0;
        const p = body.position;
        ctx.blast({ x: p.x, y: p.y + 1, z: p.z, radius: 4 + settings.windRange * c.k, strength: settings.wind * (0.15 + 0.6 * c.k + 0.25 * c.beamK),
          speed: 18 + 20 * c.k, duration: 0.6, width: 4 + 4 * c.k });
      }
      if (!headless) visuals(body, c, dt);
      if (c.t >= settings.maxHold) release(body, { explode: true });
    }
    for (const [body, b] of buffs) {
      b.left -= dt;
      if (b.left <= 0) { buffs.delete(body); hooks.onBuff?.(body, null); continue; }
      if (!headless) aura(body, b, dt);
    }
  }

  // corpo com buff: energia subindo devagar
  function aura(body, b, dt) {
    const p = body.position;
    const q = fx.settings.quality * settings.particles;
    const { hot, ramp } = hotOf(fx, b.element);
    b.acc = (b.acc || 0) + dt * (6 + 18 * b.level) * q;
    while (b.acc >= 1) {
      b.acc -= 1;
      const a = rnd(0, Math.PI * 2), r = rnd(0.25, 0.55);
      hot.emit({ pos: tmp.set(p.x + Math.cos(a) * r, p.y + rnd(0, 1.8), p.z + Math.sin(a) * r), vel: new THREE.Vector3(0, rnd(1, 3), 0),
        life: rnd(0.5, 1), size: [0.1, 0.03], ramp, drag: 1, buoyancy: 1 });
    }
  }


  // aquecimento dos shaders (navegador): uma carga completa longe do mundo
  function warmup({ steps = 24, onStep = null } = {}) {
    if (headless) return;
    const far = new THREE.Vector3(-3000, 0, 3000);
    far.y = terrainHeight(far.x, far.z);
    const dummy = { position: far, action: null, playAction(a) { this.action = { t: 0, ...a }; } };
    const keep = { ...hooks };
    hooks.onStart = hooks.onRelease = hooks.onBuff = null;
    for (const el of EXPLODE) {
      start(dummy, { element: el });
      const c = charges.get(dummy);
      if (c) { c.t = settings.maxHold * 0.9; }
      for (let i = 0; i < steps; i++) { update(1 / 30); onStep?.(i); }
      release(dummy, { level: 1, explode: true });
      for (let i = 0; i < 6; i++) { update(1 / 30); onStep?.(i); }
      buffs.delete(dummy); cool.delete(dummy);
    }
    Object.assign(hooks, keep);
  }

  return {
    settings, hooks, start, release, cancel, update, scaleSettings, warmup,
    buffOf: (body) => buffs.get(body) || null,
    chargeOf: (body) => charges.get(body) || null,
    cooldownOf: (body) => cool.get(body) || 0,
    clear(body) { cancel(body); if (buffs.delete(body)) hooks.onBuff?.(body, null); cool.delete(body); },
  };
}

// ---------- HUD: quadrado "4" na barra de poderes (carga e tempo do buff) ----------
export function createPowerUpHud({ powerUp, body, keyLabel = '4', visible = () => true }) {
  const css = document.createElement('style');
  css.textContent = `
    #powerbar .slot.pu { order: 20; border-color: rgba(255,230,140,.6); background: rgba(26,20,6,.62); }
    #powerbar .slot.pu .chg { position: absolute; left: 0; right: 0; bottom: 0; height: var(--c); background: linear-gradient(0deg, rgba(255,210,90,.75), rgba(255,240,180,.25)); }
    #powerbar .slot.pu.on { border-color: #fff3c0; box-shadow: 0 0 14px rgba(255,220,120,.8); }
    #powerbar .slot.pu.buff { border-color: #ffd36a; }
  `;
  document.head.appendChild(css);
  const el = document.createElement('div');
  el.className = 'slot pu';
  el.innerHTML = `<div class="chg"></div><div class="ic"></div><div class="key">${keyLabel}</div><div class="t"></div><div class="nm">Power Up</div>`;
  const chg = el.querySelector('.chg'), txt = el.querySelector('.t'), ic = el.querySelector('.ic'), nm = el.querySelector('.nm');
  let shown = null;
  let attached = false;
  function update() {
    if (!attached) { const bar = document.getElementById('powerbar'); if (!bar) return; bar.appendChild(el); attached = true; }
    el.style.display = visible() ? '' : 'none';
    // transformado (forms/): ícone da forma e lembrete de como voltar
    const f = body.form, key = f ? f.id : '';
    if (key !== shown) { shown = key; ic.innerHTML = f ? f.icon : powerIcon('✨', 'gold'); nm.textContent = f ? `${f.name} · 2x volta` : 'Power Up'; }
    const c = powerUp.chargeOf(body), b = powerUp.buffOf(body), cd = powerUp.cooldownOf(body);
    el.classList.toggle('on', !!c);
    el.classList.toggle('buff', !c && !!b);
    chg.style.setProperty('--c', `${c ? c.k * 100 : 0}%`);
    if (c) { txt.textContent = `${(1 + (powerUp.settings.maxDamage - 1) * c.k).toFixed(1)}x`; ic.style.opacity = 0.35; }
    else if (b) { txt.textContent = `${Math.ceil(b.left)}s`; ic.style.opacity = 0.35; }
    else if (cd > 0) { txt.textContent = cd.toFixed(1); ic.style.opacity = 0.35; }
    else { txt.textContent = ''; ic.style.opacity = 1; }
  }
  return { update, el };
}
