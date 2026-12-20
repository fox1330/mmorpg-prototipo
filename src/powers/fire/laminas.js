import * as THREE from 'three';
import { terrainHeight } from '../../terrain.js';
import { family, pose, flames, foes, rnd } from './kit.js';
import { RAMPS } from '../particles.js';

// ---------------------------------------------------------------------------
// 5. Lâminas de Fogo (tecla 5): ataque de precisão.
//   Nv 1 Corte Flamejante        uma lâmina de fogo lançada no alvo
//   Nv 2 Lâminas Incandescentes  três lâminas seguidas, cada uma num alvo diferente (se houver)
//   Nv 3 Tempestade de Lâminas   várias lâminas giram em volta e depois perseguem os inimigos perto
// Cada lâmina some no primeiro ser que acerta (ou no chão/parede, ou no fim do alcance).
// ---------------------------------------------------------------------------
const bladeGeo = new THREE.TorusGeometry(1, 0.09, 4, 18, Math.PI * 0.75).rotateZ(-Math.PI * 0.375).rotateX(Math.PI / 2);
const center = (e) => new THREE.Vector3(e.pos.x, e.pos.y + e.height * 0.5, e.pos.z);

function makeBlade(ctx, s, from, dir) {
  const { fx } = ctx;
  const m = new THREE.Mesh(bladeGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 2.2, 0.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  m.renderOrder = 6;
  m.scale.setScalar(s.size);
  ctx.scene.add(m);
  const pos = from.clone(), vel = dir.clone().normalize().multiplyScalar(s.speed);
  let traveled = 0, done = false, target = null, wait = 0;
  const kill = () => { done = true; ctx.scene.remove(m); };
  return {
    get done() { return done; }, pos,
    set target(e) { target = e; }, get target() { return target; },
    set wait(v) { wait = v; },
    vel,
    update(dt, orbit = null) {
      if (done) return false;
      if (wait > 0) { // ainda girando em volta do corpo
        wait -= dt;
        if (orbit) { orbit(pos, vel); }
      } else {
        if (target && target.alive) {
          // persegue: vira para o alvo
          const want = center(target).sub(pos).normalize().multiplyScalar(s.speed);
          vel.lerp(want, Math.min(1, dt * s.homing)).setLength(s.speed);
        }
        pos.addScaledVector(vel, dt);
        traveled += s.speed * dt;
        const hitE = foes(ctx, pos, s.size * 0.7 + 0.3)[0];
        if (hitE || pos.y < terrainHeight(pos.x, pos.z) + 0.1 || traveled > s.range) {
          const at = pos.clone();
          ctx.hit({ center: at, radius: s.size * 0.9 + 0.4, power: s.power, force: s.force, damage: s.damage, burnTime: s.burnTime, sphere: true, dir: vel.clone().setY(0).normalize() });
          fx.flash(at, 0.9, new THREE.Color(6, 2.2, 0.5), 0.14);
          flames(fx, at, 8, 0.6, 3);
          kill();
          return false;
        }
      }
      m.position.copy(pos);
      m.lookAt(pos.x + vel.x, pos.y + vel.y, pos.z + vel.z);
      if (Math.random() < 0.8 * (fx.settings.quality || 0)) {
        fx.fire.emit({ pos: pos.clone().add({ x: rnd(-0.3, 0.3) * s.size, y: rnd(-0.1, 0.1), z: rnd(-0.3, 0.3) * s.size }), vel: vel.clone().multiplyScalar(-0.05),
          life: rnd(0.15, 0.3), size: [s.size * 0.7, 0.1], ramp: RAMPS.fireHot, alpha: 0.5, drag: 3 });
      }
      return true;
    },
  };
}

// alvos na frente (cone), do mais perto para o mais longe
function frontFoes(ctx, from, dir, range, coneDeg = 70) {
  const c = Math.cos(THREE.MathUtils.degToRad(coneDeg / 2));
  return foes(ctx, from, range)
    .map((e) => { const v = center(e).sub(from); const d = v.length(); return { e, d, ok: d < 1 || v.normalize().dot(dir) >= c }; })
    .filter((x) => x.ok).sort((a, b) => a.d - b.d).map((x) => x.e);
}

function aimDir(ctx, from) { return ctx.aim().sub(from).normalize(); }

function volley(ctx, s, n) {
  const { player } = ctx;
  const from0 = player.position.clone().setY(player.position.y + 1.3);
  const dir0 = aimDir(ctx, from0);
  pose(player, 'sweep', { dur: 0.35 + (n - 1) * s.every, at: 0.15, face: Math.atan2(dir0.x, dir0.z) });
  const targets = n > 1 ? frontFoes(ctx, from0, new THREE.Vector3(dir0.x, 0, dir0.z).normalize(), s.range) : [];
  const blades = [];
  let t = 0, shot = 0;
  return {
    update(dt) {
      t += dt;
      while (shot < n && t >= 0.12 + shot * s.every) {
        const from = player.position.clone().setY(player.position.y + 1.3);
        let dir = aimDir(ctx, from);
        const e = targets[shot % Math.max(1, targets.length)];
        if (e && e.alive) dir = center(e).sub(from).normalize();
        else if (n > 1) dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), (shot - (n - 1) / 2) * 0.14);
        const b = makeBlade(ctx, s, from, dir);
        if (e && e.alive) b.target = e;
        blades.push(b);
        shot++;
      }
      for (let i = blades.length - 1; i >= 0; i--) if (!blades[i].update(dt)) blades.splice(i, 1);
      return shot < n || blades.length > 0;
    },
  };
}

