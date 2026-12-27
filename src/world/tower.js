// ---------------------------------------------------------------------------
// Torre Áurea (prédio principal). Arquivo puro: jogo, servidor e tools/torre.mjs usam igual.
//   Alturas (y) contadas a partir do chão da cidade (CITY.h), como o "y" dos objetos do mapa.
//   PIT      buraco do subsolo: quem está lá embaixo pisa em PIT.y e não no chão da rua (terrain.js groundAt)
//   FLOOR_H  altura de cada andar da torre · floorY(k)  piso do andar k da torre (k 0 = logo acima do pódio)
//   TOWER_LIFT  elevador da torre, como objeto do mapa (editável no editor): tools/torre.mjs põe se não houver.
//               Os elevadores em geral estão em src/world/lifts.js
// ---------------------------------------------------------------------------
import { PITS } from './relief.js';
export const PIT = PITS[0];
export const TOWER = { x0: 12, x1: 30, z0: 441, z1: 461, base: 12.2 };
export const FLOOR_H = 3.4;
export const floorY = (k) => +(TOWER.base + k * FLOOR_H).toFixed(2);
export const HOME = { k: 11, x: 16, z: 451 }; // apartamento do jogador
export const TOWER_LIFT = {
  id: 'tw-lift', name: 'Torre Áurea', type: 'lift', x: 23.6, z: 451, y: 0, ry: -90, cabin: false, folder: 'Cidade/Torre', color: '#a08a66', grid: false,
  stops: [
    { n: 'S', name: 'Subsolo', y: PIT.y + 0.06, sub: 'Centro de Treino' },
    { n: 'T', name: 'Térreo', y: 0.36, sub: 'Recepção' },
    { n: '5', name: '5º andar', y: floorY(1) + 0.06, sub: 'Apartamentos 501 a 505' },
    { n: '9', name: '9º andar', y: floorY(5) + 0.06, sub: 'Apartamentos 901 a 905' },
    { n: '15', name: '15º andar', y: floorY(HOME.k) + 0.06, sub: 'Seu apartamento: 1502' },
  ].map((f) => ({ ...f, y: +f.y.toFixed(2), door: true, ex: null })),
};
