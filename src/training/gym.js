// ---------------------------------------------------------------------------
// Treino de resistência (Centro de Treino, src/world/dojo.js). Regras puras: navegador e servidor usam igual.
// A Resistência não se compra mais com pontos: ela sobe aqui, aguentando as ondas de um aparelho.
//
//   MACHINES     { id, name, need (Resistência para liberar), mini (tipo de desafio), power (força da 1ª onda),
//                  grow (quanto cada onda cresce), xp (treino por onda), text }
//   GYM          ajustes gerais (painel dev → Treino)
//   Fôlego 100: cada onda tira  power·grow^(onda-1)·(1 - acerto·skill) / casca(res)
//   casca(res) = 1 + res·resPower : quanto mais resistência, mais ondas dá para aguentar
//   trainNeed(st, id)            treino que falta para o próximo ponto
//   trainXp(st, id, xp) → pontos ganhos (st.train = { res, agi })
//   createGymJudge()             servidor/solo: confere cada onda e diz o prêmio
//     judge.start(p, id) · judge.wave(p, id, n, q) → { train, xp } | null · judge.stop(p)
// ---------------------------------------------------------------------------
import { SPOTS, DOJO_F } from '../world/dojo.js';

export const GYM = {
  enabled: true,
  breath: 100,        // fôlego de cada tentativa
  waveTime: 6,        // s de cada onda
  waves: 12,          // ondas no máximo por tentativa
  skill: 0.8,         // quanto acertar o desafio poupa (0..1)
  resPower: 0.035,    // cada ponto de Resistência aguenta +3,5%
  trainMul: 1,        // treino ganho (x)
  xpMul: 1,           // XP do personagem ganho (x)
  xpWave: 6,          // XP do personagem por onda (cresce com o aparelho e com a onda)
  needBase: 60,       // treino para o 1º ponto
  needPer: 7,         // a mais por ponto que já tem
  agiMul: 1,          // treino de Agilidade ganho na Sala de Combate (x)
  range: 3.2,         // m: distância do aparelho para treinar (servidor confere)
  rest: 3,            // s entre uma tentativa e outra
};
export const MACHINES = [
  { id: 'martelos', name: 'Martelos de Impacto', need: 0, mini: 'ritmo', power: 15, grow: 1.17, xp: 11, k: 1, color: '#ff8a4a',
    text: 'Firme o corpo na hora em que os martelos fecham.', keys: 'Espaço quando o anel encostar no círculo' },
  { id: 'muralha', name: 'Muralha Hidráulica', need: 8, mini: 'segurar', power: 21, grow: 1.18, xp: 17, k: 1.5, color: '#6ab8ff',
    text: 'Empurre a parede de volta sem gastar tudo de uma vez.', keys: 'Segure e solte Espaço para manter a força na faixa verde' },
  { id: 'gravidade', name: 'Plataforma de Gravidade', need: 20, mini: 'equilibrio', power: 30, grow: 1.19, xp: 26, k: 2.2, color: '#b48aff',
    text: 'O peso do corpo dobra a cada onda. Fique em pé.', keys: 'A e D para manter o equilíbrio no centro' },
  { id: 'forno', name: 'Câmara Térmica', need: 38, mini: 'segurar', power: 43, grow: 1.2, xp: 38, k: 3.2, color: '#ff5a2a',
    text: 'Calor de fornalha. Controle a respiração.', keys: 'Segure e solte Espaço para manter o calor na faixa verde' },
  { id: 'bobina', name: 'Bobina de Choque', need: 60, mini: 'sequencia', power: 60, grow: 1.2, xp: 54, k: 4.5, color: '#7ff0ff',
    text: 'Descargas em sequência. Responda antes de cada uma.', keys: 'Aperte as teclas W A S D na ordem que aparece' },
  { id: 'nucleo', name: 'Núcleo de Mil Gravidades', need: 90, mini: 'tudo', power: 88, grow: 1.22, xp: 85, k: 7, color: '#ffd35a',
    text: 'Tudo o que as outras fazem, ao mesmo tempo.', keys: 'O desafio muda a cada onda' },
];
export const machine = (id) => MACHINES.find((m) => m.id === id) || null;
export const unlocked = (m, st) => (st?.attrs?.res | 0) >= m.need;
export const spotY = 0.5 + DOJO_F;
export function nearMachine(pos, range = GYM.range) {
  let best = null, bd = range;
  for (const m of MACHINES) { const s = SPOTS[m.id]; if (!s || Math.abs(pos.y - spotY) > 2.5) continue; const d = Math.hypot(pos.x - s.x, pos.z - s.z); if (d < bd) { bd = d; best = m; } }
  return best;
}

export const shell = (res, G = GYM) => 1 + (res | 0) * G.resPower;
// fôlego que a onda n (1, 2...) tira com um acerto q (0..1)
export const waveCost = (m, n, q, res, G = GYM) => (m.power * Math.pow(m.grow, n - 1) * (1 - Math.min(1, Math.max(0, q)) * G.skill)) / shell(res, G);
export const waveMini = (m, n) => (m.mini === 'tudo' ? ['ritmo', 'segurar', 'equilibrio', 'sequencia'][(n - 1) % 4] : m.mini);
export const waveTrain = (m, n, q, G = GYM) => m.xp * (1 + (n - 1) * 0.22) * (0.35 + 0.65 * q) * G.trainMul;
export const waveXp = (m, n, G = GYM) => Math.round(G.xpWave * m.k * (1 + (n - 1) * 0.2) * G.xpMul);

export const trainNeed = (st, id, G = GYM) => G.needBase + (st.attrs[id] | 0) * G.needPer;
export function trainXp(st, id, xp, G = GYM) {
  if (!(xp > 0) || !(id in st.attrs)) return 0;
  st.train ||= { res: 0, agi: 0 };
  st.train[id] = (st.train[id] || 0) + xp;
  let n = 0;
  while (st.train[id] >= trainNeed(st, id, G) && n < 50) { st.train[id] -= trainNeed(st, id, G); st.attrs[id]++; n++; }
  st.train[id] = Math.round(st.train[id] * 10) / 10;
  return n;
}

// confere as ondas de cada jogador (chave = id): tempo, distância, ordem e fôlego
export function createGymJudge({ clock = () => performance.now() / 1000, G = GYM } = {}) {
  const on = new Map(), last = new Map();
  return {
    start(id, st, pos, mid) {
      const m = machine(mid);
      if (!G.enabled || !m || !unlocked(m, st) || nearMachine(pos, G.range + 1)?.id !== mid) return false;
      const t = clock(); if (t - (last.get(id) ?? -1e9) < G.rest - 0.3) return false;
      on.set(id, { m, n: 0, t, breath: G.breath }); return true;
    },
    wave(id, st, pos, n, q) {
      const s = on.get(id), t = clock(); if (!s) return null;
      q = Math.min(1, Math.max(0, +q || 0));
      if (n !== s.n + 1 || n > G.waves || t - s.t < G.waveTime * 0.8 || nearMachine(pos, G.range + 1.5)?.id !== s.m.id) return null;
      s.breath -= waveCost(s.m, n, q, st.attrs.res, G); s.n = n; s.t = t;
      if (s.breath <= -2) { this.stop(id); return null; }
      return { train: waveTrain(s.m, n, q, G), xp: waveXp(s.m, n, G) };
    },
    stop(id) { if (on.delete(id)) last.set(id, clock()); },
  };
}
