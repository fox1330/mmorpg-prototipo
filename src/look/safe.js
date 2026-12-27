// ---------------------------------------------------------------------------
// Valor inválido (NaN/infinito) num pixel: o brilho (bloom) espalha e a tela toda fica branca (celular) ou pisca preto.
// isnan()/isinf() NÃO servem: o compilador da placa supõe que não existem valores inválidos e apaga o teste (acontece no
// PC e no celular). Aqui a conta é feita nos bits do número, que o compilador não pode "simplificar".
//   OK_GLSL → float ok1(float) · vec3 ok3(vec3) · vec4 ok4(vec4) · bool ruim3(vec3)     (inválido vira 0)
//   HDR_MAX → brilho máximo de um pixel antes do bloom
// ---------------------------------------------------------------------------
export const HDR_MAX = 80;
export const OK_GLSL = /* glsl */ `
#ifndef OK_GLSL
#define OK_GLSL
float ok1(highp float v) { return (floatBitsToUint(v) & 0x7f800000u) == 0x7f800000u ? 0.0 : v; }
vec3 ok3(highp vec3 v) { return vec3(ok1(v.x), ok1(v.y), ok1(v.z)); }
vec4 ok4(highp vec4 v) { return vec4(ok3(v.xyz), ok1(v.w)); }
bool ruim3(highp vec3 v) { uvec3 b = floatBitsToUint(v) & uvec3(0x7f800000u); return b.x == 0x7f800000u || b.y == 0x7f800000u || b.z == 0x7f800000u; }
#endif
`;
