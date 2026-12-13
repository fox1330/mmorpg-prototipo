import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------------------
// Junta objetos parados (caminhos, cercas, lampiões, feno...) em poucas malhas: uma por
// material. O visual fica igual e o número de chamadas de desenho cai muito (é o que mais
// pesa no processador de PCs fracos).
//   batchStatic(group, (filho) => true/false)  → { before, after }
// Só junta filhos diretos que o filtro aceitar; luzes e objetos com animação ficam como estão.
// Os materiais continuam os mesmos (mudanças neles, como o brilho dos lampiões à noite, valem).
// ---------------------------------------------------------------------------
export function batchStatic(group, accept = () => true) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map(); // chave → { mat, cast, recv, geos: [] }
  const take = [];
  let before = 0;
  for (const c of group.children) {
    if (c.isLight || !accept(c)) continue;
    let ok = true;
    c.traverse((o) => { if (o.isLight || o.isSkinnedMesh || o.isInstancedMesh || o.isPoints || o.isLine) ok = false; });
    if (!ok) continue;
    take.push(c);
  }
  for (const c of take) {
    c.traverse((o) => {
      if (!o.isMesh || !o.visible || Array.isArray(o.material)) return;
      let g = o.geometry.clone();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      if (g.index) g = g.toNonIndexed();
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      if (!g.attributes.normal) g.computeVertexNormals();
      g.morphAttributes = {};
      const key = `${o.material.uuid}|${o.castShadow}|${o.receiveShadow}|${g.attributes.uv ? 'uv' : ''}`;
      let b = buckets.get(key);
      if (!b) { b = { mat: o.material, cast: o.castShadow, recv: o.receiveShadow, geos: [] }; buckets.set(key, b); }
      b.geos.push(g);
      before++;
    });
  }
  let after = 0;
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos, false);
    b.geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const m = new THREE.Mesh(merged, b.mat);
    m.castShadow = b.cast; m.receiveShadow = b.recv;
    m.name = 'batch';
    m.userData.batch = true;
    group.add(m);
    after++;
  }
  for (const c of take) group.remove(c);
  return { before, after };
}

// ---------------------------------------------------------------------------
// Casas destrutíveis: enquanto a casa está inteira ela é desenhada como poucas malhas juntas
// (uma por material). No primeiro dano as peças de verdade voltam (a destruição solta peça por
// peça); reconstruída, volta a ser o lote.
//   const hp = createHouseProxies(houses)   houses: [{ obj, health }]   · hp.update() a cada quadro
// As peças originais vão para um grupo "detalhe" dentro da casa (posição no mundo não muda).
// ---------------------------------------------------------------------------
export function createHouseProxies(houses) {
  const list = [];
  for (const h of houses) {
    const obj = h.obj;
    const detail = new THREE.Group();
    detail.name = 'detalhe';
    for (const c of [...obj.children]) detail.add(c); // mesma transformação: o grupo novo é identidade
    obj.add(detail);
    const proxy = new THREE.Group();
    proxy.name = 'lote';
    // monta o lote a partir de uma cópia rasa da árvore de detalhes
    const tmp = new THREE.Group();
    tmp.add(detail.clone(true));
    obj.add(tmp);
    const r = batchStatic(tmp, () => true);
    obj.remove(tmp);
    for (const m of [...tmp.children]) if (m.userData.batch) proxy.add(m);
    if (!r.after) continue; // não deu para juntar (luz, partículas...): fica com as peças
    obj.add(proxy);
    detail.visible = false;
    list.push({ h, detail, proxy, n: r.before });
  }
  function intact(h) {
    if (h.health < 0.999) return false;
    for (const p of h.obj.userData.parts || []) if (p.userData.detached || !p.visible) return false;
    return true;
  }
  return {
    list,
    update() {
      for (const e of list) {
        const ok = intact(e.h);
        if (e.proxy.visible !== ok) { e.proxy.visible = ok; e.detail.visible = !ok; }
      }
    },
  };
}
