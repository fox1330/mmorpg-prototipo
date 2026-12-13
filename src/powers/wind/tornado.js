import * as THREE from 'three';
import { terrainHeight } from '../../terrain.js';
import { wind } from '../../wind.js';

// Tornado (poder segurável): enquanto a tecla fica apertada, o céu fecha em volta, um funil
// desce da nuvem até o chão e anda devagar para onde a câmera aponta. Quem chega perto é
// sugado, gira em volta e sobe, levando dano (mais perto do centro = mais dano). Soltar a
// tecla (ou acabar o tempo) desfaz o tornado: o funil sobe de volta e as nuvens abrem.
//
// Cresce com a Técnica (e o Power Up): o valor "size" vem multiplicado por eles; entre 1 e
// growFull o tornado vai de pequeno e claro até enorme e escuro (largura, altura, força,
// sucção, vento na grama e escuridão: cada um tem o valor mínimo e o máximo no painel).
//
// Multiplayer: o servidor move o tornado (mira que chega do navegador), aplica o dano e manda
// a posição (ctx.net) para os navegadores, que só desenham.
const rnd = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const lerp = THREE.MathUtils.lerp;

// ---------- ruído (GLSL) ----------
const NOISE = /* glsl */ `
  float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vnoise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
`;

// ---------- funil ----------
// Cilindro aberto (y de 0 a 1). O vertex shader dá a forma: ponta fina embaixo que abre muito
// em cima (corneta), curvada entre a base (no chão) e o topo (na nuvem, que fica para trás).
// O fragment shader desenha faixas de ar girando (estrias horizontais, como na foto).
const funnelGeo = new THREE.CylinderGeometry(1, 1, 1, 56, 80, true).translate(0, 0.5, 0);
function funnelMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uBottom: { value: new THREE.Vector3() }, uTop: { value: new THREE.Vector3() },
      uR0: { value: 0.5 }, uR1: { value: 6 }, uFlare: { value: 2.4 }, uReach: { value: 1 },
      uOpacity: { value: 1 }, uDark: { value: 0.3 }, uSpin: { value: 1 }, uSeed: { value: 0 }, uWobble: { value: 1 },
      uLight: { value: new THREE.Color(0.78, 0.8, 0.82) }, uShade: { value: new THREE.Color(0.2, 0.22, 0.25) },
    }]),
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      uniform float uTime, uR0, uR1, uFlare, uWobble, uSeed;
      uniform vec3 uBottom, uTop;
      varying float vH;
      varying vec2 vDir;
      varying float vFacing;
      void main() {
        float h = position.y;
        vec2 dir = normalize(position.xz);
        // raio: ponta fina embaixo, abre em corneta perto da nuvem
        float r = uR0 + (uR1 - uR0) * pow(h, uFlare);
        // eixo: da base ao topo (o topo fica para trás, curva em S) + balanço lento
        vec3 axis = mix(uBottom, uTop, smoothstep(0.0, 1.0, h) * 0.85 + h * 0.15);
        float sway = (1.0 - h) * h * 4.0 * uWobble;
        axis.x += sin(h * 5.0 + uTime * 0.9 + uSeed) * sway * (0.6 + uR1 * 0.06);
        axis.z += cos(h * 4.1 + uTime * 0.7 + uSeed * 1.7) * sway * (0.6 + uR1 * 0.06);
        // borda ondulada (faixas de ar irregulares)
        r *= 1.0 + 0.08 * sin(h * 37.0 - uTime * 3.0 + dir.x * 3.0) + 0.05 * sin(h * 13.0 + uTime * 1.3 + uSeed);
        vec3 wp = axis + vec3(dir.x * r, 0.0, dir.y * r);
        wp.y = mix(uBottom.y, uTop.y, h);
        vH = h; vDir = dir;
        vec3 n = normalize(vec3(dir.x, 0.0, dir.y));
        vFacing = abs(dot(n, normalize(cameraPosition - wp)));
        vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform float uTime, uReach, uOpacity, uDark, uSpin, uSeed;
      uniform vec3 uLight, uShade;
      varying float vH;
      varying vec2 vDir;
      varying float vFacing;
      ${NOISE}
      void main() {
        // gira mais rápido embaixo (funil fino) e as faixas sobem enroladas
        float a = atan(vDir.y, vDir.x) + uTime * uSpin * (2.6 - 1.6 * vH) + vH * 6.0;
        vec3 q = vec3(cos(a) * 1.6, sin(a) * 1.6, vH * 22.0 - uTime * 0.8 + uSeed);
        float n = fbm(q);
        float streak = fbm(vec3(cos(a) * 0.7, sin(a) * 0.7, vH * 70.0 + uSeed)); // estrias horizontais
        float dens = smoothstep(0.2, 0.7, n * 0.75 + streak * 0.45);
        // borda do funil some suave (o meio é mais denso); ponta de baixo descendo (uReach)
        float rim = smoothstep(0.0, 0.4, vFacing);
        float cut = 1.0 - uReach;
        float grow = smoothstep(cut - 0.02, cut + 0.1, vH);
        float top = 1.0 - smoothstep(0.9, 1.0, vH) * 0.6;   // entra na nuvem
        float alpha = (0.35 + 0.65 * dens) * rim * grow * top * uOpacity * (0.75 + 0.25 * uDark);
        if (alpha < 0.01) discard;
        // claro no meio, escuro nas dobras e mais escuro em cima; uDark escurece tudo
        float shade = n * 0.8 + 0.2 + vFacing * 0.25 - vH * 0.25;
        vec3 col = mix(uShade, uLight, clamp(shade, 0.0, 1.0));
        col = mix(col, uShade * 0.6, uDark * 0.55);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
        #include <fog_fragment>
      }`,
  });
}

// ---------- nuvem de tempestade ----------
// Disco grande e escuro acima do tornado, girando devagar, com a base afundada no meio
// (de onde o funil sai). Duas camadas para dar volume.
const cloudGeo = new THREE.PlaneGeometry(2, 2, 64, 64).rotateX(-Math.PI / 2);
function cloudMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uRadius: { value: 100 }, uSag: { value: 10 },
      uCover: { value: 0 }, uDark: { value: 0.5 }, uSeed: { value: 0 }, uHole: { value: 3 },
      uLight: { value: new THREE.Color(0.52, 0.55, 0.58) }, uShade: { value: new THREE.Color(0.1, 0.11, 0.13) },
    }]),
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      uniform vec3 uCenter;
      uniform float uRadius, uSag, uTime, uSeed;
      varying vec2 vP;
      varying float vD;
      void main() {
        vec2 p = position.xz * uRadius;
        float d = length(p) / uRadius;
        // base afundada no meio (nuvem de parede) + ondulação
        float y = -uSag * exp(-d * d * 18.0) + sin(p.x * 0.05 + uTime * 0.2 + uSeed) * cos(p.y * 0.04) * uRadius * 0.015;
        y += d * d * uRadius * 0.08; // borda sobe um pouco (abóbada)
        vec3 wp = uCenter + vec3(p.x, y, p.y);
        vP = p; vD = d;
        vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform float uTime, uRadius, uCover, uDark, uSeed, uHole;
      uniform vec3 uLight, uShade;
      varying vec2 vP;
      varying float vD;
      ${NOISE}
      void main() {
        // gira em volta do tornado (mais rápido perto do meio)
        float r = length(vP);
        float ang = uTime * (0.25 / (1.0 + r * 0.02));
        float c = cos(ang), s = sin(ang);
        vec2 p = mat2(c, -s, s, c) * vP;
        float n = fbm(vec3(p * (3.0 / uRadius) * 4.0, uTime * 0.05 + uSeed));
        float n2 = fbm(vec3(p * (3.0 / uRadius) * 14.0, uTime * 0.12 + uSeed * 2.0));
        // cobre do meio para fora conforme uCover (0..1); a borda fica esfiapada
        float edge = 1.0 - smoothstep(uCover * 0.55, uCover, vD + (n - 0.5) * 0.35);
        float dens = edge * smoothstep(0.2, 0.6, n * 0.8 + n2 * 0.35);
        float hole = smoothstep(0.0, uHole, r);       // furinho onde o funil entra
        float alpha = clamp((0.45 + 0.55 * dens) * edge * (0.85 + 0.15 * uDark), 0.0, 0.97) * mix(0.6, 1.0, hole);
        if (alpha < 0.01) discard;
        vec3 col = mix(uShade, uLight, clamp(n2 * 0.9 + (1.0 - uDark) * 0.35, 0.0, 1.0));
        col *= 1.0 - 0.35 * uDark * (1.0 - vD);       // mais escuro no meio
        gl_FragColor = vec4(col, alpha);
        #include <fog_fragment>
      }`,
  });
}

