import { gameModels } from './game.js';
import { skinSlot, fighterSlot } from './skin.js';

// ---------------------------------------------------------------------------
// Liga os modelos importados (editor F4 → "Criaturas do jogo") nos corpos do mundo:
// vacas, bois, ovelhas, lobisomem, bosses e Kheigar. Só navegador.
// Os módulos de cada criatura só chamam skin.update(dt, estado) no próprio desenho;
// aqui é onde o modelo entra e sai quando o arquivo muda.
//   const gs = createGameSkins({ animals, werewolf, bosses, khView, base })
//   gs.update(dt)  (a cada frame: bosses e Kheigar aparecem e somem durante o jogo)
// ---------------------------------------------------------------------------
export function createGameSkins({ animals, werewolf, bosses, khView, base }) {
  const opts = { base };
  const wolf = skinSlot();

  function applyFixed() {
    for (const a of animals?.animals || []) {
      a.skinSlot ||= skinSlot();
      a.skin = a.skinSlot.sync(a.body.root, gameModels.look(a.kind), opts);
    }
    if (werewolf?.state.root) werewolf.state.skin = wolf.sync(werewolf.state.root, gameModels.look('werewolf'), { ...opts, hideRoot: werewolf.state.pivot });
  }
  gameModels.on(applyFixed);
  werewolf?.ready?.then(applyFixed);
  applyFixed();

  function update(dt) {
    for (const b of bosses?.list || []) {
      b.skinSlot ||= skinSlot();
      b.st.skin = b.skinSlot.sync(b.model.root, gameModels.look('boss:' + b.def.id), opts);
    }
    if (khView) {
      const look = gameModels.look('kheigar');
      for (const [ch, kb] of khView.bodies) {
        kb.skinSlot ||= skinSlot();
        kb.skin = kb.skinSlot.sync(ch.object, look, opts);
        kb.skin?.update(dt, fighterSlot(ch, kb.life?.alive !== false));
      }
    }
  }
  return { update, apply: applyFixed };
}
