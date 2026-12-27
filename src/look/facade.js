import * as THREE from 'three';
import { keepShader } from './keep-shader.js';
import { NOISE_PARS, NOISE_U, noiseTex } from './noise.js';
import { WET } from './wet.js';
import { isGlass, FIT_LOOKS } from './facade-grid.js';
import { PREDIO_VS, PREDIO_VM, PREDIO_FS, PREDIO_FN, GLASS_FN, JANELAS, VIDRO, GLASS, GLASS_IN } from './facade-predio.js';

// ---------------------------------------------------------------------------
// Acabamentos dos objetos do mapa (campo "look"): prédio de pedra, prédio de vidro, asfalto molhado,
// calçada de granito... Tudo desenhado no shader a partir da posição no mundo, então continua certo
// quando a destruição corta o objeto ou quando o jogo junta várias peças num lote.
//   lookMaterial(cor, quadriculado, look)
// Cada trecho recebe: W (posição no mundo), n (normal), nn (ruído), e altera:
//   c (cor) · R (rugosidade) · M (metal) · H (relevo, m) · G (luz própria) · wetK (quanto reflete a rua)
// ---------------------------------------------------------------------------
export const NIGHT = { value: 0 };
export function setMapNight(n) { NIGHT.value = n; }

const FUNCS = /* glsl */ `
float mapBox(vec2 p, vec2 a, vec2 b, vec2 w){ vec2 s = smoothstep(a - w, a + w, p) * (1.0 - smoothstep(b - w, b + w, p)); return s.x * s.y; }
float mapLine(vec3 p, float st, float th){ vec3 g = abs(fract(p / st - 0.5) - 0.5) * st; vec3 w = fwidth(p) * th; vec3 a = 1.0 - smoothstep(vec3(0.0), w, g); vec3 k = 1.0 - step(0.7, abs(normalize(vMapN))); return max(a.x * k.x, max(a.y * k.y, a.z * k.z)); }
// quarto atrás do vidro: acha a parede, o piso ou o teto que o olhar encontra (dá profundidade sem malha)
vec3 mapRoom(vec2 p, vec2 s, float dep, vec3 rd, float id, float shop) {
  float tx = (rd.x > 0.0 ? s.x - p.x : -p.x) / (abs(rd.x) < 1e-4 ? 1e-4 : rd.x);
  float ty = (rd.y > 0.0 ? s.y - p.y : -p.y) / (abs(rd.y) < 1e-4 ? 1e-4 : rd.y);
  float tz = dep / max(rd.z, 1e-3), t = min(abs(tx), min(abs(ty), tz));
  vec3 q = vec3(p, 0.0) + rd * t; float fall = 1.0 - 0.5 * q.z / dep;
  vec3 wall = mix(vec3(0.42, 0.31, 0.2), vec3(0.3, 0.3, 0.31), step(0.6, id)) * (0.75 + 0.5 * fract(id * 5.7));
  vec3 col;
  if (t == tz) {
    // fundo: prateleiras com coisas coloridas (loja) ou parede com quadro
    vec2 g = vec2(q.x / 0.17, q.y / 0.46), c = floor(g), f = fract(g); float r = h21(c + id * 31.0);
    vec3 it = 0.2 + 0.5 * fract(vec3(r * 7.1, r * 13.7, r * 3.3 + 0.2)); it = mix(it, vec3(dot(it, vec3(0.34))) * vec3(1.15, 1.0, 0.8), 0.62); it *= 0.7 + 0.5 * h21(vec2(floor(c.x / 5.0), c.y)); float on = step(f.y, 0.42 + r * 0.42) * step(0.16, fract(r * 19.0)) * step(0.12, f.x) * step(f.x, 0.9) * step(0.12, f.y);
    col = mix(wall, mix(wall * 0.5, it * vec3(1.0, 0.86, 0.7), on), shop * step(q.y, s.y * 0.72));
    col *= 0.85;
  } else if (t == abs(ty)) col = rd.y > 0.0 ? vec3(0.9, 0.84, 0.72) * (0.8 + 1.8 * smoothstep(0.42, 0.5, abs(fract(q.z / 1.3) - 0.5)) * step(abs(q.x - s.x * 0.5), s.x * 0.3)) : vec3(0.26, 0.2, 0.15);
  else { col = wall * 0.7; if (shop > 0.5) { vec2 g = vec2(q.z / 0.2, q.y / 0.46), c = floor(g), f = fract(g); float r = h21(c + id * 17.0 + step(rd.x, 0.0) * 9.0); vec3 it = 0.2 + 0.5 * fract(vec3(r * 5.1, r * 11.7, r * 4.3 + 0.3)); it = mix(it, vec3(dot(it, vec3(0.34))) * vec3(1.15, 1.0, 0.8), 0.62); it *= 0.7 + 0.5 * h21(vec2(floor(c.x / 5.0), c.y)); float on = step(f.y, 0.42 + r * 0.42) * step(0.16, fract(r * 19.0)) * step(0.1, f.x) * step(f.x, 0.88) * step(0.1, f.y); col = mix(col, mix(wall * 0.42, it * vec3(1.0, 0.86, 0.7), on), step(q.y, s.y * 0.72)); } }
  return col * fall;
}
// torre: painel de 2 m × andar de 3,4 m; montantes de bronze, pilares a cada 2 painéis, quarto atrás do vidro
void towerCell(vec3 W, vec3 n, vec3 tint, inout vec3 c, inout vec3 G, inout float R, inout float M, inout float H, inout vec2 tilt, float night) {
  bool xf = abs(n.x) > 0.5; float q = xf ? W.z - 1.0 : W.x, v = W.y - 0.5 - 12.2; vec2 s = vec2(2.0, 3.4), g = vec2(q, v) / s, cell = floor(g), f = fract(g), aa = fwidth(vec2(q, v)) / s * 0.9 + 1e-4;
  float id = h21(cell + (xf ? 7.0 : 31.0) + (n.x + n.z) * 3.0), id2 = fract(id * 17.3), fl = h21(vec2(cell.y, 5.0));
  vec3 bronze = vec3(0.13, 0.092, 0.062), stone = tint;
  float pier = 1.0 - smoothstep(0.17 - aa.x, 0.17 + aa.x, abs(fract(g.x / 2.0) * 2.0 - (fract(g.x / 2.0) > 0.5 ? 2.0 : 0.0)));
  float mu = max(1.0 - smoothstep(0.03, 0.03 + aa.x * 1.5, min(f.x, 1.0 - f.x)), 1.0 - smoothstep(0.012, 0.012 + aa.x * 1.5, abs(f.x - 0.5)));
  float slab = max(1.0 - smoothstep(0.1 - aa.y, 0.1 + aa.y, f.y), smoothstep(0.965 - aa.y, 0.965 + aa.y, f.y)), sp = 1.0 - smoothstep(0.2 - aa.y, 0.2 + aa.y, f.y), tr = 1.0 - smoothstep(0.008, 0.008 + aa.y * 2.0, abs(f.y - 0.83));
  vec4 a = nz(vec2(q, v), 1.4), b = nz(vec2(q, v), 7.0);
  float gl = (1.0 - pier) * (1.0 - max(mu, tr)) * (1.0 - sp) * (1.0 - slab);
  c = mix(bronze * (0.8 + b.r * 0.4), stone * (0.78 + a.b * 0.16 + b.r * 0.24), max(pier, slab)); R = mix(0.42, 0.78, max(pier, slab)); M = mix(0.75, 0.0, max(pier, slab)); H = max(pier, slab) * 0.05 + b.g * 0.003;
  if (gl > 0.01) {
    vec2 t = xf ? vec2(0.0, 1.0) : vec2(1.0, 0.0); vec3 V = normalize(W - cameraPosition), rd = vec3(dot(V.xz, t), V.y, max(0.05, -dot(V, n)));
    vec3 rm = mapRoom(vec2((fract(g.x / 2.0)) * 4.0, f.y * 3.4), vec2(4.0, 3.4), 5.0, rd, h21(vec2(floor(g.x / 2.0), cell.y)), 0.0); float lid = h21(vec2(floor(g.x / 2.0) + 3.0, cell.y + (xf ? 0.0 : 50.0)));
    float lit = step(0.42, lid), cur = smoothstep(0.3, 0.34, abs(fract(g.x / 2.0) - 0.5)) * step(id2, 0.55); rm = mix(rm, vec3(0.8, 0.72, 0.6), cur * 0.8);
    c = mix(c, mix(vec3(0.06, 0.075, 0.09), vec3(0.2, 0.25, 0.3), id2), gl); M = mix(M, 0.85, gl); R = mix(R, 0.05, gl); H *= 1.0 - gl; tilt = (vec2(id, id2) - 0.5) * 0.02 * gl;
    G += rm * gl * lit * mix(vec3(1.0, 0.76, 0.46), vec3(0.82, 0.9, 1.0), step(0.88, lid)) * mix(0.07, 1.6, night);
  }
  G += c * vec3(1.0, 0.8, 0.6) * 0.085 * night; // a luz da cidade no bronze e na pedra
  // filete de luz embaixo da laje, a cada 4 andares
  G += vec3(1.0, 0.7, 0.36) * (1.0 - smoothstep(0.0, 0.02 + aa.y, abs(f.y - 0.955))) * step(mod(cell.y, 4.0), 0.5) * mix(0.0, 1.1, night);
}
// luz de dentro dos ambientes (sem luzes de verdade): de cima, quente, com poças no chão
vec3 intLight(vec3 W, vec3 n, float k) {
  vec2 g = fract(W.xz / 2.6) - 0.5; float pool = 1.0 - smoothstep(0.05, 0.75, length(g));
  float l = n.y > 0.5 ? 0.5 + 0.42 * pool : n.y < -0.5 ? 0.62 : abs(n.x) > 0.5 ? 0.66 : 0.54; return vec3(1.0, 0.84, 0.66) * l * k;
}
vec3 mapRd(vec3 W, vec2 t, vec3 n) { vec3 V = normalize(W - cameraPosition); return vec3(dot(V.xz, t), V.y, max(0.05, -dot(V, n))); }
`;

