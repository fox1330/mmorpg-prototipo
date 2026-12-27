// ---------------------------------------------------------------------------
// As 6 técnicas de fogo (3 níveis cada) como poderes do Criador de poder (F4 → ✨ Criador de poder).
// Cada uma usa o id fogo-<técnica>-<nível> (campo "Substitui"): é ele que a árvore de habilidades (K)
// libera e que diz o nível. As técnicas antigas em código foram apagadas. Depois de criadas, é tudo editável no editor.
//
//   node tools/fogo-poderes.mjs          junta em assets/powers/powers.json (guarda os outros poderes)
//
// Rodar de novo SOBRESCREVE as técnicas de fogo (os poderes cp_fogo_*) com estes valores: use só para
// recomeçar do zero. O backup fica em assets/powers/powers.backup.json.
// ---------------------------------------------------------------------------
import fs from 'fs';
import { normalizePowerData } from '../src/powers/custom/defaults.js';

const FILE = new URL('../assets/powers/powers.json', import.meta.url);

// ---------- cores do fogo ----------
const HOT = ['#fff6d0', '#ffa030', '#a02000'];
const shader = (o = {}) => ({ preset: 'plasma', colorA: '#fff4c8', colorB: '#ff8020', colorC: '#a01800', intensity: 2.2, noise: 3, speed: 2, fresnel: 2, opacity: 1, additive: true, blend: 'add', side: 'front', ...o });

// ---------- partículas ----------
const em = (o) => ({ on: true, style: 'soft', lifeVar: 0.3, spread: 0.5, dir: 'out', offset: 0.3, buoyancy: 0, drag: 1.5, turbulence: 0,
  color0: HOT[0], color1: HOT[1], color2: HOT[2], glow: 2.4, alpha: 0.75, ground: true, shape: 'ball', grow: true, rate: 80, count: 40, life: 0.5, size0: 0.5, size1: 0.1, speed: 2, ...o });
const chargeFlames = (k = 1) => em({ name: 'Chamas carregando', when: 'charge', rate: 70 * k, life: 0.35, size0: 0.45 * k, size1: 0.08, speed: 1.2, dir: 'in', offset: 0.5 * k, buoyancy: 2, turbulence: 2 });
const chargeSparks = (k = 1) => em({ name: 'Faíscas carregando', when: 'charge', style: 'spark', rate: 25 * k, life: 0.5, size0: 0.07, size1: 0.02, speed: 2.5, dir: 'random', offset: 0.4 * k, buoyancy: 1, glow: 3 });
const trailFire = (k = 1, o = {}) => em({ name: 'Rastro de fogo', when: 'trail', rate: 150 * k, life: 0.4, size0: 0.8 * k, size1: 0.15, speed: 1, dir: 'back', spread: 0.4, offset: 0.2 * k, buoyancy: 2, turbulence: 2, ...o });
const trailEmbers = (k = 1, o = {}) => em({ name: 'Brasas', when: 'trail', style: 'spark', rate: 30 * k, life: 0.8, size0: 0.08, size1: 0.02, speed: 3, dir: 'random', buoyancy: -2, drag: 1, glow: 3, ...o });
const trailSmoke = (k = 1, o = {}) => em({ name: 'Fumaça', when: 'trail', style: 'smoke', rate: 18 * k, life: 1.6, size0: 0.5 * k, size1: 2 * k, speed: 0.6, dir: 'up', buoyancy: 1.5, drag: 1, alpha: 0.3, glow: 1,
  color0: '#5a4a40', color1: '#3a3330', color2: '#222222', turbulence: 1, ground: false, ...o });
const impactFire = (k = 1) => em({ name: 'Explosão de fogo', when: 'impact', count: 70 * k, life: 0.6, size0: 1.2 * k, size1: 0.2, speed: 8, dir: 'out', drag: 3, buoyancy: 3, turbulence: 2, offset: 0.4 });
const impactEmbers = (k = 1) => em({ name: 'Brasas da explosão', when: 'impact', style: 'spark', count: 50 * k, life: 1.2, size0: 0.1, size1: 0.03, speed: 13, dir: 'out', spread: 0.6, buoyancy: -6, drag: 1, glow: 3 });
const impactSmoke = (k = 1) => em({ name: 'Fumaça da explosão', when: 'impact', style: 'smoke', count: 18 * k, life: 2.6, size0: 1.4 * k, size1: 4 * k, speed: 2.5, dir: 'out', buoyancy: 1.8, drag: 1.2, alpha: 0.35, glow: 1,
  color0: '#5a4a40', color1: '#3a3330', color2: '#222222', turbulence: 1, ground: false });

