import { packItems } from './shop/items.js';
import { cleanClothes, ownedWear } from './wardrobe/items.js';
// ---------------------------------------------------------------------------
// Level e atributos (o mesmo código roda no navegador e no servidor).
//
// Cada level dá pointsPerLevel pontos para colocar nos atributos (sem limite por atributo).
// Resistência não se compra com pontos: sobe treinando (src/training/gym.js, Centro de Treino da torre).
// Agilidade aceita pontos e também sobe lutando (src/training/duel.js).
//   força       → dano dos socos (punhos)
//   essência    → essência máxima
//   resistência → menos dano sofrido (todo tipo de dano), com limite; barra de resistência maior e
//                 menos tempo atordoado (combat/poise.js); força desgasta mais a barra dos outros
//   mente       → (sem função por enquanto)
//   técnica     → poderes mais fortes e maiores
//   velocidade  → velocidade de CORRIDA (andar não muda)
//   agilidade   → super pulo (Shift + pular) mais alto
//
//   const st = newProgress()                     estado de um personagem
//   addXp(st, xp, settings) → levels ganhos      spend(st, 'str', settings) → true/false
//   effects(st, settings) → { punch, essence, resist, power, size, run }
//   applyEffects(st, settings, { life, fighter, character })  aplica no corpo
//   packProgress(st) / unpackProgress(obj)      rede e salvamento
// ---------------------------------------------------------------------------
export const ATTRS = [
  { id: 'str', name: 'Força', icon: '💪', desc: 'Dano dos socos e quebra a barra de resistência dos outros' },
  { id: 'ess', name: 'Essência', icon: '🔷', desc: 'Essência máxima' },
  { id: 'res', name: 'Resistência', icon: '🛡', trainOnly: true, desc: 'Menos dano, barra de resistência maior e menos atordoamento' },
  { id: 'mind', name: 'Mente', icon: '🧠', desc: 'Ainda sem efeito' },
  { id: 'tech', name: 'Técnica', icon: '✴', desc: 'Força e tamanho dos poderes; gasta menos essência e vence a Resistência dos outros nos poderes que prendem' },
  { id: 'spd', name: 'Velocidade', icon: '💨', desc: 'Velocidade de corrida' },
  { id: 'agi', name: 'Agilidade', icon: '🦘', desc: 'Super pulo (Shift + pular) mais alto e dash no ar (Shift) mais forte' },
];
const IDS = ATTRS.map((a) => a.id);
export const SPEND_ATTRS = ATTRS.filter((a) => !a.trainOnly); // os que aparecem na tela de atributos

export const PROGRESS_DEFAULTS = {
  enabled: true,
  maxLevel: 100,
  xpBase: 100,         // xp para passar do level 1
  xpCurve: 1.5,        // xp do level n = xpBase · n^xpCurve
  pointsPerLevel: 1,
  strPunch: 0.05,      // +5% de dano dos socos por ponto de força
  essPerPoint: 5,      // +5 de essência máxima por ponto
  resPerPoint: 0.005,  // -0,5% de dano sofrido por ponto de resistência
  resMax: 0.8,         // no máximo -80%
  techPower: 0.02,     // +2% de dano dos poderes por ponto de técnica
  techSize: 0.01,      // +1% de tamanho dos poderes por ponto
  spdRun: 0.02,        // +2% de velocidade de corrida por ponto
  agiJump: 0.02,       // +2% de altura do super pulo por ponto de agilidade
  agiJumpMax: 2.5,     // no máximo 2,5x
  agiDash: 0.03,       // +3% de força do dash no ar por ponto de agilidade
  agiDashMax: 3,       // no máximo 3x
};

export function newProgress() {
  // element: elemento do personagem (src/character/): só os poderes dele (src/unlocks.js)
  // skills: ids dos nós da árvore de habilidades que o jogador aprendeu (clicando; src/skilltree/)
  // clothes: roupas compradas [ids]; wear: { r: roupa, c: capa } no corpo (src/wardrobe/items.js)
  // items: bolsa { id: quantidade } (src/shop/items.js: comprados nas lojas da cidade)
  return { level: 1, xp: 0, points: 0, money: 0, element: '', skills: [], items: {}, clothes: [], wear: null, train: { res: 0, agi: 0 }, attrs: Object.fromEntries(IDS.map((id) => [id, 0])) };
}

export function xpToNext(level, s = PROGRESS_DEFAULTS) {
  return Math.max(1, Math.round(s.xpBase * Math.pow(Math.max(1, level), s.xpCurve)));
}

