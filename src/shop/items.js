// ---------------------------------------------------------------------------
// Itens e lojas (sem navegador: o mesmo código roda no jogo solo e no servidor).
//
// A bolsa fica em progress.items = { id: quantidade } (src/progress.js), então é salva, vai pela
// rede e fica guardada por jogador junto com o dinheiro. Os vendedores são NPCs com o campo
// `shop` (editor → NPCs → Loja); aqui ficam os itens, as lojas e as regras.
//
//   ITEMS            itens (preço e efeito ajustáveis no painel dev → Mundo → Comércio)
//   SHOPS            lojas: nome, saudação e o que vendem
//   SHOP_SETTINGS    ajustes gerais (ligar, preço x, máximo de cada item)
//   buyItem(st, shopId, itemId, qty)  → { ok, msg }   gasta o dinheiro e põe na bolsa
//   useItem(st, itemId, body)         → { ok, msg }   tira da bolsa e aplica o efeito
//       body = { life, health, powers? }  (powers: zera as recargas no navegador do dono)
//   createItemEffects(health)          efeitos que duram (cura aos poucos): .add(life, total, s) / .update(dt)
// ---------------------------------------------------------------------------
import { spendMoney, formatMoney } from '../economy/index.js';

// efeito: heal = cura na hora (fração da vida) · regen = cura aos poucos (fração em `dur` s)
//         recharge = zera a recarga dos poderes
export const ITEMS = {
  broa: { name: 'Broa de milho', icon: '🌽', price: 8, effect: 'heal', amount: 0.15, dur: 0, desc: 'Quentinha. Recupera um pouco de vida.' },
  paodoce: { name: 'Pão doce', icon: '🥐', price: 14, effect: 'regen', amount: 0.3, dur: 10, desc: 'Recupera vida aos poucos durante alguns segundos.' },
  maca: { name: 'Maçã', icon: '🍎', price: 4, effect: 'heal', amount: 0.08, dur: 0, desc: 'Fresquinha do pé. Cura bem pouco, mas é barata.' },
  cesta: { name: 'Cesta de frutas', icon: '🧺', price: 22, effect: 'regen', amount: 0.45, dur: 14, desc: 'Muita fruta: recupera vida aos poucos.' },
  pocao: { name: 'Poção de vida', icon: '🧪', price: 30, effect: 'heal', amount: 0.4, dur: 0, desc: 'Recupera boa parte da vida na hora.' },
  pocaoGrande: { name: 'Poção grande', icon: '⚗️', price: 75, effect: 'heal', amount: 1, dur: 0, desc: 'Enche a vida toda.' },
  elixir: { name: 'Elixir da regeneração', icon: '💚', price: 50, effect: 'regen', amount: 0.7, dur: 20, desc: 'Cura muito, mas devagar.' },
  tonico: { name: 'Tônico de foco', icon: '🔷', price: 60, effect: 'recharge', amount: 1, dur: 0, desc: 'Zera a recarga de todos os seus poderes.' },
  refri: { name: 'Refrigerante gelado', icon: '🥤', price: 10, effect: 'heal', amount: 0.18, dur: 0, desc: 'Gelado e doce. Recupera um pouco de vida na hora.' },
  petisco: { name: 'Porção de petiscos', icon: '🍟', price: 26, effect: 'regen', amount: 0.5, dur: 12, desc: 'Para dividir (ou não). Recupera vida aos poucos.' },
  sanduiche: { name: 'Sanduíche natural', icon: '🥪', price: 18, effect: 'heal', amount: 0.28, dur: 0, desc: 'Leve e rápido. Recupera vida na hora.' },
  energetico: { name: 'Energético', icon: '⚡', price: 48, effect: 'recharge', amount: 1, dur: 0, desc: 'Zera a recarga de todos os seus poderes.' },
};
export const ITEM_IDS = Object.keys(ITEMS);
export const EFFECTS = [['heal', 'Cura na hora'], ['regen', 'Cura aos poucos'], ['recharge', 'Zera a recarga dos poderes']];

export const SHOPS = {
  padaria: { name: 'Padaria', greet: 'Pão quentinho, saindo agora! Vai querer alguma coisa?', items: ['broa', 'paodoce'] },
  boticario: { name: 'Boticário', greet: 'Poções, elixires e tônicos. Tudo feito aqui, com ervas da serra.', items: ['pocao', 'pocaoGrande', 'elixir', 'tonico'] },
  quitanda: { name: 'Quitanda', greet: 'Fruta boa e barata! Leva uma maçã para a viagem?', items: ['maca', 'cesta'] },
  bar: { name: 'Bar', greet: 'Puxa uma banqueta. O que vai ser hoje?', items: ['refri', 'petisco', 'energetico'] },
  atelie: { name: 'Ateliê Noar', greet: 'Pode provar tudo. Pagar, só no que levar.', items: [], clothes: true }, // roupas: src/wardrobe/
  mercado: { name: 'Mercado 24h', greet: 'Aberto a noite toda! Pode escolher.', items: ['refri', 'sanduiche', 'maca', 'energetico'] },
};
export const SHOP_IDS = Object.keys(SHOPS);

