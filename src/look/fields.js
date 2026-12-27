// ---------------------------------------------------------------------------
// Onde os campos são floridos (mesma conta no chão, na grama e nas flores): 0 = só grama, 1 = tapete de flores.
// ---------------------------------------------------------------------------
export const FLOWER_GLSL = /* glsl */ `
float flowerField(vec2 p) {
  float f = sin(p.x * 0.041 + 1.7) * sin(p.y * 0.037 + 0.4) + 0.6 * sin(p.x * 0.093 - p.y * 0.071 + 2.0) + 0.42 * sin(p.y * 0.17 + p.x * 0.13) + 0.3 * sin(p.x * 0.41 + 1.0) * sin(p.y * 0.37);
  return smoothstep(-0.35, 0.85, f);
}`;