const LOOKS = {
  // liso: pintura com manchas leves; na cidade o pé da parede fica encardido e a chuva escorre de cima
  '': `{ vec2 t = normalize(vec2(-n.z, n.x) + vec2(1e-4, 0.0)); vec2 q = abs(n.y) > 0.5 ? W.xz : vec2(dot(W.xz, t), W.y); vec4 a = nz(q, 1.1), b = nz(q * vec2(1.0, 0.12), 2.3); c *= 0.8 + nn.r * 0.2 + nn.b * 0.08 + (a.b - 0.5) * 0.12; H = nn.g * 0.006 + a.b * 0.002; if (abs(n.y) < 0.5) { c *= 1.0 - 0.16 * smoothstep(0.5, 0.75, b.r); if (W.z > 325.0) c *= mix(vec3(0.66, 0.62, 0.56), vec3(1.0), smoothstep(0.5, 1.35, W.y + (a.r - 0.5) * 0.7)); } }`,
  // bloco cerâmico furado, sem reboco: massa clara saindo das juntas
  tijolinho: `{ vec2 t = normalize(vec2(-n.z, n.x) + vec2(1e-4, 0.0)); vec2 q = abs(n.y) > 0.5 ? W.xz : vec2(dot(W.xz, t), W.y); vec2 u = q / vec2(0.31, 0.2); u.x += mod(floor(u.y), 2.0) * 0.5; vec2 f = fract(u), ed = min(f, 1.0 - f) * vec2(0.31, 0.2); vec4 a = nz(q, 0.9), b = nz(q, 5.0); float id = h21(floor(u)), j = smoothstep(0.004, 0.02 + a.g * 0.012, min(ed.x, ed.y)), g = 0.5 + 0.5 * sin(f.y * 25.1);
    vec3 br = mix(vec3(0.44, 0.19, 0.1), vec3(0.62, 0.31, 0.17), id) * (0.72 + a.b * 0.3 + b.r * 0.3) * (0.92 + g * 0.08); vec3 ma = vec3(0.47, 0.44, 0.4) * (0.7 + a.r * 0.5); c = mix(ma, br * (c * 1.1 + 0.25), j); c = mix(c, ma, smoothstep(0.7, 0.78, b.g) * 0.75); c *= mix(0.62, 1.0, smoothstep(0.5, 1.3, W.y + b.r * 0.5)); H = mix(0.012, a.r * 0.004 + g * 0.002, j); R = 0.92; }`,
  // reboco velho: tinta queimada, trincas e tijolo aparecendo onde caiu
  rebocado: `{ vec2 t = normalize(vec2(-n.z, n.x) + vec2(1e-4, 0.0)); vec2 q = abs(n.y) > 0.5 ? W.xz : vec2(dot(W.xz, t), W.y); vec4 a = nz(q, 1.0), b = nz(q, 4.3), d = nz(q * vec2(1.0, 0.1), 1.9), e = nz(q, 11.0); float fall = smoothstep(0.6, 0.63, b.r * 0.55 + e.r * 0.5 + (a.r - 0.5) * 0.16 + 0.1 * (1.0 - smoothstep(0.5, 1.6, W.y)));
    vec2 u = q / vec2(0.31, 0.2); u.x += mod(floor(u.y), 2.0) * 0.5; vec2 ed = min(fract(u), 1.0 - fract(u)) * vec2(0.31, 0.2); float j = smoothstep(0.004, 0.018, min(ed.x, ed.y)); vec3 br = mix(vec3(0.4, 0.37, 0.33), mix(vec3(0.44, 0.2, 0.11), vec3(0.6, 0.3, 0.17), h21(floor(u))), j) * (0.7 + a.b * 0.4);
    float cr = 1.0 - smoothstep(0.0, 0.012, abs(b.g - 0.5)); vec3 p = c * (0.74 + e.r * 0.3 + a.b * 0.12) * (1.0 - cr * 0.35); p = mix(p, vec3(0.5, 0.48, 0.44) * (0.7 + a.r * 0.4), smoothstep(0.62, 0.7, e.g) * 0.6); p *= 1.0 - 0.34 * smoothstep(0.48, 0.75, d.r) * step(abs(n.y), 0.5); p *= mix(vec3(0.56, 0.52, 0.46), vec3(1.0), smoothstep(0.5, 1.6, W.y + (b.r - 0.5) * 0.9));
    c = mix(p, br, fall); H = (1.0 - fall) * 0.02 + a.g * 0.004; R = 0.92; }`,
  zinco: `{ vec2 t = normalize(vec2(-n.z, n.x) + vec2(1e-4, 0.0)); if (abs(n.y) > 0.98) t = vec2(1.0, 0.0); float u = dot(W.xz, t), v = dot(W.xz, vec2(-t.y, t.x)); vec4 a = nz(vec2(u, v), 1.7), b = nz(vec2(u, v * 0.35), 5.0); float s = sin(u * 48.0), sh = floor(u / 0.86), jn = 1.0 - smoothstep(0.0, 0.03, abs(fract(u / 0.86) - 0.02)), id = h21(vec2(sh, floor(v / 2.1 + h21(vec2(sh, 2.0)))));
    float ru = smoothstep(0.42, 0.72, b.r * 0.7 + a.r * 0.2 + id * 0.28); c = mix(c * (0.72 + id * 0.4 + a.b * 0.12), vec3(0.33, 0.15, 0.075) * (0.6 + a.r * 0.8), ru * 0.85); c *= (0.86 + 0.14 * s) * (1.0 - jn * 0.4); H = s * 0.012; M = 0.55 * (1.0 - ru); R = mix(0.42, 0.9, ru); }`,
  // paralelepípedo gasto, com terra e capim nas juntas
  paralelo: `{ vec4 a = nz(W.xz, 0.6), b = nz(W.xz, 7.0), d = nz(W.xz, 21.0); vec2 u = W.xz / vec2(0.24, 0.15) + (nz(W.xz, 2.6).rg - 0.5) * 0.7; u.x += mod(floor(u.y), 2.0) * 0.5 + h21(vec2(floor(u.y), 4.0)) * 0.25; vec2 f = abs(fract(u) - 0.5) * 2.0; float id = h21(floor(u)), dd = pow(pow(f.x, 5.0) + pow(f.y, 5.0), 0.2), w = fwidth(u.x) + fwidth(u.y), j = 1.0 - smoothstep(0.74 - w * 0.3, 0.92 + w * 0.3, dd);
    vec3 st = c * (0.6 + id * 0.5 + a.b * 0.16) * (0.72 + b.r * 0.42), so = mix(vec3(0.16, 0.13, 0.09), vec3(0.16, 0.19, 0.07), smoothstep(0.52, 0.62, d.g)) * (0.7 + a.r * 0.6); c = mix(so, st, j); c = mix(c, vec3(0.24, 0.19, 0.13) * (0.7 + a.r * 0.6), smoothstep(0.6, 0.72, d.r * 0.6 + b.g * 0.4) * 0.75); R = mix(1.0, 0.55 + id * 0.25, j); H = j * 0.03 * (1.0 - smoothstep(0.3, 1.2, w)); }`,
  // calçada portuguesa: ondas pretas e brancas de pedrinhas
  mosaico: `{ vec4 a = nz(W.xz, 0.4), b = nz(W.xz, 8.0); if (n.y > 0.5) { vec2 u = W.xz / 0.075 + (a.rg - 0.5) * 0.8; float w = fwidth(W.x) + fwidth(W.z), id = h21(floor(u)); vec2 f = abs(fract(u) - 0.5) * 2.0; float j = 1.0 - smoothstep(0.7, 1.0, max(f.x, f.y)) * (1.0 - smoothstep(0.02, 0.07, w)); vec2 q = floor(u) * 0.075; float wv = abs(fract((q.x + q.y + sin((q.x - q.y) * 1.9) * 0.42) / 1.9) - 0.5) * 2.0, k = smoothstep(0.5 - w * 0.6, 0.5 + w * 0.6, wv);
      c = mix(vec3(0.085, 0.085, 0.092), c * 0.92, k) * (0.72 + id * 0.36) * (0.78 + b.r * 0.34) * mix(0.55, 1.0, j); R = 0.5 + id * 0.2; H = j * 0.004; } else { c *= 0.8 + a.b * 0.16; R = 0.75; } }`,
  // terra batida: pedrinhas, marcas de pneu e tufos de capim
  terra: `{ vec4 a = nz(W.xz, 9.0), b = nz(W.xz, 1.4), d = nz(W.xz, 0.33); c *= (0.6 + a.r * 0.42 + b.r * 0.24) * (0.86 + d.b * 0.24); float pe = smoothstep(0.7, 0.8, d.g * 0.6 + b.g * 0.35); c = mix(c, vec3(0.4, 0.37, 0.32) * (0.7 + d.r * 0.5), pe * 0.8); float gr = smoothstep(0.58, 0.72, a.b * 0.65 + b.b * 0.35); c = mix(c, vec3(0.17, 0.2, 0.075) * (0.6 + d.r * 0.8), gr * 0.7); H = b.r * 0.02 + pe * 0.012 + gr * d.b * 0.02; R = 0.95; wetK = uWetness * 0.6; }`,
  degraus: `{ float f = fract(W.y / 0.18), w = fwidth(W.y / 0.18), k = smoothstep(0.42 - w, 0.42 + w, f); vec4 a = nz(W.xz, 1.2); c *= (0.66 + a.b * 0.22 + nn.r * 0.24) * (n.y > 0.2 && n.y < 0.98 ? mix(0.46, 1.08, k) : 1.0); c *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.08 + w, abs(f - 0.42))); R = 0.9; }`,
  // prédio de pedra/tijolo/reboco e torre de escritórios: src/look/facade-predio.js
  janelas: JANELAS,
  vidro: VIDRO,
  // vidro azul de prédio rico: espelhado por fora, transparente por dentro
  'vidro-azul': GLASS,
  // torre principal (tools/torre.mjs): andares de bronze e vidro
  torre: `if (abs(n.y) < 0.5) towerCell(W, n, c, c, G, R, M, H, tilt, uMapNight); else { c = vec3(0.2, 0.195, 0.19) * (0.7 + nn.r * 0.5); R = 0.9; }`,
  // pódio da torre: pilares de pedra clara a cada 4 m, janelões com moldura de bronze, friso e cornija
  podio: `{ if (abs(n.y) < 0.5) { bool xf = abs(n.x) > 0.5; float q = xf ? W.z - 1.0 : W.x - 2.0, v = W.y - 0.5; vec2 t = xf ? vec2(0.0, 1.0) : vec2(1.0, 0.0);
      float cx = q / 4.0, fx = fract(cx), up = step(6.2, v), y0 = up > 0.5 ? 6.7 : 0.7, y1 = up > 0.5 ? 10.9 : 5.6; vec2 aa = fwidth(vec2(q, v)) * 0.8 + 1e-4;
      vec2 u = vec2(q, v) / vec2(1.3, 0.62); u.x += mod(floor(u.y), 2.0) * 0.5; vec2 ed = min(fract(u), 1.0 - fract(u)) * vec2(1.3, 0.62); vec4 a = nz(vec2(q, v), 1.4), b = nz(vec2(q, v), 8.0); float j = smoothstep(0.004, 0.02, min(ed.x, ed.y));
      vec3 st = c * (0.76 + h21(floor(u)) * 0.12 + a.b * 0.12 + b.r * 0.2) * mix(0.62, 1.0, j); float x = (fx - 0.5) * 4.0;
      float hole = mapBox(vec2(x, v), vec2(-1.45, y0), vec2(1.45, y1), aa), gl = mapBox(vec2(x, v), vec2(-1.28, y0 + 0.16), vec2(1.28, y1 - 0.16), aa);
      float mu = max(1.0 - smoothstep(0.03, 0.03 + aa.x * 1.5, abs(abs(x) - 0.44)), 1.0 - smoothstep(0.04, 0.04 + aa.y * 1.5, min(abs(v - (y0 + y1) * 0.5 - 0.9), up > 0.5 ? abs(v - 8.8) : 9.0)));
      c = st; H = j * 0.012 + a.g * 0.004; R = 0.72; vec3 br = vec3(0.12, 0.085, 0.055);
      float fr = max(1.0 - smoothstep(0.0, 0.06, abs(v - 6.2)), 1.0 - smoothstep(0.0, 0.05, abs(v - 11.3))); c *= 1.0 - fr * 0.5; c *= mix(1.0, 1.16, step(11.35, v));
      c = mix(c, br, hole); M = mix(M, 0.7, hole); R = mix(R, 0.4, hole); float on = gl * (1.0 - mu);
      if (on > 0.01) { float id = h21(vec2(floor(cx) + (xf ? 3.0 : 40.0), up)); vec3 rm = mapRoom(vec2(fx * 4.0, v - y0), vec2(4.0, y1 - y0), 5.0, mapRd(W, t, n), id * 0.5, 0.0);
        c = mix(c, vec3(0.1, 0.12, 0.14), on); M = mix(M, 0.7, on); R = mix(R, 0.05, on); H *= 1.0 - on; G += rm * on * vec3(1.0, 0.72, 0.42) * mix(0.2, 1.7, uMapNight); }
      // luz subindo nos pilares à noite
      float pw = 1.0 - smoothstep(0.2, 0.62, abs(abs(x) - 2.0)); G += st * vec3(1.0, 0.7, 0.4) * pw * (exp(-max(0.0, v - 0.5) * 0.5) + 0.8 * exp(-max(0.0, v - 6.5) * 0.7) * up) * uMapNight * 0.9;
    } else { c = vec3(0.4, 0.38, 0.35) * (0.7 + nn.r * 0.5); R = 0.9; } }`,
  // vidro de verdade: de longe parece janela acesa; de perto some e mostra o interior montado (só fica a moldura)
  vitrine: `{ float dd = distance(cameraPosition, W), far = smoothstep(24.0, 30.0, dd); vec3 fw = fwidth(W); float q = abs(n.x) > 0.5 ? W.z - 1.0 : W.x, v = W.y - 0.5; bool hi = v > 12.0;
      float fx = abs(fract(q / 2.0 + 0.5) - 0.5) * 2.0, fr = 1.0 - smoothstep(0.03, 0.03 + max(fw.x, fw.z), fx); if (abs(n.y) > 0.5) fr = 1.0;
      if (max(far, fr) < 0.02 + h21(gl_FragCoord.xy) * 0.96) discard;
      if (hi && abs(n.y) < 0.5) towerCell(W, n, c, c, G, R, M, H, tilt, uMapNight);
      else { float bx = q / 4.0, id = h21(vec2(floor(bx), 2.0)); vec2 t = abs(n.x) > 0.5 ? vec2(0.0, 1.0) : vec2(1.0, 0.0); vec3 rm = mapRoom(vec2(fract(bx) * 4.0, v), vec2(4.0, 5.0), 6.0, mapRd(W, t, n), id * 0.5, 0.0); G += rm * vec3(1.0, 0.74, 0.44) * mix(0.35, 1.5, uMapNight) * (1.0 - fr); c = mix(vec3(0.12, 0.14, 0.16), vec3(0.06, 0.05, 0.04), fr); M = 0.6; R = mix(0.06, 0.4, fr); }
      if (dd < 26.0 && fr > 0.5) { c = vec3(0.07, 0.055, 0.045); G *= 0.0; M = 0.6; R = 0.4; } }`,
  int: `{ vec2 t = abs(n.x) > 0.5 ? vec2(0.0, 1.0) : vec2(1.0, 0.0); vec2 q = abs(n.y) > 0.5 ? W.xz : vec2(dot(W.xz, t), W.y); vec4 a = nz(q, 1.3), b = nz(q, 7.0); float near = 1.0 - smoothstep(10.0, 30.0, vViewPosition.z), k = 1.0; R = 0.8;
      if (uKind < 0.5) { c *= 0.9 + a.b * 0.08 + b.r * 0.1; H = b.g * 0.002; } // parede pintada
      else if (uKind < 1.5) { vec2 u = q / vec2(0.16, 1.5); u.y += h21(vec2(floor(u.x), 2.0)); float id = h21(floor(u)); vec4 g = nz(vec2(q.x, q.y * 0.1 + id * 9.0), 0.7); vec2 ed = min(fract(u), 1.0 - fract(u)) * vec2(0.16, 1.5); float j = smoothstep(0.0, 0.006, min(ed.x, ed.y));
        c *= (0.62 + id * 0.36 + g.b * 0.34) * mix(1.0, mix(0.45, 1.0, j), near); R = 0.34 + g.r * 0.2; H = j * 0.004 * near; } // tábuas
      else if (uKind < 2.5) { vec2 u = q / 1.2, f = fract(u), ed = min(f, 1.0 - f) * 1.2; float id = h21(floor(u)); vec4 g = nz(q + id * 5.0, 2.1); float ve = 1.0 - smoothstep(0.0, 0.05, abs(g.r - 0.5)); c *= 0.86 + id * 0.1 + g.b * 0.12; c = mix(c, c * vec3(0.62, 0.52, 0.42), ve * 0.5); c *= mix(1.0, smoothstep(0.0, 0.008, min(ed.x, ed.y)) * 0.5 + 0.5, near); R = 0.12; } // mármore
      else if (uKind < 3.5) { vec4 g = nz(q, 22.0); vec2 u = abs(fract(q / 0.9) - 0.5); float di = smoothstep(0.03, 0.05, abs(u.x + u.y - 0.36)); c *= (0.7 + g.r * 0.5) * mix(1.35, 1.0, di); R = 1.0; H = g.g * 0.004; } // carpete
      else if (uKind < 4.5) { c *= 0.95 + b.r * 0.06; k = 1.05; } // teto
      else if (uKind < 5.5) { vec4 g = nz(q * vec2(1.0, 0.25), 6.0); vec2 ed = abs(fract(q / vec2(2.4, 1.8)) - 0.5); float j = max(smoothstep(0.494, 0.498, ed.x), smoothstep(0.492, 0.497, ed.y)); c *= (0.66 + a.b * 0.2 + g.r * 0.4) * (1.0 - j * 0.5); k = 0.62; R = 0.9; } // concreto
      else if (uKind < 6.5) { vec2 u = q / vec2(0.24, 0.08); u.x += mod(floor(u.y), 2.0) * 0.5; vec2 ed = min(fract(u), 1.0 - fract(u)) * vec2(0.24, 0.08); float j = smoothstep(0.002, 0.012, min(ed.x, ed.y)); c *= (0.55 + h21(floor(u)) * 0.4 + b.r * 0.3) * mix(1.0, mix(0.5, 1.0, j), near); H = j * 0.008 * near; k = 0.8; } // tijolo
      else if (uKind < 7.5) { c *= 0.8 + a.r * 0.3; M = 0.6; R = 0.3; float s = smoothstep(0.48, 0.5, abs(fract(q.x / 0.6) - 0.5)); c *= 1.0 - s * 0.5; } // metal
      else if (uKind < 8.5) { vec2 ed = min(fract(q / 0.2), 1.0 - fract(q / 0.2)) * 0.2; float j = smoothstep(0.002, 0.008, min(ed.x, ed.y)); c *= mix(1.0, mix(0.6, 1.0, j), near) * (0.92 + h21(floor(q / 0.2)) * 0.1); R = 0.12; k = 0.95; } // azulejo
      else { float p = smoothstep(0.44, 0.47, abs(fract(q.x / 0.5) - 0.5)); vec4 g = nz(vec2(q.x, q.y * 0.15) + floor(q.x / 0.5) * 3.7, 0.8); c *= (0.6 + g.b * 0.6) * (1.0 - p * 0.55); H = -p * 0.01; R = 0.45; } // painel de madeira
      G += c * intLight(W, n, k * 0.92); c *= 0.42; }`,
  // asfalto molhado: grão, remendos, trincas e poças que espelham a cidade
  asfalto: `{ vec4 a = nz(W.xz, 0.7), b = nz(W.xz, 11.0), d = nz(W.xz, 3.1), e = nz(W.xz, 37.0);
    float pud = smoothstep(0.56, 0.69, e.r * 0.55 + b.r * 0.45 + (uWetness - 0.8) * 0.5), damp = uWetness * (0.45 + 0.55 * smoothstep(0.3, 0.6, b.g * 0.5 + e.g * 0.5));
    float crack = (1.0 - smoothstep(0.0, 0.016, abs(b.g - 0.5))) * step(0.52, e.r) * (1.0 - pud);
    c *= (0.72 + a.b * 0.35 + b.r * 0.28) * (1.0 - crack * 0.5); c *= mix(1.0, 0.62, damp); c = mix(c, c * 0.62, pud);
    R = mix(mix(0.92, 0.42, damp), 0.05, pud * min(1.0, uWetness * 1.3)); H = (a.b * 0.007 + a.g * 0.004) * (1.0 - pud) - crack * 0.006; wetK = n.y > 0.5 ? mix(0.85 * damp, 1.25, pud) * uWetness : 0.0; wetD = vec2(a.r - 0.5, a.g - 0.5) * mix(0.05, 0.006, pud) + (b.rg - 0.5) * 0.01; }`,
  faixa: `{ if (W.z > 325.0) { vec2 k = abs(fract((W.xz - vec2(-143.0, 336.0)) / 46.0 + 0.5) - 0.5) * 46.0; bool av = abs(W.x + 5.0) < 13.0; if (k.y < (abs(W.x + 5.0) < 9.0 ? 8.8 : 5.4) && k.x < (av ? 12.8 : 5.4)) discard; } vec4 a = nz(W.xz, 1.1), b = nz(W.xz, 11.0), e = nz(W.xz, 37.0); float d = step(0.5, fract((W.x + W.z) / 5.0)); if (d > 0.5) discard;
    float w = smoothstep(0.86, 0.6, a.g * 0.6 + a.b * 0.4); if (w < 0.35) discard; c *= 0.8 + 0.2 * w; c *= 0.72 + a.b * 0.25; R = 0.45; wetK = 0.25 * uWetness; wetD = (a.rg - 0.5) * 0.04; }`,
  zebra: `{ vec4 a = nz(W.xz, 1.1); if (fract(W.x / 1.05) > 0.52) discard; float w = smoothstep(0.88, 0.62, a.g * 0.6 + a.b * 0.4); if (w < 0.35) discard; c *= 0.8 + 0.2 * w; c *= 0.72 + a.b * 0.25; R = 0.45; wetK = 0.3 * uWetness; wetD = (a.rg - 0.5) * 0.04; }`,
  zebra2: `{ vec4 a = nz(W.xz, 1.1); if (fract(W.z / 1.05) > 0.52) discard; float w = smoothstep(0.88, 0.62, a.g * 0.6 + a.b * 0.4); if (w < 0.35) discard; c *= 0.8 + 0.2 * w; c *= 0.72 + a.b * 0.25; R = 0.45; wetK = 0.3 * uWetness; wetD = (a.rg - 0.5) * 0.04; }`,
  pintura: `{ if (W.z > 325.0) { vec2 k = abs(fract((W.xz - vec2(-143.0, 336.0)) / 46.0 + 0.5) - 0.5) * 46.0; bool av = abs(W.x + 5.0) < 13.0; if (k.y < (abs(W.x + 5.0) < 9.0 ? 8.8 : 5.4) && k.x < (av ? 12.8 : 5.4)) discard; } vec4 a = nz(W.xz, 1.1); float w = smoothstep(0.86, 0.6, a.g * 0.6 + a.b * 0.4); if (w < 0.35) discard; c *= 0.8 + 0.2 * w; c *= 0.72 + a.b * 0.25; R = 0.45; wetK = 0.25 * uWetness; wetD = (a.rg - 0.5) * 0.04; }`,
  // calçada de granito: placas grandes, úmida, meio-fio claro
  calcada: `{ vec4 a = nz(W.xz, 0.5), b = nz(W.xz, 9.0); if (n.y > 0.5) { vec2 u = W.xz / vec2(1.2, 0.6); u.x += mod(floor(u.y), 2.0) * 0.5; vec2 f = fract(u); vec2 ed = min(f, 1.0 - f) * vec2(1.2, 0.6); float w = fwidth(W.x) + fwidth(W.z);
      float j = smoothstep(0.004, 0.012 + w * 0.7, min(ed.x, ed.y)), id = h21(floor(u)); c *= (0.72 + id * 0.24 + a.b * 0.16) * (0.72 + b.r * 0.42); c *= mix(0.45, 1.0, j);
      float damp = uWetness * smoothstep(0.38, 0.66, b.g * 0.4 + b.r * 0.6); c *= 1.0 - damp * 0.34; R = mix(0.72, 0.16 + id * 0.1, damp); H = j * 0.008; wetK = damp * 0.7 * j; wetD = (a.rg - 0.5) * 0.02 + vec2(id - 0.5, 0.0) * 0.012; }
    else { c *= 0.8 + a.b * 0.16; R = 0.7; } }`,
  grama: `{ vec4 a = nz(W.xz, 0.8), b = nz(W.xz, 7.0); c *= vec3(0.62, 0.72, 0.5) * (0.5 + a.b * 0.5 + b.r * 0.55); H = a.b * 0.03 + a.g * 0.02; R = 0.95; }`,
  telhado: `{ vec2 u = vec2(dot(W.xz, normalize(vec2(-n.z, n.x) + 1e-4)) / 0.3, W.y / 0.24); float row = floor(u.y); u.x += mod(row, 2.0) * 0.5; float id = h21(floor(u)); c *= (0.6 + id * 0.45) * (0.7 + nn.r * 0.5) * mix(0.5, 1.0, smoothstep(0.0, 0.2, fract(u.y))); H = (1.0 - fract(u.y)) * 0.05; }`,
  agua: `{ vec4 a = nz(W.xz + uMapT * vec2(0.21, 0.13), 2.3), b = nz(W.xz - uMapT * vec2(0.11, 0.19), 1.4); c *= 0.42; R = 0.05; M = 0.1; H = (a.r + b.r) * 0.03; }`,
  pedra: `{ vec2 t = normalize(vec2(-n.z, n.x) + vec2(1e-4, 0.0)); vec2 q = abs(n.y) > 0.5 ? W.xz : vec2(dot(W.xz, t), W.y); vec2 u = q / vec2(1.3, 0.65); u.x += mod(floor(u.y), 2.0) * 0.5; vec2 f = fract(u), ed = min(f, 1.0 - f) * vec2(1.3, 0.65); vec4 a = nz(q, 1.3), b = nz(q, 7.0);
    float j = smoothstep(0.003, 0.02, min(ed.x, ed.y)); c *= (0.72 + h21(floor(u)) * 0.22 + a.b * 0.14) * (0.72 + b.r * 0.42) * mix(0.5, 1.0, j); H = j * 0.014 + a.g * 0.006; R = 0.7; }`,
  concreto: `{ vec2 t = normalize(vec2(-n.z, n.x) + vec2(1e-4, 0.0)); vec2 q = abs(n.y) > 0.5 ? W.xz : vec2(dot(W.xz, t), W.y); vec4 a = nz(q, 1.6), b = nz(q * vec2(1.0, 0.25), 6.0); c *= (0.8 + a.b * 0.12) * (0.62 + b.r * 0.55); H = a.g * 0.008; }`,
  madeira: `{ vec2 t = normalize(vec2(-n.z, n.x) + vec2(1e-4, 0.0)); vec2 q = abs(n.y) > 0.5 ? W.xz : vec2(W.y, dot(W.xz, t)); float pl = floor(q.x / 0.2), id = h21(vec2(pl, 3.0)); vec4 g = nz(vec2(q.x, q.y * 0.12 + id * 7.0), 0.8); float gp = smoothstep(0.86, 1.0, abs(fract(q.x / 0.2) - 0.5) * 2.0);
    c *= (0.6 + id * 0.3 + g.b * 0.4 + nn.r * 0.14) * (1.0 - gp * 0.6); H = -gp * 0.02 + g.b * 0.006; }`,
  // chama: língua de fogo subindo (esfera ou cone; as pontas somem)
  fogo: `{ float t = uMapT; vec4 a = nz(vec2(W.x + W.z, W.y - t * 1.3), 1.1), b = nz(vec2(W.x - W.z, W.y - t * 2.1), 0.5); float f = a.r * 0.6 + b.g * 0.5, k = 1.0 - abs(n.y) * 0.4; f += max(dot(n, normalize(cameraPosition - W)), 0.0) * 0.45 - max(n.y, 0.0) * 0.42; if (f < 0.62) discard;
    float h = smoothstep(0.62, 1.05, f); c = vec3(0.02); R = 1.0; G += mix(vec3(1.0, 0.13, 0.01), vec3(1.0, 0.72, 0.24), h) * (0.9 + 1.9 * h) * k; }`,
  // pichação: letras gordas de spray com contorno escuro; o resto deixa ver a parede
  grafite: `{ if (abs(n.y) > 0.5) discard; vec2 t = normalize(vec2(-n.z, n.x) + vec2(1e-4, 0.0)); float u = dot(W.xz, t); vec4 a = nz(vec2(u, W.y), 1.6); vec2 q = vec2(u * 1.25 + W.y * 0.3, W.y * 0.98 + 0.1) + (a.rg - 0.5) * 0.22; float id = floor(q.x); vec2 o = fract(q) - 0.5;
    float g = abs(length(o) - 0.27 - 0.09 * sin(atan(o.y, o.x) * (2.0 + mod(id, 3.0)) + id * 1.7)), e = 1.0 - smoothstep(0.15, 0.18, g), k = 1.0 - smoothstep(0.09, 0.115, g); if (e < 0.5) discard; c = mix(vec3(0.03), mix(c, vec3(0.95, 0.75, 0.3), smoothstep(0.3, 0.75, fract(q.y))), k) * (0.75 + a.b * 0.4); R = 0.8; }`,
  tecido: `{ vec4 a = nz(W.xz, 0.6), b = nz(W.xz + W.y, 7.0); float s = step(0.5, fract((abs(n.x) > 0.7 ? W.z : W.x + W.z) / 0.7)); c = mix(c, vec3(0.86, 0.83, 0.76), s * 0.7) * (0.75 + a.g * 0.25 + b.r * 0.15); R = 0.95; }`,
  metal: `M = 0.75; R = 0.34 + nn.g * 0.2; c *= 0.8 + nn.r * 0.25;`,
  folhas: `{ vec4 a = nz(W.xz + W.y * 0.7, 0.45), b = nz(W.xy, 0.5), d = nz(W.zy, 0.5); float k = abs(n.x) > abs(n.z) ? d.b * 0.6 + d.g * 0.4 : b.b * 0.6 + b.g * 0.4; if (n.y > 0.6) k = a.b * 0.6 + a.g * 0.4; c *= 0.3 + smoothstep(0.25, 0.8, k) * 1.15; H = k * 0.09; R = 0.8; }`,
};
export const LOOK_IDS = Object.keys(LOOKS);
// acabamentos de dentro dos ambientes (um shader só; uKind escolhe)
export const INT_LOOKS = ['int-parede', 'int-tabua', 'int-marmore', 'int-carpete', 'int-teto', 'int-concreto', 'int-tijolo', 'int-metal', 'int-azulejo', 'int-painel'];

