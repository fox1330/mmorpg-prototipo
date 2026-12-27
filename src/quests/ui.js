import * as THREE from 'three';
import { keyParts } from '../ui/keytext.js';
import { npcQuestIds, activeObjectives, offers, turnIns, isComplete, objectiveText, rewardText, packQuests, normalizeQuests, baseName } from './core.js';
import { terrainHeight } from '../terrain.js';
import { QUEST_ASK } from '../dialogue/common.js';
import { pagesOf } from '../dialogue/data.js';

// ---------------------------------------------------------------------------
// Tela das quests (só navegador): conversa com o aldeão (oferecer / entregar), sinais ! e ?
// sobre as cabeças, lista no canto, avisos e marcadores no mundo (itens para coletar, destinos).
// Lê o estado (solo: o local; multiplayer: o que o servidor manda) e chama as ações:
//   actions.accept(id, npc) · actions.turnIn(id, npc) · actions.abandon(id) · actions.heard(id, npc)
// ---------------------------------------------------------------------------
const css = document.createElement('style');
css.textContent = `
  #qtrack { position: fixed; right: 18px; top: 50%; transform: translateY(-50%); z-index: 5; width: 250px; pointer-events: none;
    font: 12.5px/1.4 system-ui, sans-serif; color: #f3ead8; text-shadow: 0 1px 3px #000, 0 0 2px #000; }
  #qtrack .q { margin-bottom: 8px; padding: 6px 9px; background: rgba(12,10,8,.45); border-radius: 8px; border-left: 3px solid #c9a86a; }
  #qtrack .t { font-weight: 700; color: #ffd76a; display: flex; justify-content: space-between; gap: 6px; }
  #qtrack .t button { pointer-events: auto; background: none; border: 0; color: #f3ead8; opacity: .45; cursor: pointer; font: 700 12px system-ui; padding: 0 2px; }
  #qtrack .t button:hover { opacity: 1; }
  #qtrack .t span { pointer-events: auto; cursor: pointer; }
  #qtrack .hd { pointer-events: auto; cursor: pointer; display: inline-flex; gap: 8px; align-items: center; margin-bottom: 6px; padding: 3px 9px; border-radius: 8px; background: rgba(12,10,8,.45); font-weight: 700; color: #ffd76a; user-select: none; }
  #qtrack .hd small { font-weight: 600; color: #f3ead8; opacity: .75; }
  #qtrack .ab { padding: 4px 0 0 10px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  #qtrack .ab button { pointer-events: auto; cursor: pointer; border-radius: 6px; padding: 2px 9px; font: 600 11.5px system-ui; color: #fff; background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.25); }
  #qtrack .ab button.no { background: rgba(200,60,40,.45); border-color: rgba(255,120,100,.6); }
  /* celular: na lateral esquerda, abaixo da vida (a direita é dos botões de ação). Só o cabeçalho, o nome e o ✕
     pegam o toque: o resto deixa o dedo passar para o joystick que fica embaixo */
  body.touch #qtrack { z-index: 8; left: 14px; right: auto; top: 174px; transform: none; width: 190px; max-height: calc(100% - 184px); overflow: hidden; font-size: 11.5px; }
  body.touch #qtrack .t button { font-size: 17px; padding: 2px 8px; margin: -4px -6px -4px 0; opacity: .7; }
  body.touch #qtrack .hd { padding: 6px 12px; }
  /* em pé: acima da barra de poderes */
  @media (orientation: portrait) { body.touch #qtrack { max-height: calc(100% - 174px - 360px); } }
  #qtrack .o { padding-left: 10px; opacity: .92; }
  #qtrack .o.ok { color: #9fe58a; opacity: .8; }
  #qtrack .o.later { opacity: .5; }
  #qtrack .tip { padding: 1px 0 2px 22px; font-size: 11.5px; opacity: .85; }
  #qtrack .tip kbd { display: inline-block; padding: 0 5px; margin: 0 1px; font: 700 10.5px/1.5 system-ui, sans-serif; color: #241a0c; background: #f3dfb2; border-radius: 4px; text-shadow: none; }
  #qtrack .ready { padding-left: 10px; color: #ffe86a; font-weight: 600; }
  #qtoast { position: fixed; left: 50%; top: 18%; transform: translateX(-50%); z-index: 8; pointer-events: none; text-align: center;
    font: 700 22px Georgia, serif; color: #ffe2a0; text-shadow: 0 2px 8px #000, 0 0 3px #000; opacity: 0; transition: opacity .35s; }
  #qtoast small { display: block; font: 600 14px system-ui, sans-serif; color: #f3ead8; margin-top: 4px; }
  #qtoast.on { opacity: 1; }
  #qedit { position: fixed; inset: 0; z-index: 50; background: rgba(0,0,0,.55); display: none; align-items: center; justify-content: center; }
  #qedit > div { width: min(820px, 94vw); height: min(640px, 88vh); background: #16181d; border: 1px solid #3a3f4a; border-radius: 12px; display: flex; flex-direction: column; padding: 12px; gap: 8px; font: 13px system-ui, sans-serif; color: #dfe3ea; }
  #qedit textarea { flex: 1; background: #0e1014; color: #d8f0c8; border: 1px solid #2b3038; border-radius: 8px; padding: 10px; font: 12.5px/1.45 Consolas, monospace; resize: none; }
  #qedit .row { display: flex; gap: 8px; align-items: center; }
  #qedit .row span { flex: 1; opacity: .75; }
  #qedit .row span.err { color: #ff9a8a; opacity: 1; }
  #qedit button { background: rgba(106,168,255,.18); color: #fff; border: 1px solid rgba(106,168,255,.4); border-radius: 7px; padding: 6px 14px; cursor: pointer; font-weight: 600; }
`;
document.head.appendChild(css);

