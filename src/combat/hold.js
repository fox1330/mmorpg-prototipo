import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { createGrabber } from './grab.js';

// ---------------------------------------------------------------------------
// Prender (reutilizável): segura QUALQUER ser vivo do sistema de vida num ponto que quem prende
// controla (poder de vento, armadilha, tentáculo...). O corpo vai suave até o ponto.
//
//   const h = createHold({ point: (out) => out.copy(alvoDesejado), follow: 9, pose })
//   h.take(life)        prende (false se já estiver preso por algo)
//   h.update(dt)        leva o corpo até o ponto (chame todo quadro)
//   h.release(vel)      solta, com velocidade (arremesso); devolve a vida solta
//   h.life / h.center / h.vel    quem está preso, centro do corpo agora, velocidade do arrasto
//
// Como cada ser obedece:
//   - corpos Player (jogador, boneco): life.body → body.heldBy (combat/grab.js), sem física nem controle
//   - os outros (aldeões, animais, lobisomem, criaturas): life.held = h; a IA deles vê isso e não
//     mexe na posição (só desenha); life.setHeld?.(bool) avisa quem não enxerga a vida (lobisomem)
// onTake(life) / onRelease(life, vel): ex.: o servidor avisa o navegador do jogador preso.
// ---------------------------------------------------------------------------
export function createHold({ point, follow = 9, pose = undefined, onTake = null, onRelease = null } = {}) {
  const want = new THREE.Vector3();
  const prev = new THREE.Vector3();
  const h = {
    life: null, grab: null,
    center: new THREE.Vector3(), // centro do corpo (onde fica a esfera)
    vel: new THREE.Vector3(),
    follow,
    take(life) {
      if (h.life || !life || !life.alive || life.safe || life.held || life.fixed || life.body?.heldBy) return false;
      h.life = life;
      h.center.copy(life.pos).y += (life.height || 1.8) * 0.5;
      h.vel.set(0, 0, 0);
      if (life.body?.update && life.body.playAction) {
        // corpo com física própria: usa o pegador (o Player segue a mão sozinho)
        h.grab = createGrabber({ socket: (out) => out.copy(h.center).setY(h.center.y - (life.height || 1.8) * 0.5) });
        h.grab.serverHold = true;
        if (!h.grab.take(life.body, { life, fighter: life.fighter || null, ...(pose !== undefined ? { pose } : {}) })) { h.life = null; h.grab = null; return false; }
      } else {
        life.held = h;
        life.setHeld?.(true);
      }
      onTake?.(life);
      return true;
    },
    update(dt) {
      const L = h.life;
      if (!L) return;
      if (!L.alive || L.safe) { h.release(); return; } // entrou na zona protegida: solta
      point(want);
      prev.copy(h.center);
      // não entra no chão (os pés ficam em cima do terreno)
      const half = (L.height || 1.8) * 0.5;
      want.y = Math.max(want.y, terrainHeight(want.x, want.z) + half + 0.05);
      h.center.lerp(want, 1 - Math.exp(-h.follow * dt));
      if (dt > 1e-4) h.vel.lerp(prev.subVectors(h.center, prev).divideScalar(dt), 1 - Math.exp(-12 * dt));
      if (!h.grab) L.pos.set(h.center.x, h.center.y - half, h.center.z);
    },
    release(vel = null) {
      const L = h.life;
      if (!L) return null;
      h.life = null;
      if (h.grab) { h.grab.drop(vel); h.grab = null; }
      else {
        L.held = null;
        L.setHeld?.(false);
        const g = terrainHeight(L.pos.x, L.pos.z);
        if (L.pos.y < g) L.pos.y = g;
        if (vel && L.alive) (L.fling || L.knock)(vel.x, vel.y, vel.z); // fling: voo balístico (npcs, animais, criaturas)
      }
      onRelease?.(L, vel);
      return L;
    },
  };
  return h;
}
