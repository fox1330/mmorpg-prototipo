import * as THREE from 'three';
import { createTrail } from './trail.js';
import { createCombatHUD } from './hud.js';
import { RAMPS } from '../powers/particles.js';
import { terrainHeight } from '../terrain.js';
import { createCrashFx } from './crash.js';

// ---------------------------------------------------------------------------
// Parte visual do combate: faíscas, clarões, poeira, rastro da lâmina, marcador do alvo,
// contador de acertos e a parada de impacto. Só ouve eventos do núcleo (core.js), então
// funciona igual no solo (eventos locais) e no multiplayer (eventos vindos do servidor).
//
//   const view = createCombatView({ core, fxScene, camera, fx, shake, wind, getPlayer })
//   view.hit({ attacker, target, fighter, hit, res, nx, nz })   (o core já chama sozinho)
//   view.step(dtReal) → escala de tempo (parada de impacto)
// ---------------------------------------------------------------------------
const rnd = (a, b) => a + Math.random() * (b - a);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const A = new THREE.Vector3(), B = new THREE.Vector3();

export function createCombatView({ core, fxScene, camera, fx, shake, wind, getPlayer, hitstopEnabled = () => true }) {
  let surfaceSpan = null; // (x, y, z) → espaço livre na parede em volta do ponto (main.js)
  const settings = core.settings;
  const hud = createCombatHUD(camera);
  const trails = new Map();
  const crashFx = createCrashFx({ scene: fxScene, fx });
  let stopT = 0;

  const hitstop = (sec) => { if (hitstopEnabled()) stopT = Math.max(stopT, sec); };
  const mine = (...fs) => fs.some((f) => f && f === getPlayer());

  function hit({ attacker: att, target: e, fighter, hit: h, res, nx, nz }) {
    const p = V(e.pos.x - nx * (e.radius || 0.4) * 0.8, e.pos.y + (e.height || 1.8) * 0.62, e.pos.z - nz * (e.radius || 0.4) * 0.8);
    if (res === 'dodged') { hud.pop(p, 'Esquivou!', '#9fe0ff'); return; }
    if (res === 'parry') {
      // aparou: clarão azulado entre os dois e o contra-ataque sai em seguida
      const m = p.clone().lerp(att.character.position.clone().setY(p.y), 0.35);
      fx.flash(m, 0.45, new THREE.Color(0.9, 1.5, 2.2), 0.1);
      fx.ring(V(m.x, m.y, m.z), 2, 0.25, new THREE.Color(0.7, 1.3, 2));
      for (let i = 0; i < 30; i++) {
        const d = V(rnd(-1, 1), rnd(-0.3, 1), rnd(-1, 1)).normalize();
        fx.sparks.emit({ pos: m.clone(), vel: d.multiplyScalar(rnd(4, 12)), life: rnd(0.15, 0.4), size: [0.08, 0.02], ramp: RAMPS.spark, drag: 2, buoyancy: -5 });
      }
      hud.pop(m, 'Contra-ataque!', '#7ad8ff');
      hitstop(settings.hitstopHeavy * 1.8);
      if (mine(att, fighter)) shake.impulse(0.6 * settings.shake);
      return;
    }
    if (res === 'clash') {
      const m = p.clone().lerp(att.character.position.clone().setY(p.y), 0.5);
      fx.flash(m, 0.4, new THREE.Color(1.7, 1.6, 1.5), 0.08);
      fx.ring(V(m.x, m.y, m.z), 1.8, 0.22, new THREE.Color(1.6, 1.3, 0.9));
      for (let i = 0; i < 26; i++) {
        const d = V(rnd(-1, 1), rnd(-0.4, 1), rnd(-1, 1)).normalize();
        fx.sparks.emit({ pos: m.clone(), vel: d.multiplyScalar(rnd(4, 11)), life: rnd(0.15, 0.45), size: [0.09, 0.02], ramp: RAMPS.spark, drag: 2, buoyancy: -6 });
      }
      hud.pop(m, 'Choque!', '#ffe27a');
      hitstop(settings.hitstopHeavy * 1.4);
      if (mine(att, fighter)) shake.impulse(0.7 * settings.shake);
      return;
    }
    const heavy = !!h.heavy || res === 'chit';
    if (res === 'chit') hud.pop(p.clone().setY(p.y + 0.35), 'Na brecha!', '#ff9a5a');
    const slashy = h.fx === 'slash' || h.fx === 'slam';
    fx.flash(p, heavy ? 0.35 : 0.24, slashy ? new THREE.Color(1.6, 1.2, 0.7) : new THREE.Color(1.7, 1.2, 0.7), 0.06);
    const n = heavy ? 26 : 13;
    for (let i = 0; i < n; i++) {
      const d = V(nx + rnd(-0.7, 0.7), rnd(-0.2, 0.9), nz + rnd(-0.7, 0.7)).normalize();
      fx.sparks.emit({ pos: p.clone(), vel: d.multiplyScalar(rnd(3, heavy ? 10 : 7)), life: rnd(0.1, 0.3),
        size: [slashy ? 0.07 : 0.06, 0.015], ramp: RAMPS.spark, drag: 3, buoyancy: -4 });
    }
    if (heavy) for (let i = 0; i < 8; i++) {
      fx.smoke.emit({ pos: p.clone().add(V(rnd(-0.2, 0.2), rnd(-0.3, 0.2), rnd(-0.2, 0.2))), vel: V(nx * rnd(1, 3) + rnd(-1, 1), rnd(0, 1), nz * rnd(1, 3) + rnd(-1, 1)),
        life: rnd(0.4, 0.8), size: [0.3, 0.9], ramp: RAMPS.steam, alpha: 0.25, drag: 3, buoyancy: 0.2, turbulence: 1 });
    }
    if (h.launch && (res === 'hit' || res === 'chit')) {
      // lançado: anel no chão e coluna de faíscas subindo com ele
      hud.pop(p.clone().setY(p.y + 0.5), 'Lançou!', '#ffd27a');
      const big = Math.min(2.2, (h.up || 10) / 16);
      fx.ring(V(e.pos.x, terrainHeight(e.pos.x, e.pos.z) + 0.05, e.pos.z), 2 + big * 1.6, 0.35, new THREE.Color(1.8, 1.6, 1.3));
      for (let i = 0; i < 26 * big; i++) fx.sparks.emit({ pos: p.clone().add(V(rnd(-0.3, 0.3), rnd(-0.8, 0.2), rnd(-0.3, 0.3))), vel: V(rnd(-1.5, 1.5), rnd(6, 12 + big * 8), rnd(-1.5, 1.5)),
        life: rnd(0.25, 0.6), size: [0.08, 0.02], ramp: RAMPS.spark, drag: 1.2, buoyancy: -6 });
      wind?.addBlast?.({ x: e.pos.x, z: e.pos.z, radius: 2 + big * 2, strength: 3, speed: 30, width: 2.5 });
    }
    if (res === 'armor') hud.pop(p, 'Aguentou', '#ffb27a');
    hitstop(heavy ? settings.hitstopHeavy : settings.hitstop);
    if (mine(att, fighter)) shake.impulse((heavy ? 0.55 : 0.22) * settings.shake);
  }

  function slam(f, s) {
    const p = f.character.position;
    const at = p.clone().add(V(Math.sin(f.character.facing) * 1.6, 0, Math.cos(f.character.facing) * 1.6));
    at.y = terrainHeight(at.x, at.z) + 0.05;
    fx.ring(at, s.radius, 0.4, new THREE.Color(1.6, 1.5, 1.4));
    fx.flash(at.clone().setY(at.y + 0.3), 1.2, new THREE.Color(4, 4, 4.5), 0.1);
    for (let i = 0; i < 40; i++) {
      const a = rnd(0, Math.PI * 2), r = rnd(0.2, 1);
      fx.smoke.emit({ pos: at.clone().add(V(Math.cos(a) * r, 0.1, Math.sin(a) * r)), vel: V(Math.cos(a) * rnd(3, 7), rnd(0.5, 2.5), Math.sin(a) * rnd(3, 7)),
        life: rnd(0.8, 1.6), size: [0.5, 1.6], ramp: [new THREE.Color(0.5, 0.43, 0.33), new THREE.Color(0.38, 0.33, 0.27), new THREE.Color(0.24, 0.21, 0.18)],
        alpha: 0.4, drag: 2.5, buoyancy: 0.3, turbulence: 1.4 });
    }
    wind.addBlast({ x: at.x, z: at.z, radius: s.radius, strength: 4, speed: 35, width: 3 });
    if (mine(f)) shake.impulse(0.8 * settings.shake);
    hitstop(0.05);
  }

  // agarrar: textos e impacto (e: take | lift | slamHit | throwHit | end)
  function grab({ e, attacker: att, target: L, lifted, air }) {
    if (!L || !att) return;
    const p = V(L.pos.x, L.pos.y + (L.height || 1.8) * 0.6, L.pos.z);
    if (e === 'take') { hud.pop(p, 'Agarrou!', '#ffd27a'); if (mine(att) || L === getPlayer()?.life) shake.impulse(0.15 * settings.shake); }
    else if (e === 'lift') hud.pop(p.setY(p.y + 0.6), 'Pelo pescoço!', '#ff8a6a');
    else if (e === 'punchHit') { hud.pop(p, 'Soco!', '#ffb08a'); hitstop(settings.hitstop * 0.4); if (mine(att) || L === getPlayer()?.life) shake.impulse(0.08 * settings.shake); }
    else if (e === 'throwHit') { hud.pop(p, 'Arremesso!', '#ffd27a'); hitstop(settings.hitstop); }
    else if (e === 'slamHit') {
      const at = V(L.pos.x, terrainHeight(L.pos.x, L.pos.z) + 0.05, L.pos.z);
      if (air) { // mergulho: cratera, rachaduras e pedras
        crashFx.spawn({ pos: at, normal: V(0, 1, 0), speed: 20, kind: 'ground' });
        hud.pop(p.setY(p.y + 0.5), 'Esmagou!', '#ff8a6a');
        shake.impulse(1.1 * settings.shake); hitstop(0.09);
      }
      fx.ring(at, lifted ? 3 : 2.2, 0.35, new THREE.Color(1.6, 1.5, 1.4));
      fx.flash(at.clone().setY(at.y + 0.4), 0.4, new THREE.Color(1.7, 1.6, 1.5), 0.08);
      for (let i = 0; i < 28; i++) {
        const a = rnd(0, Math.PI * 2), r = rnd(0.2, 0.9);
        fx.smoke.emit({ pos: at.clone().add(V(Math.cos(a) * r, 0.1, Math.sin(a) * r)), vel: V(Math.cos(a) * rnd(2, 6), rnd(0.5, 2), Math.sin(a) * rnd(2, 6)),
          life: rnd(0.6, 1.2), size: [0.4, 1.3], ramp: [new THREE.Color(0.5, 0.43, 0.33), new THREE.Color(0.38, 0.33, 0.27), new THREE.Color(0.24, 0.21, 0.18)],
          alpha: 0.4, drag: 2.5, buoyancy: 0.3, turbulence: 1.2 });
      }
      wind?.addBlast?.({ x: at.x, z: at.z, radius: 3, strength: 3, speed: 30, width: 2.5 });
      hud.pop(p.setY(at.y + 1.4), lifted ? 'Esmagou!' : 'No chão!', '#ffb27a');
      hitstop(settings.hitstopHeavy * 1.3);
      if (mine(att) || L === getPlayer()?.life) shake.impulse((lifted ? 0.9 : 0.6) * settings.shake);
    }
  }
  // escape (esquiva apanhando ou agarrado)
  function escape(f) {
    const p = f.character.position;
    const at = V(p.x, p.y + 1, p.z);
    fx.flash(at, 0.8, new THREE.Color(3, 6, 7), 0.1);
    fx.ring(V(p.x, terrainHeight(p.x, p.z) + 0.05, p.z), 1.6, 0.25, new THREE.Color(1.2, 1.8, 2));
    hud.pop(at.setY(at.y + 0.8), 'Escapou!', '#9fe0ff');
    if (mine(f)) shake.impulse(0.2 * settings.shake);
  }

  core.on('hit', hit);
  core.on('grab', grab);
  core.on('escape', escape);
  core.on('slam', slam);
  // arremessado bateu forte numa parede / no chão
  function crash({ attacker: att, target: L, kind, speed, x, y, z, nx, ny, nz, plow }) {
    crashFx.spawn({ pos: V(x, y, z), normal: V(nx, ny, nz), speed, kind, through: !!plow, span: kind === 'wall' ? surfaceSpan?.(x, y, z) ?? 1.5 : 3 });
    const big = Math.min(2, speed / 25);
    hud.pop(V(x, y + 0.8, z), 'Impacto!', '#ffd27a');
    wind?.addBlast?.({ x, z, radius: 4 + big * 2, strength: 4, speed: 35, width: 3 });
    const pl = getPlayer();
    const d = pl ? Math.hypot(pl.character.position.x - x, pl.character.position.z - z) : 99;
    if (d < 40) shake.impulse(Math.min(1.6, 0.35 + big * 0.5) * settings.shake * (1 - d / 45));
    hitstop(0.05 + big * 0.04);
  }
  core.on('crash', crash);
  core.on('removed', (f) => { trails.get(f)?.clear(); });

  // soco ascendente carregando: faíscas no punho, cada vez mais (lutadores simulados aqui)
  const fist = V();
  function updateLaunch(dt) {
    for (const f of core.fighters) {
      if (f.state !== 'launch') continue;
      if (Math.random() > dt * (12 + 45 * f.launchFrac())) continue;
      f.character.handPos('R', fist);
      fx.sparks.emit({ pos: fist.clone().add(V(rnd(-0.15, 0.15), rnd(-0.1, 0.1), rnd(-0.15, 0.15))), vel: V(rnd(-1, 1), rnd(1, 4), rnd(-1, 1)), life: rnd(0.15, 0.35), size: [0.06, 0.015], ramp: RAMPS.spark, drag: 2, buoyancy: 1 });
    }
  }

  // rastro da lâmina de quem está cortando (lê o estado do lutador)
  function updateTrails(dt) {
    for (const f of core.fighters) {
      const m = f.move;
      if (!m || !m.trail || !f.weapons.armed || f.weapons.def.ownTrail) continue; // ownTrail: a arma desenha o próprio rastro (Kheigar)
      const u = f.u;
      if (u < m.trail[0] || u > m.trail[1]) continue;
      let t = trails.get(f);
      if (!t) { t = createTrail(fxScene); trails.set(f, t); }
      const b = f.weapons.edgeWorld('base', A), tip = f.weapons.edgeWorld('tip', B);
      if (b && tip) t.push(b, tip);
    }
    for (const t of trails.values()) t.update(dt);
  }

  return {
    set surfaceSpan(fn) { surfaceSpan = fn; },
    hud, hit, slam, grab, escape, crash,
    // escala de tempo do jogo (parada de impacto); chame com o dt real antes de tudo
    step(dtReal) {
      if (stopT > 0) { stopT -= dtReal; return settings.hitstopScale; }
      return 1;
    },
    update(dt) {
      updateTrails(dt);
      updateLaunch(dt);
      crashFx.update(dt);
      const p = getPlayer();
      hud.update(dt, {
        lockPos: p?.target?.pos, lockHeight: p?.target?.height,
        streak: p?.hitStreak || 0, weaponName: p?.weapon.name || '', weaponIcon: p?.weapon.icon,
        launch: p?.launch ? p.launchFrac() : null,
        escapeCd: p ? p.escapeCd : 0, escapeOn: settings.hurtDodge, mash: p?.grabbedBy && settings.hurtDodge ? [Math.floor(p.mash), p.mashNeed()] : null, throwCharge: p?.throwCharge ? p.throwChargeFrac() : null, grabbing: p?.state === 'grab' && p.grab && p.grab.phase !== 'reach' ? p.grab.phase : null,
      });
    },
  };
}
