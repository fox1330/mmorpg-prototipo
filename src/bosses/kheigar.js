import * as THREE from 'three';
import { Player } from '../player.js';
import { terrainHeight, WORLD_HALF, WORLD_ZMAX } from '../terrain.js';
import { floorAt, topOf } from '../collision.js';
import { createFighterBrain, brainSettings } from '../combat/ai.js';
import { pinned, sealed } from '../combat/press.js';
import './kh/moves.js';
import { createDirector, KH_PATTERNS } from './kh/brain.js';

// ---------------------------------------------------------------------------
// Boss "Kheigar, o Tigre das Chamas": um LUTADOR de verdade (mesmo corpo e regras do jogador) na forma de
// tigre, gigante e de fogo. O que é de cada arquivo:
//   kh/brain.js   o que ele decide fazer (padrões de ataque, fases, rodear, galopar)
//   kh/moves.js   os golpes (garras e lâmina solar)   ·   kh/clips.js, kh/rig.js, kh/loco.js  as animações
//   aqui          o corpo, a vida, os saltos, os agarrões e os golpes de fogo no chão
// Fases: caçador → chamas despertas (fendas, sopro, erupções) → fúria (lâmina solar, Sol Negro) → derrota.
//
// O mesmo código roda no jogo solo e no servidor (headless). No multiplayer o navegador recebe o
// Kheigar como um personagem (k: 'k' na foto) e desenha igual a um jogador (forma, golpes, poderes).
//
//   const kh = createKheigars({ scene, colliders, health, combat, forms, dive, targets, castPower,
//                               powerUp, scaleOf, emit, stepFighter, view })
//     targets()            → [{ id, life, fighter, character }] quem ele pode atacar (jogadores)
//     castPower(k, id, aim, dir)   lança um poder com o corpo dele (solo: castRemote; servidor: power-sim)
//     powerUp(k, on)       começa/solta o Power Up (fogo)
//     scaleOf(corpo)       buff do Power Up ({ dmg, size } ou null)
//     emit(ev)             eventos { k: 'kh', e, a: netId, ... } (título, efeitos, recompensa)
//     stepFighter          servidor: o lutador é atualizado aqui (no solo o combate atualiza)
//     view                 navegador: kheigarView (bosses/kheigar-view.js) para o visual
//     onDive(k, velocidade, mul)  servidor: impacto do Salto Meteoro (dano aqui, desenho nos navegadores)
//   kh.spawn(pos, facing) · kh.clear() · kh.update(dt) · kh.list · kh.nearest(pos, alcance)
// ---------------------------------------------------------------------------
export const KHEIGAR = { id: 'kheigar', name: 'Kheigar', title: 'O Tigre das Chamas' };

