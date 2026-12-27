import { normalizePlayerDef, applyPlayerDef } from './defaults.js';
import { createPlayerSkin } from './skin.js';
import { applyCharacterLook } from '../character/look.js';

// ---------------------------------------------------------------------------
// Perfil do jogador no jogo (navegador): aparência de todos os jogadores + golpes e velocidades.
//   const looks = createPlayerLooks({ base: () => assetBase })
//   looks.set(perfil)                        aplica (e refaz os corpos já ligados)
//   looks.attach(corpo, { isDead, keepCloth })  liga um jogador (o seu ou um de outra pessoa)
//   looks.detach(corpo)   looks.update(dt)
// keepCloth: mantém a cor da roupa do boneco (no multiplayer cada jogador tem uma cor).
// character: () => personagem (src/character/): pele, olhos, cabelo e uniforme dele no lugar das cores do perfil.
// characterSettings: () => configurações do personagem (cor da camisa e da calça).
// ---------------------------------------------------------------------------
export function createPlayerLooks({ base = () => '' } = {}) {
  let def = normalizePlayerDef(null);
  const bodies = new Map(); // corpo → { opts, skin }
  let grabBone = '';        // osso do agarrão escolhido no painel dev ('' = o do perfil do jogador)

  function apply(ch) {
    const b = bodies.get(ch);
    if (!b) return;
    b.skin?.dispose();
    b.skin = null; ch.model.owner = ch; // o pano da capa pergunta se o dono está no chão
    const L = def.look, mats = ch.model.mats;
    if (mats) {
      mats.skin.color.set(L.skin);
      mats.pants.color.set(L.pants);
      if (!b.opts.keepCloth) mats.cloth.color.set(L.cloth);
    }
    const C = b.opts.character?.();
    if (C) applyCharacterLook(ch.model, C, b.opts.characterSettings?.());
    if (L.useModel && L.model) b.skin = createPlayerSkin(ch, def, { base: base(), isDead: b.opts.isDead || (() => false), grabBone });
  }
  return {
    get def() { return def; },
    refreshAll() { for (const ch of bodies.keys()) apply(ch); },
    set(d) {
      def = normalizePlayerDef(d);
      applyPlayerDef(def);
      for (const ch of bodies.keys()) apply(ch);
    },
    setGrabBone(n) { grabBone = n || ''; for (const b of bodies.values()) b.skin?.setGrabBone(grabBone); },
    attach(ch, opts = {}) { bodies.set(ch, { opts, skin: null }); apply(ch); },
    refresh(ch) { if (bodies.has(ch)) apply(ch); }, // o personagem mudou (aparência)
    detach(ch) { const b = bodies.get(ch); b?.skin?.dispose(); bodies.delete(ch); },
    skinOf: (ch) => bodies.get(ch)?.skin || null,
    optsOf: (ch) => bodies.get(ch)?.opts || null,
    update(dt) {
      for (const [ch, b] of bodies) {
        b.skin?.update(dt);
        // uniforme do personagem mudou (painel dev ou sala): repinta camisa e calça
        const S = b.opts.character?.() && b.opts.characterSettings?.(), mats = ch.model.mats;
        const key = S ? S.shirt + S.pants : '';
        if (key !== (b.uni ?? key)) { if (S && mats) apply(ch); } // (a roupa comprada tem a cor dela: src/character/look.js)
        b.uni = key;
      }
    },
  };
}
