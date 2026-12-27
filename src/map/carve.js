import { terrainHeight } from '../terrain.js';
import { collidersFor, shapeOf, isProp } from './defaults.js';
import { swapColliders } from '../collision.js';
import { guardedObject } from '../world/shield.js';

// ---------------------------------------------------------------------------
// Destruição local dos objetos do mapa (cidade, caixas, cilindros, rampas...).
// Arquivo puro (sem navegador): o servidor usa o mesmo para as colisões no multiplayer.
//
// Ideia (bem barata):
//   - Objeto inteiro = a forma normal de sempre (na malha junta do mapa, 1 colisor).
//   - No PRIMEIRO golpe ele vira uma grade de cubinhos (voxels, ~1 m) só na memória.
//   - Cada golpe apaga só os cubinhos dentro da esfera do impacto (cratera com borda irregular).
//   - Pedacinhos soltos no ar (ilhas pequenas) caem; o resto do prédio fica de pé.
//   - Colisão: os cubinhos que sobram viram poucas caixas grandes (mescladas), com base e topo:
//     dá para entrar no buraco, subir no que sobrou e passar por baixo de vãos.
//   - O navegador redesenha só esse objeto (malha com faces mescladas, só a casca visível).
//   - Determinístico: o servidor manda { id, x, y, z, r } e todos cavam igual.
//
//   const carver = createMapCarver({ colliders })
//   carver.setObjects(lista)            mapa mudou (zera tudo)
//   carver.hit(centro, raio, opções)    golpe em área (poderes, quedas, batidas)
//   carver.carve(id, x, y, z, r)        cava direto (rede)
//   carver.update(dt)                   aplica colisões/visual pendentes, reconstrói com o tempo
//   carver.restore(id) · restoreAll()   volta ao original
//   carver.netState() · applyNet(ev)    multiplayer (eventos 'mc' cavar, 'mr' reconstruir, 'mcs' estado)
//   carver.eat(centro, raio)            buraco negro: some na hora tudo que a esfera encosta (sem destroços)
//   carver.plowAt(x, y, z, r)           corpo arremessado atravessando: cava e devolve o volume (m³) quebrado
//   carver.canPlow(id, vel) · flush()   pode atravessar este objeto nessa velocidade? · aplica colisões já
//   hooks: onDirty(estado) · onRestore(id) · onCarve(estado, info) · onEvent(ev)
//
// Prédios ocos (interior): o prédio INTEIRO continua uma caixa maciça (1 colisor, na malha junta: custo
// zero). Só quando quebra pela primeira vez a grade dele nasce oca: paredes de 1 cubinho, lajes a cada
// andar e o telhado. Pelo buraco se vê (e se entra) num interior simples, sem custo extra até lá.
// ---------------------------------------------------------------------------

export const CARVE_DEFAULTS = {
  enabled: true,
  cell: 1.0,          // tamanho do cubinho (m) — menor = buracos mais detalhados (mais memória/tempo)
  radiusMul: 1.0,     // tamanho das crateras
  maxRadius: 4.5,     // cratera máxima por golpe (m)
  minRadius: 0.7,     // golpes menores que isso não quebram nada
  minHeight: 0.35,    // objetos mais baixos (ruas, calçadas, faixas) não quebram
  looseMax: 150,      // pedaços soltos no ar até este número de cubinhos caem
  regen: 240,         // segundos sem apanhar até o objeto se reconstruir (0 = nunca)
  debris: true,       // pedaços voando (só no navegador)
  debrisMax: 26,      // pedaços por golpe
  debrisLife: 7,      // segundos até o pedaço sumir
  blastDebris: 1,     // explosões: quantidade de pedaços (x)
  blastSpeed: 1,      // explosões: velocidade com que os pedaços são lançados (x)
  blastDepth: 0.8,    // explosões: esfera destruída por dentro do prédio (x raio da explosão; 0 = só a fachada)
  blastMaxRadius: 32, //   maior esfera destruída por uma explosão (m)
  blastLoose: 2500,   //   explosões: pedaços soltos até este número de cubinhos desabam (andares em cima do buraco)
  blastFollow: 0.8,   //   destroços seguem a velocidade do poder que bateu (x; lança, bola de fogo...)
  chunkMax: 5,        // maior lado de um pedaço arrancado inteiro (tornado/buraco negro, m)
  wholeMaxSide: 8,    // tornado/buraco negro: só sai inteiro o que tem o maior lado até isso (m) · prédio é arrancado em pedaços
  waveDepth: 1.6,     // rajadas/ondas: profundidade da faixa quebrada na face atingida (m)
  waveSpread: 0.3,    //   quanto a faixa de altura abre com a distância (m por m)
  waveMax: 220,       //   crateras no máximo por passo da onda (desempenho)
  interior: true,     // prédios (caixas com janelas) são ocos por dentro: paredes, lajes e telhado
  floorH: 3.2,        //   altura de cada andar (m)
  breakSpeed: 40,     // arremessado contra a parede acima disso (m/s) atravessa destruindo
  plowRadius: 1.25,   //   largura do túnel que o corpo abre (raio, m; cresce até 2x com a velocidade)
  plowLoss: 16,       //   velocidade perdida por metro de parede atravessada (m/s)
  plowStop: 16,       //   abaixo disso ele para de atravessar
  damaged: 0,         // (só leitura) objetos danificados
  colliders: 0,       // (só leitura) caixas de colisão dos danificados
};
export const CARVE_READONLY = ['damaged', 'colliders'];

