import * as THREE from 'three';
import { fakeScene } from './headless.js';
import { createPowerSystem } from '../src/powers/index.js';
import { createNullFX } from '../src/powers/fx-null.js';
import { registerAllPowers } from '../src/powers/all.js';
import { castCost, payCost, powerCost } from '../src/powers/cost.js';
import { createPowerUp } from '../src/powers/powerup.js';
import { sealed } from '../src/combat/press.js';
import { noPowersAt } from '../src/world/shield.js';

// ---------------------------------------------------------------------------
// Poderes calculados no servidor. O MESMO código dos poderes roda aqui, sem efeitos
// visuais (fx de mentira): projéteis, explosões, ondas de vento, dano e empurrão.
// O navegador de quem lançou e os dos outros desenham o poder; o resultado (vida,
// casas, gente voando) vem do servidor.
//
//   const pw = createPowerSim({ health, destruction, colliders, emit })
//   pw.cast(jogador, { id, aim:[x,y,z], dir:[x,y,z] })  → confere (recarga, essência) e lança
//   pw.aim(jogador, { o, d })  mira atual (poderes que seguem a mira enquanto duram)
//   pw.recast(jogador, id)     tecla de novo (ex.: soltar o alvo preso)
//   pw.release(jogador, id)    soltou a tecla (poderes seguráveis, ex.: Tornado)
//   pw.update(dt)
// ---------------------------------------------------------------------------
const MAX_AIM = 450; // mira mais longe que isso é puxada para perto

