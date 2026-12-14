// ---------------------------------------------------------------------------
// Modelos prontos: os poderes do jogo refeitos com as peças do Criador de poder
// (mesmos números de dano, custo, raio, explosão padrão, onda de choque...).
// No editor: "Começar de um poder do jogo" copia o modelo para o poder aberto, e daí é só mexer.
// Só dados (sem three.js): o resultado passa por normalizePower como qualquer poder.
// ---------------------------------------------------------------------------
const E = (o) => ({ name: 'Partículas', on: true, when: 'trail', style: 'soft', rate: 80, count: 40, life: 0.5, lifeVar: 0.3, size0: 0.5, size1: 0.1, speed: 2,
  spread: 0.5, dir: 'out', offset: 0.3, buoyancy: 0, drag: 1.5, turbulence: 0, color0: '#ffffff', color1: '#ffa040', color2: '#802000', glow: 2, alpha: 0.8, ground: true, ...o });

const FIRE_SHADER = { preset: 'flame', colorA: '#fff1c0', colorB: '#ff6a10', intensity: 3, noise: 2.5, speed: 2, fresnel: 2, opacity: 1, additive: true, glsl: '' };
const BOLT_SHADER = { preset: 'electric', colorA: '#ffffff', colorB: '#5a9cff', intensity: 4, noise: 3, speed: 3, fresnel: 2, opacity: 1, additive: true, glsl: '' };
const WIND_SHADER = { preset: 'shield', colorA: '#e8fff6', colorB: '#8fd8c0', intensity: 0.8, noise: 2, speed: 2, fresnel: 3, opacity: 0.35, additive: false, glsl: '' };

const fireTrail = E({ name: 'Rastro de fogo', when: 'trail', rate: 160, life: 0.4, size0: 1.1, size1: 0.25, speed: 1, buoyancy: 2, turbulence: 3, color0: '#fff4c0', color1: '#ff8a20', color2: '#701800', glow: 3, alpha: 0.55 });
const fireSmoke = E({ name: 'Fumaça', when: 'trail', style: 'smoke', rate: 25, life: 1.5, size0: 0.9, size1: 2.7, speed: 1, dir: 'up', drag: 1, buoyancy: 1, turbulence: 1, color0: '#4a4440', color1: '#33302e', color2: '#1e1d1c', glow: 1, alpha: 0.25 });
const fireCharge = E({ name: 'Carregando', when: 'charge', rate: 180, life: 0.3, size0: 0.6, size1: 0.1, speed: 1.2, dir: 'up', offset: 0.6, drag: 3, color0: '#fff0b0', color1: '#ff7a20', color2: '#601000', glow: 3, alpha: 0.6 });
const embers = (n) => E({ name: 'Brasas', when: 'impact', style: 'spark', count: n, life: 1.2, size0: 0.1, size1: 0.03, speed: 9, drag: 1, buoyancy: -4, color0: '#ffffff', color1: '#ffb040', color2: '#ff3000', glow: 4 });
const sparks = (when, n, rate = 200) => E({ name: 'Faíscas', when, style: 'spark', count: n, rate, life: 0.4, size0: 0.1, size1: 0.02, speed: 8, drag: 2, buoyancy: -3, dir: 'random', offset: 0.5, color0: '#ffffff', color1: '#bcd8ff', color2: '#4a7cff', glow: 5 });
const plasma = (when) => E({ name: 'Plasma', when, rate: 30, count: 20, life: 0.35, size0: 1.6, size1: 0.8, speed: 0.6, dir: 'up', drag: 3, color0: '#d8e8ff', color1: '#6aa0ff', color2: '#203a80', glow: 2, alpha: 0.3, ground: false });
const windStreaks = (when) => E({ name: 'Riscos de ar', when, rate: 260, count: 120, life: 0.5, size0: 0.5, size1: 0.1, speed: 4, dir: 'forward', spread: 0.3, offset: 0.8, drag: 1, color0: '#c8d8d2', color1: '#a8bab4', color2: '#7a8a86', glow: 0.8, alpha: 0.45 });
const dust = E({ name: 'Poeira', when: 'trail', style: 'smoke', rate: 120, life: 1.6, size0: 1, size1: 3.5, speed: 2, dir: 'up', drag: 1.2, buoyancy: 0.6, turbulence: 1.5, color0: '#8a7a64', color1: '#6c604f', color2: '#4a4238', glow: 1, alpha: 0.35 });