export function kheigarSettings() {
  return {
    hp: 9000,            // vida
    damage: 1.7,         // dano dos golpes (x)
    size: 1.35,          // tamanho (x sobre o tigre)
    reach: 1.45,         // alcance dos golpes (x)
    speed: 1.3,          // velocidade de corrida (x)
    knockResist: 0.85,   // ignora empurrões (0..1)
    powerResist: 0.6,    // poderes: ignora mais esta parte do empurrão (0..1)
    knockMax: 7,         // poderes: velocidade máxima com que conseguem empurrar ele (m/s)
    liftMax: 3,          // poderes: velocidade máxima com que conseguem levantar ele do chão (m/s)
    str: 30, res: 0, tech: 25,     // atributos: Força (quebra a barra dos outros) e Resistência (aumenta a postura, combat/poise.js)
    poise: 90,           // "postura": dano que aguenta sem se abalar (golpes não o interrompem até quebrar)
    poiseRegen: 3.5,     // segundos sem apanhar para a postura começar a voltar
    opening: 1.2,        // brecha de verdade (s): depois de um golpe que o trava ele fica ofegante, sem atacar
    palmWindup: 0.6,     // Palma de Fogo dele: tempo de preparação (s)
    rageTempo: 0.85,     // fúria: duração dos golpes leves (x; menor = mais rápido)
    poiseRate: 12,       // postura que volta por segundo
    fireResist: 0.6,     // menos dano de fogo (0..0.95)
    pressure: 0.9,       // agressividade (0..1): quantos ataques emenda antes de respirar
    pace: 1,             // pausas entre os ataques (x): menor = mais frenético
    gallopSpeed: 1.5,    // caçando de longe, galopa nas quatro patas: velocidade (x a corrida)
    intro: true,         // entra rugindo
    glow: 1,             // brilho do fogo dele (x)
    moves: Object.fromEntries(Object.keys(KH_PATTERNS).map((id) => [id, 1])), // quanto usa cada ataque (x; 0 = nunca)
    fissure: true, fissureDamage: 16,                      // rasga o chão: fenda que corre até o alvo (fase 2)
    breath: true, breathDamage: 5, breathRange: 10,        // sopro de fogo varrido: dano por toque, alcance (m)
    eruptions: true, eruptionDamage: 18, eruptionDelay: 0.85, // chamas que brotam sob o alvo: dano, aviso antes (s)
    nova: true, novaDamage: 55, novaRadius: 19, novaBreak: 0.05, // Sol Negro: dano, raio (m), fração da vida que quebra a carga
    dodge: 0.35,         // chance de esquivar dos seus golpes
    parry: 0.3,          // chance de aparar e contra-atacar
    grab: 0.2,           // chance de agarrar
    grabRest: 5,         // depois de agarrar alguém, só agarra de novo após (s)
    grabBreath: 0.9,     // depois de jogar/arremessar, espera antes de atacar de novo (s): dá para levantar
    pinMax: 1.6,         // prendeu o alvo em golpes por esse tempo (s): termina o combo e respira (0 = nunca)
    escape: 0.4,         // chance de escapar saltando quando fica atordoado (choque, postura quebrada)
    dodgeLen: 0.65,      // distância da esquiva dele em relação à do jogador (x)
    diveSpeed: 48,       // golpe caindo do alto: velocidade (m/s); devagar o bastante para dar tempo de reagir
    burn: 2.5,           // segundos pegando fogo quando um golpe dele acerta (0 = não queima)
    fireball: true, firepalm: true, fireaura: true, leap: true, powerUp: true, sword: true,
    powerCd: 4.5,        // recarga entre poderes (s)
    leapCd: 11,          // recarga do Salto Meteoro (s)
    dashGrab: true,      // avança rápido e agarra (o dash do agarrão, como o jogador)
    dashGrabCd: 9,       // recarga do dash agarrão (s)
    dashGrabMin: 5,      // distância mínima do alvo (m)
    dashGrabMax: 16,     // distância máxima do alvo (m)
    jump: true,          // pulo de peito aberto quando o alvo está muito longe
    jumpMin: 14,         // distância mínima do alvo para pular (m)
    jumpCd: 3,           // recarga do pulo (s)
    jumpOften: 0.75,     // alvo longe: chance de saltar até ele em vez de correr
    jumpRest: 0.7,       // tempo agachado depois de cair (s; menor nas fases seguintes)
    climb: true,         // alvo em cima de um prédio (ou lá embaixo): salta até ele
    climbCd: 1.2,        // recarga desse salto (s)
    throwOften: 0.4,     // agarrou: chance de arremessar (o resto: esmaga, levanta e soca, salta com você)
    throwForce: 55,      // arremesso: força (m/s)
    throwUp: 10,         // arremesso: para cima (m/s)
    throwDamage: 18,     // arremesso: dano
    throwCrash: 0.45,    // arremesso: dano ao bater em parede ou chão (x)
    throwChase: 0.9,     // depois do arremesso: chance de saltar atrás de você na hora
    upper: true,         // soco ascendente: lança o jogador bem alto
    upperCd: 8,          // recarga (s)
    upperPower: 32,      // força para cima (m/s; altura = v² / 56)
    airGrab: true,       // alvo no ar: salta até ele e agarra
    airKick: true,       // alvo no ar: salta até ele e dá um chute voador
    upperChase: 0.9,     // depois do soco ascendente: chance de saltar atrás do jogador (chute ou agarrão)
    airCd: 5,            // recarga do salto até o alvo no ar (s)
    airMin: 2.2,         // altura mínima do alvo (m do chão)
    airMax: 45,          // altura máxima do alvo (m do chão)
    airRange: 28,        // distância máxima do alvo no chão (m)
    airSpeed: 34,        // velocidade do salto até o alvo (m/s)
    powerUpAt: 0.7,      // desperta (Power Up) com essa fração de vida
    enrageAt: 0.4,       // fúria (espada, mais rápido) com essa fração de vida
    enrageSpeed: 1.2,    // fúria: velocidade (x)
    enrageDamage: 1.3,   // fúria: dano (x)
    aggroRange: 70,      // vê jogadores até (m)
    xp: 4000,            // XP para cada jogador perto na derrota
    xpRange: 150,
    corpseTime: 14,      // segundos caído antes de sumir
  };
}

const rnd = (a, b) => a + Math.random() * (b - a);

