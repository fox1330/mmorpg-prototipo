// ---------------------------------------------------------------------------
// Cérebro de luta (IA): controla um lutador usando os MESMOS comandos do jogador
// (light, heavy, dodge, toggleWeapon) e devolve o input de movimento do corpo.
// Serve para o boneco de treino e para qualquer inimigo humano futuro.
//
//   const brain = createFighterBrain(fighter, settings, () => inimigoFighter);
//   const { input, camYaw } = brain.update(dt);   →  character.update(dt, input, camYaw)
//
// Modos:
//   'saco'       parado, só apanha (saco de pancada)
//   'defensivo'  não ataca: mantém distância, anda de lado e esquiva dos seus golpes
//   'agressivo'  vem para cima e ataca em combos
//   'duelo'      luta completa: aproxima, ataca, recua, anda de lado e esquiva
// ---------------------------------------------------------------------------

export const BRAIN_MODES = ['saco', 'defensivo', 'agressivo', 'duelo'];

export function brainSettings(over = {}) {
  return {
    mode: 'saco',
    reaction: 0.22,      // tempo de reação (s) para esquivar
    dodgeChance: 0.55,   // chance de esquivar quando você ataca
    aggression: 0.6,     // quanto ataca (0..1)
    comboMax: 4,         // golpes no máximo por combo
    heavyChance: 0.25,   // chance de usar golpe pesado
    parryChance: 0.25,   // chance de aparar (e contra-atacar) quando você ataca
    grabChance: 0.12,    // chance de agarrar em vez de golpear
    escapeChance: 0.3,   // chance de escapar quando apanha ou é agarrado
    faceYou: true,       // no modo saco, fica de frente para você
    speed: 1,            // velocidade de movimento (x)
    ...over,
  };
}

const rnd = (a, b) => a + Math.random() * (b - a);

