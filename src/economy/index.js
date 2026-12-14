// ---------------------------------------------------------------------------
// Economia: dinheiro do jogador. O mesmo código roda no navegador (solo) e no servidor.
//
// O saldo fica em progress.money (src/progress.js), então já é salvo, mandado pela rede
// e guardado por jogador junto com o level. Aqui ficam só as regras e o texto.
//
//   ECONOMY            ajustes (painel dev → Mundo → Economia); no multiplayer o servidor sincroniza
//   formatMoney(n)     "120 🪙"
//   addMoney(st, n)    soma (n × rewardMul, arredondado) → quanto entrou
//   spendMoney(st, n)  gasta se tiver saldo → true/false
//   canAfford(st, n)
// ---------------------------------------------------------------------------
export const ECONOMY_DEFAULTS = {
  enabled: true,
  name: 'Moedas',     // nome da moeda (textos)
  symbol: '🪙',       // ícone / sigla ao lado do valor
  rewardMul: 1,       // multiplica todo dinheiro ganho (quests, etc.)
  showHud: true,      // mostra o saldo na tela
};

export const ECONOMY = { ...ECONOMY_DEFAULTS };

export function formatMoney(n, s = ECONOMY) {
  return `${Math.max(0, Math.floor(n || 0)).toLocaleString('pt-BR')} ${s.symbol}`;
}

export function canAfford(st, n) { return !!st && n >= 0 && (st.money | 0) >= Math.ceil(n); }

export function addMoney(st, n, s = ECONOMY) {
  if (!st || !s.enabled || !(n > 0)) return 0;
  const g = Math.round(n * s.rewardMul);
  st.money = Math.min(1e12, (st.money | 0) + g);
  return g;
}

export function spendMoney(st, n) {
  n = Math.ceil(n);
  if (!canAfford(st, n)) return false;
  st.money = (st.money | 0) - n;
  return true;
}
