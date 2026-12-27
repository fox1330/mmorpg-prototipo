// ---------------------------------------------------------------------------
// Chave única do lobisomem (jogo solo, servidor e editor leem daqui).
//
// DESLIGADO por enquanto, a pedido do usuário: ele não aparece, não carrega o modelo, não ataca, não faz vento
// nem poeira, não conta como ser vivo, ninguém foge dele e ele some das listas do painel e do editor.
//
// PARA RELIGAR: troque para `true` e reinicie o servidor (npm start / npm run online). Nada foi apagado:
//   • o comportamento está em src/werewolf.js e os ajustes salvos dele continuam em src/config.json;
//   • quests: use o alvo 'werewolf' de novo (Editor F4 → Quests → Monstros → Lobisomem). As duas que eram dele,
//     'cacada-lobisomem' e 'chamado-do-trovao', hoje pedem bandidos (assets/quests/quests.json);
//   • falas: as conversas não citam mais ele (Editor F4 → NPCs → Conversa).
// ---------------------------------------------------------------------------
export const WEREWOLF_ENABLED = false;

// alvo que fica no lugar dele numa quest antiga ou feita à mão que ainda o peça (senão ela seria impossível)
export const WEREWOLF_STANDIN = { target: 'bandit:espadachim', name: 'Bandido da espada' };
