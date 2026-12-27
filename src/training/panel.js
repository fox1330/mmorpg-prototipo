import { GYM, MACHINES } from './gym.js';
import { DUEL_SETTINGS } from './center-sim.js';
// ---------------------------------------------------------------------------
// Painel dev → Mundo → Centro de Treino: treino de Resistência (cada aparelho) e a Mestra Kaede.
// ---------------------------------------------------------------------------
export function buildCenterPanel({ T, expandable }, { goto }) {
  const f = T('world').addFolder('Centro de Treino'); f.close?.();
  f.add({ g: () => goto() }, 'g').name('Ir ao Centro de Treino');
  f.add(GYM, 'enabled').name('Aparelhos ligados');
  const row = (g, o, list) => { for (const [k, n, a, b, s] of list) expandable(g.add(o, k, a, b, s).name(n)); };
  row(f, GYM, [['waveTime', 'Tempo de cada onda (s)', 2, 20, 0.5], ['waves', 'Ondas por tentativa', 1, 40, 1], ['skill', 'Quanto acertar poupa fôlego', 0, 1, 0.05], ['resPower', 'Fôlego por ponto de Resistência (x)', 0, 0.3, 0.005], ['trainMul', 'Treino de Resistência (x)', 0, 20, 0.1], ['agiMul', 'Treino de Agilidade (x)', 0, 20, 0.1],
    ['xpMul', 'XP do personagem (x)', 0, 20, 0.1], ['needBase', 'Treino para o 1º ponto', 1, 1000, 5], ['needPer', 'A mais por ponto que já tem', 0, 100, 1], ['rest', 'Descanso entre tentativas (s)', 0, 30, 0.5]]);
  for (const m of MACHINES) { const g = f.addFolder(m.name); g.close?.(); row(g, m, [['need', 'Resistência para liberar', 0, 500, 1], ['power', 'Força da 1ª onda', 1, 300, 1], ['grow', 'Cresce a cada onda (x)', 1, 2, 0.01], ['xp', 'Treino por onda', 0, 500, 1]]); }
  const d = f.addFolder('Mestra Kaede (agilidade)'); d.close?.(); d.add(DUEL_SETTINGS, 'enabled').name('Aceita lutar');
  row(d, DUEL_SETTINGS, [['hp', 'Vida', 20, 5000, 10], ['hpPer', 'Vida por ponto de Agilidade seu', 0, 200, 1], ['damage', 'Dano (x)', 0, 5, 0.05], ['damagePer', 'Dano por ponto (x)', 0, 0.2, 0.001], ['dodge', 'Esquiva no começo', 0, 1, 0.01], ['dodgeMax', 'Esquiva no máximo', 0, 1, 0.01], ['parry', 'Contra-ataque no começo', 0, 1, 0.01], ['parryMax', 'Contra-ataque no máximo', 0, 1, 0.01], ['aggression', 'Agressividade', 0, 1, 0.05],
    ['hitAgi', 'Agilidade por acerto', 0, 50, 0.1], ['evadeAgi', 'Agilidade por desvio', 0, 50, 0.5], ['parryAgi', 'Agilidade por contra-ataque', 0, 50, 0.5], ['blockRes', 'Resistência por defesa', 0, 50, 0.1], ['winAgi', 'Vitória: Agilidade', 0, 1000, 5], ['winRes', 'Vitória: Resistência', 0, 1000, 1], ['winXp', 'Vitória: XP', 0, 5000, 5]]);
}
