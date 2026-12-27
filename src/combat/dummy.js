import * as THREE from 'three';
import { Player } from '../player.js';
import { terrainHeight } from '../terrain.js';
import { createFighterBrain, brainSettings } from './ai.js';

// ---------------------------------------------------------------------------
// Boneco de treino: um personagem completo (mesmo controlador do jogador) com lutador e IA.
// Dá para usar como saco de pancada ou para lutar de verdade (modos da IA em ai.js).
//
//   const dummy = createDummy({ scene, colliders, health, combat, position, enemy: () => fighterDoJogador })
//   dummy.update(dt)
// ---------------------------------------------------------------------------
// configurações do boneco (o multiplayer usa a mesma lista no navegador, sem criar o boneco)
export function dummySettings() {
  return {
    ...brainSettings(),
    weapon: 'fists',     // 'fists' | 'sword'
    hp: 300,
    immortal: true,      // a vida não acaba (volta a encher sozinha)
    regenDelay: 3,       // segundos sem apanhar para encher a vida
    damage: 1,           // dano dos golpes dele (x)
    str: 0, res: 0, tech: 0,      // atributos: Força e Resistência (barra de resistência, poise.js)
    respawnTime: 4,      // se não for imortal: tempo para voltar
  };
}

export function createDummy({ scene, colliders, health, combat, position = { x: 0, z: 8 }, enemy, name = 'Boneco de treino',
  typeId = undefined, look = { skinColor: 0xc9a46a, clothColor: 0x8a5a2b, pantsColor: 0x5a4632 }, mark = true, team = 'dummy',
  drive = null /* (dt) → { input, camYaw } no lugar da IA, ou null */ }) {
  const settings = dummySettings();
  const character = new Player(colliders, {
    position, model: look,
  });
  character.facing = Math.PI;
  scene.add(character.object);
  // marquinhas de alvo no peito (é um boneco de treino)
  const target = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.14, 20), new THREE.MeshBasicMaterial({ color: 0xc0392b, side: THREE.DoubleSide }));
  target.position.set(0, 0.42, 0.27);
  if (mark) character.model.torso.add(target);

  const spawn = new THREE.Vector3(position.x, 0, position.z);
  if (position.y != null) character.position.y = position.y; // em outro piso (Centro de Treino)
  const life = health.register({
    kind: 'dummy', ...(typeId ? { typeId } : {}), name, maxHp: settings.hp, getMaxHp: () => settings.hp,
    pos: character.position, height: 1.8, radius: 0.45, body: character,
    getRoot: () => character.object, ownFall: true,
    immortal: () => settings.immortal,
    knock(vx, vy, vz) { character.velocity.x += vx; character.velocity.z += vz; character.velocity.y = Math.max(character.velocity.y, vy); },
    onDeath() {
      character.playAction({ dur: 1e9, lockMove: true, pose(m, t) {
        const k = THREE.MathUtils.smoothstep(t, 0, 0.5);
        m.root.rotation.x = -1.5 * k;
      } });
    },
    onRevive() {
      character.action = null;
      character.object.rotation.x = 0;
      character.object.visible = true;
      character.position.set(spawn.x, position.y ?? terrainHeight(spawn.x, spawn.z), spawn.z);
      character.velocity.set(0, 0, 0);
    },
  });
  life.attrs = () => settings;
  const fighter = combat.addFighter({ name, character, life, team, weapon: settings.weapon });
  const brain = createFighterBrain(fighter, settings, enemy);
  let deadT = 0;

  return {
    settings, character, life, fighter, brain, home: spawn,
    // traz o boneco para perto (na frente de uma posição/ângulo)
    bringTo(pos, facing, dist = 5) {
      const x = pos.x + Math.sin(facing) * dist, z = pos.z + Math.cos(facing) * dist;
      spawn.set(x, 0, z);
      if (!life.alive) health.revive(life);
      character.position.set(x, terrainHeight(x, z), z);
      character.velocity.set(0, 0, 0);
      character.facing = facing + Math.PI;
      fighter.interrupt();
    },
    update(dt) {
      if (fighter.weapons.id !== settings.weapon && fighter.state === 'free') fighter.weapons.set(settings.weapon);
      fighter.dmgMul = settings.damage;
      if (!life.alive) {
        // o próprio sistema de vida renasce quando "respawn" está ligado; senão, volta aqui
        deadT += dt;
        if (deadT > settings.respawnTime && !health.settings.respawn) { deadT = 0; health.revive(life); }
        character.update(dt, { forward: 0, right: 0 }, 0);
        return;
      }
      deadT = 0;
      // vida volta a encher depois de um tempo sem apanhar
      if (life.hp < life.maxHp && health.clock - life.lastHit > settings.regenDelay) health.heal(life, life.maxHp * dt * 0.8);
      const { input, camYaw } = drive?.(dt) || brain.update(dt);
      character.update(dt, input, camYaw);
    },
  };
}