// dentro da cratera: concreto quebrado; aCut 2: interior do prédio (reboco, piso de tábuas, teto)
const CUT = `{ vec4 a = nz(W.xz + W.y, 0.9), b = nz(W.xy + W.z, 2.3); c = mix(c, vec3(0.44, 0.42, 0.39), 0.7) * (0.55 + a.b * 0.35 + b.r * 0.4); H = a.g * 0.05 + b.g * 0.04; R = 0.95; }`;
const CUT_GLASS = `{ c = vec3(0.1, 0.3, 0.4) * (0.6 + nn.b * 0.8); R = 0.12; M = 0.3; H = nn.g * 0.02; }`; // vidro partido: a borda verde-azulada
const ROOM = `{ vec3 k; if (n.y > 0.5) { float id = h21(vec2(floor(W.x / 0.18), 1.0)); k = vec3(0.4, 0.27, 0.17) * (0.7 + id * 0.4 + nn.b * 0.2); R = 0.6; } else if (n.y < -0.5) k = vec3(0.8, 0.79, 0.76); else k = mix(c, vec3(0.78, 0.73, 0.64), 0.75) * (0.86 + nn.r * 0.2); c = k * 0.85; }`;

// nomes das lojas: um quadro só com 32 letreiros (4 × 8)
const SHOPS = ['CAFÉ ÁUREA', 'LIVRARIA', 'PADARIA', 'ALFAIATE', 'RELOJOARIA', 'FLORES', 'BARBEARIA', 'MÚSICA', 'FARMÁCIA', 'BISTRÔ', 'SAPATARIA', 'JOALHERIA', 'ANTIGUIDADES', 'CHAPELARIA', 'GALERIA', 'CHÁS & ERVAS', 'CONFEITARIA', 'PERFUMES', 'BRINQUEDOS', 'MERCEARIA', 'FOTOGRAFIA', 'ÓPTICA', 'TAVERNA', 'BANCO ÁUREO', 'CORREIO', 'ARMARIA', 'ELIXIRES', 'RESTAURANTE', 'DISCOS', 'PAPELARIA', 'BICICLETAS', 'CINEMA'];
let SIGNS = null;
function signAtlas() {
  if (SIGNS) return SIGNS;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 512); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  SHOPS.forEach((t, i) => { let s = 40; do { g.font = (i % 3 === 1 ? 'italic 600 ' : '600 ') + s + 'px ' + (i % 3 === 2 ? '"Segoe UI", Arial, sans-serif' : 'Georgia, serif'); s -= 2; } while (g.measureText(t).width > 236); g.fillText(t, (i % 4) * 256 + 128, Math.floor(i / 4) * 64 + 34); });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return (SIGNS = { value: t });
}
// Lotes do mapa: peças do mesmo acabamento e cores diferentes vão no MESMO desenho. O material fica branco e a cor vai em cada
// canto (aTone = 1 - cor; malha sem o atributo vale zero = a cor do próprio material, mesmo shader).
const _tc = new THREE.Color();
export const toneOf = (color) => { _tc.set(color); return [1 - _tc.r, 1 - _tc.g, 1 - _tc.b]; };
export const batchMaterial = (o) => (isGlass(o.look) ? null : lookMaterial('#ffffff', o.grid, o.look));
const cache = new Map();
const TIME = { value: 0 };
export const setLookTime = (t) => { TIME.value = t; };
export function lookMaterial(color, grid, look = '') {
  const glass = isGlass(look); if (glass) { look = 'vidro-azul'; grid = false; }
  const key = `${String(color).toLowerCase()}|${grid ? 1 : 0}|${look}`;
  let m = cache.get(key);
  if (m) return m;
  if (typeof HTMLCanvasElement !== 'undefined') noiseTex();
  const kind = INT_LOOKS.indexOf(look); if (kind >= 0) look = 'int'; const fit = FIT_LOOKS.includes(look);
  const paint = ['faixa', 'pintura', 'zebra', 'zebra2'], flat = paint.includes(look), wet = flat || look === 'asfalto' || look === 'calcada';
  m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, polygonOffset: flat, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.userData.shared = true;
  cache.set(key, m);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uMapNight: NIGHT, uMapT: TIME, tNoise: NOISE_U, ...WET }); if (look === 'janelas') sh.uniforms.tSigns = signAtlas(); if (kind >= 0) sh.uniforms.uKind = { value: kind };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMapW;\nvarying vec3 vMapN;\nattribute float aCut, aOff; attribute vec3 aTone;\nvarying float vCut, vOff; varying vec3 vTone;' + (fit ? PREDIO_VS : ''))
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMapW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvMapN = mat3(modelMatrix) * objectNormal;\nvCut = aCut; vOff = aOff; vTone = aTone;' + (fit ? PREDIO_VM : ''));
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
${look === 'janelas' ? 'uniform sampler2D tSigns;' : ''}${kind >= 0 ? 'uniform float uKind;' : ''}
varying vec3 vMapW; varying vec3 vMapN; varying float vCut, vOff; varying vec3 vTone; uniform float uMapNight, uMapT, uWetOn, uWetness; uniform mat4 uWetMat; ${wet ? 'uniform sampler2D tWet;' : ''}
vec3 G = vec3(0.0), Gx = vec3(0.0), nOv = vec3(0.0); float R = 0.85, M = 0.0, H = 0.0, wetK = 0.0; vec2 wetD = vec2(0.0), tilt = vec2(0.0);${NOISE_PARS}${fit ? PREDIO_FS : ''}${FUNCS}`)
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>
${fit ? PREDIO_FN : ''}${glass ? GLASS_FN : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ diffuseColor.rgb *= 1.0 - vTone; vec3 W = vMapW, n = normalize(vMapN), c = diffuseColor.rgb; vec4 nn = nz(abs(n.y) > 0.5 ? W.xz : abs(n.x) > abs(n.z) ? W.zy : W.xy, 3.0);
  if (vCut < 0.5) { ${LOOKS[look] ?? LOOKS['']} ${grid ? 'c *= 1.0 - min(mapLine(W, 1.0, 1.2) * 0.22 + mapLine(W, 5.0, 1.6) * 0.3, 0.45);' : ''} }
  else if (vCut < 1.5) ${glass ? CUT_GLASS : CUT} else ${glass ? 'if (abs(n.y) < 0.5) discard; else ' : ''}${ROOM}
  G *= 1.0 - clamp(vOff, 0.0, 1.0); // prédio danificado: sem luz
  ${kind >= 0 || wet || flat || glass ? '' : 'if (W.z > 325.0) G += c * vec3(1.0, 0.76, 0.5) * uMapNight * (0.035 + 0.16 * exp(-max(0.0, W.y - 0.5) * 0.13)); // à noite a rua acesa clareia as fachadas da cidade'}
  ${wet && !flat ? `if (W.z > 325.0) G += c * vec3(1.0, 0.78, 0.54) * uMapNight * ${look === 'asfalto' ? '(W.y > 0.68 ? 1.7 : 0.42)' : '0.16'}; // o chão também recebe a claridade da rua (beco sem poste não fica preto)` : ''}
  diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = R;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = M;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(bumpN(normal, -vViewPosition, H, 1.0 - smoothstep(16.0, 48.0, vViewPosition.z)) + vec3(tilt, 0.0));\nif (dot(nOv, nOv) > 0.2) normal = normalize((viewMatrix * vec4(normalize(nOv), 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += G + Gx;')
      .replace('#include <opaque_fragment>', `${wet ? `if (uWetOn > 0.5 && wetK > 0.01) {
  vec4 q = uWetMat * vec4(vMapW, 1.0); vec2 uv = q.xy / q.w + wetD * vec2(1.0, 2.2); float cs = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
  float fr = 0.09 + 0.91 * pow(1.0 - cs, 3.0); vec3 rf = min(ok3(texture2D(tWet, uv, R * 5.5).rgb), vec3(6.0)) * 0.88; rf.b = min(rf.b, max(rf.r, rf.g) * 1.06);
  outgoingLight = mix(outgoingLight, min(rf, vec3(6.0)), clamp(fr * wetK, 0.0, 0.92)); }` : ''}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'map18|' + (grid ? 1 : 0) + '|' + look;
  keepShader(m);
  if (glass) m.userData.inner = innerGlass(color);
  return m;
}
// vidro azul visto de dentro: a mesma malha desenhada pelo avesso, quase transparente (não escreve profundidade: poderes e
// fumaça do outro lado continuam aparecendo)
function innerGlass(color) {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.BackSide }); m.userData.shared = true;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uMapNight: NIGHT, uMapT: TIME, tNoise: NOISE_U });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMapW, vMapN; attribute float aCut; varying float vCut;' + PREDIO_VS).replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMapW = (modelMatrix * vec4(transformed, 1.0)).xyz; vMapN = mat3(modelMatrix) * normal; vCut = aCut;' + PREDIO_VM);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMapW, vMapN; varying float vCut; uniform float uMapNight, uMapT;' + NOISE_PARS + PREDIO_FS + GLASS_FN).replace('#include <color_fragment>', '#include <color_fragment>\n' + GLASS_IN);
  };
  m.customProgramCacheKey = () => 'vidro-dentro1';
  return keepShader(m);
}
