import * as THREE from 'three';
import { createHold } from './hold.js';
import { terrainHeight } from '../terrain.js';

// ---------------------------------------------------------------------------
// Lutador: a lógica de combate de UM personagem (jogador, boneco de treino, inimigo humano).
// Não sabe quem controla: teclado e IA chamam os mesmos comandos:
//     fighter.light()  fighter.heavy()  fighter.dodge(dx, dz)  fighter.toggleWeapon()
// e não sabe desenhar: só chama o animador (anim/animator.js), então trocar as animações
// pelo modelo 3D não muda nada aqui.
//
// Estados: 'free' (livre) | 'attack' (golpeando) | 'dodge' (esquivando) | 'hurt' (apanhando)
//          'launch' (carregando o soco ascendente: Espaço + pesado)
//          'parry' (aparando: V) | 'grab' (agarrando: G; fase em fighter.grab.phase)
//
// Troca de socos:
//   parry()        aparar: um golpe de frente na janela é anulado, quem bateu fica tonto e
//                  sai um contra-ataque sozinho (golpe 'counter' da arma, dano x counterDamage)
//   golpe na brecha: acertar alguém no COMEÇO do golpe dele (antes da janela de acerto) = mais dano/atordoa
//   dodge() apanhando ou agarrado = escape (gasta a recarga escapeCooldown)
//   grabKey()      agarrar; segurando: G de novo levanta pelo pescoço / põe no chão,
//                  light() joga no chão, heavy() arremessa, dodge() solta
//
// createFighter({ name, character, life, animator, weapons, world })
//   character  controlador de corpo (Player): position, velocity, facing, action, grounded
//   life       entidade do sistema de vida (health.register)
//   weapons    porta-armas (weapons.js createWeaponHolder)
//   world      { settings, targets(self), health, fx, shake, hitstop(s), trail(), events }
// ---------------------------------------------------------------------------

