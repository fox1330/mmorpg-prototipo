import * as THREE from 'three';
import { registerWeapon, WEAPONS } from '../../combat/weapons.js';
import { CLIPS, registerClips } from '../../combat/anim/clips.js';

// ---------------------------------------------------------------------------
// Golpes do Kheigar: dois conjuntos (garras e a lâmina solar), no formato de combat/weapons.js.
// Todo golpe forte tem preparação longa (dá para ver, esquivar e aparar); os seguintes do combo são mais rápidos.
// As animações de verdade ficam em clips.js/rig.js (navegador). Aqui os nomes ganham uma pose simples, que é o que
// o servidor usa (mão no lugar certo para agarrar) e o que aparece se a camada nova for desligada no painel.
// ---------------------------------------------------------------------------
const alias = { khClawR: 'heavyPunch', khClawL: 'hook', khBackR: 'hook', khBackL: 'cross', khRip: 'uppercut', khCross: 'heavyPunch', khSlam: 'heavySlam', khSpin: 'roundhouse', khPounce: 'dashPunch', khKick: 'kickFront',
  khFissure: 'heavySlam', khRoar: 'launchCharge', khBreath: 'heavyPunch', khNova: 'heavySlam', khCharge: 'launchCharge', khTaunt: 'heavyPunch', khPant: 'guard', khPantS: 'guard', khDraw: 'heavySlam',
  khSl1: 'slash1', khSl2: 'slash2', khSl3: 'heavySlam', khSpinS: 'spinSlash', khThrust: 'thrust', khAirRake: 'flyKick', khDive: 'heavySlam', khUpper: 'launcher' };
registerClips(Object.fromEntries(Object.entries(alias).map(([k, v]) => [k, CLIPS[v]])));

const claw = (at, dmg, o = {}) => ({ at, range: 2.05, arc: 130, dmg, knock: 3, stun: 0.42, fx: 'slash', ...o });
const F = WEAPONS.fists.moves;
export const KH_CLAWS = {
  id: 'khclaws', npc: true, name: 'Kheigar: garras de fogo', stance: 'stance.fists', icon: '🐾',
  start: { light: 'clawR', heavy: 'slam', dashLight: 'pounce', dashHeavy: 'pounce', airLight: 'flyKick', airHeavy: 'airDive' },
  moves: {
    clawR: { name: 'Rasgo', clip: 'khClawR', kind: 'light', armor: true, dur: 0.86, cancel: 0.66, hits: [claw([0.46, 0.6], 11)], lunge: { speed: 8, at: [0.38, 0.56] }, next: { light: 'backR', heavy: 'rip' } },
    clawL: { name: 'Rasgo de volta', clip: 'khClawL', kind: 'light', armor: true, dur: 0.74, cancel: 0.66, hits: [claw([0.46, 0.6], 11)], lunge: { speed: 8, at: [0.36, 0.56] }, next: { light: 'backL', heavy: 'cross' } },
    backR: { name: 'Costas da garra', clip: 'khBackR', kind: 'light', armor: true, dur: 0.62, cancel: 0.7, hits: [claw([0.4, 0.58], 9, { arc: 160 })], lunge: { speed: 6, at: [0.26, 0.5] }, next: { light: 'clawL', heavy: 'spin' } },
    backL: { name: 'Costas da garra', clip: 'khBackL', kind: 'light', armor: true, dur: 0.62, cancel: 0.7, hits: [claw([0.4, 0.58], 9, { arc: 160 })], lunge: { speed: 6, at: [0.26, 0.5] }, next: { light: 'clawR', heavy: 'spin' } },
    rip: { name: 'Gancho duplo', clip: 'khRip', kind: 'heavy', armor: true, dur: 0.92, cancel: 0.76, hits: [claw([0.48, 0.62], 17, { arc: 90, up: 11, knock: 2, stun: 0.85, heavy: true })], lunge: { speed: 7, at: [0.42, 0.56] }, next: {} },
    cross: { name: 'Bote em X', clip: 'khCross', kind: 'heavy', armor: true, finisher: true, dur: 1.02, cancel: 0.86, hits: [claw([0.52, 0.66], 22, { range: 2.3, arc: 120, knock: 11, up: 3, stun: 0.8, heavy: true })], lunge: { speed: 17, at: [0.42, 0.57] }, next: {} },
    slam: { name: 'Martelo', clip: 'khSlam', kind: 'heavy', armor: true, finisher: true, dur: 1.25, cancel: 0.9, hits: [claw([0.555, 0.62], 28, { range: 3, arc: 360, knock: 10, up: 7, stun: 0.95, heavy: true, fx: 'slam' })], slam: { at: 0.56, radius: 5.5 }, lunge: { speed: 9, at: [0.44, 0.56] }, next: {} },
    spin: { name: 'Redemoinho de garras', clip: 'khSpin', kind: 'heavy', armor: true, finisher: true, dur: 0.98, cancel: 0.88, spin: { angle: -Math.PI * 4, at: [0.22, 0.72] },
      hits: [claw([0.28, 0.46], 10, { range: 2.5, arc: 360, knock: 2, stun: 0.4 }), claw([0.5, 0.7], 14, { range: 2.5, arc: 360, knock: 12, up: 3, stun: 0.7, heavy: true })], lunge: { speed: 7, at: [0.24, 0.68] }, next: {} },
    pounce: { name: 'Bote de caça', clip: 'khPounce', kind: 'heavy', armor: true, finisher: true, dur: 1.2, cancel: 0.86, hits: [claw([0.52, 0.74], 24, { range: 2.1, arc: 120, knock: 9, up: 4, stun: 1, heavy: true })], slam: { at: 0.7, radius: 3.4 }, lunge: { speed: 46, at: [0.44, 0.68] }, next: {} },
    kick: { name: 'Pisada no peito', clip: 'khKick', kind: 'heavy', armor: true, dur: 0.8, cancel: 0.84, hits: [claw([0.38, 0.54], 14, { range: 2.4, arc: 70, knock: 24, up: 4, decay: 2.4, stun: 0.8, heavy: true, crash: true, fx: 'kick' })], lunge: { speed: 5, at: [0.2, 0.42] }, next: {} },
    counter: { name: 'Troco', clip: 'khBackR', kind: 'light', counter: true, dur: 0.56, cancel: 0.7, hits: [claw([0.36, 0.58], 12, { knock: 8, stun: 0.6, heavy: true })], lunge: { speed: 6, at: [0.02, 0.4] }, next: { light: 'clawL', heavy: 'cross' } },
    launcher: { ...F.launcher, clip: 'khUpper', dur: 0.78 },
    flyKick: { ...F.flyKick, name: 'Garras do céu', clip: 'khAirRake', dur: 0.62 },
    airDive: { ...F.airDive, clip: 'khDive' },
  },
};

