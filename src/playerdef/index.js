import { normalizePlayerDef, applyPlayerDef } from './defaults.js';
import { createPlayerSkin } from './skin.js';

// ---------------------------------------------------------------------------
// Perfil do jogador no jogo (navegador): aparência de todos os jogadores + golpes e velocidades.
//   const looks = createPlayerLooks({ base: () => assetBase })
//   looks.set(perfil)                        aplica (e refaz os corpos já ligados)
//   looks.attach(corpo, { isDead, keepCloth })  liga um jogador (o seu ou um de outra pessoa)
//   looks.detach(corpo)   looks.update(dt)
// keepCloth: mantém a cor da roupa do boneco (no multiplayer cada jogador tem uma cor).
// ---------------------------------------------------------------------------
export function createPlayerLooks({ base = () => '' } = {}) {
  let def = normalizePlayerDef(null);
  const bodies = new Map(); // corpo → { opts, skin }
  let grabBone = '';        // osso do agarrão escolhido no painel dev ('' = o do perfil do jogador)

  function apply(ch) {
    const b = bodies.get(ch);
    if (!b) return;
    b.skin?.dispose();
    b.skin = null;
    const L = def.look, mats = ch.model.mats;
    if (mats) {
      mats.skin.color.set(L.skin);
      mats.pants.color.set(L.pants);
      if (!b.opts.keepCloth) mats.cloth.color.set(L.cloth);
    }
    if (L.useModel && L.model) b.skin = createPlayerSkin(ch, def, { base: base(), isDead: b.opts.isDead || (() => false), grabBone });
  }
  return {
    get def() { return def; },
    set(d) {
      def = normalizePlayerDef(d);
      applyPlayerDef(def);
      for (const ch of bodies.keys()) apply(ch);
    },
    setGrabBone(n) { grabBone = n || ''; for (const b of bodies.values()) b.skin?.setGrabBone(grabBone); },
    attach(ch, opts = {}) { bodies.set(ch, { opts, skin: null }); apply(ch); },
    detach(ch) { const b = bodies.get(ch); b?.skin?.dispose(); bodies.delete(ch); },
    skinOf: (ch) => bodies.get(ch)?.skin || null,
    update(dt) { for (const b of bodies.values()) b.skin?.update(dt); },
  };
}
