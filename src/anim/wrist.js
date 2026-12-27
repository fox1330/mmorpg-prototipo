import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Pulso: gira só a mão (palma para cima no voo parado). A mão vem na mesma geometria do antebraço (corpo, luva,
// manopla), então na primeira vez cada peça do cotovelo é separada no punho: o antebraço fica na peça e a mão vira
// uma filha dela (some, troca de roupa e se esconde junto). A separação é feita uma vez por geometria e serve a todos.
//   setWrist(model, k)   k: 0 = mão normal, 1 = palma virada (chamar a cada quadro que mudar)
// ---------------------------------------------------------------------------
const CUT = -0.2635; // m a partir do cotovelo: abaixo disso é mão (ver handGeo em look/body.js)
const cache = new WeakMap(), ARMS = new WeakSet();

function split(geo) {
  let out = cache.get(geo); if (out !== undefined) return out;
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, arm = [], hand = [];
  for (let i = 0; i < p.count; i += 3) ((p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3 < CUT ? hand : arm).push(i, i + 1, i + 2);
  const take = (list) => {
    if (!list.length) return null;
    const n = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) {
      const d = new a.array.constructor(list.length * a.itemSize);
      list.forEach((v, j) => { for (let c = 0; c < a.itemSize; c++) d[j * a.itemSize + c] = a.array[v * a.itemSize + c]; });
      n.setAttribute(name, new THREE.BufferAttribute(d, a.itemSize, a.normalized));
    }
    return n;
  };
  out = hand.length ? { arm: take(arm) || new THREE.BufferGeometry(), hand: take(hand) } : null;
  cache.set(geo, out); if (out) ARMS.add(out.arm);
  return out;
}

export function setWrist(model, k) {
  if (!model.elbowL || (k < 0.002 && !model.wrist)) return;
  model.wrist = k < 0.002 ? 0 : k;
  [model.elbowL, model.elbowR].forEach((elbow, i) => {
    for (const m of elbow.children) {
      if (!m.isMesh || m.isSkinnedMesh || Array.isArray(m.material)) continue;
      let h = m.userData.hand;
      if (!ARMS.has(m.geometry)) { // peça nova, ou trocaram a geometria dela
        const s = split(m.geometry); if (h) { m.remove(h); h = m.userData.hand = null; } if (!s) continue;
        m.geometry = s.arm; h = m.userData.hand = new THREE.Mesh(s.hand, m.material); h.name = 'mao'; h.castShadow = m.castShadow; h.receiveShadow = m.receiveShadow; m.add(h);
      }
      if (h) { h.material = m.material; h.rotation.y = (i ? 1 : -1) * Math.PI * model.wrist; }
    }
  });
}
