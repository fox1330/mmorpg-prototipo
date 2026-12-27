// ---------------------------------------------------------------------------
// Bandidos: tipos, lugares e ajustes (sem navegador: jogo solo e servidor usam o mesmo).
//
//   BANDIT_TYPES      cada tipo: nome, vida, dano, arma, IA, poderes (mini chefes), recompensa e roupa
//   BANDIT_SPAWNS     onde cada um fica (galpões da cidade e esconderijo fora dela: src/world/districts.js)
//   BANDIT_DEFAULTS   ajustes gerais (painel dev → Seres → Bandidos)
// Mini chefe = tipo com `boss: true`: barra de vida grande, poderes e recompensa maior.
// Poderes usam os ids do sistema de poderes (fireball, firepalm, lspear, lshock, lstrike, windpalm, wprison).
// ---------------------------------------------------------------------------
import { ALLEY, CAMP } from '../world/districts.js';
import { VILLAINS } from './villains.js';

export const BANDIT_DEFAULTS = {
  enabled: true,
  aggroRange: 13,     // m: vê o jogador e ataca
  leash: 34,          // m: longe disso da casa dele, desiste e volta
  callRange: 14,      // m: quando um briga, os parceiros até essa distância vêm ajudar
  respawn: 90,        // s até um bandido comum voltar
  bossRespawn: 300,   // s até um mini chefe voltar
  healDelay: 10,      // s sem brigar e sem levar dano antes de começar a se recuperar
  homeHeal: 0.25,     // bandido comum: fração da vida por segundo que recupera depois disso
  bossHeal: 0.03,     // mini chefe: fração da vida por segundo que recupera depois disso
  xpRange: 45,        // m: ganha a recompensa quem estiver até essa distância
  damageMul: 1,       // dano de todos (x)
  hpMul: 1,           // vida de todos (x)
  showNames: true,    // nome sobre a cabeça
};

// look: cores do corpo · mask: lenço no rosto · hood: capuz · band: faixa na cabeça (cores ou '')
export const BANDIT_TYPES = {
  capanga: {
    name: 'Capanga', hp: 170, damage: 0.5, weapon: 'fists', size: 1, speed: 1,
    aggression: 0.55, comboMax: 2, dodge: 0.12, parry: 0.06, grab: 0.05, escape: 0.15, str: 2, res: 1, tech: 1,
    xp: 45, money: [6, 14],
    look: { skinColor: 0xc89a6a, clothColor: 0x4a4038, pantsColor: 0x2e2a26 }, mask: '#7a2020', hood: '', band: '',
  },
  espadachim: {
    name: 'Bandido da espada', hp: 210, damage: 0.6, weapon: 'sword', size: 1, speed: 1.05,
    aggression: 0.6, comboMax: 3, dodge: 0.2, parry: 0.12, grab: 0.02, escape: 0.2, str: 4, res: 4, tech: 3,
    xp: 60, money: [10, 20],
    look: { skinColor: 0xa8754a, clothColor: 0x2c3a30, pantsColor: 0x3a3028 }, mask: '#1e1e1e', hood: '#2c3a30', band: '',
  },
  brutamontes: {
    name: 'Brutamontes', hp: 400, damage: 0.85, weapon: 'fists', size: 1.22, speed: 0.85,
    aggression: 0.5, comboMax: 2, dodge: 0.04, parry: 0.05, grab: 0.22, escape: 0.1, knockResist: 0.5, str: 14, res: 14, tech: 2,
    xp: 95, money: [18, 32],
    look: { skinColor: 0x8a5a3a, clothColor: 0x5a3020, pantsColor: 0x2a2420 }, mask: '', hood: '', band: '#a02a1a',
  },
  brasa: {
    name: 'Brasa', title: 'A Incendiária do Beco', boss: true, hp: 1200, damage: 0.8, weapon: 'fists', size: 1.08, speed: 1.1,
    aggression: 0.7, comboMax: 4, dodge: 0.3, parry: 0.2, grab: 0.1, escape: 0.35, knockResist: 0.35, str: 10, res: 12, tech: 14,
    powers: ['fireball', 'firepalm'], powerCd: 4.5, element: 'fire',
    xp: 320, money: [80, 120],
    look: { skinColor: 0xe0b088, clothColor: 0x8a1e14, pantsColor: 0x2a1a14 }, mask: '#1a1a1a', hood: '', band: '#ff7a1a',
  },
  faisca: {
    name: 'Faísca', title: 'O Raio do Esconderijo', boss: true, hp: 1400, damage: 0.8, weapon: 'sword', size: 1.05, speed: 1.2,
    aggression: 0.65, comboMax: 3, dodge: 0.35, parry: 0.15, grab: 0.05, escape: 0.4, knockResist: 0.3, str: 10, res: 10, tech: 16,
    powers: ['lspear', 'lshock'], powerCd: 4, element: 'lightning',
    xp: 380, money: [90, 140],
    look: { skinColor: 0xd0a070, clothColor: 0x23305a, pantsColor: 0x1a1a24 }, mask: '#e8d040', hood: '#23305a', band: '',
  },
  chefe: {
    name: 'Zé Ventania', title: 'Chefe dos Bandidos', boss: true, hp: 2400, damage: 1, weapon: 'sword', size: 1.28, speed: 1,
    aggression: 0.75, comboMax: 4, dodge: 0.25, parry: 0.3, grab: 0.18, escape: 0.4, knockResist: 0.6, str: 20, res: 22, tech: 18,
    powers: ['windpalm', 'wprison'], powerCd: 5, element: 'wind',
    xp: 800, money: [220, 320],
    look: { skinColor: 0xb07a50, clothColor: 0x3a3a3a, pantsColor: 0x201c18 }, mask: '', hood: '#5a2620', band: '#d8d2c2',
  },
};
Object.assign(BANDIT_TYPES, VILLAINS); // lugares novos (villains.js)
export const BANDIT_TYPE_IDS = Object.keys(BANDIT_TYPES);