export function createFighterBrain(fighter, settings, getEnemy) {
  const ch = fighter.character;
  const st = {
    think: 0,
    comboLeft: 0,
    rest: 0,           // pausa depois de um combo
    strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 0,
    react: null,       // { t, act }  reação agendada
    seenMove: null,    // golpe do inimigo que já foi avaliado
    retreat: 0,
    wasHurt: false,    // já decidiu se escapa deste atordoamento/agarrão
    grabT: 0, grabStep: 0, grabPhase: null,
  };
  const input = { forward: 0, right: 0, run: false, jump: false, flyToggle: false, up: 0, down: 0 };

  function reachOf() { return fighter.weapon.moves[fighter.weapon.start.light].hits[0].range * (fighter.reachMul || 1); }

  function update(dt) {
    input.forward = 0; input.right = 0; input.run = false;
    const enemy = getEnemy();
    ch.speedScale = settings.speed;
    if (!enemy || !enemy.life.alive || !fighter.life.alive) {
      fighter.target = null; ch.faceTarget = null;
      return { input, camYaw: ch.facing + Math.PI };
    }
    const p = ch.position, e = enemy.character.position;
    const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz) || 0.001;
    const toEnemy = Math.atan2(dx, dz);
    // câmera virtual: "frente" = na direção do inimigo
    const camYaw = Math.atan2(-dx, -dz);
    const mode = settings.mode;

    if (mode === 'saco') {
      fighter.target = null;
      ch.faceTarget = settings.faceYou ? toEnemy : null;
      return { input, camYaw };
    }
    fighter.target = enemy.life;
    ch.faceTarget = toEnemy;
    const S = fighter.cs;

    // ---------- escape: apanhando ou agarrado ----------
    const stuck = fighter.state === 'hurt' || !!fighter.grabbedBy;
    if (stuck && !st.wasHurt) {
      st.wasHurt = true;
      if (Math.random() < settings.escapeChance) st.react = { t: rnd(0.08, 0.35), act: 'escape' };
    }
    if (!stuck) st.wasHurt = false;

    // ---------- defesa: reage aos golpes do inimigo ----------
    const moveKey = enemy.state === 'attack' && enemy.move?.hits.length ? enemy.moveId + ':' + enemy.combo : null;
    if (moveKey && moveKey !== st.seenMove) {
      st.seenMove = moveKey;
      const firstHit = enemy.move.hits[0];
      const inReach = d - 0.4 < firstHit.range * 1.15 + 0.6;
      const r = Math.random();
      if (inReach && fighter.state === 'free' && r < settings.parryChance) {
        // aparar: começa um pouco antes do golpe chegar (a janela cobre o acerto)
        const tHit = (firstHit.at[0] * enemy.move.dur - enemy.moveT) * S.speed;
        st.react = { t: Math.max(0, tHit - S.parryWindow * 0.5) + rnd(0, 0.03), act: 'parry' };
      } else if (inReach && r < settings.parryChance + settings.dodgeChance) {
        st.react = { t: settings.reaction * rnd(0.7, 1.3), act: 'dodge' };
      }
    }
    if (enemy.state !== 'attack') st.seenMove = null;
    if (st.react) {
      st.react.t -= dt;
      if (st.react.t <= 0 && st.react.act === 'parry') {
        if (fighter.parry() || st.react.t < -0.2) st.react = null;
      } else if (st.react.t <= 0 && st.react.act === 'escape') {
        const nx = -dx / d, nz = -dz / d;
        if (stuck && fighter.grabbedBy) { fighter.dodge(nx, nz); st.react.t = rnd(0.1, 0.22); } // agarrado: aperta várias vezes
        else if (!stuck || fighter.dodge(nx, nz) || st.react.t < -0.3) st.react = null;
      } else if (st.react.t <= 0 && stuck) st.react = null; // apanhando: só escapa se decidiu escapar
      else if (st.react.t <= 0) {
        // para trás ou para o lado (em relação ao inimigo)
        const side = Math.random() < 0.5 ? 1 : -1;
        const back = Math.random() < 0.45;
        const nx = -dx / d, nz = -dz / d;
        const sx = -nz * side, sz = nx * side;
        const ok = back ? fighter.dodge(nx * 0.8 + sx * 0.4, nz * 0.8 + sz * 0.4) : fighter.dodge(sx + nx * 0.2, sz + nz * 0.2);
        if (ok || st.react.t < -0.3) st.react = null;
      }
    }

    // ---------- movimento e ataque ----------
    const reach = reachOf();
    // alvo bem acima ou abaixo (pulou, foi lançado): golpe nenhum alcança
    const high = Math.abs(e.y - p.y) > 1.6 * Math.max(1, fighter.reachMul || 1);
    st.strafeT -= dt;
    if (st.strafeT <= 0) { st.strafeT = rnd(0.8, 2.2); if (Math.random() < 0.5) st.strafe *= -1; }
    st.rest = Math.max(0, st.rest - dt);
    st.retreat = Math.max(0, st.retreat - dt);

    const attacks = mode === 'agressivo' || mode === 'duelo';
    const keep = mode === 'defensivo' ? reach + 2.2 : mode === 'duelo' ? reach + 1.2 : reach * 0.7;

    // segurando alguém: espera um pouco, às vezes levanta pelo pescoço, depois joga no chão ou arremessa
    if (fighter.state === 'grab') {
      const ph = fighter.grab?.phase;
      if (ph === 'hold' || ph === 'lift') {
        if (st.grabPhase !== ph) { st.grabPhase = ph; st.grabT = rnd(0.5, 1.3); }
        st.grabT -= dt;
        if (st.grabT <= 0) {
          if (ph === 'hold' && st.grabStep === 0 && Math.random() < 0.5) { st.grabStep = 1; fighter.grabKey(); }
          else fighter.command(Math.random() < 0.6 ? 'light' : 'heavy');
        }
      }
      return { input, camYaw };
    }
    st.grabPhase = null; st.grabStep = 0;
    if (fighter.state === 'attack') {
      // o alvo saiu do alcance: para o combo em vez de bater no vazio
      if (d > reach + 1.6 || high) { st.comboLeft = 0; fighter.buffered = null; }
      // continua o combo apertando no meio do golpe
      if (st.comboLeft > 0 && fighter.u > 0.25 && !fighter.buffered) {
        st.comboLeft--;
        fighter.command(Math.random() < settings.heavyChance * 0.6 ? 'heavy' : 'light');
      }
      return { input, camYaw };
    }
    if (fighter.state !== 'free') return { input, camYaw };
    // golpe guardado de antes (ex.: apanhando): só vale se o alvo ainda estiver perto
    if (d > reach + 1.6 || high) fighter.buffered = null;

    if (attacks && st.rest <= 0 && st.retreat <= 0) {
      if (d > reach + 0.15) {
        // aproxima (corre se estiver longe)
        input.forward = 1;
        input.run = d > 6;
      } else {
        st.think -= dt;
        if (st.think <= 0 && !high) {
          st.think = rnd(0.1, 0.5) * (1.4 - settings.aggression);
          if (Math.random() < 0.35 + settings.aggression * 0.6) {
            st.comboLeft = Math.floor(rnd(0, Math.max(1, settings.comboMax)));
            if (Math.random() < settings.grabChance && d - 0.4 < S.grabRange * (fighter.reachMul || 1)) fighter.startGrab();
            else fighter.command(Math.random() < settings.heavyChance ? 'heavy' : 'light');
            // depois do combo, recua um pouco (duelo) ou só respira (agressivo)
            st.rest = mode === 'duelo' ? rnd(0.6, 1.6) : rnd(0.1, 0.5) * (1.2 - settings.aggression);
            if (mode === 'duelo' && Math.random() < 0.5) st.retreat = rnd(0.4, 0.9);
          }
        }
        input.right = st.strafe * 0.5;
      }
    } else {
      // mantém distância andando de lado
      if (d < keep - 0.5 || st.retreat > 0) input.forward = -1;
      else if (d > keep + 1.5) input.forward = 1;
      input.right = st.strafe * (mode === 'defensivo' ? 0.8 : 0.6);
    }
    return { input, camYaw };
  }

  return { settings, update, state: st };
}