export function createKheigars({ scene, colliders, health, combat, forms, dive = null, targets = () => [], castPower = () => false,
  powerUp = () => {}, scaleOf = () => null, emit = () => {}, stepFighter = false, view = null, settings = kheigarSettings(), onDive = null }) {
  const S = settings;
  const list = [];
  let nextId = 1;

  function spawn(pos, facing = 0, id = null) {
    const kid = id ?? nextId++;
    if (id != null) nextId = Math.max(nextId, id + 1);
    const ch = new Player(colliders, { position: pos, model: { skinColor: 0x9e2a12, clothColor: 0x140c0a, pantsColor: 0x140c0a } });
    ch.facing = facing;
    ch.runMul = S.speed;
    scene.add(ch.object);
    const k = {
      id: kid, netId: 'K' + kid, character: ch, gone: false, deadT: 0,
      awakened: false, enraged: false, boost: 1, cds: { power: 2, leap: 4, jump: 0.4, dgrab: 3, pu: 0, swap: 0, upper: 4, air: 1, grab: 0, breath: 0, climb: 0 },
      plan: null, grab: null,
    };
    const life = health.register({
      kind: 'boss', typeId: 'boss:' + KHEIGAR.id, name: KHEIGAR.name, boss: true, noRespawn: true, noDeathFx: true,
      maxHp: S.hp, getMaxHp: () => S.hp, pos: ch.position, body: ch, ownFall: true, maxEssence: 9999,
      get height() { return 1.8 * (ch.model.root.scale.y || 1); }, get radius() { return 0.45 * (ch.model.root.scale.x || 1); },
      getRoot: () => ch.object, active: () => !k.gone,
      elementResist: { fire: S.fireResist },
      // empurrão de poderes: só uma parte passa, e somar vários não faz ele voar (knockMax, liftMax).
      // Saltando por conta própria quase não desvia: o impulso dele não é freado nem aumentado
      knock(vx, vy, vz) {
        const v = ch.velocity, r = (1 - S.knockResist) * (1 - S.powerResist) * (k.plan ? 0.3 : 1), s0 = Math.hypot(v.x, v.z);
        const x = v.x + vx * r, z = v.z + vz * r, s = Math.hypot(x, z), c = Math.max(s0, S.knockMax), q = s > c ? c / s : 1;
        v.x = x * q; v.z = z * q;
        const up = Math.min(vy * r, S.liftMax); if (up > 1.2 && !k.plan) v.y = Math.max(v.y, up);
      },
      onDeath() { die(k); },
    });
    life.netId = k.netId;
    // postura = barra de resistência dele: quebrou, apanha de verdade até se recuperar
    Object.defineProperty(ch, 'palmWindup', { get: () => S.palmWindup, configurable: true });
    life.attrs = () => ({ str: S.str, res: S.res, tech: S.tech, base: S.poise, heavy: 2, delay: S.poiseRegen, rate: S.poiseRate, open: 1.6, back: 1 });
    life.onPoiseBreak = () => emit({ k: 'kh', e: 'break', a: k.netId });
    k.life = life;
    // forma de tigre (gigante): a forma monta o modelo e o tamanho; ele fica sempre nela
    ch.sizeMul = S.size;
    forms.set(ch, 'tiger', { quiet: !view });
    const f = combat.addFighter({ name: KHEIGAR.name, character: ch, life, team: 'boss', weapon: 'khclaws', owned: ['khclaws', 'khblade'] });
    f.netId = k.netId;
    f.reachMul = S.reach;
    k.fighter = f;
    k.enemy = null;
    k.ai = brainSettings({ mode: 'agressivo', reaction: 0.14, aggression: S.pressure, comboMax: 5,
      heavyChance: 0.35, parryChance: S.parry, dodgeChance: S.dodge, grabChance: S.grab, escapeChance: S.escape, speed: 1 });
    k.brain = createFighterBrain(f, k.ai, () => k.enemy); // só a defesa (aparar, esquivar, escapar); quem ataca é o director
    k.director = createDirector(k, { S, cast, crowd, airborne, floorOf, startPlan, emit, health, sealed, pinned, scaleOf,
      zone: (z) => addZone(k, z), cone: (dir, range, arc, dmg, o) => hitCone(k, dir, range, arc, dmg, o) });
    // queda rápida (Salto Meteoro). onDive: servidor calcula e avisa os navegadores
    dive?.attach(ch, { life, mul: () => dmgMul(k) * 1.4, onImpact: onDive ? (b, sp) => onDive(k, sp, dmgMul(k) * 1.4) : null });
    list.push(k);
    view?.dress(k);
    emit({ k: 'kh', e: 'spawn', a: k.netId });
    return k;
  }

  const dmgMul = (k) => S.damage * (k.enraged ? S.enrageDamage : 1) * (scaleOf(k.character)?.dmg || 1);

  function remove(k) {
    const i = list.indexOf(k);
    if (i >= 0) list.splice(i, 1);
    view?.undress(k);
    combat.removeFighter(k.fighter);
    forms.forget(k.character);
    health.unregister(k.life);
    scene.remove(k.character.object);
    k.fighter.endGrab?.('drop'); // não deixa ninguém preso na mão de quem sumiu
    const c = colliders.indexOf(k.character.selfCollider);
    if (c >= 0) colliders.splice(c, 1);
    for (const f of combat.fighters || []) if (f.target === k.life) f.target = null;
  }
  function clear() { for (const k of [...list]) remove(k); }

  // ---------- morte: cai de joelhos, ruge e desaba ----------
  function die(k) {
    if (k.dead) return;
    k.dead = true; k.deadT = 0; k.plan = null;
    k.fighter.interrupt();
    k.director.stop();
    for (let i = zones.length; i--;) if (zones[i].k === k) zones.splice(i, 1);
    powerUp(k, false);
    k.character.playAction(deathAction());
    // recompensa: todo jogador vivo perto ganha o XP
    const to = [];
    for (const t of targets()) if (t.life.alive && t.character.position.distanceTo(k.character.position) <= S.xpRange) to.push(t.id);
    emit({ k: 'kh', e: 'die', a: k.netId, xp: Math.round(S.xp), to });
  }

  // ---------- fogo no chão ----------
  // cada zona avisa onde vai explodir (evento 'tele': o navegador desenha o aviso e a explosão) e acerta na hora certa
  const zones = [];
  function addZone(k, z) {
    z.k = k; z.t = z.delay; z.y = floorAt(colliders, z.x, z.z, Math.max(k.character.position.y, k.enemy?.character.position.y ?? -99) + 1); zones.push(z);
    emit({ k: 'kh', e: 'tele', a: k.netId, x: +z.x.toFixed(2), z: +z.z.toFixed(2), y: +z.y.toFixed(2), r: z.r, d: +z.delay.toFixed(2), ...(z.kind ? { w: z.kind } : {}) });
  }
  function hurt(k, t, dmg, dx, dz, o) {
    if (t.life.ward?.block && health.guarded(t.life, k.life, dmg * dmgMul(k))) return; // campo protetor
    if (t.fighter?.iframes > 0) return;
    health.damage(t.life, dmg * dmgMul(k), { dk: 1, element: 'fire' });
    if (!t.life.alive) return;
    if (o.burn !== 0 && S.burn > 0) health.addDot?.(t.life, (health.settings.fireDps || 6) * 0.6, o.burn ?? S.burn);
    const held = t.fighter?.staggers ? !t.fighter.staggers(dmg, k.life) : false, n = Math.hypot(dx, dz) || 1, kx = dx / n * o.knock, kz = dz / n * o.knock;
    if (!held) t.fighter?.hurt({ stun: o.stun, heavy: o.stun > 0.5, up: o.up }, kx, kz, null);
    emit({ k: 'kh', e: 'hurt', a: k.netId, t: t.id, ...(held ? { hd: 1 } : {}), kx: +kx.toFixed(2), kz: +kz.toFixed(2), up: o.up, st: o.stun });
  }
  function runZones(dt) {
    for (let i = zones.length; i--;) {
      const z = zones[i]; if ((z.t -= dt) > 0) continue;
      zones.splice(i, 1);
      for (const t of targets()) {
        const p = t.character.position, dx = p.x - z.x, dz = p.z - z.z, d = Math.hypot(dx, dz);
        if (!t.life.alive || t.character.heldBy || d > z.r + 0.3 || p.y - z.y > (z.kind === 'nova' ? 14 : 3.2) || p.y - z.y < -3) continue;
        if (z.grp) { if (z.grp.has(t.id)) continue; z.grp.add(t.id); } // fendas do mesmo golpe não se somam no mesmo alvo
        hurt(z.k, t, z.dmg * (z.kind === 'nova' ? 1 - 0.45 * d / z.r : 1), dx, dz, z);
      }
    }
  }
  function hitCone(k, dir, range, arc, dmg, o) {
    const p = k.character.position;
    for (const t of targets()) {
      const q = t.character.position, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), a = Math.atan2(dx, dz) - dir;
      if (!t.life.alive || t.character.heldBy || d > range || q.y - p.y > 4 || (d > 1.2 && Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > arc * Math.PI / 360)) continue;
      hurt(k, t, dmg, dx, dz, o);
    }
  }

  // ---------- alvo ----------
  function pickTarget(k) {
    // já lutando: não desiste do alvo que foi jogado (ou correu) para longe
    const range = S.aggroRange * (k.enemy ? 3 : 1);
    let best = null, bd = range * range;
    const p = k.character.position;
    for (const t of targets()) {
      if (!t.life.alive) continue;
      const q = t.character.position, d = ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 + ((q.y - p.y) * 0.3) ** 2) * (k.enemy === t.fighter ? 0.6 : 1);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }

  // ---------- planos especiais (poderes, salto, Power Up, agarrão) ----------
  function cast(k, id, tp) {
    const ch = k.character;
    const aim = new THREE.Vector3(tp.x, tp.y + 1.1, tp.z);
    const dir = aim.clone().sub(ch.position).setY(0).normalize();
    ch.facing = Math.atan2(dir.x, dir.z);
    return castPower(k, id, aim.toArray(), dir.toArray());
  }

  // piso em que o alvo está (ou vai cair): terreno, laje ou telhado
  const floorOf = (tg) => { const c = tg.character, p = c.position; return c.grounded ? p.y : floorAt(colliders, p.x, p.z, p.y); };

  function startPlan(k, type, data = {}) { k.plan = { type, t: 0, ...data }; }

  // devolve { input, camYaw } enquanto o plano dura (null = acabou)
  function runPlan(k, dt, tg) {
    const P = k.plan, ch = k.character, f = k.fighter;
    P.t += dt;
    const tp = tg ? tg.character.position : null;
    const toT = tp ? Math.atan2(tp.x - ch.position.x, tp.z - ch.position.z) : ch.facing;
    const input = { forward: 0, right: 0, run: false, jump: false, flyToggle: false, up: 0, down: 0 };
    const camYaw = toT + Math.PI;
    if (P.type === 'powerup') {
      // carrega o Power Up (fica parado brilhando) e solta
      if (!P.on) { P.on = true; powerUp(k, true); emit({ k: 'kh', e: 'charge', a: k.netId }); }
      ch.faceTarget = toT;
      if (P.t >= P.hold) { powerUp(k, false); k.plan = null; }
      return { input, camYaw };
    }
    if (P.type === 'leap') {
      // Salto Meteoro: pula alto na direção do alvo e mergulha com tudo (queda rápida + fogo)
      if (!P.jumped) {
        P.jumped = true;
        const d = tp ? Math.hypot(tp.x - ch.position.x, tp.z - ch.position.z) : 8;
        const air = 1.15; // segundos no ar até o mergulho
        const sp = Math.min(22, d / air);
        ch.velocity.set(Math.sin(toT) * sp, 17, Math.cos(toT) * sp);
        ch.grounded = false;
        ch.facing = toT;
        emit({ k: 'kh', e: 'leap', a: k.netId });
      }
      input.forward = 1; input.run = true;
      // passou do ponto mais alto (ou já está em cima do alvo): mergulha
      if (P.t > 0.55) input.down = 1;
      if (P.t > 0.3 && ch.grounded) { k.plan = null; k.cds.leap = S.leapCd; }
      if (P.t > 3) k.plan = null;
      return { input, camYaw };
    }
    if (P.type === 'jump') {
      // pulo longo de peito aberto: arco alto, guiado até o alvo (sempre alcança) e cai com impacto
      // a altura do arco depende da distância e do piso do alvo: alcança telhado, laje e torre
      const G = 28;
      if (!P.jumped) {
        P.jumped = true;
        P.hold = S.jumpRest * (k.enraged ? 0.6 : k.awakened ? 0.8 : 1); // tempo agachado depois do impacto
        const d = tp ? Math.hypot(tp.x - ch.position.x, tp.z - ch.position.z) : 0, rise = tg ? floorOf(tg) - ch.position.y : 0;
        const v = THREE.MathUtils.clamp(12 + d * 0.25, 14, 34), vy0 = Math.min(110, Math.sqrt(Math.max(v * v, 2 * G * (rise + 3.5))));
        const fly = (vy0 + Math.sqrt(Math.max(0, vy0 * vy0 - 2 * G * rise))) / G;
        P.max = fly + 1.5; P.goal = tp ? { x: tp.x, y: tp.y, z: tp.z } : null;
        // subindo, a beirada do telhado de destino não segura ele por baixo; descendo, é piso.
        // Já tentou e outra coisa barrou (marquise, teto): desta vez só o piso do alvo existe para ele
        P.ghost = (k.climbFail || 0) > 0; P.soft = P.ghost || rise > 2;
        if (P.soft) ch.skipCol = (c) => { if (c.body || !P.goal) return true; return Math.abs(topOf(c) - P.goal.y) < 0.8 ? ch.velocity.y <= 0 : !P.ghost; };
        ch.velocity.y = vy0;
        ch.grounded = false;
        P.act = jumpAction(fly + 0.6);
        ch.playAction(P.act);
        emit({ k: 'kh', e: 'leap', a: k.netId });
        emit({ k: 'kh', e: 'jump', a: k.netId, d: +(fly + 0.6).toFixed(2) });
      }
      if (tg && !P.landed && !P.lock) { P.goal = { x: tp.x, y: floorOf(tg), z: tp.z }; }
      if (P.goal && !P.landed) {
        const tp = P.goal;
        // tempo que falta para chegar ao chão (altura do chão do alvo) e velocidade horizontal para cobrir a distância
        const dy = ch.position.y - tp.y;
        const under = tp.y - ch.position.y > 1 && ch.velocity.y <= 0; // não chegou na altura: desce encostado, sem forçar
        const tLeft = Math.max(dt * 2, (ch.velocity.y + Math.sqrt(Math.max(0, ch.velocity.y * ch.velocity.y + 2 * G * dy))) / G);
        const dx = tp.x - ch.position.x, dz = tp.z - ch.position.z, dist = Math.hypot(dx, dz);
        let stop = Math.min(dist, 1.6 * S.size);                  // cai colado no alvo, sem entrar nele
        if (stop > 0.6 && Math.abs(floorAt(colliders, tp.x - dx / dist * stop, tp.z - dz / dist * stop, tp.y) - tp.y) > 1.5) stop = 0.6; // telhado estreito: em cima dele
        if (tLeft < 0.22) P.lock = true; // no fim já escolheu onde cai: dá para esquivar
        const sp = under ? 4 : Math.min(70, Math.max(0, dist - stop) / tLeft);
        if (dist > 1e-3) { ch.velocity.x = dx / dist * sp; ch.velocity.z = dz / dist * sp; ch.facing = Math.atan2(dx, dz); }
      }
      if (!P.landed && (P.t > 0.3 && ch.grounded || P.t > P.max)) {
        P.landed = true; P.lt = 0;
        // impacto da queda: dano e onda em volta (mesmo código do mergulho)
        ch.keepFloor = ch.position.y > terrainHeight(ch.position.x, ch.position.z) + 1.5;
        if (P.t <= P.max) ch.onDiveLand?.(ch, 42);
        ch.keepFloor = false;
        k.climbFail = P.goal && Math.abs(ch.position.y - P.goal.y) > 2.2 && Math.hypot(P.goal.x - ch.position.x, P.goal.z - ch.position.z) < 30 ? (k.climbFail || 0) + 1 : 0;
        if (k.climbFail && k.climbFail < 3) P.hold = 0.25; // não chegou: tenta de novo já
        ch.velocity.x = ch.velocity.z = 0;
        ch.playAction(landAction(P.hold));
        emit({ k: 'kh', e: 'land', a: k.netId, d: P.hold });
      }
      if (P.landed) {
        // fica agachado com o soco no chão por um instante, depois volta a lutar
        P.lt += dt; ch.faceTarget = toT;
        if (P.lt >= P.hold) { k.plan = null; k.cds.jump = S.jumpCd * (k.enraged ? 0.6 : 1); k.cds.climb = k.climbFail > 2 ? 8 : k.climbFail ? 0 : S.climbCd; }
      }
      return { input, camYaw };
    }
    if (P.type === 'upper') {
      // soco ascendente: agacha carregando (aviso para o jogador esquivar) e lança bem alto
      ch.faceTarget = toT;
      if (!P.on) {
        P.on = true;
        f.target = tg?.life || null;
        if (!f.startLaunch()) { k.plan = null; return null; }
        emit({ k: 'kh', e: 'upper', a: k.netId });
      }
      if (f.state === 'launch') {
        if (P.t >= P.hold) f.releaseLaunch();
      } else if (f.state !== 'attack') { k.plan = null; k.cds.upper = S.upperCd * rnd(0.8, 1.2); k.cds.air = 0; k.chaseT = Math.random() < S.upperChase ? 3 : 0; }
      return { input, camYaw };
    }
    if (P.type === 'air') return runAirChase(k, dt, tg, input, camYaw);
    k.plan = null;
    return null;
  }

  // ---------- alvo no ar: salta até ele e agarra (P.mode 'grab') ou chuta (P.mode 'kick') ----------
  const airborne = (tg) => {
    const c = tg.character, h = c.position.y - terrainHeight(c.position.x, c.position.z);
    return !c.grounded && !c.heldBy && h >= S.airMin && h <= S.airMax;
  };
  function runAirChase(k, dt, tg, input, camYaw) {
    const P = k.plan, ch = k.character, f = k.fighter;
    const brake = (h, up) => {
      const v = ch.velocity, s = Math.hypot(v.x, v.z);
      if (s > h) { v.x *= h / s; v.z *= h / s; }
      v.y = Math.min(v.y, up);
    };
    const end = () => {
      // terminou no ar: o impulso do salto acaba (senão ele seguiria subindo como um foguete)
      if (!ch.grounded) brake(6, 5);
      k.plan = null; k.cds.air = S.airCd * (k.enraged ? 0.7 : 1) * rnd(0.8, 1.3); return { input, camYaw }; };
    if (f.state === 'grab' && f.grab?.hold) {
      // pegou no ar: mergulha esmagando no chão, ou arremessa (runGrab termina)
      k.grab = { combo: Math.random() < S.throwOften ? 'throw' : 'slam', t: 0.2, step: 0 };
      end();
      return null;
    }
    if (!tg || !tg.life.alive || f.state === 'hurt' || P.t > 2.5) return end();
    const t = tg.character, tp = t.position;
    if (!P.jumped) {
      P.jumped = true;
      P.left = THREE.MathUtils.clamp(ch.position.distanceTo(tp) / S.airSpeed, 0.35, 1);
      ch.grounded = false;
      const d = Math.max(0.1, P.left - 0.25);
      ch.playAction(jumpAction(d));
      emit({ k: 'kh', e: 'leap', a: k.netId });
      emit({ k: 'kh', e: 'jump', a: k.netId, d: +d.toFixed(2) });
    }
    P.left -= dt;
    // começa o golpe um pouco antes de chegar
    if (!P.act && P.left <= (P.mode === 'kick' ? 0.18 : 0.2)) {
      P.act = true;
      ch.action = null;
      ch.facing = camYaw - Math.PI;
      f.target = tg.life;
      if (f.state !== 'free' || !(P.mode === 'kick' ? f.startMove('flyKick') : f.startGrab(true, true))) return end();
    }
    if (P.act && f.state !== 'attack' && f.state !== 'grab') return end(); // terminou (acertou, errou ou foi aparado)
    const hitNow = f.state === 'attack' && f.hitDone[0]?.size > 0;
    if (!P.over && (hitNow || P.left < -0.25)) { P.over = true; brake(hitNow ? 4 : 10, hitNow ? 4 : 6); } // bateu: o impacto segura ele no ar
    const done = P.left < -0.25 || t.heldBy || hitNow;
    if (!done) {
      // voo guiado: mira onde o alvo vai estar quando chegar (parando colado nele)
      const tl = Math.max(dt, P.left), v = t.velocity;
      let ax = tp.x + v.x * tl, az = tp.z + v.z * tl, ay = tp.y + v.y * tl - (t.flying || t.grounded ? 0 : 14 * tl * tl);
      ay = Math.max(ay, terrainHeight(ax, az) + 0.2);
      const dx = ax - ch.position.x, dz = az - ch.position.z, d = Math.hypot(dx, dz) || 1e-3;
      const go = Math.max(0, d - (P.mode === 'kick' ? 1.3 : 0.9) * S.size) / d;
      ch.velocity.set(dx * go / tl, (ay - ch.position.y) / tl, dz * go / tl).clampLength(0, S.airSpeed * 2);
      ch.velocity.y += 28 * dt; // compensa a gravidade deste passo
      ch.grounded = false;
      ch.faceTarget = camYaw - Math.PI;
    }
    return { input, camYaw };
  }

  // agarrando alguém: escolhe uma das finalizações
  function runGrab(k, dt) {
    const f = k.fighter, ch = k.character, g = f.grab;
    const ph = g?.phase;
    if (!k.grab) k.grab = { combo: Math.random() < S.throwOften ? 'throw' : ['slam', 'lift', 'air'][Math.floor(Math.random() * 3)], t: 0, step: 0 };
    const G = k.grab;
    G.t += dt;
    if (ph === 'hold') {
      if (G.t < 0.45) return;
      if (G.combo === 'slam') f.command('light');                     // joga no chão
      else if (G.combo === 'lift') { f.grabKey(); G.t = 0; }          // levanta pelo pescoço
      else if (G.combo === 'throw') {                                 // arremesso carregado
        if (!f.throwCharge) f.startThrowCharge();
        else if (G.t > (ch.grounded ? 0.8 : 0.5)) f.releaseThrowCharge(); // no ar não dá tempo de carregar tudo
      } else if (G.combo === 'air') {                                 // pula e esmaga no ar
        if (!G.jumped) { G.jumped = true; ch.velocity.y = 15; ch.grounded = false; }
        else if (ch.position.y - terrainHeight(ch.position.x, ch.position.z) > combat.settings.airSlamMinHeight + 0.6 || G.t > 1.6) f.command('light');
      }
    } else if (ph === 'lift') {
      // pelo pescoço: socos e depois esmaga no chão
      if (G.t > 0.35 && G.step < 3) { if (f.grabAction('punch')) { G.step++; G.t = 0; } }
      else if (G.step >= 3 && G.t > 0.4) f.grabKey();
    }
  }

  // ---------- passo ----------
  function think(k, dt) {
    const ch = k.character, f = k.fighter, L = k.life;
    const NO = { forward: 0, right: 0, run: false, jump: false, flyToggle: false, up: 0, down: 0 };
    if (k.dead) { ch.update(dt, NO, ch.facing + Math.PI); return; }
    for (const c in k.cds) k.cds[c] = Math.max(0, k.cds[c] - dt);
    k.chaseT = Math.max(0, (k.chaseT || 0) - dt);
    L.essence = L.maxEssence;
    f.dmgMul = dmgMul(k);
    // painel muda a IA na hora
    k.ai.aggression = S.pressure; k.ai.parryChance = S.parry; k.ai.dodgeChance = S.dodge; k.ai.escapeChance = S.escape;
    f.throwPow = { force: S.throwForce, up: S.throwUp, dmg: S.throwDamage, crash: S.throwCrash, decay: 1.4, stun: 1.1, time: 0.8 };
    if (f.grab?.life) k.held = true;
    else if (k.held && f.grab?.phase === 'throw' && f.grab.done) {
      // arremessou: não respira, vai atrás (kh/brain.js, cena 'pursue')
      k.held = false; k.cds.grab = S.grabRest; emit({ k: 'kh', e: 'hurl', a: k.netId });
      if (Math.random() < S.throwChase) k.threw = true; else k.cds.breath = S.grabBreath;
    } else if (k.held) {
      // acabou de soltar alguém (jogou, arremessou ou a vítima escapou): respira e não agarra logo de novo
      k.held = false; k.cds.grab = S.grabRest; k.cds.breath = S.grabBreath;
    }
    // combo sem fim tira o controle do jogador: depois de um tempo apanhando seguido, ele ganha uma brecha
    const en = k.enemy;
    if (en && (en.state === 'hurt' || en.grabbedBy)) { k.pin = (k.pin || 0) + dt; k.unpin = 0; }
    else if ((k.unpin = (k.unpin || 0) + dt) > 0.5) k.pin = 0;
    if (S.pinMax > 0 && k.pin > S.pinMax && !f.grab?.life) {
      k.cds.breath = Math.max(k.cds.breath, S.grabBreath + Math.max(0, en.stunT || 0));
      f.buffered = null; k.pin = 0; // o roteiro atual acaba e ele rodeia até a pausa passar (kh/brain.js)
    }
    f.reachMul = S.reach;
    f.dodgeMul = S.dodgeLen;
    f.diveSpeed = S.diveSpeed;
    f.launchUp = S.upperPower;
    f.launchFwd = 0; // só joga para cima
    ch.sizeMul = S.size;
    ch.runMul = S.speed * (k.enraged ? S.enrageSpeed : 1) * (k.boost || 1);
    ch.speedScale = k.enraged ? S.enrageSpeed : 1;
    const tg = pickTarget(k);
    k.enemy = tg?.fighter || null;
    // Aumento Gravitacional: sem poderes (seal); esmagado (pin) também não salta, não avança nem agarra
    const pin = pinned(L), seal = sealed(L);
    if (pin && !k.wasPin) { f.interrupt(); ch.velocity.set(0, Math.min(0, ch.velocity.y), 0); }
    if ((pin && k.plan) || (seal && k.plan?.type === 'powerup')) k.plan = null;
    k.wasPin = pin;
    if (ch.skipCol && !(k.plan?.soft && !k.plan.landed)) ch.skipCol = null;

    // fases
    const frac = L.hp / L.maxHp;
    if (!k.awakened && frac <= S.powerUpAt && !seal) {
      k.awakened = true;
      emit({ k: 'kh', e: 'awake', a: k.netId }); // o resto da cena é do director
    }
    if (!k.enraged && frac <= S.enrageAt && !seal) {
      k.enraged = true;
      L.enraged = true;
      health.poise?.fill(L); // a fúria renova a postura
      emit({ k: 'kh', e: 'enrage', a: k.netId });
    }

    // saltos e Power Up: runPlan. Agarrando alguém: runGrab. O resto: director (kh/brain.js)
    let out = null;
    if (k.plan) out = runPlan(k, dt, tg);
    if (!out && f.state === 'grab') {
      runGrab(k, dt);
      out = { input: NO, camYaw: ch.facing + Math.PI };
    } else if (f.state !== 'grab') k.grab = null;
    if (!out) {
      out = k.director.update(dt, tg);
      ch.speedScale *= out.input.run ? 1 : 0.8; // espreitando: passos lentos e pesados
      ch.faceTarget = out.face;
    }

    ch.update(dt, out.input, out.camYaw);
    // fica dentro do mundo
    ch.position.x = THREE.MathUtils.clamp(ch.position.x, -WORLD_HALF, WORLD_HALF);
    ch.position.z = THREE.MathUtils.clamp(ch.position.z, -WORLD_HALF, WORLD_ZMAX);
  }

  // quantos inimigos em volta (Aura de Fogo)
  function crowd(k) {
    let n = 0;
    for (const t of targets()) if (t.life.alive && t.character.position.distanceTo(k.character.position) < 5) n++;
    return n;
  }

  function update(dt) {
    runZones(dt);
    for (const k of [...list]) {
      think(k, dt);
      if (stepFighter) k.fighter.update(dt);
      if (k.dead) { k.deadT += dt; if (k.deadT > S.corpseTime) k.gone = true; }
      if (k.gone) remove(k);
    }
    view?.update(dt, list);
  }

  // golpe dele acertou: a vítima pega fogo um pouco
  function onHit(attacker, targetLife, res) {
    const k = list.find((x) => x.fighter === attacker);
    if (!k || !targetLife?.alive || S.burn <= 0 || !(res === 'hit' || res === 'chit' || res === 'armor')) return;
    health.addDot?.(targetLife, (health.settings.fireDps || 6) * 0.6, S.burn);
  }

  // boss vivo mais perto (barra de vida, câmera)
  function nearest(pos, range = Infinity) {
    let best = null, bd = range;
    for (const k of list) {
      if (!k.life.alive) continue;
      const d = Math.hypot(k.character.position.x - pos.x, k.character.position.z - pos.z);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }

  // golpe dele queima (quem tem autoridade) e solta chamas no alvo (visual)
  combat.on('hit', ({ attacker, target, res }) => {
    onHit(attacker, target, res);
    if (view && (res === 'hit' || res === 'chit') && list.some((k) => k.fighter === attacker)) view.hit(target);
  });

  return { settings: S, list, zones, spawn, remove, clear, update, nearest, onHit, byNetId: (id) => list.find((k) => k.netId === id) || null };
}

