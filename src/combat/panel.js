import { BRAIN_MODES } from './ai.js';
import { WEAPONS } from './weapons.js';

// Aba "Combate" do painel dev. ctx: { combat, tpc, dummy, keyguide, player }
// grow: deixa o limite do slider crescer (mesmo helper do painel)
export function buildCombatPanel(gui, { combat, tpc, dummy, keyguide, player }, grow = (c) => c) {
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
  fg.add(s, 'stanceTime', 0, 15, 0.5).name('Guarda depois de lutar (s)');
  fg.add(s, 'requirePointerLock').name('Só ataca com mouse travado');
  fg.add({ f: () => keyguide.toggle(true) }, 'f').name('⌨ Abrir guia de teclas');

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

  const fc = gui.addFolder('Câmera travada no alvo');
  const L = tpc.lockSettings;
  grow(fc.add(L, 'shoulder', -3, 3, 0.05).name('Para o lado (m)'));
  fc.add(L, 'pitch', -0.3, 1.2, 0.01).name('Inclinação');
  fc.add(L, 'focus', 0, 1, 0.01).name('Olhar para o alvo');
  grow(fc.add(L, 'turn', 0.5, 30, 0.1).name('Rapidez para virar'));
  grow(fc.add(L, 'distance', 2, 16, 0.1).name('Distância mínima'));
  fc.add(L, 'mouse', 0, 1, 0.01).name('Mouse ainda mexe (x)');
  grow(fc.add(combat.lockSettings, 'range', 5, 80, 1).name('Alcance para travar (m)'));
  fc.add(combat.lockSettings, 'switchOnDeath').name('Próximo alvo ao derrotar');

  // golpes de cada arma (ajuste fino)
  const fm = gui.addFolder('Golpes');
  for (const w of Object.values(WEAPONS)) {
    const fw = fm.addFolder(`${w.icon || ''} ${w.name}`);
    for (const m of Object.values(w.moves)) {
      const f = fw.addFolder(m.name + (m.kind === 'heavy' ? ' (pesado)' : ''));
      f.add(m, 'dur', 0.1, 3, 0.01).name('Duração (s)');
      f.add(m, 'cancel', 0, 1, 0.01).name('Encadeia a partir de (fração)');
      const h = m.hits[0];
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
    fb.add(d, 'speed', 0.3, 2, 0.05).name('Velocidade (x)');
    fb.add(d, 'faceYou').name('Saco: fica de frente');
    fb.add({ f: () => dummy.bringTo(player.position, player.facing, 4) }, 'f').name('📍 Trazer para a minha frente');
    fb.add({ f: () => combat.setLock(dummy.life) }, 'f').name('🎯 Travar no boneco');
  }
}
