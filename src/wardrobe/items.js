// ---------------------------------------------------------------------------
// Roupas (sem navegador: o mesmo código roda no jogo solo e no servidor).
//
// Cada roupa ocupa um lugar no corpo: 'roupa' (o conjunto todo) ou 'capa'. O que o jogador comprou fica em
// progress.clothes = [ids] e o que está vestindo em progress.wear = { r: roupa, c: capa } (src/progress.js: é salvo
// e vai pela rede junto com o dinheiro). São só aparência: não mudam a força de ninguém.
//
//   CLOTHES                catálogo (o desenho de cada uma: ./parts.js; o pano que balança: ./cloth.js)
//   PRICES / COLORS        preço e cores de cada uma (painel dev → Personagem → Roupas; sincronizados no online)
//   WARDROBE               ajustes gerais
//   buyClothes(st, id)     → { ok, msg }  gasta o dinheiro, guarda e veste
//   wearClothes(st, wear)  → { ok, msg }  veste o que já tem ({ r } e/ou { c }; c: '' = sem capa)
//   normalizeWear(w)       { r, c } válido (o que chega pela rede)
// Roupa nova: uma entrada aqui + uma função com o mesmo nome em ./parts.js.
// ---------------------------------------------------------------------------
import { spendMoney, formatMoney } from '../economy/index.js';

export const RARITY = [
  { name: 'Comum', color: '#c9c3b4' }, { name: 'Boa', color: '#8fc98a' }, { name: 'Rara', color: '#7ab6ff' }, { name: 'Épica', color: '#d79bff' }, { name: 'Lendária', color: '#ffcf6a' }, { name: 'Mítica', color: '#ff5a5a' },
];

// cloth: qual pano de ./cloth.js a capa usa · noCape: já tem pano próprio (não combina com capa) · gives: vem junto na compra · onlyWith: não é vendida sozinha
export const CLOTHES = {
  uniforme: { name: 'Uniforme de aprendiz', slot: 'r', icon: '👔', rarity: 0, price: 0, desc: 'Camisa branca e calça preta. É seu desde o primeiro dia.', colors: {} },
  moletom: { name: 'Moletom com capuz', slot: 'r', icon: '🧥', rarity: 0, price: 180, desc: 'Quentinho, com bolso canguru. Bom para andar pela cidade à noite.',
    colors: { tecido: ['Moletom', '#4d6a8f'], detalhe: ['Barra e punhos', '#33475f'], calca: ['Calça', '#2a3148'], tenis: ['Tênis', '#eceae4'] } },
  jaqueta: { name: 'Jaqueta de couro', slot: 'r', icon: '🏍', rarity: 1, price: 450, desc: 'Couro gasto e zíper de metal. Já caiu de moto e continua inteira.',
    colors: { couro: ['Couro', '#2a1f1b'], forro: ['Gola e barra', '#171214'], camisa: ['Camiseta', '#d9d5cc'], calca: ['Calça', '#27303f'] } },
  quimono: { name: 'Quimono de treino', slot: 'r', icon: '🥋', rarity: 1, price: 650, desc: 'Mangas largas e faixa amarrada na cintura. Do jeito que o mestre gosta.',
    colors: { tecido: ['Quimono', '#ece6d8'], gola: ['Gola', '#23304e'], faixa: ['Faixa', '#a3242c'], calca: ['Calça', '#23304e'] } },
  terno: { name: 'Terno da meia-noite', slot: 'r', icon: '🤵', rarity: 2, price: 1200, desc: 'Lapela de cetim e corte sob medida. Entra em qualquer lugar da Torre Áurea.',
    colors: { tecido: ['Terno', '#1c2132'], lapela: ['Lapela', '#0c0e14'], camisa: ['Camisa', '#f2f0ea'], gravata: ['Gravata', '#7d1f2c'] } },
  sombra: { name: 'Traje das sombras', slot: 'r', icon: '🥷', rarity: 2, price: 1800, noCape: true, desc: 'Máscara, faixas nos braços e um cachecol comprido que voa atrás de você.',
    colors: { tecido: ['Traje', '#1b1e27'], faixa: ['Faixas', '#3a4050'], metal: ['Placas', '#7d8798'], cachecol: ['Cachecol', '#a51e2b'] } },
  sobretudo: { name: 'Sobretudo do andarilho', slot: 'r', icon: '🧥', rarity: 3, price: 3000, noCape: true, desc: 'Casaco longo de lã grossa. A cauda abre com o vento e com cada corrida.',
    colors: { tecido: ['Casaco', '#3b3a44'], forro: ['Forro', '#6e2a2e'], colete: ['Colete', '#20222a'], metal: ['Fivelas', '#c49a4e'], calca: ['Calça', '#191a20'] } },
  armadura: { name: 'Armadura do Alvorecer', slot: 'r', icon: '🛡', rarity: 4, price: 25000, gives: ['capaAlvorecer'], desc: 'Placas de prata com o sol gravado em ouro. Vem com a Capa do Alvorecer, que se move com o vento, com a corrida e com cada explosão por perto.',
    colors: { placa: ['Placas', '#c3cad6'], escuro: ['Placas de baixo', '#4a5264'], ouro: ['Ouro', '#dba642'], malha: ['Malha', '#1d2029'], gema: ['Gemas', '#ffb347'] } },
  eclipse: { name: 'Armadura do Eclipse', slot: 'r', icon: '🌑', rarity: 5, price: 60000, gives: ['capaEclipse'], desc: 'Aço negro que não reflete nada, gola de penas e um anel de luz no peito. Vem com a Capa do Eclipse, a maior de todas.',
    colors: { placa: ['Placas', '#2a2c33'], escuro: ['Placas de baixo', '#131419'], aco: ['Frisos', '#5a5f6b'], malha: ['Malha', '#0e0f13'], gema: ['Luz', '#e0000f'] } },
  capaViagem: { name: 'Capa de viagem', slot: 'c', icon: '🧣', rarity: 1, price: 900, desc: 'Lã simples, boa contra a chuva. Combina com quase tudo.',
    colors: { pano: ['Pano', '#3f5a45'], forro: ['Forro', '#2a3a2e'], bordado: ['Bordado', '#b9a472'] } },
  capaAlvorecer: { name: 'Capa do Alvorecer', slot: 'c', icon: '🌅', rarity: 4, price: 0, onlyWith: 'armadura', cloth: 'capa', desc: 'Veludo vermelho, bordado de ouro e o sol nas costas. Vem com a armadura.',
    colors: { pano: ['Pano', '#8e1322'], forro: ['Forro', '#2a0b12'], bordado: ['Bordado', '#e2ad48'] } },
  capaEclipse: { name: 'Capa do Eclipse', slot: 'c', icon: '🌘', rarity: 5, price: 0, onlyWith: 'eclipse', cloth: 'eclipse', desc: 'Negra por fora, sangue por dentro, rasgada nas pontas e tão comprida que arrasta no chão. Vem com a armadura.',
    colors: { pano: ['Pano', '#25272f'], forro: ['Forro', '#7a0f1c'], bordado: ['Bordado', '#c2242f'] } },
};
Object.setPrototypeOf(CLOTHES, null); // ids vindos da rede nunca acham nada de fora do catálogo
export const CLOTHES_IDS = Object.keys(CLOTHES);
export const DEFAULT_ROUPA = 'uniforme';