// pulo de peito aberto (também usada no navegador do multiplayer): peito para frente,
// cabeça erguida, braços e pernas abertos para trás
export function jumpAction(dur = 1.6) {
  return {
    dur, kh: 'khJump', blendIn: 0.12, blendOut: 0.25,
    pose(m, t, w) {
      const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
      const sway = Math.sin(t * 5) * 0.04; // tremida leve do corpo no ar
      L(m.torso.rotation, 'x', -0.38 + sway);
      L(m.head.rotation, 'x', -0.3);
      L(m.armL.rotation, 'x', 0.9); L(m.armR.rotation, 'x', 0.9);   // braços para trás
      L(m.armL.rotation, 'z', -0.85); L(m.armR.rotation, 'z', 0.85); // e abertos para os lados
      L(m.legL.rotation, 'x', 0.7 + sway); L(m.legR.rotation, 'x', 0.55 - sway); // pernas para trás
      L(m.legL.rotation, 'z', -0.3); L(m.legR.rotation, 'z', 0.3);   // e abertas
    },
  };
}

// pouso do pulo: semi agachado, um braço esmaga o chão e o outro aponta para o alto
export function landAction(dur = 0.9) {
  return {
    dur, kh: 'khLand', blendIn: 0.05, blendOut: 0.3, lockMove: true,
    pose(m, t, w) {
      const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
      const hit = THREE.MathUtils.smoothstep(t, 0, 0.12);                       // desce de uma vez
      const up = THREE.MathUtils.smoothstep(t, 0.05, 0.3) * (1 - THREE.MathUtils.smoothstep(t, dur - 0.3, dur));
      L(m.torso.rotation, 'x', 0.6 * hit);
      L(m.head.rotation, 'x', -0.45 * hit);                                     // olha para frente
      L(m.legL.rotation, 'x', -1.05 * hit); L(m.legL.rotation, 'z', -0.2 * hit); // agachado: uma perna dobrada à frente
      L(m.legR.rotation, 'x', 0.35 * hit); L(m.legR.rotation, 'z', 0.25 * hit);  // a outra estendida atrás
      L(m.armR.rotation, 'x', -0.55 * hit); L(m.armR.rotation, 'z', 0.15 * hit); // braço direito: soco no chão
      L(m.armL.rotation, 'z', -2.9 * up); L(m.armL.rotation, 'x', -0.25 * up);   // braço esquerdo: para o alto
    },
  };
}

