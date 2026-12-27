// ---------------------------------------------------------------------------
// Shaders dos prédios da cidade (pedaços usados por facade.js). As medidas de cada face vêm prontas de
// facade-grid.js (atributos aFu/aFa/aFb/aFc): janelas centradas, quinas cheias, vãos do térreo com pilares grossos.
// As janelas são FUNDAS de verdade: o olhar entra no vão e encontra a ombreira, o peitoril, a verga ou o vidro lá
// atrás; o sol faz sombra dentro do vão.
//   PREDIO_VS / PREDIO_FS   declarações      PREDIO_FN  funções (depois das luzes)
//   JANELAS · VIDRO · GLASS (vidro azul por fora) · GLASS_IN (vidro azul visto de dentro)
// ---------------------------------------------------------------------------
export const PREDIO_VS = 'attribute vec2 aFu; attribute vec4 aFa, aFb, aFc; varying vec2 vFu; flat varying vec4 vFa, vFb, vFc;';
export const PREDIO_VM = 'vFu = aFu; vFa = aFa; vFb = aFb; vFc = aFc;';
export const PREDIO_FS = 'varying vec2 vFu; flat varying vec4 vFa, vFb, vFc;';

export const PREDIO_FN = /* glsl */ `
// quanto do sol chega num ponto dentro do vão (q: posição no vão, dz: fundura)
float vaoSol(vec2 q, vec2 hs, float dz, vec3 n, vec2 t) {
#if NUM_DIR_LIGHTS > 0
  vec3 l = inverseTransformDirection(directionalLights[0].direction, viewMatrix); float k = dot(l, n); if (k < 0.03) return 1.0;
  vec2 o = q + vec2(dot(l.xz, t), l.y) / k * dz; return mapBox(o, -hs, hs, vec2(0.02 + dz * 0.08));
#else
  return 1.0;
#endif
}
// olhar entrando num vão de fundura D: devolve onde bateu (q), a fundura e o lado (0 = fundo)
vec3 vaoRaio(vec2 p, vec2 hs, float D, vec3 rd, out vec2 q, out float dz) {
  vec2 tt = (hs * sign(rd.xy) - p) / (sign(rd.xy) * max(abs(rd.xy), 1e-4)); float tm = min(tt.x, tt.y), tf = D / rd.z;
  if (tm < tf) { q = p + rd.xy * tm; dz = rd.z * tm; return tt.x < tt.y ? vec3(-sign(rd.x), 0.0, 1.0) : vec3(0.0, -sign(rd.y), 1.0); }
  q = p + rd.xy * tf; dz = D; return vec3(0.0);
}
float vaoArco(vec2 p, vec2 hs) { return length(vec2(p.x, max(0.0, p.y - hs.y + hs.x))) - hs.x; }
// pinta a lateral do vão (ombreira, peitoril, verga)
void vaoLado(vec3 sd, vec2 q, float dz, float D, vec2 hs, vec3 cor, vec3 n, vec2 t, float k, inout vec3 c) {
  float s = vaoSol(q, hs, dz, n, t); vec3 r = cor * mix(1.0, 0.62, dz / D) * (sd.y > 0.5 ? 1.2 : sd.y < -0.5 ? 0.5 : 0.92) * mix(0.55, 1.0, s);
  c = mix(c, r, k); R = mix(R, 0.85, k); M *= 1.0 - k; H *= 1.0 - k; nOv = (vec3(t.x, 0.0, t.y) * sd.x + vec3(0.0, 1.0, 0.0) * sd.y) * k;
}
// uma janela inteira. p: ponto a partir do centro do vão · est: 0 simples 2 três folhas 3 arco 5 porta-balcão · suja: beco
void janela(vec2 p, vec2 hs, float D, float est, float suja, vec3 trim, vec3 wall, vec3 fc, vec2 sala, vec2 ps, vec3 rd, vec3 n, vec2 t, vec2 aa, float id, float moldura, inout vec3 c) {
  float id2 = fract(id * 17.3 + 0.13), arco = step(2.5, est) * step(est, 3.5), b = 0.13 * moldura;
  float fora = arco > 0.5 ? (1.0 - smoothstep(-aa.x, aa.x, vaoArco(p, hs) - b)) * step(-hs.y, p.y) : mapBox(p, -hs - vec2(b, 0.0), hs + vec2(b, b * 1.5), aa);
  float gr = 0.86 + 0.22 * nz(p + id * 9.0, 0.9).r; if (moldura > 0.0) { c = mix(c, trim * gr, fora); H = mix(H, 0.014, fora); }
  // peitoril saliente e a sombra dele; escorrido de chuva embaixo
  float larg = hs.x + 0.16, porta = step(4.5, est), pe = mapBox(p, vec2(-larg, -hs.y - 0.13), vec2(larg, -hs.y), aa) * (1.0 - porta), sp = mapBox(p, vec2(-larg + 0.03, -hs.y - 0.36), vec2(larg + 0.05, -hs.y - 0.13), vec2(0.04, 0.09)) * (1.0 - porta);
  c *= 1.0 - sp * 0.5; float esc = (1.0 - smoothstep(0.0, 0.14, abs(abs(p.x) - hs.x - 0.06))) * smoothstep(-hs.y - 1.3, -hs.y - 0.1, p.y) * step(p.y, -hs.y); c *= 1.0 - esc * (0.16 + suja * 0.2) * nz(vec2(p.x * 3.0, p.y * 0.3) + id, 1.0).g * 1.6;
  c = mix(c, trim * mix(0.85, 1.35, smoothstep(-hs.y - 0.13, -hs.y - 0.02, p.y)) * gr, pe); H = mix(H, 0.024, pe);
  float vao = arco > 0.5 ? (1.0 - smoothstep(-aa.x, aa.x, vaoArco(p, hs))) * smoothstep(-hs.y - aa.y, -hs.y + aa.y, p.y) : mapBox(p, -hs, hs, aa); if (vao < 0.01) return;
  vec2 q; float dz; vec3 sd = vaoRaio(p, hs, D, rd, q, dz); vec3 lado = mix(wall, trim, 0.45);
  if (arco > 0.5 && sd.z < 0.5 && vaoArco(q, hs) > 0.0) { sd = vec3(-normalize(vec2(q.x, max(0.0, q.y - hs.y + hs.x))), 1.0); dz = D * 0.6; }
  if (sd.z > 0.5) { vaoLado(sd, q, dz, D, hs, lado, n, t, vao, c); return; }
  float s = vaoSol(q, hs, dz, n, t); vec2 w = (q + hs) / (2.0 * hs), a2 = aa * 1.3;
  float quadro = arco > 0.5 ? smoothstep(-0.065 - a2.x, -0.065 + a2.x, vaoArco(q, hs)) : 0.0; quadro = max(quadro, 1.0 - mapBox(q, -hs + 0.065, hs - 0.065, a2));
  float mv = est > 1.5 && est < 2.5 ? abs(abs(q.x) - hs.x * 0.36) : abs(q.x), alt = est > 4.5 ? hs.y * 0.62 : arco > 0.5 ? hs.y - hs.x : hs.y * 0.3;
  float cx = max(1.0 - smoothstep(0.026, 0.026 + a2.x, mv), 1.0 - smoothstep(0.024, 0.024 + a2.y, abs(q.y - alt))); if (est > 4.5) cx = max(cx, 1.0 - smoothstep(-hs.y + 0.3, -hs.y + 0.32, q.y));
  float on = (1.0 - quadro) * (1.0 - cx);
  vec3 r = fc * (0.85 + 0.25 * w.y) * mix(0.5, 1.0, s); float rR = 0.5, rM = 0.1;
  if (on > 0.01) {
    float cort = smoothstep(0.3 + id * 0.12, 0.33 + id * 0.12, abs(w.x - 0.5)) * step(id2, 0.42), pers = step(0.42, id2) * step(id2, 0.66) * step(1.0 - (0.25 + 0.6 * fract(id2 * 37.0)), w.y), tec = max(cort, pers); float faixa = 0.75 + 0.25 * step(0.35, fract(q.y / 0.055));
    vec3 pano = mix(vec3(0.62, 0.56, 0.46), vec3(0.5, 0.52, 0.55), step(0.5, fract(id2 * 13.0))) * (pers > 0.5 ? faixa : 0.8 + 0.2 * sin(q.x * 70.0));
    float ac = step(0.52, id) * (1.0 - suja * 0.45 * step(0.75, id)); vec3 luz = mix(vec3(1.0, 0.72, 0.4), vec3(0.72, 0.85, 1.0), step(0.86, fract(id2 * 7.0)));
    vec3 rm = mapRoom(ps + q - p, sala, 3.6, rd, id, 0.0); rm = mix(rm, pano * 0.9, tec);
    vec3 vd = mix(vec3(0.035, 0.05, 0.07), vec3(0.17, 0.225, 0.29), id2) * mix(0.75, 1.0, s); float pd = nz(q * 1.7 + id * 5.0, 1.0).r * suja;
    r = mix(r, mix(mix(vd, pano * 0.34, tec), vec3(0.2, 0.19, 0.16), pd * 0.6), on); rM = mix(rM, 0.72 - tec * 0.3 - pd * 0.4, on); rR = mix(rR, 0.07 + pd * 0.5, on);
    G += rm * on * vao * luz * (ac * mix(0.05, 1.5, uMapNight) + 0.05 * (1.0 - uMapNight)); tilt = (vec2(id, id2) - 0.5) * 0.02 * on * vao;
  }
  c = mix(c, r, vao); M = mix(M, rM, vao); R = mix(R, rR, vao); H *= 1.0 - vao;
}
vec3 corLoja(float k) { k = fract(k) * 6.0; return k < 1.0 ? vec3(0.018, 0.045, 0.035) : k < 2.0 ? vec3(0.1, 0.018, 0.02) : k < 3.0 ? vec3(0.016, 0.03, 0.065) : k < 4.0 ? vec3(0.02, 0.02, 0.023) : k < 5.0 ? vec3(0.12, 0.062, 0.03) : vec3(0.2, 0.18, 0.145); }
// luminária de parede (sem luz de verdade): só o bico aceso; a mancha quente na parede é somada no fim (brilhoLuz)
vec3 brilhoLuz(vec2 p, vec3 cor) { vec2 q = p + vec2(0.0, 0.4); return cor * (exp(-dot(q, q) * 0.85) * 2.0 + exp(-dot(q, q) * 0.2) * 0.4); }
void arandela(vec2 p, vec3 cor, vec3 base, vec2 aa, inout vec3 c) {
  float b = mapBox(p, vec2(-0.09, -0.1), vec2(0.09, 0.1), aa), a = mapBox(p, vec2(-0.12, -0.13), vec2(0.12, 0.16), aa); c = mix(c, vec3(0.025), a); b *= step(0.022, abs(p.x)); c = mix(c, vec3(0.5, 0.46, 0.38), b); G += cor * b * mix(0.12, 5.0, uMapNight);
}
`;

