import { WEAPONS } from '../combat/weapons.js';
import { PLAYER_TUNE } from './tune.js';

// ---------------------------------------------------------------------------
// Perfil do jogador (feito no editor, aba "Jogador"): o formato salvo, os padrões e como
// ele é aplicado no jogo. Arquivo puro (sem navegador): o servidor usa igual, então dano,
// alcance e velocidades valem também no multiplayer.
//
// Arquivo: assets/creatures/player.json (os modelos ficam em assets/creatures/models/, junto
// com os das criaturas).
//   look:  boneco (cores) ou modelo importado (arquivo, altura, giro, ossos das mãos, ajuste da arma)
//   anims: qual animação do modelo é cada estado (parado, andar, correr, pulo, voo, esquivas...)
//   loops: { 'animação': true | false } (sem entrada = automático)
//   skills: { idDoPoder: 'animação' }   animação de cada skill (esticada para a duração do poder)
//   trims: { chave: [início, fim] }      parte da animação que toca (0..1): chave = estado ('run'), 'skill:id' ou 'move:arma:golpe'
//   stats: velocidades de andar/correr e força do pulo
//   moves: { arma: { golpe: { anim, dur, dmg, range, ... } } } por cima dos golpes de combat/weapons.js
//          (só os campos que mudaram; o resto continua o padrão)
// ---------------------------------------------------------------------------

export const PLAYER_LOOK_DEFAULTS = {
  useModel: false,     // false = boneco de cápsulas (cores abaixo); true = modelo importado
  skin: '#f0c9a0', cloth: '#2f5fa8', pants: '#4a3b2a',
  model: '',           // arquivo em assets/creatures/models/
  animFiles: [],       // arquivos extras só com animações
  height: 1.8,         // altura do modelo (m)
  yaw: 0,              // correção da frente (graus)
  offsetY: 0,          // sobe/desce (m)
  inPlace: true,       // tira o deslocamento das animações (quem move é o controle)
  tint: '',            // cor por cima
  handBoneR: '',       // osso da mão direita (a arma vai nele; poderes saem dele)
  handBoneL: '',       // osso da mão esquerda
  handX: 0, handY: 0, handZ: 0,       // ajuste da arma na mão (m)
  handRX: 0, handRY: 0, handRZ: 0,    // giro da arma na mão (graus)
  grabBone: '',        // osso onde o oponente fica preso no agarrão pelo pescoço (a mão que segura)
  grabX: 0, grabY: 0, grabZ: 0,       // ajuste do ponto de agarrão em relação ao osso (m)
};

// estados de animação do jogador (nome → texto no editor)
export const PLAYER_ANIM_SLOTS = {
  idle: 'Parado', walk: 'Andando', run: 'Correndo', jump: 'Pulando (subindo)', fall: 'Caindo',
  fly: 'Voando (parado)', flyFast: 'Voando rápido', dive: 'Queda rápida', cast: 'Usando poder', roar: 'Transformando',
  attack: 'Golpe (sem animação própria)',
  dodgeBack: 'Esquiva para trás', dodgeFwd: 'Esquiva para frente', dodgeLeft: 'Esquiva para a esquerda', dodgeRight: 'Esquiva para a direita',
  hitLight: 'Levando golpe leve', hitHeavy: 'Levando golpe forte', clash: 'Choque de golpes', death: 'Morrendo',
  landDive: 'Aterrissando (queda rápida)', landJump: 'Aterrissando (super pulo)',
  jumpCharge: 'Segurando para pulo forte (estica até 100%)',
  parry: 'Aparando', grabReach: 'Tentando agarrar', grabHold: 'Segurando alguém', neckLift: 'Levantando pelo pescoço', neckPunch: 'Socando (segurando pelo pescoço)',
  grabSlam: 'Jogando no chão', grabThrow: 'Arremessando', grabbed: 'Agarrado', chokeHeld: 'Levantado pelo pescoço', knockdown: 'Derrubado',
};
export const PLAYER_ANIM_DEFAULTS = {
  ...Object.fromEntries(Object.keys(PLAYER_ANIM_SLOTS).map((k) => [k, ''])),
  walkSpeed: 1, runSpeed: 1, fade: 0.18, landSpeed: 1, landCancel: 0.5,
  chargeFromPress: true, // pulo forte: a animação cobre do apertar até a carga cheia (o último quadro = carga 100%); false = só depois do atraso
};
export const PLAYER_STATS_DEFAULTS = { walkSpeed: 4.5, runSpeed: 8.5, jump: 9.5 };