// pose da derrota (também usada no navegador do multiplayer): de joelhos, ruge para o céu e desaba
export function deathAction() {
  return {
    dur: 1e9, kh: 'khDeath', lockMove: true,
    pose(m, t, w) {
      const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
      const kneel = THREE.MathUtils.smoothstep(t, 0, 0.5);
      const roar = THREE.MathUtils.smoothstep(t, 0.6, 1.0) * (1 - THREE.MathUtils.smoothstep(t, 1.9, 2.3));
      const fall = THREE.MathUtils.smoothstep(t, 2.2, 2.9);
      L(m.legL.rotation, 'x', -1.4 * kneel); L(m.legR.rotation, 'x', 0.2 * kneel);
      L(m.torso.rotation, 'x', 0.35 * kneel - 0.6 * roar + 0.3 * fall);
      L(m.head.rotation, 'x', -0.7 * roar);
      L(m.armL.rotation, 'z', -1.2 * roar); L(m.armR.rotation, 'z', 1.2 * roar);
      L(m.armL.rotation, 'x', -0.5 * roar + 0.4 * kneel); L(m.armR.rotation, 'x', -0.5 * roar + 0.4 * kneel);
      m.root.rotation.x = 1.45 * fall;
    },
  };
}

// lado do jogo: mostra o título, dá o XP e os efeitos dos eventos 'kh'
export const KH_EVENTS = {
  spawn: ['KHEIGAR', 'o Tigre das Chamas', 4.5],
  awake: ['AS CHAMAS DESPERTAM', 'Kheigar concentra o seu poder', 3],
  enrage: ['FÚRIA DE KHEIGAR', 'a lâmina solar foi sacada', 3.5],
  die: ['KHEIGAR DERROTADO', 'as chamas se apagam', 5],
};
