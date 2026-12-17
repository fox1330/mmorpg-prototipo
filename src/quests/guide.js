import { currentObjective, groupStart, groupOf } from './core.js';
import { keyParts } from '../ui/keytext.js';

// ---------------------------------------------------------------------------
// Cartão de lição (tutoriais): para quests em ordem (ordered) cujos objetivos têm `tip`.
// Mostra a instrução da vez com as teclas, o progresso em bolinhas, "Muito bem!" ao cumprir e
// toca a cutscene curta do próximo objetivo (campo scene) antes de devolver o controle.
//   const guide = createQuestGuide({ getDefs, getState, settings, cutscenes: () => cutscenes, ready })
//   guide.update(dt)      ready(): a pessoa está livre (no chão, sem menu) para a cena começar
// ---------------------------------------------------------------------------
const css = document.createElement('style');
css.textContent = `
  #qguide { position: fixed; left: 50%; top: 14px; transform: translate(-50%, -12px); z-index: 6; pointer-events: none; min-width: 300px; max-width: min(560px, 88vw);
    padding: 11px 18px 12px; text-align: center; color: #f6eedd; font: 15px/1.5 system-ui, sans-serif; opacity: 0; transition: opacity .3s, transform .3s;
    background: linear-gradient(rgba(20,16,12,.82), rgba(12,10,8,.82)); border: 1px solid rgba(201,168,106,.45); border-radius: 12px; box-shadow: 0 6px 22px rgba(0,0,0,.35); }
  #qguide.on { opacity: 1; transform: translate(-50%, 0); }
  #qguide .h { font: 600 11px system-ui, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: #c9a86a; }
  #qguide .n { font: 700 18px Georgia, serif; color: #ffe2a0; margin: 1px 0 4px; }
  #qguide kbd { display: inline-block; padding: 0 8px; margin: 0 2px; font: 700 13px/1.65 system-ui, sans-serif; color: #241a0c; background: #f3dfb2; border-radius: 6px; border-bottom: 2px solid #a5844a; }
  #qguide .p { display: flex; gap: 7px; justify-content: center; margin-top: 8px; }
  #qguide .p i { width: 11px; height: 11px; border-radius: 50%; border: 2px solid #c9a86a; transition: background .15s, transform .25s; }
  #qguide .p i.ok { background: #9fe58a; border-color: #9fe58a; transform: scale(1.15); }
  #qguide .l { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 20px; font-size: 13px; text-align: left; }
  #qguide .l > div { display: flex; justify-content: space-between; gap: 8px; }
  #qguide .l b { color: #ffe2a0; }
  #qguide .l .ok { opacity: .5; } #qguide .l .ok b { color: #9fe58a; }
  #qguide .l kbd { padding: 0 5px; font-size: 11px; }
  #qguide.good { border-color: #9fe58a; }
  #qguide.good .n { color: #b6f2a4; }
  body.cs-nohud #qguide { display: none; }
`;
document.head.appendChild(css);

export function createQuestGuide({ getDefs, getState, settings, cutscenes = () => null, ready = () => true }) {
  const el = document.createElement('div'); el.id = 'qguide'; document.body.appendChild(el);
  const last = new Map(); // quest → último objetivo da vez visto (-1 = todos feitos)
  let praise = null;      // { text, t } mostrando "Muito bem!"
  let pending = '';       // cena esperando a hora
  let sig = '', t = 0;

  const add = (cls, text, parent = el, tag = 'div') => { const d = document.createElement(tag); if (cls) d.className = cls; if (text != null) d.textContent = text; parent.append(d); return d; };
  // vários objetivos ao mesmo tempo: lista com as teclas, riscando o que já foi feito
  function drawList(q, i, c) {
    el.innerHTML = '';
    const list = q.objectives.map((_, k) => k).filter((k) => q.objectives[k].tip && !q.objectives[k].with), at = list.indexOf(i);
    add('h', list.length > 1 ? `${q.title} · lição ${at + 1} de ${list.length}` : q.title);
    add('n', 'Use tudo o que aprendeu');
    const box = add('l', null);
    for (const k of groupOf(q, i)) {
      const o = q.objectives[k], have = Math.min(o.count, c[k] | 0), row = add(have >= o.count ? 'ok' : '', null, box);
      const tip = add('', null, row, 'span');
      for (const p of keyParts(o.tip || o.label)) if (p.key) add('', p.key, tip, 'kbd'); else tip.append(p);
      add('', have >= o.count ? '✔' : `${have}/${o.count}`, row, 'b');
    }
    el.classList.remove('good');
  }
  function draw(q, i, have) {
    el.innerHTML = '';
    const o = q.objectives[i] || { label: `Fale com ${q.turnIn}`, tip: 'Chegue perto e aperte {talk} para terminar.', count: 1 }, list = q.objectives.filter((x) => x.tip && !x.with), at = list.indexOf(o);
    add('h', at >= 0 && list.length > 1 ? `${q.title} · lição ${at + 1} de ${list.length}` : q.title);
    if (o.label) add('n', o.label);
    const tip = add('', null);
    for (const p of keyParts(o.tip)) if (p.key) add('', p.key, tip, 'kbd'); else tip.append(p);
    if (o.count > 1) { const bar = add('p', null); for (let k = 0; k < Math.min(o.count, 12); k++) add(k < have ? 'ok' : '', null, bar, 'i'); }
    el.classList.remove('good');
  }
  function drawPraise(text) { el.innerHTML = ''; add('n', text); el.classList.add('good'); }

  return {
    get busy() { return !!praise || !!pending; },
    update(dt) {
      const cs = cutscenes();
      if (praise && (praise.t -= dt) <= 0) { praise = null; sig = ''; }
      // a cena do próximo objetivo: espera o elogio, e a pessoa parar no chão
      if (pending && !praise && !cs?.active && ready()) { const id = pending; pending = ''; cs?.play(id); }
      t += dt;
      if (t < 0.1) return;
      t = 0;
      const st = getState(), defs = getDefs();
      let show = null;
      for (const q of defs) {
        if (!q.ordered || !st.active[q.id]) { last.delete(q.id); continue; }
        const cur = currentObjective(st, q), i = cur < 0 ? -1 : groupStart(q, cur); // começo do grupo da vez
        const was = last.get(q.id);
        if (was !== undefined && was !== i) {
          const done = q.objectives[was];
          if (done?.tip || done?.praise) { praise = { text: done.praise || 'Muito bem!', t: 1.6 }; sig = ''; }
          if (i >= 0 && q.objectives[i].scene) pending = q.objectives[i].scene;
        }
        last.set(q.id, i);
        if (!show) {
          if (i >= 0 && q.objectives[i].tip) show = { q, i, have: st.active[q.id].c[i] | 0, c: groupOf(q, i).length > 1 ? st.active[q.id].c.slice() : null };
          else if (i < 0 && q.objectives.some((o) => o.tip)) show = { q, i, have: 0 }; // acabou: falta entregar
        }
      }
      const on = settings.enabled && settings.guide !== false && (praise || show);
      el.classList.toggle('on', !!on);
      if (!on) { sig = ''; return; }
      const s = praise ? 'p' + praise.text : show.q.id + show.i + '|' + (show.c || show.have);
      if (s === sig) return;
      sig = s;
      if (praise) drawPraise(praise.text); else if (show.c) drawList(show.q, show.i, show.c); else draw(show.q, show.i, show.have);
    },
  };
}
