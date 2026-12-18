// ---------------------------------------------------------------------------
// Desbloqueio de poderes (o mesmo código roda no navegador e no servidor).
//
// Um poder fica liberado quando o jogador tem o level pedido E já entregou a quest pedida.
// Não há nada salvo à parte: tudo sai do level (progress.js) e das quests feitas (quests/core.js),
// então o save antigo continua valendo e o multiplayer já sabe de tudo.
//
//   UNLOCKS[idDoPoder] = { level, quest: 'id da quest' (opcional), hint: 'como liberar' }
//   Poderes do Criador de poder (custom): usam def.unlockLevel / def.unlockQuest se existirem;
//   sem isso pedem o level UNLOCK_DEFAULTS.customLevel.
//
//   canUsePower(power, progress, questState, settings) → true/false
//   unlockInfo(power, settings) → { level, quest, hint }
//   unlockedIds(powers, progress, questState, settings) → Set dos ids liberados
// ---------------------------------------------------------------------------
export const UNLOCK_DEFAULTS = {
  enabled: true,     // desligado: todos os poderes liberados (teste)
  customLevel: 15,   // poderes do Criador de poder sem requisito próprio
};

// a progressão do jogo: fogo no começo, raio no meio, vento depois
export const UNLOCKS = {
  fireball: { level: 1, hint: 'Poder inicial' },
  firepalm: { level: 3, hint: 'Chegue ao level 3' },
  fireaura: { level: 4, quest: 'chama-interior', hint: 'Quest "A chama interior" (Mestre Baltar)' },
  lspear: { level: 6, quest: 'chamado-do-trovao', hint: 'Quest "O chamado do trovão" (Lúcia)' },
  lshock: { level: 8, quest: 'chamado-do-trovao', hint: 'Level 8 depois de "O chamado do trovão"' },
  lstrike: { level: 11, quest: 'furia-da-tempestade', hint: 'Quest "Fúria da tempestade" (Mestre Otávio)' },
  windpalm: { level: 13, quest: 'sopro-do-norte', hint: 'Quest "O sopro do norte" (Velho Bento)' },
  wprison: { level: 15, quest: 'sopro-do-norte', hint: 'Level 15 depois de "O sopro do norte"' },
  wtornado: { level: 18, quest: 'olho-do-furacao', hint: 'Quest "O olho do furacão" (Velho Bento)' },
};

export function unlockInfo(p, s = UNLOCK_DEFAULTS) {
  const u = UNLOCKS[p?.id];
  if (u) return u;
  const d = p?.def || {};
  const level = Number.isFinite(+d.unlockLevel) && d.unlockLevel !== '' && d.unlockLevel != null ? Math.max(1, +d.unlockLevel) : s.customLevel;
  const quest = typeof d.unlockQuest === 'string' && d.unlockQuest ? d.unlockQuest : null;
  return { level, quest, hint: quest ? `Level ${level} e a quest "${quest}"` : `Chegue ao level ${level}` };
}

export function canUsePower(p, progress, questState, s = UNLOCK_DEFAULTS) {
  if (!s.enabled || !p) return true;
  const u = unlockInfo(p, s);
  if ((progress?.level || 1) < u.level) return false;
  if (u.quest && !((questState?.done?.[u.quest] | 0) > 0)) return false;
  return true;
}

export function unlockedIds(list, progress, questState, s = UNLOCK_DEFAULTS) {
  return new Set(list.filter((p) => canUsePower(p, progress, questState, s)).map((p) => p.id));
}

// texto curto do que falta ("Nv 6", "Quest")
export function lockLabel(p, progress, questState, s = UNLOCK_DEFAULTS) {
  const u = unlockInfo(p, s);
  if ((progress?.level || 1) < u.level) return `Nv ${u.level}`;
  if (u.quest && !((questState?.done?.[u.quest] | 0) > 0)) return 'Quest';
  return '';
}
