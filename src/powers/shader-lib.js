import * as THREE from 'three';
import { funnelMaterial, cloudMaterial, spiralMaterial, curtainMaterial, dustFogMaterial } from './wind/tornado.js';
import { windMaterial } from './wind/prison.js';
import { slashMaterial } from './wind/windpalm.js';
import { shellMaterial } from './fx.js';

// ---------------------------------------------------------------------------
// Shaders ORIGINAIS dos poderes do jogo, para o Criador de poder (editor).
// A chave é o "name" do material: um poder do editor feito em cima de um poder do jogo troca o código
// e os valores do material com esse nome (custom/game.js); uma camada pode copiar o código inteiro.
//   GAME_SHADERS[chave] = { label, powers: [ids que usam], live: [uniforms que o poder muda todo quadro] }
//   shaderSource(chave) → { vert, frag, uniforms: [{ n, v }] }   (código e valores de fábrica)
// Poder novo com shader próprio: dê um name ao material, exporte a função e acrescente aqui.
// ---------------------------------------------------------------------------
export const GAME_SHADERS = {
  funil: { label: 'Tornado: funil', powers: ['wtornado'], make: funnelMaterial, live: ['uTime', 'uBottom', 'uTop', 'uR0', 'uR1', 'uReach', 'uOpacity', 'uDark', 'uFire'] },
  nuvem: { label: 'Tornado: nuvem de tempestade', powers: ['wtornado'], make: cloudMaterial, live: ['uTime', 'uCenter', 'uRadius', 'uSag', 'uCover', 'uDark', 'uFire'] },
  espiral: { label: 'Tornado: linhas de ar', powers: ['wtornado'], make: spiralMaterial, live: ['uOpacity'] },
  cortina: { label: 'Tornado: cortina de poeira', powers: ['wtornado'], make: curtainMaterial, live: ['uTime', 'uBase', 'uTop', 'uH', 'uR', 'uThick', 'uHeight', 'uSpin', 'uRise', 'uReach', 'uOpacity', 'uPx', 'uSize', 'uFire'] },
  neblina: { label: 'Tornado: neblina por dentro', powers: ['wtornado'], make: dustFogMaterial, live: ['uAmount', 'uTime', 'uFlow', 'uAspect'] },
  vento: { label: 'Prisão de Vento: fitas', powers: ['wprison'], make: windMaterial, live: ['uTime', 'uOpacity'] },
  lamina: { label: 'Palma Cortante: lâmina', powers: ['windpalm'], make: slashMaterial, live: ['uOpacity'] },
  casca: { label: 'Onda de choque (casca)', powers: ['fireball', 'firepalm', 'fireaura', 'lspear', 'lshock', 'lstrike', 'wprison', 'windpalm', 'wtornado'], make: () => shellMaterial(new THREE.Color(2.2, 0.8, 0.15), 2.2), live: ['uColor', 'uOpacity', 'uPower'] },
};
export const shadersOf = (powerId) => Object.entries(GAME_SHADERS).filter(([, g]) => g.powers.includes(powerId)).map(([k]) => k);

const cache = new Map();
export function shaderSource(key) {
  const g = GAME_SHADERS[key];
  if (!g) return null;
  if (!cache.has(key)) {
    const m = g.make();
    const uniforms = [];
    for (const [n, u] of Object.entries(m.uniforms)) {
      const v = u.value;
      if (/^fog/.test(n)) continue;
      if (typeof v === 'number') uniforms.push({ n, v });
      else if (v?.isColor) uniforms.push({ n, v: [v.r, v.g, v.b].map((x) => +x.toFixed(4)) });
      else if (v?.toArray) uniforms.push({ n, v: v.toArray() });
    }
    cache.set(key, { vert: m.vertexShader, frag: m.fragmentShader, uniforms, side: m.side, additive: m.blending === THREE.AdditiveBlending });
    m.dispose();
  }
  return cache.get(key);
}
