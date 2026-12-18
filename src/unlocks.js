import { currentObjective } from './quests/core.js';

// ---------------------------------------------------------------------------
// Desbloqueio de poderes (o mesmo código roda no navegador e no servidor).
//
// Cada personagem tem UM elemento (sorteado na criação: src/character/). Com oneElement ligado,
// os poderes dos outros elementos ficam fora. Dentro do elemento, cada tecla (slot) libera assim:
//   tecla 1: aprendida NO MEIO da quest slot1Quest, ao chegar no objetivo slot1Step (1 = primeiro)
//   tecla 2: level slot2Level + quest slot2Quest (vazia = só o level)
//   tecla 3: level slot3Level + quest slot3Quest
// Não há nada salvo à parte: tudo sai do level e do elemento (progress.js) e das quests
// (quests/core.js), então o multiplayer já sabe de tudo.
//
//   UNLOCKS[idDoPoder] = { level, quest, step, hint }   exceção para um poder (por cima da regra da tecla)
//   Poderes do Criador de poder (custom): def.unlockLevel / def.unlockQuest, se existirem
//
//   canUsePower(power, progress, questState, settings, questDefs) → true/false
//   unlockInfo(power, settings) → { level, quest, step, hint }
//   lockLabel(...) → texto curto do que falta ('Nv 6', 'Quest', 'Outro elemento')
// questDefs é opcional: com ele o "objetivo N" é exato; sem ele, vale "os objetivos antes de N começaram".
// ---------------------------------------------------------------------------
export const UNLOCK_DEFAULTS = {
  enabled: true,          // desligado: todos os poderes liberados (teste)
  oneElement: true,       // só o elemento do personagem
  slot1Quest: 'o-despertar', slot1Step: 2,
  slot2Level: 4, slot2Quest: 'chama-interior',
  slot3Level: 10, slot3Quest: '',
};

export const UNLOCKS = {};

const num = (v) => (v !== '' && v != null && Number.isFinite(+v) ? +v : null);

export function unlockInfo(p, s = UNLOCK_DEFAULTS) {
  const u = UNLOCKS[p?.id];
  if (u) return { level: 1, step: 0, quest: null, ...u };
  const d = p?.def || {};
  if (num(d.unlockLevel) != null || d.unlockQuest) {
    const level = Math.max(1, num(d.unlockLevel) || 1), quest = typeof d.unlockQuest === 'string' && d.unlockQuest ? d.unlockQuest : null;
    return { level, quest, step: 0, hint: quest ? `Level ${level} e a quest "${quest}"` : `Chegue ao level ${level}` };
  }
  const slot = Math.max(1, Math.min(3, p?.slot | 0 || 1));
  if (slot === 1) return { level: 1, quest: s.slot1Quest || null, step: Math.max(0, s.slot1Step | 0), hint: 'Desperta durante o primeiro desafio do Mestre Baltar' };
  const level = Math.max(1, s['slot' + slot + 'Level'] | 0), quest = s['slot' + slot + 'Quest'] || null;
  return { level, quest, step: 0, hint: quest ? `Level ${level} e uma quest do Mestre Baltar` : `Chegue ao level ${level}` };
}

// a quest já chegou lá? (entregue, ou ativa e no objetivo "step" ou depois)
export function questReached(questState, id, step = 0, defs = null) {
  if (!id) return true;
  if ((questState?.done?.[id] | 0) > 0) return true;
  const a = questState?.active?.[id];
  if (!a || !(step > 0)) return false;
  const def = defs?.find?.((d) => d.id === id);
  if (def) { const cur = currentObjective(questState, def); return cur < 0 || cur >= step - 1; }
  for (let k = 0; k < step - 1; k++) if (!((a.c?.[k] | 0) > 0)) return false;
  return true;
}

// é de outro elemento? (sem elemento escolhido: vale tudo)
export const otherElement = (p, progress, s = UNLOCK_DEFAULTS) => !!(s.enabled && s.oneElement && progress?.element && p?.element !== progress.element);

export function canUsePower(p, progress, questState, s = UNLOCK_DEFAULTS, defs = null) {
  if (!s.enabled || !p) return true;
  if (otherElement(p, progress, s)) return false;
  const u = unlockInfo(p, s);
  if ((progress?.level || 1) < u.level) return false;
  return questReached(questState, u.quest, u.step, defs);
}

export function unlockedIds(list, progress, questState, s = UNLOCK_DEFAULTS, defs = null) {
  return new Set(list.filter((p) => canUsePower(p, progress, questState, s, defs)).map((p) => p.id));
}

export function lockLabel(p, progress, questState, s = UNLOCK_DEFAULTS, defs = null) {
  if (!s.enabled) return '';
  if (otherElement(p, progress, s)) return 'Outro elemento';
  const u = unlockInfo(p, s);
  if ((progress?.level || 1) < u.level) return `Nv ${u.level}`;
  if (!questReached(questState, u.quest, u.step, defs)) return 'Quest';
  return '';
}
