import { BRAIN_MODES } from './ai.js';
import { WEAPONS } from './weapons.js';
import { HIGH_JUMP, AIR_DASH } from '../player.js';

// Aba "Combate" do painel dev. ctx: { combat, tpc, dummy, keyguide, player }
// grow: deixa o limite do slider crescer (mesmo helper do painel)
export function buildCombatPanel(gui, { combat, tpc, dummy, keyguide, player, playerLooks }, grow = (c) => c) {
  const s = combat.settings;

  const fg = gui.addFolder('Geral');
  fg.add(s, 'enabled').name('Combate ligado');
  grow(fg.add(s, 'damage', 0, 5, 0.05).name('Dano (x)'));
  grow(fg.add(s, 'knock', 0, 4, 0.05).name('Empurrão (x)'));
  grow(fg.add(s, 'stun', 0, 4, 0.05).name('Tempo apanhando (x)'));
  grow(fg.add(s, 'range', 0.3, 3, 0.05).name('Alcance (x)'));
  grow(fg.add(s, 'speed', 0.3, 3, 0.05).name('Duração dos golpes (x)'));
  grow(fg.add(s, 'lunge', 0, 3, 0.05).name('Avanço dos golpes (x)'));
  grow(fg.add(s, 'softAim', 0, 10, 0.1).name('Mira automática (m)'));
  grow(fg.add(s, 'dashSpeed', 0, 15, 0.1).name('Velocidade p/ golpe correndo'));
  fg.add(s, 'dashHeavy').name('Shift + pesado: investida no alvo');
  fg.add(s, 'airCombo').name('Combo aéreo (pular + leve)');
  fg.add(s, 'airHang', 0, 12, 0.1).name('Combo aéreo: flutuada');
  fg.add(s, 'airDive').name('No ar + pesado: queda no alvo');
  fg.add(s, 'airDiveSpeed', 10, 80, 1).name('Queda no alvo: velocidade');
  fg.add(s, 'airDiveImpact', 14, 55, 1).name('Queda no alvo: força do impacto');
  fg.add(AIR_DASH, 'enabled').name('Dash no ar (Shift no ar)');
  fg.add(AIR_DASH, 'impact').name('Dash no ar: impacto (efeito e tremor)');
  fg.add(AIR_DASH, 'shake', 0, 2, 0.05).name('Dash no ar: tremor da câmera');
  fg.add(AIR_DASH, 'fx', 0, 3, 0.05).name('Dash no ar: tamanho do efeito (0 = só tremor)');
  fg.add(AIR_DASH, 'speed', 5, 80, 1).name('Dash no ar: velocidade somada (m/s)');
  fg.add(AIR_DASH, 'maxSpeed', 0, 150, 1).name('Dash no ar: teto da velocidade horizontal (0 = sem)');
  fg.add(AIR_DASH, 'lift', -20, 30, 0.5).name('Dash no ar: impulso vertical somado (m/s)');
  fg.add(AIR_DASH, 'endSoft', 0, 3, 0.05).name('Dash no ar: suavidade do fim (s) — 0 = para abrupto');
  fg.add(AIR_DASH, 'glide', 0, 1, 0.05).name('Dash no ar: atrito logo após o dash (0 = desliza, 1 = normal)');
  fg.add(AIR_DASH, 'brakeForce', 0, 1, 0.05).name('Dash no ar: força do freio (parte do impulso tirada)');
  fg.add(AIR_DASH, 'brakeTime', 0.02, 3, 0.02).name('Dash no ar: tempo do freio (s)');
  fg.add(AIR_DASH, 'cooldown', 0, 5, 0.05).name('Dash no ar: espera entre dashes (s)');
  fg.add(AIR_DASH, 'minHeight', 0, 10, 0.1).name('Dash no ar: altura mínima do chão (m)');
  fg.add(AIR_DASH, 'timeAgi', 0, 1, 0.05).name('Dash no ar: Agilidade alonga o tempo (x)');
  fg.add(AIR_DASH, 'faceDir').name('Dash no ar: vira o corpo para a direção');
  fg.add(AIR_DASH, 'noDir', 0, 1, 1).name('Dash sem direção: 0 = câmera, 1 = para onde olha');
  fg.add(AIR_DASH, 'time', 0.05, 0.8, 0.01).name('Dash no ar: tempo sem frear o impulso (s)');
  fg.add(AIR_DASH, 'count', 1, 5, 1).name('Dash no ar: vezes por salto');
  fg.add(HIGH_JUMP, 'enabled').name('Super pulo (Shift + pular)');
  fg.add(HIGH_JUMP, 'mul', 1, 4, 0.05).name('Super pulo: força base (x)');
  fg.add(HIGH_JUMP, 'charge').name('Super pulo: carregar (segurar Shift+Espaço)');
  fg.add(HIGH_JUMP, 'holdDelay', 0, 1, 0.01).name('Segurar pulo: atraso p/ virar carga (s)');
  fg.add(HIGH_JUMP, 'chargeTime', 0.2, 4, 0.05).name('Carga completa em (s)');
  fg.add(HIGH_JUMP, 'chargeMul', 1, 5, 0.05).name('Pulo com carga total (x)');
  fg.add(HIGH_JUMP, 'takeoff', 0, 1, 0.05).name('Impacto ao sair do chão (x da queda, 0 = sem)');
  fg.add(HIGH_JUMP, 'takeoffFrom', 0, 1, 0.05).name('Impacto ao sair: carga mínima (0..1)');
  fg.add(HIGH_JUMP, 'slow', 0, 1, 0.01).name('Velocidade ao carregar (x)');
  fg.add(HIGH_JUMP, 'impactMin', 14, 55, 1).name('Impacto da queda: força mais fraca');
  fg.add(HIGH_JUMP, 'impactMax', 14, 55, 1).name('Impacto da queda: força mais forte');
  fg.add(HIGH_JUMP, 'landMinSpeed', 0, 60, 0.5).name('Impacto da queda: velocidade mínima caindo (m/s)');
  fg.add(HIGH_JUMP, 'landFullSpeed', 1, 80, 0.5).name('Impacto da queda: força total a partir de (m/s)');
  fg.add(HIGH_JUMP, 'chargeWeight', 0, 1, 0.05).name('Impacto da queda: peso da carga (0 = só velocidade)');
  const fr = fg.addFolder('Barra de resistência');
  fr.add(s, 'poise').name('Ligada (desligada = todo golpe atordoa)');
  grow(fr.add(s, 'poiseBase', 0, 200, 1).name('Jogador: barra sem pontos'));
  grow(fr.add(s, 'poiseNpcBase', 0, 200, 1).name('Inimigos: barra sem pontos'));
  grow(fr.add(s, 'poisePerRes', 0, 30, 0.5).name('Resistência: + por ponto'));
  grow(fr.add(s, 'poisePerStr', 0, 0.3, 0.005).name('Força: desgasta mais por ponto (x)'));
  grow(fr.add(s, 'poiseHeavy', 0.5, 5, 0.1).name('Golpe pesado desgasta (x)'));
  grow(fr.add(s, 'poisePower', 0, 2, 0.05).name('Poderes desgastam (x dano)'));
  grow(fr.add(s, 'poiseBreakTime', 0.5, 20, 0.5).name('Quebrada por (s)'));
  fr.add(s, 'poiseBack', 0.05, 1, 0.05).name('Volta com (fração da barra)');
  grow(fr.add(s, 'poiseDelay', 0, 15, 0.5).name('Começa a encher depois de (s)'));
  fr.add(s, 'poiseRegen', 0.02, 2, 0.01).name('Enche por segundo (fração)');
  fr.add(s, 'stunPerRes', 0, 0.1, 0.001).name('Resistência: -atordoamento por ponto');
  fr.add(s, 'stunResMax', 0, 0.95, 0.05).name('Resistência: -atordoamento no máximo');
  fr.close();
  if (dummy) { grow(fr.add(dummy.settings, 'str', 0, 200, 1).name('Boneco de treino: Força')); grow(fr.add(dummy.settings, 'res', 0, 200, 1).name('Boneco de treino: Resistência')); grow(fr.add(dummy.settings, 'tech', 0, 200, 1).name('Boneco de treino: Técnica')); }
  const fpr = fg.addFolder('Resistir clicando (Aumento Gravitacional)');
  grow(fpr.add(s, 'pressClick', 0.5, 20, 0.1).name('Cada clique enche (de 100)'));
  fpr.add(s, 'pressPerRes', 0, 0.3, 0.005).name('Resistência: clique mais forte por ponto (x)');
  grow(fpr.add(s, 'pressDecay', 0, 60, 1).name('A barra cai por segundo'));
  fpr.add(s, 'pressMaxRate', 4, 30, 1).name('Cliques contados por segundo (máx.)');
  grow(fpr.add(s, 'pressNpc', 0, 20, 0.5).name('Inimigos: cliques por segundo'));
  grow(fpr.add(s, 'pressBoss', 0.5, 5, 0.1).name('Bosses e mini chefes resistem (x)'));
  grow(fpr.add(s, 'pressImmune', 0, 20, 0.5).name('Livre: imune por (s)'));
  fpr.close();
  fg.add(s, 'stanceTime', 0, 15, 0.5).name('Guarda depois de lutar (s)');
  fg.add(s, 'requirePointerLock').name('Só ataca com mouse travado');
  fg.add({ f: () => keyguide.toggle(true) }, 'f').name('⌨ Abrir guia de teclas');

  const fl = gui.addFolder('Soco ascendente (Espaço + pesado)');
  fl.add(s, 'launcher').name('Ligado');
  fl.add(s, 'launchChargeTime', 0.1, 4, 0.05).name('Carga completa em (s)');
  fl.add(s, 'launchHoldMax', 0.3, 8, 0.1).name('Segura no máximo (s)');
  grow(fl.add(s, 'launchUpMin', 4, 40, 0.5).name('Sem carga: força p/ cima (m/s)'));
  grow(fl.add(s, 'launchUpMax', 4, 60, 0.5).name('Carga total: força p/ cima (m/s)'));
  grow(fl.add(s, 'launchUpCap', 10, 90, 1).name('Teto com muita Força (m/s)'));
  grow(fl.add(s, 'launchFwdMin', 0, 30, 0.5).name('Sem carga: impulso p/ frente (m/s)'));
  grow(fl.add(s, 'launchFwdMax', 0, 40, 0.5).name('Carga total: impulso p/ frente (m/s)'));
  grow(fl.add(s, 'launchDmgMax', 1, 8, 0.1).name('Carga total: dano (x)'));
  fl.add(s, 'launchStun', 0, 1.2, 0.01).name('Sem reagir (fração do tempo no ar)');
  fl.add(s, 'launchFollow').name('Segurar Espaço: sobe junto');
  fl.add(s, 'launchJumpWindow', 0, 0.6, 0.01).name('Cancela o pulo até (s) depois');

  const fi = gui.addFolder('Impacto e choque');
  grow(fi.add(s, 'hitstop', 0, 0.4, 0.005).name('Parada no acerto leve (s)'));
  grow(fi.add(s, 'hitstopHeavy', 0, 0.6, 0.005).name('Parada no acerto pesado (s)'));
  fi.add(s, 'hitstopScale', 0, 1, 0.01).name('Velocidade durante a parada');
  grow(fi.add(s, 'shake', 0, 4, 0.05).name('Tremor da tela (x)'));
  fi.add(s, 'clash').name('Choque (golpes se anulam)');
  fi.add(s, 'clashWindow', 0, 0.5, 0.01).name('Folga do choque (s)');
  fi.add(s, 'clashStun', 0, 2, 0.01).name('Tempo do choque (s)');
  grow(fi.add(s, 'clashPush', 0, 20, 0.1).name('Empurrão do choque'));
  fi.add(s, 'streakTime', 0.3, 5, 0.1).name('Tempo do contador de acertos');
  fi.add(combat.hud.settings, 'comboCounter').name('Contador de acertos');
  fi.add(combat.hud.settings, 'popups').name('Textos (Esquivou, Choque)');
  fi.add(combat.hud.settings, 'weaponChip').name('Mostrar arma em uso');

  const fd = gui.addFolder('Esquiva');
  grow(fd.add(s, 'dodgeDist', 0.5, 12, 0.1).name('Distância (m)'));
  grow(fd.add(s, 'dodgeTime', 0.1, 1.5, 0.01).name('Duração (s)'));
  fd.add(s, 'iframes', 0, 0.95, 0.01).name('Invencível (fração)');
  fd.add(s, 'dodgeCooldown', 0, 2, 0.01).name('Espera entre esquivas (s)');
  fd.add(s, 'dodgeCancelAll').name('Esquivar no meio do golpe');
  fd.add(s, 'airAttack').name('Golpear voando');

  const fp = gui.addFolder('Aparar e contra-atacar (V)');
  fp.add(s, 'parry').name('Aparar ligado');
  fp.add(s, 'parryWindow', 0.03, 1, 0.01).name('Janela para aparar (s)');
  fp.add(s, 'parryRecover', 0, 1.5, 0.01).name('Parado se errar (s)');
  fp.add(s, 'parryCooldown', 0, 3, 0.05).name('Espera entre aparadas (s)');
  fp.add(s, 'guard').name('Segurar = defender');
  fp.add(s, 'guardBlock', 0, 1, 0.01).name('Defesa: dano anulado');
  fp.add(s, 'guardPush', 0, 1, 0.01).name('Defesa: empurrão que passa');
  fp.add(s, 'guardMax', 1, 30, 0.5).name('Defesa: tempo máximo (s)');
  fp.add(s, 'parryArc', 30, 360, 5).name('Ângulo da frente (°)');
  fp.add(s, 'counterStun', 0, 3, 0.05).name('Quem foi aparado fica tonto (s)');
  grow(fp.add(s, 'counterDamage', 0, 5, 0.05).name('Dano do contra-ataque (x)'));
  fp.add(s, 'counterIframes', 0, 1, 0.01).name('Invencível no contra-ataque (s)');
  grow(fp.add(s, 'counterHit', 1, 4, 0.05).name('Golpe na brecha: dano (x)'));
  grow(fp.add(s, 'counterHitStun', 1, 4, 0.05).name('Golpe na brecha: atordoa (x)'));

  const fe = gui.addFolder('Escape (esquivar apanhando)');
  fe.add(s, 'hurtDodge').name('Escape ligado');
  grow(fe.add(s, 'escapeCooldown', 0, 20, 0.1).name('Recarga do escape (s)'));

  const fgr = gui.addFolder('Agarrar (G)');
  fgr.add(s, 'grab').name('Agarrar ligado');
  fgr.add(s, 'grabTime', 0.15, 1.5, 0.01).name('Duração da tentativa (s)');
  grow(fgr.add(s, 'grabRange', 0.3, 4, 0.05).name('Alcance (m)'));
  fgr.add(s, 'grabArc', 20, 360, 5).name('Ângulo (°)');
  grow(fgr.add(s, 'grabLunge', 0, 12, 0.1).name('Avanço da tentativa (m/s)'));
  fgr.add(s, 'grabCooldown', 0, 5, 0.05).name('Espera depois (s)');
  grow(fgr.add(s, 'grabHoldMax', 0.5, 15, 0.1).name('Segura no máximo (s)'));
  // Shift + G: avanço rápido que agarra
  fgr.add(s, 'grabDash').name('Dash (Shift + G) ligado');
  grow(fgr.add(s, 'grabDashSpeed', 8, 80, 1).name('Dash: velocidade (m/s)'));
  fgr.add(s, 'grabDashTime', 0.15, 1.5, 0.01).name('Dash: duração (s)');
  fgr.add(s, 'grabDashFrom', 0, 0.6, 0.01).name('Dash: começa a agarrar em (fração)');
  fgr.add(s, 'grabDashTo', 0.3, 1, 0.01).name('Dash: para de agarrar em (fração)');
  grow(fgr.add(s, 'grabDashRange', 0.3, 5, 0.05).name('Dash: alcance de pegar (m)'));
  fgr.add(s, 'grabDashArc', 20, 360, 5).name('Dash: ângulo (°)');
  fgr.add(s, 'grabDashCooldown', 0, 5, 0.05).name('Dash: espera se errar (s)');
  grow(fgr.add(s, 'grabMaxHeight', 1, 6, 0.1).name('Altura máx. de quem agarra (m)'));
  grow(fgr.add(s, 'liftHeight', 0, 2.5, 0.05).name('Pelo pescoço: altura (m) (sem ponto no modelo)'));
  fgr.add(s, 'grabSocket').name('Agarrão: preso no ponto do rig do modelo');
  // osso onde o oponente fica preso pelo pescoço: lista todos os ossos do modelo do jogador
  if (playerLooks) {
    const c = fgr.add(s, 'grabBone').name('Osso do agarrão');
    const sel = document.createElement('select');
    sel.style.cssText = 'width:100%;min-width:0;background:#1d2026;color:#dfe3ea;border:1px solid rgba(255,255,255,.12);border-radius:4px;padding:3px';
    const fill = () => {
      const list = playerLooks.skinOf(player)?.bones || [], cur = s.grabBone || '';
      sel.textContent = '';
      const add = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); };
      add('', list.length ? '(o do editor do jogador)' : '(sem modelo importado)');
      if (cur && !list.includes(cur)) add(cur, cur + ' (não existe neste modelo)');
      for (const b of list) add(b, b);
      sel.value = cur;
    };
    c.$input.style.display = 'none';
    c.$widget.appendChild(sel);
    fill();
    sel.addEventListener('mousedown', fill); // o modelo carrega depois do painel: atualiza a lista ao abrir
    sel.addEventListener('focus', fill);
    sel.addEventListener('change', () => c.setValue(sel.value));
    c.onChange((v) => playerLooks.setGrabBone(v));
    const upd = c.updateDisplay.bind(c);
    c.updateDisplay = () => { upd(); fill(); return c; };
    playerLooks.setGrabBone(s.grabBone);
  }
  fgr.add(s, 'grabNeck', 0, 1.2, 0.01).name('Agarrão: altura do pescoço de quem é preso (fração)');
  fgr.add(s, 'liftWalk').name('Segurando: pode andar');
  grow(fgr.add(s, 'chokeDps', 0, 40, 0.5).name('Pelo pescoço: dano/s'));
  fgr.add(s, 'slamTime', 0.2, 2, 0.01).name('Jogar no chão: duração (s)');
  fgr.add(s, 'slamAt', 0.2, 0.95, 0.01).name('Jogar no chão: impacto (fração)');
  grow(fgr.add(s, 'slamDamage', 0, 120, 0.5).name('Jogar no chão: dano'));
  fgr.add(s, 'liftPunch').name('Pescoço: socos (clique)');
  grow(fgr.add(s, 'liftPunchDamage', 0, 40, 0.5).name('Pescoço: dano do soco'));
  grow(fgr.add(s, 'liftPunchTime', 0.12, 1, 0.01).name('Pescoço: tempo do soco (s)'));
  grow(fgr.add(s, 'escapeMash', 1, 20, 1).name('Agarrado: apertos p/ escapar'));
  grow(fgr.add(s, 'escapeMashLift', 1, 25, 1).name('Pescoço: apertos p/ escapar'));
  grow(fgr.add(s, 'escapeMashDecay', 0, 6, 0.1).name('Apertos esfriam (/s)'));
  grow(fgr.add(s, 'liftSlamMul', 1, 4, 0.05).name('Esmagar (do pescoço): dano (x)'));
  grow(fgr.add(s, 'slamStun', 0, 4, 0.05).name('Caído no chão (s)'));
  fgr.add(s, 'throwTime', 0.2, 2, 0.01).name('Arremesso: duração (s)');
  fgr.add(s, 'throwAt', 0.2, 0.95, 0.01).name('Arremesso: solta em (fração)');
  grow(fgr.add(s, 'throwDamage', 0, 120, 0.5).name('Arremesso: dano (na força base)'));
  grow(fgr.add(s, 'throwForceBase', 5, 60, 1).name('Arremesso: força base (m/s)'));
  grow(fgr.add(s, 'throwForceMax', 20, 400, 5).name('Arremesso: força máxima (Força alta)'));
  grow(fgr.add(s, 'throwForceMinFrac', 0, 1, 0.01).name('Arremesso: força ao soltar na hora (%)'));
  grow(fgr.add(s, 'throwChargeTime', 0.2, 3, 0.05).name('Arremesso: tempo p/ carregar (s)'));
  fgr.add(s, 'crash').name('Batida forte: impacto');
  grow(fgr.add(s, 'crashSpeed', 4, 80, 1).name('Batida: velocidade mínima (m/s)'));
  grow(fgr.add(s, 'crashDamage', 0, 5, 0.05).name('Batida: dano por m/s'));
  grow(fgr.add(s, 'airSlamSpeed', 10, 120, 1).name('No ar: mergulho (m/s)'));
  grow(fgr.add(s, 'airSlamMul', 1, 5, 0.05).name('No ar: esmagar dano (x)'));
  grow(fgr.add(s, 'airSlamMinHeight', 0.5, 6, 0.1).name('No ar: altura mínima (m)'));
  grow(fgr.add(s, 'throwUp', 0, 20, 0.5).name('Arremesso: para cima (m/s, na força base)'));
  grow(fgr.add(s, 'throwStun', 0, 4, 0.05).name('Arremesso: caído (s)'));

  // (a câmera, inclusive a travada no alvo, fica na aba "Câmera": src/camera-panel.js)

  // golpes de cada arma (ajuste fino)
  const fm = gui.addFolder('Golpes');
  for (const w of Object.values(WEAPONS)) {
    const fw = fm.addFolder(`${w.icon || ''} ${w.name}`);
    for (const m of Object.values(w.moves)) {
      const f = fw.addFolder(m.name + (m.kind === 'heavy' ? ' (pesado)' : ''));
      f.add(m, 'dur', 0.1, 3, 0.01).name('Duração (s)');
      f.add(m, 'cancel', 0, 1, 0.01).name('Encadeia a partir de (fração)');
      const h = m.hits[0];
      if (!h) { f.close(); continue; } // queda no alvo: o dano vem do impacto
      grow(f.add(h, 'dmg', 0, 200, 0.5).name('Dano'));
      grow(f.add(h, 'range', 0.3, 8, 0.05).name('Alcance (m)'));
      f.add(h, 'arc', 10, 360, 1).name('Ângulo (°)');
      grow(f.add(h, 'knock', 0, 30, 0.1).name('Empurrão'));
      grow(f.add(h, 'stun', 0, 3, 0.01).name('Atordoa (s)'));
      if (m.lunge) grow(f.add(m.lunge, 'speed', 0, 25, 0.1).name('Avanço (m/s)'));
      f.close();
    }
    fw.close();
  }
  fm.close();

  if (dummy) {
    const d = dummy.settings;
    const fb = gui.addFolder('Boneco de treino');
    fb.add(d, 'mode', BRAIN_MODES).name('Comportamento');
    fb.add(d, 'weapon', Object.keys(WEAPONS)).name('Arma');
    grow(fb.add(d, 'hp', 10, 2000, 10).name('Vida'));
    fb.add(d, 'immortal').name('Imortal');
    fb.add(d, 'regenDelay', 0, 20, 0.5).name('Enche a vida após (s)');
    grow(fb.add(d, 'damage', 0, 5, 0.05).name('Dano dele (x)'));
    fb.add(d, 'reaction', 0.03, 1.5, 0.01).name('Tempo de reação (s)');
    fb.add(d, 'dodgeChance', 0, 1, 0.01).name('Chance de esquivar');
    fb.add(d, 'aggression', 0, 1, 0.01).name('Agressividade');
    fb.add(d, 'comboMax', 1, 6, 1).name('Golpes por combo');
    fb.add(d, 'heavyChance', 0, 1, 0.01).name('Chance de golpe pesado');
    fb.add(d, 'parryChance', 0, 1, 0.01).name('Chance de aparar (V)');
    fb.add(d, 'grabChance', 0, 1, 0.01).name('Chance de agarrar (G)');
    fb.add(d, 'escapeChance', 0, 1, 0.01).name('Chance de escapar');
    fb.add(d, 'speed', 0.3, 2, 0.05).name('Velocidade (x)');
    fb.add(d, 'faceYou').name('Saco: fica de frente');
    fb.add({ f: () => dummy.bringTo(player.position, player.facing, 4) }, 'f').name('📍 Trazer para a minha frente');
    fb.add({ f: () => combat.setLock(dummy.life) }, 'f').name('🎯 Travar no boneco');
  }
}
