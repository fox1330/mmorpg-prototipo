import * as THREE from 'three';
import { addBarrier, removeBarrier } from '../barrier.js';
import * as L from '../cosmic/look.js';

// ---------------------------------------------------------------------------
// kind 'orbit': Órbita Celestial. Anéis de energia e esferas negras giram em volta de quem lançou, que
// continua livre para andar e lutar. Quem chega perto leva dano (power por segundo, menos na borda) e
// quem encosta numa esfera leva a pancada dela (burst e empurrão). As esferas param projéteis (barrier.js):
// cada uma aguenta um e volta depois de blockTime s.
//   radius raio da órbita · count esferas · speed velocidade delas (graus/s) · orbitY altura · duration
// Rede: nada além do lançamento (as esferas andam pelo tempo); { r: 1 } acabou antes
// ---------------------------------------------------------------------------
const OUT = 0.5, TICK = 0.4;

function makeLook(g) {
  const rnd = L.seq(37), list = [], rockList = [];
  // planos dos anéis: poucos grandes e bem inclinados, vários fios em volta de cada um
  const planes = [[1, 0.02, 0.3, 0.5], [0.82, 0.05, 0.26, 0.75], [0.64, 0.0, 0.34, 0.25], [1.1, -0.04, 0.24, 0.6], [0.9, 0.06, -0.16, 1.9]];
  for (const [r, y, tilt, yaw] of planes) {
    list.push({ at: L.ring(r, y, tilt, yaw), width: 0.028, speed: 0.55 + rnd() * 0.3, gain: 1.5, n: 150 });
    for (let i = 0; i < 5; i++) list.push({ at: L.ring(r * (0.93 + rnd() * 0.12), y + (rnd() - 0.5) * 0.03, tilt + (rnd() - 0.5) * 0.05, yaw + (rnd() - 0.5) * 0.1, 0.15), width: 0.006 + rnd() * 0.014, speed: 0.35 + rnd() * 0.6, gain: 0.35 + rnd() * 0.4, n: 120 });
    // destroços escuros presos no anel
    const c = Math.cos(yaw), q = Math.sin(yaw), u = [c, 0, -q], v = [Math.cos(tilt) * q, Math.sin(tilt), Math.cos(tilt) * c];
    for (let i = 0; i < 10; i++) rockList.push({ u, v, r: r * (0.94 + rnd() * 0.13), a: rnd() * L.TAU, spin: 0.9 + rnd() * 0.5, y: y + (rnd() - 0.5) * 0.05, size: 0.05 + rnd() * rnd() * 0.2, sx: 1 + rnd() * 1.3, sy: 0.4 + rnd() * 0.5 });
  }
  const funnel = [];
  for (let i = 0; i < 12; i++) {
    const a0 = (i / 12) * L.TAU + rnd() * 0.5, R0 = 0.42 + rnd() * 0.34, y0 = 0.42 + rnd() * 0.22, turn = 0.55 + rnd() * 0.6;
    funnel.push({ open: true, at: (u, o) => { const r = R0 * Math.pow(1 - u, 1.9) + 0.012, a = a0 + turn * u * L.TAU * 0.6; return o.set(Math.cos(a) * r, y0 * Math.pow(1 - u, 1.15), Math.sin(a) * r); }, width: 0.012 + rnd() * 0.03, speed: 0.7 + rnd() * 0.6, spin: 1.5, gain: 0.5 + rnd() * 0.4, n: 60 });
  }
  const o = { rings: L.strands(list), funnel: L.strands(funnel), rocks: L.rocks(rockList), beam: L.shafts({ n: 3, center: true, seed: 11 }), floor: L.groundRings({ n: 3, r0: 0.12, r1: 0.9, width: 0.008, core: 14, spin: 0.9 }), balls: [] };
  for (let i = 0; i < 8; i++) { const p = L.planet(); o.balls.push(p); g.add(p); }
  g.add(o.floor, o.rocks, o.rings, o.funnel, o.beam);
  return o;
}

