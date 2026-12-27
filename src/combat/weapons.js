import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { assignSlots, placeAt } from './carry.js';

// ---------------------------------------------------------------------------
// Armas = conjunto de golpes (moveset) + modelo 3D + onde fica no corpo.
// Para criar uma arma nova: copie um objeto daqui, mude os golpes (e os clips de animação
// em anim/clips.js ou registerClips) e chame registerWeapon(def). Nada mais precisa mudar.
//
// Golpe (move):
//   clip        nome da animação (anim/clips.js; no modelo 3D, nome do clip)
//   dur         duração total (s)
//   hits        janelas de acerto: [{ at:[u0,u1] (fração da duração), range (m), arc (graus),
//               dmg, knock (empurrão m/s), up (lança para cima m/s), stun (s parado apanhando),
//               down (joga para baixo m/s, só no ar), launch (soco ascendente: up/dano vêm da carga),
//               crash (arremessado: bater forte na parede/chão = impacto), clip (reação do alvo),
//               heavy (reação forte), fx ('punch'|'kick'|'slash'|'slam') }]
//   lunge       avanço durante o golpe: { speed (m/s), at:[u0,u1] }
//   cancel      a partir dessa fração o próximo golpe do combo pode começar
//   next        { light: 'golpe', heavy: 'golpe' } = continuação do combo
//   kind        'light' | 'heavy' (pesado vence leve no choque e não é interrompido por leve)
//   armor       não para de golpear ao levar golpe leve
//   spin        gira o corpo (rad) durante [u0,u1]: { angle, at }
//   trail       rastro da lâmina durante [u0,u1]
//   slam        impacto no chão { at: u, radius }
//   finisher    fim do combo (mostra no guia)
// Guardada: def.carry diz onde a arma fica no corpo (combat/carry.js mede a roupa e encosta).
//   counter     contra-ataque (sai sozinho depois de aparar; dano x counterDamage). Nome do golpe: 'counter'
// ---------------------------------------------------------------------------