export const JANELAS = /* glsl */ `{
  if (abs(n.y) < 0.5) {
    vec2 t = normalize(vec2(n.z, -n.x)); float L = vFa.x, HH = vFa.y, cols = vFa.z, u = vFu.x, y = vFu.y, code = floor(vFb.x), bs = fract(vFb.x), FH = max(vFb.y, 1.0), GF = vFb.z, bo = vFc.w;
    float kind = mod(code, 8.0), pat = mod(floor(code / 8.0), 8.0), bays = mod(floor(code / 64.0), 16.0), wm = mod(floor(code / 1024.0), 8.0), lado = floor(code / 8192.0), beco = step(0.5, kind) * step(kind, 1.5);
    vec2 aa = fwidth(vec2(u, y)) * 0.75 + 1e-4; float near = 1.0 - smoothstep(14.0, 45.0, vViewPosition.z), night = uMapNight; vec3 rd = mapRd(W, t, n);
    // ---- parede: pedra em blocos, tijolo aparente ou reboco
    vec4 g = nz(vec2(u + bs * 31.0, y), 1.6), g2 = nz(vec2(u, y), 9.0), es = nz(vec2(u * 1.7 + bs * 9.0, y * 0.1), 2.3); vec3 wall = c;
    if (wm < 1.5) {
      float brick = step(0.5, wm); if (brick > 0.5) wall = mix(wall, vec3(0.25, 0.1, 0.062) * (0.65 + bs * 0.9), 0.62);
      vec2 s = mix(vec2(1.15, 0.64), vec2(0.25, 0.085), brick), bu = vec2(u, y) / s; bu.x += mod(floor(bu.y), 2.0) * 0.5; vec2 bf = min(fract(bu), 1.0 - fract(bu)) * s; float jn = smoothstep(0.0, mix(0.018, 0.011, brick), min(bf.x, bf.y));
      wall *= (0.8 + g.b * 0.14 + g2.r * 0.3) * mix(1.0, 0.8 + 0.34 * h21(floor(bu)), near * mix(0.55, 1.0, brick)) * mix(1.0, mix(0.58, 1.0, jn), near); H = jn * 0.012 * near + g.g * 0.006;
    } else { wall *= (0.84 + g2.r * 0.26) * (0.93 + g.b * 0.1); H = g.g * 0.004; float qb = smoothstep(0.62, 0.7, nz(vec2(u, y) + bs * 50.0, 5.3).g + beco * 0.05) * near; wall = mix(wall, vec3(0.2, 0.09, 0.06) * (0.6 + g.b * 0.8), qb * 0.55 * step(kind, 1.5)); }
    wall *= 1.0 - smoothstep(0.45, 0.95, es.r) * (0.2 + beco * 0.18); R = 0.84;
    vec3 trim = mix(c * 1.3, vec3(dot(c, vec3(0.333))) * 1.5 + 0.05, 0.6) * (0.9 + g.b * 0.12), fc = mix(vec3(0.022, 0.024, 0.028), bs < 0.62 ? vec3(0.02, 0.022, 0.026) : bs < 0.8 ? vec3(0.42, 0.4, 0.36) : vec3(0.1, 0.05, 0.028), 0.9);
    c = wall;
    // cantoneira de pedra nas quinas
    float qn = step(0.5, wm) * step(kind, 0.5) * step(bs, 0.7), qy = floor(y / 0.42), qw = mod(qy, 2.0) > 0.5 ? 0.34 : 0.22, bd = min(u, L - u);
    if (qn > 0.5 && y > GF) { float k = 1.0 - smoothstep(qw - aa.x, qw + aa.x, bd), j = smoothstep(0.0, 0.02, abs(fract(y / 0.42) - 0.5) * 0.42 - 0.19); c = mix(c, trim * (0.85 + 0.2 * h21(vec2(qy, u > 1.0 ? 1.0 : 2.0))) * (1.0 - j * 0.4), k); }
    float topo = HH - 0.5;
    if (y > GF && y < topo && cols > 0.5) {
      // ---- andares
      float cw = (L - 2.0 * bo) / cols, fl = floor((y - GF) / FH), cx = clamp(floor((u - bo) / cw), 0.0, cols - 1.0), px = u - bo - (cx + 0.5) * cw, py = y - GF - fl * FH, id = h21(vec2(cx + lado * 11.0, fl) + floor(bs * 97.0)), top = floor(vFb.w / 4096.0);
      vec2 hs = vec2(vFc.x, vFc.y) * 0.5; float cy = vFc.z + hs.y, est = pat, bal = step(fl + 0.5, top) * step(0.5, mod(floor(mod(vFb.w, 4096.0) / exp2(cx)), 2.0)) * step(kind, 0.5);
      if (wm < 0.5 && kind < 0.5) { float fx = 1.0 - smoothstep(0.13 - aa.y, 0.13 + aa.y, py); c = mix(c, trim, fx * 0.7); H = mix(H, 0.014, fx); c *= 1.0 - 0.22 * smoothstep(FH - 0.14, FH, py); } // faixa na laje
      if (kind > 1.5) { // casa: porta no meio, venezianas nas janelas
        vec3 vc = bs < 0.33 ? vec3(0.03, 0.09, 0.07) : bs < 0.66 ? vec3(0.16, 0.03, 0.025) : vec3(0.04, 0.07, 0.14);
        if (abs(cx - vFa.w + 1.0) < 0.5) { vec2 dh = vec2(0.52, 1.08), p = vec2(px, y - 1.1); float mo = mapBox(p, -dh - vec2(0.14, 0.0), dh + vec2(0.14, 0.2), aa); c = mix(c, trim, mo); float v = mapBox(p, -dh, dh, aa);
          if (v > 0.01) { vec2 q; float dz; vec3 sd = vaoRaio(p, dh, 0.22, rd, q, dz); if (sd.z > 0.5) vaoLado(sd, q, dz, 0.22, dh, trim, n, t, v, c); else { float al = max(mapBox(q, vec2(-0.36, -0.85), vec2(0.36, -0.1), aa * 1.5), mapBox(q, vec2(-0.36, 0.05), vec2(0.36, 0.85), aa * 1.5)); c = mix(c, vc * (0.8 + 0.4 * al), v); R = 0.45; H = al * 0.02; } }
          arandela(vec2(px - 0.85, y - 2.0), vec3(1.0, 0.7, 0.38), wall, aa, c);
        } else { float vx = abs(px), v = mapBox(vec2(vx, py - cy), vec2(hs.x + 0.1, -hs.y), vec2(hs.x + 0.56, hs.y), aa), rp = smoothstep(0.2, 0.5, fract(py / 0.09)); c = mix(c, vc * mix(0.5, 1.15, rp), v); H = mix(H, 0.03 + rp * 0.01, v);
          janela(vec2(px, py - cy), hs, 0.2, 0.0, 0.0, trim, wall, vec3(0.42, 0.4, 0.36), vec2(cw, 2.8), vec2(px + cw * 0.5, py), rd, n, t, aa, id, 1.0, c); }
      } else {
        if (bal > 0.5) { hs = vec2(min(0.95, cw * 0.34), 1.12); cy = 1.18; est = 5.0; }
        else if (pat > 0.5 && pat < 1.5) { float sx = px < 0.0 ? -1.0 : 1.0; px -= sx * (hs.x + 0.21); id = fract(id + sx * 0.071 + 0.071); }
        else if (pat > 3.5) { if (mod(cx + fl * 0.0, 2.0) > 0.5) hs.x *= 0.56; else est = 2.0; }
        float cega = beco * step(id, 0.3);
        // pilastra larga entre as janelas (prédio de pedra)
        if (wm < 0.5 && bs < 0.45 && kind < 0.5) { float pd = min(u - bo - cx * cw, bo + (cx + 1.0) * cw - u), pl = 1.0 - smoothstep(0.24 - aa.x, 0.24 + aa.x, pd); c = mix(c, c * 1.22, pl); H += pl * 0.012; c *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.1, abs(pd - 0.29))); }
        if (cega > 0.5) { float k = mapBox(vec2(px, py - cy), -hs, hs, aa); c = mix(c, c * 0.72, k * step(0.12, id)); c = mix(c, trim * 0.8, mapBox(vec2(px, py - cy), vec2(-hs.x - 0.12, -hs.y - 0.12), vec2(hs.x + 0.12, -hs.y), aa) * step(0.12, id)); } // janela tijolada
        else janela(vec2(px, py - cy), hs, kind > 0.5 ? 0.24 : 0.34, est, beco, trim, wall, fc, vec2(cw, FH), vec2(px + cw * 0.5, py), rd, n, t, aa, id, kind > 0.5 ? 0.0 : wm < 0.5 ? 1.0 : wm < 1.5 ? 0.75 : 0.9, c);
        if (wm > 0.5 && wm < 1.5 && cega < 0.5 && est < 2.5) { vec2 p = vec2(px, py - cy - hs.y); float vg = mapBox(p, vec2(-hs.x - 0.2, 0.02), vec2(hs.x + 0.2, 0.26), aa); c = mix(c, trim * (0.9 + g2.r * 0.2), vg * (1.0 - step(p.y, 0.0))); }
      }
    } else if (y < GF && bays > 0.5) {
      // ---- térreo
      float bw = (L - 1.0) / bays, bi = clamp(floor((u - 0.5) / bw), 0.0, bays - 1.0), gx = u - 0.5 - (bi + 0.5) * bw, tipo = mod(floor(vFa.w / pow(8.0, bi) + 0.001), 8.0), id = h21(vec2(bi + lado * 5.0, 41.0) + floor(bs * 97.0)), id2 = fract(id * 17.3);
      if (kind < 0.5) { // soco de pedra e pilares
        c = mix(c, wall * 1.12, 0.6); float so = 1.0 - smoothstep(0.55 - aa.y, 0.55 + aa.y, y); c = mix(c, trim * 0.62, so); H = mix(H, 0.016, so); c *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.06, abs(y - 0.58)));
        float cp = mapBox(vec2(gx, y), vec2(-bw, 2.86), vec2(bw, 3.0), aa) * step(tipo, 5.9) * step(0.5, tipo) * step(tipo, 1.5); c = mix(c, trim, cp); H = mix(H, 0.014, cp); }
      if (tipo < 0.5 || tipo > 5.5) { // loja
        vec2 hs = vec2(bw * 0.5 - 0.48, 1.4); float cy = 1.42; vec2 p = vec2(gx, y - cy); vec3 sc = corLoja(id * 3.7 + bs);
        float fa = mapBox(vec2(gx, y), vec2(-hs.x - 0.12, 2.94), vec2(hs.x + 0.12, 3.5), aa); c = mix(c, sc, fa); R = mix(R, 0.4, fa); H = mix(H, 0.02, fa);
        float ln = mapBox(vec2(gx, y), vec2(-hs.x - 0.04, 2.985), vec2(hs.x + 0.04, 3.005), aa) + mapBox(vec2(gx, y), vec2(-hs.x - 0.04, 3.44), vec2(hs.x + 0.04, 3.46), aa); c = mix(c, vec3(0.6, 0.42, 0.16), min(ln, 1.0));
        float nm = floor(id * 31.99); vec2 lp = vec2(gx / 2.35 + 0.5, (y - 3.02) / 0.41); float let = lp.x > 0.0 && lp.x < 1.0 && lp.y > 0.0 && lp.y < 1.0 ? texture2D(tSigns, vec2((mod(nm, 4.0) + lp.x) / 4.0, 1.0 - (floor(nm / 4.0) + 1.0 - lp.y) / 8.0)).r : 0.0;
        vec3 lc = mix(vec3(1.0, 0.8, 0.48), vec3(0.78, 0.9, 1.0), step(0.75, id2)); let *= step(0.1, id2); c = mix(c, lc, let * fa); G += lc * let * fa * mix(0.3, 1.9, night) + sc * lc * fa * night * 2.0 * exp(-abs(y - 3.5) * 3.0);
        float v = mapBox(p, -hs, hs, aa);
        if (v > 0.01) { vec2 q; float dz; vec3 sd = vaoRaio(p, hs, 0.5, rd, q, dz);
          if (sd.z > 0.5) { vaoLado(sd, q, dz, 0.5, hs, sd.y > 0.5 ? vec3(0.2, 0.19, 0.17) : mix(sc * 1.6, trim, 0.5), n, t, v, c); G += c * vec3(1.0, 0.72, 0.42) * v * night * 0.7; }
          else {
            float dx = tipo > 5.5 ? 99.0 : (id2 > 0.66 ? 0.0 : id2 > 0.33 ? 1.0 : -1.0) * (hs.x - 0.72), po = 1.0 - smoothstep(0.56 - aa.x, 0.56 + aa.x, abs(q.x - dx)), ya = q.y + cy, bh = tipo > 5.5 ? 0.35 : 0.62;
            float qd = 1.0 - mapBox(q, -hs + 0.07, hs - vec2(0.07, 0.07), aa), so = (1.0 - po) * (1.0 - smoothstep(bh - aa.y, bh + aa.y, ya)), m = max(1.0 - smoothstep(0.03, 0.03 + aa.x, abs(abs(q.x - dx) - 0.56)), 1.0 - smoothstep(0.028, 0.028 + aa.y, abs(ya - 2.2)));
            float vw = hs.x * 2.0 / max(1.0, floor(hs.x * 2.0 / 1.45)); m = max(m, (1.0 - po) * (1.0 - smoothstep(0.016, 0.016 + aa.x, abs(fract((q.x + hs.x) / vw + 0.5) - 0.5) * vw))); m = max(m, po * max(1.0 - smoothstep(0.24, 0.26, ya), smoothstep(0.44, 0.45, abs(q.x - dx)) * step(ya, 2.2)));
            float on = (1.0 - qd) * (1.0 - so) * (1.0 - m), s = vaoSol(q, hs, dz, n, t); vec2 pn = abs(vec2(fract((q.x + hs.x) / vw) - 0.5, ya - bh * 0.5)); float al = step(pn.x, 0.4) * step(pn.y, bh * 0.3);
            vec3 r = mix(sc * 1.5, sc * 1.05, al * so) * mix(0.55, 1.0, s); float rM = 0.1, rR = 0.38;
            if (on > 0.01) { vec3 rm = mapRoom(vec2(q.x + hs.x, ya), vec2(hs.x * 2.0, 3.3), 4.2, rd, id, 1.0); r = mix(r, vec3(0.05, 0.06, 0.07), on); rM = mix(rM, 0.5, on); rR = mix(rR, 0.05, on); G += rm * on * v * mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.92, 0.8), step(0.6, id2)) * mix(0.42, 1.5, night) * step(0.08, id); }
            float mc = po * mapBox(vec2(q.x - dx, ya), vec2(0.33, 0.95), vec2(0.37, 1.3), aa * 0.8); r = mix(r, vec3(0.6, 0.42, 0.16), mc); // puxador
            c = mix(c, r, v); M = mix(M, rM, v); R = mix(R, rR, v); H = mix(H, al * so * 0.015, v);
          } }
      } else if (tipo < 1.5) { // entrada do prédio: moldura de pedra, porta dupla de madeira, bandeira de vidro e duas luminárias
        vec2 hs = vec2(0.98, 1.36), p = vec2(gx, y - 1.37); float mo = mapBox(p, vec2(-1.36, -1.4), vec2(1.36, 1.75), aa); c = mix(c, trim * (0.9 + g2.r * 0.2), mo); H = mix(H, 0.018, mo); c = mix(c, trim * 1.2, mapBox(p, vec2(-1.5, 1.72), vec2(1.5, 1.92), aa)); c *= 1.0 - 0.4 * mapBox(p, vec2(-1.45, 1.55), vec2(1.45, 1.72), vec2(0.02, 0.08));
        float v = mapBox(p, -hs, hs, aa);
        if (v > 0.01) { vec2 q; float dz; vec3 sd = vaoRaio(p, hs, 0.6, rd, q, dz); if (sd.z > 0.5) { vaoLado(sd, q, dz, 0.6, hs, trim, n, t, v, c); G += c * vec3(1.0, 0.7, 0.4) * v * night * 0.9; }
          else { float ya = q.y + 1.37, ax = abs(q.x), ba = step(2.18, ya), vi = mapBox(vec2(ax, ya), vec2(0.2, 0.95), vec2(0.78, 1.95), aa) * (1.0 - ba), bv = ba * mapBox(vec2(ax, ya), vec2(0.0, 2.28), vec2(0.9, 2.64), aa), al = mapBox(vec2(ax, ya), vec2(0.2, 0.2), vec2(0.78, 0.8), aa), on = max(vi, bv);
            vec3 r = vec3(0.09, 0.042, 0.02) * (0.8 + 0.5 * nz(vec2(q.x, q.y * 0.12), 0.5).b) * (1.0 + al * 0.35); r *= 1.0 - 0.6 * (1.0 - smoothstep(0.0, 0.02, ax)) * (1.0 - ba); r = mix(r, vec3(0.6, 0.42, 0.16), mapBox(vec2(ax, ya), vec2(0.07, 0.95), vec2(0.11, 1.45), aa * 0.8)); r = mix(r, vec3(0.05, 0.06, 0.07), on);
            G += mapRoom(vec2(q.x + 1.5, ya), vec2(3.0, 3.2), 5.0, rd, 0.2, 0.0) * on * v * vec3(1.0, 0.72, 0.42) * mix(0.35, 1.7, night); c = mix(c, r, v); M = mix(M, on * 0.5, v); R = mix(R, mix(0.4, 0.06, on), v); H = mix(H, al * 0.02, v); } }
        arandela(vec2(abs(gx) - 1.72, y - 2.1), vec3(1.0, 0.72, 0.4), wall, aa, c);
      } else if (tipo < 2.5) { // janela alta com grade
        vec2 hs = vec2(0.58, 0.5), p = vec2(gx, y - 2.05); janela(p, hs, 0.24, 0.0, 1.0, trim, wall, fc, vec2(bw, 3.2), vec2(gx + bw * 0.5, y), rd, n, t, aa, id, 0.0, c);
        float gd = mapBox(p, -hs - 0.05, hs + 0.05, aa) * max(1.0 - smoothstep(0.012, 0.012 + aa.x, abs(fract(p.x / 0.15) - 0.5) * 0.15), 1.0 - smoothstep(0.014, 0.014 + aa.y, abs(abs(p.y) - 0.34))); c = mix(c, vec3(0.03, 0.025, 0.022), gd); M = mix(M, 0.4, gd); R = mix(R, 0.5, gd); G *= 1.0 - gd;
      } else if (tipo < 3.5) { // porta de serviço com luminária
        vec2 hs = vec2(0.52, 1.07), p = vec2(gx, y - 1.09); float mo = mapBox(p, -hs - vec2(0.1, 0.0), hs + 0.1, aa); c = mix(c, vec3(0.06), mo); float v = mapBox(p, -hs, hs, aa);
        if (v > 0.01) { vec2 q; float dz; vec3 sd = vaoRaio(p, hs, 0.2, rd, q, dz); if (sd.z > 0.5) vaoLado(sd, q, dz, 0.2, hs, wall, n, t, v, c); else { vec3 pc = id2 < 0.3 ? vec3(0.05, 0.1, 0.09) : id2 < 0.6 ? vec3(0.16, 0.035, 0.025) : vec3(0.09, 0.1, 0.11); float fe = smoothstep(0.5, 0.75, nz(q * vec2(1.0, 0.5) + id * 7.0, 1.1).r + (0.4 - q.y) * 0.1);
          vec3 r = mix(pc * (0.8 + 0.4 * g2.r), vec3(0.11, 0.05, 0.025), fe * 0.7); r = mix(r, vec3(0.45, 0.43, 0.4), mapBox(q, vec2(0.33, -0.12), vec2(0.42, 0.04), aa)); r *= 1.0 - 0.5 * mapBox(q, vec2(-0.42, -1.0), vec2(0.42, -0.72), aa); r = mix(r, vec3(0.5, 0.42, 0.1), mapBox(q, vec2(-0.2, 0.35), vec2(0.2, 0.6), aa) * step(0.5, id)); c = mix(c, r, v); R = mix(R, 0.55, v); M = mix(M, 0.35 * (1.0 - fe), v); H *= 1.0 - v; } }
        arandela(vec2(gx, y - 2.52), id2 < 0.8 ? vec3(1.0, 0.66, 0.32) : vec3(0.55, 1.0, 0.75), wall, aa, c);
      } else if (tipo < 4.5) { // parede cega: respiro com aletas
        vec2 p = vec2(gx + 0.6 - id * 1.2, y - 2.75), hv = vec2(0.34, 0.2); float v = mapBox(p, -hv, hv, aa) * step(0.35, id2), al = smoothstep(0.25, 0.75, fract(p.y / 0.065)); c = mix(c, vec3(0.05, 0.052, 0.055) * mix(0.35, 1.5, al), v); M = mix(M, 0.4, v); c *= 1.0 - 0.3 * mapBox(p, vec2(-0.3, -1.3), vec2(0.3, -0.2), vec2(0.12, 0.3)) * step(0.35, id2) * beco;
      } else { // portão de enrolar
        vec2 hs = vec2(min(1.4, bw * 0.5 - 0.3), 1.32), p = vec2(gx, y - 1.33); c = mix(c, vec3(0.07, 0.072, 0.076), mapBox(p, vec2(-hs.x - 0.12, hs.y), vec2(hs.x + 0.12, hs.y + 0.32), aa)); float v = mapBox(p, -hs, hs, aa);
        if (v > 0.01) { vec2 q; float dz; vec3 sd = vaoRaio(p, hs, 0.18, rd, q, dz); if (sd.z > 0.5) vaoLado(sd, q, dz, 0.18, hs, wall, n, t, v, c); else { float on = sin(q.y * 62.0) * near, fe = smoothstep(0.55, 0.8, nz(q + id * 7.0, 1.9).r); c = mix(c, mix(mix(vec3(0.17, 0.18, 0.19), vec3(0.07, 0.13, 0.16), step(0.5, id2)), vec3(0.12, 0.05, 0.02), fe * 0.6) * (0.85 + 0.2 * on), v); R = mix(R, 0.5, v); M = mix(M, 0.5, v); H = mix(H, on * 0.008, v); } }
      }
    }
    // cinta entre o térreo e os andares, platibanda com dentículos e a sombra dela
    if (kind < 2.5 && GF > 1.0 && HH > 6.0) { float ci = mapBox(vec2(0.0, y), vec2(-1.0, GF - 0.2), vec2(1.0, GF + 0.06), aa) * (1.0 - beco * 0.7); c = mix(c, trim * mix(0.9, 1.2, smoothstep(GF - 0.2, GF, y)), ci); H = mix(H, 0.02, ci); c *= 1.0 - 0.35 * smoothstep(GF - 0.5, GF - 0.2, y) * step(y, GF - 0.2) * (1.0 - beco); }
    if (GF < 0.1 && kind < 1.5) { float ci = 1.0 - smoothstep(0.24 - aa.y, 0.24 + aa.y, y); c = mix(c, trim, ci * (1.0 - beco * 0.7)); H = mix(H, 0.016, ci); }
    if (y > topo) { float de = mapBox(vec2(0.0, y), vec2(-1.0, HH - 0.42), vec2(1.0, HH - 0.2), aa) * smoothstep(0.22, 0.26, abs(fract(u / 0.42) - 0.5)); c = mix(c, trim * (1.0 - 0.55 * de), 1.0 - beco * 0.5); H = (1.0 - de) * 0.014; }
    else c *= 1.0 - 0.4 * smoothstep(topo - 0.7, topo, y) * step(topo - 0.7, y) * step(4.0, HH);
    // luz das luminárias do térreo na parede (vale também nos vãos vizinhos e no andar de cima)
    if (bays > 0.5 && y < GF + 2.5 && night > 0.01) { float bw = (L - 1.0) / bays, b0 = floor((u - 0.5) / bw); vec3 lz = vec3(0.0); for (int j = -1; j <= 1; j++) { float b = b0 + float(j); if (b < 0.0 || b > bays - 0.5) continue; float tp = mod(floor(vFa.w / pow(8.0, b) + 0.001), 8.0), gx = u - 0.5 - (b + 0.5) * bw, i2 = fract(h21(vec2(b + lado * 5.0, 41.0) + floor(bs * 97.0)) * 17.3);
        if (tp > 2.5 && tp < 3.5) lz += brilhoLuz(vec2(gx, y - 2.52), i2 < 0.8 ? vec3(1.0, 0.62, 0.28) : vec3(0.5, 1.0, 0.7)); else if (tp > 0.5 && tp < 1.5) lz += brilhoLuz(vec2(gx - 1.72, y - 2.1), vec3(1.0, 0.7, 0.38)) * 0.75 + brilhoLuz(vec2(gx + 1.72, y - 2.1), vec3(1.0, 0.7, 0.38)) * 0.75; }
      lz = lz / (1.0 + dot(lz, vec3(0.25))); G += wall * lz * night * (1.0 - M) * 0.42 / (0.3 + dot(wall, vec3(0.5))); }
    if (kind > 1.5 && kind < 2.5 && vFa.w > 0.5) { float cw = (L - 2.0 * bo) / max(cols, 1.0); G += wall * brilhoLuz(vec2(u - bo - (vFa.w - 0.5) * cw - 0.85, y - 2.0), vec3(1.0, 0.7, 0.38)) * night; }
    G += c * vec3(1.0, 0.74, 0.48) * beco * night * 0.05; c += vec3(0.05, 0.048, 0.045) * beco * (1.0 - M); G += c * vec3(0.7, 0.8, 0.95) * beco * (1.0 - night) * 0.16; // claridade rebatida de uma parede na outra
    // sujeira e limo perto do chão
    if (GF > 1.0 || kind > 1.5) { float di = 1.0 - smoothstep(0.0, 1.5, y + g.r * 0.5); c *= 1.0 - di * (0.26 + beco * 0.22); c = mix(c, vec3(0.05, 0.07, 0.03), di * beco * smoothstep(0.45, 0.7, g.g) * 0.55); }
    c *= 1.0 - beco * 0.12;
  } else { c = vec3(0.17, 0.17, 0.175) * (0.7 + nn.r * 0.5 + nn.b * 0.2); vec2 e = min(fract(W.xz / 2.2), 1.0 - fract(W.xz / 2.2)); c *= mix(0.72, 1.0, smoothstep(0.004, 0.02, min(e.x, e.y))); R = 0.95; H = nn.b * 0.01; }
}`;