// campos de um golpe que o editor muda (e os limites)
export const MOVE_FIELDS = {
  dur: [0.1, 4], cancel: [0.05, 1], dmg: [0, 500], range: [0.3, 12], arc: [10, 360], knock: [0, 40], up: [0, 30], stun: [0, 4],
  hitFrom: [0, 1], hitTo: [0, 1], lunge: [0, 30], lungeFrom: [0, 1], lungeTo: [0, 1],
};

// golpes originais (antes de qualquer mudança do editor)
const BASE = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(WEAPONS).filter(([, d]) => !d.npc).map(([w, d]) => [w, d.moves]))));

// lista para o editor: [{ w, weapon, icon, id, name, clip }]
export function moveList() {
  const out = [];
  for (const [w, moves] of Object.entries(BASE)) for (const [id, m] of Object.entries(moves))
    out.push({ w, weapon: WEAPONS[w]?.name || w, icon: WEAPONS[w]?.icon || '', id, name: m.name, clip: m.clip });
  return out;
}
// valores do golpe em formato plano (o que o editor mostra); over = mudanças do perfil
export function flatMove(w, id, over = null) {
  const m = BASE[w]?.[id];
  if (!m) return null;
  const h = m.hits?.[0] || {};
  const base = {
    anim: '', dur: m.dur, cancel: m.cancel ?? 1, kind: m.kind || 'light', armor: !!m.armor,
    dmg: h.dmg ?? 0, range: h.range ?? 2, arc: h.arc ?? 90, knock: h.knock ?? 0, up: h.up ?? 0, stun: h.stun ?? 0,
    hitFrom: h.at?.[0] ?? 0.3, hitTo: h.at?.[1] ?? 0.6,
    lunge: m.lunge?.speed ?? 0, lungeFrom: m.lunge?.at?.[0] ?? 0, lungeTo: m.lunge?.at?.[1] ?? 0.4,
  };
  return over ? { ...base, ...over } : base;
}

// ---------- normalização ----------
const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
const safeFile = (s) => String(s || '').replace(/^.*[\\/]/, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80);
function pick(def, src) {
  const out = {};
  for (const [k, v] of Object.entries(def)) {
    const s = isObj(src) ? src[k] : undefined;
    if (typeof v === 'number') out[k] = Number.isFinite(+s) && s !== '' && s !== null ? +s : v;
    else if (typeof v === 'boolean') out[k] = typeof s === 'boolean' ? s : v;
    else if (typeof v === 'string') out[k] = typeof s === 'string' ? s.slice(0, 200) : v;
    else if (Array.isArray(v)) out[k] = Array.isArray(s) ? s : [];
  }
  return out;
}
const clamp = (v, [a, b]) => Math.min(b, Math.max(a, v));

function normalizeMoves(src) {
  const out = {};
  if (!isObj(src)) return out;
  for (const [w, moves] of Object.entries(src)) {
    if (!BASE[w] || !isObj(moves)) continue;
    for (const [id, o] of Object.entries(moves)) {
      if (!BASE[w][id] || !isObj(o)) continue;
      const m = {};
      for (const [k, lim] of Object.entries(MOVE_FIELDS)) if (Number.isFinite(+o[k]) && o[k] !== '' && o[k] !== null) m[k] = clamp(+o[k], lim);
      if (typeof o.anim === 'string' && o.anim) m.anim = o.anim.slice(0, 120);
      if (o.kind === 'light' || o.kind === 'heavy') m.kind = o.kind;
      if (typeof o.armor === 'boolean') m.armor = o.armor;
      if (Object.keys(m).length) (out[w] ||= {})[id] = m;
    }
  }
  return out;
}

