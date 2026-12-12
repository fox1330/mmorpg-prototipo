import * as THREE from 'three';

// Ambiente compartilhado entre shaders customizados (grama, folhas, redemoinho...):
// uLightTint escurece/tinge essas superfícies conforme a hora do dia,
// já que elas não usam as luzes do three.js.
export const env = {
  uniforms: {
    uLightTint: { value: new THREE.Color(1, 1, 1) },
  },
};
