import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { RAMPS } from '../powers/particles.js';

// ---------------------------------------------------------------------------
// Efeitos soltos e emissores de partículas das cutscenes, feitos com os efeitos dos poderes (powers.fx).
//   fireEffect(powers, k, pos, to)        item da trilha 'fx' (campo kind: FX_KINDS em defaults.js)
//   const e = createEmitter(powers, k)    item da trilha 'particles';  e.update(dt, pos, frente)
// Nada aqui dá dano: é só visual.
// ---------------------------------------------------------------------------
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const hdr = (c, k = 2) => new THREE.Color(c).multiplyScalar(k); // acima de 1 = brilha (bloom)

export function fireEffect(powers, k, pos, to = null) {
  const fx = powers.fx, ctx = powers.ctx, R = k.radius, P = k.power;
  const g = terrainHeight(pos.x, pos.z);
  const floor = () => V(pos.x, Math.max(g, pos.y) + 0.15, pos.z);
  if (k.shake > 0) ctx.shake(k.shake, pos);
  switch (k.kind) {
    case 'explosion': powers.explosions.explode(pos, { radius: R, element: k.element, power: P }); break;
    case 'flash': fx.flash(pos, R, hdr(k.color, 2.5), k.time); break;
    case 'ring': fx.ring(floor(), R, k.time, hdr(k.color, 2)); break;
    case 'shell': fx.shell(pos, R, k.time, hdr(k.color, 1.6)); break;
    case 'implode': fx.shell(pos, R, k.time, hdr(k.color, 1.6), { implode: true }); break;
    case 'light': fx.light(pos, hdr(k.color, 1).getHex(), 120 * P, R * 4, k.time); break;
    case 'fire': fx.burn(pos, { duration: k.time, radius: R, height: R * 1.6, offY: 0, rate: Math.min(4, 0.6 + R * 0.5) }); break;
    case 'groundfire': ctx.groundFires(pos, R, Math.min(40, Math.round(4 + R * 1.5)), { duration: k.time }); break;
    case 'shock': fx.shock(pos, { duration: k.time, radius: R, height: R * 1.6, offY: 0 }); break;
    case 'electric': fx.electricBurst(pos, R, P); break;
    case 'bolt': if (to) fx.bolt(pos, to, { color: hdr(k.color, 3), width: 0.12 * P, glow: 5, dur: k.time, branches: 3 }); break;
    case 'sky': {
      const gp = V(pos.x, Math.max(g, pos.y), pos.z), top = gp.clone().add(V(rnd(-8, 8), 70, rnd(-8, 8)));
      for (let i = 0; i < 2; i++) fx.bolt(top, gp, { color: hdr(k.color, 3), width: 0.3 * P, glow: 6, dur: k.time, branches: 4, seg: 2 });
      fx.electricBurst(gp.clone().setY(gp.y + 0.3), R * 0.7, Math.min(2, P));
      fx.screenFlash(0.35, 0.25);
      break;
    }
    case 'arcs': fx.groundArcs(floor(), R, Math.round(4 + R)); break;
    case 'charge': fx.residualCharge(pos, k.time, R); break;
    case 'sparks': fx.sparkBurst(pos, 40 * P, 8 + 4 * P, 0.8); break;
    case 'scorch': fx.scorch(pos.x, pos.z, R, k.time > 1 ? k.time : undefined); break;
    case 'dust': {
      const p = floor(), n = Math.round(30 * P * fx.settings.quality);
      for (let i = 0; i < n; i++) {
        const a = rnd(0, Math.PI * 2), s = rnd(0.4, 1) * R * 1.4;
        fx.smoke.emit({ pos: p, vel: V(Math.cos(a) * s, rnd(0.3, 1.4), Math.sin(a) * s), life: rnd(1, 2.2), size: [rnd(0.4, 0.9), rnd(1.6, 3)], ramp: RAMPS.steam, alpha: 0.2, drag: 2.2, buoyancy: 0.4, turbulence: 1 });
      }
      break;
    }
    case 'bag': ctx.training?.nudge(pos, R, P); break;          // equipamentos de treino (src/training/)
    case 'striker': ctx.training?.demoStrike(pos, R); break;
    case 'wind': ctx.blast({ x: pos.x, z: pos.z, y: pos.y, radius: R, strength: 5 * P, speed: 40 }); break;
    default:
  }
}

