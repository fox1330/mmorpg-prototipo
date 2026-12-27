import { createFighter } from './fighter.js';
import { createWeaponHolder, WEAPONS, comboList } from './weapons.js';
import { createProceduralAnimator } from './anim/animator.js';
import { createPoise, POISE_DEFAULTS } from './poise.js';
import { PRESS_DEFAULTS } from './press.js';

// ---------------------------------------------------------------------------
// Núcleo do combate: lutadores, acertos e regras. NÃO desenha nada, então roda igual
// no navegador e no servidor (multiplayer). Os efeitos ficam em view.js e as teclas em controls.js.
//
//   const core = createCombatCore({ health, authority })
//     authority: true  = este lado decide acertos e dano (solo, ou o servidor)
//                false = só prevê animações/movimento; acertos vêm do servidor
//   core.addFighter({ name, character, life, team, weapon })
//   core.on('hit' | 'slam' | 'move' | 'dodge' | 'evade' | 'weapon' | 'clashWin', fn)
//   core.update(dt)
// ---------------------------------------------------------------------------

export function combatSettings() {
  return {
    enabled: true,
    damage: 1,           // dano dos golpes (x)
    knock: 1,            // empurrão (x)
    ...POISE_DEFAULTS,   // barra de resistência (poise.js)
    ...PRESS_DEFAULTS,   // resistir clicando (press.js)
    stun: 1,             // tempo apanhando (x)
    range: 1,            // alcance dos golpes (x)
    speed: 1,            // duração dos golpes (x; maior = mais lento)
    lunge: 1,            // avanço dos golpes (x)
    softAim: 3.5,        // mira automática no inimigo mais perto na frente (m)
    dashSpeed: 6.5,      // correndo acima disso o ataque leve vira o golpe de corrida
    dashHeavy: true,     // Shift + pesado com alvo travado: investida que atordoa
    airCombo: true,      // pular + leve: combo aéreo
    airHang: 3.5,        // combo aéreo: flutuada a cada golpe (m/s para cima)
    airDive: true,       // no ar + alvo travado + pesado: cai com impacto no alvo
    airDiveSpeed: 120,    // velocidade da queda no alvo (m/s)
    airDiveImpact: 42,   // força do impacto (velocidade usada na onda da queda rápida)
    // soco ascendente (segurar Espaço + pesado, soltar o pesado): lança o oponente para cima
    launcher: true,
    launchChargeTime: 1, // segundos segurando até a carga completa
    launchHoldMax: 2.5,  // segurando mais que isso, o soco sai sozinho (s)
    launchUpMin: 10,     // velocidade para cima sem carga (m/s; altura = v² / 56)
    launchUpMax: 18,     // velocidade para cima com carga completa (m/s)
    launchUpCap: 40,     // teto com bastante Força (m/s)
    launchFwdMin: 3,     // impulso para frente sem carga (m/s)
    launchFwdMax: 10,    // impulso para frente com carga completa (m/s)
    launchDmgMax: 2.6,   // dano com carga completa (x)
    launchStun: 0.85,    // quem foi lançado fica sem reagir por esta fração do tempo no ar
    launchFollow: true,  // Espaço ainda segurado quando o soco acerta: sobe junto (combo aéreo)
    launchJumpWindow: 0.3, // pesado até este tempo depois de pular (s) cancela o pulo e começa a carga
    // parada de impacto (o jogo congela um instante no acerto; só no modo solo)
    hitstop: 0.06,
    hitstopHeavy: 0.11,
    hitstopScale: 0.05,
    shake: 1,            // tremor no acerto (x)
    // esquiva
    dodgeDist: 4.2,
    dodgeTime: 0.42,
    iframes: 0.6,
    dodgeCooldown: 0.15,
    dodgeCancelAll: false,
    airAttack: true,     // golpear voando
    // choque (troca de socos)
    clash: true,
    clashStun: 0.35,
    clashWindow: 0.1,
    clashPush: 6,
    // aparar e contra-atacar (V)
    parry: true,
    parryWindow: 0.24,   // janela (s) em que um golpe de frente é aparado
    parryRecover: 0.3,   // parado depois da janela, se não aparou nada (s)
    parryCooldown: 0.5,  // espera para aparar de novo (s)
    guard: true,         // segurar o aparar = defender (depois da janela do contra-ataque)
    guardBlock: 0.8,     // fração do dano que a defesa anula
    guardPush: 0.3,      // quanto do empurrão do golpe ainda chega
    guardMax: 8,         // tempo máximo segurando a guarda (s)
    parryArc: 140,       // ângulo da frente que apara (°)
    counterStun: 0.75,   // quem foi aparado fica tonto (s)
    counterDamage: 1.6,  // dano do contra-ataque (x)
    counterIframes: 0.2, // invencível no começo do contra-ataque (s)
    counterHit: 1.35,    // golpe na brecha (pegou o outro começando o golpe): dano (x)
    counterHitStun: 1.5, //   e atordoamento (x)
    // escape: esquivar apanhando ou agarrado (C / Alt)
    hurtDodge: true,
    escapeCooldown: 4,   // recarga do escape (s)
    escapeMash: 5,       // agarrado: apertos de escape para soltar
    escapeMashLift: 8,   //   pelo pescoço
    escapeMashDecay: 1.5, //  apertos que "esfriam" por segundo
    // agarrar (G)
    grab: true,
    grabTime: 0.5,       // duração da tentativa (s)
    grabRange: 1.3,      // alcance (m)
    grabArc: 80,         // ângulo (°)
    grabDash: true,      // Shift + G: avanço rápido que agarra
    grabDashTime: 0.4,   // duração do avanço (s)
    grabDashSpeed: 30,   // velocidade do avanço (m/s)
    grabDashFrom: 0.08,  // começa a tentar pegar nesta fração do avanço
    grabDashTo: 0.95,    // para de tentar nesta fração
    grabDashRange: 1.3,  // alcance para pegar durante o avanço (m)
    grabDashArc: 80,     // ângulo para pegar durante o avanço (°)
    grabDashCooldown: 0.8, // espera se o avanço errar (s)
    grabLunge: 4,        // avanço da tentativa (m/s)
    grabCooldown: 0.8,   // espera depois de agarrar (s)
    grabHoldMax: 4,      // segura no máximo (s), depois solta
    grabMaxHeight: 2.6,  // não agarra seres maiores que isso (m)
    liftHeight: 0.95,    // pelo pescoço: altura que levanta (m) (sem ponto de agarrão no modelo)
    grabSocket: true,    // modelo importado com ponto de agarrão (editor do jogador): o oponente fica preso nele
    grabBone: '',        // osso do corpo onde o oponente fica preso (painel dev; '' = o do perfil do jogador no editor)
    grabNeck: 0.86,      // altura do pescoço de quem é segurado, em fração da altura dele (0 = pés, 1 = topo)
    chokeDps: 4,
    liftWalk: true,      // segurando (gola ou pescoço): pode andar (devagar)         // pelo pescoço: dano por segundo
    slamTime: 0.6, slamAt: 0.5,   // jogar no chão: duração (s) e momento do impacto (fração)
    slamDamage: 16,
    liftPunch: true,     // pelo pescoço: clique dá socos
    liftPunchDamage: 5,  //   dano do soco (reduzido)
    liftPunchTime: 0.32, //   duração de cada soco (s)
    liftSlamMul: 1.5,    // jogar no chão depois de levantar pelo pescoço: dano (x)
    slamStun: 1.3,       // caído no chão (s)
    throwTime: 0.55, throwAt: 0.5, // arremesso: duração (s) e momento de soltar (fração)
    throwDamage: 10,     // dano na força base (escala com a força escolhida)
    throwForceBase: 20,  // força mínima do arremesso (m/s) sem nenhum ponto em Força
    throwForceMax: 200,  // força máxima possível (com bastante Força)
    throwForceMinFrac: 0.3, // soltar o botão na hora (sem segurar): fração da força máxima atual
    throwChargeTime: 1.1, // segundos segurando o botão direito até carregar no máximo
    throwUp: 6,
    crash: true,         // arremessado que bate forte (parede/chão): impacto
    crashSpeed: 12,      //   velocidade mínima (m/s)
    crashDamage: 0.9,    //   dano por m/s acima do mínimo
    airSlamSpeed: 45,    // no ar, segurando alguém: mergulho para esmagar (m/s)
    airSlamMul: 1.8,     //   dano do esmagar mergulhando (x)
    airSlamMinHeight: 1.5, // altura mínima do chão para mergulhar (m)
    throwStun: 1,
    // postura de luta
    stanceTime: 4,
    streakTime: 1.6,
    requirePointerLock: false,
  };
}

