// ---------------------------------------------------------------------------
// Peças do menu. Cada uma devolve { el, refresh() }: refresh relê o valor (outra opção, a predefinição ou o
// automático podem ter mudado ele).
//   slider({ label, hint, cost, min, max, step, fmt, get, set, on })     toggle({ label, hint, get, set, on })
//   stepper({ label, hint, cost, labels, get, set, on })                  (get/set trabalham com a posição na lista)
// ---------------------------------------------------------------------------
import { icon } from './art.js';

export function h(tag, cls = '', html = '') { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; if (tag === 'button') e.type = 'button'; return e; }
const COST = ['', 'Pesa pouco', 'Pesa um tanto', 'Pesa bastante'];
let uid = 0;

function row(o, control, flag = false) {
  const el = h('div', 'row' + (flag ? ' flag' : '')), id = 'mn' + ++uid;
  el.innerHTML = `<div><b id="${id}">${o.label}</b>${o.cost ? `<span class="cost c${o.cost}" title="${COST[o.cost]} na placa de vídeo"><i></i><i></i><i></i></span>` : ''}${o.hint ? `<small>${o.hint}</small>` : ''}</div>`;
  const ct = h('div', 'ct'); ct.append(control); el.append(ct);
  return { el, id, gate: () => { const off = o.on ? !o.on() : false; el.classList.toggle('off', off); ct.inert = off; } };
}
export function slider(o) {
  const box = h('div', 'sl'), inp = h('input'), out = h('output');
  inp.type = 'range'; inp.min = o.min; inp.max = o.max; inp.step = o.step;
  box.append(inp, out);
  const r = row(o, box); inp.setAttribute('aria-labelledby', r.id);
  const paint = () => { inp.style.setProperty('--f', ((inp.value - o.min) / (o.max - o.min)) * 100 + '%'); out.textContent = o.fmt(+inp.value); };
  inp.oninput = () => { paint(); o.set(+inp.value); };
  if (o.done) inp.onchange = () => o.done(+inp.value);
  const refresh = () => { const v = o.get(); if (Math.abs(+inp.value - v) > 1e-6) inp.value = v; paint(); r.gate(); };
  refresh();
  return { el: r.el, refresh };
}
export function toggle(o) {
  const b = h('button', 'sw'); b.setAttribute('role', 'switch');
  const r = row(o, b, true); b.setAttribute('aria-labelledby', r.id);
  b.onclick = () => { o.set(!o.get()); refresh(); };
  const refresh = () => { b.setAttribute('aria-checked', String(!!o.get())); r.gate(); };
  refresh();
  return { el: r.el, refresh };
}
export function stepper(o) {
  const box = h('div', 'st', `<button aria-label="${o.label}: menos">${icon('prev')}</button><div aria-live="polite"><div class="v"></div><div class="pips">${o.labels.map(() => '<i></i>').join('')}</div></div><button aria-label="${o.label}: mais">${icon('next')}</button>`);
  const [a, , b] = box.children, v = box.querySelector('.v'), pips = [...box.querySelectorAll('.pips i')];
  const r = row(o, box); box.setAttribute('role', 'group'); box.setAttribute('aria-labelledby', r.id);
  const go = (d) => { const i = o.get() + d; if (i >= 0 && i < o.labels.length) { o.set(i); refresh(); } };
  a.onclick = () => go(-1); b.onclick = () => go(1);
  const refresh = () => { const i = o.get(); v.textContent = o.labels[i]; pips.forEach((p, k) => p.classList.toggle('on', k <= i)); a.disabled = i <= 0; b.disabled = i >= o.labels.length - 1; r.gate(); };
  refresh();
  return { el: r.el, refresh };
}
// bloco com título (fold: abre e fecha; start: começa aberto)
export function section(title, items = [], { fold = false, open = true, note = '' } = {}) {
  const el = h('section'), rows = h('div', 'rows');
  if (title) {
    const t = h(fold ? 'button' : 'div', 'sec', title + (fold ? icon('next') : ''));
    if (fold) { const set = (on) => { el.classList.toggle('shut', !on); t.setAttribute('aria-expanded', String(on)); }; set(open); t.onclick = () => set(el.classList.contains('shut')); }
    el.append(t);
  }
  if (note) rows.append(h('p', 'note', note));
  for (const w of items) rows.append(w.el || w);
  el.append(rows);
  return { el, rows, refresh: () => { for (const w of items) w.refresh?.(); } };
}
export function button(label, ic, onClick, cls = '') { const b = h('button', 'btn ' + cls, (ic ? icon(ic) : '') + `<span>${label}</span>`); b.onclick = onClick; return b; }
// ação sem volta: o primeiro toque pergunta, o segundo faz
export function confirmButton(label, ic, ask, onClick) {
  const b = button(label, ic, () => {
    if (b.classList.contains('warn')) { clearTimeout(t); back(); onClick(); return; }
    b.classList.add('warn'); b.querySelector('span').textContent = ask; t = setTimeout(back, 3500);
  });
  let t = 0; const back = () => { b.classList.remove('warn'); b.querySelector('span').textContent = label; };
  return b;
}