const ramps = new Map(); // cores próprias: reaproveita (o sistema de partículas guarda cada rampa que vê)
function rampOf(k) {
  if (k.ramp !== 'custom') return RAMPS[k.ramp] || RAMPS.fire;
  const key = [k.c0, k.c1, k.c2, k.glow].join();
  if (!ramps.has(key)) {
    // muitas cores diferentes (arrastando o seletor no editor): recicla a mais antiga trocando as cores nela
    if (ramps.size >= 24) { const [old, r] = ramps.entries().next().value; ramps.delete(old); r.forEach((c, i) => c.set([k.c0, k.c1, k.c2][i]).multiplyScalar(k.glow)); ramps.set(key, r); } else ramps.set(key, [hdr(k.c0, k.glow), hdr(k.c1, k.glow), hdr(k.c2, k.glow)]);
  }
  return ramps.get(key);
}

export function createEmitter(powers, k) {
  let acc = 0, t = 0;
  const p = V(), vel = V(), fwd = V(0, 0, 1);
  return {
    update(dt, pos, facing = 0) {
      const fx = powers.fx, sys = fx[k.system] || fx.fire, ramp = rampOf(k);
      t += dt;
      acc += dt * k.rate * Math.max(0.05, fx.settings.quality);
      fwd.set(Math.sin(facing), 0, Math.cos(facing));
      let n = Math.min(400, Math.floor(acc));
      acc -= Math.floor(acc);
      while (n-- > 0) {
        const a = rnd(0, Math.PI * 2), A = k.area;
        p.copy(pos);
        const sp = k.speed * rnd(0.6, 1.1);
        switch (k.shape) {
          case 'cone':
            p.add(V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(A * 0.5));
            vel.set(rnd(-1, 1) * k.spread * 0.5, k.up, rnd(-1, 1) * k.spread * 0.5).addScaledVector(fwd, Math.max(0, 1 - Math.abs(k.up))).normalize().multiplyScalar(sp);
            break;
          case 'ring': p.x += Math.cos(a) * A; p.z += Math.sin(a) * A; vel.set(Math.cos(a) * k.spread, k.up, Math.sin(a) * k.spread).multiplyScalar(sp * 0.6); break;
          case 'rain': { const r = Math.sqrt(Math.random()) * A; p.x += Math.cos(a) * r; p.z += Math.sin(a) * r; vel.set(rnd(-0.1, 0.1) * k.spread, -1, rnd(-0.1, 0.1) * k.spread).multiplyScalar(sp); break; }
          case 'inward': {
            const d = V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
            p.addScaledVector(d, A); vel.copy(d).multiplyScalar(-A / Math.max(0.05, k.life));
            break;
          }
          case 'spiral': { const b = t * 6 + n * 2.1; p.x += Math.cos(b) * A; p.z += Math.sin(b) * A; vel.set(-Math.sin(b) * sp, k.up * sp, Math.cos(b) * sp); break; }
          default: {
            const d = V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
            p.addScaledVector(d, A * Math.cbrt(Math.random())); vel.copy(d).multiplyScalar(k.spread); vel.y += k.up; vel.multiplyScalar(sp * 0.7);
          }
        }
        sys.emit({ pos: p, vel, life: k.life * (k.shape === 'inward' ? 1 : rnd(0.7, 1.2)), size: [k.size0 * rnd(0.8, 1.2), k.size1 * rnd(0.8, 1.2)], ramp, alpha: k.alpha,
          drag: k.shape === 'inward' ? 0 : k.drag, buoyancy: k.shape === 'inward' ? 0 : k.buoy, turbulence: k.turb, ground: k.shape !== 'inward' });
      }
    },
  };
}
