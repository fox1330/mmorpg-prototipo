import { fireball } from './fire/fireball.js';
import { firePalm } from './fire/firepalm.js';
import { fireAura } from './fire/fireaura.js';
import { lightningSpear } from './lightning/spear.js';
import { lightningShockwave } from './lightning/shockwave.js';
import { lightningStrike } from './lightning/strike.js';
import { windPrison } from './wind/prison.js';
import { windPalm } from './wind/windpalm.js';
import { windTornado } from './wind/tornado.js';

// Lista de todos os poderes do jogo (o navegador e o servidor registram a mesma lista, na mesma ordem).
// Poder novo: crie o arquivo e acrescente aqui.
// Fogo do jogador: as 6 técnicas (teclas 1..6, 3 níveis cada, ids fogo-<técnica>-<nível>) são poderes do
// Criador de poder (assets/powers/powers.json, campo "Substitui"), não código: veja tools/fogo-poderes.mjs.
// poderes antigos do fogo: ficam só para o boss Kheigar, criaturas e cutscenes (fora da barra do jogador)
const NPC_ONLY = (make) => () => ({ ...make(), hidden: true, slot: 0 });
export const ALL_POWERS = [
  NPC_ONLY(fireball), NPC_ONLY(firePalm), NPC_ONLY(fireAura),
  lightningSpear, lightningShockwave, lightningStrike, windPrison, windPalm, windTornado,
];
export function registerAllPowers(powers) {
  for (const make of ALL_POWERS) powers.register(make());
}
