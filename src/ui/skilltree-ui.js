import { powerIcon } from './icons.js';
import { getSkillTree, skillTreeVersion, nodeNeeds, nodeUnlocked, powerNode, ABILITIES } from '../skilltree/core.js';
import { canUsePower, unlockInfo } from '../unlocks.js';
import { elementInfo } from '../powers/elements.js';

// ---------------------------------------------------------------------------
// Tela da árvore de habilidades (tecla K): abas (Combate, Habilidades, Poderes...) com os nós em ramos.
// Os nós e as abas vêm de assets/skilltree/tree.json (editor F4 → aba Árvore).
//   const ui = createSkillTreeUI({ powers, getProgress, getQuests, getQuestDefs, settings, keybinds, learn(id) })
// Nó disponível (level, quest e ramo de cima ok) brilha: o jogador clica nele e em "Aprender" (learn(id)).
//   ui.update(dt)  confere o que acabou de liberar (aviso na tela) e redesenha a árvore aberta
// Layout: cada ramo é uma coluna; a altura de um nó é a quantidade de nós acima dele (requires).
// ---------------------------------------------------------------------------
const COLW = 170, ROWH = 112, CARDW = 146, CARDH = 70, TOP = 34;

export function createSkillTreeUI({ powers, getProgress, getQuests, getQuestDefs, settings, keybinds = null, learn = null }) {
  const css = document.createElement('style');
  css.textContent = `
    #sktree { position: fixed; inset: 0; z-index: 30; display: none; place-items: center; background: rgba(6,8,6,.6); font-family: system-ui, sans-serif; }
    #sktree.on { display: grid; }
    #sktree .box { width: min(820px, 96vw); height: min(640px, 92vh); display: flex; flex-direction: column; background: rgba(22,20,26,.97);
      border: 1px solid rgba(255,200,140,.35); border-radius: 14px; padding: 14px 16px; color: #eef3ea; box-shadow: 0 10px 40px rgba(0,0,0,.5); box-sizing: border-box; }
    #sktree .hd { display: flex; align-items: center; gap: 12px; }
    #sktree h2 { margin: 0; font: 800 18px Georgia, serif; color: #ffe2a0; flex: 1; }
    #sktree .x { border: 0; background: rgba(255,255,255,.08); color: #eef3ea; border-radius: 8px; padding: 5px 10px; cursor: pointer; font: 700 12px system-ui; }
    #sktree .tabs { display: flex; gap: 6px; margin: 10px 0 8px; }
    #sktree .tab { flex: 1; padding: 8px; border-radius: 9px; border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.04); color: #e8dcc4;
      font: 700 13px system-ui; cursor: pointer; }
    #sktree .tab.on { background: rgba(255,190,90,.18); border-color: rgba(255,200,120,.6); color: #ffe7b0; }
    #sktree .tab .n { font-weight: 600; opacity: .7; font-size: 11px; margin-left: 4px; }
    #sktree .view { flex: 1; min-height: 0; overflow: auto; position: relative; border-radius: 10px; background: radial-gradient(ellipse at 50% 0%, rgba(255,200,120,.07), rgba(0,0,0,.18)); }
    #sktree .canvas { position: relative; margin: 0 auto; }
    #sktree svg { position: absolute; inset: 0; pointer-events: none; overflow: visible; }
    #sktree .br { position: absolute; top: 8px; text-align: center; font: 800 11px system-ui; letter-spacing: .08em; text-transform: uppercase; color: #d9c49a; opacity: .8; }
    #sktree .nd { position: absolute; width: ${CARDW}px; height: ${CARDH}px; box-sizing: border-box; border-radius: 12px; padding: 7px 8px; cursor: pointer;
      display: grid; grid-template-columns: 34px 1fr; gap: 2px 7px; align-items: center; border: 1px solid rgba(255,255,255,.14); background: rgba(30,28,36,.95); transition: transform .12s; }
    #sktree .nd:hover { transform: translateY(-2px); }
    #sktree .nd .ic { grid-row: span 2; font-size: 26px; text-align: center; }
    #sktree .nd .nm { font: 700 12.5px system-ui; line-height: 1.15; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
    #sktree .nd .rq { font: 600 10.5px system-ui; opacity: .8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #sktree .nd.ok { border-color: rgba(255,205,110,.85); background: linear-gradient(160deg, rgba(80,58,24,.95), rgba(40,32,26,.95)); box-shadow: 0 0 14px rgba(255,180,60,.35); }
    #sktree .nd.ok .rq { color: #b8f0b0; }
    #sktree .nd.next { border-color: rgba(160,200,255,.45); }
    #sktree .nd.avail { border-color: #9fe0ff; background: linear-gradient(160deg, rgba(30,60,80,.95), rgba(28,30,40,.95)); animation: skpulse 1.4s ease-in-out infinite; }
    #sktree .nd.avail .rq { color: #bfefff; }
    @keyframes skpulse { 0%,100% { box-shadow: 0 0 6px rgba(120,210,255,.3); } 50% { box-shadow: 0 0 18px rgba(120,210,255,.75); } }
    #sktree .learn { margin-top: 7px; padding: 7px 16px; border-radius: 9px; border: 0; cursor: pointer; font: 800 13px system-ui; color: #10202a; background: linear-gradient(#bff0ff, #6ccfff); }
    #sktree .learn:hover { filter: brightness(1.1); }
    #sktree .tab .av { margin-left: 5px; padding: 0 6px; border-radius: 8px; background: #6ccfff; color: #10202a; font: 800 10.5px system-ui; }
    #sktree .nd.lock { opacity: .55; }
    #sktree .nd.lock .ic { filter: grayscale(1); }
    #sktree .nd.sel { outline: 2px solid #ffe7a8; outline-offset: 2px; }
    #sktree .empty { position: absolute; inset: 0; display: grid; place-items: center; opacity: .55; font-size: 14px; text-align: center; padding: 20px; }
    #sktree .info { margin-top: 8px; min-height: 64px; padding: 9px 12px; border-radius: 10px; background: rgba(255,255,255,.04); font-size: 12.5px; line-height: 1.45; }
    #sktree .info b { color: #ffe2a0; font-size: 14px; }
    #sktree .info .rqs { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 5px; }
    #sktree .info .rqs span { padding: 2px 8px; border-radius: 7px; background: rgba(255,255,255,.07); font-size: 11.5px; }
    #sktree .info .rqs .y { background: rgba(120,220,120,.16); color: #b8f0b0; }
    #sktree .info .rqs .n { background: rgba(255,140,110,.14); color: #ffc8b8; }
    #pwnew { position: fixed; left: 50%; top: 30%; transform: translate(-50%, -50%) scale(.9); z-index: 9; pointer-events: none; text-align: center; opacity: 0; transition: opacity .4s, transform .4s;
      font: 800 28px Georgia, serif; color: #ffe7a8; text-shadow: 0 0 18px rgba(255,180,60,.8), 0 2px 4px #000; }
    #pwnew small { display: block; font: 600 14px system-ui, sans-serif; color: #f3ead8; margin-top: 6px; text-shadow: 0 1px 3px #000; }
    #pwnew .big { font-size: 54px; display: block; }
    #pwnew.on { opacity: 1; transform: translate(-50%, -50%) scale(1); }
  `;
  document.head.appendChild(css);

  const scr = document.createElement('div');
  scr.id = 'sktree';
  scr.innerHTML = `<div class="box"><div class="hd"><h2>Árvore de habilidades</h2><button class="x">Fechar (K)</button></div>
    <div class="tabs"></div><div class="view"><div class="canvas"></div></div><div class="info"></div></div>`;
  document.body.appendChild(scr);
  const tabsEl = scr.querySelector('.tabs'), view = scr.querySelector('.view'), canvas = scr.querySelector('.canvas'), info = scr.querySelector('.info');
  scr.querySelector('.x').onclick = () => toggle(false);
  scr.addEventListener('click', (e) => { if (e.target === scr) toggle(false); });

  const banner = document.createElement('div');
  banner.id = 'pwnew';
  document.body.appendChild(banner);
  let bannerT = 0;
  const queue = [];

  let open = false, lastKey = '', tabId = 'habilidades', selId = null;
  function toggle(on = !open) {
    open = !!on;
    scr.classList.toggle('on', open);
    if (open && document.pointerLockElement) document.exitPointerLock?.();
    lastKey = '';
  }
  if (keybinds) {
    keybinds.define('ui.powers', { keys: ['KeyK'], label: 'Árvore de habilidades', group: 'Interface' });
    keybinds.on('ui.powers', (e) => { if (!e?.repeat) toggle(); });
  }
  addEventListener('keydown', (e) => { if (open && e.code === 'Escape') toggle(false); });

  // ---------- o que cada nó mostra ----------
  // tecla do poder: a que o jogador escolheu (powers/loadout.js) ou a do jogo
  const keyOf = (p) => { for (let n = 1; n <= 9; n++) if (powers.slotPower(p.element, n) === p) return n; return p.slot; };
  const myElement = () => getProgress()?.element || powers.settings.element;
  // poder que o nó libera (tecla do elemento do personagem, ou um poder certo)
  function nodePower(n) {
    const [k, v] = n.grants.split(':');
    if (k === 'power') return powers.list.find((p) => p.id === v) || null;
    if (k === 'slot') return powers.list.find((p) => !p.hidden && p.element === myElement() && p.slot === +v && (p.tier || 1) === 1) || null;
    return null;
  }
  function look(n) {
    const [k, v] = n.grants.split(':'), p = nodePower(n), A = k === 'ability' ? ABILITIES[v] : null;
    const name = n.name || p?.name || A?.name || n.id;
    const icon = n.icon || p?.icon || A?.icon || '✦';
    let desc = n.desc || A?.desc || '';
    if (p) desc = (desc ? desc + ' ' : '') + `Tecla ${keyOf(p)} · custo ${Math.round(p.settings.cost || 0)} de essência · recarga ${(+p.settings.cooldown || 0).toFixed(1)} s.`;
    return { name, icon, desc, power: p };
  }
  const questTitle = (id) => getQuestDefs().find((d) => d.id === id)?.title || id;
  const allOff = () => !settings.enabled; // painel → Desbloqueio → ligado: desligado libera tudo (teste)
  // estado do nó: ok (aprendido) · avail (pode aprender: clicar) · next (falta só level/quest) · lock (falta nó de cima)
  function statusOf(n) {
    if (allOff()) return { ok: true, need: {} };
    const p = nodePower(n);
    // poder de outro elemento (grants power:<id>) não é do personagem
    if (p && settings.oneElement && getProgress()?.element && p.element !== getProgress().element) return { ok: false, need: { other: true } };
    if (nodeUnlocked(n.id, getProgress(), getQuests(), getQuestDefs())) return { ok: true, need: {} };
    const need = nodeNeeds(n.id, getProgress(), getQuests(), getQuestDefs());
    return { ok: false, avail: !Object.keys(need).length, need };
  }
  function needText(n, need) {
    if (need.other) return 'Outro elemento';
    const parts = [];
    if (need.level) parts.push(`Nv ${need.level}`);
    if (need.quest) parts.push('quest');
    if (need.requires) parts.push('ramo');
    return parts.length ? '🔒 ' + parts.join(' · ') : '✦ Clique para aprender';
  }

  // nó que não aparece para este personagem: poder de outro elemento, ou tecla genérica (slot:N)
  // cujo poder já tem nó próprio (ex.: técnicas de fogo com níveis)
  function hiddenNode(n) {
    if (allOff()) return false;
    const p = nodePower(n), el = getProgress()?.element;
    if (!p) return n.grants.startsWith('slot:');
    if (settings.oneElement && el && p.element !== el) return true;
    return n.grants.startsWith('slot:') && !!powerNode(p, false);
  }
  const visibleNodes = (tab) => tab.nodes.filter((n) => !hiddenNode(n));

  // ---------- desenho ----------
  function layout(tab) {
    const nodes = visibleNodes(tab), ids = new Map(nodes.map((n) => [n.id, n]));
    const depth = new Map(), branch = new Map();
    const dOf = (n, seen = new Set()) => {
      if (depth.has(n.id)) return depth.get(n.id);
      seen.add(n.id);
      let d = 0;
      for (const r of n.requires) { const p = ids.get(r); if (p && !seen.has(r)) d = Math.max(d, dOf(p, seen) + 1); }
      depth.set(n.id, d); return d;
    };
    const bOf = (n, seen = new Set()) => {
      if (branch.has(n.id)) return branch.get(n.id);
      seen.add(n.id);
      let b = n.branch;
      if (!b) { const p = n.requires.map((r) => ids.get(r)).find((p) => p && !seen.has(p.id)); b = p ? bOf(p, seen) : 'Geral'; }
      branch.set(n.id, b); return b;
    };
    const order = [];
    for (const n of nodes) { dOf(n); const b = bOf(n); if (!order.includes(b)) order.push(b); }
    const pos = new Map(), heads = [];
    let col = 0, maxD = 0;
    for (const b of order) {
      const rows = new Map();
      for (const n of nodes) if (branch.get(n.id) === b) { const d = depth.get(n.id); if (!rows.has(d)) rows.set(d, []); rows.get(d).push(n); maxD = Math.max(maxD, d); }
      const w = Math.max(...[...rows.values()].map((r) => r.length));
      for (const [d, r] of rows) r.forEach((n, i) => pos.set(n.id, { x: (col + i + (w - r.length) / 2) * COLW + (COLW - CARDW) / 2 + 10, y: TOP + d * ROWH + 10 }));
      heads.push({ name: b, x: col * COLW + 10, w: w * COLW });
      col += w;
    }
    return { pos, heads, width: col * COLW + 20, height: TOP + (maxD + 1) * ROWH, ids };
  }

  function drawTabs(tree) {
    tabsEl.innerHTML = '';
    for (const t of tree.tabs) {
      const b = document.createElement('button');
      b.className = 'tab' + (t.id === tabId ? ' on' : '');
      const sts = visibleNodes(t).map(statusOf), got = sts.filter((s) => s.ok).length, av = sts.filter((s) => s.avail).length;
      b.textContent = `${t.icon ? t.icon + ' ' : ''}${t.name}`;
      if (visibleNodes(t).length) { const s = document.createElement('span'); s.className = 'n'; s.textContent = `${got}/${visibleNodes(t).length}`; b.append(s); }
      if (av) { const s = document.createElement('span'); s.className = 'av'; s.textContent = '+' + av; s.title = 'Disponível para aprender'; b.append(s); }
      b.onclick = () => { tabId = t.id; selId = null; lastKey = ''; };
      tabsEl.append(b);
    }
  }

  function drawInfo(n) {
    info.innerHTML = '';
    if (!n) { info.innerHTML = '<span style="opacity:.6">Clique numa habilidade para ver o que ela faz e o que falta. Quando o level, a quest e o ramo de cima batem, ela brilha: clique e aprenda.</span>'; return; }
    const L = look(n), st = statusOf(n);
    const h = document.createElement('div'); const b = document.createElement('b'); b.textContent = `${L.icon} ${L.name}`; h.append(b);
    if (L.power) h.append(`  ·  ${elementInfo(L.power.element).name}`);
    const d = document.createElement('div'); d.textContent = L.desc || ''; d.style.opacity = '.85';
    const rq = document.createElement('div'); rq.className = 'rqs';
    const tag = (text, ok) => { const s = document.createElement('span'); s.className = ok ? 'y' : 'n'; s.textContent = (ok ? '✓ ' : '✗ ') + text; rq.append(s); };
    if (st.need.other) tag('Poder de outro elemento', false);
    else {
      if (n.level > 1) tag(`Level ${n.level}`, !st.need.level);
      if (n.quest) tag(`Quest "${questTitle(n.quest)}"${n.step > 0 ? ` (objetivo ${n.step})` : ''}`, !st.need.quest);
      for (const r of n.requires) { const p = getSkillTree().tabs.flatMap((t) => t.nodes).find((x) => x.id === r); if (p) tag(look(p).name, !(st.need.requires || []).includes(r)); }
      if (!rq.children.length) tag('Sem requisitos', true);
    }
    info.append(h, d, rq);
    if (st.ok) { const ok = document.createElement('div'); ok.style.cssText = 'margin-top:6px;color:#b8f0b0;font-weight:700'; ok.textContent = '✓ Aprendido'; info.append(ok); }
    else if (st.avail && learn) {
      const b = document.createElement('button'); b.className = 'learn'; b.textContent = '✦ Aprender';
      b.onclick = () => { learn(n.id); lastKey = ''; };
      info.append(b);
    }
  }

  function redraw() {
    const tree = getSkillTree();
    if (!tree.tabs.some((t) => t.id === tabId)) tabId = tree.tabs[0]?.id;
    drawTabs(tree);
    const tab = tree.tabs.find((t) => t.id === tabId);
    canvas.innerHTML = '';
    if (!tab || !visibleNodes(tab).length) {
      canvas.style.width = '100%'; canvas.style.height = '100%';
      const e = document.createElement('div'); e.className = 'empty'; e.textContent = 'Nada aqui ainda.'; canvas.append(e);
      drawInfo(null); return;
    }
    const L = layout(tab);
    canvas.style.width = Math.max(L.width, view.clientWidth - 2) + 'px';
    canvas.style.height = L.height + 'px';
    const off = Math.max(0, (view.clientWidth - 2 - L.width) / 2); // centraliza quando sobra espaço
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '100%'); svg.setAttribute('height', L.height);
    canvas.append(svg);
    for (const h of L.heads) { const d = document.createElement('div'); d.className = 'br'; d.style.left = off + h.x + 'px'; d.style.width = h.w + 'px'; d.textContent = h.name; canvas.append(d); }
    const st = new Map(visibleNodes(tab).map((n) => [n.id, statusOf(n)]));
    // linhas: do nó de cima até o de baixo (douradas quando o de cima já está liberado)
    for (const n of visibleNodes(tab)) for (const r of n.requires) {
      const a = L.pos.get(r), b = L.pos.get(n.id);
      if (!a || !b) continue;
      const x1 = off + a.x + CARDW / 2, y1 = a.y + CARDH, x2 = off + b.x + CARDW / 2, y2 = b.y, my = (y1 + y2) / 2;
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`);
      const lit = st.get(r)?.ok;
      path.setAttribute('stroke', lit ? 'rgba(255,200,100,.85)' : 'rgba(255,255,255,.18)');
      path.setAttribute('stroke-width', lit ? '3' : '2'); path.setAttribute('fill', 'none');
      if (!lit) path.setAttribute('stroke-dasharray', '5 5');
      svg.append(path);
    }
    for (const n of visibleNodes(tab)) {
      const p = L.pos.get(n.id), s = st.get(n.id), lk = look(n);
      const d = document.createElement('div');
      d.className = 'nd ' + (s.ok ? 'ok' : s.avail ? 'avail' : s.need.requires || s.need.other ? 'lock' : 'next') + (n.id === selId ? ' sel' : '');
      d.style.left = off + p.x + 'px'; d.style.top = p.y + 'px';
      d.innerHTML = '<div class="ic"></div><div class="nm"></div><div class="rq"></div>';
      if (lk.power) { d.querySelector('.ic').innerHTML = powerIcon(lk.icon, lk.power.element); } else d.querySelector('.ic').textContent = lk.icon;
      d.querySelector('.nm').textContent = lk.name;
      d.querySelector('.rq').textContent = s.ok ? '✓ Aprendido' : needText(n, s.need);
      d.title = lk.desc;
      d.onclick = () => { selId = n.id; lastKey = ''; };
      d.ondblclick = () => { if (s.avail && learn) { learn(n.id); lastKey = ''; } }; // duplo clique: aprende direto
      canvas.append(d);
    }
    drawInfo(visibleNodes(tab).find((n) => n.id === selId) || null);
  }

  // ---------- aviso "nova habilidade" ----------
  function showNew(item) {
    banner.innerHTML = '';
    const big = document.createElement('span'); big.className = 'big'; if (item.element) big.innerHTML = powerIcon(item.icon, item.element); else big.textContent = item.icon;
    const s = document.createElement('small'); s.textContent = item.sub;
    banner.append(big, item.title, s);
    banner.classList.add('on');
    bannerT = 3.6;
    if (item.element) powers.settings.element = item.element; // já troca para o elemento do poder novo
  }
  // o que está liberado agora: nós da árvore + poderes sem nó (regra antiga de unlocks.js)
  function unlockedNow() {
    const out = new Map();
    for (const t of getSkillTree().tabs) for (const n of visibleNodes(t)) { const s = statusOf(n); if (s.ok) out.set('n:' + n.id, n); else if (s.avail) out.set('a:' + n.id, n); }
    for (const p of powers.list) if (!p.hidden && !unlockInfo(p, settings).node && canUsePower(p, getProgress(), getQuests(), settings, getQuestDefs())) out.set('p:' + p.id, p);
    return out;
  }
  function itemOf(key, v) {
    if (key.startsWith('a:')) { const L = look(v); return { icon: L.icon, title: 'Pode aprender!', sub: `${L.name} · abra a árvore (K) e clique para aprender` }; }
    if (key.startsWith('p:')) return { icon: v.icon || '✦', title: 'Novo poder!', sub: `${v.name} · ${elementInfo(v.element).name} · tecla ${keyOf(v)} (K: árvore)`, element: v.element };
    const L = look(v);
    if (L.power) return { icon: L.icon, title: 'Novo poder!', sub: `${L.name} · ${elementInfo(L.power.element).name} · tecla ${keyOf(L.power)} (K: árvore)`, element: L.power.element };
    return { icon: L.icon, title: 'Nova habilidade!', sub: `${L.name} (K: árvore)` };
  }

  let known = null; // chaves liberadas na última olhada (null = ainda não olhou: não avisa o que já tinha)
  let settle = 2; // segundos iniciais sem aviso (save, árvore e poderes do editor ainda carregando)
  let knownVer = -1;
  let learnable = 0; // nós que já dá para aprender (sem popup: o botão da árvore mostra o número)
  function update(dt = 0.016) {
    const now = unlockedNow();
    if (settle > 0) settle -= dt;
    // árvore trocada pelo editor: não avisa o que ela liberou de uma vez
    if (known && settle <= 0 && knownVer === skillTreeVersion()) {
      for (const [k, v] of now) if (!known.has(k) && settings.popups) queue.push(itemOf(k, v));
    }
    known = new Set(now.keys()); knownVer = skillTreeVersion();
    learnable = 0; for (const k of known) if (k.startsWith('a:')) learnable++;
    if (bannerT > 0 && (bannerT -= dt) <= 0) banner.classList.remove('on');
    if (bannerT <= 0 && queue.length) showNew(queue.shift());
    if (!open) return;
    const pr = getProgress();
    const key = [...known].join(',') + '|' + (pr?.level || 1) + '|' + powers.list.length + '|' + skillTreeVersion() + '|' + (pr?.element || '') + '|' + tabId + '|' + selId + '|' + settings.enabled;
    if (key === lastKey) return;
    lastKey = key;
    redraw();
  }
  return { update, toggle, get open() { return open; }, get learnable() { return learnable; }, show(tab) { if (tab) tabId = tab; toggle(true); } };
}