// torre de escritórios: vidro um pouco para dentro dos montantes, painel opaco em cada laje, quina e pilares cheios
export const VIDRO = /* glsl */ `{
  if (abs(n.y) < 0.5) {
    vec2 t = normalize(vec2(n.z, -n.x)); float L = vFa.x, HH = vFa.y, cols = max(vFa.z, 1.0), u = vFu.x, y = vFu.y, code = floor(vFb.x), bs = fract(vFb.x), FH = max(vFb.y, 1.0), GF = vFb.z, kind = mod(code, 8.0), bays = mod(floor(code / 64.0), 16.0), bo = vFc.w, lado = floor(code / 8192.0);
    vec2 aa = fwidth(vec2(u, y)) * 0.75 + 1e-4; vec3 rd = mapRd(W, t, n); vec3 al = mix(vec3(0.1, 0.108, 0.12), vec3(0.3, 0.31, 0.32), step(0.6, bs)) * (0.9 + nn.r * 0.2), cor = c; float topo = HH - 0.35;
    c = al; M = 0.55; R = 0.42; H = 0.0;
    float cw = (L - 2.0 * bo) / cols, cx = clamp(floor((u - bo) / cw), 0.0, cols - 1.0), px = u - bo - (cx + 0.5) * cw, borda = step(u, bo) + step(L - bo, u);
    if (y > GF && y < topo) {
      float fl = floor((y - GF) / FH), py = y - GF - fl * FH, id = h21(vec2(cx + lado * 11.0, fl) + bs * 91.0), id2 = fract(id * 17.3), fin = step(0.5, bs) * (step(mod(cx + 0.01, 4.0), 0.5) * step(px, 0.0) + step(2.99, mod(cx, 4.0)) * step(0.0, px));
      float sp = 0.95; vec2 hs = vec2(cw * 0.5 - 0.045 - fin * 0.14, (FH - sp - 0.1) * 0.5), p = vec2(px + (px < 0.0 ? -1.0 : 1.0) * 0.0, py - sp - hs.y - 0.02);
      float pa = mapBox(vec2(px, py), vec2(-cw * 0.5 + 0.03, 0.08), vec2(cw * 0.5 - 0.03, sp - 0.05), aa) * (1.0 - borda); c = mix(c, cor * 0.22 + 0.015, pa); M = mix(M, 0.75, pa); R = mix(R, 0.22, pa); H = (1.0 - pa) * 0.02;
      float v = mapBox(p, -hs, hs, aa) * (1.0 - step(0.5, borda));
      if (v > 0.01) { vec2 q; float dz; vec3 sd = vaoRaio(p, hs, 0.16, rd, q, dz); if (sd.z > 0.5) vaoLado(sd, q, dz, 0.16, hs, al, n, t, v, c); else {
        float s = vaoSol(q, hs, dz, n, t), tec = step(0.62, id2) * step(1.0 - 0.7 * fract(id2 * 31.0), (q.y + hs.y) / (2.0 * hs.y)); vec3 gl = mix(cor, vec3(0.5, 0.55, 0.58), 0.35) * (0.72 + 0.3 * id) * mix(0.62, 1.0, s); gl = mix(gl, vec3(0.35, 0.35, 0.34), tec * 0.3);
        c = mix(c, gl, v); M = mix(M, 0.88 - tec * 0.25, v); R = mix(R, 0.05 + 0.05 * id, v); tilt = (vec2(id, fract(id * 7.3)) - 0.5) * 0.035 * v; float ac = step(mix(0.9, 0.55, uMapNight), id);
        G += mapRoom(vec2(q.x + 2.0, py), vec2(4.0, FH), 6.0, rd, h21(vec2(floor(cx / 3.0), fl) + bs * 7.0) * 0.6, 0.0) * mix(vec3(1.0, 0.8, 0.52), vec3(0.8, 0.9, 1.0), step(0.7, fract(id * 31.0))) * ac * v * mix(0.16, 1.7, uMapNight); } }
    } else if (y <= GF && bays > 0.5) { // saguão: pilares largos e vidro recuado; do lado do beco, painéis cegos com respiro
      float bw = (L - 2.0 * bo) / bays, bi = clamp(floor((u - bo) / bw), 0.0, bays - 1.0), gx = u - bo - (bi + 0.5) * bw, id = h21(vec2(bi + lado * 5.0, 3.0) + bs * 9.0); vec2 hs = vec2(bw * 0.5 - 0.38, (GF - 0.75) * 0.5), p = vec2(gx, y - hs.y - 0.05);
      vec2 bk = vec2(u, y) / vec2(1.2, 0.8), bf = min(fract(bk), 1.0 - fract(bk)) * vec2(1.2, 0.8); c = vec3(0.19, 0.18, 0.17) * (0.75 + nn.r * 0.35) * mix(0.55, 1.0, smoothstep(0.003, 0.014, min(bf.x, bf.y))); M = 0.05; R = 0.35;
      if (kind < 0.5) { float v = mapBox(p, -hs, hs, aa); if (v > 0.01) { vec2 q; float dz; vec3 sd = vaoRaio(p, hs, 0.6, rd, q, dz); if (sd.z > 0.5) { vaoLado(sd, q, dz, 0.6, hs, vec3(0.24, 0.22, 0.2), n, t, v, c); G += c * vec3(1.0, 0.74, 0.44) * v * uMapNight; } else {
          float ya = q.y + hs.y, ent = step(abs(bi - floor(bays * 0.5)), 0.5), vw = hs.x * 2.0 / max(1.0, floor(hs.x * 2.0 / 1.3)), m = max(1.0 - smoothstep(0.025, 0.025 + aa.x, abs(fract((q.x + hs.x) / vw + 0.5) - 0.5) * vw), 1.0 - smoothstep(0.03, 0.03 + aa.y, abs(ya - 2.5))); m = max(m, 1.0 - mapBox(q, -hs + 0.05, hs - 0.05, aa)); m = max(m, (1.0 - ent) * (1.0 - smoothstep(0.24, 0.26, ya)));
          vec3 rm = mapRoom(vec2(q.x + hs.x, ya), vec2(hs.x * 2.0, GF), 6.0, rd, id * 0.55, 0.0); float mc = ent * mapBox(vec2(abs(abs(q.x) - vw * 0.5), ya), vec2(0.0, 0.9), vec2(0.03, 1.5), aa); c = mix(c, mix(mix(vec3(0.09, 0.11, 0.13), vec3(0.03), m), vec3(0.5), mc), v); M = mix(M, 0.6, v); R = mix(R, mix(0.05, 0.4, m), v); G += rm * (1.0 - m) * v * vec3(1.0, 0.74, 0.44) * mix(0.4, 1.7, uMapNight); } } }
      else { vec2 hv = vec2(0.6, 0.35); float v = mapBox(vec2(gx, y - 2.9), -hv, hv, aa) * step(0.4, id); c = mix(c, vec3(0.05) * mix(0.4, 1.6, smoothstep(0.3, 0.7, fract(y / 0.07))), v); }
    }
    if (GF > 1.0) { float ci = mapBox(vec2(0.0, y), vec2(-1.0, GF - 0.45), vec2(1.0, GF + 0.02), aa); c = mix(c, al * 1.25, ci); M = mix(M, 0.6, ci); G += vec3(1.0, 0.74, 0.42) * (1.0 - smoothstep(0.0, 0.03 + aa.y, abs(y - GF + 0.47))) * uMapNight * 1.4 * step(kind, 0.5); }
  } else { c = vec3(0.13, 0.135, 0.14) * (0.7 + nn.r * 0.5); R = 0.9; }
}`;

