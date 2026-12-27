// ---------------------------------------------------------------------------
// Bairros especiais da cidade (lado leste, depois da ampliação). Só números, sem navegador:
// usados pelo gerador da cidade (tools/cidade.mjs), pelos bandidos (src/bandits/), pelas
// árvores e pedras (src/world/layout.js) e pelos NPCs da cidade (assets/creatures/npcs.json).
//
//   COMMERCE  Largo do Comércio: lojas com balcão e vendedores (quarteirão perto da entrada)
//   ALLEY     Galpões abandonados: beco onde os bandidos da cidade ficam
//   CAMP      Esconderijo dos bandidos: acampamento fora da cidade, a leste
//   CAMP_ROAD trilha da rua da cidade até o acampamento
// ---------------------------------------------------------------------------
export const COMMERCE = { x0: 92, x1: 128, z0: 341, z1: 377 };
export const ALLEY = { x0: 138, x1: 174, z0: 433, z1: 469 };
export const CAMP = { x: 228, z: 424, r: 24 };
export const CAMP_ROAD = { x0: 175, x1: CAMP.x - CAMP.r + 2, z: 428 };

// lojas do Largo do Comércio: posição do balcão e para onde o vendedor olha (radianos, 0 = +z, como nos NPCs)
// (os NPCs vendedores ficam atrás do balcão; o gerador desenha a loja em volta)
export const SHOP_SPOTS = {
  padaria: { x: 101, z: 367.4, facing: Math.PI },
  boticario: { x: 119, z: 367.4, facing: Math.PI },
  quitanda: { x: 120.6, z: 352, facing: -Math.PI / 2 },
};
