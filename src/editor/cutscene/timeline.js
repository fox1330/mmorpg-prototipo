import { el } from '../form.js';
import { TRACKS, GROUPS, ACTOR_KINDS, SOUNDS, PARTICLE_PRESETS, FX_KINDS } from '../../cutscene/defaults.js';
import { ELEMENTS } from '../../powers/elements.js';

// ---------------------------------------------------------------------------
// Linha do tempo do editor de cutscenes: trilhas, keyframes (losangos), blocos com duração e agulha.
//   const tl = createTimeline(X)   X = { scene(), sel:Set de ids, track(id), t(), seek(t), change(), pick(ids, extra), addKey(trilha, t), ... }
//   tl.el · tl.render() (as trilhas mudaram) · tl.tick() (a cada quadro: agulha) · tl.fit()
// Mouse: arrasta keyframes (todos os selecionados juntos) · pontas do bloco mudam a duração ·
//   duplo clique na trilha cria · arrasto no vazio seleciona em caixa · régua anda no tempo ·
//   rodinha rola · Ctrl + rodinha aproxima · Alt solta do encaixe.
// ---------------------------------------------------------------------------
const HEAD = 236, ROW = 26, RULER = 26;

export const TL_CSS = `
  .tl { position: relative; flex: 1; min-height: 0; overflow: auto; background: #0b1017; user-select: none; }
  .tl-in { position: relative; min-height: 100%; }
  .tl-row { display: flex; height: ${ROW}px; border-bottom: 1px solid rgba(255,255,255,.05); box-sizing: border-box; }
  .tl-row.on .tl-head { background: #1c2c42; } .tl-row.on .tl-lane { background: rgba(110,170,255,.07); }
  .tl-row.mute .tl-lane { opacity: .35; }
  .tl-head { position: sticky; left: 0; z-index: 4; width: ${HEAD}px; flex: 0 0 ${HEAD}px; box-sizing: border-box; background: #121a25; border-right: 1px solid rgba(255,255,255,.12); display: flex; align-items: center; gap: 4px; padding: 0 5px 0 8px; font-size: 12px; cursor: pointer; }
  .tl-head .nm { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .tl-head .nm i { opacity: .55; font-style: normal; }
  .tl-head button { cursor: pointer; border: 0; background: transparent; color: #fff; opacity: .3; font-size: 11px; padding: 2px 3px; border-radius: 4px; } .tl-head button:hover { opacity: 1; background: rgba(255,255,255,.12); } .tl-head button.on { opacity: 1; }
  .tl-group { display: flex; height: 18px; } .tl-group span { position: sticky; left: 0; z-index: 4; width: ${HEAD}px; box-sizing: border-box; background: #0b1017; padding: 3px 8px; font: 700 10px system-ui, sans-serif; color: #8fc3ff; text-transform: uppercase; letter-spacing: .7px; }
  .tl-lane { position: relative; flex: 1; }
  .tl-key { position: absolute; top: 5px; width: 15px; height: 15px; margin-left: -8px; transform: rotate(45deg) scale(.82); border-radius: 3px; background: var(--c); border: 1px solid rgba(0,0,0,.6); box-sizing: border-box; cursor: grab; }
  .tl-key.ev { border-radius: 50%; transform: none; }
  .tl-key.hold { border-radius: 0; transform: scale(.75); }
  .tl-span { position: absolute; top: 2px; height: ${ROW - 6}px; border-radius: 5px; background: color-mix(in srgb, var(--c) 45%, #10161f); border: 1px solid var(--c); box-sizing: border-box; cursor: grab; overflow: hidden; font-size: 10.5px; line-height: ${ROW - 9}px; padding: 0 8px; white-space: nowrap; color: #fff; }
  .tl-span u { position: absolute; top: 0; bottom: 0; width: 6px; cursor: ew-resize; } .tl-span u.l { left: 0; } .tl-span u.r { right: 0; background: rgba(255,255,255,.18); }
  .tl-key.on, .tl-span.on { outline: 2px solid #fff; z-index: 2; filter: brightness(1.25); }
  .tl-top { position: sticky; top: 0; z-index: 6; height: ${RULER}px; display: flex; background: #0e1520; }
  .tl-top .corner { position: sticky; left: 0; z-index: 7; width: ${HEAD}px; flex: 0 0 ${HEAD}px; box-sizing: border-box; background: #0e1520; border-right: 1px solid rgba(255,255,255,.12); border-bottom: 1px solid rgba(255,255,255,.15); font-size: 11px; display: flex; align-items: center; padding: 0 8px; color: #9fb0c4; }
  .tl-top canvas { position: sticky; left: ${HEAD}px; cursor: ew-resize; display: block; }
  .tl-play { position: absolute; top: 0; bottom: 0; width: 0; border-left: 2px solid #ff5a5a; z-index: 3; pointer-events: none; }
  .tl-end { position: absolute; top: ${RULER}px; bottom: 0; width: 7px; margin-left: -3px; z-index: 3; cursor: ew-resize; } .tl-end::after { content: ''; position: absolute; left: 3px; top: 0; bottom: 0; border-left: 2px dashed #ffd76a; opacity: .7; }
  .tl-over { position: absolute; top: ${RULER}px; bottom: 0; background: repeating-linear-gradient(45deg, rgba(0,0,0,.35) 0 8px, rgba(0,0,0,.15) 8px 16px); z-index: 1; pointer-events: none; }
  .tl-box { position: absolute; border: 1px solid #8fc3ff; background: rgba(110,170,255,.15); z-index: 5; pointer-events: none; }
`;