const cut = (at, dmg, o = {}) => ({ at, range: 2.9, arc: 150, dmg, knock: 4, stun: 0.45, fx: 'slash', ...o });
export const KH_BLADE = {
  id: 'khblade', npc: true, name: 'Kheigar: lâmina solar', stance: 'stance.sword', icon: '🔥', ownTrail: true,
  start: { light: 'slash1', heavy: 'slam', dashLight: 'thrust', dashHeavy: 'thrust', airLight: 'flyKick', airHeavy: 'airDive' },
  moves: {
    draw: { name: 'Saque', clip: 'khDraw', kind: 'heavy', armor: true, dur: 1.1, cancel: 0.85, trail: [0.42, 0.72], hits: [cut([0.47, 0.6], 20, { heavy: true, knock: 10, up: 3, stun: 0.7 })], lunge: { speed: 9, at: [0.42, 0.55] }, next: {} },
    slash1: { name: 'Corte solar', clip: 'khSl1', kind: 'light', armor: true, dur: 0.88, cancel: 0.66, trail: [0.4, 0.74], hits: [cut([0.46, 0.62], 14)], lunge: { speed: 9, at: [0.38, 0.56] }, next: { light: 'slash2', heavy: 'spin' } },
    slash2: { name: 'Corte de volta', clip: 'khSl2', kind: 'light', armor: true, dur: 0.66, cancel: 0.7, trail: [0.34, 0.72], hits: [cut([0.4, 0.6], 13, { arc: 180 })], lunge: { speed: 7, at: [0.26, 0.5] }, next: { light: 'slash1', heavy: 'slam' } },
    slam: { name: 'Carrasco', clip: 'khSl3', kind: 'heavy', armor: true, finisher: true, dur: 1.2, cancel: 0.9, trail: [0.44, 0.7], hits: [cut([0.54, 0.64], 32, { range: 3.2, arc: 110, knock: 11, up: 6, stun: 1, heavy: true, fx: 'slam' })], slam: { at: 0.56, radius: 5 }, lunge: { speed: 13, at: [0.42, 0.56] }, next: {} },
    spin: { name: 'Ciclone solar', clip: 'khSpinS', kind: 'heavy', armor: true, finisher: true, dur: 1.05, cancel: 0.88, trail: [0.22, 0.76], spin: { angle: -Math.PI * 4, at: [0.22, 0.72] },
      hits: [cut([0.28, 0.46], 13, { range: 3.1, arc: 360, knock: 2, stun: 0.4 }), cut([0.5, 0.7], 18, { range: 3.1, arc: 360, knock: 13, up: 4, stun: 0.8, heavy: true })], lunge: { speed: 9, at: [0.24, 0.68] }, next: {} },
    thrust: { name: 'Estocada', clip: 'khThrust', kind: 'heavy', armor: true, finisher: true, dur: 1.14, cancel: 0.86, trail: [0.44, 0.76], hits: [cut([0.48, 0.66], 26, { range: 3.4, arc: 45, knock: 14, up: 2, stun: 0.9, heavy: true })], lunge: { speed: 42, at: [0.46, 0.6] }, next: {} },
    kick: KH_CLAWS.moves.kick,
    counter: { name: 'Troco', clip: 'khSl2', kind: 'light', counter: true, dur: 0.56, cancel: 0.7, trail: [0.3, 0.7], hits: [cut([0.36, 0.58], 15, { knock: 8, stun: 0.6, heavy: true })], lunge: { speed: 6, at: [0.02, 0.4] }, next: { light: 'slash1', heavy: 'spin' } },
    launcher: { ...F.launcher, clip: 'khUpper', dur: 0.78 },
    flyKick: KH_CLAWS.moves.flyKick,
    airDive: { ...F.airDive, clip: 'khDive' },
  },
  // lâmina larga e curva, gume em brasa
  build() {
    const g = new THREE.Group(), L = 1.24;
    const s = new THREE.Shape(); s.moveTo(-0.028, 0); s.bezierCurveTo(-0.045, 0.45, -0.035, 0.8, 0.075, L); s.bezierCurveTo(0.045, 0.85, 0.045, 0.4, 0.028, 0); s.closePath();
    const blade = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 14 });
    blade.translate(0, 0, -0.006).rotateY(Math.PI / 2).rotateX(Math.PI / 2); // comprimento em +z, largura em y
    const e = new THREE.Shape(); e.moveTo(-0.034, 0.06); e.bezierCurveTo(-0.062, 0.45, -0.052, 0.82, 0.08, L + 0.03); e.bezierCurveTo(-0.028, 0.82, -0.035, 0.45, -0.018, 0.06); e.closePath();
    const edge = new THREE.ExtrudeGeometry(e, { depth: 0.02, bevelEnabled: false, curveSegments: 14 }); edge.translate(0, 0, -0.01).rotateY(Math.PI / 2).rotateX(Math.PI / 2);
    const mk = (geo, m, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.z = z; o.castShadow = true; g.add(o); return o; };
    mk(blade, new THREE.MeshStandardMaterial({ color: 0x2a1512, metalness: 0.7, roughness: 0.35 }), 0.13);
    mk(edge, new THREE.MeshStandardMaterial({ color: 0xff7a20, emissive: 0xff5a10, emissiveIntensity: 3.2, roughness: 0.5 }), 0.13).castShadow = false;
    const gold = new THREE.MeshStandardMaterial({ color: 0xc8902c, metalness: 0.75, roughness: 0.35 });
    mk(new THREE.CylinderGeometry(0.075, 0.05, 0.05, 8).rotateX(Math.PI / 2), gold, 0.12); mk(new THREE.CylinderGeometry(0.019, 0.021, 0.3, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a0d08, roughness: 0.85 }), -0.02); mk(new THREE.OctahedronGeometry(0.04), gold, -0.19);
    return g;
  },
  edge: { base: new THREE.Vector3(0, 0, 0.3), tip: new THREE.Vector3(0, 0, 1.4) },
  back: { pos: [0.17, 0.66, -0.22], rot: [Math.PI / 2, 0, 0.34], order: 'ZXY' },
};
registerWeapon(KH_CLAWS); registerWeapon(KH_BLADE);
