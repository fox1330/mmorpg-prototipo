import { SKILLTREE_FILE, setSkillTree, getSkillTree, skillTreeVersion } from './core.js';

// ---------------------------------------------------------------------------
// Árvore de habilidades no navegador: lê assets/skilltree/tree.json.
// No multiplayer o servidor também manda a árvore dele ao entrar (e quando o editor salva).
//   const skillTree = createSkillTree({ base })
//   skillTree.raw (como está no arquivo) · skillTree.setData(raw) · skillTree.load()
// ---------------------------------------------------------------------------
export function createSkillTree({ base = '' } = {}) {
  let raw = null, fromNet = false;
  // net: veio do servidor (vale mais que o arquivo lido aqui, que pode ser de uma versão publicada antiga)
  function setData(data, net = false) { if (net) fromNet = true; raw = data && typeof data === 'object' ? data : null; setSkillTree(raw); }
  async function load() {
    try {
      const r = await fetch(base + SKILLTREE_FILE + '?' + Date.now(), { cache: 'no-store' });
      if (r.ok && !fromNet) setData(await r.json());
    } catch { /* sem arquivo: só as abas vazias */ }
  }
  const ready = load();
  return {
    ready, load, setData,
    get raw() { return raw || getSkillTree(); },
    get tree() { return getSkillTree(); },
    get version() { return skillTreeVersion(); },
  };
}