function storm(ctx, s) {
  const { player } = ctx;
  const n = Math.max(1, Math.round(s.count));
  pose(player, 'raise', { dur: s.orbit + 0.3, at: 0.3 });
  const blades = [];
  for (let i = 0; i < n; i++) {
    const b = makeBlade(ctx, s, player.position.clone().setY(player.position.y + 1.3), new THREE.Vector3(1, 0, 0));
    b.wait = s.orbit + i * 0.06;
    blades.push({ b, a: (i / n) * Math.PI * 2 });
  }
  let t = 0, assigned = false;
  return {
    update(dt) {
      t += dt;
      if (!assigned && t >= s.orbit) {
        // cada lâmina escolhe um inimigo perto (revezando); sem ninguém, vai para fora
        assigned = true;
        const list = foes(ctx, player.position, s.seek).sort((a, b) => a.pos.distanceTo(player.position) - b.pos.distanceTo(player.position));
        blades.forEach((x, i) => {
          if (list.length) x.b.target = list[i % list.length];
          x.b.vel.set(Math.sin(x.a), 0.25, Math.cos(x.a)).setLength(s.speed);
        });
      }
      for (let i = blades.length - 1; i >= 0; i--) {
        const x = blades[i];
        const alive = x.b.update(dt, (pos, vel) => {
          const a = x.a + t * 7;
          pos.set(player.position.x + Math.sin(a) * s.ring, player.position.y + 1.3 + Math.sin(t * 5 + x.a) * 0.3, player.position.z + Math.cos(a) * s.ring);
          vel.set(Math.cos(a), 0, -Math.sin(a));
        });
        if (!alive) blades.splice(i, 1);
      }
      return blades.length > 0;
    },
  };
}

export const [laminas1, laminas2, laminas3] = family({ key: 'laminas', slot: 5, icon: '🗡️' }, [
  {
    name: 'Corte Flamejante',
    settings: { power: 48, size: 0.9, speed: 55, range: 45, force: 8, damage: 0.4, burnTime: 3, homing: 0, every: 0, cost: 10, cooldown: 1 },
    cast: (ctx, s) => volley(ctx, s, 1),
  },
  {
    name: 'Lâminas Incandescentes', icon: '⚔️',
    settings: { power: 46, size: 1, speed: 58, range: 50, force: 9, damage: 0.4, burnTime: 4, homing: 3, every: 0.16, cost: 20, cooldown: 3 },
    cast: (ctx, s) => volley(ctx, s, 3),
  },
  {
    name: 'Tempestade de Lâminas', icon: '🌪️',
    settings: { power: 45, size: 0.9, speed: 40, range: 70, force: 8, damage: 0.4, burnTime: 4, homing: 5, count: 10, orbit: 0.9, ring: 2.4, seek: 32, cost: 42, cooldown: 12 },
    cast: (ctx, s) => storm(ctx, s),
  },
]);