// ---------- base de toda técnica de fogo ----------
const base = (o) => ({
  element: 'fire', enabled: true, status: 'fire', explosion: 'fire', light: '#ff8a30', lightPower: 40, core: true, impact: 'sphere', hideWeapon: true,
  shader: shader(), layers: [], events: [], wind: 4, exScale: 1, exPower: 1, ...o,
});

const fire = [
  // ======================= 1. Bola de Fogo (segurar = mais forte) =======================
  base({ id: 'cp_fogo_bola_1', replaces: 'fogo-projetil-1', name: 'Bola de Fogo', icon: '🔥', kind: 'projectile', pose: 'throw', aimWhen: 'fire',
    cost: 10, cooldown: 1.2, castTime: 0.25, recover: 0.25, chargeHold: true, chargeMax: 1.2, chargePower: 2, chargeSize: 1.6,
    power: 45, damage: 0.4, force: 8, radius: 2.5, burnTime: 4, shake: 0.4, speed: 42, gravity: 2, size: 0.35, maxTime: 3,
    scorch: 0.6, fires: 2, fireTime: 4, exScale: 1,
    emitters: [chargeFlames(), chargeSparks(), trailFire(1), trailEmbers(), trailSmoke(0.6), impactFire(), impactEmbers(), impactSmoke(0.6)] }),
  base({ id: 'cp_fogo_bola_2', replaces: 'fogo-projetil-2', name: 'Bola de Fogo Explosiva', icon: '☄️', kind: 'projectile', pose: 'throw', aimWhen: 'fire',
    cost: 18, cooldown: 2.5, castTime: 0.3, recover: 0.3, chargeHold: true, chargeMax: 1.4, chargePower: 2.2, chargeSize: 1.7,
    power: 85, damage: 1, force: 14, radius: 5, burnTime: 5, shake: 0.8, speed: 38, gravity: 2, size: 0.6, maxTime: 3,
    scorch: 1, fires: 5, fireTime: 5, exScale: 1.1, lightPower: 60,
    emitters: [chargeFlames(1.3), chargeSparks(1.3), trailFire(1.5), trailEmbers(1.5), trailSmoke(1), impactFire(1.5), impactEmbers(1.5), impactSmoke(1)] }),
  base({ id: 'cp_fogo_bola_3', replaces: 'fogo-projetil-3', name: 'Sol Incandescente', icon: '🌞', kind: 'projectile', pose: 'raise', aimWhen: 'fire',
    cost: 40, cooldown: 10, castTime: 0.6, recover: 0.4, chargeHold: true, chargeMax: 2, chargePower: 2.2, chargeSize: 1.6,
    power: 180, damage: 2.5, force: 24, radius: 10, burnTime: 7, shake: 1.6, speed: 28, gravity: 1, size: 1.4, maxTime: 4,
    scorch: 1.5, fires: 10, fireTime: 8, exScale: 1.2, zoneTime: 6, zoneSize: 0.8, zonePower: 25,
    shock: true, shockColor: '#ff7a30', shockGlow: 2.2, shockSize: 1, screenFlash: 0.25, lightPower: 120,
    shader: shader({ preset: 'plasma', intensity: 2.8, noise: 2.2 }),
    emitters: [chargeFlames(2.2), chargeSparks(2.2), trailFire(2.4, { offset: 0.9 }), trailEmbers(2.5), trailSmoke(2), impactFire(2.6), impactEmbers(2.6), impactSmoke(2)] }),

  // ======================= 2. Lança-chamas (segurar) =======================
  base({ id: 'cp_fogo_chamas_1', replaces: 'fogo-punho-1', name: 'Lança-chamas', icon: '🔥', kind: 'spray', pose: 'point', explosion: 'none', impact: 'none',
    cost: 6, cooldown: 1.5, castTime: 0.15, recover: 0.2, upkeep: 6, upkeepGrow: 0,
    power: 30, damage: 0.3, force: 3, radius: 1, burnTime: 3, range: 9, angle: 22, width: 0.5, duration: 4, tick: 0.15, size: 0.25,
    scorch: 0.4, fires: 1, fireTime: 3, lightPower: 35,
    emitters: [chargeFlames(0.6), trailFire(1.8, { dir: 'forward', speed: 20, spread: 0.12, life: 0.45, size0: 0.3, size1: 1.6, drag: 0.6, offset: 0.1, buoyancy: 2.5, grow: false }),
      trailEmbers(1.2, { dir: 'forward', speed: 22, spread: 0.15, life: 0.5, buoyancy: 1, grow: false }),
      trailSmoke(0.8, { dir: 'forward', speed: 12, spread: 0.2, life: 1.2, size0: 0.4, size1: 2.4, grow: false }),
      em({ name: 'Respingo no alvo', when: 'impact', count: 12, life: 0.4, size0: 0.8, size1: 0.1, speed: 4, buoyancy: 3, grow: false })] }),
  base({ id: 'cp_fogo_chamas_2', replaces: 'fogo-punho-2', name: 'Jato Incandescente', icon: '🌋', kind: 'spray', pose: 'point', explosion: 'none', impact: 'none',
    cost: 8, cooldown: 2, castTime: 0.2, recover: 0.25, upkeep: 9, upkeepGrow: 0,
    power: 55, damage: 0.6, force: 5, radius: 1, burnTime: 5, range: 16, angle: 12, width: 0.45, duration: 5, tick: 0.15, size: 0.3,
    scorch: 0.6, fires: 2, fireTime: 4, lightPower: 50,
    shader: shader({ colorA: '#ffffff', colorB: '#ffb040' }),
    emitters: [chargeFlames(0.8), trailFire(2.4, { dir: 'forward', speed: 34, spread: 0.06, life: 0.45, size0: 0.25, size1: 1.4, drag: 0.4, offset: 0.08, buoyancy: 1.5, grow: false, color0: '#ffffff', color1: '#ffb040' }),
      trailEmbers(1.5, { dir: 'forward', speed: 36, spread: 0.08, life: 0.5, buoyancy: 0.5, grow: false }),
      trailSmoke(0.8, { dir: 'forward', speed: 18, spread: 0.12, life: 1.2, size0: 0.4, size1: 2.6, grow: false }),
      em({ name: 'Respingo no alvo', when: 'impact', count: 16, life: 0.45, size0: 1, size1: 0.1, speed: 5, buoyancy: 3, grow: false })] }),
  base({ id: 'cp_fogo_chamas_3', replaces: 'fogo-punho-3', name: 'Inferno Concentrado', icon: '♨️', kind: 'spray', pose: 'push', explosion: 'none', impact: 'none',
    cost: 12, cooldown: 4, castTime: 0.3, recover: 0.3, upkeep: 14, upkeepGrow: 0, lockMove: true,
    power: 80, damage: 1, force: 8, radius: 1, burnTime: 6, range: 24, angle: 16, width: 0.8, duration: 7, tick: 0.15, size: 0.5,
    heatTime: 3, heatMax: 3, scorch: 1, fires: 3, fireTime: 6, lightPower: 80,
    shader: shader({ colorA: '#ffffff', colorB: '#ffc050', intensity: 3 }),
    emitters: [chargeFlames(1.5), chargeSparks(1.2), trailFire(3.2, { dir: 'forward', speed: 42, spread: 0.08, life: 0.5, size0: 0.4, size1: 2.4, drag: 0.4, offset: 0.15, buoyancy: 1.5, grow: false, color0: '#ffffff', color1: '#ffc050' }),
      trailEmbers(2.5, { dir: 'forward', speed: 44, spread: 0.1, life: 0.6, buoyancy: 0.5, grow: false }),
      trailSmoke(1.2, { dir: 'forward', speed: 22, spread: 0.15, life: 1.4, size0: 0.6, size1: 3.5, grow: false }),
      em({ name: 'Respingo no alvo', when: 'impact', count: 24, life: 0.5, size0: 1.4, size1: 0.1, speed: 6, buoyancy: 3, grow: false })] }),

  // ======================= 3. Onda Explosiva (em volta) =======================
  base({ id: 'cp_fogo_onda_1', replaces: 'fogo-coluna-1', name: 'Onda Explosiva', icon: '💥', kind: 'nova', pose: 'crouch', impact: 'ring',
    cost: 14, cooldown: 4, castTime: 0.3, recover: 0.3,
    power: 40, damage: 0.5, force: 16, radius: 5, burnTime: 3, shake: 0.6, wind: 6, growTime: 0.3, size: 0.5, exScale: 0.6,
    shock: true, shockColor: '#ff8a30', shockGlow: 2, shockSize: 1, scorch: 0.5, fires: 0,
    emitters: [chargeFlames(1.2), em({ name: 'Frente da onda', when: 'trail', rate: 500, life: 0.35, size0: 1, size1: 0.2, speed: 4, buoyancy: 2, turbulence: 2 }), impactFire(1.2), impactEmbers(1)] }),
  base({ id: 'cp_fogo_onda_2', replaces: 'fogo-coluna-2', name: 'Detonação Flamejante', icon: '🎆', kind: 'nova', pose: 'crouch', impact: 'ring',
    cost: 22, cooldown: 6, castTime: 0.4, recover: 0.35,
    power: 75, damage: 1, force: 28, radius: 9, burnTime: 5, shake: 1, wind: 10, growTime: 0.4, size: 0.7, exScale: 0.7,
    shock: true, shockColor: '#ff8a30', shockGlow: 2.2, shockSize: 1, scorch: 0.9, fires: 4, fireTime: 5, lightPower: 60,
    emitters: [chargeFlames(1.6), chargeSparks(1.4), em({ name: 'Frente da onda', when: 'trail', rate: 800, life: 0.4, size0: 1.4, size1: 0.2, speed: 5, buoyancy: 2, turbulence: 2 }), impactFire(1.8), impactEmbers(1.6), impactSmoke(1)] }),
  base({ id: 'cp_fogo_onda_3', replaces: 'fogo-coluna-3', name: 'Ruptura Infernal', icon: '🌋', kind: 'nova', pose: 'crouch', impact: 'both',
    cost: 40, cooldown: 14, castTime: 0.7, recover: 0.4, levitate: 1, hover: 0.2,
    power: 150, damage: 2, force: 34, launch: 14, radius: 16, burnTime: 7, shake: 2, wind: 16, growTime: 0.55, size: 1, exScale: 0.8,
    shock: true, shockColor: '#ff7020', shockGlow: 2.6, shockSize: 1, screenFlash: 0.3, scorch: 1.5, fires: 16, fireTime: 8,
    zoneTime: 5, zoneSize: 0.7, zonePower: 20, lightPower: 120,
    emitters: [chargeFlames(2.4), chargeSparks(2), em({ name: 'Frente da onda', when: 'trail', rate: 1200, life: 0.5, size0: 2, size1: 0.3, speed: 6, buoyancy: 3, turbulence: 2 }),
      em({ name: 'Colunas de fogo', when: 'impact', count: 60, life: 1, size0: 1.6, size1: 0.3, speed: 10, dir: 'up', spread: 0.3, offset: 6, shape: 'ring', buoyancy: 4, turbulence: 2 }),
      impactFire(2.6), impactEmbers(2.4), impactSmoke(1.6)] }),

  // ======================= 4. Palmas Flamejantes (segurar = mais forte) =======================
  base({ id: 'cp_fogo_palmas_1', replaces: 'fogo-investida-1', name: 'Palmas Flamejantes', icon: '👏', kind: 'cone', pose: 'clap', explosion: 'none', impact: 'none',
    cost: 12, cooldown: 3, castTime: 0.3, recover: 0.3, chargeHold: true, chargeMax: 1, chargePower: 1.8, chargeSize: 1.4,
    power: 40, damage: 0.4, force: 12, radius: 3, burnTime: 3, shake: 0.5, wind: 6, range: 10, angle: 60, speed: 30, size: 0.3,
    scorch: 0.4, fires: 3, fireTime: 3,
    emitters: [chargeFlames(0.9), em({ name: 'Onda de chamas', when: 'trail', rate: 700, life: 0.35, size0: 1.1, size1: 0.2, speed: 6, dir: 'forward', spread: 0.3, buoyancy: 2, turbulence: 2, grow: false }),
      em({ name: 'Clarão das palmas', when: 'impact', count: 40, life: 0.3, size0: 1, size1: 0.1, speed: 6, dir: 'out', buoyancy: 1 })] }),
  base({ id: 'cp_fogo_palmas_2', replaces: 'fogo-investida-2', name: 'Impacto Incandescente', icon: '🙌', kind: 'cone', pose: 'clap', explosion: 'none', impact: 'none',
    cost: 18, cooldown: 5, castTime: 0.35, recover: 0.35, chargeHold: true, chargeMax: 1.2, chargePower: 1.9, chargeSize: 1.4,
    power: 70, damage: 0.8, force: 26, launch: 3, radius: 4, burnTime: 4, shake: 0.9, wind: 10, range: 16, angle: 80, speed: 36, size: 0.4,
    scorch: 0.6, fires: 6, fireTime: 4, lightPower: 60,
    emitters: [chargeFlames(1.2), chargeSparks(1), em({ name: 'Onda de chamas', when: 'trail', rate: 1100, life: 0.4, size0: 1.5, size1: 0.2, speed: 8, dir: 'forward', spread: 0.3, buoyancy: 2, turbulence: 2, grow: false }),
      trailSmoke(2, { dir: 'forward', speed: 6, life: 1.4, grow: false }),
      em({ name: 'Clarão das palmas', when: 'impact', count: 60, life: 0.35, size0: 1.3, size1: 0.1, speed: 8, dir: 'out', buoyancy: 1 })] }),
  base({ id: 'cp_fogo_palmas_3', replaces: 'fogo-investida-3', name: 'Palma da Devastação', icon: '🤲', kind: 'cone', pose: 'clap', impact: 'sphere', coneBoom: true,
    cost: 35, cooldown: 10, castTime: 0.6, recover: 0.4, chargeHold: true, chargeMax: 1.6, chargePower: 2, chargeSize: 1.4,
    power: 120, damage: 2, force: 30, launch: 6, radius: 8, burnTime: 6, shake: 1.2, wind: 14, range: 40, angle: 35, speed: 45, size: 0.6,
    scorch: 1.2, fires: 8, fireTime: 6, exScale: 1.2, shock: true, shockColor: '#ff7a30', shockGlow: 2.2, screenFlash: 0.2, lightPower: 100,
    emitters: [chargeFlames(2), chargeSparks(2), em({ name: 'Onda de pressão', when: 'trail', rate: 1400, life: 0.45, size0: 2, size1: 0.3, speed: 10, dir: 'forward', spread: 0.25, buoyancy: 2, turbulence: 3, grow: false }),
      trailSmoke(3, { dir: 'forward', speed: 8, life: 1.6, grow: false }),
      impactFire(2.2), impactEmbers(2), impactSmoke(1.5)] }),

  // ======================= 5. Pulo das Chamas =======================
  base({ id: 'cp_fogo_pulo_1', replaces: 'fogo-laminas-1', name: 'Pulo das Chamas', icon: '🦘', kind: 'leap', pose: 'crouch',
    cost: 14, cooldown: 4, castTime: 0.2, recover: 0.2, core: false,
    power: 45, damage: 0.6, force: 14, radius: 4, burnTime: 3, shake: 0.6, leapUp: 12, leapForward: 18, maxTime: 3,
    scorch: 0.6, fires: 4, fireTime: 4, exScale: 0.9,
    emitters: [chargeFlames(1), trailFire(1.4, { dir: 'down', speed: 3, offset: 0.4, grow: false }), trailEmbers(1, { grow: false }), impactFire(1.2), impactEmbers(1), impactSmoke(0.8)] }),
  base({ id: 'cp_fogo_pulo_2', replaces: 'fogo-laminas-2', name: 'Salto Explosivo', icon: '🚀', kind: 'leap', pose: 'crouch',
    cost: 20, cooldown: 6, castTime: 0.2, recover: 0.2, core: false, flightDamage: true,
    power: 80, damage: 1, force: 20, radius: 6.5, burnTime: 4, shake: 0.9, leapUp: 15, leapForward: 22, airJumps: 1, airUp: 13, maxTime: 4,
    scorch: 0.9, fires: 6, fireTime: 5, exScale: 1, lightPower: 60,
    emitters: [chargeFlames(1.3), trailFire(2, { dir: 'down', speed: 4, offset: 0.4, grow: false }), trailEmbers(1.5, { grow: false }), trailSmoke(1, { grow: false }), impactFire(1.6), impactEmbers(1.4), impactSmoke(1)] }),
  base({ id: 'cp_fogo_pulo_3', replaces: 'fogo-laminas-3', name: 'Queda do Meteoro', icon: '☄️', kind: 'leap', pose: 'crouch',
    cost: 38, cooldown: 14, castTime: 0.35, recover: 0.3, core: false, flightDamage: true,
    power: 140, damage: 2.5, force: 30, launch: 6, radius: 8, burnTime: 6, shake: 1.4, leapUp: 26, leapForward: 12, dive: true, diveSpeed: 50, diveBoost: 1.8, maxTime: 4.5,
    scorch: 1.6, fires: 12, fireTime: 8, exScale: 1.1, zoneTime: 6, zoneSize: 0.9, zonePower: 25,
    shock: true, shockColor: '#ff7020', shockGlow: 2.4, screenFlash: 0.3, lightPower: 120,
    emitters: [chargeFlames(1.8), chargeSparks(1.5), trailFire(3, { dir: 'back', speed: 5, offset: 0.6, size0: 1.4, grow: false }), trailEmbers(2.5, { grow: false }), trailSmoke(2, { grow: false }),
      impactFire(2.6), impactEmbers(2.4), impactSmoke(2)] }),

  // ======================= 6. Barragem Explosiva =======================
  base({ id: 'cp_fogo_barragem_1', replaces: 'fogo-dominio-1', name: 'Barragem Explosiva', icon: '🎇', kind: 'projectile', pose: 'push', aimWhen: 'fire',
    cost: 14, cooldown: 4, castTime: 0.2, recover: 0.3,
    power: 18, damage: 0.25, force: 5, radius: 2, burnTime: 2, shake: 0.2, speed: 48, gravity: 3, size: 0.22, maxTime: 2.5, count: 6, spread: 10, shotDelay: 0.08,
    scorch: 0.3, fires: 1, fireTime: 3, exScale: 0.8, lightPower: 25,
    emitters: [chargeFlames(0.8), trailFire(0.6, { size0: 0.5 }), trailEmbers(0.5), impactFire(0.6), impactEmbers(0.5)] }),
  base({ id: 'cp_fogo_barragem_2', replaces: 'fogo-dominio-2', name: 'Bombardeio Flamejante', icon: '🎆', kind: 'projectile', pose: 'push', aimWhen: 'fire',
    cost: 22, cooldown: 6, castTime: 0.25, recover: 0.3,
    power: 22, damage: 0.35, force: 6, radius: 2.6, burnTime: 3, shake: 0.25, speed: 44, gravity: 3, size: 0.25, maxTime: 3, count: 12, spread: 16, shotDelay: 0.06,
    homing: 120, homingRange: 18, scorch: 0.4, fires: 1, fireTime: 4, exScale: 0.85, lightPower: 25,
    emitters: [chargeFlames(1), chargeSparks(0.8), trailFire(0.6, { size0: 0.55 }), trailEmbers(0.5), impactFire(0.7), impactEmbers(0.6)] }),
  base({ id: 'cp_fogo_barragem_3', replaces: 'fogo-dominio-3', name: 'Chuva de Inferno', icon: '🌠', kind: 'rain', pose: 'raise', impact: 'ring', aimWhen: 'fire',
    cost: 45, cooldown: 16, castTime: 0.6, recover: 0.4,
    power: 45, damage: 0.8, force: 10, radius: 3.5, burnTime: 4, shake: 0.5, range: 45, area: 9, count: 30, duration: 2.6, height: 40, speed: 45, size: 0.4,
    scorch: 0.8, fires: 2, fireTime: 7, exScale: 0.9, zoneTime: 6, zoneSize: 1, zonePower: 15, lightPower: 70,
    emitters: [chargeFlames(2), chargeSparks(1.6), trailFire(0.5, { size0: 0.9 }), trailEmbers(0.4), trailSmoke(0.3), impactFire(0.8), impactEmbers(0.6), impactSmoke(0.4)] }),
];

// tecla de cada técnica (as técnicas só existem aqui: não há mais poder de código no lugar)
const SLOT = { projetil: 1, punho: 2, coluna: 3, investida: 4, laminas: 5, dominio: 6 };
for (const p of fire) p.slot = SLOT[p.replaces.split('-')[1]];

const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
fs.writeFileSync(new URL('../assets/powers/powers.backup.json', import.meta.url), JSON.stringify(raw, null, 2));
const ids = new Set(fire.map((p) => p.id)), reps = new Set(fire.map((p) => p.replaces));
const keep = (raw.powers || []).filter((p) => !ids.has(p.id) && !reps.has(p.replaces));
const out = { elements: raw.elements || [], powers: [...keep, ...fire] };
const check = normalizePowerData(out);
if (check.powers.length !== out.powers.length) throw new Error('algum poder foi recusado pela validação');
fs.writeFileSync(FILE, JSON.stringify(out, null, 2));
console.log(`ok: ${fire.length} técnicas de fogo + ${keep.length} poderes que já existiam`);
