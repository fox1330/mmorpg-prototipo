import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { RAMPS } from './particles.js';
import { wind } from '../wind.js';

// ---------------------------------------------------------------------------
// Explosão reutilizável, em 3 fases (como uma explosão de verdade):
//   1. CLARÃO   – esfera de luz + luz pontual + clarão na tela, cor do elemento
//   2. ONDA     – casca fina que expande rápido, anel e saia de poeira correndo pelo chão
//                 (e nuvem de condensação nas grandes)
//   3. FUMAÇA   – a bola de fogo esfria e vira fumaça, que sobe em cogumelo e se espalha
//   + FLARE     – visto de longe: brilho com raios em estrela, anel e risco horizontal (lente),
//                 do tamanho certo na tela a qualquer distância, com atraso configurável
// Uso:  explosions.explode(pos, { radius: 6, element: 'fire' | 'lightning' | 'wind' | 'neutral', power: 1 })
// Tudo usa os sistemas de partículas do fx (sem criar geometria nova por explosão).
// ---------------------------------------------------------------------------
const rnd = (a, b) => a + Math.random() * (b - a);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const C = (r, g, b) => new THREE.Color(r, g, b);

const ELEMENTS = {
  fire: {
    flash: C(3.0, 1.7, 0.7), glow: C(2.0, 0.75, 0.18), wave: C(1.4, 0.75, 0.35), light: 0xffa050, screen: '#ffe2b8',
    core: [RAMPS.fireHot, RAMPS.fire], coreAlpha: 0.22,
    smoke: [C(0.4, 0.24, 0.13), C(0.2, 0.18, 0.16), C(0.1, 0.095, 0.09)], smokeAlpha: 0.85,
    debris: 'embers', flare: C(1.6, 0.85, 0.35), streak: C(1.2, 0.55, 0.2),
  },
  lightning: {
    flash: C(2.2, 2.7, 4.2), glow: C(0.8, 1.2, 2.8), wave: C(0.7, 1.0, 2.2), light: 0xa8c8ff, screen: '#e8f0ff',
    core: [RAMPS.plasma, RAMPS.spark], coreAlpha: 0.16,
    smoke: [C(0.55, 0.58, 0.66), C(0.36, 0.38, 0.42), C(0.2, 0.21, 0.23)], smokeAlpha: 0.6,
    debris: 'sparks', flare: C(0.9, 1.15, 2.0), streak: C(0.45, 0.65, 1.6),
  },
  wind: {
    flash: C(2.2, 2.7, 2.5), glow: C(0.9, 1.5, 1.3), wave: C(1.1, 1.5, 1.4), light: 0xc8fff0, screen: '#effff8',
    core: [RAMPS.wind], coreAlpha: 0.1,
    smoke: [C(0.82, 0.88, 0.86), C(0.66, 0.72, 0.71), C(0.5, 0.55, 0.55)], smokeAlpha: 0.35,
    debris: 'wind', flare: C(1.1, 1.6, 1.4), streak: C(0.7, 1.2, 1.05),
  },
  neutral: {
    flash: C(2.6, 2.3, 1.8), glow: C(1.4, 1.1, 0.7), wave: C(1.0, 0.9, 0.75), light: 0xfff0d0, screen: '#fff4e0',
    core: [RAMPS.fire], coreAlpha: 0.12,
    smoke: [C(0.42, 0.36, 0.28), C(0.3, 0.26, 0.21), C(0.18, 0.16, 0.13)], smokeAlpha: 0.8,
    debris: 'embers', flare: C(1.4, 1.25, 1.0), streak: C(0.9, 0.85, 0.75),
  },
};
const DUST = [C(0.5, 0.43, 0.33), C(0.38, 0.33, 0.27), C(0.24, 0.21, 0.18)];

