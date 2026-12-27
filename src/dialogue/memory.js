// ---------------------------------------------------------------------------
// Memória leve das conversas: o que este jogador já conversou com cada NPC. Só neste navegador (localStorage),
// só para dar naturalidade: não vale recompensa nenhuma e não vai para o servidor.
//   const memory = createTalkMemory(() => localStorage)    (ou um objeto igual, no teste)
//   const m = memory.of(jogador, npcId)         m = { n: conversas, aff: afinidade -9..9, asked: { assunto: vezes },
//                                                     last: [últimas saudações], li: próxima fala solta }
//   memory.knows(jogador, npcId, assunto?)      já falou com ele / já ouviu isso dele
//   memory.save()
// ---------------------------------------------------------------------------
const KEY = 'mmorpg.conversas';
const MAX_PLAYERS = 4, MAX_NPCS = 200;

const clean = (m) => ({
  n: Math.max(0, m?.n | 0), aff: Math.max(-9, Math.min(9, m?.aff | 0)), li: Math.max(0, m?.li | 0),
  asked: m?.asked && typeof m.asked === 'object' && !Array.isArray(m.asked) ? { ...m.asked } : {},
  last: Array.isArray(m?.last) ? m.last.slice(-3).map(Number) : [],
});

export function createTalkMemory(getStorage = () => null) {
  let data = null;
  // só na hora de usar: no servidor não existe localStorage e o navegador pode recusar
  const store = () => { try { return getStorage() || null; } catch { return null; } };
  function load() {
    if (data) return data;
    try { data = JSON.parse(store()?.getItem(KEY) || 'null'); } catch { data = null; }
    if (!data || typeof data !== 'object' || !data.p || typeof data.p !== 'object') data = { v: 1, p: {} };
    return data;
  }
  return {
    of(player, npc) {
      const d = load(), who = 'j:' + String(player || '').toLowerCase().slice(0, 40);
      const all = (d.p[who] = d.p[who] && typeof d.p[who] === 'object' ? d.p[who] : {});
      d.u = [who, ...(Array.isArray(d.u) ? d.u : Object.keys(d.p)).filter((k) => k !== who)]; // o mais recente primeiro
      for (const k of d.u.splice(MAX_PLAYERS)) delete d.p[k];
      const id = 'n:' + npc;
      const m = clean(all[id]);
      delete all[id]; all[id] = m; // os que ele fala mais ficam no fim (os primeiros saem quando enche)
      const ids = Object.keys(all);
      for (const k of ids.slice(0, Math.max(0, ids.length - MAX_NPCS))) delete all[k];
      return m;
    },
    // o jogador já falou com esse NPC (ou já ouviu esse assunto dele)?
    knows(player, npc, topic = '') {
      const m = load().p['j:' + String(player || '').toLowerCase().slice(0, 40)]?.['n:' + npc];
      return !!m && (topic ? !!m.asked?.[topic] : (m.n | 0) > 0);
    },
    save() { try { store()?.setItem(KEY, JSON.stringify(load())); } catch { /* sem espaço ou sem permissão: a conversa funciona igual */ } },
    clear() { data = { v: 1, p: {} }; try { store()?.removeItem(KEY); } catch { /* nada */ } },
  };
}
