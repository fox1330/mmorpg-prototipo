import * as THREE from 'three';
import { RAMPS } from '../powers/particles.js';
import { terrainHeight } from '../terrain.js';
import { KH_EVENTS } from './kheigar.js';

// ---------------------------------------------------------------------------
// Visual do Kheigar (só navegador): tigre negro com listras de lava acesas, olhos em brasa,
// brasas saindo das mãos e dos pés, luz quente no peito, e os efeitos dos eventos
// (entrada, despertar, fúria, postura quebrada, salto, derrota).
//
//   const view = createKheigarView({ powers, shake, hud, dust })
//   view.dress({ character, life })  veste um corpo (solo: kheigar.js chama; multiplayer: mp-game)
//   view.undress(corpo) · view.update(dt) · view.event(ev, corpo)
//   view.hit(alvo)   golpe dele acertou: chamas no alvo
// ---------------------------------------------------------------------------
// tigre → Kheigar: cor original do material (tiger.js) → material novo
const PALETTE = {
  0xe27b27: { color: 0x1d1512, roughness: 0.75 },                                          // pelo: negro carvão
  0x3b2519: { color: 0xff5a10, emissive: 0xff5208, emissiveIntensity: 2.6, roughness: 0.4 }, // listras: lava
  0xf3dfc4: { color: 0x5b463e, roughness: 0.85 },                                          // claro: cinza de fumaça
  0xd8c2a4: { color: 0x463530, roughness: 0.85 },
  0x2b1d19: { color: 0x4a0a05, roughness: 0.9 },                                           // calça: vinho
  0x3e2b22: { color: 0xc8902c, metalness: 0.6, roughness: 0.35 },                          // faixa: dourada
  0x4b3324: { color: 0x0b0807, metalness: 0.3, roughness: 0.25 },                          // chifres: obsidiana
  0x101010: { color: 0xffc23a, emissive: 0xffa020, emissiveIntensity: 4 },                 // olhos: brasa
  0xc47a5c: { color: 0x2a1c18, roughness: 0.6 },                                           // nariz
};
let MATS = null;
function matFor(old) {
  if (!MATS) MATS = new Map();
  const hex = old.color?.getHex?.();
  const p = PALETTE[hex];
  if (!p) return old;
  let m = MATS.get(hex);
  if (!m) { m = new THREE.MeshStandardMaterial({ flatShading: true, ...p }); MATS.set(hex, m); }
  return m;
}
const rnd = (a, b) => a + Math.random() * (b - a);
const V = () => new THREE.Vector3();

