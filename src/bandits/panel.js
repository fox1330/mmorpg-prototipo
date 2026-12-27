// ---------------------------------------------------------------------------
// Painel dev → Seres → Bandidos: ajustes gerais, cada tipo (vida, dano, IA, poderes, recompensa)
// e botões de teste. actions: { respawn(), goto(lugar) } (multiplayer: mp-game troca por pedidos)
// ---------------------------------------------------------------------------
import { ALLEY, CAMP } from '../world/districts.js';

export const BANDIT_PLACES = {
  beco: { x: (ALLEY.x0 + ALLEY.x1) / 2, z: ALLEY.z0 - 6 },
  esconderijo: { x: CAMP.x - CAMP.r - 8, z: CAMP.z },
};

export function buildBanditPanel({ T, expandable }, { settings, types, actions }) {
  const f = T('beings').addFolder('Bandidos');
  const act = new Proxy({}, { get: (_, k) => (...a) => actions[k]?.(...a) });
  f.add(settings, 'enabled').name('Atacam');
  f.add(settings, 'showNames').name('Nome sobre a cabeça');
  const G = {
    aggroRange: ['Veem o jogador a (m)', 2, 60, 0.5], leash: ['Desistem longe de casa (m)', 5, 200, 1], callRange: ['Chamam parceiros até (m)', 0, 60, 0.5],
    respawn: ['Bandido volta em (s)', 5, 1200, 5], bossRespawn: ['Mini chefe volta em (s)', 10, 3600, 10], healDelay: ['Espera para se recuperar (s)', 0, 120, 1], homeHeal: ['Bandido recupera (fração/s)', 0, 2, 0.01], bossHeal: ['Mini chefe recupera (fração/s)', 0, 2, 0.01],
    xpRange: ['Recompensa para quem está até (m)', 5, 300, 1], damageMul: ['Dano de todos (x)', 0, 5, 0.05], hpMul: ['Vida de todos (x)', 0.1, 10, 0.05],
  };
  for (const [k, v] of Object.entries(G)) expandable(f.add(settings, k, v[1], v[2], v[3]).name(v[0]));
  const ft = f.addFolder('Teste');
  ft.add({ r: () => act.respawn() }, 'r').name('Todos voltam (vida cheia)');
  ft.add({ g: () => act.goto('beco') }, 'g').name('Ir aos galpões (cidade)');
  ft.add({ g: () => act.goto('esconderijo') }, 'g').name('Ir ao esconderijo');
  const K = {
    hp: ['Vida', 10, 20000, 10], damage: ['Dano dos golpes (x)', 0, 5, 0.05], size: ['Tamanho (x)', 0.5, 2.5, 0.01], speed: ['Velocidade (x)', 0.3, 3, 0.05],
    aggression: ['Agressividade', 0, 1, 0.01], comboMax: ['Golpes seguidos', 1, 8, 1], dodge: ['Chance de esquivar', 0, 1, 0.01], parry: ['Chance de aparar', 0, 1, 0.01],
    grab: ['Chance de agarrar', 0, 1, 0.01], escape: ['Chance de escapar', 0, 1, 0.01], knockResist: ['Resiste a empurrão', 0, 1, 0.01],
    str: ['Atributo Força (quebra a barra de resistência)', 0, 200, 1], res: ['Atributo Resistência (barra maior)', 0, 200, 1], tech: ['Atributo Técnica (poderes que prendem)', 0, 200, 1],
    powerCd: ['Recarga dos poderes (s)', 0.5, 60, 0.5], xp: ['Recompensa (XP)', 0, 100000, 5],
  };
  for (const [id, t] of Object.entries(types)) {
    const fk = f.addFolder((t.boss ? '☠ ' : '') + t.name);
    fk.close?.();
    for (const [k, v] of Object.entries(K)) if (k in t) expandable(fk.add(t, k, v[1], v[2], v[3]).name(v[0]));
    if ('knockResist' in t === false) { t.knockResist = 0; expandable(fk.add(t, 'knockResist', 0, 1, 0.01).name(K.knockResist[0])); }
    if (t.weapon) fk.add(t, 'weapon', { Punhos: 'fists', Espada: 'sword' }).name('Arma');
    if (Array.isArray(t.money)) {
      const m = { get min() { return t.money[0]; }, set min(v) { t.money[0] = v; }, get max() { return t.money[1]; }, set max(v) { t.money[1] = v; } };
      expandable(fk.add(m, 'min', 0, 10000, 1).name('Dinheiro (mínimo)'));
      expandable(fk.add(m, 'max', 0, 10000, 1).name('Dinheiro (máximo)'));
    }
    if (t.powers) fk.add({ p: t.powers.join(', ') }, 'p').name('Poderes').disable?.();
  }
  return f;
}
