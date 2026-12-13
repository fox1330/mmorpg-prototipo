// ---------------------------------------------------------------------------
// Peças de formulário do editor (DOM puro). Cada campo lê/escreve direto num objeto.
//   row = num(obj, 'hp', 'Vida', { min: 1, max: 5000, step: 1, onChange })
//   check / select / text / color / section(título, aberto) / button(texto, fn)
// Tudo que é digitado aqui não chega no jogo (teclas não andam com o personagem).
// ---------------------------------------------------------------------------
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}
const hintEl = (h) => (h ? el('span', { class: 'ed-hint', title: h }, '?') : null);
const labelEl = (label, hint) => el('label', { class: 'ed-lbl' }, label, hintEl(hint));

export function num(obj, key, label, { min = null, max = null, step = 0.1, hint = '', onChange = null, disabled = false } = {}) {
  const input = el('input', { type: 'number', step, value: obj[key], disabled });
  if (min != null) input.min = min;
  if (max != null) input.max = max;
  const parts = [input];
  let range = null;
  if (min != null && max != null) {
    range = el('input', { type: 'range', min, max, step, value: obj[key], disabled });
    parts.unshift(range);
  }
  const set = (v, from) => {
    v = +v;
    if (!Number.isFinite(v)) return;
    obj[key] = v;
    if (from !== input) input.value = v;
    if (range && from !== range) range.value = v;
    onChange?.(v, key);
  };
  input.addEventListener('input', () => set(input.value, input));
  range?.addEventListener('input', () => set(range.value, range));
  const row = el('div', { class: 'ed-row' }, labelEl(label, hint), el('div', { class: 'ed-ctl' }, parts));
  row.refresh = () => { input.value = obj[key]; if (range) range.value = obj[key]; };
  return row;
}
export function check(obj, key, label, { hint = '', onChange = null } = {}) {
  const input = el('input', { type: 'checkbox' });
  input.checked = !!obj[key];
  input.addEventListener('change', () => { obj[key] = input.checked; onChange?.(input.checked, key); });
  const row = el('div', { class: 'ed-row' }, labelEl(label, hint), el('div', { class: 'ed-ctl' }, input));
  row.refresh = () => { input.checked = !!obj[key]; };
  return row;
}
// options: [[valor, texto], ...]
export function select(obj, key, label, options, { hint = '', onChange = null } = {}) {
  const s = el('select', {}, options.map(([v, t]) => el('option', { value: v }, t)));
  s.value = obj[key];
  if (s.value !== String(obj[key])) { s.append(el('option', { value: obj[key] }, `${obj[key]} (não encontrado)`)); s.value = obj[key]; }
  s.addEventListener('change', () => { obj[key] = s.value; onChange?.(s.value, key); });
  const row = el('div', { class: 'ed-row' }, labelEl(label, hint), el('div', { class: 'ed-ctl' }, s));
  row.refresh = () => { s.value = obj[key]; };
  return row;
}
export function text(obj, key, label, { hint = '', onChange = null, placeholder = '', maxlength = 60, disabled = false } = {}) {
  const input = el('input', { type: 'text', value: obj[key] ?? '', placeholder, maxlength, disabled });
  input.addEventListener('input', () => { obj[key] = input.value; onChange?.(input.value, key); });
  const row = el('div', { class: 'ed-row' }, labelEl(label, hint), el('div', { class: 'ed-ctl' }, input));
  row.refresh = () => { input.value = obj[key] ?? ''; };
  return row;
}
export function color(obj, key, label, { hint = '', onChange = null, allowEmpty = false } = {}) {
  const input = el('input', { type: 'color', value: obj[key] || '#ffffff' });
  const clear = allowEmpty ? el('button', { class: 'ed-mini', title: 'Sem cor (original)' }, '✕') : null;
  const on = el('span', { class: 'ed-sub' }, obj[key] ? '' : 'original');
  input.addEventListener('input', () => { obj[key] = input.value; on.textContent = ''; onChange?.(input.value, key); });
  clear?.addEventListener('click', () => { obj[key] = ''; on.textContent = 'original'; onChange?.('', key); });
  return el('div', { class: 'ed-row' }, labelEl(label, hint), el('div', { class: 'ed-ctl' }, input, clear, on));
}
export function section(title, open = false, extra = null) {
  const body = el('div', { class: 'ed-sec-body' });
  const d = el('details', { class: 'ed-sec', open }, el('summary', {}, title, extra), body);
  d.body = body;
  return d;
}
export function button(label, fn, cls = '') { return el('button', { class: 'ed-btn ' + cls, onclick: fn }, label); }
// impede que teclas digitadas no editor cheguem no jogo
export function isolateKeys(root) {
  // (soltar a tecla passa: senão o jogo acharia que ela ficou apertada)
  for (const t of ['keydown', 'keypress']) root.addEventListener(t, (e) => { if (e.code !== 'F4') e.stopPropagation(); });
}
