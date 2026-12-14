// ---------------------------------------------------------------------------
// Liga as criaturas do catálogo ao sistema de poderes (ataques kind 'power' do editor).
//   simulação (solo: navegador; multiplayer: servidor):  linkCreaturePowers(creatures, powers)
//   espelho (multiplayer, navegador): mirrorCreaturePowers(creatures, powers) desenha o que o servidor lançou
// Os poderes das criaturas não acertam outras criaturas (nem a si mesmas).
// ---------------------------------------------------------------------------
const spare = (e) => e.kind === 'creature';

export function linkCreaturePowers(creatures, powers) {
  creatures.power.cast = (id, o) => !!powers.castRemote(id, { ...o, spare });
  creatures.power.release = (caster, id) => powers.releaseRemote(caster, id);
}

export function mirrorCreaturePowers(creatures, powers) {
  creatures.hooks.onEvent.push((ev, c) => {
    if (!c) return;
    if (ev.e === 'cast') powers.castRemote(ev.id, { caster: c.caster, casterLife: c.life, aim: ev.aim, dir: ev.dir, scale: { dmg: +ev.b || 1, size: 1 }, spare });
    else if (ev.e === 'rel') powers.releaseRemote(c.caster, ev.id);
  });
}