// soma xp; sobe quantos levels der. Devolve quantos levels ganhou.
export function addXp(st, xp, s = PROGRESS_DEFAULTS) {
  if (!(xp > 0) || st.level >= s.maxLevel) return 0;
  st.xp += Math.floor(xp);
  let gained = 0;
  while (st.level < s.maxLevel && st.xp >= xpToNext(st.level, s)) {
    st.xp -= xpToNext(st.level, s);
    st.level++;
    st.points += s.pointsPerLevel;
    gained++;
  }
  if (st.level >= s.maxLevel) st.xp = 0;
  return gained;
}

// sobe direto n levels (painel)
export function addLevels(st, n, s = PROGRESS_DEFAULTS) {
  let g = 0;
  for (let i = 0; i < n && st.level < s.maxLevel; i++) { st.level++; st.points += s.pointsPerLevel; g++; }
  st.xp = st.level >= s.maxLevel ? 0 : Math.min(st.xp, xpToNext(st.level, s) - 1);
  return g;
}

export function spend(st, id, s = PROGRESS_DEFAULTS, n = 1) {
  if (!SPEND_ATTRS.some((a) => a.id === id) || !(n > 0) || st.points < n) return false;
  st.points -= n;
  st.attrs[id] += n;
  return true;
}

// devolve os pontos gastos (refazer a distribuição); o que veio de treino fica
export function refund(st) {
  for (const { id } of SPEND_ATTRS) { st.points += st.attrs[id]; st.attrs[id] = 0; }
}

export function effects(st, s = PROGRESS_DEFAULTS) {
  const a = st?.attrs || {};
  if (!s.enabled || !st) return { punch: 1, essence: 0, resist: 0, power: 1, size: 1, run: 1, jump: 1, dash: 1 };
  return {
    punch: 1 + (a.str || 0) * s.strPunch,
    essence: (a.ess || 0) * s.essPerPoint,
    resist: Math.min(s.resMax, (a.res || 0) * s.resPerPoint),
    power: 1 + (a.tech || 0) * s.techPower,
    size: 1 + (a.tech || 0) * s.techSize,
    run: 1 + (a.spd || 0) * s.spdRun,
    jump: Math.min(s.agiJumpMax, 1 + (a.agi || 0) * s.agiJump),
    dash: Math.min(s.agiDashMax, 1 + (a.agi || 0) * s.agiDash),
  };
}

// aplica no corpo: vida (essência extra, resistência), lutador (socos) e personagem (corrida)
export function applyEffects(st, s, { life = null, fighter = null, character = null } = {}) {
  const e = effects(st, s);
  // transformação (forms/): multiplica por cima dos atributos
  const f = character?.form?.stats;
  if (f) {
    e.punch *= f.punch; e.power *= f.power; e.size *= f.size; e.run *= f.run;
    e.resist = 1 - (1 - e.resist) * (1 - Math.min(0.9, Math.max(0, f.resist)));
  }
  if (life) { life.essenceBonus = e.essence; life.resist = e.resist; life.level = st.level; life.pts = { str: st.attrs?.str || 0, res: st.attrs?.res || 0, tech: st.attrs?.tech || 0 }; }
  if (fighter) fighter.punchMul = e.punch;
  if (character) {
    character.runMul = e.run;
    character.jumpMul = e.jump;
    character.dashMul = e.dash;
    // poderes (powers/index.js lê body.powerScale)
    character.powerScale = e.power !== 1 || e.size !== 1 ? { dmg: e.power, size: e.size } : null;
  }
  return e;
}

export function packProgress(st) {
  return { lv: st.level, xp: st.xp, pt: st.points, m: st.money | 0, el: st.element || '', sk: st.skills || [], it: packItems(st.items), cl: cleanClothes(st.clothes), wr: ownedWear(st), a: IDS.map((id) => st.attrs[id] | 0), tr: [st.train?.res || 0, st.train?.agi || 0] };
}
export function unpackProgress(o, st = newProgress()) {
  if (!o) return st;
  st.level = Math.max(1, o.lv | 0);
  st.xp = Math.max(0, o.xp | 0);
  st.points = Math.max(0, o.pt | 0);
  st.money = Math.max(0, o.m | 0);
  if (typeof o.el === 'string' && o.el) st.element = o.el.slice(0, 40); // vazio: mantém (o servidor ainda não recebeu o personagem)
  IDS.forEach((id, i) => { st.attrs[id] = Math.max(0, (o.a?.[i]) | 0); });
  st.train = { res: Math.max(0, +o.tr?.[0] || 0), agi: Math.max(0, +o.tr?.[1] || 0) };
  st.items = packItems(o.it);
  st.clothes = cleanClothes(o.cl); st.wear = o.wr || null; st.wear = ownedWear(st); // roupas (src/wardrobe/items.js)
  st.skills = Array.isArray(o.sk) ? o.sk.filter((x) => typeof x === 'string').slice(0, 300).map((x) => x.slice(0, 60)) : [];
  return st;
}
