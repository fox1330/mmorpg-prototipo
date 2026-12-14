// ---------------------------------------------------------------------------
// Poderes e elementos criados no editor (aba ✨ Criador de poder). Só dados, sem three.js nem DOM:
// o servidor usa o mesmo arquivo para conferir o que o editor mandou.
// Arquivo: assets/powers/powers.json  →  { elements: [...], powers: [...] }
//
// Elemento novo: { id, name, icon, color, color2 }  (cores da barra, do Power Up e sugestão para os poderes)
// Poder novo: atributos (custo, recarga, dano, raio...), tipo (projétil, onda em volta, golpe no alvo,
//   feixe), pose, efeito de shader (predefinido ou GLSL próprio) e emissores de partículas.
//   Os ids dos poderes começam com "cp_" e os dos elementos com "ce_" (não batem com os do jogo).
// ---------------------------------------------------------------------------
import { ELEMENT_IDS } from '../elements.js';

export const BASE_ELEMENTS = [...ELEMENT_IDS]; // fire, lightning, wind (os do código)

export const POWER_KINDS = [
  ['projectile', 'Projétil (sai da mão e explode)'],
  ['nova', 'Onda em volta de si'],
  ['strike', 'Golpe no ponto mirado (cai do céu)'],
  ['beam', 'Feixe contínuo'],
  ['cone', 'Rajada em cone (palma)'],
  ['grab', 'Prender e arrastar (segura o alvo na mira)'],
  ['vortex', 'Funil segurável (anda até a mira enquanto segura a tecla)'],
];
export const POWER_POSES = [['throw', 'Arremessar (mão direita)'], ['push', 'Empurrar (duas mãos)'], ['raise', 'Erguer os braços'], ['open', 'Abrir os braços (onda)'], ['point', 'Apontar (mão estendida)'], ['crouch', 'Encolher e explodir (aura)'], ['none', 'Nenhuma']];
// explosão padrão do jogo (a mesma da Bola de Fogo, Relâmpago, Lança...): clarão, onda de choque, fumaça e flare
export const EXPLOSION_TYPES = [['none', 'Nenhuma (só a do shader)'], ['auto', 'Do elemento (padrão do jogo)'], ['fire', 'Fogo'], ['lightning', 'Raio'], ['wind', 'Vento'], ['neutral', 'Neutra']];
export const POWER_STATUS = [['none', 'Nada (derruba)'], ['fire', 'Queima'], ['shock', 'Eletrocuta']];
export const IMPACT_SHAPES = [['sphere', 'Esfera'], ['ring', 'Anel no chão'], ['both', 'Esfera + anel'], ['none', 'Nenhum']];
export const SHADER_PRESETS = [
  ['glow', 'Brilho (núcleo quente)'], ['plasma', 'Plasma (ruído que se mexe)'], ['shield', 'Escudo (borda brilhante)'],
  ['rings', 'Anéis pulsando'], ['flame', 'Chama (sobe)'], ['electric', 'Elétrico (veias)'], ['custom', 'GLSL próprio'],
];
export const EMIT_WHEN = [
  ['charge', 'Carregando (na mão)'], ['trail', 'Rastro / corpo do poder'], ['impact', 'Impacto (explosão)'], ['aura', 'Em volta de quem lança'],
];
export const EMIT_STYLES = [['soft', 'Suave (fogo, energia)'], ['spark', 'Faísca (ponto forte)'], ['smoke', 'Fumaça (opaca)']];
export const EMIT_DIRS = [['out', 'Para fora'], ['up', 'Para cima'], ['down', 'Para baixo'], ['random', 'Qualquer direção'], ['back', 'Para trás (contra o movimento)'], ['forward', 'Para a frente']];

export const SHADER_DEFAULTS = { preset: 'glow', colorA: '#fff4d6', colorB: '#ff7a28', intensity: 1.6, noise: 2.5, speed: 1.5, fresnel: 2, opacity: 1, additive: true, glsl: '' };

