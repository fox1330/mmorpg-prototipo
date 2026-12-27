// ---------------------------------------------------------------------------
// Medidas das fachadas (arquivo puro: o desenho em facade.js e as ferramentas de mapa usam IGUAL).
// Cada lado de um prédio é medido por inteiro: a grade de janelas fica centrada, as quinas são sempre parede
// cheia e nenhuma janela sai cortada. Lado que dá para outro prédio perto vira BECO (porta de serviço, janela
// com grade, parede cega); encostado em outro prédio vira parede sem janela.
//   facesOf(o, objetos)  → [{ side, nx, nz, L, H, kind, cols, floors, GF, FH, m, win, sill, winH, pat, bays, ... }]
//   colU(f, i) centro da coluna i (m, da esquerda de quem olha de fora) · bayU(f, i) centro do vão i do térreo
//   floorY(f, k) base do andar k (m acima da base do objeto) · onWall(o, f, u, off) → [x, z] no mundo
//   panes(o, look) → vidro azul: que faces são de fora e a malha de cada uma
// ---------------------------------------------------------------------------
export const FIT_LOOKS = ['janelas', 'vidro', 'vidro-azul', 'vidro-azul-v'];
export const GLASS_THIN = 0.8; // até esta espessura (m) o vidro azul é um painel: um lado é a rua, o outro é dentro
export const isGlass = (look) => look === 'vidro-azul' || look === 'vidro-azul-v';
// tipos de vão no térreo
export const BAY = { loja: 0, entrada: 1, janela: 2, servico: 3, cega: 4, portao: 5, vitrine: 6 };
export const KIND = { rua: 0, beco: 1, casa: 2, cega: 3 };

// jeitos de prédio: módulo (largura de cada janela + parede), vão, altura, peitoril, desenho
//   pat 0 simples · 1 par · 2 larga de três folhas · 3 arco · 4 larga e estreita se revezando
const STYLES = [
  { mod: 2.9, win: 1.2, winH: 1.6, sill: 0.85, pat: 0 },
  { mod: 4.1, win: 0.92, winH: 1.65, sill: 0.8, pat: 1 },
  { mod: 2.45, win: 0.95, winH: 1.8, sill: 0.7, pat: 0 },
  { mod: 4.3, win: 2.1, winH: 1.45, sill: 0.9, pat: 2 },
  { mod: 3.1, win: 1.25, winH: 1.85, sill: 0.7, pat: 3 },
  { mod: 3.2, win: 1.6, winH: 1.55, sill: 0.85, pat: 4 },
];
const frac = (v) => v - Math.floor(v);
export const hash = (a, b = 0, c = 0) => frac(Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const colorNum = (c) => parseInt(String(c).slice(1), 16) % 9973 || 1;

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]]; // +x, -x, +z, -z (no espaço do objeto)
const boxed = new WeakMap(); // lista de objetos → prédios (o que tapa a vista de uma fachada)
const ext = (o) => { const a = (o.ry * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); return [(o.w * c + o.d * s) / 2, (o.w * s + o.d * c) / 2]; };
function masses(objs) {
  let r = boxed.get(objs); if (r && r.n === objs.length) return r.list;
  const list = objs.filter((o) => ['box', 'cylinder'].includes(o.type) && o.h > 2.4 && Math.min(o.w, o.d) > 3 && o.y < 8 && !/^(peca-|int-|letreiro|asfalto|calcada|grama)/.test(o.look) && !/Viaduto/.test(o.folder || ''))
    .map((o) => { const [hx, hz] = ext(o); return { id: o.id, x: o.x, z: o.z, hx, hz, y0: o.y, y1: o.y + o.h }; });
  boxed.set(objs, (r = { n: objs.length, list })); return r.list;
}
export function resetFit(objs) { boxed.delete(objs); sacadasOf.delete(objs); }
// distância livre na frente de um lado (m) e quanto dele está tapado (0..1)
function ahead(o, side, objs) {
  const a = (o.ry * Math.PI) / 180, [sx, sz] = SIDES[side], nx = Math.round(sx * Math.cos(a) + sz * Math.sin(a)), nz = Math.round(-sx * Math.sin(a) + sz * Math.cos(a)), [hx, hz] = ext(o);
  let gap = 99, cover = 0;
  for (const b of masses(objs)) {
    if (b.id === o.id || b.y1 < o.y + 1.5 || b.y0 > o.y + Math.min(o.h, 6)) continue;
    const g = nx ? (b.x - o.x) * nx - hx - b.hx : (b.z - o.z) * nz - hz - b.hz; if (g < -0.6 || g > 5.5) continue;
    const c = nx ? Math.min(o.z + hz, b.z + b.hz) - Math.max(o.z - hz, b.z - b.hz) : Math.min(o.x + hx, b.x + b.hx) - Math.max(o.x - hx, b.x - b.hx), k = c / (2 * (nx ? hz : hx));
    if (k > 0.35 && g < gap) { gap = g; cover = k; }
  }
  return { gap, cover };
}

