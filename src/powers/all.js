import { fireball } from './fire/fireball.js';
import { firePalm } from './fire/firepalm.js';
import { fireAura } from './fire/fireaura.js';
import { projetil1, projetil2, projetil3 } from './fire/projetil.js';
import { punho1, punho2, punho3 } from './fire/punho.js';
import { coluna1, coluna2, coluna3 } from './fire/coluna.js';
import { investida1, investida2, investida3 } from './fire/investida.js';
import { laminas1, laminas2, laminas3 } from './fire/laminas.js';
import { dominio1, dominio2, dominio3 } from './fire/dominio.js';
import { lightningSpear } from './lightning/spear.js';
import { lightningShockwave } from './lightning/shockwave.js';
import { lightningStrike } from './lightning/strike.js';
import { windPrison } from './wind/prison.js';
import { windPalm } from './wind/windpalm.js';
import { windTornado } from './wind/tornado.js';

// Lista de todos os poderes do jogo (o navegador e o servidor registram a mesma lista, na mesma ordem).
// Poder novo: crie o arquivo e acrescente aqui.
// Fogo: 6 técnicas com 3 níveis cada (teclas 1..6; a árvore de habilidades libera cada nível).
export const FIRE_SKILLS = [
  projetil1, projetil2, projetil3, punho1, punho2, punho3, coluna1, coluna2, coluna3,
  investida1, investida2, investida3, laminas1, laminas2, laminas3, dominio1, dominio2, dominio3,
];
// poderes antigos do fogo: ficam só para o boss Kheigar, criaturas e cutscenes (fora da barra do jogador)
const NPC_ONLY = (make) => () => ({ ...make(), hidden: true, slot: 0 });
export const ALL_POWERS = [
  ...FIRE_SKILLS, NPC_ONLY(fireball), NPC_ONLY(firePalm), NPC_ONLY(fireAura),
  lightningSpear, lightningShockwave, lightningStrike, windPrison, windPalm, windTornado,
];
export function registerAllPowers(powers) {
  for (const make of ALL_POWERS) powers.register(make());
}
