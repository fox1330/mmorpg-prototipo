import { invalidate } from '../collision.js';
import { INT_PROPS, BECO_PROPS, CASA_PROPS, CAMPO_PROPS } from '../look/prop-size.js';
import { terrainHeight } from '../terrain.js';
import { normalizeTerrain } from '../world/terrain-edits.js';
import { LIFT_SIZE, normalizeStops, liftParts, setLifts } from '../world/lifts.js';

// ---------------------------------------------------------------------------
// Objetos do mapa (editor → Mapa → Editar no mundo): formato salvo, padrões e colisão.
// Arquivo puro (sem navegador): o servidor usa igual para as colisões no multiplayer.
//
// Arquivo: assets/map/map.json   { version: 1, objects: [ objeto, ... ] }
// Objeto:
//   id, name, type: 'box' | 'cylinder' | 'sphere' | 'ramp' | 'floor' | 'ground' | 'bag' | 'striker' | 'rival' | 'model' | 'lift'
//   elevador ('lift'): cabin e stops (andares e onde o jogador sai), ver src/world/lifts.js
//   x, z (m), y (base acima do chão, m), ry (giro, graus)
//   w, h, d: tamanho (m). Formas simples: o próprio tamanho. Modelo: tamanho da COLISÃO.
//   model (arquivo em assets/creatures/models/), size (altura do modelo, m)
//   color, grid (quadriculado de greybox), solid (bloqueia), shape: 'auto' | 'box' | 'circle' | 'none'
//   look: acabamento das formas simples ('' = liso · janelas · asfalto · calcada · grama · faixa · telhado · agua)
//   folder: pasta no editor ('' = sem pasta; 'Cidade/Prédios' = subpasta). Só organiza, não muda o jogo.
// Arquivo também guarda terrain (chão levantado, planificado, grama: src/world/terrain-edits.js) e folders: [caminhos] (para pastas vazias continuarem existindo).
// ---------------------------------------------------------------------------