export function createPowerSim({ health, destruction, mapCarve = null, colliders, emit, onRelease = null, canUse = null }) {
  const pressAt = new WeakMap();
  const bodyOwner = new Map(); // corpo → jogador (quem lançou)
  const powers = createPowerSystem({
    scene: fakeScene, camera: new THREE.PerspectiveCamera(), player: { position: new THREE.Vector3() },
    fx: createNullFX(),
    world: {
      headless: true, health, destruction, mapCarve, colliders, playerLife: null, targets: () => [],
      // mensagem do poder para os navegadores (inst.onNet lá)
      onPowerNet: (body, id, d) => { const p = bodyOwner.get(body); if (p) emit({ k: 'pwx', a: p.id, id, d }); },
      // jogador lento por um poder (combat/slow.js): o navegador dele anda devagar também
      onSlow: (life, k, time) => { if (life.kind === 'player' && life.netId != null) emit({ k: 'slow', t: life.netId, v: +k.toFixed(2), s: +time.toFixed(2) }); },
      // jogador esmagado por um poder (combat/press.js): quanto já resistiu; null = livre
      onPress: (life, p) => {
        if (life.kind !== 'player' || life.netId == null) return;
        if (!p) { emit({ k: 'press', t: life.netId, e: 1 }); pressAt.delete(life); return; }
        if (time - (pressAt.get(life) ?? -9) < 0.12) return;
        pressAt.set(life, time);
        emit({ k: 'press', t: life.netId, v: +p.v.toFixed(1), l: +p.left.toFixed(2), m: p.max, h: +p.hard.toFixed(2), w: life.body?.weighT > 0 ? 1 : 0, ...(p.loose ? { f: 1 } : {}), ...(p.seal ? { q: 1 } : {}) });
      },
      // jogador preso/solto por um poder (combat/hold.js): o navegador dele segue o servidor
      onHold: (life, on, vel) => {
        if (life.kind !== 'player' || life.netId == null) return;
        emit({ k: 'held', t: life.netId, on: on ? 1 : 0, ...(vel ? { v: [vel.x, vel.y, vel.z].map((x) => +x.toFixed(2)) } : {}) });
      },
    },
  });
  // mira atual de cada jogador (raio da câmera), para poderes que seguem a mira
  const aims = new Map();
  const vec = (a) => (Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) ? new THREE.Vector3(...a) : null);
  function aimOf(p, c) {
    const o = vec(c.o), d = vec(c.d);
    if (!o || !d || d.lengthSq() < 1e-6) return;
    if (o.distanceTo(p.character.position) > 40) return; // câmera longe demais do corpo: ignora
    aims.set(p.id, { origin: o, dir: d.normalize() });
  }
  function recast(p, id) { if (!noPowersAt(p.character.position) && !sealed(p.life)) powers.recastRemote(p.character, id); }
  function release(p, id) { powers.releaseRemote(p.character, id); }
  registerAllPowers(powers);

  // Power Up: o servidor conta o tempo, dá o buff (poderes e golpes mais fortes) e avisa a sala
  const pu = createPowerUp({ powers });
  powers.attachPowerUp(pu);
  const owner = new Map(); // corpo → jogador
  pu.hooks.onStart = (body, el) => { const p = owner.get(body); if (p) emit({ k: 'pu', a: p.id, s: 1, e: el }); };
  pu.hooks.onRelease = (body, lv, ex) => { const p = owner.get(body); if (p) { emit({ k: 'pu', a: p.id, s: ex ? 2 : 0, lv: +lv.toFixed(3) }); onRelease?.(p, lv, ex); } };
  pu.hooks.onBuff = (body, b) => { const p = owner.get(body); if (p) p.fighter.dmgMul = b ? b.dmg : 1; };
  function powerUp(p, on, element = 'fire') {
    owner.set(p.character, p);
    if (on) { if (p.life.alive && !sealed(p.life)) pu.start(p.character, { element }); }
    else if (pu.chargeOf(p.character)) pu.release(p.character);
  }

  const last = new Map(); // jogador → { poder: hora do último uso }
  let time = 0;

  function cast(p, c) {
    const def = powers.list.find((x) => x.id === c.id);
    if (!def || !powers.settings.enabled || !p.life.alive || p.character.heldBy) return false; // agarrado não lança
    if (sealed(p.life)) return deny(p, def, 'sealed'); // esmagado pela gravidade (combat/press.js)
    if (noPowersAt(p.character.position)) return deny(p, def, 'shield'); // Torre Áurea: ninguém usa poderes lá dentro
    if (canUse && p.progress && !canUse(p, def)) return deny(p, def, 'locked'); // ainda bloqueado (src/unlocks.js)
    // tempo de recarga (com folga para o atraso da rede)
    const mine = last.get(p.id) || {};
    if (!powers.settings.noCooldown && time - (mine[def.id] ?? -1e9) < (def.settings.cooldown || 0) - 0.25) return deny(p, def);
    // essência (faltando: vida). O servidor cobra; o navegador só prevê (folga de 0,5)
    const pay = castCost(p.life, powerCost(p.life, def.settings), powers.settings, { tol: 0.5 });
    if (!pay.ok) return deny(p, def, pay.reason);
    payCost(p.life, pay, health.drain);
    mine[def.id] = time;
    last.set(p.id, mine);
    const from = p.character.position;
    const v = (a, n) => (Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) ? new THREE.Vector3(...a) : n);
    const dir = v(c.dir, new THREE.Vector3(Math.sin(p.character.facing), 0, Math.cos(p.character.facing)));
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    dir.normalize();
    const aim = v(c.aim, from.clone().addScaledVector(dir, 30));
    if (aim.distanceTo(from) > MAX_AIM) aim.copy(from).addScaledVector(aim.sub(from).normalize(), MAX_AIM);
    const buff = powers.scaleOf(p.character); // Power Up × Técnica
    bodyOwner.set(p.character, p);
    if (c.ray) aimOf(p, c.ray); else aims.delete(p.id);
    const id = p.id;
    powers.castRemote(def.id, { caster: p.character, casterLife: p.life, aim: aim.toArray(), dir: dir.toArray(), scale: buff,
      aimRay: () => { const r = aims.get(id); return r && { origin: r.origin.clone(), dir: r.dir.clone() }; } });
    emit({ k: 'cast', a: p.id, id: def.id, aim: aim.toArray().map((x) => +x.toFixed(2)), dir: dir.toArray().map((x) => +x.toFixed(3)),
      ...(buff ? { b: [+buff.dmg.toFixed(3), +buff.size.toFixed(3), ...(buff.pu ? [1] : [])] } : {}) });
    return true;
  }

  // recusado: evento para a sala (só o navegador de quem tentou reage: mostra o aviso)
  function deny(p, def, reason = 'cooldown') {
    emit({ k: 'deny', t: p.id, id: def.id, r: reason });
    return false;
  }

  function update(dt) {
    time += dt;
    // morreu carregando / com buff: perde
    for (const [body, p] of owner) if (!p.life.alive) pu.clear(body);
    powers.update(dt);
    pu.update(dt);
  }
  function forget(id) {
    last.delete(id);
    aims.delete(id);
    for (const [body, p] of bodyOwner) if (p.id === id) { for (const a of [...powers.active]) if (a.body === body) a.inst.release?.(); bodyOwner.delete(body); } // saiu segurando um poder: ele acaba
    for (const [body, p] of owner) if (p.id === id) { pu.clear(body); owner.delete(body); }
  }

  return { powers, cast, aim: aimOf, recast, release, powerUp, update, forget, resetCooldowns: (p) => last.delete(p.id), settings: powers.settings, list: powers.list, powerUpSettings: pu.settings };
}