const FISTS = {
  id: 'fists', name: 'Punhos', stance: 'stance.fists', icon: '👊',
  start: { light: 'jab', heavy: 'heavyPunch', dashLight: 'dashPunch', dashHeavy: 'dashStrike', airLight: 'airJab', airHeavy: 'airDive' },
  moves: {
    jab: { name: 'Jab', clip: 'jab', kind: 'light', dur: 0.36, cancel: 0.42,
      hits: [{ at: [0.22, 0.5], range: 1.7, arc: 80, dmg: 6, knock: 2, stun: 0.3, fx: 'punch' }],
      lunge: { speed: 3.5, at: [0.05, 0.35] }, next: { light: 'cross', heavy: 'kickFront' } },
    cross: { name: 'Direto', clip: 'cross', kind: 'light', dur: 0.4, cancel: 0.46,
      hits: [{ at: [0.25, 0.52], range: 1.8, arc: 70, dmg: 7, knock: 2.5, stun: 0.32, fx: 'punch' }],
      lunge: { speed: 3.5, at: [0.05, 0.35] }, next: { light: 'hook', heavy: 'roundhouse' } },
    hook: { name: 'Gancho', clip: 'hook', kind: 'light', dur: 0.45, cancel: 0.5,
      hits: [{ at: [0.32, 0.58], range: 1.7, arc: 110, dmg: 8, knock: 3, stun: 0.36, fx: 'punch' }],
      lunge: { speed: 3, at: [0.1, 0.4] }, next: { light: 'uppercut', heavy: 'heavyPunch' } },
    uppercut: { name: 'Uppercut', clip: 'uppercut', kind: 'light', dur: 0.62, cancel: 0.9, finisher: true,
      hits: [{ at: [0.38, 0.6], range: 1.7, arc: 70, dmg: 14, knock: 3, up: 7, stun: 0.8, heavy: true, fx: 'punch' }],
      lunge: { speed: 3, at: [0.1, 0.4] }, next: {} },
    heavyPunch: { name: 'Soco pesado', clip: 'heavyPunch', kind: 'heavy', armor: true, dur: 0.85, cancel: 0.82,
      hits: [{ at: [0.5, 0.68], range: 2.0, arc: 70, dmg: 18, knock: 9, stun: 0.7, heavy: true, fx: 'punch' }],
      lunge: { speed: 6, at: [0.45, 0.6] }, next: { heavy: 'roundhouse', light: 'jab' } },
    kickFront: { name: 'Chute frontal', clip: 'kickFront', kind: 'heavy', dur: 0.6, cancel: 0.7,
      hits: [{ at: [0.38, 0.62], range: 2.1, arc: 60, dmg: 11, knock: 7, stun: 0.55, heavy: true, fx: 'kick' }],
      lunge: { speed: 2.5, at: [0.2, 0.45] }, next: { light: 'cross', heavy: 'roundhouse' } },
    roundhouse: { name: 'Chute giratório', clip: 'roundhouse', kind: 'heavy', armor: true, dur: 0.75, cancel: 0.9, finisher: true,
      hits: [{ at: [0.38, 0.62], range: 2.2, arc: 160, dmg: 20, knock: 10, up: 2, stun: 0.8, heavy: true, fx: 'kick' }],
      lunge: { speed: 2.5, at: [0.15, 0.45] }, next: {} },
    dashPunch: { name: 'Soco correndo', clip: 'dashPunch', kind: 'light', dur: 0.5, cancel: 0.6,
      hits: [{ at: [0.35, 0.6], range: 1.9, arc: 70, dmg: 10, knock: 6, stun: 0.45, fx: 'punch' }],
      lunge: { speed: 10, at: [0, 0.55] }, next: { light: 'cross', heavy: 'kickFront' } },
    counter: { name: 'Contra-ataque', clip: 'counterPunch', kind: 'light', counter: true, dur: 0.46, cancel: 0.62,
      hits: [{ at: [0.24, 0.52], range: 2.0, arc: 90, dmg: 10, knock: 8, stun: 0.6, heavy: true, fx: 'punch' }],
      lunge: { speed: 6, at: [0.02, 0.3] }, next: { light: 'hook', heavy: 'roundhouse' } },
    // Shift + pesado com alvo travado: dash até o alvo e atordoa
    dashStrike: { name: 'Investida', clip: 'dashPunch', kind: 'heavy', armor: true, dur: 0.7, cancel: 0.85,
      hits: [{ at: [0.4, 0.68], range: 2.0, arc: 80, dmg: 14, knock: 5, stun: 1.6, heavy: true, fx: 'punch' }],
      lunge: { speed: 26, at: [0, 0.62] }, next: { light: 'jab', heavy: 'heavyPunch' } },
    // combo aéreo (pular + leve): flutua um pouco a cada golpe e segura o alvo no ar
    airJab: { name: 'Soco aéreo', clip: 'jab', kind: 'light', air: true, dur: 0.34, cancel: 0.42,
      hits: [{ at: [0.2, 0.5], range: 1.9, arc: 90, dmg: 6, knock: 1, up: 5, stun: 0.5, fx: 'punch' }],
      lunge: { speed: 4, at: [0.05, 0.35] }, next: { light: 'airCross', heavy: 'airDive' } },
    airCross: { name: 'Direto aéreo', clip: 'cross', kind: 'light', air: true, dur: 0.38, cancel: 0.46,
      hits: [{ at: [0.22, 0.52], range: 1.9, arc: 90, dmg: 7, knock: 1, up: 5, stun: 0.5, fx: 'punch' }],
      lunge: { speed: 4, at: [0.05, 0.35] }, next: { light: 'airSpike', heavy: 'airDive' } },
    airSpike: { name: 'Chute aéreo', clip: 'roundhouse', kind: 'heavy', air: true, dur: 0.6, cancel: 0.9, finisher: true,
      hits: [{ at: [0.35, 0.62], range: 2.2, arc: 160, dmg: 14, knock: 9, up: -6, stun: 0.9, heavy: true, clip: 'knockdown', fx: 'kick' }],
      lunge: { speed: 3, at: [0.1, 0.4] }, next: {} },
    // no ar + alvo travado + pesado: cai com impacto na direção do alvo (direção fixa)
    // segurar Espaço + pesado: soco para cima que lança (força = carga x atributo Força, fighter.launchPower)
    launcher: { name: 'Soco ascendente', clip: 'launcher', kind: 'heavy', armor: true, dur: 0.62, cancel: 0.55,
      hits: [{ at: [0.18, 0.45], range: 2.0, arc: 100, dmg: 12, knock: 1, up: 10, stun: 0.9, heavy: true, launch: true, clip: 'launched', fx: 'punch' }],
      lunge: { speed: 5, at: [0, 0.2] }, next: { light: 'airJab', heavy: 'airDive' } },
    // chute voador (NPCs de combate avançado): arremessa o alvo para longe e para baixo; batida forte = impacto
    flyKick: { name: 'Chute voador', clip: 'flyKick', kind: 'heavy', armor: true, air: true, fly: true, dur: 0.6, cancel: 0.95, finisher: true,
      hits: [{ at: [0.25, 0.8], range: 2.3, arc: 150, dmg: 26, knock: 28, down: 15, decay: 2.2, stun: 1.1, heavy: true, crash: true, clip: 'knockdown', fx: 'kick' }],
      next: {} },
    airDive: { name: 'Queda no alvo', clip: 'heavyPunch', kind: 'heavy', armor: true, dive: true, dur: 0.85, cancel: 0.95, finisher: true,
      hits: [], next: {} },
  },
};

