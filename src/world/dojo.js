// ---------------------------------------------------------------------------
// Centro de Treino: instalação embaixo da rua, a oeste do subsolo da Torre Áurea. Arquivo puro (medidas):
// jogo, servidor e tools/treino.mjs usam igual. Alturas contadas do chão da cidade, como nos objetos do mapa.
//   corredor de x 10 até -40, quatro salas brancas (duas de cada lado) e, no fim, a Sala de Combate.
//   ROOMS     retângulos das salas; door = [x0, x1] da porta na parede do corredor
//   MACHINES  aparelhos de resistência: src/training/gym.js (regras) e gym-view.js (desenho)
//   DUEL      sala da Mestra Kaede: src/training/duel.js
// ---------------------------------------------------------------------------
export const DOJO_Y = -6.2, DOJO_F = -6.14, DOJO_C = -1.6; // laje, piso e teto
export const HALL = { x0: -40, x1: 10.5, z0: 448.6, z1: 453.4 };
export const ROOMS = [
  { id: 'impacto', name: 'Sala de Impacto', x0: -14.5, x1: 8.5, z0: 454, z1: 469, door: [-4.6, -1.4], side: 1 },
  { id: 'pressao', name: 'Sala de Pressão', x0: -39, x1: -16, z0: 454, z1: 469, door: [-29.1, -25.9], side: 1 },
  { id: 'extremos', name: 'Sala dos Extremos', x0: -14.5, x1: 8.5, z0: 433, z1: 448, door: [-4.6, -1.4], side: -1 },
  { id: 'nucleo', name: 'Câmara do Núcleo', x0: -39, x1: -16, z0: 433, z1: 448, door: [-29.1, -25.9], side: -1 },
];
export const DUEL = { x: -53.5, z: 451, x0: -66.5, x1: -40.5, z0: 438, z1: 464, facing: Math.PI / 2 };
// x, z = onde a pessoa fica para treinar; facing = para onde ela olha
export const SPOTS = {
  martelos: { x: 2.5, z: 463, facing: 0 }, muralha: { x: -9, z: 463, facing: 0 },
  gravidade: { x: -27.5, z: 462, facing: 0 },
  forno: { x: 2.5, z: 439, facing: Math.PI }, bobina: { x: -9, z: 439, facing: Math.PI },
  nucleo: { x: -27.5, z: 440, facing: Math.PI },
};
