// ---------------------------------------------------------------------------
// Comércio no jogo (navegador): liga os vendedores (NPCs com `shop`), a tela da loja, a bolsa e os
// efeitos dos itens. Regras e dados em ./items.js; tela em ./ui.js.
//
//   const shop = createShopGame({ MP, npcs, progress, saveProgress, health, me, powers, keybinds, canAct })
//   shop.update(dt)            a cada quadro
//   shop.actions               { buy(shopId, itemId, qty), use(itemId) }  (multiplayer: mp-game troca por pedidos)
//   shop.onResult(r)           resposta do servidor { ok, msg, effect }
// Solo: compra e uso acontecem aqui e salvam no navegador. Multiplayer: o servidor decide (room-sim).
// ---------------------------------------------------------------------------
import { SHOPS, SHOP_SETTINGS, buyItem, useItem, createItemEffects } from './items.js';
import { createShopUI } from './ui.js';

export function createShopGame({ MP, npcs, progress, saveProgress, health, me, powers, keybinds, canAct = () => true }) {
  const effects = createItemEffects(health);
  const api = {};
  const actions = {
    buy(shopId, itemId, qty = 1) {
      const r = buyItem(progress.state, shopId, itemId, qty);
      if (r.ok) saveProgress();
      api.onResult(r);
    },
    use(itemId) {
      const r = useItem(progress.state, itemId, { life: me, health, effects, powers });
      if (r.ok) saveProgress();
      api.onResult(r);
    },
  };
  const ui = createShopUI({ getState: () => progress.state, actions: { buy: (...a) => api.actions.buy(...a), use: (...a) => api.actions.use(...a) }, keybinds, canAct });

  // vendedor: "ver mercadorias" é uma opção em destaque na conversa (depois das de quest)
  const prev = npcs.hooks.dialog;
  npcs.hooks.dialog = (npc) => {
    const out = prev?.(npc) || [];
    const id = npc.def?.shop, shop = SHOPS[id];
    if (shop && SHOP_SETTINGS.enabled) out.push({ kind: 'shop', tag: '🪙 ' + shop.name, label: shop.clothes ? 'Quero ver as roupas.' : 'Quero ver o que você tem para vender.', run: () => { api.open(id, npc.name); return false; } });
    return out;
  };

  Object.assign(api, {
    ui, effects, actions, wardrobe: null,
    open(id, who = '') { if (SHOPS[id]?.clothes) api.wardrobe?.open('loja', who); else ui.open(id, who); }, // loja de roupas: tela própria (src/wardrobe/)
    settings: SHOP_SETTINGS,
    onResult(r) {
      if (!r) return;
      // multiplayer: o tônico zera as recargas aqui (elas são contadas no navegador)
      if (MP && r.ok && r.effect === 'recharge') for (const p of powers?.list || []) p.cooldownLeft = 0;
      ui.result(r);
    },
    update(dt) {
      if (!MP) effects.update(dt);
      if (!me.alive) effects.clear(me);
      ui.update();
    },
  });
  return api;
}