// materiais das armas: os mesmos para todas (menos shaders e desenhos)
const MAT = {};
const metal = (k, color, metalness, roughness, flatShading = false) => (MAT[k] ||= new THREE.MeshStandardMaterial({ color, metalness, roughness, flatShading }));
let swordGeos = null;

const SWORD = {
  id: 'sword', name: 'Espada longa', stance: 'stance.sword', icon: '🗡',
  start: { light: 'slash1', heavy: 'heavySlam', dashLight: 'thrust', dashHeavy: 'dashStrike', airLight: 'airSlash1', airHeavy: 'airDive' },
  moves: {
    slash1: { name: 'Corte diagonal', clip: 'slash1', kind: 'light', dur: 0.5, cancel: 0.55, trail: [0.25, 0.7],
      hits: [{ at: [0.36, 0.6], range: 2.6, arc: 150, dmg: 12, knock: 3, stun: 0.35, fx: 'slash' }],
      lunge: { speed: 3, at: [0.1, 0.4] }, next: { light: 'slash2', heavy: 'thrust' } },
    slash2: { name: 'Corte de volta', clip: 'slash2', kind: 'light', dur: 0.5, cancel: 0.55, trail: [0.25, 0.7],
      hits: [{ at: [0.36, 0.6], range: 2.6, arc: 150, dmg: 12, knock: 3, stun: 0.35, fx: 'slash' }],
      lunge: { speed: 3, at: [0.1, 0.4] }, next: { light: 'slash3', heavy: 'spinSlash' } },
    slash3: { name: 'Corte vertical', clip: 'slash3', kind: 'light', dur: 0.6, cancel: 0.62, trail: [0.3, 0.72],
      hits: [{ at: [0.42, 0.62], range: 2.7, arc: 60, dmg: 16, knock: 4, stun: 0.45, heavy: true, fx: 'slash' }],
      lunge: { speed: 3.5, at: [0.15, 0.45] }, next: { light: 'thrust', heavy: 'heavySlam' } },
    thrust: { name: 'Estocada', clip: 'thrust', kind: 'light', dur: 0.62, cancel: 0.9, finisher: true, trail: [0.38, 0.7],
      hits: [{ at: [0.42, 0.66], range: 3.2, arc: 35, dmg: 22, knock: 8, stun: 0.7, heavy: true, fx: 'slash' }],
      lunge: { speed: 9, at: [0.35, 0.55] }, next: {} },
    heavySlam: { name: 'Golpe esmagador', clip: 'heavySlam', kind: 'heavy', armor: true, dur: 1.0, cancel: 0.88, finisher: true, trail: [0.42, 0.66],
      hits: [{ at: [0.55, 0.7], range: 3.0, arc: 120, dmg: 32, knock: 10, up: 4, stun: 0.9, heavy: true, fx: 'slam' }],
      slam: { at: 0.58, radius: 3.5 },
      lunge: { speed: 4, at: [0.4, 0.58] }, next: {} },
    spinSlash: { name: 'Corte giratório', clip: 'spinSlash', kind: 'heavy', armor: true, dur: 0.8, cancel: 0.9, finisher: true, trail: [0.2, 0.72],
      spin: { angle: -Math.PI * 2, at: [0.2, 0.7] },
      hits: [{ at: [0.25, 0.68], range: 2.8, arc: 360, dmg: 20, knock: 7, stun: 0.6, heavy: true, fx: 'slash' }],
      lunge: { speed: 2, at: [0.2, 0.6] }, next: {} },
    counter: { name: 'Contra-corte', clip: 'counterSlash', kind: 'light', counter: true, dur: 0.5, cancel: 0.62, trail: [0.18, 0.6],
      hits: [{ at: [0.24, 0.52], range: 2.7, arc: 140, dmg: 14, knock: 6, stun: 0.6, heavy: true, fx: 'slash' }],
      lunge: { speed: 5, at: [0.02, 0.3] }, next: { light: 'slash3', heavy: 'spinSlash' } },
    dashStrike: { name: 'Investida', clip: 'thrust', kind: 'heavy', armor: true, dur: 0.75, cancel: 0.85, trail: [0.35, 0.7],
      hits: [{ at: [0.42, 0.7], range: 3.0, arc: 50, dmg: 18, knock: 5, stun: 1.6, heavy: true, fx: 'slash' }],
      lunge: { speed: 26, at: [0, 0.62] }, next: { light: 'slash1', heavy: 'heavySlam' } },
    airSlash1: { name: 'Corte aéreo', clip: 'slash1', kind: 'light', air: true, dur: 0.45, cancel: 0.55, trail: [0.25, 0.7],
      hits: [{ at: [0.34, 0.6], range: 2.6, arc: 150, dmg: 11, knock: 1, up: 5, stun: 0.5, fx: 'slash' }],
      lunge: { speed: 4, at: [0.1, 0.4] }, next: { light: 'airSlash2', heavy: 'airDive' } },
    airSlash2: { name: 'Corte aéreo de volta', clip: 'slash2', kind: 'light', air: true, dur: 0.45, cancel: 0.55, trail: [0.25, 0.7],
      hits: [{ at: [0.34, 0.6], range: 2.6, arc: 150, dmg: 11, knock: 1, up: 5, stun: 0.5, fx: 'slash' }],
      lunge: { speed: 4, at: [0.1, 0.4] }, next: { light: 'airSlash3', heavy: 'airDive' } },
    airSlash3: { name: 'Corte aéreo para baixo', clip: 'slash3', kind: 'heavy', air: true, dur: 0.6, cancel: 0.9, finisher: true, trail: [0.3, 0.72],
      hits: [{ at: [0.4, 0.62], range: 2.7, arc: 90, dmg: 16, knock: 8, up: -6, stun: 0.9, heavy: true, clip: 'knockdown', fx: 'slash' }],
      lunge: { speed: 3, at: [0.1, 0.4] }, next: {} },
    // segurar Espaço + pesado: soco para cima que lança (força = carga x atributo Força, fighter.launchPower)
    launcher: { name: 'Soco ascendente', clip: 'launcher', kind: 'heavy', armor: true, dur: 0.62, cancel: 0.55,
      hits: [{ at: [0.18, 0.45], range: 2.0, arc: 100, dmg: 12, knock: 1, up: 10, stun: 0.9, heavy: true, launch: true, clip: 'launched', fx: 'punch' }],
      lunge: { speed: 5, at: [0, 0.2] }, next: { light: 'airSlash1', heavy: 'airDive' } },
    // chute voador (NPCs de combate avançado): arremessa o alvo para longe e para baixo; batida forte = impacto
    flyKick: { name: 'Chute voador', clip: 'flyKick', kind: 'heavy', armor: true, air: true, fly: true, dur: 0.6, cancel: 0.95, finisher: true,
      hits: [{ at: [0.25, 0.8], range: 2.3, arc: 150, dmg: 26, knock: 28, down: 15, decay: 2.2, stun: 1.1, heavy: true, crash: true, clip: 'knockdown', fx: 'kick' }],
      next: {} },
    airDive: { name: 'Queda no alvo', clip: 'heavySlam', kind: 'heavy', armor: true, dive: true, dur: 1.0, cancel: 0.95, finisher: true, trail: [0.3, 0.7],
      hits: [], next: {} },
  },
  // modelo: lâmina ao longo de +Z da mão (cabo na origem)
  build() {
    const g = new THREE.Group();
    const steel = metal('steel', 0xb9c2cc, 0.92, 0.22, true), dark = metal('dark', 0x2a1d14, 0, 0.8), gold = metal('gold', 0xc49a3a, 0.8, 0.35);
    const add = (geo, mat, z, y = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(0, y, z); m.castShadow = true; g.add(m); return m; };
    const blade = new THREE.CylinderGeometry(0.027, 0.03, 1.05, 4).rotateX(Math.PI / 2).scale(1, 0.2, 1); blade.translate(0, 0, 0.66);
    add(blade, steel, 0);
    const tip = new THREE.ConeGeometry(0.03, 0.14, 4); tip.rotateX(Math.PI / 2); tip.scale(0.9, 0.18, 1);
    add(tip, steel, 1.25);
    add(new THREE.BoxGeometry(0.2, 0.024, 0.032), gold, 0.12); add(new THREE.BoxGeometry(0.05, 0.036, 0.06), dark, 0.12);
    const grip = new THREE.CylinderGeometry(0.0155, 0.0175, 0.22, 8); grip.rotateX(Math.PI / 2);
    add(grip, dark, 0);
    add(new THREE.SphereGeometry(0.026, 10, 8), gold, -0.13);
    return g;
  },
  // pontos da lâmina para o rastro (no espaço da arma)
  edge: { base: new THREE.Vector3(0, 0, 0.2), tip: new THREE.Vector3(0, 0, 1.3) },
  // guardada: nas costas em diagonal; com capa, na cintura. A bainha fica no corpo quando a espada sai
  carry: {
    slots: ['back', 'hip', 'back2', 'hip2'], mouth: 0.135, thick: 0.021,
    sheath() {
      const g = new THREE.Group(), dark = metal('couro', 0x1d1714, 0.05, 0.62), gold = metal('gold', 0xc49a3a, 0.8, 0.35);
      swordGeos ||= {
        body: new THREE.CylinderGeometry(0.034, 0.041, 1.14, 10).rotateX(-Math.PI / 2).scale(1, 0.46, 1).translate(0, 0, 0.145 + 0.57),
        trim: mergeGeometries([
          new THREE.CylinderGeometry(0.0455, 0.0455, 0.06, 10).rotateX(Math.PI / 2).scale(1, 0.52, 1).translate(0, 0, 0.172),
          new THREE.CylinderGeometry(0.0435, 0.0435, 0.028, 10).rotateX(Math.PI / 2).scale(1, 0.52, 1).translate(0, 0, 0.46),
          new THREE.CylinderGeometry(0.036, 0.0385, 0.11, 10).rotateX(-Math.PI / 2).scale(1, 0.52, 1).translate(0, 0, 1.24),
          new THREE.SphereGeometry(0.036, 10, 6).scale(1, 0.5, 0.6).translate(0, 0, 1.295)]),
      };
      for (const [geo, mat] of [[swordGeos.body, dark], [swordGeos.trim, gold]]) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.add(m); }
      return g;
    },
  },
};

