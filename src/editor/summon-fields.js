import { el, num, select, button } from './form.js';
import { normalizeSummon, summonOptions, SUMMON_AT, SUMMON_MAX } from '../summon.js';
import { BOSS_TYPES } from '../bosses/index.js';

// ---------------------------------------------------------------------------
// Editor de "invocar criaturas" (lista de invocações, src/summon.js). Usado nos objetivos das quests.
//   summonFields(owner, 'spawn', { E, onChange, pick(label, radius, onPlace) }) → elemento
// ---------------------------------------------------------------------------
export function summonFields(owner, key, { E, onChange = () => {}, pick = null, hint = '' }) {
  const box = el('div', { class: 'ed-card', style: 'background:rgba(120,60,200,.08)' });
  const options = () => summonOptions(E.creatures?.defs?.values?.() || [], BOSS_TYPES);
  function draw() {
    box.innerHTML = '';
    const list = owner[key] || [];
    box.append(el('div', { class: 'ed-card-h' }, el('span', { style: 'flex:1' }, '🐉 Invocar criaturas'),
      el('button', { class: 'ed-mini', title: 'Adicionar', onclick: () => {
        const o = options()[0];
        owner[key] = [...list, normalizeSummon({ ref: o?.[0] || '', count: 1 })];
        onChange(); draw();
      } }, '+ adicionar')));
    if (hint) box.append(el('div', { class: 'ed-note' }, hint));
    if (!list.length) { box.append(el('div', { class: 'ed-sub' }, 'Nenhuma.')); return; }
    list.forEach((s, i) => {
      const opts = options();
      if (s.ref && !opts.some(([v]) => v === s.ref)) opts.push([s.ref, s.ref + ' (não encontrada)']);
      const row = el('div', { style: 'border-top:1px solid rgba(255,255,255,.06);padding-top:6px;margin-top:6px' });
      const where = el('div');
      const drawWhere = () => {
        where.innerHTML = '';
        if (s.at === 'point') {
          where.append(num(s, 'x', 'X', { step: 0.5, onChange }), num(s, 'z', 'Z', { step: 0.5, onChange }));
          if (pick) where.append(el('div', { class: 'ed-row' }, el('span', { class: 'ed-lbl' }), el('div', { class: 'ed-ctl' },
            button('📍 Escolher no mapa (câmera livre)', () => pick('Criaturas surgem aqui', Math.max(1, s.spread), ({ x, z }) => { s.x = x; s.z = z; onChange(); }), 'go'))));
        } else where.append(num(s, 'dist', 'Distância (m)', { min: 0, max: 80, step: 0.5, onChange, hint: 'Na frente do jogador, olhando para ele.' }));
      };
      row.append(
        el('div', { style: 'display:flex;justify-content:flex-end' }, el('button', { class: 'ed-mini', title: 'Remover', onclick: () => { list.splice(i, 1); onChange(); draw(); } }, '✕')),
        select(s, 'ref', 'Criatura', opts, { onChange }),
        num(s, 'count', 'Quantas', { min: 1, max: SUMMON_MAX, step: 1, onChange }),
        select(s, 'at', 'Onde', SUMMON_AT, { onChange: () => { onChange(); drawWhere(); } }),
        where,
        num(s, 'spread', 'Espalhar (m)', { min: 0, max: 40, step: 0.5, onChange, hint: 'Raio do círculo onde elas aparecem (quando é mais de uma).' }));
      drawWhere();
      box.append(row);
    });
  }
  draw();
  return box;
}
