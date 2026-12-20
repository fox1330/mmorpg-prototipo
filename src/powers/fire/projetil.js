import { family, orb, burst, pose } from './kit.js';

// ---------------------------------------------------------------------------
// 1. Projétil Flamejante (tecla 1): ataque à distância.
//   Nv 1 Bola de Fogo        esfera pequena que acerta um alvo
//   Nv 2 Bola Explosiva      explode ao bater, dano numa área pequena
//   Nv 3 Sol Incandescente   esfera enorme e lenta; aperte a tecla de novo para detonar antes
// ---------------------------------------------------------------------------
function throwOrb(ctx, s, { big = false, sun = false } = {}) {
  const { player } = ctx;
  const aim = ctx.aim();
  const cam = ctx.camera.getWorldDirection(ctx.player.position.clone());
  pose(player, sun ? 'raise' : 'throw', { dur: s.charge + 0.32, at: s.charge, face: Math.atan2(cam.x, cam.z), lockMove: sun });
  const from = sun ? player.position.clone().setY(player.position.y + 3.2) : player.handPos('R');
  const b = orb(ctx, s, {
    from, aim, size: s.size, speed: s.speed, gravity: s.gravity, maxTime: s.maxTime, charge: s.charge,
    follow: (p) => (sun ? p.copy(player.position).setY(player.position.y + 3.2) : player.handPos('R', p).setY(p.y + 0.15)),
    onBoom: (at) => burst(ctx, at, s, { big, fires: big ? 6 : 0, shake: big ? 1.2 : 0.3, scorch: big }),
  });
  return { update: (dt) => b.update(dt), onNet: (d) => b.onNet(d), recast: sun ? () => b.detonate() : undefined };
}

export const [projetil1, projetil2, projetil3] = family({ key: 'projetil', slot: 1, icon: '🔥' }, [
  {
    name: 'Bola de Fogo',
    settings: { power: 38, cost: 8, cooldown: 0.7, speed: 46, gravity: 2, size: 0.32, radius: 1.6, force: 6, damage: 0.2, burnTime: 3, maxTime: 3, charge: 0.22 },
    cast: (ctx, s) => throwOrb(ctx, s),
  },
  {
    name: 'Bola Explosiva', icon: '💥',
    settings: { power: 62, cost: 14, cooldown: 1.2, speed: 40, gravity: 2.5, size: 0.48, radius: 5, force: 14, damage: 0.8, burnTime: 6, maxTime: 4, charge: 0.28 },
    cast: (ctx, s) => throwOrb(ctx, s, { big: true }),
  },
  {
    name: 'Sol Incandescente', icon: '☀️',
    settings: { power: 150, cost: 38, cooldown: 7, speed: 17, gravity: 0.4, size: 1.7, radius: 13, force: 30, damage: 3, burnTime: 9, maxTime: 7, charge: 0.9 },
    cast: (ctx, s) => throwOrb(ctx, s, { big: true, sun: true }),
  },
]);
