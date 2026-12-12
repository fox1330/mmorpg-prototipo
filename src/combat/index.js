import { createCombatCore, combatSettings } from './core.js';
import { createCombatView } from './view.js';
import { createCombatControls } from './controls.js';
import { comboList, WEAPONS } from './weapons.js';

// ---------------------------------------------------------------------------
// Sistema de combate corpo a corpo, montado com três peças independentes:
//   core.js      regras e lutadores (sem desenho; o servidor usa só esta peça)
//   view.js      efeitos, rastro, marcador, contador de acertos
//   controls.js  teclas do jogador e alvo travado
// Outras peças: fighter.js (um lutador), weapons.js (armas e golpes), anim/ (animações),
// ai.js (IA de luta), dummy.js (boneco de treino), trail.js, hud.js, panel.js.
//
//   const combat = createCombat({ ... })        // authority: false no multiplayer (servidor decide)
//   combat.setPlayer(combat.addFighter({ name, character, life }), { send })
//   combat.step(dtReal) → escala de tempo;  combat.update(dt) todo quadro
// ---------------------------------------------------------------------------
export function createCombat({ fxScene, camera, tpc, keybinds, health, fx, shake, wind, getMoveInput, isBusy = () => false, authority = true }) {
  const settings = combatSettings();
  const core = createCombatCore({ health, authority, settings });
  let player = null, controls = null;
  const view = createCombatView({ core, fxScene, camera, fx, shake, wind, getPlayer: () => player, hitstopEnabled: () => authority });
  core.on('locked', () => view.hud.lockPulse());
  const lockSettings = { range: 30, switchOnDeath: true };

  return {
    core, view, settings, lockSettings, hud: view.hud, fighters: core.fighters, WEAPONS, comboList,
    on: core.on,
    addFighter: core.addFighter,
    removeFighter: core.removeFighter,
    // jogador local: liga teclas e alvo travado. opts.send / opts.netId: multiplayer
    setPlayer(f, opts = {}) {
      player = f;
      controls = createCombatControls({ core, fighter: f, keybinds, tpc, camera, health, getMoveInput, isBusy, lockSettings, ...opts });
    },
    get player() { return player; },
    get controls() { return controls; },
    setLock: (e) => controls?.setLock(e),
    toggleLock: () => controls?.toggleLock(),
    nextTarget: (d) => controls?.nextTarget(d),
    step: (dtReal) => view.step(dtReal),
    update(dt) {
      controls?.update();
      core.update(dt);
      view.update(dt);
    },
  };
}
