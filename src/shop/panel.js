// ---------------------------------------------------------------------------
// Painel dev → Personagem → Comércio: preços e efeitos dos itens, ajustes gerais e testes.
// actions: { goto(), give(itemId) } (multiplayer: mp-game troca por pedidos)
// ---------------------------------------------------------------------------
import { ITEMS, SHOPS, SHOP_SETTINGS, EFFECTS } from './items.js';
import { COMMERCE } from '../world/districts.js';

export const COMMERCE_SPOT = { x: (COMMERCE.x0 + COMMERCE.x1) / 2, z: COMMERCE.z0 - 3 };

export function buildShopPanel({ T, expandable }, { actions, openShop }) {
  const f = T('life').addFolder('Comércio (lojas e bolsa)');
  const act = new Proxy({}, { get: (_, k) => (...a) => actions[k]?.(...a) });
  const s = SHOP_SETTINGS;
  f.add(s, 'enabled').name('Lojas abertas');
  expandable(f.add(s, 'priceMul', 0, 10, 0.05).name('Preços (x)'));
  expandable(f.add(s, 'maxStack', 1, 999, 1).name('Máximo de cada item na bolsa'));
  f.add(s, 'useCooldown', 0, 10, 0.1).name('Espera entre itens (s)');
  const ft = f.addFolder('Teste');
  ft.add({ g: () => act.goto() }, 'g').name('Ir ao Largo do Comércio');
  for (const id of Object.keys(SHOPS)) ft.add({ o: () => openShop(id) }, 'o').name('Abrir loja: ' + SHOPS[id].name);
  const fi = f.addFolder('Itens');
  fi.close?.();
  const effects = Object.fromEntries(EFFECTS.map(([k, n]) => [n, k]));
  for (const [id, it] of Object.entries(ITEMS)) {
    const fk = fi.addFolder(`${it.icon} ${it.name}`);
    fk.close?.();
    expandable(fk.add(it, 'price', 0, 10000, 1).name('Preço'));
    fk.add(it, 'effect', effects).name('Efeito');
    fk.add(it, 'amount', 0, 1, 0.01).name('Quanto cura (fração da vida)');
    fk.add(it, 'dur', 0, 120, 0.5).name('Aos poucos: duração (s)');
    fk.add({ g: () => act.give(id) }, 'g').name('Ganhar 1 (teste)');
  }
  return f;
}
