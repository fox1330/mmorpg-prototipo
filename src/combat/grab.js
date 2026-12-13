import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';

// ---------------------------------------------------------------------------
// Agarrar (reutilizável): qualquer coisa que segura (mão de boss, poder, armadilha) segura qualquer
// corpo que tenha position (Vector3) — jogador, aldeão, animal...
//
// Quem segura cria um "pegador":
//   const g = createGrabber({ socket: (out) => out.copy(posiçãoDaMão), facing: () => ângulo, owner })
//   g.take(corpo, { life, fighter, pose })   segura (devolve false se já estiver segurando ou o corpo já estiver preso)
//   g.update(dt)                            leva o corpo junto com a mão (chame todo quadro)
//   g.drop({ x, y, z })                     solta com velocidade (arremesso / pancada no chão)
//   g.holding / g.heldT                     o que está segurando e há quanto tempo
//
// O corpo preso fica com body.heldBy = pegador. Corpos com update próprio (Player) chamam
// followHolder(this, dt) no lugar da física; outros (aldeões, animais) o pegador move sozinho.
// Lutadores presos não atacam nem esquivam (fighter.canAct olha character.heldBy).
// ---------------------------------------------------------------------------

// pose de quem está preso: pernas balançando e braços tentando soltar (boneco de src/player.js)
export function heldPose(m, t, w) {
  const s = Math.sin(t * 9), c = Math.cos(t * 7);
  m.legL.rotation.x += (0.5 + s * 0.6 - m.legL.rotation.x) * w;
  m.legR.rotation.x += (0.5 - s * 0.6 - m.legR.rotation.x) * w;
  m.armL.rotation.x += (-2.6 + c * 0.4 - m.armL.rotation.x) * w;
  m.armR.rotation.x += (-2.5 - c * 0.4 - m.armR.rotation.x) * w;
  m.armL.rotation.z += (-0.5 - m.armL.rotation.z) * w;
  m.armR.rotation.z += (0.5 - m.armR.rotation.z) * w;
  m.torso.rotation.z += (s * 0.12 - m.torso.rotation.z) * w;
}

const tmp = new THREE.Vector3();

// corpo segue a mão (usado pelo Player.update e pelo pegador)
export function followHolder(body, dt) {
  const g = body.heldBy;
  if (!g) return false;
  g.socket(tmp);
  body.position.copy(tmp);
  body.velocity?.set(0, 0, 0);
  if ('grounded' in body) body.grounded = false;
  const f = g.facing?.();
  if (f != null && 'facing' in body) body.facing = f + Math.PI; // olha para quem segura
  if (body.object) { body.object.position.copy(body.position); body.object.rotation.y = body.facing ?? body.object.rotation.y; }
  return true;
}

export function createGrabber({ socket, facing = null, owner = null } = {}) {
  const g = {
    socket, facing, owner,
    holding: null,   // { body, life, fighter }
    heldT: 0,
    take(body, { life = null, fighter = null, pose = heldPose } = {}) {
      if (g.holding || !body || body.heldBy) return false;
      body.heldBy = g;
      body.flying = false;
      fighter?.interrupt?.();
      if (fighter) fighter.state = 'free';
      // pose de preso (dura até soltar)
      if (body.playAction && pose) body.playAction({ dur: 1e9, lockMove: true, held: true, pose, blendIn: 0.1 });
      g.holding = { body, life, fighter };
      g.heldT = 0;
      followHolder(body, 0);
      return true;
    },
    update(dt) {
      const h = g.holding;
      if (!h) return;
      g.heldT += dt;
      if (h.life && !h.life.alive) { g.drop(); return; } // morreu na mão: cai
      if (!h.body.update || !h.body.playAction) followHolder(h.body, dt); // o Player se move sozinho
    },
    drop(vel = null) {
      const h = g.holding;
      if (!h) return null;
      g.holding = null;
      const b = h.body;
      b.heldBy = null;
      if (b.action?.held) b.action = null;
      if (vel && b.velocity) b.velocity.set(vel.x || 0, vel.y || 0, vel.z || 0);
      // não deixa ninguém dentro do chão
      const gy = terrainHeight(b.position.x, b.position.z);
      if (b.position.y < gy) b.position.y = gy;
      return h;
    },
  };
  return g;
}