export function normalizePlayerDef(d) {
  const look = pick(PLAYER_LOOK_DEFAULTS, d?.look);
  look.model = safeFile(look.model);
  look.animFiles = (Array.isArray(d?.look?.animFiles) ? d.look.animFiles : []).map(safeFile).filter(Boolean).slice(0, 60);
  look.height = clamp(look.height, [0.2, 20]);
  const anims = pick(PLAYER_ANIM_DEFAULTS, d?.anims);
  const stats = pick(PLAYER_STATS_DEFAULTS, d?.stats);
  stats.walkSpeed = clamp(stats.walkSpeed, [0.5, 30]); stats.runSpeed = clamp(stats.runSpeed, [0.5, 60]); stats.jump = clamp(stats.jump, [0, 40]);
  const skills = {}, trims = {};
  if (isObj(d?.skills)) for (const [k, v] of Object.entries(d.skills).slice(0, 300)) if (typeof v === 'string' && v) skills[String(k).slice(0, 80)] = v.slice(0, 120);
  if (isObj(d?.trims)) for (const [k, v] of Object.entries(d.trims).slice(0, 600)) {
    if (!Array.isArray(v)) continue;
    const a = clamp(+v[0], [0, 1]), b = clamp(+v[1], [0, 1]);
    if (Number.isFinite(a) && Number.isFinite(b) && b - a >= 0.01 && (a > 0 || b < 1)) trims[String(k).slice(0, 100)] = [+a.toFixed(3), +b.toFixed(3)];
  }
  const loops = {};
  if (isObj(d?.loops)) for (const [k, v] of Object.entries(d.loops).slice(0, 300)) if (typeof v === 'boolean') loops[String(k).slice(0, 120)] = v;
  return { version: 1, look, anims, stats, loops, skills, trims, moves: normalizeMoves(d?.moves) };
}

// ---------- aplicar no jogo (golpes e velocidades valem para todos os jogadores) ----------
export function applyPlayerDef(def) {
  const d = def || normalizePlayerDef(null);
  PLAYER_TUNE.walk = d.stats.walkSpeed; PLAYER_TUNE.run = d.stats.runSpeed; PLAYER_TUNE.jump = d.stats.jump;
  for (const [w, moves] of Object.entries(BASE)) {
    const live = WEAPONS[w]?.moves;
    if (!live) continue;
    for (const [id, base] of Object.entries(moves)) {
      const m = live[id];
      if (!m) continue;
      // volta ao original (os lutadores guardam a referência do objeto: muda no lugar)
      for (const k of Object.keys(m)) if (!(k in base)) delete m[k];
      Object.assign(m, JSON.parse(JSON.stringify(base)));
      const o = d.moves[w]?.[id];
      if (!o) continue;
      const h = m.hits?.[0];
      if (o.dur != null) m.dur = o.dur;
      if (o.cancel != null) m.cancel = o.cancel;
      if (o.kind) m.kind = o.kind;
      if (o.armor != null) m.armor = o.armor;
      if (o.anim) m.anim = o.anim;
      if (h) {
        for (const k of ['dmg', 'range', 'arc', 'knock', 'up', 'stun']) if (o[k] != null) h[k] = o[k];
        if (o.hitFrom != null || o.hitTo != null) {
          const a = o.hitFrom ?? h.at[0], b = o.hitTo ?? h.at[1];
          h.at = [Math.min(a, b), Math.max(a, b)];
        }
      }
      if (o.lunge != null || o.lungeFrom != null || o.lungeTo != null) {
        const l = m.lunge || { speed: 0, at: [0, 0.4] };
        m.lunge = { speed: o.lunge ?? l.speed, at: [o.lungeFrom ?? l.at[0], o.lungeTo ?? l.at[1]] };
      }
    }
  }
}

// animação do modelo para um clip procedural (golpe 'jab', esquiva 'dodgeBack'...)
// { name, key }: key identifica o estado para o início/fim (trims)
export function animFor(def, clip) {
  for (const [w, moves] of Object.entries(def.moves)) for (const [id, o] of Object.entries(moves))
    if (o.anim && BASE[w]?.[id]?.clip === clip) return { name: o.anim, key: `move:${w}:${id}` };
  return { name: def.anims[clip] || '', key: clip };
}
export const animForClip = (def, clip) => animFor(def, clip).name;