export const MAP_TYPES = {
  box: { name: 'Caixa', icon: '⬛', w: 2, h: 2, d: 2, color: '#8f98a3' },
  cylinder: { name: 'Cilindro', icon: '🛢', w: 1.5, h: 3, d: 1.5, color: '#9aa38f' },
  sphere: { name: 'Esfera', icon: '⚪', w: 2, h: 2, d: 2, color: '#a3948f' },
  ramp: { name: 'Rampa', icon: '◿', w: 3, h: 1.5, d: 5, color: '#8f9aa3' },
  floor: { name: 'Chão / plataforma', icon: '▭', w: 6, h: 0.25, d: 6, color: '#7f8894' },
  ground: { name: 'Terra batida (sem grama)', icon: '🟫', w: 10, h: 0.05, d: 10, color: '#8a6f4d' }, // acompanha o relevo
  // equipamentos de treino: viram seres vivos que não morrem (src/training/)
  bag: { name: 'Saco de pancada', icon: '🥊', w: 0.6, h: 1.8, d: 0.6, color: '#9c3b2e' },
  striker: { name: 'Boneco que ataca', icon: '🤺', w: 0.7, h: 1.9, d: 0.7, color: '#46566b' },
  rival: { name: 'Adversário de treino', icon: '🥋', w: 1.8, h: 0.05, d: 1.8, color: '#b3261e' }, // lugar dele (só o primeiro do mapa vale)
  lift: { name: 'Elevador', icon: '🛗', ...LIFT_SIZE, color: '#a08a66' }, // andares e saída configuráveis (src/world/lifts.js)
  model: { name: 'Modelo importado', icon: '🧊', w: 2, h: 2, d: 2, color: '#ffffff' },
};
export const MAP_OBJECT_DEFAULTS = {
  id: '', name: '', type: 'box',
  x: 0, z: 0, y: 0, ry: 0,
  w: 2, h: 2, d: 2,
  model: '', size: 2,
  color: '#8f98a3', grid: true, solid: true, shape: 'auto',
  look: '', folder: '',
};
// acabamentos (desenhados em src/map/index.js)
export const MAP_LOOKS = { '': 'Liso', torre: 'Torre de bronze e vidro', podio: 'Pódio de pedra com janelões', vitrine: 'Vidro (de perto mostra o interior)',
  'int-parede': 'Interior: parede pintada', 'int-tabua': 'Interior: piso de tábuas', 'int-marmore': 'Interior: mármore', 'int-carpete': 'Interior: carpete', 'int-teto': 'Interior: teto', 'int-concreto': 'Interior: concreto', 'int-tijolo': 'Interior: tijolo', 'int-metal': 'Interior: metal', 'int-azulejo': 'Interior: azulejo', 'int-painel': 'Interior: painel de madeira',
  ...Object.fromEntries(Object.entries(INT_PROPS).map(([k, v]) => ['peca-' + k, 'Peça: ' + v[0]])), janelas: 'Prédio de pedra (lojas e janelas)', vidro: 'Prédio de vidro', 'vidro-azul': 'Vidro azul espelhado (vê de dentro)', 'vidro-azul-v': 'Vidro azul espelhado (lado trocado)', asfalto: 'Asfalto molhado', calcada: 'Calçada de granito', grama: 'Grama', faixa: 'Faixa tracejada', pintura: 'Tinta no asfalto', zebra: 'Faixa de pedestres (x)', zebra2: 'Faixa de pedestres (z)', telhado: 'Telhado (telhas)', agua: 'Água', pedra: 'Pedra', concreto: 'Concreto', madeira: 'Madeira', metal: 'Metal', fogo: 'Fogo (chama viva)', grafite: 'Pichação', tecido: 'Tecido', folhas: 'Cerca viva', letreiro: 'Letreiro (escreve o nome)',
  'peca-arvore': 'Peça: árvore', 'peca-arvore2': 'Peça: árvore menor', 'peca-arbusto': 'Peça: arbusto', 'peca-poste': 'Peça: poste com estandarte', 'peca-postinho': 'Peça: lampião', 'peca-carro': 'Peça: carro', 'peca-suv': 'Peça: carro alto', 'peca-taxi': 'Peça: táxi', 'peca-onibus': 'Peça: ônibus',
  'peca-ponto': 'Peça: ponto de ônibus', 'peca-baliza': 'Peça: balizador', 'peca-jardineira': 'Peça: jardineira', 'peca-canteiro': 'Peça: canteiro redondo', 'peca-banco': 'Peça: banco', 'peca-lixeira': 'Peça: lixeira', 'peca-semaforo': 'Peça: semáforo', 'peca-hidrante': 'Peça: hidrante', 'peca-banca': 'Peça: banca de feira', 'peca-arco': 'Peça: arco de pedra', 'peca-arco2': 'Peça: arco quebrado', 'peca-coluna': 'Peça: coluna em ruína', 'peca-pedra': 'Peça: rochedo', 'peca-estandarte': 'Peça: estandarte de madeira', 'peca-lenha': 'Peça: pilha de lenha', 'peca-carroca': 'Peça: carroça',
  'peca-ar': 'Peça: ar-condicionado (parede)', 'peca-escada': 'Peça: escada de incêndio (parede)', 'peca-sacada': 'Peça: sacada (parede)', 'peca-toldo': 'Peça: toldo listrado (parede)', 'peca-placa': 'Peça: placa cruz (parede)', 'peca-placa2': 'Peça: placa café (parede)', 'peca-placa3': 'Peça: letreiro alto (parede)', 'peca-mesa': 'Peça: mesa de café', 'peca-bicicletas': 'Peça: bicicletas', 'peca-jornal': 'Peça: banca de jornal', 'peca-correio': 'Peça: caixa de correio', 'peca-vaso': 'Peça: vaso de planta', 'peca-sacos': 'Peça: sacos de lixo', 'peca-outdoor': 'Peça: painel no telhado',
  tijolinho: 'Bloco cerâmico sem reboco', rebocado: 'Reboco gasto com tijolo aparecendo', zinco: 'Telha de zinco enferrujada', paralelo: 'Paralelepípedo', mosaico: 'Calçada portuguesa (ondas)', terra: 'Terra batida', degraus: 'Rampa com degraus de concreto', ...Object.fromEntries(Object.entries({ ...CASA_PROPS, ...CAMPO_PROPS }).map(([k, v]) => ['peca-' + k, 'Peça: ' + v[0]])),
  ...Object.fromEntries(Object.entries(BECO_PROPS).map(([k, v]) => ['peca-' + k, 'Peça: ' + v[0]])) };
// "peça": o desenho é um modelo pronto (src/look/props.js); ao quebrar, sai inteira do lugar
export const isProp = (o) => typeof o?.look === 'string' && (o.look.startsWith('peca-') || o.look === 'letreiro');
// caminho de pasta limpo: 'A / B/' → 'A/B'
export const cleanFolder = (s) => String(s || '').split('/').map((p) => p.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40)).filter(Boolean).slice(0, 6).join('/');
const SHAPES = ['auto', 'box', 'circle', 'none'];

