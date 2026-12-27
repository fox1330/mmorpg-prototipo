import { createQuestSystem } from './index.js';
import { createQuestUI } from './ui.js';
import { QUEST_DEFAULTS, newQuestState, normalizeQuests, packQuests, unpackQuests, activeObjectives, baseName } from './core.js';

// ---------------------------------------------------------------------------
// Quests no navegador: liga o sistema (src/quests/index.js), a tela (ui.js) e o salvamento.
//   solo: o sistema roda aqui, o estado fica salvo neste navegador (localStorage)
//   multiplayer: o servidor conta e dá a recompensa; aqui só o estado que ele manda
//     (net/mp-game.js chama attachNet e applyNet)
// As quests vêm de assets/quests/quests.json (painel dev → Quests → Editar).
// ---------------------------------------------------------------------------
const SAVE_KEY = 'mmorpg.quests';
export const QUESTS_FILE = 'assets/quests/quests.json';

export function createQuestGame({ MP, health, me, player, progress, saveProgress, npcs, scene, panel = null, onSpawn = null }) {
  const state = newQuestState();
  if (!MP) { try { unpackQuests(JSON.parse(localStorage.getItem(SAVE_KEY)), state); } catch { /* novo */ } }
  let raw = { version: 1, quests: [] }; // JSON como veio do arquivo (o editor mostra este)
  let mpDefs = [];
  let send = null, admin = null; // multiplayer: manda comandos / pedidos de admin ao servidor

  const self = { id: 'me', pos: player.position, life: me, get progress() { return progress.state; }, get progressSettings() { return progress.settings; }, quests: state };
  function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(packQuests(state))); } catch { /* sem espaço */ } }
  const system = createQuestSystem({
    health, players: () => (MP ? [] : [self]),
    onChange: () => save(),
    onReward: () => saveProgress(),
    onSpawn: onSpawn && ((p, s) => onSpawn(s)), // solo: criaturas que o objetivo invoca
  });
  const settings = system.settings;
  const defs = () => (MP ? mpDefs : system.defs);
  const npcRef = (n) => ({ name: n.name, pos: n.pos, quests: n.def?.quests });

  const skipped = new Set();
  const actions = {
    accept: (id, n) => (send ? send({ t: 'qa', id, i: npcs.list.indexOf(n) }) : system.accept(self, id, npcRef(n))),
    turnIn: (id, n) => (send ? send({ t: 'qt', id, i: npcs.list.indexOf(n) }) : system.turnIn(self, id, npcRef(n))),
    skip: (id) => { skipped.add(id); ui.skipping(id); return send ? send({ t: 'qk', id }) : system.skip(self, id); },
    sceneEnded: (id) => (send ? defs().some((d) => d.startScene === id) && send({ t: 'qs', id }) : system.sceneEnded(self, id)),
    abandon: (id) => (send ? send({ t: 'qx', id }) : system.abandon(self, id)),
    heard: (id, n) => (send ? send({ t: 'qh', id, i: npcs.list.indexOf(n) }) : system.talk(self, n.name, id)), // ouviu a resposta de um "falar com"
  };
  // respostas ("say") dos objetivos "falar com" que valem agora com esse aldeão
  const talkSay = (name) => {
    const out = [], nm = baseName(name).toLowerCase();
    for (const d of defs()) if (state.active[d.id]) for (const i of activeObjectives(state, d)) {
      const o = d.objectives[i];
      if (o.type === 'talk' && o.say && o.npc.trim().toLowerCase() === nm) out.push({ id: d.id, title: d.title, text: o.say });
    }
    return out;
  };
  // solo: falar com o aldeão conta para os objetivos "falar com" (multiplayer: o servidor vê a conversa)
  // os que têm resposta ("say") só contam quando o jogador puxa o assunto na conversa: actions.heard
  if (!MP) npcs.hooks.onTalk = (n, on) => { if (on) system.talk(self, n.name, false); };
  const sayFor = (n) => talkSay(n.name);

  const ui = createQuestUI({ npcs, scene, settings, getDefs: defs, getState: () => state, getLevel: () => progress.state.level || 1, actions, sayFor });

  function setData(data) {
    raw = data && typeof data === 'object' ? data : { version: 1, quests: [] };
    if (MP) mpDefs = normalizeQuests(raw); else system.setDefs(raw);
    ui.refresh();
  }
  // solo: lê o arquivo do jogo (multiplayer: o servidor manda junto ao entrar)
  async function load() {
    try {
      const r = await fetch(QUESTS_FILE + '?' + Date.now(), { cache: 'no-store' });
      if (r.ok) setData(await r.json());
    } catch { /* sem arquivo: sem quests */ }
  }
  if (!MP) load();

  // painel: botões (no multiplayer viram pedidos ao servidor)
  const panelActions = {
    edit() {
      ui.openEditor(raw, async (data, save) => {
        if (save) {
          if (!panel?.post) throw new Error('painel sem servidor');
          const j = await panel.post('/__quests', data);
          if (!j.ok) throw new Error(j.error || 'não salvou');
          if (!MP) setData(data); // multiplayer: o servidor manda de volta para todos
          return '💾 Salvo em ' + QUESTS_FILE;
        }
        if (MP) return 'No multiplayer, use "Aplicar e salvar" (o servidor é quem conta as quests).';
        setData(data);
        return `Aplicado: ${system.defs.length} quests`;
      });
    },
    reload: () => (MP ? admin?.('reload') : load()),
    complete: () => (MP ? admin?.('complete') : system.completeAll(self)),
    reset: () => (MP ? admin?.('reset') : system.reset(self)),
  };

  return {
    save, // também guarda o que foi descoberto (src/explore/)
    settings, state, ui, system, actions: panelActions,
    sceneEnded: actions.sceneEnded, skip: actions.skip, skipped, // puladas nesta sessão: não disparam cena de quest feita
    action: (kind, life) => { if (!MP) system.action(self, kind, life); }, // multiplayer: o servidor conta
    get defs() { return defs(); },
    get raw() { return raw; },
    setData, // editor visual (aba Quests) aplica o que salvou
    update(dt) { if (!MP) system.update(dt); ui.update(dt); },
    // multiplayer
    attachNet(cmd, adm) { send = cmd; admin = adm; },
    applyNet(ev) {
      if (ev.d !== undefined) setData(ev.d);
      if (ev.q !== undefined) unpackQuests(ev.q, state);
    },
  };
}
export { QUEST_DEFAULTS };
