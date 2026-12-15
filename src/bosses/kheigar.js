import * as THREE from 'three';
import { Player } from '../player.js';
import { terrainHeight, WORLD_HALF } from '../terrain.js';
import { createFighterBrain, brainSettings } from '../combat/ai.js';

// ---------------------------------------------------------------------------
// Boss "Kheigar, o Tigre das Chamas": um LUTADOR de verdade (mesmo corpo, golpes e regras do
// jogador) na forma de tigre, gigante e de fogo. Usa TODOS os golpes corpo a corpo do jogo:
//   punhos (jab → direto → gancho → uppercut, soco pesado, chutes, soco correndo, contra-ataque),
//   espada na fúria (cortes, estocada, golpe esmagador, corte giratório), agarrar (jogar no chão,
//   levantar pelo pescoço e socar, arremesso carregado, esmagar no ar) e a queda rápida (Salto Meteoro).
// Poderes de fogo (Bola, Palma, Aura) e o Power Up. Golpes queimam; fogo quase não o machuca.
// Fases: desperta (Power Up) → fúria (espada, mais rápido, aura) → derrota épica.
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
    poise: 90,           // "postura": dano que aguenta sem se abalar (golpes não o interrompem até quebrar)
    poiseRegen: 3.5,     // segundos sem apanhar para a postura começar a voltar
    poiseRate: 12,       // postura que volta por segundo
    fireResist: 0.6,     // menos dano de fogo (0..0.95)
    aggression: 0.9,     // quanto ataca (0..1)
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
    jumpMin: 26,         // distância mínima do alvo para pular (m)
    jumpCd: 6,           // recarga do pulo (s)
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
      awakened: false, enraged: false, poise: S.poise, cds: { power: 2, leap: 4, jump: 1, dgrab: 3, pu: 0, swap: 0, upper: 4, air: 1, grab: 0, breath: 0 },
      plan: null, grab: null, swapT: 0, lastHurt: 0,
    };
    const life = health.register({
      kind: 'boss', typeId: 'boss:' + KHEIGAR.id, name: KHEIGAR.name, boss: true, noRespawn: true, noDeathFx: true,
      maxHp: S.hp, getMaxHp: () => S.hp, pos: ch.position, body: ch, ownFall: true, maxEssence: 9999,
      get height() { return 1.8 * (ch.model.root.scale.y || 1); }, get radius() { return 0.45 * (ch.model.root.scale.x || 1); },
      getRoot: () => ch.object, active: () => !k.gone,
      elementResist: { fire: S.fireResist },
      knock(vx, vy, vz) { const r = 1 - S.knockResist; ch.velocity.x += vx * r; ch.velocity.z += vz * r; ch.velocity.y = Math.max(ch.velocity.y, vy * r); },
      onDeath() { die(k); },
    });
    life.netId = k.netId;
    k.life = life;
    // forma de tigre (gigante): a forma monta o modelo e o tamanho; ele fica sempre nela
    ch.sizeMul = S.size;
    forms.set(ch, 'tiger', { quiet: !view });
    const f = combat.addFighter({ name: KHEIGAR.name, character: ch, life, team: 'boss', weapon: 'fists' });
    f.netId = k.netId;
    f.reachMul = S.reach;
    // postura: golpes não interrompem enquanto ela aguenta (quebrou: apanha de verdade)
    f.superArmor = (hit) => {
      k.lastHurt = 0;
      if (k.poise <= 0) return false;
      k.poise -= hit.dmg * (hit.heavy ? 2 : 1);
      if (k.poise > 0) return true;
      emit({ k: 'kh', e: 'break', a: k.netId });
      return false; // quebrou agora: este golpe atordoa
    };
    k.fighter = f;
    k.enemy = null;
    k.ai = brainSettings({ mode: 'agressivo', reaction: 0.14, aggression: S.aggression, comboMax: 5,
      heavyChance: 0.35, parryChance: S.parry, dodgeChance: S.dodge, grabChance: S.grab, escapeChance: S.escape, speed: 1 });
    k.brain = createFighterBrain(f, k.ai, () => k.enemy);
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
    powerUp(k, false);
    k.character.playAction(deathAction());
    // recompensa: todo jogador vivo perto ganha o XP
    const to = [];
    for (const t of targets()) if (t.life.alive && t.character.position.distanceTo(k.character.position) <= S.xpRange) to.push(t.id);
    emit({ k: 'kh', e: 'die', a: k.netId, xp: Math.round(S.xp), to });
  }

  // ---------- alvo ----------
  function pickTarget(k) {
    // já lutando: não desiste do alvo que foi jogado (ou correu) para longe
    const range = S.aggroRange * (k.enemy ? 3 : 1);
    let best = null, bd = range * range;
    const p = k.character.position;
    for (const t of targets()) {
      if (!t.life.alive) continue;
      const d = t.character.position.distanceToSquared(p) * (k.enemy === t.fighter ? 0.6 : 1);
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
      const vy0 = 21, G = 28;
      P.hold = 0.9; // tempo agachado depois do impacto
      if (!P.jumped) {
        P.jumped = true;
        ch.velocity.y = vy0;
        ch.grounded = false;
        P.act = jumpAction(2 * vy0 / G + 0.6);
        ch.playAction(P.act);
        emit({ k: 'kh', e: 'jump', a: k.netId, d: +(2 * vy0 / G + 0.6).toFixed(2) });
      }
      if (tp && !P.landed) {
        // tempo que falta para chegar ao chão (altura do chão do alvo) e velocidade horizontal para cobrir a distância
        const dy = ch.position.y - tp.y;
        const tLeft = Math.max(dt * 2, (ch.velocity.y + Math.sqrt(Math.max(0, ch.velocity.y * ch.velocity.y + 2 * G * dy))) / G);
        const dx = tp.x - ch.position.x, dz = tp.z - ch.position.z, dist = Math.hypot(dx, dz);
        const stop = Math.min(dist, 1.6 * S.size);                // cai colado no alvo, sem entrar nele
        const sp = Math.min(70, Math.max(0, dist - stop) / tLeft);
        if (dist > 1e-3) { ch.velocity.x = dx / dist * sp; ch.velocity.z = dz / dist * sp; ch.facing = Math.atan2(dx, dz); }
      }
      if (!P.landed && (P.t > 0.3 && ch.grounded || P.t > 3.5)) {
        P.landed = true; P.lt = 0;
        // impacto da queda: dano e onda em volta (mesmo código do mergulho)
        if (P.t <= 3.5) ch.onDiveLand?.(ch, 42);
        ch.velocity.x = ch.velocity.z = 0;
        ch.playAction(landAction(P.hold));
        emit({ k: 'kh', e: 'land', a: k.netId, d: P.hold });
      }
      if (P.landed) {
        // fica agachado com o soco no chão por um instante, depois volta a lutar
        P.lt += dt; ch.faceTarget = toT;
        if (P.lt >= P.hold) { k.plan = null; k.cds.jump = S.jumpCd; }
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
      k.grab = { combo: Math.random() < 0.7 ? 'slam' : 'throw', t: 0.2, step: 0 };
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
    if (!k.grab) k.grab = { combo: ['slam', 'lift', 'throw', 'air'][Math.floor(Math.random() * 4)], t: 0, step: 0 };
    const G = k.grab;
    G.t += dt;
    if (ph === 'hold') {
      if (G.t < 0.45) return;
      if (G.combo === 'slam') f.command('light');                     // joga no chão
      else if (G.combo === 'lift') { f.grabKey(); G.t = 0; }          // levanta pelo pescoço
      else if (G.combo === 'throw') {                                 // arremesso carregado
        if (!f.throwCharge) f.startThrowCharge();
        else if (G.t > (ch.grounded ? 1.4 : 0.55)) f.releaseThrowCharge(); // no ar não dá tempo de carregar tudo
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
    // postura volta depois de um tempo sem apanhar
    k.lastHurt += dt;
    if (k.poise <= 0 && f.state !== 'hurt') k.poise = S.poise; // quebrou e já se recuperou do atordoamento: renova
    else if (k.lastHurt > S.poiseRegen && k.poise < S.poise) k.poise = Math.min(S.poise, k.poise + S.poiseRate * dt);
    f.dmgMul = dmgMul(k);
    // painel muda a IA na hora
    k.ai.aggression = S.aggression; k.ai.parryChance = S.parry; k.ai.dodgeChance = S.dodge; k.ai.escapeChance = S.escape;
    if (f.grab?.life) k.held = true;
    else if (k.held) {
      // acabou de soltar alguém (jogou, arremessou ou a vítima escapou): respira e não agarra logo de novo
      k.held = false; k.cds.grab = S.grabRest; k.cds.breath = S.grabBreath;
    }
    // combo sem fim tira o controle do jogador: depois de um tempo apanhando seguido, ele ganha uma brecha
    const en = k.enemy;
    if (en && (en.state === 'hurt' || en.grabbedBy)) { k.pin = (k.pin || 0) + dt; k.unpin = 0; }
    else if ((k.unpin = (k.unpin || 0) + dt) > 0.5) k.pin = 0;
    if (S.pinMax > 0 && k.pin > S.pinMax && !f.grab?.life) {
      k.cds.breath = Math.max(k.cds.breath, S.grabBreath + Math.max(0, en.stunT || 0));
      k.brain.state.comboLeft = 0; f.buffered = null; k.pin = 0;
    }
    k.ai.grabChance = k.cds.grab > 0 ? 0 : S.grab;
    if (k.cds.breath > 0) k.brain.state.rest = Math.max(k.brain.state.rest, k.cds.breath);
    f.reachMul = S.reach;
    f.dodgeMul = S.dodgeLen;
    f.diveSpeed = S.diveSpeed;
    f.launchUp = S.upperPower;
    f.launchFwd = 0; // só joga para cima
    ch.sizeMul = S.size;
    ch.runMul = S.speed * (k.enraged ? S.enrageSpeed : 1);
    ch.speedScale = k.enraged ? S.enrageSpeed : 1;
    const tg = pickTarget(k);
    k.enemy = tg?.fighter || null;

    // fases
    const frac = L.hp / L.maxHp;
    if (!k.awakened && frac <= S.powerUpAt) {
      k.awakened = true;
      emit({ k: 'kh', e: 'awake', a: k.netId });
      if (S.powerUp && !k.plan) { f.interrupt(); startPlan(k, 'powerup', { hold: 2.4 }); }
    }
    if (!k.enraged && frac <= S.enrageAt) {
      k.enraged = true;
      L.enraged = true;
      k.poise = S.poise; // a fúria renova a postura
      emit({ k: 'kh', e: 'enrage', a: k.netId });
      if (S.fireaura && tg && f.state === 'free' && !k.plan) cast(k, 'fireaura', tg.character.position);
      k.swapT = 0.8; // logo saca a espada
    }

    // agarrar: a IA decide (grabChance); as finalizações ficam em runGrab
    let out = null;
    if (k.plan) out = runPlan(k, dt, tg);
    if (!out && f.state === 'grab') {
      runGrab(k, dt);
      out = { input: NO, camYaw: ch.facing + Math.PI };
    } else if (f.state !== 'grab') k.grab = null;
    if (!out) out = k.brain.update(dt);

    // táticas: só livre (sem golpe, sem animação de poder)
    if (tg && !k.plan && f.state === 'free' && (!ch.action || ch.action.combat) && ch.grounded) {
      const tp = tg.character.position;
      const d = Math.hypot(tp.x - ch.position.x, tp.z - ch.position.z);
      const r = Math.random();
      const busyTarget = tg.fighter?.state === 'hurt';
      if ((S.airGrab || S.airKick) && k.cds.air <= 0 && d <= S.airRange && airborne(tg) && (k.chaseT > 0 || r < dt * 5)) {
        // alvo no ar (pulou, voando ou lançado pelo soco ascendente): vai buscar
        startPlan(k, 'air', { mode: S.airGrab && (!S.airKick || (k.cds.grab <= 0 && Math.random() < 0.5)) ? 'grab' : 'kick' });
      } else if (k.cds.breath > 0) { /* respirando depois do agarrão */ }
      else if (S.upper && k.cds.upper <= 0 && d < 1.8 * S.reach && tg.character.grounded && !busyTarget && r < dt * 2.5) startPlan(k, 'upper', { hold: rnd(0.4, 0.75) });
      else if (S.dashGrab && k.cds.dgrab <= 0 && d >= S.dashGrabMin && d <= S.dashGrabMax && !busyTarget && k.cds.grab <= 0 && r < dt * 1.2 && f.grabCd <= 0) {
        // dash do agarrão: o mesmo avanço rápido do jogador; se pegar, o runGrab escolhe a finalização
        k.cds.dgrab = S.dashGrabCd * rnd(0.8, 1.2);
        ch.faceTarget = Math.atan2(tp.x - ch.position.x, tp.z - ch.position.z);
        ch.facing = ch.faceTarget;
        f.startGrab(true);
      } else if (S.jump && k.cds.jump <= 0 && d >= S.jumpMin && r < dt * 3) startPlan(k, 'jump');
      else if (S.leap && k.cds.leap <= 0 && d > 8 && d < 24 && r < dt * 1.2) startPlan(k, 'leap');
      else if (k.cds.power <= 0 && !busyTarget) {
        let id = null;
        if (S.fireball && d > 7 && r < dt * 1.5) id = 'fireball';
        else if (S.firepalm && d > 1.8 && d < 5.5 && r < dt * 0.7) id = 'firepalm';
        else if (S.fireaura && d < 5 && (k.enraged || crowd(k) >= 2) && r < dt * 0.5) id = 'fireaura';
        if (id && cast(k, id, tp)) k.cds.power = S.powerCd * (k.enraged ? 0.7 : 1) * rnd(0.8, 1.3);
      }
      if (!k.plan && S.powerUp && k.awakened && k.cds.pu <= 0 && d > 11 && !scaleOf(ch) && r < dt * 0.25) {
        startPlan(k, 'powerup', { hold: rnd(1.6, 2.6) });
        k.cds.pu = 30;
      }
    }
    // fúria: troca entre punhos e espada de tempos em tempos
    if (S.sword && k.enraged && f.state === 'free' && !k.plan) {
      k.swapT -= dt;
      if (k.swapT <= 0) { f.toggleWeapon(); k.swapT = f.weapons.id === 'sword' ? rnd(12, 18) : rnd(6, 9); }
    } else if (!k.enraged && f.weapons.id !== 'fists' && f.state === 'free') f.weapons.set('fists');

    ch.update(dt, out.input, out.camYaw);
    // fica dentro do mundo
    ch.position.x = THREE.MathUtils.clamp(ch.position.x, -WORLD_HALF, WORLD_HALF);
    ch.position.z = THREE.MathUtils.clamp(ch.position.z, -WORLD_HALF, WORLD_HALF);
  }

  // quantos inimigos em volta (Aura de Fogo)
  function crowd(k) {
    let n = 0;
    for (const t of targets()) if (t.life.alive && t.character.position.distanceTo(k.character.position) < 5) n++;
    return n;
  }

  function update(dt) {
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

  return { settings: S, list, spawn, remove, clear, update, nearest, onHit, byNetId: (id) => list.find((k) => k.netId === id) || null };
}

// pulo de peito aberto (também usada no navegador do multiplayer): peito para frente,
// cabeça erguida, braços e pernas abertos para trás
export function jumpAction(dur = 1.6) {
  return {
    dur, blendIn: 0.12, blendOut: 0.25,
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
    dur, blendIn: 0.05, blendOut: 0.3, lockMove: true,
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
    dur: 1e9, lockMove: true,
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