export const POWER_TEMPLATES = {
  fireball: {
    label: '🔥 Bola de Fogo', icon: '🔥', element: 'fire',
    kind: 'projectile', pose: 'throw', cost: 12, cooldown: 0.8, castTime: 0.3, recover: 0.32, hideWeapon: true,
    power: 60, damage: 0.9, force: 16, radius: 7, status: 'fire', burnTime: 7, wind: 6, shake: 1.3,
    speed: 40, gravity: 2.5, size: 0.45, maxTime: 4, count: 1, spread: 0,
    light: '#ff7a28', lightPower: 60, core: true, impact: 'none', explosion: 'fire', scorch: 0.9, fires: 7, fireTime: 7,
    shader: FIRE_SHADER, emitters: [fireCharge, fireTrail, fireSmoke, embers(40)],
  },
  firepalm: {
    label: '🔥 Palma de Fogo', icon: '👐', element: 'fire',
    kind: 'cone', pose: 'push', cost: 22, cooldown: 3, castTime: 0.36, recover: 0.6, hideWeapon: true,
    power: 75, damage: 2.4, force: 26, radius: 6, status: 'fire', burnTime: 7, wind: 9, shake: 1,
    range: 34, angle: 70, speed: 36, size: 0.3,
    light: '#ff7a28', lightPower: 60, core: false, impact: 'none', explosion: 'none', scorch: 1, fires: 18, fireTime: 7, screenFlash: 0.15,
    shader: FIRE_SHADER,
    emitters: [fireCharge, E({ ...fireTrail, name: 'Parede de fogo', rate: 900, life: 0.6, size0: 2.4, size1: 0.8, speed: 6, dir: 'forward', offset: 1.2 }), E({ ...fireSmoke, rate: 120 }), embers(60)],
  },
  fireaura: {
    label: '🔥 Aura de Fogo', icon: '☀️', element: 'fire',
    kind: 'nova', pose: 'crouch', cost: 35, cooldown: 6, castTime: 0.75, recover: 0.85, hideWeapon: false,
    power: 130, damage: 3, force: 28, radius: 18, status: 'fire', burnTime: 9, wind: 11, shake: 2,
    growTime: 0.53, size: 0.6,
    light: '#ff7a28', lightPower: 80, core: false, impact: 'none', explosion: 'fire', exScale: 0.4,
    shock: true, shockColor: '#ff8a30', shockGlow: 2.2, shockRing: true, scorch: 0.8, fires: 24, fireTime: 9,
    shader: FIRE_SHADER,
    emitters: [E({ ...fireCharge, name: 'Chamas girando', rate: 260, offset: 1.6, dir: 'random', speed: 2 }), E({ ...fireTrail, name: 'Frente de fogo', rate: 1200, life: 0.5, size0: 2.5 }), embers(120),
      E({ ...fireSmoke, name: 'Fumaça', when: 'impact', count: 60, rate: 0, life: 4, size0: 2, size1: 6, speed: 5, dir: 'out', alpha: 0.4 })],
  },
  lspear: {
    label: '⚡ Lança de Raio', icon: '🗡️', element: 'lightning',
    kind: 'projectile', pose: 'throw', cost: 20, cooldown: 1.2, castTime: 1.6, recover: 0.35, hideWeapon: true,
    power: 90, damage: 1.2, force: 18, radius: 6, status: 'shock', burnTime: 3, wind: 5, shake: 1.4,
    speed: 85, gravity: 0, size: 0.35, maxTime: 3, count: 1, spread: 0,
    light: '#9cc8ff', lightPower: 80, core: true, impact: 'none', explosion: 'lightning', chargeArcs: 25, chain: 4, chainRange: 12,
    shock: true, shockColor: '#6aa8ff', shockGlow: 2, shockSize: 1.2, shockTime: 0.5, groundArcs: 6, screenFlash: 0.2, scorch: 0.5,
    shader: BOLT_SHADER, emitters: [sparks('charge', 0, 220), plasma('charge'), sparks('trail', 0, 250), sparks('impact', 120)],
  },
  lshock: {
    label: '⚡ Onda de Choque', icon: '🌩️', element: 'lightning',
    kind: 'nova', pose: 'open', cost: 35, cooldown: 5, castTime: 1.2, recover: 1, hideWeapon: false,
    power: 110, damage: 2.6, force: 26, radius: 24, status: 'shock', burnTime: 4, wind: 10, shake: 2.6,
    growTime: 0.57, size: 0.5, levitate: 2.4, hover: 0.6, lockMove: true,
    light: '#9cc8ff', lightPower: 120, core: false, impact: 'none',
    explosion: 'lightning', exScale: 0.25, exPower: 0.7, exSmoke: 0.5, exSmokeTime: 4, exFlare: 0.8,
    shock: true, shockColor: '#5aa6ff', shockGlow: 1.8, shockRing: true, screenFlash: 0.3, shockBolts: 10, groundArcs: 6, chargeArcs: 30, scorch: 0.45,
    shader: BOLT_SHADER, emitters: [sparks('charge', 0, 260), plasma('charge'), sparks('trail', 0, 900), sparks('impact', 150)],
  },
  lstrike: {
    label: '⚡ Relâmpago', icon: '⚡', element: 'lightning',
    kind: 'strike', pose: 'point', cost: 30, cooldown: 4, castTime: 0.4, recover: 0.5, hideWeapon: false,
    power: 160, damage: 3.5, force: 32, radius: 11, status: 'shock', burnTime: 4, wind: 10, shake: 2.4,
    range: 60, delay: 0.6, height: 120, width: 1, size: 0.25,
    light: '#a8c8ff', lightPower: 150, core: true, impact: 'none', column: false, skyBolt: true,
    explosion: 'lightning', screenFlash: 0.55, groundArcs: 8, scorch: 0.7, fires: 4, fireTime: 6, chargeArcs: 12,
    shader: BOLT_SHADER, emitters: [sparks('charge', 0, 120), E({ ...sparks('trail', 0, 160), name: 'Faíscas subindo', dir: 'up' }), sparks('impact', 200)],
  },
  windpalm: {
    label: '🌀 Palma de Vento Cortante', icon: '🌬️', element: 'wind',
    kind: 'cone', pose: 'push', cost: 22, cooldown: 3, castTime: 0.34, recover: 0.5, hideWeapon: true,
    power: 75, damage: 2.2, force: 34, radius: 6, status: 'none', burnTime: 0, wind: 26, shake: 1,
    range: 32, angle: 80, speed: 95, size: 0.3,
    light: '#c8fff0', lightPower: 0, core: false, impact: 'none', explosion: 'none',
    shader: WIND_SHADER, emitters: [windStreaks('trail'), dust, windStreaks('impact')],
  },
};
POWER_TEMPLATES.wprison = {
  label: '🌀 Prisão de Vento', icon: '🫧', element: 'wind',
  kind: 'grab', pose: 'point', cost: 25, cooldown: 6, castTime: 0.3, recover: 0.35, hideWeapon: true,
  power: 22, burst: 30, damage: 0, force: 0, radius: 3, status: 'none', burnTime: 0, wind: 4, shake: 0.5,
  range: 45, grabWidth: 1.4, duration: 4, minDist: 4, follow: 7, lift: 1.5, throwForce: 1, maxThrow: 35, grabSize: 1, bosses: false, size: 0.2,
  light: '#c8fff0', lightPower: 0, core: false, impact: 'none', explosion: 'none', shock: true, shockColor: '#9fe8d8', shockGlow: 1.2, shockRing: false,
  shader: { preset: 'shield', colorA: '#ffffff', colorB: '#cfeee4', intensity: 1.2, noise: 3, speed: 3, fresnel: 2.2, opacity: 0.7, additive: false, glsl: '' },
  emitters: [E({ name: 'Vento girando', when: 'trail', style: 'spark', rate: 60, life: 0.15, size0: 0.09, size1: 0.02, speed: 14, dir: 'random', offset: 0.2, drag: 1, color0: '#ffffff', color1: '#d8fff2', color2: '#9ad8c8', glow: 1.5, ground: false }),
    E({ name: 'Corrente', when: 'charge', style: 'spark', rate: 60, life: 0.25, size0: 0.06, size1: 0.02, speed: 6, dir: 'forward', drag: 0, color0: '#ffffff', color1: '#d8fff2', color2: '#9ad8c8', glow: 1.5, ground: false }),
    E({ name: 'Estouro', when: 'impact', style: 'spark', count: 120, life: 0.4, size0: 0.1, size1: 0.03, speed: 18, drag: 3, color0: '#ffffff', color1: '#d8fff2', color2: '#9ad8c8', glow: 1.5, ground: false })],
};
POWER_TEMPLATES.wtornado = {
  label: '🌪️ Tornado', icon: '🌪️', element: 'wind',
  kind: 'vortex', pose: 'raise', cost: 30, cooldown: 8, castTime: 0.4, recover: 0.6, hideWeapon: true,
  power: 30, edgeDamage: 0.25, damage: 0.8, force: 0, radius: 10, status: 'none', burnTime: 0, wind: 6, shake: 0.4,
  duration: 10, speed: 4, turn: 2.5, minDist: 10, range: 70, height: 50, width: 9, growTime: 1.5, pull: 9, liftForce: 7, bosses: false, size: 0.2,
  light: '#c8d8d0', lightPower: 0, core: false, impact: 'none', explosion: 'none',
  shader: { preset: 'plasma', colorA: '#9aa4a0', colorB: '#4a5250', intensity: 0.9, noise: 3, speed: 4, fresnel: 1.5, opacity: 0.55, additive: false, glsl: '' },
  emitters: [E({ name: 'Poeira girando', when: 'trail', style: 'smoke', rate: 220, life: 1.4, size0: 1.5, size1: 4, speed: 3, dir: 'up', drag: 1, turbulence: 3, color0: '#8a7a64', color1: '#6c604f', color2: '#4a4238', glow: 1, alpha: 0.35 }),
    E({ name: 'Detritos', when: 'trail', style: 'spark', rate: 40, life: 1.2, size0: 0.15, size1: 0.1, speed: 6, dir: 'up', drag: 0.5, color0: '#5a4a36', color1: '#4a3c2c', color2: '#2e261c', glow: 0.6, alpha: 1 })],
};
export const TEMPLATE_LIST = Object.entries(POWER_TEMPLATES).map(([k, t]) => [k, t.label]);