// ---------- vidro azul espelhado ----------
// a cidade refletida: duas fileiras de prédios inventados do outro lado da rua, na direção do reflexo
export const GLASS_FN = /* glsl */ `
float cidadeRef(vec3 W, vec3 r, vec3 n, float night, out vec3 col) {
  vec2 N2 = normalize(n.xz + vec2(1e-5, 0.0)), T2 = vec2(N2.y, -N2.x); float rn = max(dot(r.xz, N2), 0.04), mk = 0.0; col = vec3(0.0); vec2 fw = fwidth(W.xz);
  for (int i = 1; i >= 0; i--) {
    float D = i == 0 ? 26.0 : 95.0, k = D / rn, s = dot(W.xz, T2) + dot(r.xz, T2) * k + float(i) * 37.0, h = W.y - 0.5 + r.y * k, w = i == 0 ? 15.0 : 26.0, b = floor(s / w), id = h21(vec2(b, 5.0 + float(i))), bh = i == 0 ? 7.0 + 17.0 * id : 22.0 + 58.0 * id, fs = fract(s / w);
    float gap = i == 0 ? step(0.05, fs) : step(0.12, fs), on = step(h, bh) * gap; if (on < 0.5) continue;
    vec2 q = vec2(s / (2.2 + 1.2 * fract(id * 23.0)), h / 3.2), f = fract(q), a = fwidth(q) + 0.02; float lod = clamp(1.4 - max(a.x, a.y) * 2.2, 0.0, 1.0), hw = mix(0.17, 0.4, step(0.72, fract(id * 5.0))), wi = (1.0 - smoothstep(hw - a.x, hw + a.x, abs(f.x - 0.5))) * (1.0 - smoothstep(0.24 - a.y, 0.24 + a.y, abs(f.y - 0.5))), li = step(0.62, h21(floor(q) + float(i) * 17.0));
    vec3 base = mix(vec3(0.34, 0.28, 0.22), vec3(0.24, 0.28, 0.33), step(0.5, fract(id * 7.0))) * (0.75 + 0.5 * fract(id * 13.0)); base = mix(base * 0.8, mix(base, vec3(0.07, 0.08, 0.09) + 0.22 * step(0.8, h21(floor(q) + 3.0)), wi), lod) * (1.0 - 0.25 * smoothstep(0.93, 0.97, fract(h / 3.2)) * lod); vec3 cc = base * mix(0.5, 0.022, night) * (i == 0 ? 0.8 : 1.15) + vec3(1.0, 0.62, 0.28) * mix(0.1, wi * li, lod) * night * (0.35 + 0.35 * fract(id * 41.0 + floor(q.x) * 0.37));
    if (h < 0.4) { float ch = (W.y - 0.5) / max(-r.y, 1e-3) * rn, cal = max(step(ch, 4.5), step(D - 5.5, ch)); cc = mix(vec3(0.15, 0.155, 0.165), vec3(0.36, 0.35, 0.33), cal) * mix(0.85, 0.1, night) * (0.9 + 0.2 * smoothstep(0.3, 0.7, fract(s / 9.0))); } /* rua e calçadas refletidas */ if (h < 4.2 && h > 0.4) { float vt = step(0.18, fract(s / 4.7)) * step(fract(s / 4.7), 0.9) * step(0.9, h) * step(h, 3.3); cc = mix(cc, vec3(0.05, 0.06, 0.07) * mix(1.6, 0.3, night), vt * lod); cc += vec3(1.0, 0.6, 0.28) * night * 0.2 * smoothstep(0.2, 0.32, fract(s / 4.7)) * (1.0 - smoothstep(0.9, 1.0, fract(s / 4.7))) * smoothstep(4.2, 2.6, h) * (0.4 + 0.6 * h21(vec2(floor(s / 4.7), 3.0))); } col = cc; mk = 1.0;
  }
  return mk;
}
float malhaVidro(vec2 uv, vec4 fa, float rows, vec2 aa) {
  float cw = fa.x / max(fa.z, 1.0), rh = fa.y / max(rows, 1.0); vec2 f = vec2(fract(uv.x / cw + 0.5) - 0.5, fract(uv.y / rh + 0.5) - 0.5) * vec2(cw, rh); float m = 1.0 - smoothstep(0.026, 0.026 + aa.x, abs(f.x));
  m = max(m, 1.0 - smoothstep(0.05, 0.05 + aa.y, abs(f.y))); float alt = fract(uv.y / rh) * rh; if (rh > 2.0) m = max(m, 1.0 - smoothstep(0.024, 0.024 + aa.y, abs(alt - rh * 0.74)));
  vec2 e = min(uv, fa.xy - uv); return max(m, 1.0 - smoothstep(0.055, 0.055 + max(aa.x, aa.y), min(e.x, e.y)));
}
`;
export const GLASS = /* glsl */ `{
  float kd = floor(vFb.x); vec3 cor = c, metal = vec3(0.17, 0.19, 0.215) * (0.9 + nn.r * 0.2);
  if (kd > 6.5) { c = vec3(0.14, 0.15, 0.16) * (0.7 + nn.r * 0.5 + nn.b * 0.15); vec2 e = min(fract(W.xz / 2.4), 1.0 - fract(W.xz / 2.4)); c *= mix(0.7, 1.0, smoothstep(0.004, 0.02, min(e.x, e.y))); R = 0.85; }
  else if (kd > 5.5) { c = metal; M = 0.8; R = 0.32; }
  else {
    vec2 aa = fwidth(vFu) * 0.8 + 1e-4; float m = malhaVidro(vFu, vFa, vFa.w, aa);
    if (kd > 4.5) { if (m < 0.5) discard; c = metal * 0.8; M = 0.7; R = 0.4; }
    else {
      float cw = vFa.x / max(vFa.z, 1.0), rh = vFa.y / max(vFa.w, 1.0); vec2 cel = floor(vFu / vec2(cw, rh)); float alto = step(0.74, fract(vFu.y / rh)), id = h21(cel + vec2(n.x * 7.0 + alto * 3.0, n.z * 5.0)), id2 = fract(id * 17.3);
      vec3 V = normalize(W - cameraPosition), up = abs(n.y) > 0.7 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), tg = normalize(cross(up, n)), bt = cross(n, tg); vec2 pl = (fract(vFu / vec2(cw, rh)) - 0.5) * 0.012; vec3 nt = normalize(n + tg * ((id - 0.5) * 0.02 + pl.x) + bt * ((id2 - 0.5) * 0.016 + pl.y)), r = reflect(V, nt); nOv = nt;
      vec3 tinta = mix(vec3(0.52, 0.62, 0.7), cor * 1.2 + 0.03, 0.56) * (0.92 + 0.12 * id); tinta *= mix(1.0, 0.82, alto); float fr = pow(1.0 - clamp(-dot(V, nt), 0.0, 1.0), 5.0); vec3 F = mix(tinta, vec3(1.0), fr), ref; float mk = cidadeRef(W, r, n, uMapNight, ref);
      float nu = smoothstep(0.52, 0.8, nz(r.xz / (abs(r.y) + 0.3) * 0.9 + vec2(uMapT * 0.002, 0.3), 2.6).r) * smoothstep(0.02, 0.25, r.y) * (1.0 - mk); // nuvens no reflexo
      c = tinta * (1.0 - mk); M = 1.0; R = 0.035; Gx = F * mix(ref * mk, vec3(0.95, 0.97, 1.0), nu * (1.0 - uMapNight) * 0.55) + tinta * mix(vec3(0.012), vec3(0.05, 0.07, 0.11) * (0.5 + 0.5 * smoothstep(-0.2, 0.7, r.y)), uMapNight);
      // à noite, num prédio alto, alguns escritórios acesos aparecem de leve atrás do espelho
      if (vFa.y > 8.0 && uMapNight > 0.01) { float sala = h21(vec2(floor(cel.x / 3.0), cel.y) + n.xz * 13.0); vec2 fp = fract(vFu / vec2(cw, rh)); G += mix(vec3(1.0, 0.74, 0.44), vec3(0.75, 0.88, 1.0), step(0.7, fract(sala * 9.0))) * mix(vec3(1.0), cor * 1.6, 0.35) * step(0.66, sala) * uMapNight * (0.22 + 0.5 * smoothstep(0.35, 0.95, fp.y)) * (0.75 + 0.25 * id) * (1.0 - m); }
      c = mix(c, metal, m); R = mix(R, 0.35, m); M = mix(M, 0.8, m); Gx *= 1.0 - m; if (m > 0.5) nOv = vec3(0.0); H = m * 0.02;
    }
  }
}`;
// de dentro: quase transparente, um azul leve, a malha escura e um reflexo só de raspão
export const GLASS_IN = /* glsl */ `{
  if (vFb.x >= 1.0 || vCut > 0.5) discard; vec2 aa = fwidth(vFu) * 0.8 + 1e-4; float m = malhaVidro(vFu, vFa, vFa.w, aa); vec3 V = normalize(vMapW - cameraPosition), n = normalize(vMapN); float day = 1.0 - uMapNight, fr = pow(1.0 - clamp(dot(V, n), 0.0, 1.0), 3.0);
  vec3 azul = mix(vec3(0.32, 0.56, 0.78), diffuseColor.rgb * 1.6, 0.4); diffuseColor = vec4(mix(azul * (0.62 * day + 0.035), vec3(0.055, 0.062, 0.07) * (0.35 + 0.65 * day), m), max(m * 0.97, 0.13 + 0.05 * day + 0.3 * fr));
}`;