// lugares (facing em radianos, 0 = +z). y vem do chão (as calçadas da cidade sobem sozinhas)
const A = (dx, dz) => ({ x: (ALLEY.x0 + ALLEY.x1) / 2 + dx, z: (ALLEY.z0 + ALLEY.z1) / 2 + dz });
const C = (dx, dz) => ({ x: CAMP.x + dx, z: CAMP.z + dz });
export const BANDIT_SPAWNS = [
  // galpões abandonados (cidade)
  { type: 'capanga', ...A(-6, -8), facing: Math.PI, group: 'beco' },
  { type: 'capanga', ...A(4, -9), facing: Math.PI, group: 'beco' },
  { type: 'espadachim', ...A(7, 4), facing: -Math.PI / 2, group: 'beco' },
  { type: 'capanga', ...A(-8, 2), facing: Math.PI / 2, group: 'beco' },
  { type: 'brasa', ...A(0, 6), facing: Math.PI, group: 'beco' },
  // esconderijo (fora da cidade, a leste)
  { type: 'capanga', ...C(-19, -4), facing: -Math.PI / 2, group: 'portao' },
  { type: 'capanga', ...C(-19, 4), facing: -Math.PI / 2, group: 'portao' },
  { type: 'espadachim', ...C(-14, 11), facing: -Math.PI / 2, group: 'portao' },
  { type: 'capanga', ...C(-4, -6), facing: 0, group: 'fogueira' },
  { type: 'brutamontes', ...C(3, 5), facing: Math.PI, group: 'fogueira' },
  { type: 'espadachim', ...C(5, -9), facing: 0, group: 'fogueira' },
  { type: 'faisca', ...C(3.5, 12), facing: -Math.PI / 2, group: 'torre' },
  { type: 'brutamontes', ...C(11, -7), facing: -Math.PI / 2, group: 'chefe' },
  { type: 'chefe', ...C(10, 0), facing: -Math.PI / 2, group: 'chefe' },
];

// ---------------------------------------------------------------------------
// Arquivo do editor (F4 → Bandidos): assets/creatures/bandits.json
//   { version: 1, types: { id: TIPO }, spawns: [ { type, x, z, facing, group } ] }
//   TIPO = { name, title, boss, hp, damage, weapon, size, speed, aggression, comboMax, dodge, parry, grab,
//            escape, knockResist, str, res (pontos de Força e Resistência), powers: [id], powerCd, xp, money: [min, max],
//            skin, cloth, pants (cores '#rrggbb'), mask, hood, band ('#rrggbb' ou '' = sem) }
// normalizeBandits(json) → dados limpos (sem arquivo: os padrões acima). O tipo pronto também tem
// look: { skinColor, clothColor, pantsColor } (números), que é o que o corpo usa.
// ---------------------------------------------------------------------------
export const BANDIT_WEAPONS = [['fists', 'Punhos'], ['sword', 'Espada']];
export const BANDIT_POWERS = [
  ['fireball', '🔥 Bola de fogo'], ['firepalm', '🔥 Palma de fogo'],
  ['lspear', '⚡ Lança de raio'], ['lshock', '⚡ Choque'], ['lstrike', '⚡ Raio do céu'],
  ['windpalm', '🌪️ Palma de vento'], ['wprison', '🌪️ Prisão de vento'],
  ['cp_aumento_gravitacional', '🌌 Aumento Gravitacional'], ['cp_orbita_celestial', '🌌 Órbita Celestial'], ['cp_campo_astral', '🌌 Campo Astral'],
];
const HEX = /^#[0-9a-fA-F]{6}$/;
const hexOf = (c) => (typeof c === 'number' ? '#' + (c >>> 0).toString(16).padStart(6, '0').slice(-6) : HEX.test(String(c ?? '')) ? String(c).toLowerCase() : '');
const n = (v, d, a, b) => { const x = Number.isFinite(+v) && v !== '' && v != null ? +v : d; return Math.max(a, Math.min(b, x)); };
const s = (v, d = '', max = 40) => (v == null ? d : String(v)).slice(0, max);

