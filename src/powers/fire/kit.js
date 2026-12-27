import * as THREE from 'three';
import { terrainHeight } from '../../terrain.js';
import { pushOut, topOf, solidAt } from '../../collision.js';
import { shotColliders } from '../../world/shield.js';
import { RAMPS } from '../particles.js';

// ---------------------------------------------------------------------------
// Kit das técnicas de fogo (reutilizável por qualquer técnica de fogo, ou de outro elemento).
//
//   family(base, tiers)        monta os 3 níveis de uma técnica: [def1, def2, def3]
//                              base = { key, name, icon, slot }; tiers = [{ name, icon, settings, cast }, ...]
//                              ids: fogo-<key>-1, fogo-<key>-2, fogo-<key>-3 (a árvore libera cada um)
//   flatDir(ctx)               direção da câmera no chão (normalizada)
//   pose(player, kind, opts)   poses prontas: 'throw', 'punch', 'heavy', 'slam', 'raise', 'sweep', 'dash'
//   isOwn(ctx)                 true = é o jogador deste navegador (só ele mexe no próprio corpo)
//   seeded(...números)         aleatório com semente: servidor e navegadores sorteiam igual
//   burst(ctx, at, s, opts)    explosão de fogo: visual + dano + chão queimado
//   orb(ctx, s, opts)          bola que voa e explode ao bater (com detonar pela rede)
//   foes(ctx, center, r)       seres vivos atingíveis perto de um ponto (nem quem lançou)
//   flames(fx, pos, n, size)   punhado de chamas num ponto
// ---------------------------------------------------------------------------
export const rnd = (a, b) => a + Math.random() * (b - a);
const _t = new THREE.Vector3();

export function family(base, tiers) {
  return tiers.map((t, i) => () => ({
    id: `fogo-${base.key}-${i + 1}`,
    family: 'fogo-' + base.key, tier: i + 1,
    element: 'fire', slot: base.slot,
    name: t.name, icon: t.icon || base.icon,
    settings: { hideWeapon: true, ...t.settings },
    cast: t.cast,
  }));
}

export function flatDir(ctx) {
  const d = ctx.camera.getWorldDirection(new THREE.Vector3());
  d.y = 0;
  if (d.lengthSq() < 1e-4) d.set(Math.sin(ctx.player.facing || 0), 0, Math.cos(ctx.player.facing || 0));
  return d.normalize();
}

export const isOwn = (ctx) => !!ctx.self && ctx.self === ctx.world.playerLife;

// poses simples (o modelo importado toca a animação escolhida no editor por cima)
export function pose(player, kind, { dur = 0.6, at = 0.3, face, lockMove = false, drive = null } = {}) {
  const S = THREE.MathUtils.smoothstep;
  const P = {
    throw: (m, t, L) => { const k = S(t, at - 0.05, at + 0.08); L(m.armR.rotation, 'x', -2.5 + k); L(m.armR.rotation, 'z', 0.35 - k * 0.3); L(m.torso.rotation, 'y', -0.35 + k * 0.6); L(m.torso.rotation, 'x', -0.08 + k * 0.25); },
    punch: (m, t, L) => { const k = S(t, at - 0.06, at); L(m.armR.rotation, 'x', -0.6 - k * 1.0); L(m.armL.rotation, 'x', -0.9); L(m.torso.rotation, 'y', 0.3 - k * 0.7); },
    heavy: (m, t, L) => { const w = S(t, 0, at * 0.8), k = S(t, at - 0.06, at); L(m.armR.rotation, 'x', -0.3 + w * 0.9 - k * 2.6); L(m.armR.rotation, 'z', 0.5 * w * (1 - k)); L(m.torso.rotation, 'y', 0.7 * w - k * 1.4); L(m.torso.rotation, 'x', 0.2 * k); L(m.legL.rotation, 'x', -0.5 * k); L(m.legR.rotation, 'x', 0.4 * k); },
    slam: (m, t, L) => { const k = S(t, at - 0.08, at); L(m.armL.rotation, 'x', -2.6 + k * 2.2); L(m.armR.rotation, 'x', -2.6 + k * 2.2); L(m.torso.rotation, 'x', -0.2 + k * 0.6); },
    raise: (m, t, L) => { const k = S(t, 0, at); L(m.armL.rotation, 'x', -1.2 - k * 1.5); L(m.armR.rotation, 'x', -1.2 - k * 1.5); L(m.armL.rotation, 'z', -0.4 * k); L(m.armR.rotation, 'z', 0.4 * k); },
    sweep: (m, t, L) => { const k = S(t, at - 0.08, at + 0.05); L(m.armR.rotation, 'x', -1.4); L(m.armR.rotation, 'z', 1.2 - k * 2.2); L(m.torso.rotation, 'y', -0.6 + k * 1.2); },
    dash: (m, t, L) => { L(m.torso.rotation, 'x', 0.55); L(m.armL.rotation, 'x', 0.7); L(m.armR.rotation, 'x', 0.7); L(m.legL.rotation, 'x', -0.4); L(m.legR.rotation, 'x', 0.5); },
  }[kind];
  player.playAction({ dur, face, lockMove, drive, pose(m, t, w) { P(m, t, (o, k, v) => { o[k] += (v - o[k]) * w; }); } });
}