export const EMITTER_DEFAULTS = {
  name: 'Partículas', on: true, when: 'trail', style: 'soft',
  rate: 80,       // por segundo (carregando, rastro, aura)
  count: 40,      // de uma vez (impacto)
  life: 0.5, lifeVar: 0.3,
  size0: 0.5, size1: 0.1,
  speed: 2, spread: 0.5, dir: 'out',
  offset: 0.3,    // raio da área de onde saem (m)
  buoyancy: 0, drag: 1.5, turbulence: 0,
  color0: '#ffffff', color1: '#ffa040', color2: '#802000', glow: 2, alpha: 0.8,
  ground: true,
};

export const POWER_DEFAULTS = {
  id: '', name: 'Novo poder', icon: '✨', element: 'fire', slot: 4, enabled: true,
  kind: 'projectile', pose: 'throw',
  // atributos
  cost: 10, cooldown: 1, castTime: 0.3, recover: 0.3, hideWeapon: true,
  power: 40, damage: 0.5, force: 10, radius: 5, status: 'none', burnTime: 4, wind: 4, shake: 0.6,
  // projétil
  speed: 35, gravity: 0, size: 0.4, maxTime: 3, count: 1, spread: 8,
  // feixe
  range: 30, duration: 1.5, tick: 0.2, width: 0.35,
  // golpe no alvo / onda
  delay: 0.4, height: 25, growTime: 0.5,
  // rajada em cone
  angle: 70,
  // levitar enquanto carrega (Onda de Choque) · tempo ainda no ar depois de soltar
  levitate: 0, hover: 0.5, lockMove: false,
  // explosão padrão do jogo (mesmos ajustes da pasta 💥 Explosão dos poderes do jogo)
  explosion: 'none', exScale: 1, exPower: 1,
  exFlash: 1, exFlashTime: 0.14, exShockSpeed: 90, exShockReach: 2.2, exSmoke: 1, exSmokeTime: 7, exSmokeDrag: 1.4,
  exFlare: 1, exFlareDelay: 0, exFlareTime: 0.6, exFlareSize: 0.12, exForce: 1, exWindReach: 1.2, exWindLinger: 1, exLiftDust: 1,
  exLight: 1, exLightRange: 6, exLightTime: 0.7,
  // onda de choque (casca que se expande, anel no chão, clarão na tela, raios saindo)
  shock: false, shockColor: '#6aa8ff', shockGlow: 1.8, shockSize: 1, shockTime: 0.6, shockRing: true, screenFlash: 0, shockBolts: 0, groundArcs: 0,
  // chão: grama queimada e focos de fogo
  scorch: 0, fires: 0, fireTime: 7,
  // raios: arcos na mão carregando, raio do céu no golpe no alvo, raios pulando para alvos perto
  chargeArcs: 0, skyBolt: false, column: true, chain: 0, chainRange: 10,
  // prender e arrastar (Prisão de Vento): power = dano por segundo preso, burst = dano ao estourar
  grabWidth: 1.6, minDist: 4, follow: 9, lift: 1.5, throwForce: 1.2, maxThrow: 30, burst: 40, grabSize: 1, bosses: false,
  // funil segurável (Tornado): anda a speed até a mira, puxa (pull) e levanta (liftForce) quem chega perto
  turn: 2.5, pull: 10, liftForce: 8, edgeDamage: 0.2,
  // visual
  light: '#ffaa55', lightPower: 40, core: true, impact: 'sphere',
  shader: SHADER_DEFAULTS,
  emitters: [],
};

export const ELEMENT_DEFAULTS = { id: '', name: 'Novo elemento', icon: '✦', color: '#9fe8ff', color2: '#1d4a66' };