const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
const safeFile = (s) => String(s || '').replace(/^.*[\\/]/, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function normalizeMapObject(o, i = 0) {
  const out = {};
  for (const [k, v] of Object.entries(MAP_OBJECT_DEFAULTS)) {
    const s = isObj(o) ? o[k] : undefined;
    if (typeof v === 'number') out[k] = Number.isFinite(+s) && s !== '' && s !== null ? +s : v;
    else if (typeof v === 'boolean') out[k] = typeof s === 'boolean' ? s : v;
    else out[k] = typeof s === 'string' ? s.slice(0, 120) : v;
  }
  if (!MAP_TYPES[out.type]) out.type = 'box';
  if (!SHAPES.includes(out.shape)) out.shape = 'auto';
  if (!(out.look in MAP_LOOKS)) out.look = '';
  out.folder = cleanFolder(out.folder);
  out.id = String(out.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24) || 'o' + (i + 1);
  out.model = safeFile(out.model);
  out.w = clamp(out.w, 0.05, 500); out.h = clamp(out.h, 0.02, 300); out.d = clamp(out.d, 0.05, 500);
  out.size = clamp(out.size, 0.05, 300);
  out.x = clamp(out.x, -5000, 5000); out.z = clamp(out.z, -5000, 5000); out.y = clamp(out.y, -50, 500);
  if (!/^#[0-9a-f]{6}$/i.test(out.color)) out.color = MAP_TYPES[out.type].color;
  if (out.type === 'lift') { Object.assign(out, LIFT_SIZE, { look: '', grid: false, solid: true, cabin: o?.cabin !== false, stops: normalizeStops(o?.stops) }); }
  return out;
}
export function normalizeMap(data) {
  const list = Array.isArray(data?.objects) ? data.objects : [];
  const ids = new Set();
  const objects = list.slice(0, 12000).map((o, i) => {
    const n = normalizeMapObject(o, i);
    while (ids.has(n.id)) n.id += '_';
    ids.add(n.id);
    return n;
  });
  // pastas: as salvas + as usadas pelos objetos (e todas as pastas-mãe delas)
  const folders = new Set();
  const addPath = (p) => { const parts = cleanFolder(p).split('/').filter(Boolean); for (let i = 1; i <= parts.length; i++) folders.add(parts.slice(0, i).join('/')); };
  for (const f of Array.isArray(data?.folders) ? data.folders.slice(0, 500) : []) if (typeof f === 'string') addPath(f);
  for (const o of objects) if (o.folder) addPath(o.folder);
  const terrain = normalizeTerrain(data?.terrain); // chão mudado no editor (src/world/terrain-edits.js)
  return { version: 1, folders: [...folders].sort((a, b) => a.localeCompare(b)), objects, ...(terrain ? { terrain } : {}) };
}
// objeto novo de um tipo, no ponto (x, z)
export function newMapObject(type, x, z, ids = new Set()) {
  const T = MAP_TYPES[type] || MAP_TYPES.box;
  let n = ids.size + 1, id;
  do { id = 'o' + n++; } while (ids.has(id));
  return normalizeMapObject({ id, type, name: T.name, x: +x.toFixed(2), z: +z.toFixed(2), w: T.w, h: T.h, d: T.d, color: T.color, grid: !['model', 'ground', 'bag', 'striker', 'rival', 'lift'].includes(type) });
}

// retângulos sem grama (objetos 'ground'): [{ x, z, hx, hz, rot }]
export const groundPatches = (objects = []) => objects.filter((o) => o.type === 'ground')
  .map((o) => ({ x: o.x, z: o.z, hx: o.w / 2, hz: o.d / 2, rot: (o.ry * Math.PI) / 180 }));

// formato da colisão de um objeto (auto: esfera/cilindro = círculo, resto = caixa)
export function shapeOf(o) {
  if (!o.solid || o.shape === 'none' || o.type === 'ground' || o.type === 'rival') return 'none';
  if (o.shape !== 'auto') return o.shape;
  return ['sphere', 'cylinder', 'bag', 'striker'].includes(o.type) ? 'circle' : 'box';
}
// colisores do objeto (formato de src/collision.js)
export function collidersFor(o) {
  if (o.type === 'lift') { // cabine: uma caixa por parede, na altura da base do elevador
    const g = terrainHeight(o.x, o.z);
    return liftParts(o).filter((p) => p.solid).flatMap((p) => collidersFor({ ...p, y: p.y + g - terrainHeight(p.x, p.z) })).map((c) => { c.mapObj = o.id; return c; });
  }
  const s = shapeOf(o);
  if (s === 'none') return [];
  const rot = (o.ry * Math.PI) / 180, lift = Math.max(0, o.y);
  const c = s === 'circle'
    ? { x: o.x, z: o.z, r: Math.max(o.w, o.d) / 2 }
    : { type: 'box', x: o.x, z: o.z, hx: o.w / 2, hz: o.d / 2, rot };
  c.h = o.y + o.h; c.hh = o.h; c.lift = lift; c.mapObj = o.id;
  if (o.type === 'ramp' && s === 'box') c.ramp = true;
  return [c];
}

// troca os colisores dos objetos do mapa dentro da lista única de colisores do mundo
export function applyMapColliders(colliders, map) {
  for (let i = colliders.length - 1; i >= 0; i--) if (colliders[i].mapObj) colliders.splice(i, 1);
  for (const o of map?.objects || []) colliders.push(...collidersFor(o));
  for (const c of colliders) c._top = undefined; // o chão pode ter mudado
  invalidate(colliders);
  setLifts(map?.objects);
}
// só um objeto (editor mexendo)
export function updateObjectColliders(colliders, o, remove = false) {
  for (let i = colliders.length - 1; i >= 0; i--) if (colliders[i].mapObj === o.id) colliders.splice(i, 1);
  if (!remove) colliders.push(...collidersFor(o));
  invalidate(colliders);
}
