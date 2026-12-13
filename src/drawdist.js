import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Distância de desenho dos objetos: esconde casas, pedras, cercas, animais e aldeões longe
// da câmera. Cada objeto escondido é uma "chamada de desenho" a menos, que é o que mais pesa
// no processador de PCs fracos.
//   const dd = createDrawDistance({ camera, groups: [village.group, rocks.group, ...] })
//   dd.settings.distance (m) · dd.update(dt)
// Só mexe nos filhos diretos de cada grupo (luzes ficam de fora: escondê-las recompila shaders).
// ---------------------------------------------------------------------------
export function createDrawDistance({ camera, groups = [] }) {
  const settings = { distance: 2000, every: 0.2, hidden: 0 };
  const info = new WeakMap(); // objeto → { off: Vector3, r }
  const box = new THREE.Box3(), sph = new THREE.Sphere(), wp = new THREE.Vector3();
  const hiddenByUs = new Set();
  let acc = 1e9;

  function infoOf(o) {
    let i = info.get(o);
    if (!i) {
      box.setFromObject(o);
      if (box.isEmpty()) i = { off: new THREE.Vector3(), r: 0 };
      else {
        box.getBoundingSphere(sph);
        o.getWorldPosition(wp);
        i = { off: sph.center.clone().sub(wp), r: sph.radius };
      }
      info.set(o, i);
    }
    return i;
  }

  function update(dt) {
    acc += dt;
    if (acc < settings.every) return;
    acc = 0;
    const D = settings.distance, cam = camera.position;
    let n = 0;
    for (const g of groups) {
      for (const o of g.children) {
        if (o.isLight) continue;
        // já escondido por outro sistema (ex.: destruição): não é nosso
        if (!o.visible && !hiddenByUs.has(o)) continue;
        const i = infoOf(o);
        o.getWorldPosition(wp).add(i.off);
        const far = wp.distanceTo(cam) - i.r > D;
        if (far) { if (o.visible) { o.visible = false; hiddenByUs.add(o); } n++; }
        else if (hiddenByUs.has(o)) { o.visible = true; hiddenByUs.delete(o); }
      }
    }
    settings.hidden = n;
  }

  return { settings, update };
}