const SHAPED = new Set(['box', 'floor', 'cylinder', 'sphere', 'ramp']);
const MAX_AXIS = 96, MAX_CELLS = 140000, GRID = 32;
const r2 = (v) => Math.round(v * 100) / 100;
// ruído fixo por cubinho (borda irregular, igual em todos os computadores)
function hash3(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function canCarve(o, s = CARVE_DEFAULTS) {
  if (o.y < -0.3) return false; // subsolo e fundação não quebram
  if (guardedObject(o)) return false; // a torre principal não quebra (campo de força)
  return SHAPED.has(o.type) && o.h >= s.minHeight && Math.min(o.w, o.d) >= 0.2;
}
// oco por dentro? (o.hollow no objeto força sim/não; senão: caixa com janelas grande o bastante)
export function isHollow(o, s = CARVE_DEFAULTS) {
  if (o.type !== 'box' || o.hollow === false || !s.interior) return false;
  return o.hollow === true || (['janelas', 'vidro', 'vidro-azul', 'vidro-azul-v', 'torre', 'podio'].includes(o.look) && Math.min(o.w, o.d) >= 4 && o.h >= 2.8);
}

// grade de cubinhos de um objeto (criada no primeiro golpe)
function makeState(o, s) {
  const cell = Math.max(0.25, +s.cell || 1);
  const n = (len, c = cell) => Math.max(1, Math.min(MAX_AXIS, Math.round(len / c)));
  const hollow = isHollow(o, s);
  // oco: a altura do cubinho acompanha o andar (k cubinhos por andar: 1 de laje + o vão)
  const fh = Math.max(1.5, +s.floorH || 3.2), k = Math.max(3, Math.round(fh / (cell * 0.8)));
  let nx = n(o.w), ny = hollow ? n(o.h, fh / k) : n(o.h), nz = n(o.d);
  while (nx * ny * nz > MAX_CELLS) { nx = Math.max(1, Math.round(nx * 0.85)); ny = Math.max(1, Math.round(ny * 0.85)); nz = Math.max(1, Math.round(nz * 0.85)); }
  const total = nx * ny * nz, orig = new Uint8Array(total);
  let count = 0;
  for (let iy = 0; iy < ny; iy++) for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const u = (ix + 0.5) / nx - 0.5, v = (iy + 0.5) / ny, w = (iz + 0.5) / nz - 0.5;
    let inside = true;
    if (o.type === 'cylinder') inside = u * u + w * w <= 0.25;
    else if (o.type === 'sphere') inside = u * u + (v - 0.5) * (v - 0.5) + w * w <= 0.25;
    else if (o.type === 'ramp') inside = v <= w + 0.5;
    else if (hollow) {
      // paredes por fora, laje a cada andar (sem laje no térreo: o piso é o chão) e telhado
      const sy = o.h / ny, wall = ix === 0 || iz === 0 || ix === nx - 1 || iz === nz - 1;
      const slab = iy === ny - 1 || (iy > 0 && Math.floor((iy * sy + 1e-3) / fh) !== Math.floor(((iy - 1) * sy + 1e-3) / fh));
      inside = wall || slab;
    }
    if (inside) { orig[ix + nx * (iz + nz * iy)] = 1; count++; }
  }
  const rot = (o.ry * Math.PI) / 180;
  return { id: o.id, o, nx, ny, nz, sx: o.w / nx, sy: o.h / ny, sz: o.d / nz, orig, cells: orig.slice(), count, total: count,
    base: terrainHeight(o.x, o.z) + o.y, cos: Math.cos(rot), sin: Math.sin(rot), rot, last: 0, log: [], mark: null, stamp: 0, version: 0, hollow };
}

// mundo → local do objeto (origem no meio da base)
function toLocal(st, x, y, z, out) {
  const dx = x - st.o.x, dz = z - st.o.z;
  out.x = dx * st.cos - dz * st.sin; out.z = dx * st.sin + dz * st.cos; out.y = y - st.base;
  return out;
}
export function cellCenterWorld(st, i, out) {
  const ix = i % st.nx, iz = Math.floor(i / st.nx) % st.nz, iy = Math.floor(i / (st.nx * st.nz));
  const lx = -st.o.w / 2 + (ix + 0.5) * st.sx, lz = -st.o.d / 2 + (iz + 0.5) * st.sz;
  out.x = st.o.x + lx * st.cos + lz * st.sin; out.z = st.o.z - lx * st.sin + lz * st.cos; out.y = st.base + (iy + 0.5) * st.sy;
  return out;
}