// sayFor(npc) → [{ id, title, text }]: respostas dos objetivos "falar com" desta conversa (game.js)
// "say" e "done" com linhas em branco viram várias falas
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

export function createQuestUI({ npcs, scene, settings, getDefs, getState, getLevel, actions, sayFor = () => [] }) {
  const track = document.createElement('div'); track.id = 'qtrack'; document.body.appendChild(track);
  const toastEl = document.createElement('div'); toastEl.id = 'qtoast'; document.body.appendChild(toastEl);
  let toastT = 0;
  function toast(title, sub = '') {
    toastEl.innerHTML = '';
    toastEl.append(title);
    if (sub) { const s = document.createElement('small'); s.textContent = sub; toastEl.append(s); }
    toastEl.classList.add('on');
    toastT = 3.2;
  }

  const objLines = (q, st) => q.objectives.map((o, i) => `${(st.active[q.id]?.c[i] | 0) >= o.count ? '✔' : '•'} ${objectiveText(o, st.active[q.id]?.c[i] | 0)}`).join('\n');

  // ---------- conversa ----------
  // cada quest vira uma opção em destaque: o jogador puxa o assunto quando quiser (src/dialogue/engine.js)
  const vary = (list, id) => list[[...id].reduce((s, c) => s + c.charCodeAt(0), 0) % list.length];
  npcs.hooks.dialog = (npc) => {
    if (!settings.enabled) return [];
    const defs = getDefs(), st = getState(), out = [];
    // objetivo "falar com": a resposta que o aldeão tem para essa quest
    for (const s of sayFor(npc)) out.push({ kind: 'quest', tag: '💬 ' + s.title, label: QUEST_ASK.talk[0], run: () => { actions.heard(s.id, npc); return pagesOf(s.text).map((text) => ({ title: s.title, text })); } });
    for (const q of turnIns(defs, st, npc.name, npcQuestIds(npc))) {
      const reward = rewardText(q.rewards, settings.xpMul);
      if (isComplete(st, q)) {
        out.push({ kind: 'quest', tag: '✔ ' + q.title, label: vary(QUEST_ASK.ready, q.id), run: () => [{ title: '✔ ' + q.title, text: q.ask || 'Fez tudo o que eu pedi?', sub: `Recompensa: ${reward}`,
          choices: [
            { label: q.askLabel || 'Entregar', act: () => { actions.turnIn(q.id, npc); return pagesOf(q.done || 'Obrigado!').map((text, i) => (i ? { text } : { text, sub: `Recebeu: ${reward}` })); } },
            { label: 'Depois eu entrego', act: () => [{ text: 'Sem pressa. Estou por aqui.' }] },
          ] }] });
      } else out.push({ kind: 'quest', tag: '… ' + q.title, label: vary(QUEST_ASK.progress, q.id), run: () => [{ title: q.title, text: q.progress || 'Ainda falta um pouco.', sub: objLines(q, st),
        ...(q.skippable ? { choices: [{ label: 'Vou continuar', act: () => [{ text: 'Assim que eu gosto.' }] }, { label: 'Pular (sem recompensa)', act: () => { actions.skip(q.id); return [{ text: 'Tudo bem. Se quiser treinar, estou sempre aqui.' }]; } }] } : {}) }] });
    }
    for (const q of offers(defs, st, npc.name, getLevel(), npcQuestIds(npc))) {
      out.push({ kind: 'quest', tag: '❗ ' + q.title, label: vary(QUEST_ASK.offer, q.id), run: () => [{ title: '❗ ' + q.title, text: q.offer, sub: `${objLines(q, st)}\nRecompensa: ${rewardText(q.rewards, settings.xpMul)}`,
        choices: [
          { label: 'Aceitar', act: () => { actions.accept(q.id, npc); return [{ text: 'Conto com você!' }]; } },
          { label: 'Agora não', act: () => [{ text: 'Tudo bem. Se mudar de ideia, é só falar comigo.' }] },
        ] }] });
    }
    return out;
  };
  npcs.hooks.mark = (npc) => {
    if (!settings.enabled || !settings.markers) return null;
    const defs = getDefs(), st = getState();
    const ti = turnIns(defs, st, npc.name, npcQuestIds(npc));
    if (ti.some((q) => isComplete(st, q))) return '?';
    // é com ele o objetivo "falar com" da vez
    for (const q of defs) if (st.active[q.id]) for (const i of activeObjectives(st, q)) { const o = q.objectives[i]; if (o.type === 'talk' && same(o.npc, baseName(npc.name))) return '💬'; }
    if (offers(defs, st, npc.name, getLevel(), npcQuestIds(npc)).length) return '!';
    return ti.length ? '…' : null;
  };

  // ---------- marcadores no mundo ----------
  const group = new THREE.Group();
  scene.add(group);
  const herbGeo = new THREE.OctahedronGeometry(0.32, 0);
  const herbMat = new THREE.MeshBasicMaterial({ color: 0x7dff6a, transparent: true, opacity: 0.9 });
  const ringGeo = new THREE.RingGeometry(0.0, 1, 40);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false });
  const beamGeo = new THREE.CylinderGeometry(0.25, 0.25, 30, 8, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.22, depthWrite: false });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x7dff6a, transparent: true, opacity: 0.18, depthWrite: false });
  const glowGeo = new THREE.CylinderGeometry(0.12, 0.12, 6, 6, 1, true);
  let items = [];
  function buildMarkers() {
    for (const m of group.children.slice()) group.remove(m);
    items = [];
    if (!settings.enabled || !settings.markers) return;
    const defs = getDefs(), st = getState();
    for (const q of defs) {
      const a = st.active[q.id];
      if (!a) continue;
      q.objectives.forEach((o, i) => {
        if ((a.c[i] | 0) >= o.count || !activeObjectives(st, q).includes(i)) return;
        if (o.type === 'goto') {
          const y = terrainHeight(o.x, o.z);
          const ring = new THREE.Mesh(ringGeo, ringMat); ring.rotation.x = -Math.PI / 2; ring.scale.setScalar(o.r); ring.position.set(o.x, y + 0.15, o.z);
          const beam = new THREE.Mesh(beamGeo, beamMat); beam.position.set(o.x, y + 15, o.z);
          group.add(ring, beam);
        } else if (o.type === 'collect') {
          o.spots.forEach((s, k) => {
            if (a.got[i]?.includes(k)) return;
            const y = terrainHeight(s.x, s.z);
            const m = new THREE.Mesh(herbGeo, herbMat); m.position.set(s.x, y + 0.8, s.z);
            const g = new THREE.Mesh(glowGeo, glowMat); g.position.set(s.x, y + 3, s.z);
            group.add(m, g);
            items.push({ m, y: y + 0.8, ph: k * 1.7 });
          });
        }
      });
    }
  }

  // ---------- lista no canto e avisos (comparando com o estado anterior) ----------
  let lastSig = '', prev = null, t = 0, skipId = null;
  // o que o jogador escondeu da lista (só a lista: a quest continua valendo). Fica salvo neste aparelho.
  //   ✕ no cartão = esconde a quest · cabeçalho "Tarefas" = recolhe / abre a lista toda
  //   tocar no nome da quest = opções (abandonar, com confirmação na própria lista: confirm() some no celular)
  const KEY = 'qtrack-ui';
  const ui = (() => { try { const v = JSON.parse(localStorage.getItem(KEY)); return { hidden: v.hidden || [], collapsed: !!v.collapsed }; } catch { return { hidden: [], collapsed: false }; } })();
  const saveUi = () => { try { localStorage.setItem(KEY, JSON.stringify(ui)); } catch { /* sem armazenamento */ } };
  let showHidden = false, menu = null, sure = null;
  // o toque também solta mousedown no jogo (ataque): o botão segura o evento
  const tap = (el, fn) => { el.addEventListener('pointerdown', (e) => e.stopPropagation()); el.onclick = (e) => { e.stopPropagation(); fn(); render(); }; return el; };
  function render() {
    track.innerHTML = '';
    track.style.display = settings.enabled && settings.tracker ? 'block' : 'none';
    const defs = getDefs(), st = getState();
    const active = defs.filter((q) => st.active[q.id]);
    // quest que não está mais ativa sai da lista de escondidas (aceitar de novo = aparece)
    const keep = ui.hidden.filter((id) => st.active[id]);
    if (keep.length !== ui.hidden.length) { ui.hidden = keep; saveUi(); }
    if (!active.length) return;
    const nHid = active.filter((q) => ui.hidden.includes(q.id)).length;
    const hd = document.createElement('div'); hd.className = 'hd';
    hd.innerHTML = `<span>📜 Tarefas ${ui.collapsed ? '▸' : '▾'}</span>`;
    if (ui.collapsed) hd.insertAdjacentHTML('beforeend', `<small>${active.length}</small>`);
    else if (nHid) hd.insertAdjacentHTML('beforeend', `<small>${showHidden ? 'esconder de novo' : '+' + nHid + ' escondida' + (nHid > 1 ? 's' : '')}</small>`);
    tap(hd, () => { showHidden = false; ui.collapsed = !ui.collapsed; saveUi(); });
    // texto pequeno "+N escondidas": mostra / esconde as que o jogador tirou da lista
    const sm = hd.querySelector('small');
    if (sm && !ui.collapsed && nHid) tap(sm, () => { showHidden = !showHidden; });
    track.append(hd);
    if (ui.collapsed) return;
    for (const q of active) {
      const a = st.active[q.id];
      const hid = ui.hidden.includes(q.id);
      if (hid && !showHidden) continue;
      const box = document.createElement('div'); box.className = 'q';
      if (hid) box.style.opacity = '.55';
      const tt = document.createElement('div'); tt.className = 't';
      const nm = document.createElement('span'); nm.textContent = q.title;
      tap(nm, () => { menu = menu === q.id ? null : q.id; sure = null; });
      const x = document.createElement('button'); x.textContent = hid ? '👁' : '✕'; x.title = hid ? 'Mostrar de novo' : 'Esconder da lista';
      tap(x, () => {
        ui.hidden = hid ? ui.hidden.filter((id) => id !== q.id) : [...ui.hidden, q.id];
        saveUi();
      });
      tt.append(nm, x); box.append(tt);
      if (menu === q.id) {
        const ab = document.createElement('div'); ab.className = 'ab';
        if (sure === q.id) {
          ab.append('Abandonar mesmo?');
          const y = document.createElement('button'); y.className = 'no'; y.textContent = 'Sim, abandonar';
          tap(y, () => { menu = sure = null; actions.abandon(q.id); });
          const n = document.createElement('button'); n.textContent = 'Não';
          tap(n, () => { sure = null; });
          ab.append(y, n);
        } else {
          const b = document.createElement('button'); b.className = 'no'; b.textContent = 'Abandonar quest';
          tap(b, () => { sure = q.id; });
          ab.append(b);
        }
        box.append(ab);
      }
      if (isComplete(st, q)) {
        const r = document.createElement('div'); r.className = 'ready'; r.textContent = `➜ Entregar a ${q.turnIn}`; box.append(r);
      }
      const now = activeObjectives(st, q);
      q.objectives.forEach((o, i) => {
        const have = a.c[i] | 0;
        const d = document.createElement('div'); d.className = 'o' + (have >= o.count ? ' ok' : q.ordered && !now.includes(i) ? ' later' : '');
        d.textContent = (have >= o.count ? '✔ ' : '• ') + objectiveText(o, have);
        box.append(d);
        // lição do tutorial (o que era o cartão do topo): a instrução com as teclas, só no objetivo da vez
        if (o.tip && have < o.count && now.includes(i)) {
          const tp = document.createElement('div'); tp.className = 'tip';
          for (const p of keyParts(o.tip)) if (p.key) { const k = document.createElement('kbd'); k.textContent = p.key; tp.append(k); } else tp.append(p);
          box.append(tp);
        }
      });
      track.append(box);
    }
  }
  function diff(before, st) {
    if (!before) return;
    const defs = getDefs();
    for (const q of defs) {
      const was = before.active[q.id], now = st.active[q.id];
      if (!was && now) toast('Quest aceita', q.title);
      else if (was && !now && (st.done[q.id] | 0) > (before.done[q.id] | 0) && skipId === q.id) { skipId = null; toast('Treino pulado', q.title); }
      else if (was && !now && (st.done[q.id] | 0) > (before.done[q.id] | 0)) toast('Quest concluída!', `${q.title} · ${rewardText(q.rewards, settings.xpMul)}`);
      else if (was && now) {
        const wasDone = q.objectives.every((o, i) => (was.c[i] | 0) >= o.count);
        if (!wasDone && isComplete(st, q)) toast('Objetivos cumpridos', `Volte para ${q.turnIn}`);
        else if (!q.ordered) q.objectives.forEach((o, i) => { if ((now.c[i] | 0) > (was.c[i] | 0)) toast(objectiveText(o, now.c[i] | 0), q.title); });
      }
    }
  }

  function update(dt) {
    if (toastT > 0 && (toastT -= dt) <= 0) toastEl.classList.remove('on');
    for (const it of items) { it.m.rotation.y += dt * 1.6; it.m.position.y = it.y + Math.sin(performance.now() / 400 + it.ph) * 0.15; }
    t += dt;
    if (t < 0.15) return;
    t = 0;
    const st = getState();
    const sig = JSON.stringify(packQuests(st)) + settings.enabled + settings.tracker + settings.markers + settings.xpMul + getDefs().length + getLevel() + defsVersion;
    if (sig === lastSig) return;
    lastSig = sig;
    diff(prev, st);
    prev = JSON.parse(JSON.stringify(st));
    render();
    buildMarkers();
  }
  let defsVersion = 0;

  // ---------- editor do JSON (painel dev) ----------
  const ed = document.createElement('div'); ed.id = 'qedit';
  ed.innerHTML = `<div><b>Quests (assets/quests/quests.json)</b><textarea spellcheck="false"></textarea>
    <div class="row"><span></span><button data-a="apply">Aplicar</button><button data-a="save">Aplicar e salvar no arquivo</button><button data-a="close">Fechar</button></div></div>`;
  document.body.appendChild(ed);
  const ta = ed.querySelector('textarea'), msg = ed.querySelector('.row span');
  let edCb = null;
  ed.addEventListener('keydown', (e) => e.stopPropagation());
  ed.onclick = async (e) => {
    const a = e.target.dataset?.a;
    if (a === 'close') { ed.style.display = 'none'; return; }
    if (a !== 'apply' && a !== 'save') return;
    let data;
    try { data = JSON.parse(ta.value); normalizeQuests(data); } catch (err) { msg.className = 'err'; msg.textContent = 'JSON inválido: ' + err.message; return; }
    msg.className = ''; msg.textContent = 'aplicando...';
    try { msg.textContent = (await edCb(data, a === 'save')) || 'ok'; } catch (err) { msg.className = 'err'; msg.textContent = err.message; }
  };

  return {
    update, toast,
    skipping(id) { skipId = id; }, // a quest vai sumir porque foi pulada
    refresh() { defsVersion++; lastSig = ''; },
    // abre o editor com o JSON atual; onApply(data, salvar) → mensagem
    openEditor(data, onApply) { edCb = onApply; ta.value = JSON.stringify(data, null, 2); msg.className = ''; msg.textContent = 'Edite e aplique. Tipos de objetivo: kill, talk, goto, collect, action (veja src/quests/core.js).'; ed.style.display = 'flex'; ta.focus(); },
  };
}