export function createCombatCore({ health, authority = true, settings = combatSettings() }) {
  const fighters = [];
  const byLife = new Map();
  const listeners = {};
  const events = { emit(name, ...a) { for (const f of listeners[name] || []) f(...a); } };
  const on = (name, fn) => (listeners[name] ||= []).push(fn);

  const poise = createPoise({ settings, health, events, authority });
  health.poise = poise; // poderes, criaturas e barras na tela usam por aqui

  const world = {
    settings, health, events, authority, poise,
    targets(self) {
      const out = [];
      if (self.life.safe) return out; // na zona protegida ninguém acerta ninguém
      for (const e of health.entities) {
        if (e === self.life || !e.alive || !e.active() || e.safe) continue;
        out.push({ life: e, fighter: byLife.get(e) || null });
      }
      return out;
    },
  };

  function addFighter({ name, character, life, team = 'neutral', weapon = 'fists', owned = ['fists', 'sword'] }) {
    const animator = createProceduralAnimator(character);
    const weapons = createWeaponHolder(character.model, { start: weapon, owned });
    const f = createFighter({ name, character, life, animator, weapons, world, team });
    fighters.push(f);
    byLife.set(life, f);
    events.emit('added', f);
    return f;
  }
  function removeFighter(f) {
    const i = fighters.indexOf(f);
    if (i >= 0) fighters.splice(i, 1);
    byLife.delete(f.life);
    events.emit('removed', f);
  }

  // corpo vira para o alvo travado (anda de lado)
  function faceLocked(f) {
    const ch = f.character, t = f.target;
    if (t && (!t.alive || !t.active())) f.target = null;
    ch.faceTarget = f.target && !ch.flying ? Math.atan2(f.target.pos.x - ch.position.x, f.target.pos.z - ch.position.z) : null;
  }

  return {
    settings, world, poise, fighters, byLife, events, on, WEAPONS, comboList,
    addFighter, removeFighter, faceLocked,
    fighterOf: (life) => byLife.get(life) || null,
    update(dt) { for (const f of fighters) f.update(dt); poise.tick(dt); },
  };
}
