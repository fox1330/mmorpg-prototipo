import * as THREE from 'three';
import { fakeScene } from './headless.js';
import { createPowerSystem } from '../src/powers/index.js';
import { createNullFX } from '../src/powers/fx-null.js';
import { registerAllPowers } from '../src/powers/all.js';

// ---------------------------------------------------------------------------
// Poderes calculados no servidor. O MESMO código dos poderes roda aqui, sem efeitos
// visuais (fx de mentira): projéteis, explosões, ondas de vento, dano e empurrão.
// O navegador de quem lançou e os dos outros desenham o poder; o resultado (vida,
// casas, gente voando) vem do servidor.
//
//   const pw = createPowerSim({ health, destruction, colliders, emit })
//   pw.cast(jogador, { id, aim:[x,y,z], dir:[x,y,z] })  → confere (recarga, essência) e lança
//   pw.update(dt)
// ---------------------------------------------------------------------------
const MAX_AIM = 450; // mira mais longe que isso é puxada para perto

export function createPowerSim({ health, destruction, colliders, emit }) {
  const powers = createPowerSystem({
    scene: fakeScene, camera: new THREE.PerspectiveCamera(), player: { position: new THREE.Vector3() },
    fx: createNullFX(),
    world: { headless: true, health, destruction, colliders, playerLife: null, targets: () => [] },
  });
  registerAllPowers(powers);
  const last = new Map(); // jogador → { poder: hora do último uso }
  let time = 0;

  function cast(p, c) {
    const def = powers.list.find((x) => x.id === c.id);
    if (!def || !powers.settings.enabled || !p.life.alive) return false;
    // tempo de recarga (com folga para o atraso da rede)
    const mine = last.get(p.id) || {};
    if (!powers.settings.noCooldown && time - (mine[def.id] ?? -1e9) < (def.settings.cooldown || 0) - 0.25) return deny(p, def);
    // essência: o servidor cobra (o navegador só prevê)
    const cost = def.settings.cost || 0;
    if (!powers.settings.freeCast && cost > 0) {
      if (p.life.essence < cost - 0.5) return deny(p, def);
      p.life.essence = Math.max(0, p.life.essence - cost);
    }
    mine[def.id] = time;
    last.set(p.id, mine);
    const from = p.character.position;
    const v = (a, n) => (Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) ? new THREE.Vector3(...a) : n);
    const dir = v(c.dir, new THREE.Vector3(Math.sin(p.character.facing), 0, Math.cos(p.character.facing)));
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    dir.normalize();
    const aim = v(c.aim, from.clone().addScaledVector(dir, 30));
    if (aim.distanceTo(from) > MAX_AIM) aim.copy(from).addScaledVector(aim.sub(from).normalize(), MAX_AIM);
    powers.castRemote(def.id, { caster: p.character, casterLife: p.life, aim: aim.toArray(), dir: dir.toArray() });
    emit({ k: 'cast', a: p.id, id: def.id, aim: aim.toArray().map((x) => +x.toFixed(2)), dir: dir.toArray().map((x) => +x.toFixed(3)) });
    return true;
  }

  // recusado: evento para a sala (só o navegador de quem tentou reage: mostra o aviso)
  function deny(p, def) {
    emit({ k: 'deny', t: p.id, id: def.id });
    return false;
  }

  function update(dt) {
    time += dt;
    powers.update(dt);
  }
  function forget(id) { last.delete(id); }

  return { powers, cast, update, forget, settings: powers.settings, list: powers.list };
}