// cores das partículas (≤ 1: sem brilho)
const DUST = [new THREE.Color(0.62, 0.58, 0.52), new THREE.Color(0.52, 0.5, 0.47), new THREE.Color(0.42, 0.41, 0.4)];
const DEBRIS = [new THREE.Color(0.3, 0.24, 0.17), new THREE.Color(0.24, 0.2, 0.15), new THREE.Color(0.2, 0.17, 0.13)];
const GRASS = [new THREE.Color(0.32, 0.5, 0.16), new THREE.Color(0.27, 0.4, 0.13), new THREE.Color(0.22, 0.3, 0.1)];

export function windTornado() {
  return {
    id: 'wtornado',
    name: 'Tornado',
    icon: '🌪️',
    element: 'wind',
    slot: 3,
    settings: {
      power: 30,         // dano por segundo no centro (cai até edgeDamage na borda)
      edgeDamage: 0.25,  // dano na borda do alcance (fração do dano do centro)
      cost: 30,          // essência gasta
      cooldown: 8,
      hideWeapon: true,
      maxTime: 10,       // quanto tempo pode segurar (s)
      speed: 4,          // velocidade do tornado (m/s): lento
      turn: 1.2,         // quão rápido vira para onde a câmera aponta (rad/s)
      startDist: 14,     // distância da frente do personagem onde ele desce (m)
      maxDist: 70,       // não se afasta mais que isso do personagem (m)
      damage: 0.8,       // dano nas casas por segundo
      bosses: false,     // levanta bosses também
      // tamanho e força: "size" vem multiplicado pela Técnica (e pelo Power Up).
      // size 1 = tornado pequeno (valores "Min"); size = growFull = tornado máximo (valores "Max")
      size: 1,
      growFull: 1.6,
      widthMin: 7,  widthMax: 22,     // largura do funil no topo (m)
      heightMin: 35, heightMax: 85,   // altura do funil / da nuvem (m)
      reachMin: 6,  reachMax: 18,     // alcance da sucção e do dano no chão (m)
      pullMin: 5,   pullMax: 14,      // força da sucção (puxa e gira)
      liftMin: 4,   liftMax: 11,      // força que levanta do chão
      windMin: 3,   windMax: 9,       // vento na grama e nas árvores
      darkMin: 0.15, darkMax: 0.9,    // escuridão do funil e das nuvens
      powerMax: 2,                    // dano extra no tamanho máximo (x)
      // aparência
      tipWidth: 0.16,    // largura da ponta de baixo (fração do topo)
      flare: 2.4,        // quanto o funil abre em corneta perto da nuvem
      opacity: 1,        // funil
      spin: 1,           // velocidade de giro do funil (x)
      clouds: 1,         // tamanho da nuvem de tempestade (x)
      storm: 1,          // escurece o céu e a luz (0 = não)
      particles: 1,      // poeira, detritos e grama (x)
      // tempos (s)
      cloudTime: 1.0,    // nuvens fechando antes do funil
      descendTime: 1.6,  // funil descendo da nuvem até o chão
      liftTime: 1.4,     // funil subindo de volta ao soltar
      raiseTime: 0.3,    // erguendo os braços
      recoverTime: 0.4,  // baixando os braços
    },

    cast(ctx, s) {
      const { fx, player, world } = ctx;
      const headless = !!world.headless, mirror = !!world.mirror;
      const g = THREE.MathUtils.clamp((s.size - 1) / Math.max(0.01, s.growFull - 1), 0, 1); // 0 pequeno .. 1 máximo
      const over = Math.max(1, s.size / Math.max(1, s.growFull));                            // passou do máximo: cresce mais um pouco
      const W = lerp(s.widthMin, s.widthMax, g) * over;
      const H = lerp(s.heightMin, s.heightMax, g) * Math.sqrt(over);
      const REACH = lerp(s.reachMin, s.reachMax, g) * over;
      const PULL = lerp(s.pullMin, s.pullMax, g);
      const LIFT = lerp(s.liftMin, s.liftMax, g);
      const WIND = lerp(s.windMin, s.windMax, g);
      const DARK = THREE.MathUtils.clamp(lerp(s.darkMin, s.darkMax, g), 0, 1);
      const DPS = s.power * lerp(1, s.powerMax, g);
      const CLOUD_R = (70 + W * 9) * s.clouds;
      const Q = () => fx.settings.quality * s.particles;

      // direção inicial (câmera) e ponto onde desce
      const heading = new THREE.Vector3();
      const camHoriz = (out) => {
        const r = ctx.aimRay();
        out.set(r.dir.x, 0, r.dir.z);
        if (out.lengthSq() < 1e-4) out.set(Math.sin(player.facing), 0, Math.cos(player.facing));
        return out.normalize();
      };
      camHoriz(heading);
      const pos = player.position.clone().addScaledVector(heading, s.startDist);
      pos.y = terrainHeight(pos.x, pos.z);
      const top = pos.clone(); top.y += H;   // topo do funil (segue a base com atraso)
      const shown = pos.clone();             // posição desenhada (navegador no multiplayer: vem do servidor)
      const srv = pos.clone();

      // pose: braços erguidos para o céu, mãos girando (segura até soltar a tecla)
      const RAISE = Math.max(0.05, s.raiseTime);
      let released = false, ended = false, endT = 0;
      const action = {
        dur: 1e9, lockMove: true, blendOut: Math.max(0.1, s.recoverTime),
        face: () => Math.atan2(shown.x - player.position.x, shown.z - player.position.z),
        pose(m, t, w) {
          const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
          const up = THREE.MathUtils.smoothstep(t, 0, RAISE);
          const circ = Math.sin(t * 5) * 0.12 * up, circ2 = Math.cos(t * 5) * 0.12 * up;
          L(m.armR.rotation, 'x', -2.7 * up + circ);
          L(m.armL.rotation, 'x', -2.7 * up - circ);
          L(m.armR.rotation, 'z', 0.35 * up + circ2);
          L(m.armL.rotation, 'z', -0.35 * up + circ2);
          L(m.torso.rotation, 'x', -0.12 * up);
          L(m.legL.rotation, 'x', 0.2 * up);
          L(m.legR.rotation, 'x', -0.15 * up);
        },
      };
      player.playAction(action);
      const act = player.action; // playAction copia o objeto: guarda o que ficou no corpo
      const endPose = () => { if (player.action === act) act.dur = act.t + Math.max(0.1, s.recoverTime); };

      // ---------- desenho ----------
      const layers = [], clouds = [];
      if (!headless) {
        // funil: núcleo mais denso + casca externa mais larga e mais lenta
        const LAY = [
          { rw: 1, op: 1, spin: 1, seed: 0 },
          { rw: 1.3, op: 0.55, spin: 0.7, seed: 7.3 },
          { rw: 0.75, op: 0.7, spin: 1.4, seed: 3.1 },
        ];
        for (const l of LAY) {
          const mesh = new THREE.Mesh(funnelGeo, funnelMaterial());
          mesh.frustumCulled = false; mesh.renderOrder = 6;
          const u = mesh.material.uniforms;
          u.uSeed.value = l.seed + Math.random() * 10; u.uDark.value = DARK; u.uFlare.value = s.flare;
          u.uLight.value.setRGB(0.8, 0.82, 0.84).lerp(new THREE.Color(0.42, 0.44, 0.47), DARK * 0.8);
          u.uShade.value.setRGB(0.32, 0.34, 0.37).lerp(new THREE.Color(0.1, 0.11, 0.12), DARK);
          ctx.scene.add(mesh);
          layers.push({ mesh, u, ...l });
        }
        for (let i = 0; i < 2; i++) {
          const mesh = new THREE.Mesh(cloudGeo, cloudMaterial());
          mesh.frustumCulled = false; mesh.renderOrder = 5;
          const u = mesh.material.uniforms;
          u.uSeed.value = Math.random() * 20; u.uDark.value = DARK; u.uRadius.value = CLOUD_R * (i ? 0.8 : 1);
          u.uLight.value.setRGB(0.6, 0.62, 0.66).lerp(new THREE.Color(0.3, 0.32, 0.35), DARK);
          u.uShade.value.setRGB(0.2, 0.21, 0.24).lerp(new THREE.Color(0.06, 0.065, 0.075), DARK);
          ctx.scene.add(mesh);
          clouds.push({ mesh, u, dy: i ? 6 + H * 0.12 : 0 });
        }
      }

      // ---------- estado ----------
      let t = 0, life = 0, reach = 0, cover = 0, dmgT = 0, netT = 0, houseT = 0;
      let dustAcc = 0, debrisAcc = 0, grassAcc = 0;
      const want = new THREE.Vector3(), tmp = new THREE.Vector3(), v = new THREE.Vector3();
      const acc = new Map(); // ser → dano acumulado
      const CLOUD_T = Math.max(0.05, s.cloudTime), DESC = Math.max(0.1, s.descendTime), LIFT_T = Math.max(0.1, s.liftTime);

      function release() {
        if (released) return;
        released = true; endT = 0;
        endPose();
        if (!mirror) ctx.net({ r: 1, p: [+pos.x.toFixed(2), +pos.z.toFixed(2)] });
      }

      function cleanup() {
        for (const l of [...layers, ...clouds]) { ctx.scene.remove(l.mesh); l.mesh.material.dispose(); }
        layers.length = clouds.length = 0;
      }

      // suga, gira, levanta e machuca quem está perto (servidor / jogo solo)
      function pull(dt, k) {
        const health = world.health;
        if (!health || mirror) return;
        dmgT += dt;
        const tick = dmgT >= 0.25;
        for (const e of health.entities) {
          if (e === ctx.self || !e.alive || !e.active() || (e.kind === 'player' && ctx.self === world.playerLife && !world.headless)) continue;
          const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z;
          const d = Math.hypot(dx, dz);
          const R = REACH * k + e.radius;
          if (d > R || e.pos.y - pos.y > H * 0.6) continue;
          const f = 1 - d / R;   // 1 no centro, 0 na borda
          acc.set(e, (acc.get(e) || 0) + DPS * (s.edgeDamage + (1 - s.edgeDamage) * f) * dt * k);
          if (!tick) continue;
          // gira em volta (tangente), puxa para dentro e levanta
          const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0;
          const big = e.boss && !s.bosses;
          const P = PULL * k * (0.4 + 0.6 * f) * (big ? 0.25 : 1);
          const vx = -nz * P * 1.1 - nx * P * 0.6, vz = nx * P * 1.1 - nz * P * 0.6;
          const vy = big ? 0 : LIFT * f * k * (0.5 + Math.random() * 0.5);
          const amount = acc.get(e) || 0;
          acc.set(e, 0);
          const res = amount > 0 ? ctx.damage(e, amount, { element: 'wind', dk: 1 - f, knock: { x: vx * 2, z: vz * 2 } }) : null;
          if (!res?.killed) e.knock(vx, vy, vz);
        }
        if (tick) dmgT = 0;
        // casas (o navegador no multiplayer recebe o estado das casas do servidor)
        houseT += dt;
        if (houseT >= 0.5 && world.destruction) {
          world.destruction.damageAt(pos.x, pos.z, REACH * 0.55 * k, s.damage * houseT * k * (0.5 + g), {});
          houseT = 0;
        }
      }

      function draw(dt, k) {
        // k: 0..1 quanto o funil desceu
        const ground = terrainHeight(shown.x, shown.z);
        const base = tmp.set(shown.x, ground, shown.z);
        // topo segue a base com atraso (o funil inclina para trás quando anda)
        const lag = 1 - Math.exp(-dt * 0.6);
        top.x += (shown.x - top.x) * lag; top.z += (shown.z - top.z) * lag;
        top.y = ground + H;
        for (const l of layers) {
          const u = l.u;
          u.uTime.value += dt * s.spin * l.spin;
          u.uBottom.value.copy(base);
          u.uTop.value.copy(top);
          u.uR1.value = W * 0.5 * l.rw;
          u.uR0.value = W * 0.5 * l.rw * s.tipWidth * (0.7 + 0.3 * (1 - k)) + 0.15;
          u.uReach.value = k;
          u.uOpacity.value = s.opacity * l.op;
          u.uSpin.value = 1.6 * s.spin * l.spin;
        }
        for (const c of clouds) {
          const u = c.u;
          u.uTime.value += dt;
          u.uCenter.value.set(top.x, top.y + c.dy + 2, top.z);
          u.uCover.value = cover;
          u.uSag.value = H * 0.12 * cover;
          u.uHole.value = W * 0.4;
        }
        // céu escuro e luz fraca perto do tornado (main.js → dayNight.setStorm)
        if (s.storm > 0 && world.setStorm) {
          const dc = Math.hypot(ctx.camera.position.x - shown.x, ctx.camera.position.z - shown.z);
          world.setStorm(cover * (0.35 + 0.65 * DARK) * s.storm * (1 - THREE.MathUtils.smoothstep(dc, CLOUD_R * 0.5, CLOUD_R * 1.4)));
        }
        // vento local: a grama e as árvores giram e são puxadas em volta do funil
        if (k > 0.02) wind.setGust(base, REACH * 1.6, WIND * k);
        // partículas na base: nuvem de poeira girando, detritos e grama arrancada
        if (k > 0.85) {
          const spinV = 6 + PULL;
          dustAcc += dt * 70 * Q() * (0.5 + g);
          while (dustAcc >= 1) {
            dustAcc -= 1;
            const a = rnd(0, TAU), r = rnd(0.3, 1) * REACH * 0.5;
            const x = shown.x + Math.sin(a) * r, z = shown.z + Math.cos(a) * r;
            v.set(Math.cos(a) * spinV, rnd(1, 5), -Math.sin(a) * spinV).addScaledVector(tmp.set(Math.sin(a), 0, Math.cos(a)), rnd(1, 4));
            fx.smoke.emit({ pos: new THREE.Vector3(x, terrainHeight(x, z) + rnd(0, 1.5), z), vel: v.clone(), life: rnd(1, 2.2),
              size: [W * 0.25 + 1, W * 0.6 + 3], ramp: DUST, alpha: 0.12 + 0.12 * DARK, drag: 0.8, buoyancy: 0.8, turbulence: 2, ground: false });
          }
          debrisAcc += dt * 45 * Q() * (0.4 + g);
          while (debrisAcc >= 1) {
            debrisAcc -= 1;
            const a = rnd(0, TAU), r = rnd(0.3, 1.4) * W * 0.3 + 0.5, y = rnd(0, H * 0.35);
            const x = shown.x + Math.sin(a) * r, z = shown.z + Math.cos(a) * r;
            v.set(Math.cos(a) * spinV * 1.4, rnd(3, 9), -Math.sin(a) * spinV * 1.4);
            fx.smoke.emit({ pos: new THREE.Vector3(x, terrainHeight(x, z) + y, z), vel: v.clone(), life: rnd(0.8, 1.6), size: [rnd(0.08, 0.22), 0.1],
              ramp: Math.random() < 0.4 ? GRASS : DEBRIS, alpha: 0.95, drag: 0.4, buoyancy: -2, turbulence: 4, ground: true });
          }
          // grama arrancada em volta, sendo puxada para dentro
          grassAcc += dt * 40 * Q();
          while (grassAcc >= 1) {
            grassAcc -= 1;
            const a = rnd(0, TAU), r = rnd(0.5, 1) * REACH;
            const x = shown.x + Math.sin(a) * r, z = shown.z + Math.cos(a) * r;
            v.set(-Math.sin(a) * 5 + Math.cos(a) * spinV * 0.6, rnd(2, 5), -Math.cos(a) * 5 - Math.sin(a) * spinV * 0.6);
            fx.smoke.emit({ pos: new THREE.Vector3(x, terrainHeight(x, z) + 0.15, z), vel: v.clone(), life: rnd(0.6, 1.2), size: [0.1, 0.07],
              ramp: GRASS, alpha: 0.9, drag: 0.6, buoyancy: -3, turbulence: 3, ground: true });
          }
        }
      }

      const inst = {
        liveAim: true,
        release,
        // navegador (multiplayer): posição e fim vêm do servidor
        onNet(d) {
          if (!mirror) return;
          if (d.p) srv.set(d.p[0], 0, d.p[1]);
          if (d.r) { if (!released) { released = true; endT = 0; endPose(); } }
        },
        update(dt) {
          t += dt;
          if (!released) {
            life += dt;
            if (life >= s.maxTime) release();
          }
          // desce da nuvem / sobe de volta
          if (!released) {
            cover = Math.min(1, cover + dt / CLOUD_T);
            if (t > CLOUD_T * 0.6) reach = Math.min(1, reach + dt / DESC);
          } else {
            endT += dt;
            reach = Math.max(0, reach - dt / LIFT_T);
            if (reach <= 0) cover = Math.max(0, cover - dt / CLOUD_T);
          }
          const k = THREE.MathUtils.smoothstep(reach, 0, 1);
          // anda devagar para onde a câmera aponta (no servidor: mira mandada pelo navegador)
          if (!released) {
            camHoriz(want);
            const cur = Math.atan2(heading.x, heading.z), tgt = Math.atan2(want.x, want.z);
            const diff = Math.atan2(Math.sin(tgt - cur), Math.cos(tgt - cur));
            const na = cur + THREE.MathUtils.clamp(diff, -s.turn * dt, s.turn * dt);
            heading.set(Math.sin(na), 0, Math.cos(na));
            pos.addScaledVector(heading, s.speed * dt * (0.3 + 0.7 * k));
            // preso a uma distância máxima do personagem
            tmp.subVectors(pos, player.position).setY(0);
            if (tmp.length() > s.maxDist) pos.copy(player.position).addScaledVector(tmp.normalize(), s.maxDist);
            pos.y = terrainHeight(pos.x, pos.z);
          }
          if (mirror) {
            // segue o servidor, com a previsão local para não ficar travado
            pos.lerp(tmp.set(srv.x, pos.y, srv.z), 1 - Math.exp(-dt * 3));
          } else {
            netT -= dt;
            if (netT <= 0 && !released) { netT = 0.25; ctx.net({ p: [+pos.x.toFixed(2), +pos.z.toFixed(2)] }); }
          }
          shown.copy(pos);
          if (k > 0.3) pull(dt, k);
          if (!headless) draw(dt, k);
          if (released && reach <= 0 && cover <= 0) { ended = true; cleanup(); }
          inst.liveAim = !released;
          return !ended;
        },
      };
      if (mirror) srv.copy(pos);
      return inst;
    },
  };
}