// cubinhos que sobram → caixas grandes (sobe primeiro: colunas altas, depois x, depois z)
export function mergeBoxes(st) {
  const { nx, ny, nz, cells } = st, used = new Uint8Array(cells.length), out = [];
  const free = (x, y, z) => { const i = x + nx * (z + nz * y); return cells[i] && !used[i]; };
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) for (let iy = 0; iy < ny; iy++) {
    if (!free(ix, iy, iz)) continue;
    let y1 = iy; while (y1 + 1 < ny && free(ix, y1 + 1, iz)) y1++;
    let x1 = ix;
    grow: while (x1 + 1 < nx) { for (let y = iy; y <= y1; y++) if (!free(x1 + 1, y, iz)) break grow; x1++; }
    let z1 = iz;
    growz: while (z1 + 1 < nz) { for (let y = iy; y <= y1; y++) for (let x = ix; x <= x1; x++) if (!free(x, y, z1 + 1)) break growz; z1++; }
    for (let y = iy; y <= y1; y++) for (let z = iz; z <= z1; z++) for (let x = ix; x <= x1; x++) used[x + nx * (z + nz * y)] = 1;
    out.push(ix, x1, iy, y1, iz, z1);
  }
  return out;
}

function collidersOf(st) {
  if (shapeOf(st.o) === 'none') return [];
  const b = mergeBoxes(st), list = [], o = st.o;
  for (let k = 0; k < b.length; k += 6) {
    const [x0, x1, y0, y1, z0, z1] = b.slice(k, k + 6);
    const lx = -o.w / 2 + ((x0 + x1 + 1) / 2) * st.sx, lz = -o.d / 2 + ((z0 + z1 + 1) / 2) * st.sz;
    const x = o.x + lx * st.cos + lz * st.sin, z = o.z - lx * st.sin + lz * st.cos, g = terrainHeight(x, z);
    const bottom = st.base + y0 * st.sy, top = st.base + (y1 + 1) * st.sy;
    list.push({ type: 'box', x, z, hx: ((x1 - x0 + 1) * st.sx) / 2, hz: ((z1 - z0 + 1) * st.sz) / 2, rot: st.rot,
      h: top - g, hh: top - bottom, lift: Math.max(0, bottom - g), mapObj: o.id, carved: true });
  }
  return list;
}

// força da sucção por distância (tornado, buraco negro): f = 1 colado no centro .. 0 na borda do alcance
//   prof = { near: força colado, far: força na borda, curve: 1 = cai em linha reta, 2+ = só forte bem perto, <1 = forte até longe }
export function suctionForce(prof, f) {
  const c = Math.max(0.05, prof.curve ?? 1.5);
  return prof.far + (prof.near - prof.far) * Math.pow(Math.max(0, Math.min(1, f)), c);
}