const short = (s, n = 40) => (String(s).length > n ? String(s).slice(0, n) + '…' : String(s));
export function keyLabel(type, k, scene) {
  const actor = (id) => scene.actors.find((a) => a.id === id)?.name || '?';
  switch (type) {
    case 'anim': return (k.loop ? '🔁 ' : '') + k.anim.replace(/^\w+:/, '');
    case 'text': return short(k.who ? `${k.who}: ${k.text}` : k.text);
    case 'sound': return k.src.startsWith('synth:') ? SOUNDS[k.src.slice(6)] || k.src : k.src.slice(5);
    case 'particles': return `${PARTICLE_PRESETS[k.preset]?.name || ''}${k.at ? ' em ' + actor(k.at) : ''}`;
    case 'powerup': return ELEMENTS[k.element]?.name || k.element;
    case 'shake': return `força ${k.amount}`;
    case 'fx': return FX_KINDS.find(([id]) => id === k.kind)?.[1] || k.kind;
    case 'power': return k.power; case 'form': return k.form; case 'weapon': return k.weapon;
    case 'camera': return `${k.attach ? 'segue ' + actor(k.attach) + ' · ' : ''}${k.look ? 'olha ' + actor(k.look) + ' · ' : ''}${k.fov}°`;
    case 'time': return `${k.hour}h`; case 'speed': return `${k.v}x`;
    case 'world': return TRACKS.world.fields[0].opts.find(([id]) => id === k.action)?.[1] || k.action;
    default: return '';
  }
}
export function trackTitle(tr, scene) {
  const T = TRACKS[tr.type], a = scene.actors.find((x) => x.id === tr.actor);
  return { icon: T.icon, name: tr.name || T.name, who: T.actor ? (a ? `${ACTOR_KINDS[a.kind].icon} ${a.name}` : '(sem ator)') : '' };
}