export function createKheigarView({ powers, shake = null, hud = null, settings = null }) {
  const fx = powers.fx;
  const bodies = new Map(); // corpo → { life, light, t, enraged() }
  const tmp = V(), tmp2 = V();
  let recolorPending = [];

  function recolor(ch) {
    let found = false;
    ch.model.root.traverse((o) => {
      if (!o.isMesh || o.userData.form !== 'tiger') return;
      found = true;
      if (!o.userData.khOld) o.userData.khOld = o.material;
      o.material = matFor(o.userData.khOld);
    });
    return found;
  }

  function dress({ character: ch, life, enraged = null }) {
    if (bodies.has(ch)) return;
    const b = { life, t: 0, light: null, enraged: enraged || (() => !!life.enraged) };
    bodies.set(ch, b);
    if (!recolor(ch)) recolorPending.push(ch); // a forma ainda não montou o modelo
  }
  function undress(k) {
    const ch = k.character || k;
    const b = bodies.get(ch);
    if (b?.light && b.light.follow === b.chest) b.light.follow = null;
    bodies.delete(ch);
  }

  const q = () => fx.settings.quality ?? 1;
  function emitEmbers(p, n, spread = 0.25, up = 3, big = 1) {
    for (let i = 0; i < n; i++) {
      fx.embers.emit({ pos: tmp2.set(p.x + rnd(-spread, spread), p.y + rnd(-spread, spread), p.z + rnd(-spread, spread)).clone(),
        vel: new THREE.Vector3(rnd(-1, 1), rnd(1, up), rnd(-1, 1)), life: rnd(0.4, 1.1), size: [0.12 * big, 0.03], ramp: RAMPS.ember, drag: 0.9, buoyancy: 2 });
    }
  }
  function emitFlame(p, n, size = 0.5, up = 2.5) {
    for (let i = 0; i < n; i++) {
      fx.fire.emit({ pos: p.clone().add(tmp2.set(rnd(-0.12, 0.12), rnd(-0.1, 0.1), rnd(-0.12, 0.12))), vel: new THREE.Vector3(rnd(-0.4, 0.4), rnd(1, up), rnd(-0.4, 0.4)),
        life: rnd(0.25, 0.55), size: [size, size * 0.3], ramp: RAMPS.fireHot, drag: 1.2, buoyancy: 2.5, turbulence: 0.8 });
    }
  }

  function update(dt) {
    if (recolorPending.length) recolorPending = recolorPending.filter((ch) => !recolor(ch));
    for (const [ch, b] of bodies) {
      b.t += dt;
      if (!b.life.alive) {
        // corpo caído: brasas se apagando
        if (Math.random() < dt * 6 * q()) emitEmbers(tmp.copy(ch.position).setY(ch.position.y + 0.6), 1, 1.2, 2);
        continue;
      }
      const rage = b.enraged();
      const s = ch.model.root.scale.x || 1;
      const k = q() * (rage ? 2 : 1);
      // mãos em chamas
      for (const side of ['L', 'R']) {
        ch.handPos(side, tmp);
        if (Math.random() < dt * 30 * k) emitFlame(tmp, 1, 0.32 * s, 2.5);
        if (Math.random() < dt * 14 * k) emitEmbers(tmp, 1, 0.15 * s, 3);
      }
      // brasas subindo do corpo (e da cabeça na fúria)
      if (Math.random() < dt * 18 * k) emitEmbers(tmp.copy(ch.position).setY(ch.position.y + rnd(0.3, 1.6) * s), 1, 0.45 * s, 4);
      if (rage && Math.random() < dt * 30 * q()) emitFlame(tmp.copy(ch.position).setY(ch.position.y + 1.75 * s), 1, 0.5 * s, 3.5);
      // pés deixam marcas de fogo correndo
      const sp = Math.hypot(ch.velocity.x, ch.velocity.z);
      if (ch.grounded && sp > 5 && Math.random() < dt * 8 * q()) {
        emitFlame(tmp.set(ch.position.x, terrainHeight(ch.position.x, ch.position.z) + 0.1, ch.position.z), 2, 0.4 * s, 1.5);
      }
      // luz quente no peito (segue o corpo)
      b.chest = b.chest || V();
      b.chest.copy(ch.position).setY(ch.position.y + 1.2 * s);
      const I = (rage ? 240 : 140) * (0.85 + 0.15 * Math.sin(b.t * 9));
      // luz curta renovada a cada quadro (se outro efeito pegou a luz, pede outra)
      if (!b.light || b.light.follow !== b.chest || !b.light.busy) b.light = fx.light(b.chest, 0xff6a20, I, 16, 0.5, b.chest);
      if (b.light) { b.light.t = 0; b.light.peak = I; }
    }
  }

  // ---------- eventos ----------
  function title(e) {
    const t = KH_EVENTS[e];
    if (t && hud) hud.title(t[0], t[1], t[2]);
  }
  function event(ev, ch) {
    const p = ch?.position;
    title(ev.e);
    if (!p) return;
    const g = terrainHeight(p.x, p.z);
    const c = V().set(p.x, p.y + 1.5, p.z);
    if (ev.e === 'spawn') {
      // pilar de fogo + anel no chão + chão em chamas
      shake?.(2.5, c);
      fx.flash(c, 10, new THREE.Color(9, 3.5, 0.8), 0.6);
      fx.light(c, 0xff6a20, 1200, 45, 1.6);
      fx.ring(V().set(p.x, g + 0.2, p.z), 16, 1.1, new THREE.Color(3, 1.1, 0.2));
      powers.ctx.groundFires?.(V().set(p.x, g, p.z), 7, 14, { duration: 5 });
      for (let i = 0; i < 260 * q(); i++) {
        const a = rnd(0, Math.PI * 2), r = rnd(0, 1.6);
        fx.fire.emit({ pos: V().set(p.x + Math.cos(a) * r, g + rnd(0, 1), p.z + Math.sin(a) * r), vel: V().set(Math.cos(a) * rnd(0, 2), rnd(10, 26), Math.sin(a) * rnd(0, 2)),
          life: rnd(0.6, 1.4), size: [rnd(1.2, 2.2), 0.4], ramp: RAMPS.fireHot, drag: 0.6, buoyancy: 3, turbulence: 1.2 });
      }
      emitEmbers(c, 120 * q(), 1.5, 14, 1.5);
    } else if (ev.e === 'awake' || ev.e === 'enrage') {
      shake?.(ev.e === 'enrage' ? 2.2 : 1.4, c);
      fx.flash(c, ev.e === 'enrage' ? 12 : 7, new THREE.Color(8, 2.6, 0.5), 0.5);
      fx.ring(V().set(p.x, g + 0.2, p.z), ev.e === 'enrage' ? 20 : 12, 0.9, new THREE.Color(3, 0.9, 0.15));
      fx.shell?.(c, ev.e === 'enrage' ? 9 : 6, 0.9, new THREE.Color(2.4, 0.7, 0.1), { reach: 0.6 });
      emitEmbers(c, 160 * q(), 1, 16, 1.4);
      if (ev.e === 'enrage') powers.ctx.groundFires?.(V().set(p.x, g, p.z), 9, 18, { duration: 6 });
    } else if (ev.e === 'break') {
      // postura quebrada: faíscas e um estalo (janela para bater)
      fx.flash(c, 4, new THREE.Color(6, 5, 3), 0.25);
      fx.ring(V().set(p.x, p.y + 1.4, p.z), 3.5, 0.35, new THREE.Color(3, 2.4, 1.4));
      emitEmbers(c, 60 * q(), 0.8, 8);
    } else if (ev.e === 'upper') {
      // preparando o soco ascendente: o punho acende (aviso para esquivar)
      ch.handPos('R', c);
      fx.flash(c, 3.5, new THREE.Color(8, 3, 0.6), 0.35);
      emitFlame(c, 30 * q(), 0.9, 5);
      emitEmbers(c, 50 * q(), 0.4, 9, 1.3);
      fx.ring(V().set(p.x, g + 0.2, p.z), 3.5, 0.45, new THREE.Color(3, 1, 0.2));
    } else if (ev.e === 'leap') {
      emitEmbers(V().set(p.x, g + 0.3, p.z), 80 * q(), 1.2, 10);
      fx.ring(V().set(p.x, g + 0.2, p.z), 5, 0.4, new THREE.Color(2.4, 0.9, 0.2));
    } else if (ev.e === 'die') {
      shake?.(3, c);
      powers.ctx.explode?.(c, { radius: 9, element: 'fire', power: 1.4 });
      fx.light(c, 0xff7a2a, 1500, 50, 2.5);
      emitEmbers(c, 300 * q(), 2, 18, 1.6);
    }
  }

  // golpe dele: chamas onde acertou
  function hit(targetLife) {
    const p = targetLife?.pos;
    if (!p) return;
    const c = V().set(p.x, p.y + (targetLife.height || 1.8) * 0.55, p.z);
    emitFlame(c, 10 * q(), 0.7, 3);
    emitEmbers(c, 20 * q(), 0.4, 6);
  }

  // ao soltar com 'kh' de um Salto Meteoro: o impacto ganha um anel de fogo
  function landFire(ch) {
    const p = ch.position, g = terrainHeight(p.x, p.z);
    fx.ring(V().set(p.x, g + 0.2, p.z), 9, 0.6, new THREE.Color(3, 1, 0.2));
    powers.ctx.groundFires?.(V().set(p.x, g, p.z), 5, 10, { duration: 4 });
  }

  return { dress, undress, update, event, hit, landFire, bodies };
}