export function normalizeBanditType(t = {}, id = 'bandido') {
  const skin = hexOf(t.skin ?? t.look?.skinColor) || '#c89a6a';
  const cloth = hexOf(t.cloth ?? t.look?.clothColor) || '#4a4038';
  const pants = hexOf(t.pants ?? t.look?.pantsColor) || '#2e2a26';
  const m = Array.isArray(t.money) ? t.money : [0, 0];
  const powers = (Array.isArray(t.powers) ? t.powers : []).map(String).filter((p) => BANDIT_POWERS.some(([k]) => k === p)).slice(0, 4);
  const out = {
    name: s(t.name, 'Bandido', 30) || 'Bandido', title: s(t.title, '', 50), boss: !!t.boss,
    hp: n(t.hp, 170, 1, 1e6), damage: n(t.damage, 0.5, 0, 20), weapon: BANDIT_WEAPONS.some(([k]) => k === t.weapon) ? t.weapon : 'fists',
    size: n(t.size, 1, 0.4, 3), speed: n(t.speed, 1, 0.2, 4),
    aggression: n(t.aggression, 0.55, 0, 1), comboMax: Math.round(n(t.comboMax, 2, 1, 8)), dodge: n(t.dodge, 0.1, 0, 1), parry: n(t.parry, 0.06, 0, 1),
    grab: n(t.grab, 0.05, 0, 1), escape: n(t.escape, 0.15, 0, 1), knockResist: n(t.knockResist, 0, 0, 1),
    str: n(t.str, BANDIT_TYPES[id]?.str ?? 3, 0, 1000), res: n(t.res, BANDIT_TYPES[id]?.res ?? 3, 0, 1000), tech: n(t.tech, BANDIT_TYPES[id]?.tech ?? 2, 0, 1000), // atributos (combat/poise.js)
    powers, powerCd: n(t.powerCd, 5, 0.3, 120),
    xp: Math.round(n(t.xp, 40, 0, 1e7)), money: [Math.round(n(m[0], 0, 0, 1e7)), Math.round(n(m[1], m[0] ?? 0, 0, 1e7))],
    skin, cloth, pants, mask: hexOf(t.mask), hood: hexOf(t.hood), band: hexOf(t.band), traje: s(t.traje, '', 24), // traje: src/bandits/outfits.js
  };
  if (out.money[1] < out.money[0]) out.money[1] = out.money[0];
  out.look = { skinColor: parseInt(skin.slice(1), 16), clothColor: parseInt(cloth.slice(1), 16), pantsColor: parseInt(pants.slice(1), 16) };
  return out;
}

export function normalizeBandits(json) {
  const src = json && typeof json === 'object' && json.types ? json : { types: BANDIT_TYPES, spawns: BANDIT_SPAWNS };
  const types = {};
  for (const [id, t] of Object.entries(src.types || {})) {
    const k = String(id).replace(/[^\w-]/g, '_').slice(0, 30);
    if (k) types[k] = normalizeBanditType(t, k);
  }
  const spawns = (Array.isArray(src.spawns) ? src.spawns : [])
    .filter((p) => p && types[p.type])
    .slice(0, 300)
    .map((p) => ({ type: String(p.type), x: +n(p.x, 0, -1e5, 1e5).toFixed(2), z: +n(p.z, 0, -1e5, 1e5).toFixed(2), facing: +n(p.facing, 0, -10, 10).toFixed(3), group: s(p.group, '', 30) }));
  return { version: 1, types, spawns };
}
// troca os tipos mantendo os mesmos objetos (o painel dev continua mexendo nos certos)
export function applyBanditTypes(target, types) {
  for (const k of Object.keys(target)) if (!types[k]) delete target[k];
  for (const [k, t] of Object.entries(types)) {
    if (target[k]) { for (const f of Object.keys(target[k])) if (!(f in t)) delete target[k][f]; Object.assign(target[k], JSON.parse(JSON.stringify(t))); }
    else target[k] = JSON.parse(JSON.stringify(t));
  }
  return target;
}