export const WARDROBE_DEFAULTS = {
  enabled: true,      // loja de roupas aberta
  priceMul: 1,        // multiplica todos os preços
  anywhere: true,     // trocar de roupa em qualquer lugar (guarda-roupa); desligado: só na loja
};
export const WARDROBE = { ...WARDROBE_DEFAULTS };
// objetos planos: o painel mexe e o online sincroniza
export const PRICES = Object.fromEntries(Object.entries(CLOTHES).filter(([, c]) => c.price > 0).map(([id, c]) => [id, c.price]));
export const COLORS = Object.fromEntries(Object.entries(CLOTHES).flatMap(([id, c]) => Object.entries(c.colors).map(([k, [, hex]]) => [id + '.' + k, hex])));
export const colorsOf = (id) => Object.fromEntries(Object.keys(CLOTHES[id]?.colors || {}).map((k) => [k, COLORS[id + '.' + k]]));

export const clothesPrice = (id, s = WARDROBE) => Math.max(0, Math.round((PRICES[id] || 0) * s.priceMul));
export const isFree = (id) => !!CLOTHES[id] && !CLOTHES[id].onlyWith && !(CLOTHES[id].price > 0);
export const ownsClothes = (st, id) => isFree(id) || !!st?.clothes?.includes(id);
export const canWearCape = (roupa) => !CLOTHES[roupa]?.noCape;

export function normalizeWear(w) {
  const r = CLOTHES[w?.r]?.slot === 'r' ? w.r : DEFAULT_ROUPA;
  const c = CLOTHES[w?.c]?.slot === 'c' && canWearCape(r) ? w.c : '';
  return { r, c };
}
// só o que é do jogador (salvamento mexido ou roupa que saiu do catálogo voltam ao uniforme)
export function ownedWear(st) {
  const w = normalizeWear(st?.wear);
  return normalizeWear({ r: ownsClothes(st, w.r) ? w.r : DEFAULT_ROUPA, c: w.c && ownsClothes(st, w.c) ? w.c : '' });
}
export const cleanClothes = (l) => (Array.isArray(l) ? [...new Set(l)].filter((id) => CLOTHES[id] && !isFree(id)) : []);

export function buyClothes(st, id, s = WARDROBE) {
  const it = CLOTHES[id];
  if (!s.enabled || !st) return { ok: false, msg: 'A loja de roupas está fechada.' };
  if (!it || it.onlyWith) return { ok: false, msg: 'Isso não se vende sozinho.' };
  if (ownsClothes(st, id)) return { ok: false, msg: 'Você já tem essa roupa.' };
  const cost = clothesPrice(id, s);
  if (!spendMoney(st, cost)) return { ok: false, msg: `Falta dinheiro: custa ${formatMoney(cost)}.` };
  st.clothes = cleanClothes([...(st.clothes || []), id, ...(it.gives || [])]);
  const cape = it.gives?.find((g) => CLOTHES[g].slot === 'c');
  wearClothes(st, it.slot === 'c' ? { c: id } : { r: id, ...(cape ? { c: cape } : {}) });
  return { ok: true, msg: `${it.name} é sua por ${formatMoney(cost)}!`, cost };
}
export function wearClothes(st, w) {
  if (!st) return { ok: false, msg: '' };
  const now = ownedWear(st), next = { r: w.r ?? now.r, c: w.c ?? now.c };
  // capa por cima de roupa que não aceita capa: a capa não entra
  if (w.c && !canWearCape(next.r)) return { ok: false, msg: `${CLOTHES[next.r].name} não combina com capa.` };
  for (const id of [next.r, next.c]) if (id && !ownsClothes(st, id)) return { ok: false, msg: 'Você ainda não tem essa roupa.' };
  st.wear = normalizeWear(next);
  return { ok: true, msg: '' };
}
