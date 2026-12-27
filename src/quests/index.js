import { QUEST_DEFAULTS, normalizeQuests, newQuestState, canTake, accept, abandon, skipQuest, onAction, onKill, onTalk, onPos, isComplete, turnIn, applyRewards, baseName, activeObjectives } from './core.js';
import { addXp } from '../progress.js';

// ---------------------------------------------------------------------------
// Sistema de quests do lado que manda (solo: navegador; multiplayer: servidor, server/room-sim.js).
// Conta o progresso de cada jogador e entrega as recompensas. Não desenha nada (a tela é ui.js).
//
//   const quests = createQuestSystem({ health, players, onChange, onReward })
//   players() → [{ id, pos (Vector3 vivo), life, progress (progress.js), quests (estado) }]
//   quests.setDefs(json) · quests.defs · quests.settings
//   quests.accept(p, id, npc) · quests.turnIn(p, id, npc) · quests.abandon(p, id) · quests.talk(p, npc, said)
//   quests.update(dt)
// npc = { name, pos } (o aldeão da conversa; serve para conferir a distância)
// onChange(p): o estado do jogador mudou (salvar / mandar pela rede)
// onReward(p, rewards, def): entregou (efeito, mensagem)
// onSpawn(p, invocação, def, i): um objetivo com "spawn" passou a valer → invocar (src/summon.js)
// ---------------------------------------------------------------------------
export function createQuestSystem({ health, players, onChange: changed = () => {}, onReward = () => {}, onSpawn = null }) {
  // objetivos com criaturas para invocar: cada um invoca uma vez por vez que a quest está ativa
  const summoned = new WeakMap(); // estado de quests do jogador → Set('quest#objetivo')
  function checkSpawns(p) {
    if (!onSpawn || !p?.quests) return;
    let seen = summoned.get(p.quests);
    if (!seen) summoned.set(p.quests, (seen = new Set()));
    for (const k of seen) if (!p.quests.active[k.slice(0, k.lastIndexOf('#'))]) seen.delete(k); // quest acabou: pode invocar de novo
    for (const d of defs) {
      if (!p.quests.active[d.id] || !d.objectives.some((o) => o.spawn)) continue;
      for (const i of activeObjectives(p.quests, d)) {
        const o = d.objectives[i], key = d.id + '#' + i;
        if (!o.spawn || seen.has(key)) continue;
        seen.add(key);
        for (const s of o.spawn) { try { onSpawn(p, s, d, i); } catch (e) { console.warn('[quests] invocar', e); } }
      }
    }
  }
  const onChange = (p) => { changed(p); checkSpawns(p); };
  const settings = { ...QUEST_DEFAULTS };
  let defs = [];
  const byId = (id) => defs.find((d) => d.id === id) || null;

  const near = (p, npc) => !npc?.pos || Math.hypot(p.pos.x - npc.pos.x, p.pos.z - npc.pos.z) <= settings.giveRange + 1.5;
  // o NPC com lista de quests (editor) dá/recebe só as dela; sem lista vale o nome (giver / turnIn)
  const matchNpc = (d, field, npc) => {
    if (!npc) return true;
    const byName = baseName(npc.name).toLowerCase() === String(d[field]).toLowerCase();
    if (!Array.isArray(npc.quests)) return byName;
    return npc.quests.includes(d.id) || (field === 'turnIn' && d.turnIn !== d.giver && byName);
  };

  // mortes contam para quem tem a quest e está perto
  health.on('death', (e) => {
    if (!settings.enabled || e.kind === 'player') return;
    for (const p of players()) {
      if (!p.quests || Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z) > settings.killRange) continue;
      if (onKill(p.quests, defs, e)) onChange(p);
    }
  });

  let acc = 0;
  function update(dt) {
    if (!settings.enabled) return;
    acc += dt;
    if (acc < 0.2) return;
    acc = 0;
    for (const p of players()) {
      if (!p.quests) continue;
      checkSpawns(p);
      // quests automáticas (auto): começam sozinhas assim que der
      let auto = false;
      for (const d of defs) if (d.auto && canTake(p.quests, d, p.progress?.level || 1) && accept(p.quests, d)) auto = true;
      if (auto) onPos(p.quests, defs, p.pos);
      if ((p.life?.alive !== false && onPos(p.quests, defs, p.pos)) || auto) onChange(p);
    }
  }

  return {
    settings,
    get defs() { return defs; },
    byId,
    setDefs(data) { defs = normalizeQuests(data); return defs; },
    newState: newQuestState,
    accept(p, id, npc = null) {
      const d = byId(id);
      if (!settings.enabled || !d || !p.quests || !matchNpc(d, 'giver', npc) || !near(p, npc)) return false;
      if (!canTake(p.quests, d, p.progress?.level || 1) || !accept(p.quests, d)) return false;
      if (npc) onTalk(p.quests, defs, npc.name, false); // já está falando com ele
      onPos(p.quests, defs, p.pos);
      onChange(p);
      return true;
    },
    turnIn(p, id, npc = null) {
      const d = byId(id);
      if (!settings.enabled || !d || !p.quests || !matchNpc(d, 'turnIn', npc) || !near(p, npc) || !isComplete(p.quests, d)) return false;
      const r = turnIn(p.quests, d);
      applyRewards(r, { progress: p.progress, progressSettings: p.progressSettings, addXp, life: p.life, health, xpMul: settings.xpMul });
      onReward(p, r, d);
      onChange(p);
      return true;
    },
    // ação de combate (src/quests/actions.js)
    action(p, kind, life = null) { if (settings.enabled && p?.quests && onAction(p.quests, defs, kind, life)) onChange(p); },
    // acabou uma cutscene: começa as quests ligadas a ela (sem precisar falar com o aldeão)
    sceneEnded(p, sceneId) {
      let any = false;
      for (const d of defs) {
        if (!settings.enabled || !d.startScene || d.startScene !== sceneId || !p.quests || !canTake(p.quests, d, p.progress?.level || 1)) continue;
        if (accept(p.quests, d)) { any = true; onPos(p.quests, defs, p.pos); }
      }
      if (any) onChange(p);
      return any;
    },
    skip(p, id) { if (p.quests && skipQuest(p.quests, byId(id))) { onChange(p); return true; } return false; },
    abandon(p, id) { if (p.quests && abandon(p.quests, id)) { onChange(p); return true; } return false; },
    // said: ver onTalk em core.js
    talk(p, npcName, said) { if (settings.enabled && p.quests && onTalk(p.quests, defs, npcName, said)) onChange(p); },
    // painel (teste): completa os objetivos das quests ativas
    completeAll(p) {
      if (!p.quests) return;
      for (const d of defs) { const a = p.quests.active[d.id]; if (a) d.objectives.forEach((o, i) => { a.c[i] = o.count; }); }
      onChange(p);
    },
    reset(p) { if (!p.quests) return; p.quests.active = {}; p.quests.done = {}; onChange(p); },
    update,
  };
}