export function createTimeline(X) {
  let zoom = 70; // px por segundo
  const rulerC = el('canvas'), corner = el('div', { class: 'corner' });
  const play = el('div', { class: 'tl-play' }), end = el('div', { class: 'tl-end', title: 'Fim da cena: arraste para mudar a duração' }), over = el('div', { class: 'tl-over' });
  const top = el('div', { class: 'tl-top' }, corner, rulerC);
  const rows = el('div');
  const inner = el('div', { class: 'tl-in' }, top, rows, play, end, over);
  const root = el('div', { class: 'tl' }, inner);
  const els = new Map(); // id do keyframe → { el, k, tr }
  const snap = (t, e) => (e?.altKey ? Math.round(t * 1000) / 1000 : Math.round(Math.round(t * X.scene().fps) / X.scene().fps * 1e4) / 1e4);
  const timeAt = (e) => (e.clientX - root.getBoundingClientRect().left + root.scrollLeft - HEAD) / zoom;

  function sorted() {
    const s = X.scene(), ai = (t) => { const i = s.actors.findIndex((a) => a.id === t.actor); return i < 0 ? 999 : i; };
    const order = Object.keys(TRACKS);
    return GROUPS.map((g) => [g, s.tracks.filter((t) => TRACKS[t.type].group === g).sort((a, b) => ai(a) - ai(b) || order.indexOf(a.type) - order.indexOf(b.type))]).filter(([, l]) => l.length);
  }
  function place(o) {
    const { k, el: e } = o;
    e.style.left = k.t * zoom + 'px';
    if (k.d != null) e.style.width = Math.max(8, k.d * zoom) + 'px';
  }
  function render() {
    const s = X.scene();
    if (!s) return;
    rows.innerHTML = '';
    els.clear();
    for (const [g, list] of sorted()) {
      rows.append(el('div', { class: 'tl-group' }, el('span', {}, g)));
      for (const tr of list) {
        const T = TRACKS[tr.type], n = trackTitle(tr, s);
        const btn = (txt, title, on, fn) => el('button', { title, class: on ? 'on' : '', onclick: (e) => { e.stopPropagation(); fn(); } }, txt);
        const head = el('div', { class: 'tl-head', title: `${n.name}${n.who ? ' · ' + n.who : ''}`, onclick: () => X.pickTrack(tr) }, el('span', {}, n.icon), el('span', { class: 'nm' }, n.who ? [n.who + ' ', el('i', {}, n.name)] : n.name),
          btn('◆+', 'Novo keyframe na agulha', false, () => X.addKey(tr, X.t())),
          btn(tr.mute ? '🚫' : '👁', tr.mute ? 'Ligar a trilha' : 'Desligar a trilha', tr.mute, () => { tr.mute = !tr.mute; X.change(); render(); }),
          btn(tr.lock ? '🔒' : '🔓', 'Travar (não deixa mexer)', tr.lock, () => { tr.lock = !tr.lock; X.change(); render(); }),
          btn('✕', 'Apagar a trilha', false, () => X.removeTrack(tr)));
        const lane = el('div', { class: 'tl-lane' });
        lane._track = tr;
        for (const k of tr.keys) {
          const span = T.mode === 'span', lb = keyLabel(tr.type, k, s);
          const e = el('div', { class: span ? 'tl-span' : 'tl-key' + (T.mode === 'event' ? ' ev' : k.ease === 'hold' ? ' hold' : ''), style: `--c:${T.color}`, title: `${T.name} · ${k.t.toFixed(2)} s${lb ? '\n' + lb : ''}` }, span ? [lb, el('u', { class: 'l' }), el('u', { class: 'r' })] : []);
          const o = { el: e, k, tr };
          e._o = o;
          els.set(k.id, o);
          place(o);
          lane.append(e);
        }
        const row = el('div', { class: 'tl-row' + (tr.mute ? ' mute' : '') }, head, lane);
        row._track = tr;
        rows.append(row);
      }
    }
    if (!s.tracks.length) rows.append(el('div', { style: `padding:18px;margin-left:${HEAD}px;opacity:.6;font-size:13px` }, 'Nenhuma trilha ainda. Adicione atores e trilhas no painel da esquerda.'));
    marks();
    layout();
  }
  function marks() { // destaque do que está selecionado
    for (const [id, o] of els) o.el.classList.toggle('on', X.sel.has(id));
    for (const r of rows.children) if (r._track) r.classList.toggle('on', r._track.id === X.trackSel());
  }
  function layout() {
    const s = X.scene();
    if (!s) return;
    let far = s.duration;
    for (const t of s.tracks) for (const k of t.keys) far = Math.max(far, k.t + (k.d || 0));
    inner.style.width = HEAD + Math.max(far * zoom + 160, root.clientWidth - HEAD - 2) + 'px';
    end.style.left = HEAD + s.duration * zoom + 'px';
    over.style.left = HEAD + s.duration * zoom + 'px'; over.style.right = '0';
    for (const o of els.values()) place(o);
    ruler();
    tick();
  }
  function ruler() {
    const w = Math.max(50, root.clientWidth - HEAD), pr = devicePixelRatio || 1, s = X.scene();
    rulerC.width = w * pr; rulerC.height = RULER * pr; rulerC.style.width = w + 'px'; rulerC.style.height = RULER + 'px';
    const g = rulerC.getContext('2d');
    g.scale(pr, pr);
    g.strokeStyle = 'rgba(255,255,255,.25)'; g.fillStyle = '#b9c6d6'; g.font = '10px system-ui';
    const step = [1 / s.fps, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60, 300].find((x) => x * zoom >= 60) || 600, sub = step / 5;
    const x0 = root.scrollLeft, a = Math.floor(x0 / zoom / sub), b = Math.ceil((x0 + w) / zoom / sub);
    g.beginPath();
    for (let i = a; i <= b; i++) {
      const x = i * sub * zoom - x0, big = i % 5 === 0;
      g.moveTo(x + 0.5, RULER); g.lineTo(x + 0.5, big ? 8 : RULER - 6);
      if (big && i >= 0) { const v = i * sub; g.fillText(v >= 60 ? `${Math.floor(v / 60)}:${(v % 60).toFixed(step < 1 ? 1 : 0).padStart(2, '0')}` : `${+v.toFixed(2)}s`, x + 4, 12); }
    }
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.15)'; g.beginPath(); g.moveTo(0, RULER - 0.5); g.lineTo(w, RULER - 0.5); g.stroke();
  }
  let lastT = -1;
  function tick(follow = false) {
    const t = X.t();
    if (t === lastT && !follow) { play.style.left = HEAD + t * zoom - 1 + 'px'; return; }
    lastT = t;
    play.style.left = HEAD + t * zoom - 1 + 'px';
    const s = X.scene();
    corner.textContent = `${t.toFixed(2)} s / ${s.duration} s · quadro ${Math.round(t * s.fps)}`;
    if (follow) { const x = t * zoom - root.scrollLeft, w = root.clientWidth - HEAD; if (x > w - 30 || x < 0) root.scrollLeft = Math.max(0, t * zoom - 40); }
  }
  function setZoom(z, e = null) {
    const t = e ? timeAt(e) : X.t(), px = e ? e.clientX - root.getBoundingClientRect().left - HEAD : t * zoom - root.scrollLeft;
    zoom = Math.max(3, Math.min(1500, z));
    layout();
    root.scrollLeft = t * zoom - px;
    ruler();
  }

  // ---------- mouse ----------
  let act = null;
  root.addEventListener('wheel', (e) => {
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(zoom * (e.deltaY > 0 ? 1 / 1.18 : 1.18), e); }
  }, { passive: false });
  root.addEventListener('scroll', () => ruler());
  root.addEventListener('dblclick', (e) => {
    const lane = document.elementFromPoint(e.clientX, e.clientY); // (a captura do mouse troca o alvo do evento)
    if (!lane?.classList.contains('tl-lane') || lane._track.lock) return;
    X.addKey(lane._track, Math.max(0, snap(timeAt(e), e)));
  });
  root.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('.tl-head')) return;
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    const hit = e.target.closest('.tl-key,.tl-span');
    if (e.target === rulerC) act = { k: 'scrub' };
    else if (e.target === end) act = { k: 'end' };
    else if (hit) {
      const o = hit._o;
      if (add) { const ids = new Set(X.sel); if (ids.has(o.k.id)) ids.delete(o.k.id); else ids.add(o.k.id); X.pick(ids, o.tr); } else if (!X.sel.has(o.k.id)) X.pick(new Set([o.k.id]), o.tr);
      if (o.tr.lock) return;
      const list = [...X.sel].map((id) => els.get(id)).filter((x) => x && !x.tr.lock);
      act = { k: e.target.matches('u.l') ? 'left' : e.target.matches('u.r') ? 'right' : 'move', o, x: e.clientX, moved: false, solo: !add, list: list.map((x) => ({ ...x, t: x.k.t, d: x.k.d })), t0: o.k.t, d0: o.k.d };
    } else if (e.target.closest('.tl-lane') || e.target === rows || e.target === inner || e.target === root) {
      const r = inner.getBoundingClientRect();
      const tr = e.target.closest('.tl-lane')?._track;
      act = { k: 'box', x: e.clientX - r.left, y: e.clientY - r.top, add, base: add ? new Set(X.sel) : new Set(), tr, el: el('div', { class: 'tl-box' }) };
      inner.append(act.el);
    } else return;
    root.setPointerCapture(e.pointerId);
    move(e);
  });
  function move(e) {
    if (!act) return;
    const s = X.scene();
    if (act.k === 'scrub') X.seek(Math.max(0, Math.min(s.duration, snap(timeAt(e), e))));
    else if (act.k === 'end') { s.duration = Math.max(0.5, snap(timeAt(e), e)); X.change(); layout(); X.formSoon(); } else if (act.k === 'box') {
      const r = inner.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      const b = { l: Math.min(x, act.x), t: Math.min(y, act.y), r: Math.max(x, act.x), b: Math.max(y, act.y) };
      Object.assign(act.el.style, { left: b.l + 'px', top: b.t + 'px', width: b.r - b.l + 'px', height: b.b - b.t + 'px' });
      act.big = act.big || b.r - b.l > 4 || b.b - b.t > 4;
      if (!act.big) return;
      const ids = new Set(act.base);
      for (const [id, o] of els) {
        const q = o.el.getBoundingClientRect();
        if (q.right - r.left > b.l && q.left - r.left < b.r && q.bottom - r.top > b.t && q.top - r.top < b.b) ids.add(id);
      }
      act.ids = ids;
      for (const [id, o] of els) o.el.classList.toggle('on', ids.has(id));
    } else {
      if (!act.moved && Math.abs(e.clientX - act.x) < 3) return;
      act.moved = true;
      const raw = (e.clientX - act.x) / zoom;
      if (act.k === 'move') {
        let dt = snap(act.t0 + raw, e) - act.t0;
        dt = Math.max(dt, -Math.min(...act.list.map((x) => x.t)));
        for (const x of act.list) x.k.t = Math.round((x.t + dt) * 1e4) / 1e4;
      } else if (act.k === 'right') { const dd = snap(act.t0 + act.d0 + raw, e) - act.t0 - act.d0; for (const x of act.list) if (x.d != null) x.k.d = Math.max(0.05, Math.round((x.d + dd) * 1e4) / 1e4); } else {
        const dt = snap(act.t0 + raw, e) - act.t0;
        for (const x of act.list) if (x.d != null) { const q = Math.max(-x.t, Math.min(dt, x.d - 0.05)); x.k.t = Math.round((x.t + q) * 1e4) / 1e4; x.k.d = Math.round((x.d - q) * 1e4) / 1e4; }
      }
      for (const tr of new Set(act.list.map((x) => x.tr))) tr.keys.sort((a, b) => a.t - b.t);
      for (const x of act.list) place(x);
      X.change(); X.formSoon();
    }
  }
  root.addEventListener('pointermove', move);
  const up = () => {
    if (!act) return;
    const a = act;
    act = null;
    if (a.k === 'box') {
      a.el.remove();
      if (a.big) X.pick(a.ids || a.base, null); else if (!a.add) X.pick(new Set(), a.tr || null);
    } else if (a.k === 'end' || a.moved) layout();
    else if (a.o && a.solo && X.sel.size > 1) X.pick(new Set([a.o.k.id]), a.o.tr);
    if (a.o && !a.moved) X.clicked(a.o.k, a.o.tr);
  };
  root.addEventListener('pointerup', up);
  root.addEventListener('pointercancel', up);
  new ResizeObserver(() => layout()).observe(root);

  return { el: root, render, marks, layout, tick, snap, zoomBy: (k) => setZoom(zoom * k), fit() { zoom = Math.max(3, (root.clientWidth - HEAD - 60) / X.scene().duration); root.scrollLeft = 0; layout(); } };
}
