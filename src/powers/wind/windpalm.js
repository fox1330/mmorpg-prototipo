import * as THREE from 'three';
import { terrainHeight } from '../../terrain.js';
import { RAMPS } from '../particles.js';

// Palma de Vento Cortante: o personagem abre os braços e bate palma. Do corpo dele sai uma rajada
// de vento muito rápida que varre a área à frente (ou em volta, com angle = 360): dobra a grama
// e as árvores, arranca grama e poeira, devasta casas e arremessa quem estiver dentro do raio.
// O dano é maior perto do personagem e cai com a distância até edgeDamage na borda.
// Lâminas de vento (linhas curvas translúcidas) cortam o ar junto com a rajada.
// Sem brilho por padrão (glow = 0); glow > 0 acrescenta clarão, luz e riscos brilhantes.
const rnd = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

// ---------- cores das partículas (valores ≤ 1: não brilham com o bloom) ----------
const AIR = [new THREE.Color(0.95, 0.97, 0.98), new THREE.Color(0.85, 0.9, 0.92), new THREE.Color(0.7, 0.76, 0.8)];
const GRASS = [new THREE.Color(0.32, 0.5, 0.16), new THREE.Color(0.28, 0.42, 0.13), new THREE.Color(0.22, 0.3, 0.1)];
const DUST = [new THREE.Color(0.62, 0.56, 0.46), new THREE.Color(0.55, 0.5, 0.42), new THREE.Color(0.48, 0.44, 0.38)];
// riscos de ar (sistema aditivo): escuros = quase sem brilho; com glow vão até a rampa de vento normal
const streakRamps = new Map();
function streakRamp(glow) {
  const g = Math.round(THREE.MathUtils.clamp(glow, 0, 1) * 10) / 10; // poucas rampas (o sistema guarda cada uma)
  if (!streakRamps.has(g)) {
    const k = 0.22 + g * 0.78;
    streakRamps.set(g, RAMPS.wind.map((c) => c.clone().multiplyScalar(k)));
  }
  return streakRamps.get(g);
}