export function createMapCarver({ colliders, settings = null, remote = false } = {}) {
  const S = settings || { ...CARVE_DEFAULTS };
  const hooks = { onDirty: null, onRestore: null, onCarve: null, onEvent: null };
  let boxes = 0; // caixas de colisão dos danificados
  let objects = [], byId = new Map(), grid = new Map(), time = 0;
  const states = new Map(), dirty = new Set(), pending = [];
  const _l = { x: 0, y: 0, z: 0 };

  function setObjects(list) {
    for (const id of [...states.keys()]) restore(id, { silent: true, colliders: false });
    objects = list || []; byId = new Map(); grid = new Map();
    for (const o of objects) {
      byId.set(o.id, o);
      if (!canCarve(o, S)) continue;
      const r = Math.hypot(o.w, o.d) / 2;
      for (let i = Math.floor((o.x - r) / GRID); i <= Math.floor((o.x + r) / GRID); i++)
        for (let j = Math.floor((o.z - r) / GRID); j <= Math.floor((o.z + r) / GRID); j++) {
          const k = i * 100003 + j; let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(o);
        }
    }
    // eventos que chegaram antes do mapa (multiplayer)
    const p = pending.splice(0);
    for (const ev of p) applyNet(ev);
  }

  // apaga cubinhos numa esfera; devolve quantos (e guarda os apagados para os destroços)
  function carve(id, x, y, z, r, { emit = true, mode = 0, vel = null } = {}) {
    const o = byId.get(id);
    if (!o || !canCarve(o, S) || !(r > 0)) return 0;
    let st = states.get(id);
    const fresh = !st;
    if (fresh) st = makeState(o, S);
    const { nx, ny, nz, sx, sy, sz, cells } = st;
    toLocal(st, x, y, z, _l);
    const fx = _l.x + o.w / 2, fz = _l.z + o.d / 2, fy = _l.y, rr = r * 1.15;
    const x0 = Math.max(0, Math.floor((fx - rr) / sx)), x1 = Math.min(nx - 1, Math.floor((fx + rr) / sx));
    const y0 = Math.max(0, Math.floor((fy - rr) / sy)), y1 = Math.min(ny - 1, Math.floor((fy + rr) / sy));
    const z0 = Math.max(0, Math.floor((fz - rr) / sz)), z1 = Math.min(nz - 1, Math.floor((fz + rr) / sz));
    const removed = [];
    for (let iy = y0; iy <= y1; iy++) for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const i = ix + nx * (iz + nz * iy);
      if (!cells[i]) continue;
      const dx = (ix + 0.5) * sx - fx, dy = (iy + 0.5) * sy - fy, dz = (iz + 0.5) * sz - fz;
      const re = r * (0.8 + 0.35 * hash3(ix, iy, iz)); // borda irregular
      if (dx * dx + dy * dy + dz * dz > re * re) continue;
      cells[i] = 0; removed.push(i);
    }
    if (!removed.length) return 0;
    // peça pronta (poste, carro, árvore...): quebra inteira de uma vez
    if (isProp(o)) for (let i = 0; i < cells.length; i++) if (cells[i]) { cells[i] = 0; removed.push(i); }
    if (fresh) states.set(id, st);
    st.count -= removed.length;
    const loose = dropLoose(st, x0, x1, y0, y1, z0, z1, mode === MODE_BLAST ? Math.max(S.looseMax | 0, S.blastLoose | 0) : S.looseMax | 0);
    st.last = time; st.version++;
    st.log.push(r2(x), r2(y), r2(z), r2(r));
    dirty.add(id);
    hooks.onCarve?.(st, { x, y, z, r, removed, loose, mode, vel });
    // velocidade do poder vai junto (os outros veem os destroços indo para o mesmo lado)
    const vv = vel && Number.isFinite(vel.x) ? [Math.round(vel.x), Math.round(vel.y), Math.round(vel.z)] : null;
    if (emit && !remote) hooks.onEvent?.({ k: 'mc', i: id, c: vv ? [r2(x), r2(y), r2(z), r2(r), mode, ...vv] : mode ? [r2(x), r2(y), r2(z), r2(r), mode] : [r2(x), r2(y), r2(z), r2(r)] });
    return removed.length;
  }

  // ilhas pequenas soltas no ar perto da cratera caem (busca limitada: barata)
  function dropLoose(st, x0, x1, y0, y1, z0, z1, max = S.looseMax | 0) {
    const out = [];
    if (max <= 0) return out;
    const { nx, ny, nz, cells } = st;
    if (!st.mark || st.mark.length !== cells.length) st.mark = new Uint32Array(cells.length);
    const mark = st.mark, stack = [], comp = [], startTag = st.stamp + 1;
    x0 = Math.max(0, x0 - 1); x1 = Math.min(nx - 1, x1 + 1); y0 = Math.max(0, y0 - 1); y1 = Math.min(ny - 1, y1 + 1); z0 = Math.max(0, z0 - 1); z1 = Math.min(nz - 1, z1 + 1);
    for (let iy = y0; iy <= y1; iy++) for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const s0 = ix + nx * (iz + nz * iy);
      if (!cells[s0] || mark[s0] >= startTag) continue; // já visto nesta cratera
      const tag = ++st.stamp; // nova busca a partir deste cubinho
      stack.length = 0; comp.length = 0; stack.push(s0); mark[s0] = tag;
      let anchored = false;
      while (stack.length) {
        const i = stack.pop(); comp.push(i);
        const y = Math.floor(i / (nx * nz)), rem = i - y * nx * nz, z = Math.floor(rem / nx), x = rem - z * nx;
        if (y === 0 || comp.length > max) { anchored = true; break; }
        const nb = [x > 0 ? i - 1 : -1, x < nx - 1 ? i + 1 : -1, z > 0 ? i - nx : -1, z < nz - 1 ? i + nx : -1, y > 0 ? i - nx * nz : -1, y < ny - 1 ? i + nx * nz : -1];
        for (const j of nb) if (j >= 0 && cells[j] && mark[j] !== tag) { mark[j] = tag; stack.push(j); }
      }
      if (anchored) continue;
      for (const i of comp) { cells[i] = 0; out.push(i); }
      st.count -= comp.length;
    }
    return out;
  }

  // golpe em área: acha os objetos no alcance e cava no ponto deles mais perto do centro
  function hit(center, radius, { dir = null, coneCos = -2, minR = 0, power = 1, wave = false, vTol = Infinity, reach = 0, blast = false, vel = null } = {}) {
    if (!S.enabled || remote || !(radius > 0) || !center) return 0;
    if (wave) return sweep(center, radius, minR, { dir, coneCos, power, vTol, reach: reach || radius });
    const cy = center.y ?? terrainHeight(center.x, center.z) + 1;
    const R = radius + 2, seen = new Set();
    let n = 0;
    for (let i = Math.floor((center.x - R) / GRID); i <= Math.floor((center.x + R) / GRID); i++)
      for (let j = Math.floor((center.z - R) / GRID); j <= Math.floor((center.z + R) / GRID); j++) {
        for (const o of grid.get(i * 100003 + j) || []) {
          if (seen.has(o)) continue; seen.add(o);
          const st = states.get(o.id) || { o, cos: Math.cos((o.ry * Math.PI) / 180), sin: Math.sin((o.ry * Math.PI) / 180), base: terrainHeight(o.x, o.z) + o.y };
          toLocal(st, center.x, cy, center.z, _l);
          const qx = Math.max(-o.w / 2, Math.min(o.w / 2, _l.x)), qy = Math.max(0, Math.min(o.h, _l.y)), qz = Math.max(-o.d / 2, Math.min(o.d / 2, _l.z));
          const d = Math.hypot(_l.x - qx, _l.y - qy, _l.z - qz);
          if (d > radius) continue;
          if (minR > 0 && d + Math.hypot(o.w, o.h, o.d) < minR) continue; // anel que já passou
          // ponto no mundo
          const wx = st.o.x + qx * st.cos + qz * st.sin, wz = st.o.z - qx * st.sin + qz * st.cos, wy = st.base + qy;
          if (dir && coneCos > -1.5) {
            const ex = wx - center.x, ez = wz - center.z, el = Math.hypot(ex, ez);
            if (el > 2 && (ex * dir.x + ez * dir.z) / el < coneCos - 0.1) continue;
          }
          const k = 1 - 0.55 * (d / Math.max(radius, 0.01));
          const pw = Math.min(1.5, Math.max(0.4, power));
          const rc = Math.min(S.maxRadius, Math.max(radius * 0.45, 1.2)) * S.radiusMul * k * pw;
          // explosão grande: destrói POR DENTRO (esfera do tamanho da explosão a partir do centro dela),
          // não só a fachada; o que fica solto em cima do buraco desaba (blastLoose)
          if (blast && S.blastDepth > 0) {
            const rb = Math.min(S.blastMaxRadius, radius * S.blastDepth * S.radiusMul * pw);
            if (rb > d + Math.max(1, rc * 0.5)) {
              if (carve(o.id, center.x, cy, center.z, rb, { mode: MODE_BLAST, vel })) n++;
              continue;
            }
          }
          if (rc < S.minRadius) continue;
          // golpe contínuo no mesmo lugar (aura, raio): não repete à toa
          const ls = states.get(o.id)?.prev;
          if (ls && time - ls.t < 0.4 && Math.hypot(ls.x - wx, ls.y - wy, ls.z - wz) < rc * 0.35 && rc <= ls.r * 1.05) continue;
          if (carve(o.id, wx, wy, wz, rc, blast ? { mode: MODE_BLAST, vel } : { vel })) { n++; const s2 = states.get(o.id); if (s2) s2.prev = { x: wx, y: wy, z: wz, r: rc, t: time }; }
        }
      }
    return n;
  }

  // ---------- onda (rajada, onda de choque) ----------
  // Raios horizontais saem do centro; onde a frente da onda (entre minR e radius) cruza a face de um
  // objeto, quebra uma faixa da superfície ali. Resultado: estrago contínuo em todo o alcance, só na
  // parte virada para quem golpeou e só dentro do cone/faixa de altura — nada aleatório.
  const MODE_FEW = 1, MODE_CHUNK = 2, MODE_BLAST = 3, MODE_EAT = 4; // 3 explosão (destroços voando longe) · 4 engolido (some)
  function sweep(center, radius, minR, { dir, coneCos, power, vTol, reach }) {
    const cy = center.y ?? terrainHeight(center.x, center.z) + 1;
    const half = dir && coneCos > -1.5 ? Math.acos(Math.max(-1, Math.min(1, coneCos))) : Math.PI;
    const baseA = dir ? Math.atan2(dir.x, dir.z) : 0;
    const R = radius + 2, seen = new Set();
    let n = 0, budget = S.waveMax | 0;
    for (let i = Math.floor((center.x - R) / GRID); i <= Math.floor((center.x + R) / GRID); i++)
      for (let j = Math.floor((center.z - R) / GRID); j <= Math.floor((center.z + R) / GRID); j++)
        for (const o of grid.get(i * 100003 + j) || []) {
          if (seen.has(o) || budget <= 0) continue; seen.add(o);
          const st = states.get(o.id) || { o, cos: Math.cos((o.ry * Math.PI) / 180), sin: Math.sin((o.ry * Math.PI) / 180), base: terrainHeight(o.x, o.z) + o.y };
          toLocal(st, center.x, cy, center.z, _l);
          const lx = _l.x, lz = _l.z, hw = o.w / 2, hd = o.d / 2;
          // a frente desta vez cruza o objeto? (distância horizontal mais perto e mais longe)
          const near = Math.hypot(Math.max(0, Math.abs(lx) - hw), Math.max(0, Math.abs(lz) - hd));
          const far = Math.hypot(Math.abs(lx) + hw, Math.abs(lz) + hd);
          if (near > radius || far < minR || near < 0.05) continue; // dentro do objeto: não quebra de dentro
          const dk = Math.min(1, near / Math.max(reach, 0.01));
          const rc = Math.min(S.maxRadius, S.waveDepth * S.radiusMul * (1 - 0.5 * dk) * Math.min(1.6, Math.max(0.5, power)));
          if (rc < S.minRadius) continue;
          const stepL = Math.max(0.8, rc * 1.1);
          // faixa de altura da rajada (abre um pouco com a distância)
          const band = Math.min(vTol, 2.5 + near * S.waveSpread);
          const y0 = Math.max(0, cy - st.base - Math.min(band, 1.5)), y1 = Math.min(o.h, cy - st.base + band);
          if (y1 <= y0) continue;
          // ângulos (no mundo) dos 4 cantos: o pedaço do leque que vê o objeto
          let aMin = Infinity, aMax = -Infinity;
          for (const [qx, qz] of [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd]]) {
            const wx = o.x + qx * st.cos + qz * st.sin - center.x, wz = o.z - qx * st.sin + qz * st.cos - center.z;
            let a = Math.atan2(wx, wz) - baseA;
            a = Math.atan2(Math.sin(a), Math.cos(a));
            aMin = Math.min(aMin, a); aMax = Math.max(aMax, a);
          }
          if (aMax - aMin > Math.PI) { aMin = -Math.PI; aMax = Math.PI; } // atrás do centro (raro): o leque todo
          aMin = Math.max(aMin, -half); aMax = Math.min(aMax, half);
          if (aMax < aMin) continue;
          const dA = stepL / Math.max(near, 1);
          for (let a = aMin + dA * 0.5 * hash3(n, 7, 3); a <= aMax && budget > 0; a += dA) {
            const wa = baseA + a, dxw = Math.sin(wa), dzw = Math.cos(wa);
            // direção no local do objeto
            const ux = dxw * st.cos - dzw * st.sin, uz = dxw * st.sin + dzw * st.cos;
            // entrada do raio na caixa (teste de lajes 2D)
            let t0 = 0, t1 = Infinity;
            for (const [p, u, h] of [[lx, ux, hw], [lz, uz, hd]]) {
              if (Math.abs(u) < 1e-6) { if (Math.abs(p) > h) { t0 = Infinity; break; } continue; }
              let ta = (-h - p) / u, tb = (h - p) / u; if (ta > tb) { const q = ta; ta = tb; tb = q; }
              t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
            }
            if (!(t0 <= t1) || t0 < minR || t0 >= radius) continue; // a frente ainda não chegou ou já passou
            const d = t0 + rc * 0.35;
            const px = center.x + dxw * d, pz = center.z + dzw * d;
            for (let y = y0 + stepL * 0.5; y <= y1 && budget > 0; y += stepL) {
              budget--;
              if (carve(o.id, px, st.base + y, pz, rc * (0.85 + 0.3 * hash3(Math.round(px), Math.round(y), Math.round(pz))), { mode: MODE_FEW })) n++;
            }
          }
        }
    return n;
  }

  // ---------- arrancar pedaços (tornado, buraco negro) ----------
  // n pedaços de raio r arrancados dos objetos no alcance (esfera em volta de center, ou cilindro com
  // height). Mira a parte do objeto mais perto de um ponto sorteado; se ali já está vazio, entra mais
  // fundo. Objetos pequenos (volume <= whole m³) saem INTEIROS. Os pedaços nascem soltos para quem puxa.
  // perto do centro = muito mais fácil: escolhe mais os objetos perto (peso f²), arranca pedaços maiores
  // (r × (0.6 + near × f)), solta objetos inteiros maiores e puxa pelo lado virado para o centro.
  // prof (opcional): força por distância { near: colado, far: na borda, curve } (ver suctionForce)
  // distância horizontal (m) do objeto quebrável mais perto, até radius (senão Infinity)
  function nearest(center, radius) {
    if (!S.enabled || !(radius > 0)) return Infinity;
    let best = Infinity; const R = radius + 2, seen = new Set();
    for (let i = Math.floor((center.x - R) / GRID); i <= Math.floor((center.x + R) / GRID); i++)
      for (let j = Math.floor((center.z - R) / GRID); j <= Math.floor((center.z + R) / GRID); j++)
        for (const o of grid.get(i * 100003 + j) || []) {
          if (seen.has(o)) continue; seen.add(o);
          const st0 = states.get(o.id);
          if (st0 && st0.count <= 0) continue;
          const cos = Math.cos((o.ry * Math.PI) / 180), sin = Math.sin((o.ry * Math.PI) / 180);
          const dx = center.x - o.x, dz = center.z - o.z;
          const lx = dx * cos - dz * sin, lz = dx * sin + dz * cos;
          const d = Math.hypot(lx - Math.max(-o.w / 2, Math.min(o.w / 2, lx)), lz - Math.max(-o.d / 2, Math.min(o.d / 2, lz)));
          if (d < best) best = d;
        }
    return best <= radius ? best : Infinity;
  }

  function rip(center, radius, { n = 1, r = 1.5, height = 0, whole = 0, near = 1.4, prof = null } = {}) {
    if (!S.enabled || remote || !(radius > 0) || n <= 0) return 0;
    const F = (f) => (prof ? suctionForce(prof, f) : 0.1 + 1.5 * f * f);
    const Fmax = prof ? Math.max(prof.near, prof.far, 0.01) : 1.6;
    const R = radius + 2, list = [], seen = new Set();
    for (let i = Math.floor((center.x - R) / GRID); i <= Math.floor((center.x + R) / GRID); i++)
      for (let j = Math.floor((center.z - R) / GRID); j <= Math.floor((center.z + R) / GRID); j++)
        for (const o of grid.get(i * 100003 + j) || []) {
          if (seen.has(o)) continue; seen.add(o);
          const st0 = states.get(o.id);
          if (st0 && st0.count <= 0) continue;
          const st = st0 || { o, cos: Math.cos((o.ry * Math.PI) / 180), sin: Math.sin((o.ry * Math.PI) / 180), base: terrainHeight(o.x, o.z) + o.y };
          toLocal(st, center.x, center.y, center.z, _l);
          const qx = Math.max(-o.w / 2, Math.min(o.w / 2, _l.x)), qz = Math.max(-o.d / 2, Math.min(o.d / 2, _l.z));
          const qy = Math.max(0, Math.min(o.h, height ? 0 : _l.y));
          const d = height ? Math.hypot(_l.x - qx, _l.z - qz) : Math.hypot(_l.x - qx, _l.y - qy, _l.z - qz);
          if (d > radius || (height && st.base > center.y + height)) continue;
          list.push({ o, st, d });
        }
    if (!list.length) return 0;
    let got = 0, vol = 0;
    for (let k = 0; k < n; k++) {
      // mais perto = mais chance
      let pick = null, best = -1;
      for (const it of list) { const f = Math.max(0, 1 - it.d / (radius + 1)); const w = Math.random() * (0.05 + F(f)); if (w > best) { best = w; pick = it; } }
      const { o, st } = pick, f = Math.max(0, 1 - pick.d / (radius + 1));
      const fk = F(f) / Fmax; // 0..1: força aqui em relação à força colado
      const rr0 = r * (0.6 + near * (prof ? fk : f));
      if ((vol += rr0 * rr0 * rr0) > 2600 && got > 0) break; // limite de trabalho por chamada
      // objeto pequeno sai inteiro (perto do centro um pouco maior; prédio grande nunca: é arrancado em pedaços)
      if (whole > 0 && o.w * o.h * o.d <= whole * (1 + f) && Math.max(o.w, o.h, o.d) <= (S.wholeMaxSide ?? 8)) {
        if (carve(o.id, o.x, st.base + o.h / 2, o.z, Math.hypot(o.w, o.h, o.d) / 2 + 0.5, { mode: MODE_CHUNK })) got++;
        list.splice(list.indexOf(pick), 1); if (!list.length) break;
        continue;
      }
      // ponto sorteado no alcance → o ponto do objeto mais perto dele
      // cilindro (tornado): sorteia em toda a parte do objeto que está dentro da altura (do pé ao topo, por igual)
      let sy;
      if (height) { const y0 = Math.max(center.y, st.base), y1 = Math.min(center.y + height, st.base + o.h); sy = y0 + Math.random() * Math.max(0, y1 - y0); }
      else sy = center.y + (Math.random() - 0.5) * radius;
      if (Math.random() < 0.65) {
        // lado do objeto virado para o centro (com um pouco de sorteio): o prédio vai sendo comido de fora para dentro
        toLocal(st, center.x, sy, center.z, _l);
        _l.x += (Math.random() - 0.5) * rr0 * 2; _l.z += (Math.random() - 0.5) * rr0 * 2;
        if (!height) _l.y += (Math.random() - 0.5) * rr0 * 2;
      } else {
        const a = Math.random() * Math.PI * 2, rr = Math.pow(Math.random(), 1.6) * radius; // mais perto = mais chance
        toLocal(st, center.x + Math.sin(a) * rr, sy, center.z + Math.cos(a) * rr, _l);
      }
      let lx = Math.max(-o.w / 2, Math.min(o.w / 2, _l.x)), ly = Math.max(0, Math.min(o.h, _l.y)), lz = Math.max(-o.d / 2, Math.min(o.d / 2, _l.z));
      for (let tries = 0; tries < 4; tries++) {
        const wx = o.x + lx * st.cos + lz * st.sin, wz = o.z - lx * st.sin + lz * st.cos;
        if (carve(o.id, wx, st.base + ly, wz, rr0, { mode: MODE_CHUNK })) { got++; break; }
        // já vazio aqui (buraco ou interior): um passo para dentro do objeto
        const cx = -lx, cy = o.h / 2 - ly, cz = -lz, cl = Math.hypot(cx, cy, cz) || 1;
        lx += cx / cl * rr0; ly += cy / cl * rr0; lz += cz / cl * rr0;
      }
    }
    return got;
  }

  // ---------- engolir (buraco negro) ----------
  // Tudo de qualquer objeto dentro da esfera some na hora (sem destroços nem poeira; ilhas soltas caem e
  // são puxadas). Barato: só os objetos da grade perto e só os cubinhos da caixa da esfera.
  function eat(center, r) {
    if (!S.enabled || remote || !(r > 0.3)) return 0;
    const R = r + 1, seen = new Set();
    let n = 0;
    for (let i = Math.floor((center.x - R) / GRID); i <= Math.floor((center.x + R) / GRID); i++)
      for (let j = Math.floor((center.z - R) / GRID); j <= Math.floor((center.z + R) / GRID); j++)
        for (const o of grid.get(i * 100003 + j) || []) {
          if (seen.has(o)) continue; seen.add(o);
          const st0 = states.get(o.id);
          if (st0 && st0.count <= 0) continue;
          const st = st0 || { o, cos: Math.cos((o.ry * Math.PI) / 180), sin: Math.sin((o.ry * Math.PI) / 180), base: terrainHeight(o.x, o.z) + o.y };
          toLocal(st, center.x, center.y, center.z, _l);
          const qx = Math.max(-o.w / 2, Math.min(o.w / 2, _l.x)), qy = Math.max(0, Math.min(o.h, _l.y)), qz = Math.max(-o.d / 2, Math.min(o.d / 2, _l.z));
          if (Math.hypot(_l.x - qx, _l.y - qy, _l.z - qz) > r) continue;
          // mesma cratera de antes (o buraco parado): não refaz
          const ls = st0?.prevEat;
          if (ls && Math.hypot(ls.x - center.x, ls.y - center.y, ls.z - center.z) < 0.25 && r <= ls.r + 0.05) continue;
          if (carve(o.id, center.x, center.y, center.z, r / 0.8, { mode: MODE_EAT })) n++; // /0.8: a borda irregular nunca fica aquém de r
          const s2 = states.get(o.id); if (s2) s2.prevEat = { x: center.x, y: center.y, z: center.z, r };
        }
    return n;
  }

  // corpo arremessado atravessando: cava uma esfera em tudo que ela toca; devolve o volume quebrado (m³)
  function plowAt(x, y, z, r) {
    if (!S.enabled || remote) return 0;
    let vol = 0;
    const R = r + 1, seen = new Set();
    for (let i = Math.floor((x - R) / GRID); i <= Math.floor((x + R) / GRID); i++)
      for (let j = Math.floor((z - R) / GRID); j <= Math.floor((z + R) / GRID); j++)
        for (const o of grid.get(i * 100003 + j) || []) {
          if (seen.has(o)) continue; seen.add(o);
          const st = states.get(o.id) || { o, cos: Math.cos((o.ry * Math.PI) / 180), sin: Math.sin((o.ry * Math.PI) / 180), base: terrainHeight(o.x, o.z) + o.y };
          toLocal(st, x, y, z, _l);
          if (Math.abs(_l.x) > o.w / 2 + r || Math.abs(_l.z) > o.d / 2 + r || _l.y < -r || _l.y > o.h + r) continue;
          const n = carve(o.id, x, y, z, r);
          if (n) { const s2 = states.get(o.id); vol += n * s2.sx * s2.sy * s2.sz; }
        }
    return vol;
  }
  // esse objeto pode ser atravessado por quem bate a essa velocidade (m/s)?
  function canPlow(id, vel) {
    // multiplayer (remote): o navegador só prevê o voo (não cava; o servidor cava e avisa)
    if (!S.enabled || !(vel >= S.breakSpeed)) return false;
    return breakable(id);
  }
  function breakable(id) { const o = byId.get(id); return !!o && canCarve(o, S); }
  // aplica já as colisões pendentes (quem atravessava parou: não pode ficar dentro da caixa velha)
  // por quadro: refaz os objetos quebrados até gastar budgetMs (pelo menos um); o resto fica para o próximo.
  // Uma explosão que pega vários prédios não trava mais o jogo num quadro só.
  function flushSome() {
    if (!dirty.size) return;
    const t0 = performance.now();
    for (const id of [...dirty]) {
      const st = states.get(id);
      dirty.delete(id);
      if (!st) continue;
      applyColliders(st); hooks.onDirty?.(st);
      dirty.delete(id);
      if (performance.now() - t0 > (S.budgetMs ?? 4)) break;
    }
  }
  function flush() {
    if (!dirty.size) return;
    for (const id of dirty) { const st = states.get(id); if (!st) continue; applyColliders(st); hooks.onDirty?.(st); }
    dirty.clear();
  }

  // troca os colisores de um objeto numa passada só (a lista tem milhares; a grade só muda onde ele está)
  function applyColliders(st) {
    const list = collidersOf(st);
    swapColliders(colliders, (c) => c.mapObj === st.id, list);
    boxes += list.length - (st.boxes || 0); st.boxes = list.length;
  }

  function restore(id, { silent = false, colliders: col = true } = {}) {
    const st = states.get(id);
    if (!st) return;
    states.delete(id); dirty.delete(id); boxes -= st.boxes || 0;
    if (col) {
      const o = byId.get(id);
      swapColliders(colliders, (c) => c.mapObj === id, o ? collidersFor(o) : []);
    }
    hooks.onRestore?.(id);
    if (!silent && !remote) hooks.onEvent?.({ k: 'mr', i: id });
  }
  function restoreAll() {
    for (const id of [...states.keys()]) restore(id, { silent: true });
    if (!remote) hooks.onEvent?.({ k: 'mr', i: '*' });
  }

  function update(dt) {
    time += dt;
    if (!remote && S.regen > 0) for (const st of states.values()) if (time - st.last > S.regen) restore(st.id);
    flushSome();
    S.damaged = states.size; S.colliders = boxes;
  }

  // ---------- rede ----------
  const netState = () => [...states.values()].map((st) => [st.id, st.log]);
  function applyNet(ev) {
    if (!ev) return;
    if (ev.k === 'mc') {
      if (!byId.has(ev.i)) { if (pending.length < 5000) pending.push(ev); return; }
      const c = ev.c || [];
      carve(ev.i, +c[0], +c[1], +c[2], +c[3], { emit: false, mode: +c[4] || 0, vel: c.length >= 8 ? { x: +c[5], y: +c[6], z: +c[7] } : null });
      const st = states.get(ev.i); if (st) st.last = time;
    } else if (ev.k === 'mr') {
      if (ev.i === '*') { for (const id of [...states.keys()]) restore(id, { silent: true }); pending.length = 0; }
      else restore(ev.i, { silent: true });
    } else if (ev.k === 'mcs') {
      // estado completo (quem acabou de entrar): refaz do zero
      for (const id of [...states.keys()]) restore(id, { silent: true });
      for (const [id, log] of ev.s || []) for (let k = 0; k + 3 < (log || []).length; k += 4) applyNet({ k: 'mc', i: id, c: log.slice(k, k + 4) });
    }
  }

  const api = { settings: S, hooks, states, setObjects, carve, hit, rip, nearest, eat, update, restore, restoreAll, netState, applyNet, plowAt, canPlow, breakable, flush,
    get remote() { return remote; }, setRemote(v) { remote = !!v; } };
  if (colliders) colliders._carver = api; // os corpos (player.js) acham o destruidor pela própria lista de colisores
  return api;
}