// lados com sacada: as janelas dessa coluna viram porta-balcão (olha as peças que estão no mapa)
function balconies(o, f, objs) {
  let mask = 0, top = 0;
  for (const q of objs.sacadas || []) {
    const [u, off] = wallPos(o, f, q.x, q.z); if (off < -0.5 || off > 1.4 || u < 0 || u > f.L) continue;
    const i = Math.floor((u - f.m) / f.cw), k = Math.round((q.y - o.y - f.GF) / f.FH); if (i < 0 || i >= f.cols || i > 11 || k < 0) continue;
    mask |= 1 << i; top = Math.max(top, k + 1);
  }
  f.balc = mask; f.balcTop = Math.min(top, 60);
}
const sacadasOf = new WeakMap();
function withSacadas(objs) { let s = sacadasOf.get(objs); if (!s || s.n !== objs.length) { s = { n: objs.length, sacadas: objs.filter((q) => q.look === 'peca-sacada') }; sacadasOf.set(objs, s); } return s; }

export function facesOf(o, objs = []) {
  if (o.type === 'cylinder') return [face(o, 0, Math.PI * o.w, objs, true)];
  return SIDES.map((_, i) => face(o, i, i < 2 ? o.d : o.w, objs));
}
function face(o, side, L, objs, round = false) {
  const seed = hash(Math.round(o.x), Math.round(o.z), colorNum(o.color)), S = STYLES[Math.floor(hash(seed, 3) * STYLES.length)], inner = /Interiores/.test(o.folder || '');
  const house = !inner && (o.name === 'Casa' || (o.h < 4.6 && o.h + o.y < 4.55 && Math.min(o.w, o.d) >= 4));
  const lifted = o.y > 2.5, H = o.h, [nx, nz] = SIDES[side], f = { side, nx, nz, L, H, seed, round, pat: S.pat, winH: S.winH, sill: S.sill, m: 0.4 };
  const { gap } = round || L < 1 ? { gap: 99 } : ahead(o, side, objs);
  f.gap = gap; f.kind = gap < 0.5 ? KIND.cega : house ? KIND.casa : gap < 5 ? KIND.beco : KIND.rua;
  // parede: 0 pedra em blocos · 1 tijolo aparente · 2 reboco
  const w = hash(seed, 7); f.wall = house ? 2 : w < 0.42 ? 0 : w < 0.74 ? 1 : 2;
  if (house) { f.GF = 0; f.floors = 1; f.FH = H; f.pat = 0; f.winH = clamp(H - 2.4, 0.9, 1.25); f.sill = 0.95; }
  else if (H < 6.2 && !lifted) { f.GF = Math.max(2.6, H - 0.12); f.floors = 0; f.FH = 3; }
  else { f.GF = lifted ? 0 : 3.8; const free = H - f.GF - 0.55; f.floors = Math.max(1, Math.round(free / 3.15)); f.FH = free / f.floors; f.winH = Math.min(S.winH, f.FH - 1.05); f.sill = Math.min(S.sill, f.FH - f.winH - 0.3); }
  const mod = house ? 3.2 : f.kind === KIND.beco ? Math.max(S.mod, 3.1) : S.mod;
  f.cols = L < 2.6 || f.kind === KIND.cega ? 0 : clamp(Math.round((L - 2 * f.m) / mod), 1, 40); f.cw = f.cols ? (L - 2 * f.m) / f.cols : L;
  // nunca mais que metade do módulo é janela
  f.win = house ? 1.05 : S.pat === 1 ? Math.min(S.win, (f.cw - 0.4) * 0.27) : Math.min(S.win, f.cw * 0.5);
  if (f.kind === KIND.beco) { f.pat = S.pat === 1 || S.pat === 3 ? 0 : S.pat; f.win = Math.min(1.05, f.cw * 0.36); f.winH = Math.min(f.winH, 1.35); f.sill = Math.max(f.sill, f.FH - f.winH - 0.75); }
  // térreo: vãos largos separados por pilares grossos
  f.bays = f.GF > 0 && L > 3 ? clamp(Math.round((L - 1) / (f.kind === KIND.beco ? 3.6 : 4.7)), 1, 8) : 0; f.bw = f.bays ? (L - 1) / f.bays : 0; f.types = [];
  const r = (i, k) => hash(seed * 97 + side * 13, i, k);
  if (f.kind === KIND.beco) for (let i = 0; i < f.bays; i++) { const v = r(i, 1); f.types.push(v < 0.3 ? BAY.servico : v < 0.62 ? BAY.janela : v < 0.7 && f.gap > 2.4 ? BAY.portao : BAY.cega); }
  else if (f.kind === KIND.rua) { const e = Math.floor(r(9, 2) * f.bays); for (let i = 0; i < f.bays; i++) { const v = r(i, 1); f.types.push(f.bays > 1 && i === e && H > 6 ? BAY.entrada : v < 0.72 ? BAY.loja : BAY.vitrine); } if (f.bays > 1 && H > 6 && inner) f.types[e] = BAY.cega; }
  else for (let i = 0; i < f.bays; i++) f.types.push(BAY.cega);
  f.door = house && (side >= 2 || o.w < o.d) ? Math.floor(f.cols / 2) : -1;
  balconies(o, f, withSacadas(objs));
  return f;
}
export const colU = (f, i) => f.m + (i + 0.5) * f.cw;
export const bayU = (f, i) => 0.5 + (i + 0.5) * f.bw;
export const floorY = (f, k) => f.GF + k * f.FH;
// ponto da parede → mundo (u da esquerda para a direita de quem olha de fora) e o contrário
const wn = (o, f) => { const a = (o.ry * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [f.nx * c + f.nz * s, -f.nx * s + f.nz * c]; };
export function onWall(o, f, u, off = 0) { const [nx, nz] = wn(o, f), h = (f.nx ? o.w : o.d) / 2 + off, q = u - f.L / 2; return [o.x + nx * h + nz * q, o.z + nz * h - nx * q]; }
export function wallPos(o, f, x, z) { const [nx, nz] = wn(o, f), dx = x - o.x, dz = z - o.z; return [dx * nz - dz * nx + f.L / 2, dx * nx + dz * nz - (f.nx ? o.w : o.d) / 2]; }
export const wallRy = (o, f) => { const [nx, nz] = wn(o, f); return Math.round((Math.atan2(nx, nz) * 180) / Math.PI); };

// números que o shader recebe por face: a (L, H, colunas, tipos do térreo) · b (código, FH, GF, sacadas) · c (vão, altura, peitoril, borda)
export function packFace(f) {
  const code = f.kind + 8 * f.pat + 64 * f.bays + 1024 * f.wall + 8192 * f.side; let t = 0; f.types.forEach((v, i) => { t += v * 8 ** i; }); if (f.kind === KIND.casa) t = f.door + 1;
  return { a: [f.L, f.H, f.cols, t], b: [code + 0.02 + f.seed * 0.96, f.FH, f.GF, f.balc + 4096 * f.balcTop], c: [f.win, f.winH, f.sill, f.m] };
}

// ---------- vidro azul: que faces são "a rua" ----------
// tipo da face: 0 de fora (espelhada por fora, transparente vista por trás) · 5 de dentro (só a malha) · 6 borda (alumínio) · 7 telhado
export function glassFaces(o) {
  const flip = o.look === 'vidro-azul-v', t = Math.min(o.w, o.h, o.d), thin = t <= GLASS_THIN && !['cylinder', 'sphere', 'ramp'].includes(o.type), axis = !thin ? '' : t === o.d ? 'z' : t === o.w ? 'x' : 'y';
  const kind = (ax, s) => (!thin ? (ax === 'y' ? 7 : 0) : ax !== axis ? 6 : (s > 0) !== flip ? 0 : 5);
  return { thin, axis, out: axis ? { axis, s: flip ? -1 : 1 } : null, of(nx, ny, nz) {
    const ax = Math.abs(ny) > 0.7 ? 'y' : Math.abs(nx) > Math.abs(nz) ? 'x' : 'z', s = ax === 'y' ? ny : ax === 'x' ? nx : nz, L = ax === 'x' ? o.d : o.w, H = ax === 'y' ? o.d : o.h;
    const k = kind(ax, s), cols = Math.max(1, Math.round(L / 1.4)), rows = Math.max(1, Math.round(H / 3.5));
    return { kind: k, ax, L, H, cols, rows };
  } };
}
// torre de escritórios (look "vidro"): módulos de vidro, saguão com vãos largos
export function packVidro(o, f) {
  const lifted = o.y > 2.5, H = f.H, bo = 0.5, GF = lifted || H < 7 ? 0 : 4.8, free = H - GF - 0.35, floors = Math.max(1, Math.round(free / 3.4)), cols = f.L < 2.4 ? 1 : Math.max(1, Math.round((f.L - 2 * bo) / 1.55)), bays = GF ? Math.min(12, Math.max(1, Math.round((f.L - 2 * bo) / 4.2))) : 0;
  return { a: [f.L, H, cols, 0], b: [f.kind + 64 * bays + 8192 * f.side + 0.02 + f.seed * 0.96, free / floors, GF, 0], c: [0, 0, 0, bo] };
}