// ---------- lâminas de vento (fitas curvas em arco) ----------
// Cada lâmina é um arco (meia-lua) que sai do personagem e cresce junto com a rajada. A geometria
// é refeita todo quadro (raio, inclinação, espessura); o shader afina as pontas.
// Mistura normal (não soma luz): parece ar cortando, sem brilho.
const SEG = 40;
let slashMat = null;
export function slashMaterial() {
  return new THREE.ShaderMaterial({ name: 'lamina',
    uniforms: { uOpacity: { value: 1 }, uCore: { value: new THREE.Color(1, 1, 1) }, uEdge: { value: new THREE.Color(0.78, 0.86, 0.9) } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity; uniform vec3 uCore, uEdge;
      varying vec2 vUv;
      void main() {
        // pontas finas (meia-lua); a borda da frente (v = 1) é nítida, a de trás vira rastro
        float along = pow(sin(3.14159 * vUv.x), 1.4);
        float across = 1.0 - abs(vUv.y * 2.0 - 1.0);
        float core = pow(across, 5.0 * (1.2 - along));
        float a = along * (core * 0.85 + pow(across, 1.6) * 0.3) * smoothstep(0.0, 0.4, vUv.y + 0.1) * uOpacity;
        if (a < 0.004) discard;
        gl_FragColor = vec4(mix(uEdge, uCore, core), clamp(a, 0.0, 1.0));
      }`,
  });
}
function slashGeometry() {
  const geo = new THREE.BufferGeometry();
  const n = (SEG + 1) * 2;
  const uv = new Float32Array(n * 2), idx = [];
  for (let i = 0; i <= SEG; i++) {
    uv[i * 4] = i / SEG; uv[i * 4 + 1] = 0; uv[i * 4 + 2] = i / SEG; uv[i * 4 + 3] = 1;
    if (i < SEG) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

export function windPalm() {
  return {
    id: 'windpalm',
    name: 'Palma Cortante',
    icon: '🌬️',
    element: 'wind',
    slot: 2,
    settings: {
      power: 75,         // dano na vida perto do personagem
      edgeDamage: 0.15,  // dano na borda do raio (fração do dano de perto)
      cost: 22,          // essência gasta
      cooldown: 3,
      hideWeapon: true,  // guarda a arma da mão durante o poder
      range: 32,         // raio (m)
      angle: 80,         // abertura (graus); 360 = em volta do personagem
      speed: 95,         // velocidade da rajada (m/s)
      force: 34,         // empurrão (vento: arremessa longe)
      damage: 2.2,       // dano nas casas
      wind: 26,          // força na grama e nas árvores
      windHold: 0.35,    // quanto tempo a grama fica deitada antes de voltar (s)
      // aparência
      glow: 0,           // brilho (0 = nenhum; 1 = clarão, luz e riscos brilhantes)
      slashes: 9,        // lâminas de vento
      slashOpacity: 0.55,// quanto as lâminas aparecem
      slashWidth: 1,     // espessura das lâminas (x)
      slashSpeed: 1.1,   // velocidade das lâminas (x velocidade da rajada)
      particles: 1,      // ar, poeira e grama arrancada (x)
      // tempos da conjuração (s)
      windup: 0.34,      // abrindo os braços até a palma
      recoverTime: 0.5,  // segurando o empurrão e voltando
    },

    cast(ctx, s) {
      const { fx, player } = ctx;
      const headless = !!ctx.world.headless;
      const CLAP = Math.max(0.12, s.windup);
      const camDir = ctx.camera.getWorldDirection(new THREE.Vector3());
      camDir.y = 0;
      if (camDir.lengthSq() < 1e-4) camDir.set(Math.sin(player.facing), 0, Math.cos(player.facing));
      camDir.normalize();
      const face = Math.atan2(camDir.x, camDir.z);

      // mesma pose da Palma de Fogo: abre devagar, fecha com força e segura empurrando
      player.playAction({
        dur: CLAP + Math.max(0.15, s.recoverTime), face, lockMove: true,
        pose(m, t, w) {
          const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
          const SHUT = Math.min(0.09, CLAP * 0.3);
          const open = THREE.MathUtils.smoothstep(t, 0, CLAP - SHUT - 0.01);
          const shut = THREE.MathUtils.smoothstep(t, CLAP - SHUT, CLAP);
          const spread = 1.35 * open * (1 - shut) - 0.32 * shut;
          L(m.armL.rotation, 'x', -1.45 - 0.15 * shut);
          L(m.armR.rotation, 'x', -1.45 - 0.15 * shut);
          L(m.armL.rotation, 'z', -spread);
          L(m.armR.rotation, 'z', spread);
          L(m.torso.rotation, 'x', -0.18 * open * (1 - shut) + 0.32 * shut);
          L(m.legL.rotation, 'x', 0.35 * shut);
          L(m.legR.rotation, 'x', -0.3 * shut);
        },
      });

      const full = s.angle >= 359;                          // em volta do personagem
      const dir = camDir.clone();
      const half = full ? Math.PI : THREE.MathUtils.degToRad(s.angle / 2);
      const base = Math.atan2(dir.x, dir.z);
      const angleAt = () => base + rnd(-half, half);
      const origin = new THREE.Vector3();
      let t = 0, clapped = false, prevFront = 0, airAcc = 0, groundAcc = 0, grounded = true;
      const life = s.range / Math.max(1, s.speed) + 0.1;
      const tmp = new THREE.Vector3(), v = new THREE.Vector3();
      const Q = () => fx.settings.quality * s.particles;
      const glow = Math.max(0, s.glow);
      const STREAK = streakRamp(glow);

      // ---------- lâminas ----------
      const slashes = [];
      let slashLeft = 0, slashAcc = 0;
      function spawnSlash(first = false) {
        if (headless || s.slashOpacity <= 0) return;
        slashMat ||= slashMaterial();
        const geo = slashGeometry();
        const mesh = new THREE.Mesh(geo, slashMat.clone());
        mesh.frustumCulled = false;
        mesh.renderOrder = 7;
        ctx.scene.add(mesh);
        const span = full ? rnd(0.6, 1.4) : half * (first ? 1.9 : rnd(0.8, 1.7));
        slashes.push({
          mesh, geo,
          r: first ? 0.8 : rnd(0.6, 2),
          speed: s.speed * s.slashSpeed * (first ? 1.05 : rnd(0.85, 1.2)),
          mid: full ? rnd(0, TAU) : base + (first ? 0 : rnd(-half, half) * 0.55), span,
          tilt: first ? rnd(-0.06, 0.06) : rnd(-0.35, 0.35),       // lâmina inclinada (corte diagonal)
          y: first ? 0 : rnd(-0.7, grounded ? 1.4 : 1.1),           // altura em relação ao peito
          th: rnd(0.06, 0.12) * s.slashWidth * (first ? 1.4 : 1),
          op: first ? 1 : rnd(0.6, 1),
          age: 0,
        });
      }
      function updateSlashes(dt) {
        for (let i = slashes.length - 1; i >= 0; i--) {
          const sl = slashes[i];
          sl.age += dt;
          sl.r += sl.speed * dt;
          const k = sl.r / (s.range * 1.05);
          if (k >= 1) { ctx.scene.remove(sl.mesh); sl.geo.dispose(); slashes.splice(i, 1); continue; }
          const pos = sl.geo.attributes.position.array;
          const th = sl.th * (1 + sl.r * 0.035);           // a lâmina "abre" com a distância
          const back = Math.min(1.4, 0.3 + sl.r * 0.05);   // rastro: a borda de trás fica para trás
          for (let j = 0; j <= SEG; j++) {
            const u = j / SEG - 0.5;
            const a = sl.mid + u * sl.span;
            const sx = Math.sin(a), cz = Math.cos(a);
            const x = origin.x + sx * sl.r, z = origin.z + cz * sl.r;
            let y = origin.y + sl.y + u * 2 * sl.tilt * Math.min(sl.r, 12) * 0.35;
            if (grounded) y = Math.max(y, terrainHeight(x, z) + 0.12);
            pos[j * 6] = x - sx * back; pos[j * 6 + 1] = y - th; pos[j * 6 + 2] = z - cz * back;
            pos[j * 6 + 3] = x; pos[j * 6 + 4] = y + th; pos[j * 6 + 5] = z;
          }
          sl.geo.attributes.position.needsUpdate = true;
          sl.mesh.material.uniforms.uOpacity.value = s.slashOpacity * sl.op * Math.min(1, sl.age / 0.04) * (1 - k * k);
        }
      }

      let off = false;
      return {
        // ficou sem poderes enquanto preparava (powers/index.js sealLife): some sem disparar
        abort() { if (!clapped) off = true; },
        update(dt) {
          if (off) return false;
          t += dt;
          if (!clapped) {
            // ar girando nas mãos durante a abertura (fraco, sem brilho)
            if (!headless) {
              const hl = player.handPos('L'), hr = player.handPos('R');
              for (const h of [hl, hr]) for (let i = 0; i < 2 * Q(); i++) {
                v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
                fx.smoke.emit({ pos: h.clone().addScaledVector(v, 0.5), vel: v.clone().multiplyScalar(-1.5), life: 0.3, size: [0.25, 0.1], ramp: AIR, alpha: 0.18, drag: 1, ground: false });
              }
            }
            if (t < CLAP) return true;
            clapped = true;
            // a rajada sai do corpo (peito), não das mãos
            origin.copy(player.position);
            origin.y += 1.1;
            const airH = player.position.y - terrainHeight(player.position.x, player.position.z);
            grounded = airH < 3.5;
            const groundK = THREE.MathUtils.clamp(1 - (airH - 3) / 25, 0, 1); // no alto, a grama mal sente
            ctx.shake(1.4);
            // vento na grama e nas árvores: forte, rápido, e a grama fica deitada um tempinho
            if (groundK > 0) ctx.blast({ x: origin.x, z: origin.z, radius: s.range, strength: s.wind * groundK, speed: s.speed, duration: life + 0.4,
              ...(full ? {} : { dir, coneDeg: s.angle + 10 }), width: 6, hold: s.windHold });
            if (glow > 0 && !headless) {
              fx.flash(origin.clone().addScaledVector(dir, 1), 1.2 * glow, new THREE.Color(1.0, 1.4, 1.35).multiplyScalar(glow), 0.1);
              if (glow > 0.3) fx.light(origin.clone().addScaledVector(dir, 5), 0x9fe8d8, 30 * glow, 18, 0.25);
            }
            if (!headless) {
              // estouro de ar saindo do corpo
              for (let i = 0; i < 40 * Q(); i++) {
                const a = full ? rnd(0, TAU) : base + rnd(-half, half) * 0.9;
                v.set(Math.sin(a), rnd(-0.05, 0.25), Math.cos(a)).multiplyScalar(rnd(10, 22));
                fx.smoke.emit({ pos: origin.clone().add(tmp.set(rnd(-0.3, 0.3), rnd(-0.5, 0.4), rnd(-0.3, 0.3))), vel: v.clone(),
                  life: rnd(0.35, 0.7), size: [0.5, 2.2], ramp: AIR, alpha: 0.16, drag: 3.5, ground: false });
              }
              // poeira subindo em anel debaixo do personagem
              if (grounded) for (let i = 0; i < 24 * Q(); i++) {
                const a = full ? rnd(0, TAU) : base + rnd(-half, half) * 1.3;
                tmp.set(player.position.x + Math.sin(a) * rnd(0.3, 1.2), 0, player.position.z + Math.cos(a) * rnd(0.3, 1.2));
                tmp.y = terrainHeight(tmp.x, tmp.z) + 0.1;
                fx.smoke.emit({ pos: tmp.clone(), vel: new THREE.Vector3(Math.sin(a) * rnd(6, 14), rnd(0.5, 2), Math.cos(a) * rnd(6, 14)),
                  life: rnd(0.6, 1.2), size: [0.6, 2.5], ramp: DUST, alpha: 0.2, drag: 2.5, ground: false });
              }
            }
            // lâminas: uma grande na hora, as outras saindo logo depois
            spawnSlash(true);
            slashLeft = Math.max(0, Math.round(s.slashes) - 1);
            return true;
          }
          // rajada avançando
          const tw = t - CLAP;
          const front = Math.min(s.range, tw * s.speed);
          if (front > prevFront + 0.01) {
            // no ar: só atinge quem está na faixa de altura da rajada
            const vTol = grounded ? Infinity : 2.5 + (full ? 3 : Math.tan(Math.min(half, 1.2)) * front * 0.45);
            ctx.hit({ center: origin, radius: front, power: s.power, reach: s.range, minR: prevFront, force: s.force, damage: s.damage,
              ...(full ? {} : { dir, coneDeg: s.angle }), burn: false, element: 'wind', vTol, edge: THREE.MathUtils.clamp(s.edgeDamage, 0, 1) });
          }
          // novas lâminas (logo no começo: a rajada é rápida)
          if (slashLeft > 0) {
            slashAcc += dt * slashLeft / Math.max(0.04, life * 0.35);
            while (slashAcc >= 1 && slashLeft > 0) { slashAcc -= 1; slashLeft--; spawnSlash(); }
          }
          if (!headless) {
            updateSlashes(dt);
            const fade = 1 - front / s.range;
            if (front > prevFront + 0.01) {
              // riscos de ar na frente da rajada (aditivos, mas escuros: só com glow eles brilham)
              airAcc += dt * 900 * Q() * (0.3 + 0.7 * fade);
              while (airAcc >= 1) {
                airAcc -= 1;
                const a = angleAt(), r = Math.max(1, front - rnd(0, 3));
                const x = origin.x + Math.sin(a) * r, z = origin.z + Math.cos(a) * r;
                const y = grounded ? terrainHeight(x, z) + rnd(0.1, 2.5) : origin.y + rnd(-1.5, 1.5);
                tmp.set(x, y, z);
                v.set(Math.sin(a), 0, Math.cos(a)).multiplyScalar(s.speed * rnd(0.25, 0.5));
                fx.sparks.emit({ pos: tmp, vel: v, life: rnd(0.08, 0.2), size: [0.07, 0.02], ramp: STREAK, drag: 2, ground: false });
                // sopro branco suave (ar visível)
                if (Math.random() < 0.25) fx.smoke.emit({ pos: tmp.clone(), vel: v.clone().multiplyScalar(0.5), life: rnd(0.3, 0.6), size: [0.8, 2.6], ramp: AIR, alpha: 0.1, drag: 3, ground: false });
              }
              // no chão: grama arrancada e poeira por onde a rajada passa
              if (grounded) {
                groundAcc += dt * 420 * Q() * (0.25 + 0.75 * fade);
                while (groundAcc >= 1) {
                  groundAcc -= 1;
                  const a = angleAt(), r = rnd(prevFront, front);
                  tmp.set(origin.x + Math.sin(a) * r, 0, origin.z + Math.cos(a) * r);
                  tmp.y = terrainHeight(tmp.x, tmp.z) + 0.15;
                  v.set(Math.sin(a), 0, Math.cos(a)).multiplyScalar(rnd(8, 20)).add(new THREE.Vector3(0, rnd(2, 6), 0));
                  if (Math.random() < 0.6) fx.smoke.emit({ pos: tmp, vel: v, life: rnd(0.6, 1.3), size: [0.12, 0.08], ramp: GRASS, alpha: 0.9, drag: 1.2, buoyancy: -4, turbulence: 3, ground: true });
                  else fx.smoke.emit({ pos: tmp, vel: v.multiplyScalar(0.6), life: rnd(0.8, 1.6), size: [0.8, 3], ramp: DUST, alpha: 0.13, drag: 1.6, buoyancy: 0.4, turbulence: 2, ground: false });
                }
              }
            }
          }
          prevFront = front;
          return tw < life || slashes.length > 0;
        },
      };
    },
  };
}