export const SHOP_DEFAULTS = {
  enabled: true,
  priceMul: 1,       // multiplica todos os preços
  maxStack: 20,      // máximo de cada item na bolsa
  useCooldown: 1,    // s entre um item e outro
};
export const SHOP_SETTINGS = { ...SHOP_DEFAULTS };

export const priceOf = (id, s = SHOP_SETTINGS) => Math.max(0, Math.round((ITEMS[id]?.price || 0) * s.priceMul));
export const countOf = (st, id) => Math.max(0, (st?.items?.[id]) | 0);

export function buyItem(st, shopId, itemId, qty = 1, s = SHOP_SETTINGS) {
  const shop = SHOPS[shopId], it = ITEMS[itemId];
  if (!s.enabled || !st) return { ok: false, msg: 'O comércio está fechado.' };
  if (!shop || !it || !shop.items.includes(itemId)) return { ok: false, msg: 'Isso não se vende aqui.' };
  qty = Math.max(1, Math.min(99, qty | 0));
  const have = countOf(st, itemId);
  qty = Math.min(qty, s.maxStack - have);
  if (qty <= 0) return { ok: false, msg: `Sua bolsa já está cheia de ${it.name} (${s.maxStack}).` };
  const cost = priceOf(itemId, s) * qty;
  if (!spendMoney(st, cost)) return { ok: false, msg: `Falta dinheiro: custa ${formatMoney(cost)}.` };
  st.items = { ...(st.items || {}), [itemId]: have + qty };
  return { ok: true, msg: `Comprou ${qty > 1 ? qty + '× ' : ''}${it.name} por ${formatMoney(cost)}.`, cost, qty };
}

// usa um item: tira da bolsa e aplica (quem tem autoridade: solo = navegador, multiplayer = servidor)
export function useItem(st, itemId, { life = null, health = null, effects = null, powers = null } = {}, s = SHOP_SETTINGS) {
  const it = ITEMS[itemId];
  if (!it || countOf(st, itemId) <= 0) return { ok: false, msg: 'Você não tem esse item.' };
  if (life && !life.alive) return { ok: false, msg: 'Não dá para usar agora.' };
  const now = Date.now() / 1000;
  if (st._itemT && now - st._itemT < s.useCooldown) return { ok: false, msg: 'Calma, um de cada vez.' };
  if ((it.effect === 'heal' || it.effect === 'regen') && life && life.hp >= life.maxHp - 0.5) return { ok: false, msg: 'Sua vida já está cheia.' };
  st._itemT = now;
  const n = countOf(st, itemId) - 1;
  const items = { ...(st.items || {}) };
  if (n > 0) items[itemId] = n; else delete items[itemId];
  st.items = items;
  if (life && health) {
    if (it.effect === 'heal') health.heal(life, life.maxHp * it.amount);
    else if (it.effect === 'regen') effects?.add(life, life.maxHp * it.amount, Math.max(0.5, it.dur));
  }
  if (it.effect === 'recharge' && powers) for (const p of powers.list || []) p.cooldownLeft = 0;
  return { ok: true, msg: `${it.icon} ${it.name}`, effect: it.effect };
}

// cura aos poucos (pão doce, elixir...): soma em quem está vivo
export function createItemEffects(health) {
  const list = [];
  return {
    add(life, total, dur) { list.push({ life, rate: total / dur, left: dur }); },
    update(dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const e = list[i];
        e.left -= dt;
        if (e.life.alive) health.heal(e.life, e.rate * Math.min(dt, e.left + dt));
        if (e.left <= 0 || !e.life.alive) list.splice(i, 1);
      }
    },
    clear(life) { for (let i = list.length - 1; i >= 0; i--) if (!life || list[i].life === life) list.splice(i, 1); },
  };
}

// bolsa na rede e no salvamento (vai junto com o progress: { id: n })
export function packItems(items) {
  const o = {};
  for (const [k, v] of Object.entries(items || {})) if (ITEMS[k] && v > 0) o[k] = Math.min(999, v | 0);
  return o;
}
