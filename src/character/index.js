import { CHARACTER_DEFAULTS, normalizeCharacter } from './defaults.js';
import { openCharacterCreator } from './creator.js';

// ---------------------------------------------------------------------------
// Personagem no navegador: guarda neste navegador e abre a criação quando não existe.
//   const character = await ensureCharacter({ name })   → { char, created, settings, reset() }
//     created: true = acabou de criar (o jogo começa do zero: level, quests e cenas já vistas)
//   character.reset()   apaga o personagem e recarrega a página (nova criação, progresso zerado)
// Configurações (roleta, roupa) ficam salvas neste navegador também: o painel dev mexe nelas.
// ---------------------------------------------------------------------------
const KEY = 'mmorpg.character';
const SETTINGS_KEY = 'mmorpg.character.settings';
// o que um personagem novo apaga (save do personagem anterior)
const FRESH_KEYS = ['mmorpg.progress', 'mmorpg.quests', 'mmorpg.cutscenes', 'mmorpg.loadout'];

function loadSettings() {
  const s = { ...CHARACTER_DEFAULTS, pool: [...CHARACTER_DEFAULTS.pool] };
  try { Object.assign(s, JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}); } catch { /* padrão */ }
  return s;
}

// personagem já salvo neste navegador (sem abrir nada): { char | null, enabled }
export function peekCharacter() {
  const settings = loadSettings();
  let char = null;
  try { char = normalizeCharacter(JSON.parse(localStorage.getItem(KEY)), settings); } catch { /* sem personagem */ }
  return { char, enabled: !!settings.enabled };
}

export async function ensureCharacter({ name = '' } = {}) {
  const settings = loadSettings();
  let char = null;
  try { char = normalizeCharacter(JSON.parse(localStorage.getItem(KEY)), settings); } catch { /* sem personagem */ }
  let created = false;
  if (!char && settings.enabled) {
    char = await openCharacterCreator({ settings, name });
    created = true;
    for (const k of FRESH_KEYS) try { localStorage.removeItem(k); } catch { /* nada */ }
    try { localStorage.setItem(KEY, JSON.stringify(char)); } catch { /* sem espaço */ }
  }
  return {
    char, created, settings,
    saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* sem espaço */ } },
    reset() {
      try { localStorage.removeItem(KEY); } catch { /* nada */ }
      window.__leaving = true; // sem a pergunta "sair do site?" (main.js)
      location.reload();
    },
  };
}