// aleatório com semente (mulberry32): mesmo resultado em todo lugar com a mesma semente
export function seeded(...nums) {
  let h = 2166136261 >>> 0;
  for (const n of nums) { h ^= Math.round(n * 10) | 0; h = Math.imul(h, 16777619) >>> 0; }
  return () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let x = h;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function flames(fx, pos, n = 6, size = 1, up = 3) {
  const q = fx.settings.quality || 0;
  for (let i = 0; i < n * q; i++) {
    fx.fire.emit({ pos: _t.copy(pos).add({ x: rnd(-0.4, 0.4) * size, y: rnd(0, 0.5) * size, z: rnd(-0.4, 0.4) * size }),
      vel: new THREE.Vector3(rnd(-1, 1), rnd(1, up), rnd(-1, 1)), life: rnd(0.3, 0.7), size: [size * rnd(0.8, 1.4), size * 0.3],
      ramp: Math.random() < 0.3 ? RAMPS.fireHot : RAMPS.fire, alpha: 0.5, drag: 2, buoyancy: 3, turbulence: 3 });
  }
}

// seres vivos atingíveis perto de um ponto (sem quem lançou e sem os poupados)
export function foes(ctx, center, r) {
  const out = [], h = ctx.world.health;
  if (!h) return out;
  for (const e of h.entities) {
    if (e === ctx.self || !e.alive || !e.active() || e.safe || ctx.spare?.(e)) continue;
    if (!ctx.self && e.kind === 'player') continue;
    const d = Math.hypot(e.pos.x - center.x, e.pos.y + e.height * 0.5 - center.y, e.pos.z - center.z) - e.radius;
    if (d <= r) out.push(e);
  }
  return out;
}

// Explosão de fogo num ponto: s.power (dano), s.radius, s.force, s.damage (casas), s.burnTime
//   opts: { big: usa a explosão completa (clarão, onda, fumaça), scorch, fires: focos no chão, shake, hit: false = só o visual }
export function burst(ctx, at, s, { radius = s.radius, power = s.power, big = true, scorch = true, fires = 4, shake = 1, dir = null, coneDeg = null, hit = true } = {}) {
  const { fx } = ctx;
  if (big) ctx.explode(at, { radius, element: 'fire' });
  else {
    fx.flash(at, radius * 0.6, new THREE.Color(6, 2.6, 0.7), 0.2);
    fx.ring(at, radius, 0.35);
    flames(fx, at, 14, radius * 0.35, 5);
  }
  if (hit) ctx.hit({ center: at, radius, power, force: s.force ?? 10, damage: s.damage ?? 0.5, burnTime: s.burnTime ?? 5, sphere: true, dir, coneDeg });
  if (shake) ctx.shake(shake * Math.min(2.5, radius / 6), at);
  const gr = ctx.groundReach(at, radius * 0.9);
  if (scorch && gr > 0.8) {
    ctx.scorch(at.x, at.z, gr);
    if (fires) ctx.groundFires(at, gr, fires, { duration: s.burnTime ?? 5 });
  }
}

// ---------- bola de fogo que voa ----------
// opts: { from, aim, size, speed, gravity, maxTime, homing, onBoom(at), charge, color }
//   bola.detonate()  explode onde está (ex.: tecla de novo)
// No multiplayer o servidor manda onde explodiu (ctx.net) e os navegadores explodem lá também.
const orbGeo = new THREE.SphereGeometry(1, 20, 14);
export function orb(ctx, s, { from, aim, size = 0.4, speed = 40, gravity = 2.5, maxTime = 4, charge = 0, onBoom, follow = null, trail = 1 }) {
  const { fx } = ctx;
  const core = new THREE.Mesh(orbGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5, 1.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  const halo = new THREE.Mesh(orbGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.8, 0.1), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
  core.renderOrder = halo.renderOrder = 6;
  ctx.scene.add(core, halo);
  const pos = from.clone(), vel = new THREE.Vector3(), prev = new THREE.Vector3(), tmp = new THREE.Vector3();
  const light = fx.light(pos, 0xff7a28, 40 + size * 40, 10 + size * 10, 99, pos);
  let t = 0, flying = charge <= 0, flyT = 0, acc = 0, traveled = 0, done = false;
  const launch = () => {
    const dir = aim.clone().sub(pos);
    const tt = dir.length() / speed;
    dir.normalize().multiplyScalar(speed);
    dir.y += 0.5 * gravity * tt; // compensa a queda para acertar o ponto mirado
    vel.copy(dir);
    flying = true;
  };
  if (flying) launch();

  function collides(p) {
    const g = terrainHeight(p.x, p.z);
    if (p.y < g + size * 0.5) { p.y = Math.max(p.y, g + 0.3); return true; }
    if (traveled < 1.5) return false;
    for (const c of shotColliders(ctx.world.colliders, p.x, p.z, 1.5 + size)) {
      if (c === ctx.player.selfCollider || !solidAt(c, p.y)) continue;
      tmp.copy(p);
      if (pushOut(tmp, size * 0.6, c)) return true;
    }
    return foes(ctx, p, size * 0.8 + 0.3).length > 0;
  }
  function boom(at, fromNet = false) {
    if (done) return;
    done = true;
    ctx.scene.remove(core, halo);
    if (light) light.t = light.dur;
    if (!fromNet) ctx.net({ b: at.toArray().map((x) => +x.toFixed(2)) });
    if (ctx.impact) ctx.impact(vel.clone(), () => onBoom(at)); else onBoom(at); // tudo do impacto segue a velocidade da bola
  }
  return {
    get done() { return done; }, pos,
    detonate() { if (!done) boom(pos.clone()); },
    onNet(d) { if (Array.isArray(d?.b)) boom(new THREE.Vector3(...d.b), true); },
    update(dt) {
      if (done) return false;
      t += dt;
      if (!flying) {
        if (follow) follow(pos);
        const k = Math.min(1, t / charge);
        core.scale.setScalar(size * (0.3 + 0.7 * k));
        halo.scale.setScalar(size * (0.6 + 1.4 * k));
        flames(fx, pos, 2, size * 1.2, 2);
        if (t >= charge) launch();
      } else {
        flyT += dt;
        prev.copy(pos);
        vel.y -= gravity * dt;
        const steps = Math.max(1, Math.ceil((vel.length() * dt) / 0.8));
        for (let i = 1; i <= steps; i++) {
          tmp.copy(prev).addScaledVector(vel, dt * i / steps);
          if (collides(tmp)) { boom(tmp.clone()); return false; }
        }
        pos.addScaledVector(vel, dt);
        traveled += vel.length() * dt;
        if (flyT > maxTime) { boom(pos.clone()); return false; }
        acc += dt * 120 * trail * (fx.settings.quality || 0) * Math.min(3, 0.6 + size);
        while (acc >= 1) {
          acc -= 1;
          const p = prev.clone().lerp(pos, Math.random()).add(new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(size * 0.7));
          fx.fire.emit({ pos: p, vel: vel.clone().multiplyScalar(-0.08).add(new THREE.Vector3(rnd(-1, 1), rnd(0, 2), rnd(-1, 1))),
            life: rnd(0.25, 0.55), size: [size * rnd(2, 3), size * 0.5], ramp: RAMPS.fireHot, alpha: 0.55, drag: 2, buoyancy: 2, turbulence: 3 });
          if (Math.random() < 0.15) fx.smoke.emit({ pos: p, vel: new THREE.Vector3(0, 1, 0), life: rnd(1, 2), size: [size * 2, size * 6], ramp: RAMPS.smoke, alpha: 0.25, drag: 1, buoyancy: 1, turbulence: 1 });
          if (Math.random() < 0.12) fx.embers.emit({ pos: p, vel: new THREE.Vector3(rnd(-3, 3), rnd(-1, 3), rnd(-3, 3)), life: rnd(0.5, 1.2), size: [0.09, 0.03], ramp: RAMPS.ember, drag: 1, buoyancy: -4 });
        }
        const pulse = 1 + Math.sin(t * 40) * 0.08;
        core.scale.setScalar(size * pulse);
        halo.scale.setScalar(size * 2 * pulse);
      }
      core.position.copy(pos);
      halo.position.copy(pos);
      return true;
    },
  };
}