export const WEAPONS = { fists: FISTS, sword: SWORD };
export function registerWeapon(def) { WEAPONS[def.id] = def; }

// ---------------------------------------------------------------------------
// Porta-armas de um personagem: guarda a arma atual, mostra na mão ou nas costas.
// Funciona com qualquer modelo que tenha armR e torso (o 3D novo só precisa de sockets).
// ---------------------------------------------------------------------------
export function createWeaponHolder(model, { start = 'fists', owned = ['fists', 'sword'] } = {}) {
  // sockets: mão direita (arma em uso) e costas (arma guardada)
  if (!model.handR) { model.handR = new THREE.Group(); model.handR.position.set(0, model.handY ?? -0.66, 0.02); (model.elbowR || model.armR).add(model.handR); }
  if (!model.back) { model.back = new THREE.Group(); model.torso.add(model.back); }
  const meshes = {}, sheaths = {};
  let slots = {};
  let current = start;
  let stowed = false; // arma da mão guardada nas costas por um tempo (ex.: usando um poder)
  const holder = {
    owned: [...owned],
    get id() { return current; },
    get def() { return WEAPONS[current] || WEAPONS.fists; },
    // arma com lâmina que está na mão
    get armed() { return current !== 'fists' && !!meshes[current]; },
    mesh(id = current) { return meshes[id]; },
    // troca de arma: a anterior vai para as costas
    set(id) {
      if (!WEAPONS[id]) return;
      current = id;
      for (const [wid, m] of Object.entries(meshes)) place(wid, m, wid === current && !stowed);
      if (id !== 'fists' && !meshes[id] && WEAPONS[id].build) {
        meshes[id] = WEAPONS[id].build();
        refit();
      }
    },
    // a roupa ou o corpo mudou: mede de novo e encosta as armas guardadas (dress.js, forms/)
    refit,
    // guarda a arma da mão nas costas (on) ou volta para a mão (off) sem trocar de arma
    get stowed() { return stowed; },
    stow(on) {
      on = !!on;
      if (on === stowed) return;
      stowed = on;
      const m = meshes[current];
      if (m) place(current, m, !stowed);
    },
    // ponto da lâmina no mundo (base ou ponta), para rastro e efeitos
    edgeWorld(which, out) {
      const def = holder.def, m = meshes[current];
      if (!m || !def.edge) return null;
      m.updateWorldMatrix(true, false);
      return out.copy(def.edge[which]).applyMatrix4(m.matrixWorld);
    },
  };
  function place(id, m, inHand) {
    const def = WEAPONS[id];
    if (inHand) { model.handR.add(m); m.position.set(0, 0, 0); m.rotation.set(0, 0, 0, 'XYZ'); }
    else if (def.carry) { model.back.add(m); placeAt(m, model, slots[id], def.carry); }
    else {
      model.back.add(m);
      const b = def.back || { pos: [0, 0.5, -0.3], rot: [0, 0, 0] };
      m.position.set(...b.pos); m.rotation.set(...b.rot, b.order || 'XYZ');
    }
  }
  function refit() {
    const list = Object.keys(meshes).filter((id) => WEAPONS[id].carry).map((id) => ({ id, carry: WEAPONS[id].carry }));
    slots = assignSlots(list, { cape: !!model.dressed?.wear?.c });
    for (const { id, carry } of list) {
      if (carry.sheath) { const s = (sheaths[id] ||= carry.sheath()); model.back.add(s); placeAt(s, model, slots[id], carry); }
    }
    for (const [id, m] of Object.entries(meshes)) place(id, m, id === current && !stowed);
  }
  // a espada começa guardada nas costas
  for (const id of owned) if (id !== 'fists' && WEAPONS[id]?.build) meshes[id] = WEAPONS[id].build();
  refit();
  holder.set(start);
  model.weaponHolder = holder; // outros sistemas (poderes) acham o porta-armas pelo modelo
  return holder;
}

// Lista de sequências (para o guia): todas as combinações de L/P a partir do primeiro golpe
export function comboList(weaponId, max = 5) {
  const def = WEAPONS[weaponId];
  if (!def) return [];
  const out = [];
  const walk = (id, seq, names, ids) => {
    const m = def.moves[id];
    if (!m) return;
    const n2 = [...names, m.name], i2 = [...ids, id];
    const nexts = Object.entries(m.next || {}).filter(([, nid]) => !i2.includes(nid));
    if (!nexts.length || m.finisher || seq.length >= max) { out.push({ seq, names: n2 }); return; }
    for (const [type, nid] of nexts) walk(nid, [...seq, type], n2, i2);
  };
  for (const [type, id] of Object.entries(def.start)) {
    if (type === 'dashLight') continue;
    walk(id, [type], [], []);
  }
  // corrida + leve
  if (def.start.dashLight) out.push({ seq: ['run', 'light'], names: [def.moves[def.start.dashLight].name] });
  // remove repetidas e ordena pelas mais curtas
  const seen = new Set();
  return out.filter((c) => { const k = c.seq.join(); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.seq.length - b.seq.length);
}
