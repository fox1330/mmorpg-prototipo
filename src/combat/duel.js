// ---------------------------------------------------------------------------
// Disputa Técnica (de quem lança) × Resistência (de quem sofre). Usada pelos poderes que prendem
// (Aumento Gravitacional) e por qualquer outro que queira a mesma regra.
//
//   techOf(vida)              pontos de Técnica (jogador: progress.js; NPCs: attrs().tech)
//   techEff(vida, s)          quanto da essência gasta sobra com a Técnica: 1 / (1 + pontos × techSave)
//   duel(quemLança, alvo, s)  → { adv, slow, dmg, hard, free }
//     adv   vantagem = (Técnica + duelBase) / (Resistência + duelBase)   1 = empatados
//     slow  velocidade do alvo (0..1): slowK no empate; menor com mais Técnica; volta a 1 quando adv <= duelFree
//     dmg   dano x · hard  dificuldade de resistir x · free  anda normalmente (sem lentidão nem peso)
//   gapCost(quemLança, alvo, s)  quanto a essência encarece contra alguém mais forte (1 = igual ou mais fraco):
//     força do alvo = raiz de (vida máxima dele ÷ sua) × (atributos dele + duelBase) ÷ (seus + duelBase), elevada a gapK; até gapMax
// s = atributos do poder: slowK, slowMin, duelBase, duelK, duelFree, duelDmg, duelHard
// ---------------------------------------------------------------------------
import { attrsOf } from './poise.js';

export const techOf = (life) => Math.max(0, attrsOf(life)?.tech || 0);
export const resOf = (life) => Math.max(0, attrsOf(life)?.res || 0);
export const techEff = (life, s) => 1 / (1 + techOf(life) * Math.max(0, s?.techSave || 0));
const total = (life) => { const a = attrsOf(life); return a ? Math.max(0, a.str || 0) + Math.max(0, a.res || 0) + Math.max(0, a.tech || 0) : 0; };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function gapCost(by, target, s) {
  if (!(s.gapK > 0) || !by || !target) return 1;
  const base = Math.max(0.1, s.duelBase), hp = Math.max(1, target.maxHp || 1) / Math.max(1, by.maxHp || 1);
  const r = Math.sqrt(hp * (total(target) + base) / (total(by) + base));
  return clamp(Math.pow(r, s.gapK), 1, Math.max(1, s.gapMax));
}

// quanto custa cada tentativa de se livrar (gravidade): força do alvo = raiz de (vida máxima dele ÷ a de quem prende) × (Força e Técnica dele
// + duelBase) ÷ duelBase, elevada a resistForce; mínimo 1, máximo resistMax. A Resistência entra à parte (resistPerRes) e a Técnica de
// quem prende só economiza (techEff): não diminui a força do alvo
export function strainOf(by, target, s) {
  if (!(s.resistForce > 0) || !by || !target) return 1;
  const base = Math.max(0.1, s.duelBase), a = attrsOf(target) || {}, hp = Math.max(1, target.maxHp || 1) / Math.max(1, by.maxHp || 1);
  const r = Math.sqrt(hp * (Math.max(0, a.str || 0) + Math.max(0, a.tech || 0) + base) / base);
  return clamp(Math.pow(r, s.resistForce), 1, Math.max(1, s.resistMax));
}

export function duel(by, target, s) {
  const base = Math.max(0.1, s.duelBase), adv = Math.pow((techOf(by) + base) / (resOf(target) + base), s.duelK);
  const free = s.duelK > 0 && adv <= s.duelFree;
  const push = free ? 0 : s.duelK > 0 ? (adv - s.duelFree) / Math.max(0.05, 1 - s.duelFree) : 1;
  const slow = free ? 1 : clamp(Math.pow(clamp(s.slowK, 0.01, 1), push), Math.min(s.slowMin, s.slowK), 1);
  return { adv, free, slow, dmg: clamp(Math.pow(adv, s.duelDmg), 0.2, 4), hard: clamp(Math.pow(adv, s.duelHard), 0.25, 5) };
}