// ---------- flare: quadrado virado para a câmera com brilho, raios, anel e risco ----------
const flareGeo = new THREE.PlaneGeometry(2, 2);
function flareMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color() }, uStreakColor: { value: new THREE.Color() },
      uSize: { value: 1 }, uAspect: { value: 4 }, uIntensity: { value: 0 }, uRays: { value: 6 },
      uRayLen: { value: 1 }, uHalo: { value: 0.5 }, uStreak: { value: 1 }, uSpin: { value: 0 }, uPull: { value: 0 },
    },
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: true,
    vertexShader: /* glsl */ `
      uniform float uSize, uAspect, uPull;
      varying vec2 vUv;
      void main() {
        vUv = position.xy * vec2(uAspect, 1.0);           // x vai até ±uAspect (o risco é largo)
        vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mv.z += uPull;                                   // um pouco à frente: não corta na própria fumaça
        mv.xy += position.xy * vec2(uAspect, 1.0) * uSize;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor, uStreakColor;
      uniform float uIntensity, uRays, uRayLen, uHalo, uStreak, uSpin, uAspect;
      varying vec2 vUv;
      void main() {
        float r = length(vUv);
        float core = exp(-r * r * 9.0) * 2.2 + exp(-r * 3.2) * 0.6;
        float ang = atan(vUv.y, vUv.x) + uSpin;
        float rays = pow(abs(cos(ang * uRays * 0.5)), 60.0) * exp(-r * 2.6 / max(uRayLen, 0.05)) * 1.3;
        float halo = exp(-pow((r - 0.62) / 0.035, 2.0)) * 0.22 * uHalo;
        float streak = exp(-abs(vUv.y) * 38.0) * exp(-abs(vUv.x) * 1.1 / max(uAspect * 0.25, 0.1)) * uStreak;
        vec3 col = uColor * (core + rays + halo) + uStreakColor * streak;
        float edge = 1.0 - smoothstep(uAspect * 0.85, uAspect, abs(vUv.x));
        edge *= 1.0 - smoothstep(0.85, 1.0, abs(vUv.y));
        gl_FragColor = vec4(col * uIntensity * edge, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function createExplosions(fx, { camera, scene } = {}) {
  const hooks = { onChunks: null }; // (centro, raio, quantidade) pedaços de chão (main: mapa)
  const settings = {
    enabled: true,
    flash: 1,            // intensidade do clarão (x)
    flashTime: 0.14,     // duração do clarão (s)
    screenFlash: 0.6,    // clarão na tela (x)
    // luz que a explosão projeta no cenário (chão, casas, árvores, personagens)
    light: 1,            // intensidade (x, 0 = sem luz)
    lightRange: 6,       // alcance (x raio da explosão)
    lightTime: 0.7,      // duração (s)
    lightFade: 2.2,      // curva: 1 = apaga por igual, maior = pico forte e um brilho que demora a sumir
    lightAttack: 0.03,   // tempo até o pico (s)
    lightFlicker: 0.3,   // tremulação (0..1)
    lightLift: 0.4,      // altura da luz acima do centro (x raio): ilumina melhor o chão
    lightForce: 1,       // quanto a força da explosão aumenta brilho, alcance e duração (0 = nada)
    lightCustom: false,  // usar cor própria em vez da cor do elemento
    lightColor: '#ffb070',
    shockwave: true,     // onda de choque
    shockSpeed: 90,      // velocidade da onda (m/s)
    shockReach: 2.2,     // tamanho base da esfera da onda (x raio)
    force: 1,            // FORÇA DA EXPLOSÃO: aumenta a esfera da onda de choque (tamanho e alcance)
                         // e o vento que ela leva; valores altos vão muito longe
    groundDust: 1,       // saia de poeira no chão (x)
    wind: 4,             // força da onda de vento (grama, árvores, poeira, destroços)
    windReach: 1.2,      // o vento vai um pouco além da esfera visível (x tamanho da esfera)
    windLinger: 1,       // quanto a força da explosão alonga o tempo sob o vento (0 = igual para todas)
    // poeira levantada do chão por onde a frente da onda passa
    liftDust: 1,         // quantidade (x, 0 = desligada)
    liftDustHeight: 1,   // quanto sobe (x)
    liftDustTime: 2,     // quanto tempo fica no ar (s)
    liftDustSize: 1,     // tamanho das nuvens de poeira (x)
    liftDustMin: 1,      // vento mínimo para levantar poeira (onda fraca não levanta)
    liftDustMax: 600,    // limite de partículas por explosão (desempenho)
    condensation: true,  // nuvem branca da onda (explosões grandes)
    fireball: 1,         // bola de fogo / plasma (x)
    smoke: 1,            // fumaça (x)
    smokeTime: 7,        // quanto a fumaça dura (s)
    smokeRise: 1,        // quanto a fumaça sobe (x)
    smokeDrag: 1.4,      // arrasto da fumaça (alto = para logo e fica parada; baixo = espalha longe)
    debris: 1,           // fagulhas e detritos (x)
    follow: 0.4,         // a explosão segue a velocidade do poder que bateu (x; lança, bola de fogo...): fumaça,
                         // fogo, fagulhas e poeira vão na direção do golpe
    followMax: 50,       //   velocidade máxima herdada (m/s)
    chunks: 1,           // pedaços de terra e pedra jogados quando explode perto do chão (x; hooks.onChunks)
    // flare (visto de longe)
    flare: 1,            // intensidade do flare (x, 0 = desligado)
    flareDelay: 0,       // atraso depois do clarão (s)
    flareTime: 0.6,      // quanto o flare dura (s)
    flareSize: 0.12,     // tamanho na tela (fração da distância)
    flareStreak: 1,      // risco horizontal (x)
    flareStreakLen: 4,   // comprimento do risco (x tamanho)
    flareRays: 6,        // raios da estrela
    flareRayLen: 1,      // comprimento dos raios (x)
    flareHalo: 0.6,      // anel em volta
    flareNear: 25,       // mais perto que isso (m) não aparece
    flareFar: 90,        // a partir disso (m) aparece inteiro
    count: 0,            // (só leitura) explosões ativas
  };
  const active = [];
  const flares = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(flareGeo, flareMaterial());
    m.frustumCulled = false; m.visible = false; m.renderOrder = 8;
    scene?.add(m);
    flares.push({ m, busy: false, t: 0 });
  }
  function spawnFlare(p, R, E, st, power) {
    if (!scene || !(st.flare > 0)) return;
    let f = flares.find((x) => !x.busy);
    if (!f) f = flares.reduce((a, b) => (a.t > b.t ? a : b)); // reaproveita o mais velho
    const u = f.m.material.uniforms;
    u.uColor.value.copy(E.flare); u.uStreakColor.value.copy(E.streak);
    Object.assign(f, { busy: true, t: 0, R, st, power, spin: Math.random() * 6 });
    f.m.position.copy(p);
  }
  function updateFlares(dt) {
    const cam = camera?.position;
    for (const f of flares) {
      if (!f.busy) { f.m.visible = false; continue; }
      f.t += dt;
      const st = f.st, u = f.m.material.uniforms;
      const t = f.t - st.flareDelay;
      const T = Math.max(0.05, st.flareTime);
      if (t > T * 1.6) { f.busy = false; f.m.visible = false; continue; }
      if (t < 0 || !cam) { f.m.visible = false; continue; }
      // sobe rápido e apaga em curva (mais brilho no começo)
      const env = Math.min(1, t / 0.04) * Math.exp(-3 * t / T) * (1 - THREE.MathUtils.smoothstep(t, T, T * 1.6));
      const d = cam.distanceTo(f.m.position);
      const far = THREE.MathUtils.smoothstep(d, st.flareNear, Math.max(st.flareNear + 1, st.flareFar));
      const k = env * far * st.flare * Math.min(1.6, f.power) * (0.9 + 0.1 * Math.sin(f.t * 60));
      f.m.visible = k > 0.003;
      if (!f.m.visible) continue;
      u.uIntensity.value = k;
      u.uSize.value = d * st.flareSize * Math.sqrt(f.R / 6) * (0.8 + 0.4 * env);
      u.uAspect.value = Math.max(1, st.flareStreakLen);
      u.uStreak.value = st.flareStreak;
      u.uRays.value = Math.max(0, Math.round(st.flareRays));
      u.uRayLen.value = st.flareRayLen;
      u.uHalo.value = st.flareHalo;
      u.uSpin.value = f.spin + f.t * 0.4;
      u.uPull.value = Math.min(f.R * 1.2, d * 0.5);
    }
  }

  // cfg: ajustes próprios de um poder (mesmas chaves de settings) que substituem os globais
  function explode(pos, { radius = 6, element = 'fire', power = 1, cfg = null, tint = null, vel = null } = {}) {
    if (!settings.enabled) return;
    const st = cfg ? { ...settings, ...cfg } : settings;
    const E = tint ? tint(ELEMENTS[element] || ELEMENTS.fire) : ELEMENTS[element] || ELEMENTS.fire; // tint: paleta recolorida (editor)
    const R = Math.max(0.5, radius);
    const S = R / 6;                       // escala (explosão de 6 m = 1)
    const q = fx.settings.quality;
    const p = pos.clone();
    const ground = terrainHeight(p.x, p.z);
    const h = p.y - ground;
    const nearGround = h < R * 0.8;
    // velocidade herdada do poder (limitada): cada parte da explosão leva uma fração dela
    const carry = V();
    if (vel && st.follow > 0) {
      const vl = Math.hypot(vel.x, vel.y, vel.z);
      if (vl > 0.5) carry.set(vel.x, vel.y, vel.z).multiplyScalar((Math.min(vl, st.followMax ?? 50) / vl) * st.follow);
      if (nearGround && carry.y < 0) carry.y *= 0.25; // no chão não afunda: espalha para a frente
    }

    // ---------- 1. CLARÃO ----------
    fx.flash(p, R * 0.5 * Math.min(2, st.flash), E.flash.clone().multiplyScalar(Math.min(1.5, st.flash)), st.flashTime);
    fx.flash(p, R * 0.85, E.glow.clone().multiplyScalar(0.35 * st.flash), st.flashTime * 2.5);
    if (st.light > 0) {
      // explosão mais forte: mais brilho, mais longe e por mais tempo
      const fk = Math.pow(Math.max(0.05, st.force ?? 1), 0.5 * Math.max(0, st.lightForce));
      const lp = p.clone(); lp.y = Math.max(lp.y, ground + 0.5) + R * st.lightLift;
      fx.light(lp, st.lightCustom ? st.lightColor : E.light, 260 * S * power * st.light * fk * fk,
        R * st.lightRange * fk, st.lightTime * Math.sqrt(fk), null,
        { attack: st.lightAttack, fade: st.lightFade, flicker: st.lightFlicker });
    }
    if (camera && st.screenFlash > 0) {
      const d = camera.position.distanceTo(p);
      const k = Math.min(1, (R * 8) / Math.max(1, d)) * st.screenFlash * Math.min(1.5, power);
      if (k > 0.03) fx.screenFlash(0.35 * k, 0.12 + 0.05 * S, E.screen);
    }

    // bola de fogo / plasma: expande rápido e trava (arrasto alto)
    const nCore = Math.round(220 * S * q * st.fireball * power);
    for (let i = 0; i < nCore; i++) {
      const d = V(rnd(-1, 1), rnd(-0.4, 1), rnd(-1, 1)).normalize();
      const reach = R * rnd(0.3, 0.75);
      const drag = 4.5;
      fx.fire.emit({
        pos: p.clone().addScaledVector(d, rnd(0, R * 0.12)), vel: d.multiplyScalar(reach * drag).addScaledVector(carry, drag * 0.35),
        life: rnd(0.35, 0.8) * (0.8 + 0.2 * S), size: [rnd(1, 2) * S, rnd(2.4, 4.2) * S],
        ramp: E.core[(Math.random() * E.core.length) | 0], alpha: E.coreAlpha, drag, buoyancy: 3 * st.smokeRise, turbulence: 4,
      });
    }

    // fagulhas / detritos voando
    const nDeb = Math.round(110 * S * q * st.debris * power);
    const sys = E.debris === 'embers' ? fx.embers : fx.sparks;
    const debRamp = E.debris === 'embers' ? RAMPS.ember : E.debris === 'wind' ? RAMPS.wind : RAMPS.spark;
    for (let i = 0; i < nDeb; i++) {
      const d = V(rnd(-1, 1), rnd(nearGround ? 0.15 : -0.6, 1.2), rnd(-1, 1)).normalize();
      sys.emit({ pos: p.clone(), vel: d.multiplyScalar(rnd(8, 26) * Math.sqrt(S)).addScaledVector(carry, rnd(0.8, 1.6)), life: rnd(0.6, 1.8),
        size: [E.debris === 'embers' ? 0.14 : 0.1, 0.04], ramp: debRamp, alpha: 1, drag: 0.6, buoyancy: -8 });
    }

    // pedaços de chão de verdade (malha do mapa, com gravidade e quique): só perto do chão
    if (nearGround && st.chunks > 0) hooks.onChunks?.(p, R * Math.min(2, Math.sqrt(Math.max(0.05, st.force ?? 1))), st.chunks * Math.min(2, power) * Math.min(1.5, q));
    spawnFlare(p, R, E, st, power);
    // esfera da onda de choque: tamanho = raio × tamanho base × força da explosão
    const force = Math.max(0.05, st.force ?? 1);
    const sphere = R * Math.max(0.3, st.shockReach) * force;
    // explosões mais fortes também empurram o ar mais rápido (a esfera chega longe a tempo)
    const wspeed = Math.max(5, st.shockSpeed) * Math.sqrt(force);
    // tempo sob o vento: força 1 = normal; força 25 com windLinger 1 = 5x mais tempo
    const linger = 1 + Math.max(0, st.windLinger ?? 1) * Math.max(0, Math.sqrt(force) * Math.min(1.5, power) - 1);
    active.push({ st, p, R, S, E, q, power, ground, nearGround, force, sphere, wspeed, linger, carry, t: 0, waveDone: false, smokeAcc: 0, dustDone: false });
  }

  function liftDust(a, dt) {
    const st = a.st, b = a.blast;
    if (a.liftLeft == null) {
      a.liftLeft = Math.round(st.liftDustMax * fx.settings.quality * Math.min(2, st.liftDust));
      a.liftR = 0; a.liftAcc = 0; a.lifting = st.liftDust > 0 && a.liftLeft > 0;
    }
    if (!a.lifting) return;
    const h = Math.max(0, a.p.y - a.ground);
    const f3 = wind._front(b);
    const g1 = f3 > h ? Math.sqrt(f3 * f3 - h * h) : 0;   // raio da frente no chão
    const g0 = a.liftR;
    // força do vento na frente agora (mesmas unidades do ajuste "Vento")
    const vNow = b.strength * wind._amp(b, Math.max(f3, 0.01));
    if (!wind.blasts.includes(b) || a.liftLeft <= 0 || (g1 > 0 && vNow < st.liftDustMin)) { a.lifting = false; return; }
    if (g1 <= g0 + 0.05) return;
    a.liftR = g1;
    const k = Math.min(2.5, vNow / 4);                       // 1 = vento padrão
    // quantidade pela área que a frente varreu neste quadro; maior a área, maiores as nuvens
    const area = Math.PI * (g1 * g1 - g0 * g0);
    const sizeK = THREE.MathUtils.clamp(g1 / 25, 1, 5) * st.liftDustSize;
    a.liftAcc += area * 0.05 * st.liftDust * fx.settings.quality * k / (sizeK * sizeK * 0.6);
    const n = Math.min(Math.floor(a.liftAcc), 45, a.liftLeft);
    a.liftAcc -= n; a.liftLeft -= n;
    if (a.liftAcc > 60) a.liftAcc = 60;
    const frontSpd = b.speed * Math.exp(-b.drag * b.age);    // velocidade da frente agora
    for (let j = 0; j < n; j++) {
      const ang = rnd(0, Math.PI * 2), r = rnd(g0, g1);
      const cx = Math.cos(ang), cz = Math.sin(ang);
      const x = a.p.x + cx * r, z = a.p.z + cz * r;
      const out = frontSpd * rnd(0.05, 0.16) * Math.min(1.5, k);
      fx.smoke.emit({
        pos: V(x, terrainHeight(x, z) + rnd(0.05, 0.4), z),
        vel: V(cx * out, rnd(1, 3.2) * st.liftDustHeight * Math.min(1.6, 0.5 + k * 0.5), cz * out),
        life: rnd(0.6, 1.3) * st.liftDustTime * Math.min(1.5, 0.7 + k * 0.3),
        size: [rnd(0.5, 1.1) * sizeK, rnd(1.8, 3.6) * sizeK], ramp: DUST, alpha: 0.32 * Math.min(1, 0.4 + k * 0.6),
        drag: 1.8, buoyancy: 0.2 * st.liftDustHeight, turbulence: 1.6,
      });
    }
  }

  function update(dt) {
    settings.count = active.length;
    updateFlares(dt);
    for (let i = active.length - 1; i >= 0; i--) {
      const a = active[i];
      a.t += dt;
      const { st, p, R, S, E, q } = a;

      // ---------- 2. ONDA DE CHOQUE ----------
      if (!a.waveDone && a.t > 0.02) {
        a.waveDone = true;
        // onda de vento esférica junto com a onda de choque: mesma velocidade, sai do ponto da
        // explosão (no ar ela desce até o chão) e o arrasto é calculado para ela ir freando e
        // sumir pouco depois da borda da esfera da onda de choque
        if (st.wind > 0) {
          const reach = a.sphere;
          const spd = a.wspeed;
          a.blast = wind.addBlast({ x: p.x, z: p.z, height: Math.max(0, p.y - a.ground), radius: R * 1.2 * Math.sqrt(a.force),
            strength: st.wind * Math.sqrt(a.force) * Math.min(1.5, a.power), speed: spd, width: Math.max(5, R * 0.8),
            drag: spd / Math.max(R, reach * Math.max(0.5, st.windReach)),
            // explosão mais forte: grama/poeira/destroços ficam mais tempo empurrados e voltam mais devagar
            recover: wind.waveRecover * a.linger, hold: 0.12 * (a.linger - 1) });
        }
        if (st.shockwave) {
          const reach = a.sphere;
          const dur = reach / a.wspeed;
          fx.shell(p, reach, dur + 0.12, E.wave.clone().multiplyScalar(0.9), { power: 6 });
          if (a.nearGround) fx.ring(p, reach * 1.05, dur + 0.25, E.wave.clone().multiplyScalar(0.7));
          // nuvem de condensação: casca branca que aparece e some (só nas grandes)
          if (st.condensation && R >= 7) {
            const n = Math.round(70 * S * q);
            for (let k = 0; k < n; k++) {
              const d = V(rnd(-1, 1), rnd(-0.2, 1), rnd(-1, 1)).normalize();
              const r0 = R * rnd(0.7, 1.0);
              fx.smoke.emit({ pos: p.clone().addScaledVector(d, r0), vel: d.multiplyScalar(R * 0.6), life: rnd(0.5, 0.9),
                size: [1.5 * S, 3.5 * S], ramp: RAMPS.steam, alpha: 0.28, drag: 3, buoyancy: 0, turbulence: 1, ground: false });
            }
          }
        }
      }
      // saia de poeira correndo pelo chão (quando a onda bate no chão)
      if (!a.dustDone && a.t > 0.04) {
        a.dustDone = true;
        const h = p.y - a.ground;
        const gr = h < a.sphere ? Math.sqrt(Math.max(0, a.sphere ** 2 - Math.max(0, h) ** 2)) : 0;
        if (gr > 0.5 && st.groundDust > 0) {
          const n = Math.round(Math.min(260, 26 * gr) * q * st.groundDust * Math.min(1.5, a.power));
          // a poeira sai junto com a onda: mais rápida com onda mais rápida
          const drag = THREE.MathUtils.clamp(a.wspeed * 0.45 / Math.max(1, gr), 0.8, 8);
          for (let k = 0; k < n; k++) {
            const ang = rnd(0, Math.PI * 2), r0 = rnd(0.2, 0.5) * Math.min(gr, R);
            const x = p.x + Math.cos(ang) * r0, z = p.z + Math.sin(ang) * r0;
            const dist = gr * rnd(0.6, 1.1) - r0;
            const ck = rnd(0.3, 1) * drag * 0.5;
            fx.smoke.emit({ pos: V(x, terrainHeight(x, z) + rnd(0.1, 0.6), z), vel: V(Math.cos(ang) * dist * drag + a.carry.x * ck, rnd(0.3, 1.5), Math.sin(ang) * dist * drag + a.carry.z * ck),
              life: rnd(1.8, 3.6) * Math.min(1.6, 0.7 + S * 0.3), size: [rnd(0.8, 1.6) * S, rnd(2.5, 4.5) * S], ramp: DUST, alpha: 0.42,
              drag, buoyancy: 0.35, turbulence: 1.5 });
          }
        }
      }

      // ---------- 3. FUMAÇA (a bola de fogo esfria e sobe) ----------
      const s0 = 0.12, s1 = 0.75;
      if (a.t > s0 && a.t < s1 && st.smoke > 0) {
        a.smokeAcc += dt * (260 * S * q * st.smoke * Math.min(1.5, a.power)) / (s1 - s0);
        const k = (a.t - s0) / (s1 - s0);
        while (a.smokeAcc >= 1) {
          a.smokeAcc -= 1;
          const d = V(rnd(-1, 1), rnd(-0.3, 1), rnd(-1, 1)).normalize();
          // primeiro onde estava a bola de fogo, depois a coluna subindo (cogumelo)
          const pos = p.clone().addScaledVector(d, R * rnd(0.15, 0.6));
          pos.y += R * 0.5 * k * st.smokeRise;
          // a nuvem nasce cada vez mais para a frente (rastro na direção do golpe)
          pos.addScaledVector(a.carry, a.t * rnd(0.4, 1.1));
          const life = st.smokeTime * rnd(0.55, 1.1);
          fx.smoke.emit({
            pos, vel: V(d.x * R * 0.3, (0.5 + 1.4 * (1 - k)) * Math.sqrt(S) * st.smokeRise, d.z * R * 0.3).addScaledVector(a.carry, rnd(0.5, 1.2) * Math.max(0.6, st.smokeDrag)),
            life, size: [rnd(1.4, 2.6) * S, rnd(4.5, 8) * S], ramp: E.smoke, alpha: E.smokeAlpha,
            drag: st.smokeDrag, buoyancy: 0.3 * st.smokeRise, turbulence: 1.2,
          });
        }
      }
      // ---------- POEIRA LEVANTADA PELA ONDA ----------
      // segue a frente da onda de vento no chão: onde ela passa com força, a poeira sobe
      if (a.blast) liftDust(a, dt);
      if (a.t > s1 && !a.lifting) active.splice(i, 1);
    }
  }

  return { settings, explode, update, ELEMENTS, flares, hooks };
}

// Ajustes de explosão para colocar nas settings de um poder (aparecem na pasta 💥 Explosão do painel)
export function explosionSettings(over = {}) {
  return { exFlash: 1, exFlashTime: 0.14, exShockSpeed: 90, exShockReach: 2.2, exSmoke: 1, exSmokeTime: 7, exSmokeDrag: 1.4,
    exFlare: 1, exFlareDelay: 0, exFlareTime: 0.6, exFlareSize: 0.12, exForce: 1, exWindReach: 1.2, exWindLinger: 1, exLiftDust: 1, exLight: 1, exLightRange: 6, exLightTime: 0.7, ...over };
}
// Converte as settings do poder no cfg de explode()
export function explosionCfg(s) {
  return { flash: s.exFlash, flashTime: s.exFlashTime, shockSpeed: s.exShockSpeed, shockReach: s.exShockReach,
    smoke: s.exSmoke, smokeTime: s.exSmokeTime, smokeDrag: s.exSmokeDrag,
    flare: s.exFlare, flareDelay: s.exFlareDelay, flareTime: s.exFlareTime, flareSize: s.exFlareSize,
    // força do vento: o ajuste "Vento" do próprio poder (se tiver)
    ...(s.wind != null ? { wind: s.wind } : {}), windReach: s.exWindReach, force: s.exForce, windLinger: s.exWindLinger, liftDust: s.exLiftDust, light: s.exLight, lightRange: s.exLightRange, lightTime: s.exLightTime };
}