export function orbitKind(P) {
  const { def, ctx, s, body, vis, mirror } = P;
  const H = ctx.world.health, N = Math.max(1, Math.min(8, Math.round(s.count)));
  const c = new THREE.Vector3(), mid = new THREE.Vector3(), tmp = new THREE.Vector3();
  const balls = Array.from({ length: N }, (_, i) => ({ i, p: new THREE.Vector3(), down: 0, flash: 0, size: i === 0 ? 1 : 0.34 + 0.16 * ((i * 7) % 3) / 2, r: 1 - 0.07 * (i % 3), y: [0.16, 0.02, -0.12, 0.09, -0.05][i % 5], hit: new Map() }));
  let started = false, released = false, life = 0, fade = 0, set = null, glow = null, bar = null, tickT = 0, windT = 0;

  const place = () => c.set(body.position.x, body.position.y, body.position.z);
  function ballPos(b) {
    const a = (b.i / N) * L.TAU + life * THREE.MathUtils.degToRad(s.speed) * (1 - 0.12 * (b.i % 3));
    const R = s.radius * b.r * (0.3 + 0.7 * fade);
    return b.p.set(c.x + Math.cos(a) * R, c.y + s.orbitY + Math.sin(a * 1 + b.i * 1.9) * s.radius * 0.17 + b.y * s.radius * 0.5, c.z + Math.sin(a) * R);
  }
  function begin() {
    started = true;
    P.handOff(); place();
    glow = P.light(mid.copy(c).setY(c.y + 1.8), def.lightPower, s.radius * 3.5, 999, mid);
    if (vis) { set = L.takeSet('orbit', makeLook, L.colorsOf(def.shader)); ctx.scene.add(set.group); }
    bar = addBarrier(ctx.world.colliders, { owner: ctx.self, body, center: c, r: s.radius, uses: () => (released ? 0 : balls.reduce((n, b) => n + (b.down <= 0), 0)),
      onBlock(p) {
        // a esfera livre mais perto entra na frente do golpe
        let best = null, bd = 1e9;
        for (const b of balls) if (b.down <= 0) { const d = b.p.distanceToSquared(p); if (d < bd) { bd = d; best = b; } }
        if (!best) return;
        best.down = s.blockTime; best.flash = 1;
        P.fire('wall', tmp.copy(p)); P.burst('impact', tmp.copy(p), 0.4);
        if (vis) ctx.fx.flash?.(tmp.copy(p), 1.6, new THREE.Color(def.light).multiplyScalar(2), 0.2);
      } });
    P.burst('impact', mid, 1);
    ctx.shake(s.shake, c);
    ctx.blast({ x: c.x, y: c.y + 1, z: c.z, radius: s.radius * 2.2, strength: s.wind, speed: 26, duration: 0.8, width: 5 });
  }
  function stop() {
    if (released) return;
    released = true;
    if (!mirror) ctx.net({ r: 1 });
    P.fire('timeout', c);
  }
  function hurt(dt) {
    const tick = (tickT += dt) >= TICK;
    if (tick) tickT -= TICK;
    if (!H) return;
    for (const e of H.entities) {
      if (e === ctx.self || !e.alive || e.safe || (e.active && !e.active()) || P.skips(e)) continue;
      const er = e.radius || 0.4, dx = e.pos.x - c.x, dz = e.pos.z - c.z, d = Math.hypot(dx, dz) - er;
      if (d > s.radius + 1.2 || Math.abs(e.pos.y - c.y) > s.orbitY + 3) continue;
      if (tick && d < s.radius + 0.4) {
        const k = 1 - (1 - s.edgeDamage) * Math.max(0, d / s.radius);
        if (P.damage(e, s.power * TICK * k, { element: P.element, dk: 1 })?.killed) { P.fire('kill', tmp.set(e.pos.x, e.pos.y + 1, e.pos.z)); continue; }
        P.fire('hit', tmp.set(e.pos.x, e.pos.y + 1, e.pos.z));
      }
      // encostou numa esfera (as esferas varrem a altura do corpo)
      for (const b of balls) {
        const br = s.size * b.size + er + 0.35;
        if (Math.hypot(e.pos.x - b.p.x, e.pos.z - b.p.z) > br || b.p.y - s.size * b.size > e.pos.y + (e.height || 1.8) + 0.6) continue;
        if (life - (b.hit.get(e) ?? -9) < 0.8) continue;
        b.hit.set(e, life); b.flash = Math.max(b.flash, 0.7);
        if (P.damage(e, s.burst * P.dmgK(), { element: P.element, dk: 1 })?.killed) break;
        const held = H.poise?.hit(e, s.burst, ctx.self) === 'held', l = Math.hypot(dx, dz) || 1;
        if (!held && s.force > 0) e.knock?.(dx / l * s.force, 2 + s.force * 0.25, dz / l * s.force);
        P.burst('impact', tmp.set(e.pos.x, e.pos.y + 1, e.pos.z), 0.25);
        break;
      }
    }
  }
  return {
    liveAim: () => false,
    point: () => c,
    onNet(d) { if (mirror && d.r) stop(); },
    step(dt) {
      if (!started) { if (P.charging(dt)) return true; begin(); }
      life += dt;
      place();
      if (!released) {
        fade = Math.min(1, fade + dt / 0.45);
        if (!mirror && (life >= s.duration || (ctx.self && !ctx.self.alive) || ctx.self?.safe)) stop();
        else if (mirror && life > s.duration + 1) stop();
      } else fade = Math.max(0, fade - dt / OUT);
      for (const b of balls) { b.down = Math.max(0, b.down - dt); b.flash = Math.max(0, b.flash - dt * 2.5); ballPos(b); }
      if (!released && !mirror) hurt(dt);
      mid.copy(c).setY(c.y + s.orbitY);
      if (glow) glow.peak = def.lightPower * fade;
      if (vis && set) {
        const R = s.radius * (0.35 + 0.65 * fade);
        L.tickSet(set, dt, fade);
        const gy = P.ground(c.x, c.z), cv = ctx.viewCamera || ctx.camera;
        set.floor.lay(c.x, c.z, R * 0.62, P.ground);
        for (const m of [set.rings, set.rocks]) m.position.copy(mid);
        set.rings.scale.setScalar(R); set.rings.material.uniforms.uW.value = s.radius; set.rings.rotation.y = life * 0.35;
        set.rocks.rotation.y = life * 0.35; set.rocks.material.uniforms.uR.value = R; set.rocks.material.uniforms.uH.value = R;
        set.funnel.position.set(c.x, gy + 0.05, c.z); set.funnel.scale.setScalar(R); set.funnel.material.uniforms.uW.value = s.radius; set.funnel.material.uniforms.uFade.value = fade * 0.7;
        set.beam.position.set(c.x, gy, c.z); set.beam.material.uniforms.uH.value = 6 * fade; set.beam.material.uniforms.uFade.value = fade * 0.55; set.beam.material.uniforms.uFlow.value = -1.5;
        set.balls.forEach((m, i) => {
          const b = balls[i];
          m.visible = !!b;
          if (!b) return;
          m.position.copy(b.p);
          const back = b.down > 0 ? THREE.MathUtils.smoothstep(1 - b.down / Math.max(0.1, s.blockTime), 0.55, 1) : 1; // parou um golpe: some e se refaz
          const dc = cv.position.distanceTo(b.p), near = 0.3 + 0.7 * THREE.MathUtils.smoothstep(dc, 2.5, 8); // passando perto da câmera encolhe, para não tapar a luta
          m.scale.setScalar(Math.max(0.001, near * s.size * b.size * fade * (0.18 + 0.82 * back) * (1 + b.flash * 0.35)));
          m.rotation.y = life * 0.6;
          m.material.uniforms.uFlash.value = b.flash; m.userData.halo.material.uniforms.uFlash.value = b.flash;
        });
      }
      if (!released) {
        P.mark(mid, 1);
        P.stream('trail', dt * fade, mid, null);
        if ((windT -= dt) <= 0 && s.wind > 0) { windT = 0.6; ctx.blast({ x: c.x, y: c.y + 1, z: c.z, radius: s.radius * 1.8, strength: s.wind * 0.35, speed: 24, duration: 0.5, width: 4 }); }
      }
      return !(released && fade <= 0);
    },
    end() {
      if (bar) removeBarrier(ctx.world.colliders, bar);
      if (glow) glow.t = glow.dur;
      if (set) { L.giveSet(set, ctx.scene); set = null; }
    },
  };
}
