import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Onde as armas guardadas ficam no corpo. Serve para qualquer arma: ela só diz os lugares que aceita e o tamanho.
//
// Lugar (SLOTS): pos = ponto da pele onde a boca da bainha (a guarda da arma) encosta; dir = para onde a lâmina
// aponta; out = para fora do corpo. A distância até o corpo NÃO é escolhida aqui: é medida nas peças que a pessoa
// está vestindo (surface), então a arma encosta na roupa, na armadura ou no corpo do tigre sem flutuar nem entrar.
//
// Arma nova (combat/weapons.js):
//   carry: { slots: ['back', 'hip'],   lugares aceitos, do preferido ao reserva
//            mouth: 0.13,              distância do cabo (origem) até a guarda, ao longo da lâmina (+Z)
//            thick: 0.02,              metade da espessura guardada
//            sheath() → Object3D }     bainha (opcional): fica no corpo mesmo com a arma na mão
// Com capa, as costas ficam ocupadas: a arma vai para o próximo lugar da lista (a cintura).
// ---------------------------------------------------------------------------
const v = (x, y, z) => new THREE.Vector3(x, y, z);
export const SLOTS = {
  // costas em diagonal: cabo atrás do ombro da mão da arma, ponta no quadril oposto
  back: { pos: v(0.13, 0.5, 0), dir: v(-0.5, -0.866, 0), out: v(0, 0, -1), band: [-0.12, 0.56], cape: true },
  // a mesma, espelhada (segunda arma)
  back2: { pos: v(-0.13, 0.5, 0), dir: v(0.5, -0.866, 0), out: v(0, 0, -1), band: [-0.12, 0.56], lift: 0.05, cape: true },
  // cintura, do lado oposto à mão da arma: cabo para a frente, ponta para trás e para baixo
  hip: { pos: v(0, 0.02, 0.07), dir: v(-0.3, -0.62, -0.72), out: v(-1, 0, 0), band: [-0.1, 0.1] },
  hip2: { pos: v(0, 0.02, 0.07), dir: v(0.3, -0.62, -0.72), out: v(1, 0, 0), band: [-0.1, 0.1] },
  // lombar, deitada (adaga, bastão curto)
  waist: { pos: v(0.13, 0.08, 0), dir: v(-0.98, -0.2, 0), out: v(0, 0, -1), band: [-0.02, 0.16], cape: true },
};

// até onde vai a superfície do corpo vestido na direção "out", numa faixa de altura do tronco
const cache = new WeakMap(); // geometria → { faixa: distância }
function reach(geo, slot) {
  let c = cache.get(geo); if (!c) cache.set(geo, c = {});
  const key = slot.out.x + '|' + slot.band; if (key in c) return c[key];
  const p = geo.attributes.position; let best = -Infinity;
  if (p) for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (y < slot.band[0] || y > slot.band[1] || (slot.out.z ? Math.abs(x) > 0.13 : Math.abs(z) > 0.09)) continue;
    best = Math.max(best, x * slot.out.x + z * slot.out.z);
  }
  return (c[key] = best);
}
export function surface(model, slot) {
  let best = -Infinity;
  for (const o of model.torso.children) {
    if (!o.isMesh || !o.visible || o.userData.pano || !o.geometry?.attributes.position) continue;
    const d = reach(o.geometry, slot); if (d > best) best = d;
  }
  return best > 0.03 && best < 0.6 ? best : slot.out.z ? 0.135 : 0.17; // modelo importado: medida padrão
}

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), B = new THREE.Matrix4();
// põe a peça (arma ou bainha) no lugar: lâmina em +Z, chapa da lâmina virada para o corpo
export function placeAt(obj, model, name, carry) {
  const s = SLOTS[name] || SLOTS.back;
  Z.copy(s.dir).normalize(); Y.copy(s.out).addScaledVector(Z, -s.out.dot(Z)).normalize(); X.crossVectors(Y, Z);
  obj.quaternion.setFromRotationMatrix(B.makeBasis(X, Y, Z));
  obj.position.copy(s.pos).addScaledVector(s.out, surface(model, s) + (carry.thick ?? 0.02) + (s.lift || 0)).addScaledVector(Z, -(carry.mouth ?? 0.12));
}

// distribui as armas pelos lugares livres → { arma: lugar }
export function assignSlots(list, { cape = false } = {}) {
  const used = new Set(), out = {};
  for (const { id, carry } of list) {
    const want = carry.slots?.length ? carry.slots : ['back'];
    const free = want.find((n) => !used.has(n) && !(cape && SLOTS[n]?.cape)) || want.find((n) => !used.has(n)) || want[0];
    used.add(free); out[id] = free;
  }
  return out;
}