// limites de cada número (min, max): o servidor corta o que vier de fora
export const POWER_LIMITS = {
  slot: [1, 9], cost: [0, 500], cooldown: [0, 120], castTime: [0, 5], recover: [0, 5],
  power: [0, 5000], damage: [0, 20], force: [0, 100], radius: [0.2, 60], burnTime: [0, 30], wind: [0, 40], shake: [0, 5],
  speed: [1, 200], gravity: [-30, 60], size: [0.05, 5], maxTime: [0.2, 20], count: [1, 12], spread: [0, 90],
  range: [2, 200], duration: [0.1, 15], tick: [0.05, 2], width: [0.02, 30],
  delay: [0, 5], height: [2, 120], growTime: [0.05, 5], lightPower: [0, 400],
  angle: [5, 360], levitate: [0, 20], hover: [0, 5],
  exScale: [0.1, 5], exPower: [0, 5], exFlash: [0, 5], exFlashTime: [0.02, 2], exShockSpeed: [5, 400], exShockReach: [0, 10], exSmoke: [0, 5], exSmokeTime: [0, 30],
  exSmokeDrag: [0, 10], exFlare: [0, 5], exFlareDelay: [0, 3], exFlareTime: [0, 5], exFlareSize: [0, 1], exForce: [0, 10], exWindReach: [0, 5], exWindLinger: [0, 5],
  exLiftDust: [0, 5], exLight: [0, 10], exLightRange: [0, 30], exLightTime: [0, 5],
  shockGlow: [0, 20], shockSize: [0.1, 5], shockTime: [0.05, 5], screenFlash: [0, 1], shockBolts: [0, 30], groundArcs: [0, 20],
  grabWidth: [0.2, 10], minDist: [0, 60], follow: [1, 30], lift: [0, 10], throwForce: [0, 10], maxThrow: [0, 80], burst: [0, 5000], grabSize: [0.2, 5],
  turn: [0.2, 20], pull: [0, 60], liftForce: [0, 60], edgeDamage: [0, 1],
  scorch: [0, 3], fires: [0, 40], fireTime: [0, 60], chargeArcs: [0, 60], chain: [0, 12], chainRange: [1, 60],
};
export const SHADER_LIMITS = { intensity: [0, 20], noise: [0.1, 20], speed: [-10, 10], fresnel: [0.2, 8], opacity: [0, 1] };
export const EMITTER_LIMITS = {
  rate: [0, 1500], count: [0, 600], life: [0.02, 10], lifeVar: [0, 1], size0: [0, 20], size1: [0, 20], speed: [0, 120], spread: [0, 1],
  offset: [0, 20], buoyancy: [-40, 40], drag: [0, 20], turbulence: [0, 40], glow: [0, 20], alpha: [0, 1],
};
export const MAX_EMITTERS = 8;
export const MAX_POWERS = 60;
export const MAX_ELEMENTS = 20;

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v, d) => (HEX.test(String(v)) ? String(v).toLowerCase() : d);
const clampNum = (v, [a, b], d) => { const n = +v; return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const pick = (v, list, d) => (list.some(([k]) => k === v) ? v : d);
const str = (v, d, n = 40) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : d);
const slug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24);

export function powerId(name, taken = []) {
  const base = 'cp_' + (slug(name) || 'poder');
  let id = base, n = 2;
  while (taken.includes(id)) id = base + '_' + n++;
  return id;
}
export function elementId(name, taken = []) {
  const base = 'ce_' + (slug(name) || 'elemento');
  let id = base, n = 2;
  while (taken.includes(id) || BASE_ELEMENTS.includes(id)) id = base + '_' + n++;
  return id;
}

export function normalizeShader(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = SHADER_DEFAULTS;
  const out = { preset: pick(r.preset, SHADER_PRESETS, d.preset), colorA: hex(r.colorA, d.colorA), colorB: hex(r.colorB, d.colorB), additive: r.additive !== false,
    glsl: typeof r.glsl === 'string' ? r.glsl.slice(0, 6000) : '' };
  for (const [k, lim] of Object.entries(SHADER_LIMITS)) out[k] = clampNum(r[k], lim, d[k]);
  return out;
}

export function normalizeEmitter(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = EMITTER_DEFAULTS;
  const out = { name: str(r.name, d.name), on: r.on !== false, when: pick(r.when, EMIT_WHEN, d.when), style: pick(r.style, EMIT_STYLES, d.style),
    dir: pick(r.dir, EMIT_DIRS, d.dir), ground: r.ground !== false,
    color0: hex(r.color0, d.color0), color1: hex(r.color1, d.color1), color2: hex(r.color2, d.color2) };
  for (const [k, lim] of Object.entries(EMITTER_LIMITS)) out[k] = clampNum(r[k], lim, d[k]);
  return out;
}

