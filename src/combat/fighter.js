import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Lutador: a lógica de combate de UM personagem (jogador, boneco de treino, inimigo humano).
// Não sabe quem controla: teclado e IA chamam os mesmos comandos:
//     fighter.light()  fighter.heavy()  fighter.dodge(dx, dz)  fighter.toggleWeapon()
// e não sabe desenhar: só chama o animador (anim/animator.js), então trocar as animações
// pelo modelo 3D não muda nada aqui.
//
// Estados: 'free' (livre) | 'attack' (golpeando) | 'dodge' (esquivando) | 'hurt' (apanhando)
//
// createFighter({ name, character, life, animator, weapons, world })
//   character  controlador de corpo (Player): position, velocity, facing, action, grounded
//   life       entidade do sistema de vida (health.register)
//   weapons    porta-armas (weapons.js createWeaponHolder)
//   world      { settings, targets(self), health, fx, shake, hitstop(s), trail(), events }
// ---------------------------------------------------------------------------

const V = new THREE.Vector3();
const angTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createFighter({ name, character, life, animator, weapons, world, team = 'neutral' }) {
  const S = world.settings;
  const f = {
    name, character, life, animator, weapons, team,
    state: 'free',
    move: null, moveId: null, moveT: 0, moveAct: null,
    buffered: null,          // próximo comando guardado durante o golpe: 'light' | 'heavy'
    hitDone: [],             // por janela de acerto: alvos já atingidos
    combo: 0,                // golpes seguidos no combo atual
    hitStreak: 0, streakT: 0, // acertos seguidos (contador na tela)
    dodgeT: 0, dodgeDur: 0, dodgeCd: 0, iframes: 0,
    stunT: 0,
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
    strikeMul() { return weapons.id === 'fists' ? (this.punchMul || 1) : 1; },

    canAct() { return life.alive && S.enabled && !character.heldBy && (!character.flying || S.airAttack); },

    light() { this.command('light'); },
    heavy() { this.command('heavy'); },

    command(type) {
      if (!this.canAct()) return false;
      this.combatT = 0;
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
      if (type === 'light' && w.start.dashLight && hs > S.dashSpeed && character.grounded) id = w.start.dashLight;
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
      const dur = m.dur * S.speed;
      const fwd = () => character.facing;
      const self = this;
      this.moveAct = animator.play(m.clip, {
        dur, lockMove: true,
        face: () => self.aimAngle(),
        turn: m.spin ? 60 : 14,
        drive: (t) => self.lungeDrive(t / dur, fwd()),
      });
      if (this.moveAct) this.moveAct.combat = true;
      world.events?.emit('move', this, m);
      return true;
    },

    // para onde o golpe aponta: alvo travado, alvo perto na frente (mira suave) ou para frente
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
    lungeDrive(u, facing) {
      const m = this.move;
      if (!m || !m.lunge) return { x: 0, z: 0, accel: 14 };
      const [a0, a1] = m.lunge.at;
      if (u < a0 || u > a1) return { x: 0, z: 0, accel: 14 };
      let sp = m.lunge.speed * S.lunge;
      const t = this.aimTarget();
      if (t) {
        const d = Math.hypot(t.pos.x - character.position.x, t.pos.z - character.position.z) - (t.radius || 0.4);
        const want = m.hits[0].range * 0.55;
        if (d < want) sp = 0;
        else sp = Math.min(sp, (d - want) / Math.max(0.05, (a1 - u) * m.dur * S.speed) + 0.5);
      }
      return { x: Math.sin(facing) * sp, z: Math.cos(facing) * sp, accel: 30 };
    },

    // esquiva na direção (mundo); sem direção = para trás
    dodge(dx = 0, dz = 0) {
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
      const peak = S.dodgeDist * 2.3 / dur;
      this.state = 'dodge'; this.move = null; this.moveId = null; this.buffered = null;
      this.dodgeT = 0; this.dodgeDur = dur;
      this.combatT = 0;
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
      if (this.iframes > 0) { world.events?.emit('evade', this, att); return 'dodged'; }
      // choque: os dois golpeando um no outro ao mesmo tempo
      if (S.clash && this.state === 'attack' && this.activeHit(S.clashWindow) && this.facingTo(att, 75)) {
        const mine = this.move.kind, theirs = att.move ? att.move.kind : 'light';
        if (mine === theirs) { this.clash(att); att.clash(this); return 'clash'; }
        if (mine === 'heavy') { att.stagger(this, 0.45); world.events?.emit('clashWin', this, att); return 'clash'; }
      }
      const dmg = hit.dmg * S.damage * att.dmgMul * att.strikeMul();
      const kx = dirX * hit.knock * S.knock, kz = dirZ * hit.knock * S.knock;
      const r = world.health.damage(life, dmg, { dk: 1, knock: { x: kx, y: hit.up || 0, z: kz } });
      this.combatT = 0;
      if (r.killed) { this.interrupt(); return 'hit'; }
      // golpe pesado em andamento aguenta golpe leve
      if (this.state === 'attack' && this.move.armor && !hit.heavy) return 'armor';
      this.hurt(hit, kx, kz, att);
      return 'hit';
    },

    hurt(hit, kx, kz, att) {
      this.interrupt();
      this.state = 'hurt';
      this.stunT = hit.stun * S.stun;
      if (hit.up) { character.velocity.y = Math.max(character.velocity.y, hit.up); character.grounded = false; }
      const dur = this.stunT + 0.12;
      const face = att ? angTo(character.position, att.character.position) : character.facing;
      const a = animator.play(hit.heavy ? 'hitHeavy' : 'hitLight', {
        dur, lockMove: true, blendIn: 0.02, face, turn: 25,
        drive: (t) => { const k = Math.exp(-t * 5); return { x: kx * k, z: kz * k, accel: 50 }; },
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
      if (this.state === 'attack' || this.state === 'dodge' || this.state === 'hurt') {
        if (character.action && character.action.combat) character.action = null;
      }
      this.state = 'free'; this.move = null; this.moveId = null; this.buffered = null; this.iframes = 0;
    },

    // janela de acerto ativa agora?
    // tol: segundos de folga antes do início (golpes que saem quase juntos também se chocam)
    activeHit(tol = 0) {
      if (this.state !== 'attack') return null;
      const u = this.u, k = tol / (this.move.dur * S.speed);
      return this.move.hits.find((h) => u >= h.at[0] - k && u <= h.at[1]) || null;
    },
    facingTo(other, arcDeg) {
      const a = angTo(character.position, other.character.position);
      return Math.abs(wrap(a - character.facing)) * 180 / Math.PI <= arcDeg;
    },

    // ---------- quadro ----------
    update(dt) {
      this.dodgeCd = Math.max(0, this.dodgeCd - dt);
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
      this.moveT += dt / S.speed;
      const u = this.u;
      // acertos
      m.hits.forEach((h, i) => { if (u >= h.at[0] && u <= h.at[1]) this.sweep(h, this.hitDone[i]); });
      // impacto no chão (o efeito fica com quem ouve o evento: combat/view.js)
      if (m.slam && !this.slamDone && u >= m.slam.at) {
        this.slamDone = true;
        if (world.authority !== false) world.events?.emit('slam', this, m.slam);
      }
      // combo: depois do ponto de cancelar, o comando guardado vira o próximo golpe
      if (this.buffered && u >= m.cancel) {
        const nextId = m.next?.[this.buffered];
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
      for (const t of world.targets(this)) {
        const e = t.life;
        if (!e.alive || done.has(e)) continue;
        const dx = e.pos.x - p.x, dz = e.pos.z - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist - (e.radius || 0.4) > h.range * S.range) continue;
        const dy = e.pos.y - p.y;
        if (dy < -1.4 || dy > 2.2) continue;
        if (h.arc < 360 && dist > 0.35) {
          const da = Math.abs(wrap(Math.atan2(dx, dz) - face)) * 180 / Math.PI;
          if (da > h.arc / 2) continue;
        }
        done.add(e);
        const nx = dist > 0.01 ? dx / dist : Math.sin(face), nz = dist > 0.01 ? dz / dist : Math.cos(face);
        let res;
        if (t.fighter) res = t.fighter.receiveHit(this, h, nx, nz);
        else {
          world.health.damage(e, h.dmg * S.damage * this.dmgMul * this.strikeMul(), { dk: 1 });
          e.knock?.(nx * h.knock * S.knock, (h.up || 0) + (h.heavy ? 2 : 0.5), nz * h.knock * S.knock);
          res = 'hit';
        }
        if (res === 'hit' || res === 'armor') { this.hitStreak++; this.streakT = 0; }
        world.events?.emit('hit', { attacker: this, target: t.life, fighter: t.fighter, hit: h, res, nx, nz });
      }
    },
  };
  return f;
}
