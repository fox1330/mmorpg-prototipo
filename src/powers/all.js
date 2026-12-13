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
export const ALL_POWERS = [fireball, firePalm, fireAura, lightningSpear, lightningShockwave, lightningStrike, windPrison, windPalm, windTornado];
export function registerAllPowers(powers) {
  for (const make of ALL_POWERS) powers.register(make());
}
