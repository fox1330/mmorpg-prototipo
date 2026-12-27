// ---------------------------------------------------------------------------
// Matrizes preguiçosas: num grupo com milhares de peças, quem está invisível não recalcula a posição todo quadro
// (three.js percorre tudo, até o que não desenha). Os invisíveis são revistos um pouco por vez (1 a cada `every`
// quadros) para nada ficar velho por muito tempo; voltou a ficar visível, atualiza no mesmo quadro.
// Vale em qualquer profundidade: as peças escondidas dentro de uma casa inteira (interior, partes quebradas) também esperam.
//   lazyMatrix(grupo, every)
// ---------------------------------------------------------------------------
import { Object3D } from 'three';

const base = Object3D.prototype.updateMatrixWorld;
export function lazyMatrix(group, every = 40) {
  if (!group) return group;
  const seen = new WeakSet();
  let turn = 0;
  group.updateMatrixWorld = function () {
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix); else this.matrixWorld.copy(this.matrix);
    this.matrixWorldNeedsUpdate = false;
    turn = (turn + 1) % every;
    const L = this.children;
    for (let i = 0, n = L.length; i < n; i++) step(L[i], i);
  };
  function step(c, i) {
    if (!c.visible) { if (i % every === turn || !seen.has(c)) { c.updateMatrixWorld(true); seen.add(c); } return; }
    if (c.updateMatrixWorld !== base) { c.updateMatrixWorld(true); return; } // tem conta própria (osso, câmera, peça parada)
    if (c.matrixAutoUpdate) c.updateMatrix();
    if (c.matrixWorldAutoUpdate) c.matrixWorld.multiplyMatrices(c.parent.matrixWorld, c.matrix);
    c.matrixWorldNeedsUpdate = false;
    const L = c.children; for (let k = 0, n = L.length; k < n; k++) step(L[k], k);
  }
  return group;
}