const V = new THREE.Vector3();
const _gp = new THREE.Vector3(); // ponto de agarrão do rig (holdPoint)
const angTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createFighter({ name, character, life, animator, weapons, world, team = 'neutral' }) {
  const S = world.settings;
  const f = {
    name, character, life, animator, weapons, team,
    cs: S,                   // regras do combate (core.js combatSettings), para a IA
    state: 'free',
    move: null, moveId: null, moveT: 0, moveAct: null,
    buffered: null,          // próximo comando guardado durante o golpe: 'light' | 'heavy'
    hitDone: [],             // por janela de acerto: alvos já atingidos
    combo: 0,                // golpes seguidos no combo atual
    hitStreak: 0, streakT: 0, // acertos seguidos (contador na tela)
    dodgeT: 0, dodgeDur: 0, dodgeCd: 0, iframes: 0,
    stunT: 0,
    parryT: 0, parryCd: 0,   // aparar: tempo desde que começou / recarga
    mash: 0,                 // agarrado: apertos de escape acumulados (precisa de vários)
    throwCharge: null,        // carregando a força do arremesso (segurando o botão direito)
    escapeCd: 0,             // escape (esquiva apanhando ou agarrado): recarga
    launch: null,            // carregando o soco ascendente: { t, follow }
    launchPow: null,         // força do soco que saiu: { up, dmg, c }
    launchFwd: null,         // NPCs: impulso para frente fixo (null = carga e Força)
    launchUp: null,          // NPCs: velocidade para cima fixa (null = carga e atributo Força)
    grab: null,              // agarrando: { phase: 'reach'|'hold'|'lift'|'slam'|'throw', t, dur, hold, life, vf, lifted }
    grabCd: 0,
    grabbedBy: null,         // lutador que está me segurando
    target: null,            // entidade travada (life de outro ser)
    combatT: 0,              // tempo desde a última ação de combate (postura de guarda)
    dmgMul: 1,
    spinBase: 0,
    slamDone: false,
    get attacking() { return this.state === 'attack'; },
    get weapon() { return weapons.def; },
    // fração do golpe (0..1)
    get u() { return this.move ? this.moveT / this.move.dur : 0; },

    // voando: só golpeia se airAttack (esquiva continua só no chão)
    // socos (punhos) ficam mais fortes com o atributo Força (punchMul, progress.js)
    poise() { return world.poise.frac(life); }, // barra de resistência: 0..1, -1 = quebrada
    strikeMul() { return (weapons.id === 'fists' ? (this.punchMul || 1) : 1) * (world.health.might?.(life) ?? 1); }, // might: enfraquecido (Campo Astral)
    // multiplicador do golpe atual (contra-ataque bate mais forte)
    moveMul() { return this.move && this.move.counter ? S.counterDamage : 1; },

    canAct() { return life.alive && S.enabled && !character.heldBy && (!character.flying || S.airAttack); },

    // dentro da Torre Áurea ninguém ataca (src/world/shield.js)
    pacified() { if (!life.safe) return false; world.events?.emit('pacified', this); return true; },

    light() { this.command('light'); },
    heavy() { this.command('heavy'); },

    command(type) {
      if (!this.canAct() || this.pacified()) return false;
      this.combatT = 0;
      // segurando alguém: leve = jogar no chão, pesado = arremessar
      // pelo pescoço: leve = soco (dano reduzido, pode repetir)
      if (this.state === 'grab') return this.grabAction(type === 'heavy' ? 'throw' : this.grab?.phase === 'lift' ? 'punch' : 'slam');
      if (this.state === 'attack') {
        // guarda para encadear (se ainda não passou do ponto)
        this.buffered = type;
        return true;
      }
      if (this.state !== 'free') { this.buffered = type; return false; }
      // ação de outro sistema (poder) em andamento
      if (character.action && !character.action.combat) return false;
      const w = this.weapon;
      const hs = Math.hypot(character.velocity.x, character.velocity.z);
      let id = w.start[type];
      const air = !character.grounded && !character.flying;
      const run = !!character.lastInput?.run, locked = !!(this.target && this.target.alive);
      if (type === 'light' && w.start.dashLight && hs > S.dashSpeed && character.grounded) id = w.start.dashLight;
      // no ar: leve começa o combo aéreo; pesado com alvo travado cai com impacto no alvo
      if (air && S.airCombo && type === 'light' && w.start.airLight) id = w.start.airLight;
      if (air && S.airDive && type === 'heavy' && locked && w.start.airHeavy) id = w.start.airHeavy;
      // Shift + pesado com alvo travado (no chão): investida até o alvo que atordoa
      if (!air && S.dashHeavy && type === 'heavy' && run && locked && w.start.dashHeavy) id = w.start.dashHeavy;
      this.combo = 0;
      return this.startMove(id);
    },

    startMove(id) {
      const m = this.weapon.moves[id];
      if (!m) return false;
      this.state = 'attack'; this.move = m; this.moveId = id; this.moveT = 0; this.buffered = null;
      this.hitDone = m.hits.map(() => new Set());
      this.combo++;
      this.slamDone = false;
      this.spinBase = character.facing;
      this.diveVel = null; this.diveLanded = false;
      // combo aéreo: cada golpe dá uma flutuada (fica no ar enquanto bate)
      if (m.air && !character.grounded) { character.velocity.y = Math.max(character.velocity.y, S.airHang); }
      // queda no alvo: direção decidida agora e não muda mais (não persegue)
      if (m.dive) {
        const p = character.position, t = this.target && this.target.alive ? this.target.pos : null;
        const tx = t ? t.x : p.x + Math.sin(character.facing) * 6, tz = t ? t.z : p.z + Math.cos(character.facing) * 6;
        const ty = t ? t.y : terrainHeight(tx, tz);
        V.set(tx - p.x, Math.min(-1.5, ty - p.y), tz - p.z).normalize().multiplyScalar(this.diveSpeed || S.airDiveSpeed);
        this.diveVel = V.clone();
        character.facing = Math.atan2(V.x, V.z);
      }
      const dur = m.dur * S.speed * (this.tempo || 1);
      const fwd = () => character.facing;
      const self = this;
      this.moveAct = animator.play(m.clip, {
        dur, lockMove: true,
        face: m.dive ? character.facing : () => self.aimAngle(),
        turn: m.spin ? 60 : 14,
        drive: (t) => self.lungeDrive(t / dur, fwd()),
      });
      if (this.moveAct) this.moveAct.combat = true;
      world.events?.emit('move', this, m);
      return true;
    },

    // ---------- soco ascendente (lança o oponente) ----------
    // começa a carregar; releaseLaunch() solta o soco. follow = sobe junto sem precisar segurar Espaço (celular)
    startLaunch(follow = false) {
      if (!S.launcher || this.pacified() || !this.canAct() || character.flying || !this.weapon.moves.launcher) return false;
      // acabou de pular (Espaço logo antes do pesado): cancela o pulo; depois disso o pesado no ar é outro golpe
      const air = !character.grounded;
      if (air && (character.airT > S.launchJumpWindow || character.velocity.y <= 0)) return false;
      if (this.state === 'attack') {
        // o pesado foi apertado antes do Espaço: troca o começo do golpe pela carga
        if (this.move.kind !== 'heavy' || this.moveId === 'launcher' || this.move.air || this.move.dive || !this.inStartup()) return false;
        this.interrupt();
      }
      if (this.state !== 'free' || (character.action && !character.action.combat)) return false;
      if (air) { character.velocity.y = -16; character.jumpSlam = 0; }
      this.state = 'launch'; this.launch = { t: 0, follow }; this.buffered = null; this.combatT = 0;
      const a = animator.play('launchCharge', { dur: S.launchHoldMax + 1, lockMove: true, blendIn: 0.12, blendOut: 0.05, face: () => this.aimAngle(), turn: 20 });
      if (a) a.combat = true;
      this.moveAct = a;
      return true;
    },
    launchFrac() { return this.launch ? Math.min(1, this.launch.t / Math.max(0.05, S.launchChargeTime)) : 0; },
    // força do soco: tempo segurando x atributo Força (raiz: a Força multiplica a ALTURA)
    launchPower(c) {
      const up = this.launchUp ?? Math.min(S.launchUpCap, (S.launchUpMin + (S.launchUpMax - S.launchUpMin) * c) * Math.sqrt(this.punchMul || 1));
      const fwd = this.launchFwd ?? (S.launchFwdMin + (S.launchFwdMax - S.launchFwdMin) * c) * Math.sqrt(this.punchMul || 1);
      return { c, up, fwd, dmg: 1 + (S.launchDmgMax - 1) * c };
    },
    releaseLaunch() {
      if (this.state !== 'launch') return false;
      const pow = this.launchPower(this.launchFrac()), follow = this.launch.follow;
      this.launch = null;
      this.combo = 0;
      this.launchPow = { ...pow, follow };
      return this.startMove('launcher');
    },
    // o soco acertou e o Espaço continua segurado: sobe junto com o alvo (mesma velocidade = ficam na mesma altura)
    followLaunch(up, vx = 0, vz = 0, target = null) {
      // quem pular logo depois vai até o alvo: guarda de onde ele saiu e com que força
      this.lastLaunch = { up, vx, vz, at: this._clock || 0, life: target, y0: target ? target.pos.y : character.position.y };
      if (!S.launchFollow || !character.grounded || !(this.launchPow?.follow || character.lastInput?.jumpHeld)) return;
      character.velocity.y = up * 0.97;
      character.velocity.x = vx; character.velocity.z = vz; this.followV = { x: vx, z: vz }; // acompanha o impulso para frente do alvo
      character.grounded = false;
    },

    // para onde o golpe aponta: alvo travado, alvo perto na frente (mira suave) ou para frente
    // direção da mira (câmera); usada no arremesso para acertar onde o jogador está olhando
    aimDir() { return character.camYaw != null ? character.camYaw + Math.PI : character.facing; },
    // elevação da mira (rad, + = para cima): para onde a câmera/mira olha na vertical
    aimPitch() { return Math.max(-1.5, Math.min(1.5, character.lastInput?.aim || 0)); },
    // força máxima do arremesso agora (cresce com o atributo Força, até o teto)
    // throwPow (NPCs): { force, up, decay, stun, dmg, crash, time } arremesso próprio, no lugar do que vem do painel de luta
    throwMaxForce() { if (this.throwPow) return this.throwPow.force; return Math.min(S.throwForceMax, S.throwForceBase * (this.punchMul || 1)); },
    throwChargeFrac() { return this.throwCharge ? Math.min(1, this.throwCharge.t / S.throwChargeTime) : 0; },
    // força do arremesso se soltar agora (sobe conforme segura o botão)
    throwForceNow() {
      const max = this.throwMaxForce(), min = max * (this.throwPow ? 0.8 : S.throwForceMinFrac);
      return min + (max - min) * this.throwChargeFrac();
    },
    // começa a carregar o arremesso (segurando pela gola ou pelo pescoço); solta com releaseThrowCharge
    startThrowCharge() {
      if (this.state !== 'grab' || !this.grab || (this.grab.phase !== 'hold' && this.grab.phase !== 'lift')) return false;
      if (!this.throwCharge) this.throwCharge = { t: 0 };
      return true;
    },
    releaseThrowCharge() {
      if (!this.throwCharge) return false;
      const force = this.throwForceNow();
      this.throwCharge = null;
      return this.grabAction('throw', force);
    },
    aimAngle() {
      const m = this.move;
      if (m && m.spin) {
        const [a0, a1] = m.spin.at;
        const k = THREE.MathUtils.clamp((this.u - a0) / (a1 - a0), 0, 1);
        return this.spinBase + m.spin.angle * k;
      }
      const t = this.aimTarget();
      return t ? angTo(character.position, t.pos) : character.facing;
    },
    aimTarget() {
      if (this.target && this.target.alive) return this.target;
      if (!this._soft || this._softT < 0) {
        this._soft = this.nearestInFront(S.softAim, 70);
        this._softT = 0.25;
      }
      return this._soft && this._soft.alive ? this._soft : null;
    },
    nearestInFront(range, arcDeg) {
      let best = null, bd = 1e9;
      const p = character.position;
      for (const t of world.targets(this)) {
        const e = t.life;
        if (!e.alive) continue;
        const d = Math.hypot(e.pos.x - p.x, e.pos.z - p.z);
        if (d > range) continue;
        const da = Math.abs(wrap(angTo(p, e.pos) - character.facing)) * 180 / Math.PI;
        if (da > arcDeg) continue;
        if (d + da * 0.03 < bd) { bd = d + da * 0.03; best = e; }
      }
      return best;
    },

    // avanço do golpe: anda para frente só na janela do avanço e para antes de colar no alvo
    // no combo aéreo depois do soco ascendente, o corpo acompanha o impulso para frente do alvo
    lungeDrive(u, facing) {
      const b = this.lungeBase(u, facing), fv = this.followV;
      if (!fv) return b;
      if (character.grounded || this.state === 'free') { this.followV = null; return b; }
      return { x: b.x + fv.x, z: b.z + fv.z, accel: Math.max(b.accel || 0, 25) };
    },
    lungeBase(u, facing) {
      const m = this.move;
      if (m && m.dive && this.diveVel && !this.diveLanded) return { x: this.diveVel.x, z: this.diveVel.z, accel: 400 };
      if (m && m.fly) return { x: character.velocity.x, z: character.velocity.z, accel: 1 }; // quem chuta guia o voo
      if (!m || !m.lunge) return { x: 0, z: 0, accel: 14 };
      const [a0, a1] = m.lunge.at;
      if (u < a0 || u > a1) return { x: 0, z: 0, accel: 14 };
      let sp = m.lunge.speed * S.lunge;
      const t = this.aimTarget();
      if (t) {
        const d = Math.hypot(t.pos.x - character.position.x, t.pos.z - character.position.z) - (t.radius || 0.4);
        const want = m.hits[0].range * 0.55;
        if (d < want) sp = 0;
        else sp = Math.min(sp, (d - want) / Math.max(0.05, (a1 - u) * m.dur * S.speed * (this.tempo || 1)) + 0.5);
      }
      return { x: Math.sin(facing) * sp, z: Math.cos(facing) * sp, accel: 30 };
    },

    // esquiva na direção (mundo); sem direção = para trás
    dodge(dx = 0, dz = 0) {
      if (character.weighT > 0 || character.anchorT > 0) return false; // pressionado contra o chão (press.js)
      if (!life.alive || !S.enabled) return false;
      // escape: apanhando ou agarrado por outro lutador (gasta a recarga do escape)
      if (this.grabbedBy || (this.state === 'hurt' && !character.heldBy)) {
        if (!S.hurtDodge) return false;
        if (this.grabbedBy) {
          // agarrado: precisa apertar várias vezes (pelo pescoço, mais)
          this.mash++;
          if (this.mash < this.mashNeed()) return true;
          this.mash = 0;
        } else if (this.escapeCd > 0) return false;
        else this.escapeCd = S.escapeCooldown;
        if (this.grabbedBy) {
          const g = this.grabbedBy;
          if (world.authority === false || !g.endGrab) return true; // o servidor solta e manda o evento
          g.endGrab('escape');
        }
        this.interrupt();
        this.dodgeCd = 0;
        world.events?.emit('escape', this);
      }
      // segurando alguém: solta e esquiva
      if (this.state === 'grab') this.endGrab('drop');
      if (!this.canAct() || character.flying || this.dodgeCd > 0) return false;
      // pode cancelar o fim de um golpe (depois do acerto) com esquiva
      if (this.state === 'attack') {
        const lastHit = Math.max(...this.move.hits.map((h) => h.at[1]));
        if (!S.dodgeCancelAll && this.u < lastHit) return false;
      } else if (this.state !== 'free') return false;
      if (character.action && !character.action.combat) return false;
      let len = Math.hypot(dx, dz);
      if (len < 0.1) { dx = -Math.sin(character.facing); dz = -Math.cos(character.facing); len = 1; }
      dx /= len; dz /= len;
      // escolhe a animação pela direção em relação a quem ele olha
      const fx = Math.sin(character.facing), fz = Math.cos(character.facing);
      const fwd = dx * fx + dz * fz, side = dx * -fz + dz * fx; // side > 0 = para a esquerda dele
      const clip = Math.abs(fwd) >= Math.abs(side) ? (fwd > 0 ? 'dodgeFwd' : 'dodgeBack') : (side > 0 ? 'dodgeLeft' : 'dodgeRight');
      const dur = S.dodgeTime;
      const peak = S.dodgeDist * (this.dodgeMul || 1) * 2.3 / dur; // dodgeMul: esquiva mais curta/longa (boss)
      this.state = 'dodge'; this.move = null; this.moveId = null; this.buffered = null;
      this.dodgeT = 0; this.dodgeDur = dur;
      this.combatT = 0;
      // de onde saiu (sweep: golpe que passa no lugar que ele deixou conta como desviado)
      this.dodged = { x: character.position.x, y: character.position.y, z: character.position.z, at: this._clock || 0 };
      const keepFace = character.facing;
      const a = animator.play(clip, {
        dur, lockMove: true, blendIn: 0.03, blendOut: 0.1,
        face: this.target ? () => this.aimAngle() : keepFace,
        drive: (t) => { const k = Math.max(0, 1 - t / dur); const v = peak * Math.pow(k, 1.3); return { x: dx * v, z: dz * v, accel: 60 }; },
      });
      if (a) a.combat = true;
      world.events?.emit('dodge', this);
      return true;
    },

    toggleWeapon() {
      if (!this.canAct() || this.state !== 'free') return false;
      const ids = weapons.owned;
      const next = ids[(ids.indexOf(weapons.id) + 1) % ids.length];
      weapons.set(next);
      this.combatT = 0;
      world.events?.emit('weapon', this, next);
      return true;
    },

    // ---------- levar golpe ----------
    // devolve 'dodged' | 'clash' | 'armor' | 'hit' | 'none'
    receiveHit(att, hit, dirX, dirZ) {
      if (!life.alive) return 'none';
      if (this.iframes > 0) { this.dodged = null; world.events?.emit('evade', this, att); return 'dodged'; }
      if (life.ward?.block && att.life && world.health.guarded(life, att.life, hit.dmg * S.damage * att.dmgMul * att.strikeMul() * att.moveMul())) return 'armor'; // campo protetor
      // aparou: anula o golpe, quem bateu fica tonto e sai o contra-ataque
      if (this.state === 'parry' && this.parryT <= S.parryWindow && this.facingTo(att, S.parryArc / 2)) {
        att.stagger(this, S.counterStun);
        this.counter(att);
        return 'parry';
      }
      // segurando o aparar (depois da janela do contra-ataque): defende, tirando só parte do dano
      if (this.state === 'parry' && this.parryHeld && S.guard && this.parryT > S.parryWindow && this.facingTo(att, S.parryArc / 2)) {
        const dmg = hit.dmg * S.damage * att.dmgMul * att.strikeMul() * att.moveMul() * (1 - S.guardBlock);
        const k = hit.knock * S.knock * S.guardPush;
        const r = world.health.damage(life, dmg, { dk: 1, knock: { x: dirX * k, y: 0, z: dirZ * k } });
        this.combatT = 0;
        if (r.killed) { this.interrupt(); return 'hit'; }
        world.events?.emit('block', this, att);
        return 'armor';
      }
      // choque: os dois golpeando um no outro ao mesmo tempo
      if (S.clash && this.state === 'attack' && this.activeHit(S.clashWindow) && this.facingTo(att, 75)) {
        const mine = this.move.kind, theirs = att.move ? att.move.kind : 'light';
        if (mine === theirs) { this.clash(att); att.clash(this); return 'clash'; }
        if (mine === 'heavy') { att.stagger(this, 0.45); world.events?.emit('clashWin', this, att); return 'clash'; }
      }
      // golpe na brecha: pegou no começo do golpe dele (antes de sair o acerto)
      const brecha = this.inStartup();
      const dmg = hit.dmg * S.damage * att.dmgMul * att.strikeMul() * att.moveMul() * (brecha ? S.counterHit : 1);
      const bar = world.poise.hit(life, hit.dmg * (brecha ? S.counterHit : 1), att.life, { heavy: !!hit.heavy }); // barra de resistência
      const kx = dirX * hit.knock * S.knock, kz = dirZ * hit.knock * S.knock;
      const r = world.health.damage(life, dmg, { dk: 1, knock: { x: kx, y: hit.up || 0, z: kz } });
      this.combatT = 0;
      if (r.killed) { this.interrupt(); return 'hit'; }
      // golpe pesado em andamento aguenta golpe leve
      if (this.state === 'attack' && this.move.armor && !hit.heavy) return 'armor';
      // a barra de resistência aguentou: não atordoa nem empurra
      if (bar === 'held') return 'armor';
      this.hurt(hit, kx, kz, att, brecha ? S.counterHitStun : 1);
      return brecha ? 'chit' : 'hit';
    },

    // no começo de um golpe (antes da primeira janela de acerto)?
    inStartup() {
      if (this.state !== 'attack' || !this.move) return false;
      return this.u < Math.min(...this.move.hits.map((h) => h.at[0]));
    },

    // golpe de quem não é lutador (bosses, criaturas...): true = a barra de resistência quebrou, o golpe atordoa
    staggers(damage, byLife = null, heavy = true) { return world.poise.hit(life, damage, byLife, { heavy }) !== 'held'; },
    hurt(hit, kx, kz, att, stunMul = 1) {
      this.interrupt();
      this.state = 'hurt';
      this.stunT = hit.stun * S.stun * stunMul * world.poise.stun(life); // Resistência: menos tempo atordoado
      if (hit.up) { character.velocity.y = Math.max(character.velocity.y, hit.up); character.grounded = false; }
      if (hit.down && !character.grounded) character.velocity.y = -hit.down; // jogado para baixo
      const dur = this.stunT + 0.12;
      let lastT = 0, slide = 0;
      const face = att ? angTo(character.position, att.character.position) : character.facing;
      const a = animator.play(hit.clip || (hit.heavy ? 'hitHeavy' : 'hitLight'), {
        dur, lockMove: true, blendIn: 0.02, face, turn: 25,
        drive: (t) => {
          // arremessado: no ar a velocidade se mantém (para bater forte); o atrito só vale no chão
          if ((hit.up || hit.down) && hit.decay) { const dt = Math.max(0, t - lastT); lastT = t; if (character.grounded && t > 0.12) slide += dt; return { x: kx * Math.exp(-slide * hit.decay), z: kz * Math.exp(-slide * hit.decay), accel: 50 }; }
          const k = Math.exp(-t * (hit.decay || 5)); return { x: kx * k, z: kz * k, accel: 50 };
        },
      });
      if (a) a.combat = true;
    },
    stagger(att, stun) {
      const d = V.set(character.position.x - att.character.position.x, 0, character.position.z - att.character.position.z).normalize();
      this.hurt({ stun, heavy: true }, d.x * 6, d.z * 6, att);
    },
    clash(other) {
      this.interrupt();
      this.state = 'hurt';
      this.stunT = S.clashStun;
      const d = V.set(character.position.x - other.character.position.x, 0, character.position.z - other.character.position.z).normalize();
      const kx = d.x * S.clashPush, kz = d.z * S.clashPush;
      const a = animator.play('clash', {
        dur: this.stunT + 0.1, lockMove: true, blendIn: 0.02, face: angTo(character.position, other.character.position),
        drive: (t) => { const k = Math.exp(-t * 6); return { x: kx * k, z: kz * k, accel: 50 }; },
      });
      if (a) a.combat = true;
    },
    interrupt() {
      if (this.state === 'grab') this.releaseHold('interrupt');
      if (this.state !== 'free') {
        if (character.action && character.action.combat) character.action = null;
      }
      this.state = 'free'; this.move = null; this.moveId = null; this.buffered = null; this.iframes = 0; this.grab = null; this.launch = null; this.followV = null;
    },

    // ---------- aparar e contra-atacar ----------
    // hold = true: o botão está sendo segurado (depois da janela do contra-ataque vira defesa até soltar)
    parry(hold = false) {
      if (!this.canAct() || character.flying || !S.parry || this.parryCd > 0 || this.state !== 'free') return false;
      if (character.action && !character.action.combat) return false;
      this.state = 'parry'; this.parryT = 0; this.parryHeld = hold; this.guarding = false; this.buffered = null; this.combatT = 0;
      this.guardAnim(hold && S.guard ? 'guard' : 'parry');
      world.events?.emit('parry', this);
      return true;
    },
    // braços cruzados já no primeiro quadro: 'guard' fica parada (segurando), 'parry' baixa sozinha (toque)
    guardAnim(clip) {
      const dur = clip === 'guard' ? S.guardMax + 1 : S.parryWindow + S.parryRecover;
      const a = animator.play(clip, { dur, lockMove: true, blendIn: 0.001, blendOut: 0.08, face: () => this.aimAngle(), turn: 30 });
      if (a) a.combat = true;
      this.moveAct = a;
    },
    // soltou o botão de aparar: sai da defesa
    parryRelease() {
      this.parryHeld = false;
      // soltou ainda na janela do contra-ataque: termina como um toque (baixa os braços)
      if (this.state === 'parry' && !this.guarding && this.moveAct?.clip === 'guard' && character.action === this.moveAct) {
        this.guardAnim('parry');
        if (this.moveAct) this.moveAct.t = this.parryT;
      }
      return true;
    },
    // contra-ataque depois de aparar (também chamado no navegador quando o servidor avisa)
    counter(att) {
      this.interrupt();
      this.parryCd = 0;
      if (att) character.facing = angTo(character.position, att.character.position);
      if (this.weapon.moves.counter) this.startMove('counter');
      this.iframes = S.counterIframes; // não leva golpe logo no começo do contra-ataque
    },

    // ---------- agarrar ----------
    // tecla de agarrar: começa a agarrar, ou (segurando) levanta pelo pescoço / põe de volta
    mashNeed() {
      const ph = this.grabbedBy?.grab?.phase;
      return Math.max(1, Math.round(ph === 'hold' || ph === 'reach' || !ph ? S.escapeMash : S.escapeMashLift));
    },
    grabKey() {
      if (this.state === 'grab' && this.grab) {
        const ph = this.grab.phase;
        if (ph === 'hold') return this.grabAction('lift');
        if (ph === 'lift') return this.grabAction('slam');
        return false;
      }
      // Shift + G: avança bem rápido e agarra quem estiver no caminho
      return this.startGrab(S.grabDash && !!character.lastInput?.run);
    },
    // air: perseguindo alguém no ar (quem controla guia o voo; tenta pegar durante a animação toda)
    startGrab(dash = false, air = false) {
      if (this.pacified()) return false;
      if (!this.canAct() || character.flying || !S.grab || this.grabCd > 0 || this.state !== 'free') return false;
      if (character.action && !character.action.combat) return false;
      this.state = 'grab'; this.move = null; this.moveId = null; this.buffered = null; this.combatT = 0;
      const dur = dash && !air ? S.grabDashTime : S.grabTime;
      this.grab = { phase: 'reach', dash, chase: air, t: 0, dur, hold: null, life: null, vf: null, lifted: false, dmgAcc: 0 };
      const fwd = character.facing;
      this.playGrabClip('grabReach', dur, air ? () => ({ x: character.velocity.x, z: character.velocity.z, accel: 1 }) : (t) => {
        const u = t / dur, sp = dash ? (u < 0.75 ? S.grabDashSpeed : 0) : u < 0.45 ? S.grabLunge * (1 - u / 0.45) : 0;
        return { x: Math.sin(fwd) * sp, z: Math.cos(fwd) * sp, accel: 30 };
      });
      world.events?.emit('grab', { e: 'try', attacker: this, dash });
      return true;
    },
    // segurando: o corpo vira sempre para onde a câmera olha; dá para andar (sem correr) carregando quem está preso
    playGrabClip(clip, dur, drive = null) {
      const face = () => {
        if (this.grab?.phase === 'reach') return this.aimAngle();
        return character.camYaw != null ? character.camYaw + Math.PI : character.facing;
      };
      const walk = (clip === 'neckLift' || clip === 'grabHold' || clip === 'neckPunch') && S.liftWalk && this.grab?.phase !== 'dive';
      const a = animator.play(clip, { dur, lockMove: !walk, blendIn: 0.06, blendOut: 0.1, face, turn: 20, ...(drive ? { drive } : {}) });
      if (a) { a.combat = true; if (walk) a.walkOnly = true; }
      this.moveAct = a;
    },
    // segurando: 'lift' (pelo pescoço) | 'lower' (volta a segurar normal) | 'slam' (chão) | 'throw'
    grabAction(kind, force = null) {
      const g = this.grab;
      if (!g || (g.phase !== 'hold' && g.phase !== 'lift')) return false;
      this.combatT = 0;
      if (kind === 'lift') { g.phase = 'lift'; g.lifted = true; this.playGrabClip('neckLift', 1e4); }
      else if (kind === 'lower') { g.phase = 'hold'; this.playGrabClip('grabHold', 1e4); }
      else if (kind === 'punch') {
        if (g.phase !== 'lift' || !S.liftPunch) return false;
        if (g.punch && g.punch.t < S.liftPunchTime * 0.7) return true; // ainda no soco anterior
        g.punch = { t: 0, done: false };
        this.playGrabClip('neckPunch', S.liftPunchTime + 0.3);
        return true;
      }
      else if (kind === 'slam' && !character.flying && !character.grounded && character.position.y - terrainHeight(character.position.x, character.position.z) > S.airSlamMinHeight) {
        // no ar: mergulha com tudo e esmaga no chão ao aterrissar
        g.lifted = g.lifted || g.phase === 'lift'; g.phase = 'dive'; g.t = 0; g.air = true;
        if (g.hold) g.hold.follow = 70;
        character.velocity.y = -S.airSlamSpeed; character.velocity.x = 0; character.velocity.z = 0;
        this.playGrabClip('neckLift', 1e4);
      } else if (kind === 'slam' || kind === 'throw') {
        g.phase = kind; g.t = 0; g.dur = kind === 'slam' ? S.slamTime : this.throwPow?.time ?? S.throwTime; g.done = false;
        if (kind === 'throw') { g.throwForce = force != null ? force : S.throwForceBase; g.throwDir = this.aimDir(); g.throwPitch = this.aimPitch(); }
        if (g.hold) g.hold.follow = 26;
        this.playGrabClip(kind === 'slam' ? 'grabSlam' : 'grabThrow', g.dur);
      } else return false;
      world.events?.emit('grab', { e: kind, attacker: this, target: g.life, fighter: g.vf });
      return true;
    },
    // onde fica o centro de quem está preso (na frente, na altura certa para cada fase)
    holdPoint(out, L) {
      const g = this.grab, p = character.position, f = character.facing;
      const half = (L.height || 1.8) * 0.5, d = (L.radius || 0.4) + 0.42;
      // modelo importado com ponto de agarrão: o pescoço de quem é preso fica exatamente no ponto marcado no rig
      const sk = character.model?.skinGrab;
      if (sk && S.grabSocket && g && g.phase !== 'reach') {
        sk(_gp);
        return out.set(_gp.x, _gp.y - ((L.height || 1.8) * S.grabNeck - half), _gp.z);
      }
      let up = 0, fw = d;
      if (g) {
        const u = g.dur ? g.t / g.dur : 0;
        if (g.phase === 'lift') up = S.liftHeight;
        else if (g.phase === 'slam') {
          const top = (g.lifted ? S.liftHeight : 0.35) + 0.35;
          up = u < 0.38 ? top * Math.min(1, u / 0.25) : u < S.slamAt ? top * (1 - (u - 0.38) / (S.slamAt - 0.38)) : 0;
          fw = d + 0.25;
        } else if (g.phase === 'throw') {
          up = (g.lifted ? S.liftHeight : 0.2) + 0.2 * Math.sin(Math.PI * Math.min(1, u / S.throwAt));
          const sw = u < S.throwAt * 0.6 ? -0.9 * (u / (S.throwAt * 0.6)) : -0.9 + 1.4 * Math.min(1, (u - S.throwAt * 0.6) / (S.throwAt * 0.4));
          return out.set(p.x + Math.sin(f + sw) * d, p.y + half + up, p.z + Math.cos(f + sw) * d);
        }
      }
      return out.set(p.x + Math.sin(f) * fw, p.y + half + up, p.z + Math.cos(f) * fw);
    },
    // procura quem agarrar na frente (só quem tem autoridade)
    tryCatch() {
      const g = this.grab, p = character.position;
      let best = null, bd = 1e9;
      for (const t of world.targets(this)) {
        const e = t.life;
        if (!e.alive || e.held || e.fixed || e.body?.heldBy || e.boss || (e.height || 1.8) > S.grabMaxHeight) continue;
        if (t.fighter && (t.fighter.iframes > 0 || t.fighter.grabbedBy)) continue;
        const dx = e.pos.x - p.x, dz = e.pos.z - p.z, dist = Math.hypot(dx, dz);
        if (dist - (e.radius || 0.4) > (g.dash ? S.grabDashRange : S.grabRange) * (this.reachMul || 1)) continue;
        if (Math.abs(e.pos.y - p.y) > (g.chase ? 2.2 : 1.3)) continue;
        const da = Math.abs(wrap(Math.atan2(dx, dz) - character.facing)) * 180 / Math.PI;
        if (dist > 0.35 && da > (g.dash ? S.grabDashArc : S.grabArc) / 2) continue;
        if (dist < bd) { bd = dist; best = t; }
      }
      if (!best) return false;
      const L = best.life, vf = best.fighter;
      const hold = createHold({ point: (out) => this.holdPoint(out, L), follow: 30, pose: null });
      vf?.interrupt();
      if (!hold.take(L)) return false;
      g.hold = hold; g.life = L; g.vf = vf || null; g.phase = 'hold'; g.t = 0;
      if (g.chase) character.velocity.set(character.velocity.x * 0.15, 3, character.velocity.z * 0.15); // o encontro no ar absorve o salto
      if (vf) vf.grabbedBy = this;
      this.playGrabClip('grabHold', 1e4);
      world.events?.emit('grab', { e: 'take', attacker: this, target: L, fighter: vf || null });
      return true;
    },
    // navegador (sem autoridade): o servidor confirmou que agarrou L
    mirrorTake(L, vf = null) {
      if (this.state !== 'grab' || !this.grab) {
        this.interrupt();
        this.state = 'grab';
        this.grab = { phase: 'hold', t: 0, dur: 0, hold: null, life: L, vf, lifted: false, dmgAcc: 0 };
      }
      Object.assign(this.grab, { phase: 'hold', t: 0, life: L, vf });
      this.playGrabClip('grabHold', 1e4);
    },
    // solta quem estiver preso (vel = arremesso). Devolve a vida solta
    releaseHold(reason = 'drop', vel = null) {
      const g = this.grab;
      if (!g || !g.life) return null;
      const L = g.life, vf = g.vf;
      g.life = null; g.vf = null;
      if (g.hold) { g.hold.release(vel); g.hold = null; }
      if (vf && vf.grabbedBy === this) vf.grabbedBy = null;
      world.events?.emit('grab', { e: 'end', reason, attacker: this, target: L, fighter: vf, vel });
      return { life: L, fighter: vf };
    },
    endGrab(reason = 'drop') {
      if (this.state !== 'grab') return;
      this.releaseHold(reason);
      if (character.action && character.action.combat) character.action = null;
      this.state = 'free'; this.grab = null; this.grabCd = S.grabCooldown; this.throwCharge = null;
    },
    // impacto do arremesso / pancada no chão (só quem tem autoridade)
    grabImpact(kind) {
      const g = this.grab;
      const lifted = g.lifted, f = character.facing;
      const force = g.throwForce || S.throwForceBase, forceRatio = force / S.throwForceBase, TP = kind === 'throw' ? this.throwPow : null;
      const dir = kind === 'throw' ? (g.throwDir != null ? g.throwDir : f) : f;
      const vel = kind === 'throw'
        ? (() => {
          // exatamente para onde a mira aponta (céu = sobe); um leve impulso extra só quando a mira é rasa
          const e = g.throwPitch || 0, ce = Math.cos(e);
          return { x: Math.sin(dir) * ce * force, y: Math.sin(e) * force + (TP ? TP.up : S.throwUp * Math.sqrt(Math.max(0.3, forceRatio))) * ce * ce, z: Math.cos(dir) * ce * force };
        })()
        : { x: 0, y: -8, z: 0 };
      const r = this.releaseHold(kind, vel);
      if (!r) return;
      const L = r.life, vf = r.fighter;
      if (kind === 'throw' && S.crash && L.body && world.authority !== false) {
        const b = L.body; b.thrown = 4; b.crashMin = S.crashSpeed;
        b.onCrash = (c) => this.crashImpact(c, L, TP?.crash ?? 1);
      } else if (kind === 'throw' && S.crash && world.authority !== false) {
        // aldeões, criaturas, animais: o voo deles (combat/fly.js) lê isto para bater forte / atravessar
        L.crash = { t: 4, min: S.crashSpeed, fn: (c) => this.crashImpact(c, L) };
      }
      const base = kind === 'slam' ? S.slamDamage * (lifted ? S.liftSlamMul : 1) * (g.air ? S.airSlamMul : 1) : TP ? TP.dmg : S.throwDamage * forceRatio;
      const dmg = base * S.damage * this.dmgMul * this.strikeMul();
      world.health.damage(L, dmg, { dk: 1 });
      if (vf && L.alive) {
        if (kind === 'slam') vf.hurt({ stun: S.slamStun, heavy: true, clip: 'knockdown' }, 0, 0, this);
        else vf.hurt({ stun: TP?.stun ?? S.throwStun, heavy: true, clip: 'knockdown', up: vel.y, decay: TP?.decay ?? 2.2 }, vel.x, vel.z, this);
      }
      this.hitStreak++; this.streakT = 0;
      world.events?.emit('grab', { e: kind + 'Hit', attacker: this, target: L, fighter: vf, dmg, lifted, vel, air: !!g.air, stun: TP?.stun, decay: TP?.decay });
    },
    // o arremessado bateu forte (parede/chão): dano + impacto visual (só quem tem autoridade)
    crashImpact(c, L, k = 1) {
      if (world.authority === false || !S.crash || !L.alive) return;
      const dmg = Math.max(0, c.speed - S.crashSpeed) * S.crashDamage * S.damage * this.dmgMul * k + 4;
      world.health.damage(L, dmg, { dk: 1 });
      this.hitStreak++; this.streakT = 0;
      world.events?.emit('crash', { destructible: !!c.destructible, plow: !!c.plow, attacker: this, target: L, kind: c.kind, speed: c.speed, x: c.x, y: c.y, z: c.z, nx: c.nx, ny: c.ny, nz: c.nz, dmg });
    },
    updateGrab(dt) {
      const g = this.grab;
      if (!g) { this.state = 'free'; return; }
      if (life.safe && world.authority !== false) { this.endGrab('drop'); return; } // entrou na zona protegida
      // outro sistema tomou o corpo (poder, morreu...)
      if (character.action !== this.moveAct) { this.endGrab('interrupt'); return; }
      // o tempo de segurar não corre enquanto o jogador está no ar (pulo forte com alguém nas mãos)
      g.t += (character.grounded || g.phase === 'reach' || g.phase === 'dive') ? dt : 0;
      const auth = world.authority !== false;
      if (g.phase === 'reach') {
        const u = g.t / g.dur;
        if (auth && (g.chase ? u <= 0.9 : g.dash ? u >= S.grabDashFrom && u <= S.grabDashTo : u >= 0.3 && u <= 0.72) && this.tryCatch()) return;
        if (u >= 1) { this.state = 'free'; this.grab = null; this.grabCd = g.dash ? S.grabDashCooldown : S.grabCooldown; if (character.action === this.moveAct) character.action = null; }
        return;
      }
      if (g.hold) {
        g.hold.update(dt);
        if (!g.hold.life) { g.hold = null; this.endGrab('lost'); return; } // morreu / outro poder pegou
      }
      if (g.phase === 'dive') {
        if (!g.life) { this.endGrab('lost'); return; }
        character.velocity.y = Math.min(character.velocity.y, -S.airSlamSpeed);
        if (character.grounded && g.t > 0.05) {
          if (auth) this.grabImpact('slam'); else { g.life = null; g.vf = null; }
          this.state = 'free'; this.grab = null; this.grabCd = S.grabCooldown;
          if (character.action === this.moveAct) character.action = null;
        } else if (g.t > 4) this.endGrab('timeout');
        return;
      }
      if (g.phase === 'hold' || g.phase === 'lift') {
        if (!g.life) { this.endGrab('lost'); return; } // soltou (escapou, morreu...)
        // agarrou no ar: os dois pairam um instante (a queda fica lenta) até a finalização
        if (g.chase && !character.grounded) character.velocity.y = Math.max(character.velocity.y, -3);
        // cansa de segurar
        if (g.t > S.grabHoldMax) { this.endGrab('timeout'); return; }
        // soco segurando pelo pescoço
        const pu = g.punch;
        if (pu) {
          pu.t += dt;
          if (!pu.done && pu.t >= S.liftPunchTime * 0.45) {
            pu.done = true;
            if (auth && g.life && g.life.alive) {
              const dmg = S.liftPunchDamage * S.damage * this.dmgMul * this.strikeMul();
              world.health.damage(g.life, dmg, { dk: 1 });
              this.hitStreak++; this.streakT = 0;
              world.events?.emit('grab', { e: 'punchHit', attacker: this, target: g.life, fighter: g.vf, dmg });
            }
          }
          if (pu.t >= S.liftPunchTime) { g.punch = null; if (g.phase === 'lift') this.playGrabClip('neckLift', 1e4); }
        }
        // pelo pescoço: sufoca aos poucos
        if (g.phase === 'lift' && auth && g.life && S.chokeDps > 0) {
          g.dmgAcc += S.chokeDps * dt;
          if (g.dmgAcc >= 2) { world.health.damage(g.life, g.dmgAcc, { dk: 1 }); g.dmgAcc = 0; }
        }
        return;
      }
      // pancada no chão / arremesso
      const u = g.t / g.dur;
      if (!g.done && u >= (g.phase === 'slam' ? S.slamAt : S.throwAt)) {
        g.done = true;
        if (auth) this.grabImpact(g.phase);
        else { g.life = null; g.vf = null; }
      }
      if (u >= 1) { this.state = 'free'; this.grab = null; this.grabCd = S.grabCooldown * 0.5; if (character.action === this.moveAct) character.action = null; }
    },

    // janela de acerto ativa agora?
    // tol: segundos de folga antes do início (golpes que saem quase juntos também se chocam)
    activeHit(tol = 0) {
      if (this.state !== 'attack') return null;
      const u = this.u, k = tol / (this.move.dur * S.speed * (this.tempo || 1));
      return this.move.hits.find((h) => u >= h.at[0] - k && u <= h.at[1]) || null;
    },
    facingTo(other, arcDeg) {
      const a = angTo(character.position, other.character.position);
      return Math.abs(wrap(a - character.facing)) * 180 / Math.PI <= arcDeg;
    },

    // ---------- quadro ----------
    update(dt) {
      this._clock = (this._clock || 0) + dt;
      // pulo atrás do alvo lançado: segue a posição dele até chegar
      const cj = this.chaseJump;
      if (cj) {
        const Lf = cj.life, rem = cj.until - this._clock;
        const tvy = (Lf.pos.y - (cj.py ?? Lf.pos.y)) / Math.max(dt, 1e-4); cj.py = Lf.pos.y;
        if (rem <= 0 && !cj.arrived && Lf.alive && !character.grounded) { cj.arrived = true; character.velocity.y = tvy; } // chegou: pára de subir, fica na altura dele
        if (!Lf.alive || rem < -0.15 || character.grounded || (this.state !== 'free' && this.state !== 'attack')) this.chaseJump = null;
        else {
          const p = character.position, tvx = (Lf.pos.x - cj.px) / Math.max(dt, 1e-4), tvz = (Lf.pos.z - cj.pz) / Math.max(dt, 1e-4);
          cj.px = Lf.pos.x; cj.pz = Lf.pos.z;
          const r = Math.max(0.08, rem);
          let hx = (Lf.pos.x - p.x) / r + tvx * 0.5, hz = (Lf.pos.z - p.z) / r + tvz * 0.5; // o que falta + acompanha a velocidade dele
          const hs = Math.hypot(hx, hz); if (hs > 70) { hx *= 70 / hs; hz *= 70 / hs; }
          if (Math.hypot(Lf.pos.x - p.x, Lf.pos.z - p.z) > 1.1) { character.velocity.x = hx; character.velocity.z = hz; } // perto o bastante: só acompanha
          else { character.velocity.x = tvx; character.velocity.z = tvz; }
        }
      }
      this.dodgeCd = Math.max(0, this.dodgeCd - dt);
      this.parryCd = Math.max(0, this.parryCd - dt);
      this.escapeCd = Math.max(0, this.escapeCd - dt);
      this.mash = this.grabbedBy ? Math.max(0, this.mash - S.escapeMashDecay * dt) : 0;
      if (this.throwCharge) {
        if (this.state !== 'grab' || !this.grab || (this.grab.phase !== 'hold' && this.grab.phase !== 'lift')) this.throwCharge = null;
        else this.throwCharge.t += dt;
      }
      this.grabCd = Math.max(0, this.grabCd - dt);
      if (this.state !== 'dodge' && this.iframes > 0) this.iframes = Math.max(0, this.iframes - dt);
      this._softT = (this._softT ?? 0) - dt;
      this.combatT += dt;
      this.streakT += dt;
      if (this.streakT > S.streakTime) this.hitStreak = 0;
      if (!life.alive) { if (this.state !== 'free') this.interrupt(); return; }

      if (this.state === 'attack') this.updateAttack(dt);
      else if (this.state === 'dodge') {
        this.dodgeT += dt;
        const u = this.dodgeT / this.dodgeDur;
        this.iframes = u >= 0.05 && u <= 0.05 + S.iframes ? 1 : 0;
        if (this.dodgeT >= this.dodgeDur || character.action?.combat !== true) {
          this.state = 'free'; this.iframes = 0; this.dodgeCd = S.dodgeCooldown;
          if (this.buffered) { const b = this.buffered; this.buffered = null; this.command(b); }
        }
      } else if (this.state === 'hurt') {
        this.stunT -= dt;
        if (this.stunT <= 0 || character.action?.combat !== true) { this.state = 'free'; this.buffered = null; }
      } else if (this.state === 'parry') {
        this.parryT += dt;
        // segurando: passada a janela do contra-ataque, fica em guarda até soltar (ou até o tempo máximo)
        if (this.parryHeld && S.guard && this.parryT >= S.parryWindow && this.parryT < S.guardMax && character.action === this.moveAct) {
          this.guarding = true;
        } else if (this.guarding && !this.parryHeld) {
          // soltou: sai da guarda
          if (character.action === this.moveAct) character.action = null;
          this.guarding = false; this.state = 'free'; this.parryCd = S.parryCooldown;
          if (this.buffered) { const b = this.buffered; this.buffered = null; this.command(b); }
        } else if (this.guarding && this.parryT >= S.guardMax) {
          this.parryHeld = false;
        } else if (this.parryT >= S.parryWindow + S.parryRecover || character.action !== this.moveAct) {
          if (character.action === this.moveAct) character.action = null;
          this.state = 'free'; this.parryCd = S.parryCooldown;
          if (this.buffered) { const b = this.buffered; this.buffered = null; this.command(b); }
        }
      } else if (this.state === 'grab') this.updateGrab(dt);
      else if (this.state === 'launch') {
        if (character.action !== this.moveAct) this.interrupt(); // outro sistema tomou o corpo
        else {
          this.launch.t += dt; this.combatT = 0;
          if (this.launch.t >= S.launchHoldMax) this.releaseLaunch();
        }
      }

      // agarrado por outro lutador: pose de preso (repete em laço; muda quando é levantado)
      if (this.grabbedBy) {
        if (!character.heldBy) this.grabbedBy = null;
        else {
          const ph = this.grabbedBy.grab?.phase;
          const want = ph === 'lift' || ph === 'slam' || ph === 'throw' || ph === 'dive' ? 'chokeHeld' : 'grabbed';
          const a = character.action;
          if (!a || a.clip !== want || a.t >= a.dur - 0.02) {
            const first = !a || a.clip !== want;
            const na = animator.play(want, { dur: 0.8, lockMove: true, blendIn: first ? 0.1 : 0.001, blendOut: 0.001 });
            if (na) na.held = true;
          }
        }
      }

      // postura de luta (guarda / espada empunhada) quando livre
      const inCombat = this.target || this.combatT < S.stanceTime || weapons.armed;
      this._stanceW = THREE.MathUtils.lerp(this._stanceW || 0, inCombat ? 1 : 0, 1 - Math.exp(-8 * dt));
      if (this.state === 'free' && this._stanceW > 0.01) {
        const moving = Math.hypot(character.velocity.x, character.velocity.z) / 8.5;
        animator.stance(this.weapon.stance, this._stanceW * (1 - Math.min(0.6, moving * 0.6)));
      }
      // mão neutra quando não tem golpe (o giro da arma volta ao normal)
      if (character.model.handR && !(character.action && character.action.clip)) {
        const r = character.model.handR.rotation, st = this.weapon.id === 'sword' ? 0.35 : 0;
        r.x += (st - r.x) * (1 - Math.exp(-12 * dt)); r.y *= 0.8; r.z *= 0.8;
      }
    },

    updateAttack(dt) {
      // outro sistema tomou o corpo (morreu, poder...)
      if (character.action !== this.moveAct) { this.interrupt(); return; }
      const m = this.move;
      if (m.dive && !this.diveLanded) {
        // caindo: segura a pose no começo do golpe até tocar o chão; aí o impacto (dano em volta)
        character.velocity.y = this.diveVel.y;
        this.moveT = Math.min(this.moveT + dt / (S.speed * (this.tempo || 1)), m.dur * 0.45);
        if (character.grounded || this.moveT > 0 && character.position.y - terrainHeight(character.position.x, character.position.z) < 0.05) {
          this.diveLanded = true;
          this.moveT = m.dur * 0.5;
          character.velocity.set(0, 0, 0);
          character.onDiveLand?.(character, S.airDiveImpact);
        }
        return;
      }
      // combo aéreo: quase não cai enquanto bate
      if (m.air && !character.grounded && !character.flying) character.velocity.y = Math.max(character.velocity.y, -1.5);
      this.moveT += dt / (S.speed * (this.tempo || 1));
      const u = this.u;
      // soco ascendente: dá para pular logo em seguida (sobe atrás do alvo e continua o combo no ar)
      if (m.hits[0]?.launch && character.action) {
        if (u >= m.hits[0].at[0]) character.action.allowJump = true;
        if (u >= m.hits[0].at[0] && character.lastInput?.jump) this.jumpedOut = true; // apertou pular
        if (this.jumpedOut && !character.grounded && character.velocity.y > 0) {
          // saiu do chão: o golpe acaba aqui (livre para bater no ar)
          this.jumpedOut = false;
          // pulou atrás do alvo lançado: sobe na velocidade dele (menos o que já perdeu subindo), para alcançá-lo
          const L = this.lastLaunch, age = L ? (this._clock - L.at) : 9;
          if (L && age < 1.2) {
            // pula exatamente até o alvo levantado: a velocidade é calculada para chegar na altura dele
            // (no ponto mais alto do voo dele; se já passou, onde ele está agora) com a mesma gravidade
            const g = character.gravity || 28, apexT = L.up / g, apexY = L.y0 + L.up * L.up / (2 * g);
            const live = L.life && L.life.alive ? L.life.pos : null;
            let T = apexT - age, destY = apexY;
            if (T < 0.15) { T = 0.2; destY = live ? live.y : apexY; }
            const py = character.position.y;
            const vy = (destY - py) / T + 0.5 * g * T;
            character.velocity.y = THREE.MathUtils.clamp(vy, 4, 80);
            // na horizontal: até onde o alvo vai estar (ele ainda desliza com o impulso)
            character.velocity.x = L.vx; character.velocity.z = L.vz; this.followV = { x: L.vx, z: L.vz };
            // até chegar, a horizontal também vai atrás dele (ele desliza com o impulso e desacelera)
            if (L.life) this.chaseJump = { life: L.life, until: this._clock + T, px: L.life.pos.x, pz: L.life.pos.z };
            this.launchJumpArrive = T; // (para depuração/testes)
          }
          // pesado guardado vira mergulho no chão (impacto) logo depois de pular: descarta; só o leve continua o combo
          const b = this.buffered === 'light' ? 'light' : null; this.buffered = null;
          if (character.action === this.moveAct) character.action = null;
          this.state = 'free'; this.move = null; this.moveId = null; this.launchPow = null;
          if (b) this.command(b);
          return;
        }
      } else this.jumpedOut = false;
      // acertos
      m.hits.forEach((h, i) => { if (this.state === 'attack' && u >= h.at[0] && u <= h.at[1]) this.sweep(h, this.hitDone[i]); });
      if (this.state !== 'attack' || this.move !== m) return; // foi aparado / choque no meio do golpe
      // impacto no chão (o efeito fica com quem ouve o evento: combat/view.js)
      if (m.slam && !this.slamDone && u >= m.slam.at) {
        this.slamDone = true;
        if (world.authority !== false) world.events?.emit('slam', this, m.slam);
      }
      // combo: depois do ponto de cancelar, o comando guardado vira o próximo golpe
      if (this.buffered && u >= m.cancel) {
        // soco ascendente sem subir junto: continua com os golpes do chão
        const nextId = m.hits[0]?.launch && character.grounded ? this.weapon.start[this.buffered] : m.next?.[this.buffered];
        this.buffered = null;
        if (nextId) { this.startMove(nextId); return; }
      }
      if (u >= 1) {
        this.state = 'free'; this.move = null; this.moveId = null;
        if (this.buffered) { const b = this.buffered; this.buffered = null; this.command(b); }
      }
    },

    // varre a área do golpe e acerta quem estiver nela (uma vez por janela)
    // (só quem tem autoridade decide acertos: o servidor no multiplayer, o próprio jogo no solo)
    sweep(h, done) {
      if (world.authority === false) return;
      const p = character.position;
      const face = character.facing;
      const moveId = this.moveId, weaponId = weapons.id; // guarda: aparar/choque interrompem o golpe no meio
      if (h.launch && this.launchPow) {
        // soco ascendente: a carga decide a altura, o dano e o tempo sem reagir (proporcional ao tempo no ar)
        const up = this.launchPow.up;
        h = { ...h, up, knock: this.launchPow.fwd / (S.knock || 1), decay: 1.2, dmg: h.dmg * this.launchPow.dmg, stun: Math.max(h.stun, (2 * up / 28) * S.launchStun) };
      }
      // o ponto está dentro da área do golpe?
      const reaches = (at, radius) => {
        const dx = at.x - p.x, dz = at.z - p.z, dist = Math.hypot(dx, dz);
        if (dist - radius > h.range * S.range * (this.reachMul || 1)) return false; // reachMul: corpos gigantes (bosses)
        const dy = at.y - p.y;
        if (dy < (this.move?.air ? -2.8 : -1.4) || dy > 2.2) return false; // no ar alcança quem está embaixo
        return h.arc >= 360 || dist <= 0.35 || Math.abs(wrap(Math.atan2(dx, dz) - face)) * 180 / Math.PI <= h.arc / 2;
      };
      for (const t of world.targets(this)) {
        const e = t.life;
        if (!e.alive || done.has(e)) continue;
        if (!reaches(e.pos, e.radius || 0.4)) {
          // saiu do alcance esquivando há pouco: desviou (uma vez por esquiva)
          const f = t.fighter, d = f?.dodged;
          if (d && (f._clock || 0) - d.at < 0.8 && reaches(d, e.radius || 0.4)) { f.dodged = null; world.events?.emit('evade', f, this); }
          continue;
        }
        const dx = e.pos.x - p.x, dz = e.pos.z - p.z;
        const dist = Math.hypot(dx, dz);
        done.add(e);
        const nx = dist > 0.01 ? dx / dist : Math.sin(face), nz = dist > 0.01 ? dz / dist : Math.cos(face);
        let res;
        if (t.fighter) res = t.fighter.receiveHit(this, h, nx, nz);
        else if (e.ward?.block && world.health.guarded(e, life, h.dmg * S.damage * this.dmgMul * this.strikeMul() * this.moveMul())) res = 'armor'; // campo protetor
        else if (world.poise.hit(e, h.dmg, life, { heavy: !!h.heavy }) === 'held') {
          world.health.damage(e, h.dmg * S.damage * this.dmgMul * this.strikeMul() * this.moveMul(), { dk: 1 });
          res = 'armor';
        } else {
          world.health.damage(e, h.dmg * S.damage * this.dmgMul * this.strikeMul() * this.moveMul(), { dk: 1 });
          if (h.launch && e.kind === 'creature' && !e.boss) e.pos.y += 0.1; // tira do chão: criaturas só sobem se já estiverem no ar
          e.knock?.(nx * h.knock * S.knock, (h.up || 0) + (h.heavy ? 2 : 0.5), nz * h.knock * S.knock);
          res = 'hit';
        }
        if (res === 'hit' || res === 'armor' || res === 'chit') { this.hitStreak++; this.streakT = 0; }
        if (res === 'hit' || res === 'chit') {
          if (h.launch && e.alive && !e.fixed) this.followLaunch(h.up, nx * h.knock * S.knock * 0.95, nz * h.knock * S.knock * 0.95, e);
          // arremessado: se bater forte na parede ou no chão, sofre o impacto
          const b = t.fighter?.character || e.body;
          if (h.crash && S.crash && b && e.alive) { b.thrown = 3; b.crashMin = S.crashSpeed; b.onCrash = (c) => this.crashImpact(c, e); }
          else if (h.crash && S.crash && e.alive && world.authority !== false) e.crash = { t: 3, min: S.crashSpeed, fn: (c) => this.crashImpact(c, e) }; // voo de combat/fly.js
        }
        world.events?.emit('hit', { attacker: this, target: t.life, fighter: t.fighter, hit: h, res, nx, nz, moveId, weaponId });
        if (this.state !== 'attack') return;
      }
    },
  };
  return f;
}
