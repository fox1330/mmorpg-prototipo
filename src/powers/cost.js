// ---------------------------------------------------------------------------
// Custo de um poder (o mesmo código roda no navegador e no servidor).
//
// Primeiro gasta a essência. Se não tiver o suficiente e o "desgaste" estiver ligado,
// o que falta sai da VIDA (bloodRate de vida por ponto de essência).
//   - O desgaste nunca mata: se a vida não aguenta, o poder é recusado.
//   - Poder caro demais (desgaste maior que bloodMax da vida máxima): só com a vida
//     CHEIA, e aí custa no máximo bloodMax (ex.: 75%). Sem vida cheia, recusado.
//
//   const c = castCost(life, custo, settings, { tol })
//     → { ok, essence, hp, blood, reason }   reason: 'essence' | 'full' | 'life'
//   payCost(life, c)   desconta (a vida pela função drain, se passada)
// ---------------------------------------------------------------------------
import { techEff } from '../combat/duel.js';

// custo de lançar já com a eficiência da Técnica (settings.techSave por ponto)
export const powerCost = (life, settings) => (settings.cost || 0) * (settings.techSave > 0 ? techEff(life, settings) : 1);

export const COST_DEFAULTS = {
  bloodCast: true, // sem essência, o poder gasta vida
  bloodRate: 1,    // vida por ponto de essência que faltou
  bloodMax: 0.75,  // desgaste máximo (fração da vida máxima), só com vida cheia
};

// tol: folga do servidor (a essência prevista no navegador pode estar um tiquinho acima)
export function castCost(life, cost, s, { tol = 0 } = {}) {
  const none = { ok: true, essence: 0, hp: 0, blood: false };
  if (!life || s.freeCast || !(cost > 0)) return none;
  const ess = Math.max(0, life.essence || 0);
  if (ess >= cost - tol) return { ...none, essence: Math.min(cost, ess) };
  if (!(s.bloodCast ?? COST_DEFAULTS.bloodCast)) return { ok: false, reason: 'essence' };
  let hp = (cost - ess) * (s.bloodRate ?? COST_DEFAULTS.bloodRate);
  const cap = life.maxHp * (s.bloodMax ?? COST_DEFAULTS.bloodMax);
  if (hp > cap) {
    if (life.hp < life.maxHp - 0.5) return { ok: false, reason: 'full' };
    hp = cap;
  }
  if (hp >= life.hp) return { ok: false, reason: 'life' }; // não deixa se matar
  return { ok: true, essence: ess, hp, blood: true };
}

export function payCost(life, c, drain = null) {
  if (!c.ok) return;
  life.essence = Math.max(0, (life.essence || 0) - c.essence);
  if (c.hp > 0) {
    if (drain) drain(life, c.hp);
    else life.hp = Math.max(1, life.hp - c.hp);
  }
}
