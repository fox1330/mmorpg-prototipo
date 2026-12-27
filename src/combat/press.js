// ---------------------------------------------------------------------------
// Pressão (Aumento Gravitacional e outros poderes que esmagam): quem está preso precisa RESISTIR.
//   Jogador: clica várias vezes na tela (press-ui.js); NPC: resiste sozinho (pressNpc "cliques" por segundo).
//   A barra vai de 0 a 100, cada clique soma pressClick e ela cai pressDecay por segundo: tem que insistir.
//   Resistência (atributo) deixa cada clique mais forte (pressPerRes por ponto); hard = dificuldade do poder.
//
//   pressOn(vida, S, { hard, time, owner, loose, seal })  começa (false = está imune, acabou de se livrar)
//   pressTick(vida, dt, S)                   um passo; true = se livrou agora
//   pressClick(vida, S)                      um clique do jogador (com limite por segundo)
//   pressOff(vida, S, livre)                 acaba
// life.press = { v: 0..100, left, max (0 = sem limite de tempo), hard, owner, n: cliques feitos, loose: anda normalmente }   ·   body.weighT > 0: pesado (não pula, não voa, cai)
// Roda no servidor também; no navegador do multiplayer life.press vem do evento 'press'.
// ---------------------------------------------------------------------------
import { attrsOf } from './poise.js';

export const PRESS_DEFAULTS = {
  pressClick: 3.6,     // quanto cada clique enche a barra (de 100)
  pressPerRes: 0.03,   // cada ponto de Resistência: +3% por clique
  pressDecay: 12,      // quanto a barra cai por segundo
  pressMaxRate: 14,    // cliques contados por segundo, no máximo
  pressNpc: 5,         // NPCs: "cliques" por segundo
  pressBoss: 1.6,      // bosses e mini chefes resistem mais (x)
  pressImmune: 3,      // depois de se livrar: segundos sem poder ser preso de novo
};
const now = () => performance.now() / 1000;
export const pressGain = (life, S) => S.pressClick * (1 + Math.max(0, attrsOf(life)?.res || 0) * S.pressPerRes) * (life.boss ? S.pressBoss : 1) / Math.max(0.1, life.press?.hard || 1);
const human = (life) => life.kind === 'player' || life.kind === 'rplayer';

// seal: sem poderes enquanto durar (jogadores e NPCs). pinned: esmagado de verdade (não salta, não avança)
export const sealed = (life) => !!life?.press?.seal;
export const pinned = (life) => !!life?.press && !life.press.loose;

export function pressOn(life, S, { hard = 1, time = 7, owner = null, loose = false, seal = false } = {}) {
  if (!life?.alive || life.safe || (life.pressFree || 0) > now()) return false;
  life.press = { v: 0, left: time, max: time, hard, owner, budget: 3, n: 0, loose, seal };
  return true;
}
export function pressTick(life, dt, S) {
  const p = life.press;
  if (!p) return false;
  p.left -= dt;
  if (p.v >= 100) return true; // o último clique encheu a barra
  p.budget = Math.min(3, p.budget + dt * S.pressMaxRate);
  p.v = Math.max(0, p.v - S.pressDecay * dt);
  if (!human(life)) { p.v += pressGain(life, S) * S.pressNpc * dt; p.n += S.pressNpc * dt; }
  return p.v >= 100;
}
export function pressClick(life, S) {
  const p = life.press;
  if (!p || p.budget < 1) return false;
  p.budget -= 1;
  p.n = (p.n || 0) + 1;
  p.v = Math.min(100, p.v + pressGain(life, S));
  return true;
}
export function pressOff(life, S, freed = false) {
  if (!life?.press) return;
  life.press = null;
  if (freed) life.pressFree = now() + S.pressImmune;
}
// corpo pesado por um instante (renovado enquanto o poder dura): player.js lê
export function weigh(life, time = 0.25) { const b = life.body || life.figure; if (b) b.weighT = Math.max(b.weighT || 0, time); }