export function normalizePower(raw, elementIds = BASE_ELEMENTS) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = POWER_DEFAULTS;
  const id = /^cp_[a-z0-9_]{1,40}$/.test(r.id) ? r.id : powerId(r.name);
  const out = {
    id, name: str(r.name, d.name, 32), icon: str(r.icon, d.icon, 8), element: elementIds.includes(r.element) ? r.element : d.element,
    enabled: r.enabled !== false, kind: pick(r.kind, POWER_KINDS, d.kind), pose: pick(r.pose, POWER_POSES, d.pose),
    status: pick(r.status, POWER_STATUS, d.status), impact: pick(r.impact, IMPACT_SHAPES, d.impact),
    hideWeapon: r.hideWeapon !== false, core: r.core !== false, light: hex(r.light, d.light),
    explosion: pick(r.explosion, EXPLOSION_TYPES, d.explosion), lockMove: !!r.lockMove,
    shock: !!r.shock, shockRing: r.shockRing !== false, shockColor: hex(r.shockColor, d.shockColor), skyBolt: !!r.skyBolt, column: r.column !== false, bosses: !!r.bosses,
    shader: normalizeShader(r.shader),
    emitters: (Array.isArray(r.emitters) ? r.emitters : []).slice(0, MAX_EMITTERS).map(normalizeEmitter),
  };
  for (const [k, lim] of Object.entries(POWER_LIMITS)) out[k] = clampNum(r[k], lim, d[k]);
  out.slot = Math.round(out.slot); out.count = Math.round(out.count);
  for (const k of ['shockBolts', 'groundArcs', 'fires', 'chain']) out[k] = Math.round(out[k]);
  return out;
}

export function normalizeElement(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = ELEMENT_DEFAULTS;
  const id = /^ce_[a-z0-9_]{1,40}$/.test(r.id) ? r.id : elementId(r.name);
  return { id, name: str(r.name, d.name, 24), icon: str(r.icon, d.icon, 8), color: hex(r.color, d.color), color2: hex(r.color2, d.color2) };
}

export function normalizePowerData(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const elements = [];
  for (const e of (Array.isArray(r.elements) ? r.elements : []).slice(0, MAX_ELEMENTS)) {
    const n = normalizeElement(e);
    if (!elements.some((x) => x.id === n.id)) elements.push(n);
  }
  const ids = [...BASE_ELEMENTS, ...elements.map((e) => e.id)];
  const powers = [];
  for (const p of (Array.isArray(r.powers) ? r.powers : []).slice(0, MAX_POWERS)) {
    const n = normalizePower(p, ids);
    if (!powers.some((x) => x.id === n.id)) powers.push(n);
  }
  return { elements, powers };
}

// "#rrggbb" → "r,g,b" (cores da barra de poderes)
export const rgbOf = (h, k = 1) => [1, 3, 5].map((i) => Math.round(Math.min(255, parseInt(h.slice(i, i + 2), 16) * k))).join(',');

// poder pronto para começar a editar (com um rastro e uma explosão de partículas)
export function newPower(taken, element = 'fire', color = '#ff7a28') {
  return normalizePower({
    ...POWER_DEFAULTS, id: powerId('poder', taken), element, explosion: 'auto', impact: 'none',
    shader: { ...SHADER_DEFAULTS, colorB: color },
    light: color,
    emitters: [
      { ...EMITTER_DEFAULTS, name: 'Rastro', when: 'trail', rate: 120, life: 0.45, size0: 0.7, size1: 0.15, speed: 1, color1: color },
      { ...EMITTER_DEFAULTS, name: 'Explosão', when: 'impact', count: 60, life: 0.7, size0: 1.2, size1: 0.2, speed: 9, drag: 3, color1: color },
      { ...EMITTER_DEFAULTS, name: 'Carregando', when: 'charge', rate: 60, life: 0.3, size0: 0.5, size1: 0.05, speed: 0.6, dir: 'random', color1: color },
    ],
  }, [...BASE_ELEMENTS, element]);
}
